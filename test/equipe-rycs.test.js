import test from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { subirServidor, assinar, cliente } from "./apoio/servidor.js";

// Equipe RYCS (CS) no admin: convite, senha própria, entrada sem a chave e
// acesso limitado a roteiro, links de onboarding e consulta de empresas.

test("equipe RYCS: convite, login no admin sem chave e bloqueio do resto", async (t) => {
  const { base, dbPath } = await subirServidor(t, { ADMIN_SECURITY_KEY: "chave-teste" });
  const req = cliente(base);
  const db = new Database(dbPath);
  t.after(() => db.close());
  const agora = Date.now();
  db.prepare("INSERT INTO companies (id, nome, produto, saldo, criadoEm) VALUES ('emp-a', 'Empresa A', 'Produto', 999, ?)").run(agora);
  db.prepare("INSERT INTO users (id, email, senha, role, entityId, criadoEm) VALUES ('u-emp', 'dono@a.invalid', 'x', 'empresa', 'emp-a', ?)").run(agora);
  const admin = assinar({ id: "admin-teste", role: "admin", entityId: null });
  const empresa = assinar({ id: "u-emp", role: "empresa", entityId: "emp-a" });

  // Só o admin convida.
  let r = await req("/admin/equipe/convites", { cookie: empresa, body: { nome: "Gabriely", email: "cs@rycs.invalid" } });
  assert.equal(r.status, 403);
  r = await req("/admin/equipe/convites", { cookie: admin, body: { nome: "Gabriely", email: "dono@a.invalid" } });
  assert.equal(r.status, 409);
  r = await req("/admin/equipe/convites", { cookie: admin, body: { nome: "Gabriely", email: "CS@rycs.invalid" } });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  const token = r.corpo.link.split("/equipe/")[1];
  assert.match(token, /^[a-f0-9]{64}$/);
  assert.ok(!db.prepare("SELECT 1 FROM equipe_convites WHERE tokenHash = ?").get(token), "token guardado só como hash");

  // Abrir e aceitar: senha curta e termos voltam com o campo.
  r = await req(`/auth/convite-equipe/${token}`);
  assert.deepEqual(r.corpo, { nome: "Gabriely", email: "cs@rycs.invalid", pedeEmail: false });
  r = await req(`/auth/convite-equipe/${token}`, { body: { senha: "1234567", aceitouTermos: true } });
  assert.equal(r.corpo.campo, "senha");
  r = await req(`/auth/convite-equipe/${token}`, { body: { senha: "senha-da-cs-1" } });
  assert.equal(r.corpo.campo, "termos");
  r = await req(`/auth/convite-equipe/${token}`, { body: { senha: "senha-da-cs-1", aceitouTermos: true } });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal(r.corpo.role, "cs");
  r = await req(`/auth/convite-equipe/${token}`, { body: { senha: "senha-da-cs-1", aceitouTermos: true } });
  assert.equal(r.status, 404, "convite vale uma vez");

  // Entrada da plataforma: a equipe entra sem a chave; admin continua exigindo.
  r = await req("/auth/admin/login", { body: { email: "cs@rycs.invalid", senha: "errada" } });
  assert.equal(r.status, 401);
  r = await req("/auth/admin/login", { body: { email: "cs@rycs.invalid", senha: "senha-da-cs-1" } });
  assert.equal(r.status, 200);
  assert.equal(r.corpo.role, "cs");
  const cs = r.cookie;
  r = await req("/auth/login", { body: { email: "cs@rycs.invalid", senha: "senha-da-cs-1" } });
  assert.equal(r.status, 200, "login comum devolve o papel; a tela de empresa/profissional recusa outro papel");

  // O que ela pode: estado vazio, links de onboarding e consulta de empresas sem dado financeiro.
  r = await req("/state", { cookie: cs });
  assert.equal(r.status, 200);
  assert.deepEqual(r.corpo.companies, []);
  r = await req("/admin/onboarding-convites", { cookie: cs, body: { email: "nova@empresa.invalid", comTrial: false } });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  r = await req("/admin/onboarding-convites", { cookie: cs });
  assert.equal(r.status, 200);
  r = await req("/equipe/empresas", { cookie: cs });
  assert.equal(r.status, 200);
  assert.equal(r.corpo.empresas[0].nome, "Empresa A");
  assert.equal(r.corpo.empresas[0].email, "dono@a.invalid");
  assert.equal(r.corpo.empresas[0].saldo, undefined);

  // O que ela não pode: telas de admin, financeiro e rotas que só barram empresa/profissional.
  for (const [caminho, opcoes] of [
    ["/admin/equipe", {}],
    ["/admin/colaboradores", {}],
    ["/admin/onboarding/metricas", {}],
    ["/withdrawals", {}],
    ["/applications", { method: "PATCH", body: { sellerId: "x", companyId: "emp-a", status: "aprovado" } }],
  ]) {
    r = await req(caminho, { cookie: cs, ...opcoes });
    assert.equal(r.status, 403, `${caminho} deveria ser 403 e foi ${r.status}`);
  }

  // Suspender tira o acesso na hora; reativar devolve.
  const userId = db.prepare("SELECT id FROM users WHERE email = 'cs@rycs.invalid'").get().id;
  r = await req(`/admin/equipe/${userId}/acesso`, { cookie: admin, body: { ativo: false } });
  assert.equal(r.status, 200);
  r = await req("/equipe/empresas", { cookie: cs });
  assert.equal(r.status, 401);
  r = await req("/auth/me", { cookie: cs });
  assert.equal(r.status, 401);
  r = await req("/auth/admin/login", { body: { email: "cs@rycs.invalid", senha: "senha-da-cs-1" } });
  assert.equal(r.status, 401);
  await req(`/admin/equipe/${userId}/acesso`, { cookie: admin, body: { ativo: true } });
  r = await req("/equipe/empresas", { cookie: cs });
  assert.equal(r.status, 200);

  // Admin vê a equipe.
  r = await req("/admin/equipe", { cookie: admin });
  assert.equal(r.corpo.membros[0].nome, "Gabriely");
  assert.equal(r.corpo.membros[0].email, "cs@rycs.invalid");

  // Admin sem a chave continua barrado.
  db.prepare("INSERT INTO users (id, email, senha, role, entityId, criadoEm) VALUES ('u-adm', 'adm@rycs.invalid', ?, 'admin', NULL, ?)")
    .run((await import("bcryptjs")).default.hashSync("senha-admin", 4), agora);
  r = await req("/auth/admin/login", { body: { email: "adm@rycs.invalid", senha: "senha-admin" } });
  assert.equal(r.status, 401);
  r = await req("/auth/admin/login", { body: { email: "adm@rycs.invalid", senha: "senha-admin", chave: "chave-teste" } });
  assert.equal(r.status, 200);
});
