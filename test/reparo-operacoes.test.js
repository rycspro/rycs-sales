import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Banco próprio, criado antes de carregar o módulo do banco.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "reparo-op-"));
process.env.DB_PATH = path.join(dir, "data.db");
const { default: db } = await import("../server/db.js");
const { repararOperacoesDuplicadas } = await import("../server/services/reparoOperacoes.js");
const { reservarVerbaCampanha } = await import("../server/services/financeiro.js");

test.after(() => { try { db.close(); fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ok */ } });

const camp = (id, campos) => {
  const c = { id, companyId: "emp1", titulo: "Op", status: "rascunho", estruturaComercial: "operacao", operacaoId: "", funcao: "sdr", orcamento: 0, criadoEm: 1, ...campos };
  const cols = Object.keys(c);
  db.prepare(`INSERT INTO campaigns (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`).run(...cols.map((k) => c[k]));
};

test("reparo junta funções sem operação, cancela só cópias vazias e ajusta títulos", () => {
  db.pragma("foreign_keys = OFF");
  db.prepare("INSERT INTO companies (id, nome, produto, whatsapp, saldo, saldoReservado, criadoEm) VALUES ('emp1','E','P','1',1000,0,1)").run();
  // Publicação antiga: SDR duplicado (as duas ativas), CLOSER ativo, sem operacaoId.
  camp("sdr1", { titulo: "Vendas — SDR", status: "ativa", orcamento: 100, criadoEm: 1 });
  camp("closer1", { titulo: "Vendas — CLOSER", funcao: "closer", status: "ativa", orcamento: 100, criadoEm: 2 });
  camp("sdr2", { titulo: "Vendas — SDR — SDR", status: "ativa", orcamento: 100, criadoEm: 3 });
  reservarVerbaCampanha({ companyId: "emp1", campaignId: "sdr2", valor: 100 });
  // Caso real: CLOSER duplicado; as duas cópias receberam leads da lista
  // vinculada automaticamente — leads não tornam a cópia legítima.
  camp("closer2", { titulo: "Vendas — CLOSER", funcao: "closer", status: "ativa", orcamento: 100, criadoEm: 6 });
  db.pragma("foreign_keys = OFF");
  for (const [id, cid] of [["l1", "closer1"], ["l2", "closer2"]])
    db.prepare("INSERT INTO leads (id, sellerId, companyId, campaignId, nome, criadoEm, atualizadoEm) VALUES (?, 'lista', 'emp1', ?, 'Lead', 1, 1)").run(id, cid);
  // Na "Outra", x2 tem candidatura e x1 tem outra: x1 é mesclado em x2.
  camp("x1", { titulo: "Outra — SDR", operacaoId: "opX", criadoEm: 4 });
  camp("x2", { titulo: "Outra — SDR", operacaoId: "opX", criadoEm: 5 });
  db.pragma("foreign_keys = OFF");
  db.prepare("INSERT INTO campaign_applications (id, campaignId, sellerId, status, criadoEm) VALUES ('a1','x2','s1','pendente',1)").run();
  db.prepare("INSERT INTO campaign_applications (id, campaignId, sellerId, status, criadoEm) VALUES ('a2','x2','s2','pendente',1)").run();
  db.prepare("INSERT INTO campaign_applications (id, campaignId, sellerId, status, criadoEm) VALUES ('a5','x2','s4','pendente',1)").run();
  db.prepare("INSERT INTO campaign_applications (id, campaignId, sellerId, status, criadoEm) VALUES ('a3','x1','s3','aprovado',1)").run();
  db.prepare("INSERT INTO campaign_applications (id, campaignId, sellerId, status, criadoEm) VALUES ('a4','x1','s1','pendente',1)").run();
  // Cópia encerrada de uma função que continua no ar também é duplicata.
  camp("x3", { titulo: "Outra — SDR", operacaoId: "opX", status: "encerrada", criadoEm: 7 });

  const r = repararOperacoesDuplicadas();
  assert.equal(r.operacoesCriadas, 1);
  const st = Object.fromEntries(db.prepare("SELECT id, status, titulo, operacaoId FROM campaigns").all().map((c) => [c.id, c]));
  // SDR mantido: o que tinha verba reservada (sdr2); sdr1 vazio é cancelado.
  assert.equal(st.sdr2.status, "ativa");
  assert.equal(st.sdr1.status, "cancelada");
  assert.equal(st.closer1.status, "ativa");
  assert.equal(st.closer2.status, "cancelada");
  assert.equal(db.prepare("SELECT COUNT(*) n FROM leads WHERE campaignId = 'closer2'").get().n, 1, "leads da cópia preservados");
  assert.ok(st.sdr2.operacaoId && st.sdr2.operacaoId === st.closer1.operacaoId);
  assert.equal(st.sdr2.titulo, "Vendas — SDR");
  assert.equal(st.x1.status, "cancelada");
  assert.equal(st.x3.status, "cancelada");
  const apps = Object.fromEntries(db.prepare("SELECT id, campaignId FROM campaign_applications").all().map((a) => [a.id, a.campaignId]));
  assert.equal(apps.a3, "x2", "candidatura nova passa para a função mantida");
  assert.equal(apps.a4, "x1", "profissional que já está na mantida não é duplicado");
  assert.equal(st.x2.status, "rascunho");
  // Verba: só as funções mantidas ficam reservadas (SDR + CLOSER).
  assert.equal(db.prepare("SELECT saldoReservado FROM companies WHERE id = 'emp1'").get().saldoReservado, 200);
  // Idempotente.
  assert.equal(r.duplicadasRestantes, 0);
  assert.deepEqual(r.erros, []);
  const de_novo = repararOperacoesDuplicadas();
  assert.equal(de_novo.duplicadasCanceladas + de_novo.operacoesCriadas + de_novo.titulosAjustados, 0);
});
