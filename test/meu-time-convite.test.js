import test from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import bcrypt from "bcryptjs";
import { subirServidor, assinar, cliente } from "./apoio/servidor.js";

// Gestão interna › Meu time contra o servidor de verdade: a empresa salva o
// time, convida um colaborador e ele entra com conta de equipe interna
// (separada dos profissionais das campanhas), vendo só o que foi liberado.

test("meu time: salvar, convidar, aceitar e tirar o acesso", async (t) => {
  const { base, dbPath } = await subirServidor(t);
  const req = cliente(base);
  const db = new Database(dbPath);
  t.after(() => db.close());
  const agora = Date.now();
  db.prepare("INSERT INTO companies (id, nome, produto, criadoEm) VALUES ('emp-a', 'Empresa A', 'Produto', ?), ('emp-b', 'Empresa B', 'Produto', ?)").run(agora, agora);
  db.prepare("INSERT INTO users (id, email, senha, role, entityId, criadoEm) VALUES ('u-emp-a', 'dono@a.invalid', 'x', 'empresa', 'emp-a', ?)").run(agora);
  const empA = assinar({ id: "u-emp-a", role: "empresa", entityId: "emp-a" });
  const empB = assinar({ id: "u-emp-b", role: "empresa", entityId: "emp-b" });
  const vendedorSessao = assinar({ id: "u-v", role: "vendedor", entityId: "s-v" });

  // Indicadores zerados sem ninguém cadastrado.
  let r = await req("/gestao/team-stats", { cookie: empA });
  assert.equal(r.corpo.total, 0);
  assert.equal(r.corpo.monthlyCost, 0);

  r = await req("/gestao/team", { cookie: empA, body: { name: "Ana Souza", email: "Ana@Time.invalid", jobTitle: "SDR", permissions: { tarefas: ["ver", "editar"] } } });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  const anaId = r.corpo.id;
  r = await req("/gestao/team", { cookie: empA });
  assert.equal(r.corpo.length, 1);
  assert.equal(r.corpo[0].companyId, "emp-a");

  // Outra empresa e profissional não enxergam nem mexem no time.
  assert.equal((await req("/gestao/team", { cookie: empB })).corpo.length, 0);
  assert.equal((await req(`/gestao/team/${anaId}/invite`, { cookie: empB, body: {} })).status, 404);
  assert.equal((await req("/gestao/team", { cookie: vendedorSessao })).status, 403);

  // Convite: link /time/<token>, só o hash fica guardado.
  r = await req(`/gestao/team/${anaId}/invite`, { cookie: empA, body: {} });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  const token = r.corpo.link.split("/time/")[1];
  assert.match(token, /^[a-f0-9]{64}$/);
  assert.notEqual(db.prepare("SELECT inviteToken FROM internal_team WHERE id = ?").get(anaId).inviteToken, token);
  assert.equal((await req("/gestao/team-stats", { cookie: empA })).corpo.pendingInvites, 1);

  r = await req(`/equipe/convite/${token}`);
  assert.equal(r.status, 200);
  assert.equal(r.corpo.empresa, "Empresa A");
  assert.equal(r.corpo.contaExiste, false);
  assert.equal((await req(`/equipe/convite/${"0".repeat(64)}`)).status, 404);

  // Cadastro simplificado: senha curta e termos recusados.
  assert.equal((await req(`/equipe/convite/${token}/cadastro`, { body: { senha: "123", aceitouTermos: true } })).status, 400);
  assert.equal((await req(`/equipe/convite/${token}/cadastro`, { body: { senha: "senha-forte-1" } })).status, 400);
  r = await req(`/equipe/convite/${token}/cadastro`, { body: { senha: "senha-forte-1", aceitouTermos: true } });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal(r.corpo.role, "membro", "conta de equipe interna, não de profissional");
  assert.ok(r.cookie?.startsWith("sm_token="));
  const membro = assinar({ id: r.corpo.id, role: "membro", entityId: null });
  assert.equal(db.prepare("SELECT COUNT(*) n FROM applications").get().n, 0, "não entra nas campanhas");
  assert.equal((await req("/equipe/emp-a/eu", { cookie: membro })).status, 200);
  assert.equal((await req("/equipe/emp-a/metas", { cookie: membro })).status, 403, "só o que foi liberado");
  assert.equal((await req("/auth/login", { body: { email: "ana@time.invalid", senha: "senha-forte-1" } })).status, 200);

  // O link vale uma vez; quem já tem acesso não recebe outro convite.
  assert.equal((await req(`/equipe/convite/${token}/cadastro`, { body: { senha: "senha-forte-1", aceitouTermos: true } })).status, 404);
  assert.equal((await req(`/gestao/team/${anaId}/invite`, { cookie: empA, body: {} })).status, 409);

  // Desativar revoga o acesso; reativar devolve.
  await req(`/gestao/team/${anaId}/status`, { cookie: empA, body: { status: "deactivated" } });
  assert.equal((await req("/equipe/emp-a/eu", { cookie: membro })).status, 403);
  await req(`/gestao/team/${anaId}/status`, { cookie: empA, body: { status: "active" } });
  assert.equal((await req("/equipe/emp-a/eu", { cookie: membro })).status, 200);

  // Quem já tem conta (profissional) aceita com ela, sem mudar o tipo da conta.
  db.prepare("INSERT INTO sellers (id, nome, email, whats, status, criadoEm) VALUES ('s-bruno', 'Bruno', 'bruno@time.invalid', '', 'aprovado', ?)").run(agora);
  db.prepare("INSERT INTO users (id, email, senha, role, entityId, criadoEm) VALUES ('u-bruno', 'bruno@time.invalid', ?, 'vendedor', 's-bruno', ?)").run(bcrypt.hashSync("senha-do-bruno", 4), agora);
  r = await req("/gestao/team", { cookie: empA, body: { name: "Bruno Lima", email: "bruno@time.invalid" } });
  const tokenBruno = (await req(`/gestao/team/${r.corpo.id}/invite`, { cookie: empA, body: {} })).corpo.link.split("/time/")[1];
  assert.equal((await req(`/equipe/convite/${tokenBruno}`)).corpo.contaExiste, true);
  assert.equal((await req(`/equipe/convite/${tokenBruno}/cadastro`, { body: { senha: "outra-senha-1", aceitouTermos: true } })).status, 409);
  const bruno = assinar({ id: "u-bruno", role: "vendedor", entityId: "s-bruno" });
  assert.equal((await req(`/equipe/convite/${tokenBruno}/aceitar`, { cookie: bruno, body: {} })).status, 200);
  assert.equal(db.prepare("SELECT role FROM users WHERE id = 'u-bruno'").get().role, "vendedor");

  // E-mail de conta de empresa não vira colaborador.
  r = await req("/gestao/team", { cookie: empA, body: { name: "Dono", email: "dono@a.invalid" } });
  assert.equal((await req(`/gestao/team/${r.corpo.id}/invite`, { cookie: empA, body: {} })).status, 409);

  // Excluir remove o vínculo e o acesso, mas preserva a ficha e o histórico.
  r = await req(`/gestao/team/${anaId}`, { cookie: empA, method: "DELETE" });
  assert.equal(r.status, 200);
  assert.equal(db.prepare("SELECT status FROM internal_team WHERE id = ?").get(anaId).status, "removed");
  assert.equal((await req("/equipe/emp-a/eu", { cookie: membro })).status, 403);
  assert.ok(!(await req("/gestao/team", { cookie: empA })).corpo.some((m) => m.id === anaId));
});
