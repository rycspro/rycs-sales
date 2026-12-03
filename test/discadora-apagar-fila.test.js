import test from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { subirServidor, assinar, cliente } from "./apoio/servidor.js";

// Discadora: apagar uma lista tira só a fila. Leads e histórico ficam; outra
// empresa não apaga; com ligação em andamento, não apaga.

test("discadora: apagar fila", async (t) => {
  const { base, dbPath } = await subirServidor(t);
  const req = cliente(base);
  const db = new Database(dbPath);
  t.after(() => db.close());
  const agora = Date.now();
  db.prepare("INSERT INTO companies (id, nome, produto, criadoEm, voice_habilitada) VALUES ('emp-a', 'A', 'P', ?, 1), ('emp-b', 'B', 'P', ?, 1)").run(agora, agora);
  const empA = assinar({ id: "u-a", role: "empresa", entityId: "emp-a" });
  const empB = assinar({ id: "u-b", role: "empresa", entityId: "emp-b" });

  const criar = async (nome) => (await req("/voice/queues", { cookie: empA, body: { nome } })).corpo.id;
  const fila = await criar("Lista A");
  db.prepare("INSERT INTO sellers (id, nome, email, whats, criadoEm) VALUES ('s1', 'Agente', 's1@x.invalid', '11999999999', ?)").run(agora);
  db.prepare("INSERT INTO campaigns (id, companyId, titulo, criadoEm) VALUES ('camp-a', 'emp-a', 'C', ?)").run(agora);
  const colsLead = db.prepare("PRAGMA table_info(leads)").all().filter((c) => c.notnull && c.dflt_value === null && !c.pk).map((c) => c.name);
  const valLead = { companyId: "emp-a", campaignId: "camp-a", sellerId: "s1", nome: "Lead", criadoEm: agora, atualizadoEm: agora };
  const cols = ["id", ...colsLead];
  db.prepare(`INSERT INTO leads (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`).run("lead-1", ...colsLead.map((c) => valLead[c] ?? ""));
  db.prepare("INSERT INTO voice_queue_leads (id, queueId, leadId, criadoEm, atualizadoEm) VALUES ('ql1', ?, 'lead-1', ?, ?)").run(fila, agora, agora);
  db.prepare("INSERT INTO voice_queue_members (id, queueId, sellerId, criadoEm) VALUES ('qm1', ?, 's1', ?)").run(fila, agora);
  db.prepare("INSERT INTO voice_calls (id, companyId, sellerId, queueId, numeroDestino, iniciadaEm, criadoEm) VALUES ('call-1', 'emp-a', 's1', ?, '11900000000', ?, ?)").run(fila, agora, agora);

  // Outra empresa não apaga a fila nem tira agente dela.
  let r = await req(`/voice/queues/${fila}`, { cookie: empB, method: "DELETE" });
  assert.equal(r.status, 404);
  r = await req(`/voice/queues/${fila}/members/s1`, { cookie: empB, method: "DELETE" });
  assert.equal(r.status, 404);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM voice_queue_members WHERE queueId = ?").get(fila).n, 1);

  // Com ligação em andamento, recusa.
  db.prepare("INSERT INTO voice_lead_reservations (id, queueId, leadId, sellerId, status, expiraEm, criadoEm) VALUES ('res1', ?, 'lead-1', 's1', 'ativa', ?, ?)").run(fila, agora + 600000, agora);
  r = await req(`/voice/queues/${fila}`, { cookie: empA, method: "DELETE" });
  assert.equal(r.status, 409);
  db.prepare("UPDATE voice_lead_reservations SET status = 'liberada' WHERE id = 'res1'").run();

  // Dono apaga: some a fila e o que é dela; a ligação fica no histórico.
  r = await req(`/voice/queues/${fila}`, { cookie: empA, method: "DELETE" });
  assert.equal(r.status, 200);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM voice_queues WHERE id = ?").get(fila).n, 0);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM voice_queue_leads WHERE queueId = ?").get(fila).n, 0);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM voice_queue_members WHERE queueId = ?").get(fila).n, 0);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM voice_calls WHERE id = 'call-1'").get().n, 1);
  r = await req("/voice/queues", { cookie: empA });
  assert.equal(r.corpo.length, 0);
});
