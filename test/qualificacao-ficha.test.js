import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "rycs-qualif-"));
Object.assign(process.env, { DB_PATH: join(dir, "test.db"), JWT_SECRET: "segredo-qualif", NODE_ENV: "test", ANTHROPIC_API_KEY: "", RESEND_API_KEY: "", ARQUIVOS_DIR: join(dir, "arquivos") });

const {
  analisarFicha, listarRequisitos, importarUmaPorLinha, interpretarQuestionario, mesclarPerguntas, normalizarConfig, percentualValido, descricoesStatus, validarValor,
} = await import("../shared/qualificacaoFicha.js");
const { default: db, uid, agora } = await import("../server/db.js");
const svc = await import("../server/services/qualificacaoLeads.js");
test.after(() => rmSync(dir, { recursive: true, force: true }));

const perguntas = [
  { id: "p1", texto: "Tem necessidade?", tipo: "sim_nao", obrigatoria: true, ordem: 1 },
  { id: "p2", texto: "Prazo", tipo: "escolha_unica", opcoes: ["Imediato", "Sem previsão"], ordem: 2 },
  { id: "p3", texto: "Orçamento", tipo: "valor_monetario", ordem: 3 },
];
const config = {
  ativa: true,
  categorias: ["perguntas", "documentos"],
  documentos: [{ id: "d1", nome: "Conta de energia", obrigatorio: true, minimo: 1, formatos: ["pdf"] }],
  criterios: [
    { id: "c1", nome: "Necessidade", grupo: "Necessidade comercial", requisitoId: "p1", condicao: "sim", peso: 3, obrigatorio: true, eliminatorio: true },
    { id: "c2", nome: "Prazo", grupo: "Intenção", requisitoId: "p2", positivas: ["Imediato"], peso: 2 },
    { id: "c3", nome: "Orçamento", grupo: "Investimento", requisitoId: "p3", condicao: "maior_que", respostaEsperada: "1000", peso: 1 },
    { id: "c4", nome: "Conta validada", grupo: "Evidências", requisitoId: "d1", peso: 2, obrigatorio: true },
  ],
  percentualMinimo: 70,
};
const doc = (validacao) => ({ d1: [{ id: "a1", validacao }] });

test("resposta ausente nunca conta como positiva e obrigatório faltando deixa pendente", () => {
  const r = analisarFicha({ config, perguntas, ficha: { respostas: { p2: "Imediato" } } });
  assert.equal(r.status, "pendente_analise");
  assert.equal(r.aderencia, 25); // só o prazo (2 de 8)
  assert.ok(r.obrigatoriosFaltando.some((o) => o.id === "p1"));
});

test("critério eliminatório comprovado desqualifica mesmo com o resto atendido", () => {
  const r = analisarFicha({ config, perguntas, ficha: { respostas: { p1: "Não", p2: "Imediato", p3: "5000" }, arquivos: doc("validado") } });
  assert.equal(r.status, "nao_qualificado");
  assert.match(r.motivos[0], /eliminatório/);
});

test("evidência obrigatória não validada impede a aprovação (vai para análise)", () => {
  const r = analisarFicha({ config, perguntas, ficha: { respostas: { p1: "Sim", p2: "Imediato", p3: "5000" }, arquivos: doc("pendente") } });
  assert.equal(r.status, "pendente_analise");
  assert.equal(r.statusValidacao, "pendente");
  assert.equal(r.proximaAcao, "aguardar_revisao");
});

test("qualifica com aderência acima do mínimo, obrigatórios completos e evidência validada", () => {
  const r = analisarFicha({ config, perguntas, ficha: { respostas: { p1: "Sim", p2: "Imediato", p3: "500" }, arquivos: doc("validado") }, acoes: ["agendamento"] });
  assert.equal(r.aderencia, 88); // 7 de 8
  assert.equal(r.status, "qualificado");
  assert.equal(r.proximaAcao, "agendar_reuniao");
  assert.deepEqual(r.criterios.map((c) => c.nome), ["Necessidade comercial", "Intenção", "Investimento", "Evidências"]);
});

test("abaixo do mínimo não qualifica; preencher tudo não basta", () => {
  const r = analisarFicha({ config: { ...config, percentualMinimo: 95 }, perguntas, ficha: { respostas: { p1: "Sim", p2: "Sem previsão", p3: "500" }, arquivos: doc("validado") } });
  assert.equal(r.preenchimento, 100);
  assert.equal(r.status, "nao_qualificado");
});

test("sem critérios não há pontuação: vai para revisão", () => {
  const r = analisarFicha({ config: { ...config, criterios: [] }, perguntas, ficha: { respostas: { p1: "Sim" } } });
  assert.equal(r.aderencia, null);
  assert.equal(r.status, "pendente_analise");
});

test("categorias não selecionadas não aparecem na ficha; percentual em passos de 5 entre 10 e 100", () => {
  const reqs = listarRequisitos({ ...config, categorias: ["documentos"] }, perguntas);
  assert.deepEqual(reqs.map((r) => r.id), ["d1"]);
  assert.equal(percentualValido(72), 70);
  assert.equal(percentualValido(3), 10);
  assert.equal(percentualValido(140), 100);
  assert.match(descricoesStatus(80).qualificado, /80%/);
});

test("importação em massa: uma por linha, sem IA e sem duplicar", () => {
  const r = importarUmaPorLinha("1. Qual o porte?\n- Tem CNPJ?\n\nQual o porte?\n", { formato: "texto_curto", obrigatorias: true, existentes: [{ texto: "Tem CNPJ?" }] });
  assert.deepEqual(r.map((p) => p.texto), ["Qual o porte?"]);
  assert.equal(r[0].obrigatoria, true);
});

test("importação inteligente: numeração e alternativas viram pergunta de seleção", () => {
  const texto = "1) Qual o tipo de imóvel?\n a) Casa\n b) Apartamento\n c) Comercial\n2. Possui telhado próprio?\n a) Sim\n b) Não\n3. Quantos funcionários a empresa tem?\n4. Qual o valor médio da conta de luz?";
  const r = interpretarQuestionario(texto);
  assert.equal(r.length, 4);
  assert.equal(r[0].tipo, "escolha_unica");
  assert.deepEqual(r[0].opcoes, ["Casa", "Apartamento", "Comercial"]);
  assert.equal(r[1].tipo, "sim_nao");
  assert.equal(r[2].tipo, "numero");
  assert.equal(r[3].tipo, "valor_monetario");
  const unidas = mesclarPerguntas([{ texto: "Qual o tipo de imóvel?" }], r);
  assert.equal(unidas.length, 4);
  assert.deepEqual(unidas.map((p) => p.ordem), [1, 2, 3, 4]);
});

test("validação de links e dados complementares", () => {
  assert.equal(validarValor({ categoria: "links" }, "minhaempresa.com.br"), "");
  assert.equal(validarValor({ categoria: "links" }, "não é link"), "Link inválido.");
  assert.equal(validarValor({ categoria: "dados", formato: "email" }, "x@y"), "E-mail inválido.");
  assert.equal(normalizarConfig({ categorias: ["perguntas", "invalida"] }).categorias.length, 1);
});

// ── Serviço: ficha por lead, revisão e remuneração ─────────────────────
const companyId = uid(), sellerA = uid(), sellerB = uid(), campaignId = uid();
db.prepare("INSERT INTO companies (id, nome, produto, criadoEm) VALUES (?, 'Solar X', 'Energia solar', ?)").run(companyId, agora());
for (const [id, n] of [[sellerA, "SDR"], [sellerB, "Closer"]]) db.prepare("INSERT INTO sellers (id, nome, email, whats, criadoEm) VALUES (?, ?, ?, '1', ?)").run(id, n, `${id}@x.invalid`, agora());
db.prepare("INSERT INTO campaigns (id, companyId, titulo, criadoEm, status, perguntasQualificacao, qualificacaoConfig) VALUES (?, ?, 'C', ?, 'ativa', ?, ?)")
  .run(campaignId, companyId, agora(), JSON.stringify(perguntas), JSON.stringify(config));
const campanha = () => db.prepare("SELECT * FROM campaigns WHERE id = ?").get(campaignId);
const novoLead = () => { const id = uid(); db.prepare("INSERT INTO leads (id, sellerId, companyId, campaignId, nome, origem, criadoEm, atualizadoEm) VALUES (?, ?, ?, ?, ?, 'loja_leads', ?, ?)").run(id, sellerA, companyId, campaignId, `Lead ${id.slice(0, 4)}`, agora(), agora()); return id; };
const lerLead = (id) => db.prepare("SELECT * FROM leads WHERE id = ?").get(id);
const vendedorA = { role: "vendedor", entityId: sellerA }, vendedorB = { role: "vendedor", entityId: sellerB }, empresa = { role: "empresa", entityId: companyId };

test("500 leads da Loja de Leads: cada um tem a própria ficha", () => {
  const ids = Array.from({ length: 500 }, novoLead);
  svc.salvarRespostas(lerLead(ids[0]), campanha(), vendedorA, { p1: "Sim" });
  svc.salvarRespostas(lerLead(ids[499]), campanha(), vendedorA, { p1: "Não", inexistente: "x" });
  assert.equal(svc.lerFicha(lerLead(ids[0])).respostas.p1, "Sim");
  assert.equal(svc.lerFicha(lerLead(ids[499])).respostas.p1, "Não");
  assert.equal(svc.lerFicha(lerLead(ids[499])).respostas.inexistente, undefined);
  assert.deepEqual(svc.lerFicha(lerLead(ids[250])).respostas, {});
  assert.equal(lerLead(ids[0]).qualificacaoStatus, "em_preenchimento");
  assert.equal(lerLead(ids[250]).qualificacaoStatus, "nao_iniciado");
});

test("fluxo completo: análise, revisão de evidência, transferência e pagamento único", async () => {
  const leadId = novoLead();
  svc.salvarRespostas(lerLead(leadId), campanha(), vendedorA, { p1: "Sim", p2: "Imediato", p3: "5000" });
  db.prepare("INSERT INTO lead_ficha_arquivos (id, leadId, campaignId, companyId, requisitoId, nome, mimetype, tamanho, chave, autorId, autorRole, criadoEm) VALUES ('arq1', ?, ?, ?, 'd1', 'conta.pdf', 'application/pdf', 10, 'x', ?, 'vendedor', ?)")
    .run(leadId, campaignId, companyId, sellerA, agora());

  let a = await svc.analisarEGravar(lerLead(leadId), campanha(), vendedorA, { usarIA: false });
  assert.equal(a.status, "pendente_analise", "evidência ainda não validada");
  assert.deepEqual(svc.bloqueioLeadQualificado({ campanha: campanha(), sellerId: sellerA, leadId }).status, 422);

  // Empresa valida a evidência (revisão registrada) e a ficha é reanalisada.
  assert.throws(() => svc.revisarManualmente(lerLead(leadId), empresa, { status: "qualificado" }), /justificativa/);
  svc.revisarManualmente(lerLead(leadId), empresa, { validacoes: [{ id: "arq1", validacao: "validado" }] });
  a = await svc.analisarEGravar(lerLead(leadId), campanha(), vendedorA, { usarIA: false });
  assert.equal(a.status, "qualificado");
  assert.equal(lerLead(leadId).qualificacaoAderencia, 100);
  const evento = db.prepare("SELECT dados FROM lead_events WHERE leadId = ? AND tipo = 'qualificacao_analise' ORDER BY criadoEm DESC LIMIT 1").get(leadId);
  assert.equal(JSON.parse(evento.dados).criterios.length, 4, "critérios usados ficam no histórico");

  // Closer recebe o lead por handoff: vê e edita a mesma ficha, sem refazer.
  assert.equal(svc.podeVerFicha(lerLead(leadId), vendedorB), false);
  db.prepare("INSERT INTO lead_events (id, leadId, sellerId, tipo, dados, criadoEm) VALUES (?, ?, ?, 'handoff', ?, ?)").run(uid(), leadId, sellerA, JSON.stringify({ de: sellerA, para: sellerB }), agora());
  assert.equal(svc.podeVerFicha(lerLead(leadId), vendedorB), true);
  assert.equal(svc.lerFicha(lerLead(leadId)).respostas.p3, "5000");

  // Remuneração: só quem qualificou, uma única vez (inclusive após reanálise).
  assert.equal(svc.bloqueioLeadQualificado({ campanha: campanha(), sellerId: sellerB, leadId }).status, 403);
  assert.equal(svc.bloqueioLeadQualificado({ campanha: campanha(), sellerId: sellerA, leadId }), null);
  db.prepare("INSERT INTO submissions (id, sellerId, companyId, campaignId, leadId, tipo, status, criadoEm) VALUES (?, ?, ?, ?, ?, 'lead_qualificado', 'conferido', ?)").run(uid(), sellerA, companyId, campaignId, leadId, agora());
  await svc.analisarEGravar(lerLead(leadId), campanha(), vendedorA, { usarIA: false });
  assert.equal(svc.bloqueioLeadQualificado({ campanha: campanha(), sellerId: sellerA, leadId }).status, 409);
  assert.equal(svc.leadQualificadoJaRemunerado(campaignId, leadId), true);
});

test("lead não qualificado não gera a atividade, mas outras atividades seguem livres", async () => {
  const leadId = novoLead();
  svc.salvarRespostas(lerLead(leadId), campanha(), vendedorA, { p1: "Não" });
  const a = await svc.analisarEGravar(lerLead(leadId), campanha(), vendedorA, { usarIA: false });
  assert.equal(a.status, "nao_qualificado");
  assert.equal(svc.bloqueioLeadQualificado({ campanha: campanha(), sellerId: sellerA, leadId }).status, 422);
  assert.equal(lerLead(leadId).qualificacaoClassificacao, "desqualificado");
});
