import test from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { subirServidor, cliente } from "./apoio/servidor.js";
import { repararJsonAninhado, desembrulharJson } from "../server/services/jsonAninhado.js";

const logo = { mimetype: "image/png", base64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==" };

// Bug real: validacaoAtividades/modelosVerificacao voltavam como texto, o
// autosave reenviava e o servidor convertia de novo — as barras dobravam a cada
// salvamento, o rascunho chegava a MBs e salvar/publicar travava.
test("salvar e reabrir o rascunho várias vezes não faz a campanha crescer", async (t) => {
  const { base, dbPath } = await subirServidor(t);
  const req = cliente(base);
  let r = await req("/auth/register", { body: { role: "empresa", email: "inchar@exemplo.invalid", senha: "12345678", whats: "11933333390", nome: "Empresa Inchar", logo, aceitouTermos: true } });
  const ck = r.cookie;
  const validacaoAtividades = { venda: ["foto", "whatsapp"] };
  r = await req("/campaigns", { cookie: ck, body: { titulo: "Inchar", validacaoAtividades } });
  const id = r.corpo.id;
  const tamanhos = [];
  for (let i = 0; i < 8; i++) {
    r = await req("/state", { cookie: ck });
    const c = r.corpo.campaigns.find((x) => x.id === id);
    assert.deepEqual(c.validacaoAtividades, validacaoAtividades);
    assert.equal(typeof c.modelosVerificacao, "object");
    tamanhos.push(JSON.stringify({ ...c, dadosWizard: undefined }).length);
    r = await req(`/campaigns/${id}`, { cookie: ck, method: "PATCH", body: c });
    assert.equal(r.status, 200);
  }
  assert.ok(Math.max(...tamanhos) - Math.min(...tamanhos) < 200, `cresceu: ${tamanhos.join(", ")}`);

  // Texto embrulhado enviado por um cliente antigo é gravado como objeto.
  await req(`/campaigns/${id}`, { cookie: ck, method: "PATCH", body: { validacaoAtividades: JSON.stringify(JSON.stringify(validacaoAtividades)) } });
  r = await req(`/campaigns/${id}`, { cookie: ck });
  assert.deepEqual(r.corpo.validacaoAtividades, validacaoAtividades);

  // Registro já inchado no banco é consertado sem perder o conteúdo.
  let embrulhado = JSON.stringify(validacaoAtividades);
  for (let i = 0; i < 12; i++) embrulhado = JSON.stringify(embrulhado);
  const db = new Database(dbPath);
  db.prepare("UPDATE campaigns SET validacaoAtividades = ?, modelosVerificacao = ? WHERE id = ?").run(embrulhado, JSON.stringify(JSON.stringify({})), id);
  r = await req(`/campaigns/${id}`, { cookie: ck });
  assert.deepEqual(r.corpo.validacaoAtividades, validacaoAtividades);
  assert.equal(repararJsonAninhado(db, "campaigns", ["validacaoAtividades", "modelosVerificacao"]), 2);
  const row = db.prepare("SELECT validacaoAtividades, modelosVerificacao FROM campaigns WHERE id = ?").get(id);
  db.close();
  assert.equal(row.validacaoAtividades, JSON.stringify(validacaoAtividades));
  assert.equal(row.modelosVerificacao, "{}");
});

test("desembrulharJson não mexe em texto comum", () => {
  assert.equal(desembrulharJson("olá"), "olá");
  assert.deepEqual(desembrulharJson(JSON.stringify(JSON.stringify([1]))), [1]);
});
