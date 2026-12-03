import test from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { subirServidor, assinar, cliente } from "./apoio/servidor.js";

// Loja de Leads: lista e pasta só abrem para quem é dono. Antes, qualquer
// empresa logada lia os contatos de outra só por conhecer o id da lista.

test("loja de leads: empresa não lê nem mexe na lista de outra", async (t) => {
  const { base, dbPath } = await subirServidor(t);
  const req = cliente(base);
  const db = new Database(dbPath);
  t.after(() => db.close());
  const agora = Date.now();
  db.prepare("INSERT INTO companies (id, nome, produto, criadoEm) VALUES ('emp-a', 'Empresa A', 'P', ?), ('emp-b', 'Empresa B', 'P', ?)").run(agora, agora);
  db.prepare("INSERT INTO loja_leads_pastas (id, entityId, entityRole, nome, criadoEm, atualizadoEm) VALUES ('pa', 'emp-a', 'empresa', 'Pasta A', ?, ?)").run(agora, agora);
  db.prepare("INSERT INTO loja_leads_listas (id, pastaId, entityId, entityRole, nome, criadoEm, atualizadoEm) VALUES ('la', 'pa', 'emp-a', 'empresa', 'Lista A', ?, ?)").run(agora, agora);
  db.prepare("INSERT INTO loja_leads_contatos (id, placeId, nome, telefone, criadoEm, atualizadoEm) VALUES ('ca', 'place-a', 'Contato A', '11900000001', ?, ?)").run(agora, agora);
  db.prepare("INSERT INTO loja_leads_lista_contatos (listaId, contatoId, adicionadoEm) VALUES ('la', 'ca', ?)").run(agora);

  const empA = assinar({ id: "u-a", role: "empresa", entityId: "emp-a" });
  const empB = assinar({ id: "u-b", role: "empresa", entityId: "emp-b" });

  // Dono continua vendo tudo.
  let r = await req("/loja-leads/listas/pa", { cookie: empA });
  assert.equal(r.status, 200);
  assert.equal(r.corpo.listas.length, 1);
  r = await req("/loja-leads/listas/la/contatos", { cookie: empA });
  assert.equal(r.status, 200);
  assert.equal(r.corpo.contatos[0].telefone, "11900000001");

  // Outra empresa não vê nada.
  for (const path of ["/loja-leads/listas/pa", "/loja-leads/listas/la/contatos", "/loja-leads/vinculos/lista/la", "/loja-leads/listas/la/indicadores"]) {
    r = await req(path, { cookie: empB });
    assert.equal(r.status, 404, path);
    assert.ok(!JSON.stringify(r.corpo).includes("11900000001"), path);
  }

  // Nem tira ou põe contato na lista alheia.
  r = await req("/loja-leads/listas/remover", { cookie: empB, body: { listaId: "la", contatoId: "ca" } });
  assert.equal(r.status, 404);
  r = await req("/loja-leads/listas/adicionar", { cookie: empB, body: { listaId: "la", contatoId: "ca" } });
  assert.equal(r.status, 404);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM loja_leads_lista_contatos WHERE listaId = 'la'").get().n, 1);
});
