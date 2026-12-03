import test from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { subirServidor, cliente } from "./apoio/servidor.js";

// Etapa 7 em diante (gestão, pagamentos, suporte, datas, teste) tinha campos
// sem coluna que o PATCH descartava: o autosave parecia não salvar.
test("autosave das etapas finais: campos sem coluna voltam na leitura e o teste vira quiz", async (t) => {
  const { base, dbPath } = await subirServidor(t);
  const req = cliente(base);
  const db = new Database(dbPath);
  t.after(() => db.close());
  const logo = { mimetype: "image/png", base64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==" };
  let r = await req("/auth/register", { body: { role: "empresa", email: "etapas@exemplo.invalid", senha: "12345678", whats: "11933333333", nome: "Empresa Etapas", logo, aceitouTermos: true } });
  const ck = r.cookie;
  r = await req("/campaigns", { cookie: ck, body: { titulo: "Teste", passoWizard: 1, aprovacaoPagamentos: "automatica" } });
  const id = r.corpo.id;

  const suporte = { canais: ["whatsapp"], whatsappSuporte: "+55 (15) 99272-6799" };
  await req(`/campaigns/${id}`, { cookie: ck, method: "PATCH", body: {
    passoWizard: 7, suporte, inicioCampanha: "data", dataInicioCampanha: "2027-01-10",
    perguntas: [{ pergunta: "Qual o objetivo?", opcoes: ["A", "B", "C"], correta: 1 }], notaMinima: 80,
    status: "ativa", companyId: "outra",
  } });
  await req(`/campaigns/${id}`, { cookie: ck, method: "PATCH", body: { passoWizard: 8, definirEncerramento: true } });

  r = await req(`/campaigns/${id}`, { cookie: ck });
  assert.deepEqual(r.corpo.suporte, suporte);
  assert.equal(r.corpo.dataInicioCampanha, "2027-01-10");
  assert.equal(r.corpo.definirEncerramento, true, "patch seguinte não apaga o anterior");
  assert.equal(r.corpo.aprovacaoPagamentos, "automatica", "campo enviado na criação também volta");
  assert.equal(r.corpo.perguntas, undefined, "gabarito não volta pela leitura genérica");
  assert.equal(r.corpo.status, "rascunho", "status não entra como dado livre");

  const row = db.prepare("SELECT quiz, notaMinimaQuiz, companyId FROM campaigns WHERE id = ?").get(id);
  assert.equal(JSON.parse(row.quiz)[0].correta, 1);
  assert.equal(row.notaMinimaQuiz, 80);
  assert.notEqual(row.companyId, "outra");
});
