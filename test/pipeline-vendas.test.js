import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { analisarPipeline, indicadores, erroMovimento, DIA } from "../shared/pipelineVendas.js";

const dir = mkdtempSync(join(tmpdir(), "rycs-pipeline-"));
Object.assign(process.env, { DB_PATH: join(dir, "test.db"), JWT_SECRET: "segredo-teste-pipeline", NODE_ENV: "test", RESEND_API_KEY: "", ANTHROPIC_API_KEY: "" });
const { default: db } = await import("../server/db.js");
await import("../server/routes/gestaoInterna.js");
const pv = await import("../server/services/pipelineVendas.js");
test.after(() => { db.close(); rmSync(dir, { recursive: true, force: true }); });

const T = Date.now();
const ins = (sql, ...a) => db.prepare(sql).run(...a);
for (const c of ["c1", "c2"]) ins("INSERT INTO companies (id, nome, produto, criadoEm) VALUES (?, ?, 'x', ?)", c, c, T);
ins("INSERT INTO sellers (id, nome, email, whats, status, criadoEm) VALUES ('s1', 'Vera', 's@x.invalid', '', 'aprovado', ?)", T);
ins("INSERT INTO leads (id, sellerId, companyId, nome, telefone, email, etapa, criadoEm, atualizadoEm) VALUES ('l1', 's1', 'c1', 'Ana', '(11) 98888-7777', '', 'contatado', ?, ?)", T, T);
ins("INSERT INTO leads (id, sellerId, companyId, nome, telefone, email, etapa, criadoEm, atualizadoEm) VALUES ('l2', 's1', 'c1', 'Bia', '11977776666', '', 'novo', ?, ?)", T, T);

const pipe = (c) => pv.listarPipelines(c)[0];
const etapa = (c, nome) => pipe(c).etapas.find((e) => e.name === nome);
const opp = (id) => db.prepare("SELECT * FROM sales_opportunities WHERE id = ?").get(id);

test("pipeline padrão com as 8 etapas iniciais, separado por empresa", () => {
  const p = pipe("c1");
  assert.deepEqual(p.etapas.map((e) => e.name), ["Novo lead", "Em contato", "Qualificado", "Reunião agendada", "Em negociação", "Proposta enviada", "Venda realizada", "Perdido"]);
  assert.notEqual(pipe("c2").id, p.id);
  assert.throws(() => pv.listarOportunidades("c2", p.id), /não encontrado/);
});

test("criar oportunidade liga ao lead existente pelo telefone, sem duplicar", () => {
  const r = pv.criarOportunidade("c1", { pipelineId: pipe("c1").id, clienteNome: "Ana Souza", telefone: "11988887777", valor: 1500 });
  assert.equal(r.leadVinculado.id, "l1");
  const o = opp(r.id);
  assert.equal(o.stageId, etapa("c1", "Novo lead").id);
  assert.equal(o.status, "aberta");
  const r2 = pv.criarOportunidade("c1", { pipelineId: pipe("c1").id, clienteNome: "Ana Souza", telefone: "11988887777", valor: 300 });
  assert.equal(r2.outrasDoCliente, 1, "mesmo cliente pode ter várias oportunidades");
  assert.equal(db.prepare("SELECT COUNT(*) n FROM leads WHERE companyId = 'c1'").get().n, 2);
});

test("movimento manual valida perda e venda e registra histórico", () => {
  const p = pipe("c1");
  const { id } = pv.criarOportunidade("c1", { pipelineId: p.id, clienteNome: "Carlos" });
  assert.throws(() => pv.moverOportunidade("c1", id, { stageId: etapa("c1", "Perdido").id }), /motivo/);
  assert.throws(() => pv.moverOportunidade("c1", id, { stageId: etapa("c1", "Venda realizada").id }), /valor/);
  pv.moverOportunidade("c1", id, { stageId: etapa("c1", "Venda realizada").id, valor: 900 });
  assert.equal(opp(id).status, "ganha");
  const hist = pv.detalhe("c1", id).historico;
  assert.ok(hist.some((h) => h.tipo === "etapa" && h.para === "Venda realizada" && !h.automatico));
  assert.equal(db.prepare("SELECT COUNT(*) n FROM remuneracoes").get().n, 0, "movimento manual não gera pagamento");
  assert.throws(() => pv.moverOportunidade("c2", id, { stageId: etapa("c1", "Novo lead").id }), /não encontrada/);
});

test("ação validada move para frente em pipeline híbrido; manual ignora; automático bloqueia arrasto", () => {
  const p = pipe("c1");
  const { id } = pv.criarOportunidade("c1", { pipelineId: p.id, clienteNome: "Bia", telefone: "11977776666" });
  assert.equal(opp(id).leadId, "l2");
  assert.equal(pv.registrarAcaoComercial({ companyId: "c1", leadId: "l2", acao: "reuniao_agendada" }), 1);
  assert.equal(opp(id).stageId, etapa("c1", "Reunião agendada").id);
  pv.registrarAcaoComercial({ companyId: "c1", leadId: "l2", acao: "contato_efetivo" });
  assert.equal(opp(id).stageId, etapa("c1", "Reunião agendada").id, "não volta");
  assert.equal(pv.registrarAcaoComercial({ companyId: "c2", leadId: "l2", acao: "venda_realizada" }), 0, "outra empresa não mexe");

  pv.atualizarPipeline("c1", p.id, { moveMode: "manual" });
  assert.equal(pv.registrarAcaoComercial({ companyId: "c1", leadId: "l2", acao: "proposta_enviada" }), 0);
  pv.atualizarPipeline("c1", p.id, { moveMode: "automatico" });
  assert.throws(() => pv.moverOportunidade("c1", id, { stageId: etapa("c1", "Proposta enviada").id }), /ações validadas/);
  pv.moverOportunidade("c1", id, { stageId: etapa("c1", "Perdido").id, motivoPerda: "preço" });
  pv.atualizarPipeline("c1", p.id, { moveMode: "hibrido" });
});

test("etapas: criar, editar, reordenar e excluir com transferência", () => {
  const p = pipe("c1");
  const nova = pv.criarEtapa("c1", p.id, { name: "Demonstração", color: "#123456" });
  assert.throws(() => pv.criarEtapa("c1", p.id, { name: "Outra", acaoAuto: "reuniao_agendada" }), /já move/);
  pv.atualizarEtapa("c1", nova, { name: "Demo" });
  const ids = pipe("c1").etapas.map((e) => e.id).reverse();
  pv.reordenarEtapas("c1", p.id, ids);
  assert.equal(pipe("c1").etapas[0].id, ids[0]);
  const { id } = pv.criarOportunidade("c1", { pipelineId: p.id, clienteNome: "Dani", stageId: nova });
  assert.throws(() => pv.excluirEtapa("c1", nova), /transferir/);
  pv.excluirEtapa("c1", nova, { transferTo: etapa("c1", "Qualificado").id });
  assert.equal(opp(id).stageId, etapa("c1", "Qualificado").id);
  pv.reordenarEtapas("c1", p.id, pipe("c1").etapas.map((e) => e.id).reverse());
});

test("múltiplos pipelines e importação de leads sem duplicar", () => {
  const id = pv.criarPipeline("c1", { name: "Revendas" });
  assert.equal(pv.listarPipelines("c1").length, 2);
  assert.equal(pv.importarLeads("c1", id), 2);
  assert.equal(pv.importarLeads("c1", id), 0);
  const ops = pv.listarOportunidades("c1", id);
  assert.equal(ops.find((o) => o.leadId === "l1").stageId, pv.listarPipelines("c1")[1].etapas.find((e) => e.name === "Em contato").id);
  assert.equal(ops.find((o) => o.leadId === "l1").responsavelId, "prof:s1");
  assert.throws(() => pv.excluirPipeline("c1", id), /transferir/);
  pv.excluirPipeline("c1", id, { transferTo: pipe("c1").id });
  assert.equal(pv.listarPipelines("c1").length, 1);
});

test("ficha, atividades, follow-up e tarefa interna", () => {
  const p = pipe("c1");
  const { id } = pv.criarOportunidade("c1", { pipelineId: p.id, clienteNome: "Eva", produtos: ["Consultoria", "Consultoria"] });
  pv.registrarAtividade("c1", id, { tipo: "nota", texto: "Pediu desconto" });
  pv.agendarFollowup("c1", id, { quando: T + DIA, acao: "Ligar" });
  const tarefa = pv.criarTarefa("c1", id, { titulo: "Enviar proposta" });
  const d = pv.detalhe("c1", id);
  assert.deepEqual(d.oportunidade.produtos, ["Consultoria"]);
  assert.equal(d.oportunidade.proximaAcao, "Ligar");
  assert.ok(d.tarefas.some((t) => t.id === tarefa));
  assert.ok(d.historico.some((h) => h.tipo === "nota"));
  assert.ok(pv.opcoes("c1").produtos.includes("Consultoria"));
});

test("leitura do pipeline aponta problemas e indicadores somam certo", () => {
  const etapas = [{ id: "a", name: "Novo", acaoAuto: null }, { id: "p", name: "Proposta", acaoAuto: "proposta_enviada" }];
  const agora = T;
  const ops = [
    { id: "1", status: "aberta", stageId: "a", criadoEm: agora - 3 * DIA, etapaDesde: agora - 3 * DIA, responsavelId: null, valor: 100 },
    { id: "2", status: "aberta", stageId: "p", criadoEm: agora - 20 * DIA, etapaDesde: agora - 10 * DIA, ultimaAtividadeEm: agora - 10 * DIA, responsavelId: "time:1", valor: 200, previsaoFechamento: agora + DIA },
    { id: "3", status: "ganha", stageId: "x", valor: 500 },
    { id: "4", status: "perdida", stageId: "y", valor: 50 },
  ];
  const al = analisarPipeline({ ops, etapas, agora });
  assert.deepEqual(al.find((a) => a.tipo === "sem_atendimento").ids, ["1"]);
  assert.deepEqual(al.find((a) => a.tipo === "proposta_sem_retorno").ids, ["2"]);
  const k = indicadores(ops, agora);
  assert.equal(k.abertas, 2);
  assert.equal(k.valorNegociacao, 300);
  assert.equal(k.valorVendas, 500);
  assert.equal(k.conversao, 50);
  assert.equal(k.previsao, 200);
  assert.equal(erroMovimento({ pipeline: { moveMode: "hibrido" }, destino: { tipo: "aberta" } }), null);
});
