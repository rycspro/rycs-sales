import test from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import bcrypt from "bcryptjs";
import { subirServidor, assinar, cliente } from "./apoio/servidor.js";

// Gestão interna › Meu time contra o servidor de verdade: a empresa salva o
// time, convida um colaborador e ele entra com login próprio, aprovado nas
// campanhas da empresa.

test("meu time: salvar, convidar, aceitar com login e tirar o acesso", async (t) => {
  const { base, dbPath } = await subirServidor(t);
  const req = cliente(base);
  const db = new Database(dbPath);
  t.after(() => db.close());
  const agora = Date.now();
  db.prepare("INSERT INTO companies (id, nome, produto, criadoEm) VALUES ('emp-a', 'Empresa A', 'Produto', ?), ('emp-b', 'Empresa B', 'Produto', ?)").run(agora, agora);
  db.prepare("INSERT INTO users (id, email, senha, role, entityId, criadoEm) VALUES ('u-emp-a', 'dono@a.invalid', 'x', 'empresa', 'emp-a', ?)").run(agora);
  db.prepare("INSERT INTO campaigns (id, companyId, titulo, status, criadoEm) VALUES ('camp-a', 'emp-a', 'Interna', 'ativa', ?)").run(agora);
  const empA = assinar({ id: "u-emp-a", role: "empresa", entityId: "emp-a" });
  const empB = assinar({ id: "u-emp-b", role: "empresa", entityId: "emp-b" });
  const vendedorSessao = assinar({ id: "u-v", role: "vendedor", entityId: "s-v" });

  // Antes a rota lia um campo que a sessão não tem e o cadastro falhava.
  let r = await req("/gestao/team", { cookie: empA, body: { name: "Ana Souza", email: "Ana@Time.invalid", jobTitle: "SDR" } });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  const anaId = r.corpo.id ?? db.prepare("SELECT id FROM internal_team WHERE name = 'Ana Souza'").get().id;
  r = await req("/gestao/team", { cookie: empA });
  assert.equal(r.corpo.length, 1);
  assert.equal(r.corpo[0].companyId, "emp-a");

  // Outra empresa e profissional não enxergam nem mexem no time.
  r = await req("/gestao/team", { cookie: empB });
  assert.equal(r.corpo.length, 0);
  r = await req(`/gestao/team/${anaId}/invite`, { cookie: empB, body: {} });
  assert.equal(r.status, 404);
  r = await req("/gestao/team", { cookie: vendedorSessao });
  assert.equal(r.status, 403);

  // Convite: devolve o link e guarda só o hash do token.
  r = await req(`/gestao/team/${anaId}/invite`, { cookie: empA, body: {} });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  const token = r.corpo.link.split("/time/")[1];
  assert.match(token, /^[a-f0-9]{64}$/);
  const salvo = db.prepare("SELECT inviteToken, status FROM internal_team WHERE id = ?").get(anaId);
  assert.notEqual(salvo.inviteToken, token);
  assert.equal(salvo.status, "invited");
  r = await req("/gestao/team-stats", { cookie: empA });
  assert.equal(r.corpo.invited, 1);

  // Abrir o convite mostra empresa e e-mail; conta ainda não existe.
  r = await req(`/auth/convite-time/${token}`);
  assert.equal(r.status, 200);
  assert.deepEqual(r.corpo, { nome: "Ana Souza", email: "ana@time.invalid", empresa: "Empresa A", contaExiste: false });
  r = await req(`/auth/convite-time/${"0".repeat(64)}`);
  assert.equal(r.status, 404);

  // Senha curta e termos não aceitos voltam com o campo.
  r = await req(`/auth/convite-time/${token}`, { body: { senha: "123", aceitouTermos: true } });
  assert.equal(r.corpo.campo, "senha");
  r = await req(`/auth/convite-time/${token}`, { body: { senha: "123456" } });
  assert.equal(r.corpo.campo, "termos");

  // Aceite: cria o login de profissional, aprova na empresa e entra na campanha ativa.
  r = await req(`/auth/convite-time/${token}`, { body: { senha: "123456", aceitouTermos: true } });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal(r.corpo.role, "vendedor");
  assert.ok(r.cookie?.startsWith("sm_token="));
  const sellerId = r.corpo.entityId;
  const membro = db.prepare("SELECT userId, status, inviteToken FROM internal_team WHERE id = ?").get(anaId);
  assert.equal(membro.userId, r.corpo.id);
  assert.equal(membro.status, "active");
  assert.equal(membro.inviteToken, null);
  assert.equal(db.prepare("SELECT status FROM sellers WHERE id = ?").get(sellerId).status, "aprovado");
  assert.equal(db.prepare("SELECT status FROM applications WHERE sellerId = ? AND companyId = 'emp-a'").get(sellerId).status, "aprovado");
  assert.ok(db.prepare("SELECT 1 FROM campaign_applications WHERE campaignId = 'camp-a' AND sellerId = ?").get(sellerId));
  r = await req("/auth/login", { body: { email: "ana@time.invalid", senha: "123456" } });
  assert.equal(r.status, 200);

  // O link só vale uma vez, e quem já tem acesso não recebe outro convite.
  r = await req(`/auth/convite-time/${token}`, { body: { senha: "123456", aceitouTermos: true } });
  assert.equal(r.status, 404);
  r = await req(`/gestao/team/${anaId}/invite`, { cookie: empA, body: {} });
  assert.equal(r.status, 409);

  // Desativar tira o acesso às campanhas da empresa; reativar devolve.
  await req(`/gestao/team/${anaId}/status`, { cookie: empA, body: { status: "deactivated" } });
  assert.equal(db.prepare("SELECT status FROM applications WHERE sellerId = ? AND companyId = 'emp-a'").get(sellerId).status, "recusado");
  await req(`/gestao/team/${anaId}/status`, { cookie: empA, body: { status: "active" } });
  assert.equal(db.prepare("SELECT status FROM applications WHERE sellerId = ? AND companyId = 'emp-a'").get(sellerId).status, "aprovado");

  // Profissional que já tem conta entra com a própria senha.
  db.prepare("INSERT INTO sellers (id, nome, email, whats, status, criadoEm) VALUES ('s-bruno', 'Bruno', 'bruno@time.invalid', '', 'aprovado', ?)").run(agora);
  db.prepare("INSERT INTO users (id, email, senha, role, entityId, criadoEm) VALUES ('u-bruno', 'bruno@time.invalid', ?, 'vendedor', 's-bruno', ?)")
    .run(bcrypt.hashSync("senha-do-bruno", 4), agora);
  r = await req("/gestao/team", { cookie: empA, body: { name: "Bruno Lima", email: "bruno@time.invalid" } });
  const brunoId = r.corpo.id ?? db.prepare("SELECT id FROM internal_team WHERE name = 'Bruno Lima'").get().id;
  r = await req(`/gestao/team/${brunoId}/invite`, { cookie: empA, body: {} });
  const tokenBruno = r.corpo.link.split("/time/")[1];
  r = await req(`/auth/convite-time/${tokenBruno}`);
  assert.equal(r.corpo.contaExiste, true);
  r = await req(`/auth/convite-time/${tokenBruno}`, { body: { senha: "errada" } });
  assert.equal(r.status, 401);
  r = await req(`/auth/convite-time/${tokenBruno}`, { body: { senha: "senha-do-bruno" } });
  assert.equal(r.status, 200);
  assert.equal(r.corpo.entityId, "s-bruno");

  // E-mail de empresa não vira colaborador.
  r = await req("/gestao/team", { cookie: empA, body: { name: "Dono", email: "dono@a.invalid" } });
  const donoId = r.corpo.id ?? db.prepare("SELECT id FROM internal_team WHERE name = 'Dono'").get().id;
  r = await req(`/gestao/team/${donoId}/invite`, { cookie: empA, body: {} });
  assert.equal(r.status, 409);

  // Excluir tira o acesso e apaga a ficha.
  r = await req(`/gestao/team/${anaId}`, { cookie: empA, method: "DELETE" });
  assert.equal(r.status, 200);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM internal_team WHERE id = ?").get(anaId).n, 0);
  assert.equal(db.prepare("SELECT status FROM applications WHERE sellerId = ? AND companyId = 'emp-a'").get(sellerId).status, "recusado");
});
