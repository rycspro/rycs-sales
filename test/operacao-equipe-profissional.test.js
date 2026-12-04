import test from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { subirServidor, cliente } from "./apoio/servidor.js";
import { tituloFuncaoOperacao } from "../shared/operacaoCampanha.js";

const logo = { mimetype: "image/png", base64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==" };
const etapasPipeline = [{ id: "novo", nome: "Novo" }, { id: "fechado", nome: "Fechado" }];
const rnd = () => Math.random().toString(36).slice(2);

async function cenario(t) {
  const { base, dbPath } = await subirServidor(t);
  const req = cliente(base);
  const emp = await req("/auth/register", { body: { role: "empresa", email: `eq${rnd()}@exemplo.invalid`, senha: "12345678", whats: "11933333391", nome: "Empresa Equipe", logo, aceitouTermos: true } });
  const ck = emp.cookie;
  const db = new Database(dbPath);
  t.after(() => db.close());
  db.prepare("UPDATE companies SET statusCadastro = 'aprovada', assinatura = 'pro', saldo = 1000, saldoReservado = 0").run();
  db.prepare("INSERT OR REPLACE INTO company_billing (companyId, billing_status, access_status) SELECT id, 'isenta', 'ativo' FROM companies").run();
  const op = await req("/operacoes", { cookie: ck, body: { nome: "Operação Equipe" } });
  const ids = [];
  for (const [i, funcao] of ["sdr", "closer"].entries()) {
    const r = await req("/campaigns", { cookie: ck, body: {
      titulo: tituloFuncaoOperacao("Operação Equipe", funcao), objetivo: "vendas", estruturaComercial: "operacao",
      operacaoId: op.corpo.id, funcao, ordemOperacao: i, orcamento: 100, vagas: 1, etapasPipeline, tarefas: { agendamento: 10 },
    } });
    assert.equal(r.status, 200, JSON.stringify(r.corpo));
    ids.push(r.corpo.id);
  }
  const pub = await req("/campaigns/publicar-lote", { cookie: ck, body: { ids } });
  assert.equal(pub.status, 200, JSON.stringify(pub.corpo));
  db.prepare("UPDATE campaigns SET status = 'ativa', vagas = 1 WHERE operacaoId = ?").run(op.corpo.id);
  db.prepare("DELETE FROM vinculos_campanhas WHERE operacaoId = ?").run(op.corpo.id);
  db.prepare("INSERT INTO vinculos_campanhas (id, companyId, operacaoId, campanhaOrigemId, campanhaDestinoId, criadoEm) SELECT 'v-eq', companyId, operacaoId, ?, ?, 1 FROM campaigns WHERE id = ?").run(ids[0], ids[1], ids[0]);
  const profissional = async (nome) => {
    const r = await req("/auth/register", { body: { role: "vendedor", email: `${nome.toLowerCase()}${rnd()}@exemplo.invalid`, senha: "123456", nome, aceitouTermos: true } });
    assert.equal(r.status, 200, JSON.stringify(r.corpo));
    const sid = db.prepare("SELECT entityId FROM users WHERE email LIKE ?").get(`${nome.toLowerCase()}%`).entityId;
    db.prepare("UPDATE sellers SET status = 'aprovado' WHERE id = ?").run(sid);
    return { ck: r.cookie, id: sid };
  };
  return { req, ck, db, operacaoId: op.corpo.id, sdrCamp: ids[0], closerCamp: ids[1], profissional };
}

test("empresa + SDR + Closer: candidatura por função, dependência de agendamento e aviso ao formar a equipe", async (t) => {
  const { req, ck, db, operacaoId, sdrCamp, closerCamp, profissional } = await cenario(t);
  const sdr = await profissional("Sara");
  const closer = await profissional("Caio");
  const curioso = await profissional("Zeca");

  // SDR se candidata primeiro (qualquer ordem) e é aprovado pela empresa.
  const a1 = await req(`/campaigns/${sdrCamp}/apply`, { cookie: sdr.ck, body: { mensagem: "SDR" } });
  assert.equal(a1.status, 200, JSON.stringify(a1.corpo));
  // Mesma pessoa não entra em outra função da mesma equipe.
  const dup = await req(`/campaigns/${closerCamp}/apply`, { cookie: sdr.ck, body: {} });
  assert.equal(dup.status, 409);
  assert.match(dup.corpo.error, /já faz parte desta equipe como SDR/);
  const ap1 = await req(`/campaigns/${sdrCamp}/applications/${a1.corpo.id}`, { cookie: ck, method: "PATCH", body: { status: "aprovado" } });
  assert.equal(ap1.status, 200, JSON.stringify(ap1.corpo));

  // SDR sozinho: pode trabalhar, mas não agendar.
  let eq = await req(`/operacoes/${operacaoId}/equipe`, { cookie: sdr.ck });
  assert.equal(eq.status, 200);
  assert.equal(eq.corpo.status, "em_formacao");
  assert.equal(eq.corpo.minha.disponibilidade.status, "disponivel");
  assert.equal(eq.corpo.minha.disponibilidade.parcial, true);
  const ag = await req(`/campaigns/${sdrCamp}/agendar`, { cookie: sdr.ck, body: {} });
  assert.equal(ag.status, 422);
  assert.equal(ag.corpo.dependencia.length, 1);
  assert.match(ag.corpo.error, /Agendamentos ficam liberados/);

  // Quem não é da equipe não vê nomes.
  const fora = await req(`/operacoes/${operacaoId}/equipe`, { cookie: curioso.ck });
  assert.ok(fora.corpo.funcoes.every((f) => f.profissionais.length === 0));
  assert.equal(fora.corpo.minha, null);

  // Closer entra: o SDR é avisado e o agendamento deixa de ser bloqueado pela dependência.
  const a2 = await req(`/campaigns/${closerCamp}/apply`, { cookie: closer.ck, body: {} });
  assert.equal(a2.status, 200);
  // Vaga única: um segundo closer não entra depois da aprovação.
  await req(`/campaigns/${closerCamp}/applications/${a2.corpo.id}`, { cookie: ck, method: "PATCH", body: { status: "aprovado" } });
  const cheia = await req(`/campaigns/${closerCamp}/apply`, { cookie: curioso.ck, body: {} });
  assert.equal(cheia.status, 422);
  const sdrUser = db.prepare("SELECT id FROM users WHERE entityId = ?").get(sdr.id).id;
  const aviso = db.prepare("SELECT titulo FROM notifications WHERE userId = ? AND titulo = 'Agendamentos liberados'").get(sdrUser);
  assert.ok(aviso, "SDR avisado quando o Closer é aprovado");
  const ag2 = await req(`/campaigns/${sdrCamp}/agendar`, { cookie: sdr.ck, body: {} });
  assert.notEqual(ag2.status, 422, JSON.stringify(ag2.corpo));

  // Closer vê a equipe com o SDR e aguarda oportunidades (sem fonte própria).
  eq = await req(`/operacoes/${operacaoId}/equipe`, { cookie: closer.ck });
  assert.equal(eq.corpo.minha.funcao, "closer");
  assert.equal(eq.corpo.minha.disponibilidade.status, "aguardando_oportunidades");
  assert.deepEqual(eq.corpo.funcoes.find((f) => f.funcao === "sdr").profissionais.map((p) => p.nome), ["Sara"]);
  assert.notEqual(eq.corpo.status, "em_formacao");

  // Aprovação não cria campanhas novas.
  assert.equal(db.prepare("SELECT COUNT(*) n FROM campaigns WHERE operacaoId = ?").get(operacaoId).n, 2);
});

test("função só com equipe interna não aceita candidatura", async (t) => {
  const { req, db, closerCamp, profissional } = await cenario(t);
  db.prepare("UPDATE campaigns SET origemProfissionais = 'interno' WHERE id = ?").run(closerCamp);
  const p = await profissional("Ivo");
  const r = await req(`/campaigns/${closerCamp}/apply`, { cookie: p.ck, body: {} });
  assert.equal(r.status, 422);
});
