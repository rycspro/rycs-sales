import test from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { subirServidor, cliente } from "./apoio/servidor.js";

// Materiais do kit comercial ligados no rascunho precisam voltar ao reabrir.
test("kit comercial do rascunho é salvo e volta ao reabrir a campanha", async (t) => {
  const { base, dbPath } = await subirServidor(t);
  const req = cliente(base);
  const logo = { mimetype: "image/png", base64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==" };
  let r = await req("/auth/register", { body: { role: "empresa", email: "kit@exemplo.invalid", senha: "12345678", whats: "11933333334", nome: "Empresa Kit", logo, aceitouTermos: true } });
  const ck = r.cookie;
  r = await req("/campaigns", { cookie: ck, body: { titulo: "Kit", passoWizard: 3 } });
  const id = r.corpo.id;
  const kitComercial = { script: { materiais: [{ id: "m1", nome: "roteiro.pdf", categoria: "script", mimetype: "application/pdf", tamanho: 1200, origem: "upload" }] },
    apresentacao: { materiais: [{ id: "m2", nome: "deck.pdf", origem: "biblioteca" }] } };
  // Campo grande de outra etapa não pode impedir o kit de ser salvo.
  await req(`/campaigns/${id}`, { cookie: ck, method: "PATCH", body: { produtosCampanha: [{ nome: "P", imagem: "x".repeat(600 * 1024) }] } });
  await req(`/campaigns/${id}`, { cookie: ck, method: "PATCH", body: { kitComercial, passoWizard: 4 } });
  r = await req(`/campaigns/${id}`, { cookie: ck });
  assert.deepEqual(r.corpo.kitComercial, kitComercial);
  r = await req("/state", { cookie: ck });
  const c = (r.corpo.campaigns || r.corpo.campanhas || []).find((x) => x.id === id);
  assert.deepEqual(c?.kitComercial, kitComercial);

  // Rascunho antigo: kit guardado em dadosWizard continua aparecendo.
  const db = new Database(dbPath);
  db.prepare("UPDATE campaigns SET kitComercial = '{}', dadosWizard = ? WHERE id = ?").run(JSON.stringify({ kitComercial }), id);
  db.close();
  r = await req(`/campaigns/${id}`, { cookie: ck });
  assert.deepEqual(r.corpo.kitComercial, kitComercial);
  r = await req("/state", { cookie: ck });
  assert.deepEqual((r.corpo.campaigns || r.corpo.campanhas || []).find((x) => x.id === id)?.kitComercial, kitComercial);
});

test("dadosWizard acima do limite descarta só o campo grande, não o resto", async () => {
  const { mesclarDadosWizard } = await import("../server/services/dadosWizardCampanha.js");
  const texto = mesclarDadosWizard(JSON.stringify({ suporte: { canais: ["chat"] }, enorme: "x".repeat(600 * 1024) }), { rotina: "diaria" });
  const d = JSON.parse(texto);
  assert.deepEqual(d.suporte, { canais: ["chat"] });
  assert.equal(d.rotina, "diaria");
  assert.equal(d.enorme, undefined);
});

test("marcar opções de contatos (verdadeiro/falso) não quebra o salvamento do rascunho", async (t) => {
  const { base } = await subirServidor(t);
  const req = cliente(base);
  const logo = { mimetype: "image/png", base64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==" };
  let r = await req("/auth/register", { body: { role: "empresa", email: "leads@exemplo.invalid", senha: "12345678", whats: "11933333336", nome: "Empresa Leads", logo, aceitouTermos: true } });
  const ck = r.cookie;
  r = await req("/campaigns", { cookie: ck, body: { titulo: "Leads", selecaoLeadsDinamica: true } });
  const id = r.corpo.id;
  r = await req(`/campaigns/${id}`, { cookie: ck, method: "PATCH", body: {
    fontesContatosSelecionadas: ["loja-leads"], listasSelecionadas: ["l1", "l2"], incluirNovosAutomaticamente: true, selecaoLeadsDinamica: false,
  } });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  r = await req(`/campaigns/${id}`, { cookie: ck });
  assert.equal(r.corpo.incluirNovosAutomaticamente, true);
  assert.equal(r.corpo.selecaoLeadsDinamica, false);
  assert.deepEqual(r.corpo.listasSelecionadas, ["l1", "l2"]);
});
