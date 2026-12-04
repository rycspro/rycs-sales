import test from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { subirServidor, cliente } from "./apoio/servidor.js";
import { agruparPorOperacao, descricaoDaFuncao, tituloBaseOperacao, tituloFuncaoOperacao } from "../shared/operacaoCampanha.js";

const logo = { mimetype: "image/png", base64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==" };
const etapasPipeline = [{ id: "novo", nome: "Novo" }, { id: "fechado", nome: "Fechado" }];

async function empresaPronta(t, saldo) {
  const { base, dbPath } = await subirServidor(t);
  const req = cliente(base);
  const email = `lote${Math.random().toString(36).slice(2)}@exemplo.invalid`;
  const r = await req("/auth/register", { body: { role: "empresa", email, senha: "12345678", whats: "11933333391", nome: "Empresa Lote", logo, aceitouTermos: true } });
  const ck = r.cookie;
  const db = new Database(dbPath);
  db.prepare("UPDATE companies SET statusCadastro = 'aprovada', assinatura = 'pro', saldo = ?, saldoReservado = 0").run(saldo);
  db.prepare("INSERT OR REPLACE INTO company_billing (companyId, billing_status, access_status) SELECT id, 'isenta', 'ativo' FROM companies").run();
  return { req, ck, db };
}

async function criarOperacao(req, ck, funcoes = ["sdr", "closer"], orcamento = 100) {
  const op = await req("/operacoes", { cookie: ck, body: { nome: "Operação Lote" } });
  const ids = [];
  for (const [i, funcao] of funcoes.entries()) {
    const r = await req("/campaigns", { cookie: ck, body: {
      titulo: tituloFuncaoOperacao("Operação Lote", funcao), objetivo: "vendas", estruturaComercial: "operacao",
      operacaoId: op.corpo.id, funcao, ordemOperacao: i, orcamento, etapasPipeline, tarefas: { agendamento: 10 },
    } });
    assert.equal(r.status, 200, JSON.stringify(r.corpo));
    ids.push(r.corpo.id);
  }
  return { operacaoId: op.corpo.id, ids };
}


test("publicar a operação ativa todas as funções uma vez, sem duplicar nem reservar duas vezes", async (t) => {
  const { req, ck, db } = await empresaPronta(t, 1000);
  const { operacaoId, ids } = await criarOperacao(req, ck);

  // A mesma função não ganha um segundo registro na operação.
  const dup = await req("/campaigns", { cookie: ck, body: { titulo: "Operação Lote — SDR", estruturaComercial: "operacao", operacaoId, funcao: "sdr" } });
  assert.equal(dup.status, 409);
  assert.equal(dup.corpo.existenteId, ids[0]);

  // Cliques repetidos / novas tentativas: o resultado é o mesmo.
  const [a, b] = await Promise.all([
    req("/campaigns/publicar-lote", { cookie: ck, body: { ids } }),
    req("/campaigns/publicar-lote", { cookie: ck, body: { ids } }),
  ]);
  assert.equal(a.status, 200, JSON.stringify(a.corpo));
  assert.equal(b.status, 200, JSON.stringify(b.corpo));
  const c = await req("/campaigns/publicar-lote", { cookie: ck, body: { ids } });
  assert.deepEqual(c.corpo.publicadas, []);
  await req(`/campaigns/${ids[0]}/status`, { cookie: ck, body: { status: "ativa" } });

  const linhas = db.prepare("SELECT id, status FROM campaigns WHERE operacaoId = ?").all(operacaoId);
  assert.equal(linhas.length, 2);
  assert.ok(linhas.every((l) => l.status === "ativa"));
  const emp = db.prepare("SELECT saldoReservado FROM companies WHERE id = (SELECT companyId FROM campaigns WHERE id = ?)").get(ids[0]);
  assert.equal(emp.saldoReservado, 200, "verba reservada uma vez por função");
});

test("saldo insuficiente para a operação inteira não publica nenhuma função", async (t) => {
  const { req, ck, db } = await empresaPronta(t, 150);
  const { operacaoId, ids } = await criarOperacao(req, ck);
  const r = await req("/campaigns/publicar-lote", { cookie: ck, body: { ids } });
  assert.equal(r.status, 422);
  assert.equal(r.corpo.acao, "adicionar-saldo");
  assert.equal(r.corpo.faltante, 50);
  assert.ok(db.prepare("SELECT status FROM campaigns WHERE operacaoId = ?").all(operacaoId).every((l) => l.status === "rascunho"));
  assert.equal(db.prepare("SELECT saldoReservado FROM companies WHERE id = (SELECT companyId FROM campaigns WHERE id = ?)").get(ids[0]).saldoReservado, 0);
});

test("publicar uma função não ativa as outras sem reservar verba", async (t) => {
  const { req, ck, db } = await empresaPronta(t, 1000);
  const { operacaoId, ids } = await criarOperacao(req, ck);
  db.prepare("INSERT INTO vinculos_campanhas (id, companyId, operacaoId, campanhaOrigemId, campanhaDestinoId, criadoEm) SELECT 'v1', companyId, operacaoId, ?, ?, 1 FROM campaigns WHERE id = ?").run(ids[0], ids[1], ids[0]);
  const r = await req(`/campaigns/${ids[0]}/status`, { cookie: ck, body: { status: "ativa" } });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  const st = Object.fromEntries(db.prepare("SELECT id, status FROM campaigns WHERE operacaoId = ?").all(operacaoId).map((l) => [l.id, l.status]));
  assert.equal(st[ids[0]], "ativa");
  assert.equal(st[ids[1]], "rascunho");
  assert.equal(db.prepare("SELECT saldoReservado FROM companies WHERE id = (SELECT companyId FROM campaigns WHERE id = ?)").get(ids[0]).saldoReservado, 100);
});

test("agrupamento: operação vira um item; título base sem sufixos de função", () => {
  assert.equal(tituloBaseOperacao("Vendas — SDR — SDR — CLOSER"), "Vendas");
  assert.equal(tituloBaseOperacao("Pré-venda - inbound"), "Pré-venda - inbound");
  const itens = agruparPorOperacao([
    { id: "a", estruturaComercial: "operacao", operacaoId: "o1", funcao: "closer", ordemOperacao: 1, status: "rascunho", titulo: "X — CLOSER" },
    { id: "b", titulo: "Avulsa", status: "ativa" },
    { id: "c", estruturaComercial: "operacao", operacaoId: "o1", funcao: "sdr", ordemOperacao: 0, status: "ativa", titulo: "X — SDR" },
  ]);
  assert.equal(itens.length, 2);
  assert.equal(itens[0].tipo, "operacao");
  assert.deepEqual(itens[0].membros.map((m) => m.id), ["c", "a"]);
  assert.equal(itens[0].status, "ativa");
  assert.equal(itens[0].titulo, "X");
});

test("descrição gerada da operação vira a de cada função; texto da empresa fica igual", () => {
  const sdr = 'Profissional na função de SDR responsável por qualificar leads, fazer ligações de prospecção, enviar mensagens e agendar reuniões para o time de vendas do produto/serviço "X".';
  assert.equal(descricaoDaFuncao(sdr, "closer"), 'Profissional na função de CLOSER responsável por conduzir reuniões de vendas, apresentar propostas, negociar e fechar contratos do produto/serviço "X".');
  assert.equal(descricaoDaFuncao(sdr, "sdr"), sdr);
  assert.equal(descricaoDaFuncao("Vaga escrita pela empresa.", "closer"), "Vaga escrita pela empresa.");
});
