// Pipeline de vendas da empresa: pipelines, etapas, oportunidades e histórico.
//
// Isolamento: toda consulta filtra por companyId. Leads, conversas, ligações,
// reuniões, tarefas, pedidos e vendas continuam nas tabelas de origem; a
// oportunidade só aponta para eles (leadId, conversaId, closingId), sem copiar.
// Mover uma oportunidade nunca gera pagamento de campanha.
import db, { uid } from "../db.js";
import {
  ETAPAS_PADRAO, ACOES_AUTOMATICAS, ACAO_POR_ATIVIDADE, MODOS_MOVIMENTACAO, TIPOS_ETAPA, ORIGENS, TIPOS_ATIVIDADE,
  erroMovimento, statusDaEtapa, analisarPipeline,
} from "../../shared/pipelineVendas.js";
import { soDigitos } from "../../shared/canais.js";

export class ErroPipeline extends Error {
  constructor(msg, status = 400, extra = {}) { super(msg); this.status = status; Object.assign(this, extra); }
}

db.exec(`
  CREATE TABLE IF NOT EXISTS sales_pipelines (
    id TEXT PRIMARY KEY,
    companyId TEXT NOT NULL,
    name TEXT NOT NULL,
    moveMode TEXT NOT NULL DEFAULT 'hibrido',
    position INTEGER NOT NULL DEFAULT 0,
    isArchived INTEGER NOT NULL DEFAULT 0,
    createdAt INTEGER NOT NULL,
    updatedAt INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_sales_pipelines_company ON sales_pipelines(companyId, isArchived);

  CREATE TABLE IF NOT EXISTS sales_pipeline_stages (
    id TEXT PRIMARY KEY,
    companyId TEXT NOT NULL,
    pipelineId TEXT NOT NULL,
    name TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '#318CE7',
    tipo TEXT NOT NULL DEFAULT 'aberta',
    acaoAuto TEXT,
    position INTEGER NOT NULL DEFAULT 0,
    isArchived INTEGER NOT NULL DEFAULT 0,
    createdAt INTEGER NOT NULL,
    updatedAt INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_sales_stages_pipeline ON sales_pipeline_stages(pipelineId, isArchived, position);

  CREATE TABLE IF NOT EXISTS sales_opportunities (
    id TEXT PRIMARY KEY,
    companyId TEXT NOT NULL,
    pipelineId TEXT NOT NULL,
    stageId TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'aberta',
    clienteNome TEXT NOT NULL,
    clienteEmpresa TEXT DEFAULT '',
    telefone TEXT DEFAULT '',
    email TEXT DEFAULT '',
    valor REAL NOT NULL DEFAULT 0,
    produtos TEXT NOT NULL DEFAULT '[]',
    origem TEXT NOT NULL DEFAULT 'manual',
    campaignId TEXT,
    leadId TEXT,
    conversaId TEXT,
    responsavelId TEXT,
    responsavelNome TEXT DEFAULT '',
    proximaAcao TEXT DEFAULT '',
    proximaAcaoEm INTEGER,
    previsaoFechamento INTEGER,
    motivoPerda TEXT DEFAULT '',
    etapaDesde INTEGER NOT NULL,
    ultimaAtividadeEm INTEGER,
    ultimaAtividadeTexto TEXT DEFAULT '',
    closingId INTEGER,
    criadoPor TEXT,
    criadoEm INTEGER NOT NULL,
    atualizadoEm INTEGER NOT NULL,
    fechadoEm INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_sales_opps_pipeline ON sales_opportunities(companyId, pipelineId, stageId);
  CREATE INDEX IF NOT EXISTS idx_sales_opps_lead ON sales_opportunities(companyId, leadId);

  CREATE TABLE IF NOT EXISTS sales_opportunity_events (
    id TEXT PRIMARY KEY,
    companyId TEXT NOT NULL,
    opportunityId TEXT NOT NULL,
    tipo TEXT NOT NULL,
    texto TEXT DEFAULT '',
    dados TEXT NOT NULL DEFAULT '{}',
    fromStageId TEXT,
    toStageId TEXT,
    automatico INTEGER NOT NULL DEFAULT 0,
    porId TEXT,
    porNome TEXT DEFAULT '',
    criadoEm INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_sales_opp_events ON sales_opportunity_events(opportunityId, criadoEm);
`);

const txt = (v, max) => String(v ?? "").trim().slice(0, max);
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const dataOuNull = (v) => { if (v === null || v === undefined || v === "") return null; const n = typeof v === "number" ? v : Date.parse(v); return Number.isFinite(n) ? n : null; };
const json = (v, f) => { try { return JSON.parse(v); } catch { return f; } };

// ── Pipelines e etapas ────────────────────────────────────────────────────

const pipelinesAtivos = (companyId) => db.prepare("SELECT * FROM sales_pipelines WHERE companyId = ? AND isArchived = 0 ORDER BY position, createdAt").all(companyId);
const etapasDe = (companyId, pipelineId) => db.prepare("SELECT * FROM sales_pipeline_stages WHERE companyId = ? AND pipelineId = ? AND isArchived = 0 ORDER BY position").all(companyId, pipelineId);

function pipelineDe(companyId, id) {
  const p = db.prepare("SELECT * FROM sales_pipelines WHERE id = ? AND companyId = ? AND isArchived = 0").get(String(id || ""), companyId);
  if (!p) throw new ErroPipeline("Pipeline não encontrado.", 404);
  return p;
}
function etapaDe(companyId, id) {
  const e = db.prepare("SELECT * FROM sales_pipeline_stages WHERE id = ? AND companyId = ? AND isArchived = 0").get(String(id || ""), companyId);
  if (!e) throw new ErroPipeline("Etapa não encontrada.", 404);
  return e;
}

function inserirEtapas(companyId, pipelineId, etapas, agora = Date.now()) {
  const ins = db.prepare("INSERT INTO sales_pipeline_stages (id, companyId, pipelineId, name, color, tipo, acaoAuto, position, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  etapas.forEach((e, i) => ins.run(uid(), companyId, pipelineId, e.name, e.color, e.tipo, e.acaoAuto, i, agora, agora));
}

export function garantirPipeline(companyId) {
  if (!companyId) throw new ErroPipeline("Acesso restrito à empresa.", 403);
  if (pipelinesAtivos(companyId).length) return;
  const agora = Date.now();
  db.transaction(() => {
    const id = uid();
    db.prepare("INSERT INTO sales_pipelines (id, companyId, name, moveMode, position, createdAt, updatedAt) VALUES (?, ?, 'Pipeline principal', 'hibrido', 0, ?, ?)").run(id, companyId, agora, agora);
    inserirEtapas(companyId, id, ETAPAS_PADRAO, agora);
  })();
}

export function listarPipelines(companyId) {
  garantirPipeline(companyId);
  return pipelinesAtivos(companyId).map((p) => ({ ...p, etapas: etapasDe(companyId, p.id) }));
}

const modoValido = (m) => (Object.hasOwn(MODOS_MOVIMENTACAO, m) ? m : null);

export function criarPipeline(companyId, b = {}) {
  const name = txt(b.name, 60);
  if (!name) throw new ErroPipeline("Dê um nome ao pipeline.");
  if (pipelinesAtivos(companyId).length >= 20) throw new ErroPipeline("Limite de 20 pipelines.");
  const agora = Date.now();
  const id = uid();
  const position = (db.prepare("SELECT MAX(position) mx FROM sales_pipelines WHERE companyId = ?").get(companyId)?.mx ?? -1) + 1;
  db.transaction(() => {
    db.prepare("INSERT INTO sales_pipelines (id, companyId, name, moveMode, position, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(id, companyId, name, modoValido(b.moveMode) || "hibrido", position, agora, agora);
    inserirEtapas(companyId, id, ETAPAS_PADRAO, agora);
  })();
  return id;
}

export function atualizarPipeline(companyId, id, b = {}) {
  const p = pipelineDe(companyId, id);
  const name = b.name !== undefined ? txt(b.name, 60) : p.name;
  if (!name) throw new ErroPipeline("Dê um nome ao pipeline.");
  const moveMode = b.moveMode !== undefined ? modoValido(b.moveMode) : p.moveMode;
  if (!moveMode) throw new ErroPipeline("Modo de movimentação inválido.");
  db.prepare("UPDATE sales_pipelines SET name = ?, moveMode = ?, updatedAt = ? WHERE id = ?").run(name, moveMode, Date.now(), p.id);
}

// Arquiva o pipeline. Oportunidades abertas precisam ir para outro antes.
export function excluirPipeline(companyId, id, { transferTo } = {}) {
  const p = pipelineDe(companyId, id);
  const outros = pipelinesAtivos(companyId).filter((x) => x.id !== p.id);
  if (!outros.length) throw new ErroPipeline("Mantenha ao menos um pipeline.");
  const ops = db.prepare("SELECT id, stageId FROM sales_opportunities WHERE companyId = ? AND pipelineId = ?").all(companyId, p.id);
  const destino = transferTo ? outros.find((x) => x.id === transferTo) : null;
  if (ops.length && !destino) throw new ErroPipeline(`Este pipeline tem ${ops.length} oportunidade(s). Escolha para qual pipeline transferir.`, 409, { oportunidades: ops.length });
  const agora = Date.now();
  db.transaction(() => {
    if (destino) {
      const etapas = etapasDe(companyId, destino.id);
      const inicial = etapas.find((e) => e.tipo === "aberta") || etapas[0];
      for (const o of ops) {
        const de = db.prepare("SELECT * FROM sales_pipeline_stages WHERE id = ?").get(o.stageId);
        const para = etapas.find((e) => e.tipo === de?.tipo && de?.tipo !== "aberta") || inicial;
        db.prepare("UPDATE sales_opportunities SET pipelineId = ?, stageId = ?, status = ?, etapaDesde = ?, atualizadoEm = ? WHERE id = ?").run(destino.id, para.id, statusDaEtapa(para), agora, agora, o.id);
        evento(companyId, o.id, { tipo: "etapa", texto: `Pipeline "${p.name}" excluído; movida para "${destino.name}"`, fromStageId: o.stageId, toStageId: para.id }, null, agora);
      }
    }
    db.prepare("UPDATE sales_pipelines SET isArchived = 1, updatedAt = ? WHERE id = ?").run(agora, p.id);
  })();
}

function normalizarEtapa(b, atual = {}) {
  const name = b.name !== undefined ? txt(b.name, 60) : atual.name;
  if (!name) throw new ErroPipeline("Dê um nome à etapa.");
  const tipo = b.tipo !== undefined ? b.tipo : (atual.tipo || "aberta");
  if (!Object.hasOwn(TIPOS_ETAPA, tipo)) throw new ErroPipeline("Tipo de etapa inválido.");
  let acaoAuto = b.acaoAuto !== undefined ? (b.acaoAuto || null) : (atual.acaoAuto ?? null);
  if (acaoAuto && !Object.hasOwn(ACOES_AUTOMATICAS, acaoAuto)) throw new ErroPipeline("Ação automática inválida.");
  const color = b.color !== undefined ? (/^#[0-9a-f]{6}$/i.test(String(b.color)) ? b.color : "#318CE7") : (atual.color || "#318CE7");
  return { name, tipo, acaoAuto, color };
}

function acaoLivre(companyId, pipelineId, acaoAuto, exceto = null) {
  if (!acaoAuto) return;
  const usada = db.prepare("SELECT name FROM sales_pipeline_stages WHERE companyId = ? AND pipelineId = ? AND isArchived = 0 AND acaoAuto = ? AND id != ?").get(companyId, pipelineId, acaoAuto, exceto || "");
  if (usada) throw new ErroPipeline(`A ação "${ACOES_AUTOMATICAS[acaoAuto]}" já move para a etapa "${usada.name}".`);
}

export function criarEtapa(companyId, pipelineId, b = {}) {
  const p = pipelineDe(companyId, pipelineId);
  const e = normalizarEtapa(b);
  acaoLivre(companyId, p.id, e.acaoAuto);
  if (etapasDe(companyId, p.id).length >= 20) throw new ErroPipeline("Limite de 20 etapas por pipeline.");
  const agora = Date.now();
  const id = uid();
  const position = (db.prepare("SELECT MAX(position) mx FROM sales_pipeline_stages WHERE pipelineId = ? AND isArchived = 0").get(p.id)?.mx ?? -1) + 1;
  db.prepare("INSERT INTO sales_pipeline_stages (id, companyId, pipelineId, name, color, tipo, acaoAuto, position, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .run(id, companyId, p.id, e.name, e.color, e.tipo, e.acaoAuto, position, agora, agora);
  return id;
}

export function atualizarEtapa(companyId, id, b = {}) {
  const atual = etapaDe(companyId, id);
  const e = normalizarEtapa(b, atual);
  acaoLivre(companyId, atual.pipelineId, e.acaoAuto, atual.id);
  const agora = Date.now();
  db.transaction(() => {
    db.prepare("UPDATE sales_pipeline_stages SET name = ?, color = ?, tipo = ?, acaoAuto = ?, updatedAt = ? WHERE id = ?").run(e.name, e.color, e.tipo, e.acaoAuto, agora, atual.id);
    if (e.tipo !== atual.tipo) db.prepare("UPDATE sales_opportunities SET status = ?, atualizadoEm = ? WHERE stageId = ? AND companyId = ?").run(statusDaEtapa(e), agora, atual.id, companyId);
  })();
}

export function reordenarEtapas(companyId, pipelineId, ids = []) {
  const p = pipelineDe(companyId, pipelineId);
  const atuais = etapasDe(companyId, p.id).map((e) => e.id);
  if (!Array.isArray(ids) || ids.length !== atuais.length || ids.some((id) => !atuais.includes(id))) throw new ErroPipeline("Lista de etapas inválida.");
  const upd = db.prepare("UPDATE sales_pipeline_stages SET position = ?, updatedAt = ? WHERE id = ?");
  const agora = Date.now();
  db.transaction(() => ids.forEach((id, i) => upd.run(i, agora, id)))();
}

// A etapa é arquivada (não apagada) para o histórico continuar apontando para ela.
export function excluirEtapa(companyId, id, { transferTo } = {}, quem = null) {
  const etapa = etapaDe(companyId, id);
  const restantes = etapasDe(companyId, etapa.pipelineId).filter((e) => e.id !== etapa.id);
  if (!restantes.length) throw new ErroPipeline("Mantenha ao menos uma etapa.");
  const ops = db.prepare("SELECT id FROM sales_opportunities WHERE companyId = ? AND stageId = ?").all(companyId, etapa.id);
  const destino = transferTo ? restantes.find((e) => e.id === transferTo) : null;
  if (ops.length && !destino) throw new ErroPipeline(`Esta etapa tem ${ops.length} oportunidade(s). Escolha para qual etapa transferir.`, 409, { oportunidades: ops.length });
  const agora = Date.now();
  db.transaction(() => {
    for (const o of ops) {
      db.prepare("UPDATE sales_opportunities SET stageId = ?, status = ?, etapaDesde = ?, atualizadoEm = ? WHERE id = ?").run(destino.id, statusDaEtapa(destino), agora, agora, o.id);
      evento(companyId, o.id, { tipo: "etapa", texto: `Etapa "${etapa.name}" excluída`, fromStageId: etapa.id, toStageId: destino.id }, quem, agora);
    }
    db.prepare("UPDATE sales_pipeline_stages SET isArchived = 1, updatedAt = ? WHERE id = ?").run(agora, etapa.id);
  })();
  return ops.length;
}

// ── Responsáveis, campanhas e produtos ─────────────────────────────────────

// Responsáveis: equipe interna ("time:<id>") e profissionais aprovados nas
// campanhas da empresa ("prof:<id>").
export function responsaveis(companyId) {
  const time = db.prepare("SELECT id, name, jobTitle FROM internal_team WHERE companyId = ? AND status != 'removed' ORDER BY name").all(companyId)
    .map((m) => ({ id: `time:${m.id}`, nome: m.name, tipo: "time", detalhe: m.jobTitle || "Meu time" }));
  const prof = db.prepare(`SELECT DISTINCT s.id, s.nome FROM campaign_applications a
      JOIN campaigns c ON c.id = a.campaignId JOIN sellers s ON s.id = a.sellerId
     WHERE c.companyId = ? AND a.status = 'aprovado' ORDER BY s.nome`).all(companyId)
    .map((s) => ({ id: `prof:${s.id}`, nome: s.nome, tipo: "profissional", detalhe: "Profissional de campanha" }));
  return [...time, ...prof];
}

function responsavelValido(companyId, id) {
  if (!id) return { id: null, nome: "" };
  const r = responsaveis(companyId).find((x) => x.id === id);
  if (!r) throw new ErroPipeline("Responsável não encontrado nesta empresa.");
  return { id: r.id, nome: r.nome };
}

export function opcoes(companyId) {
  const campanhas = db.prepare("SELECT id, titulo FROM campaigns WHERE companyId = ? ORDER BY criadoEm DESC LIMIT 200").all(companyId);
  const servicos = json(db.prepare("SELECT servicos FROM companies WHERE id = ?").get(companyId)?.servicos || "[]", []);
  const produtosErp = (() => { try { return db.prepare("SELECT nome FROM erp_produtos WHERE companyId = ? ORDER BY nome LIMIT 300").all(companyId).map((p) => p.nome); } catch { return []; } })();
  const usados = db.prepare("SELECT produtos FROM sales_opportunities WHERE companyId = ?").all(companyId).flatMap((r) => json(r.produtos, []));
  const produtos = [...new Set([...(Array.isArray(servicos) ? servicos : []).map((s) => txt(s?.nome ?? s, 120)), ...produtosErp, ...usados].filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  return { campanhas, produtos, responsaveis: responsaveis(companyId), origens: ORIGENS, acoes: ACOES_AUTOMATICAS, modos: MODOS_MOVIMENTACAO, tiposEtapa: TIPOS_ETAPA, tiposAtividade: TIPOS_ATIVIDADE };
}

// ── Oportunidades ─────────────────────────────────────────────────────────

function evento(companyId, opportunityId, { tipo, texto = "", dados = {}, fromStageId = null, toStageId = null, automatico = false }, quem = null, agora = Date.now()) {
  db.prepare(`INSERT INTO sales_opportunity_events (id, companyId, opportunityId, tipo, texto, dados, fromStageId, toStageId, automatico, porId, porNome, criadoEm)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(uid(), companyId, opportunityId, tipo, txt(texto, 2000), JSON.stringify(dados || {}), fromStageId, toStageId, automatico ? 1 : 0, quem?.id || null, quem?.nome || (automatico ? "Automação RYCS" : ""), agora);
}

const serializar = (o) => ({ ...o, produtos: json(o.produtos, []) });

function oportunidadeDe(companyId, id) {
  const o = db.prepare("SELECT * FROM sales_opportunities WHERE id = ? AND companyId = ?").get(String(id || ""), companyId);
  if (!o) throw new ErroPipeline("Oportunidade não encontrada.", 404);
  return o;
}

function campanhaValida(companyId, id) {
  if (!id) return null;
  const c = db.prepare("SELECT id FROM campaigns WHERE id = ? AND companyId = ?").get(String(id), companyId);
  if (!c) throw new ErroPipeline("Campanha não encontrada.");
  return c.id;
}

// Lead já cadastrado na empresa com o mesmo telefone ou e-mail: a oportunidade
// aponta para ele em vez de criar outro registro.
function leadExistente(companyId, { leadId, telefone, email }) {
  if (leadId) return db.prepare("SELECT * FROM leads WHERE id = ? AND companyId = ?").get(String(leadId), companyId) || null;
  const tel = soDigitos(telefone);
  if (tel.length >= 8) {
    const fim = tel.slice(-8);
    const l = db.prepare("SELECT * FROM leads WHERE companyId = ? AND telefone != '' ORDER BY criadoEm DESC LIMIT 2000").all(companyId).find((x) => soDigitos(x.telefone).endsWith(fim));
    if (l) return l;
  }
  const mail = txt(email, 160).toLowerCase();
  if (mail) return db.prepare("SELECT * FROM leads WHERE companyId = ? AND lower(email) = ? LIMIT 1").get(companyId, mail) || null;
  return null;
}

function normalizarProdutos(v) {
  return [...new Set((Array.isArray(v) ? v : []).map((p) => txt(p, 120)).filter(Boolean))].slice(0, 30);
}

export function criarOportunidade(companyId, b = {}, quem = null) {
  const p = pipelineDe(companyId, b.pipelineId);
  const etapas = etapasDe(companyId, p.id);
  const etapa = b.stageId ? etapas.find((e) => e.id === b.stageId) : etapas.find((e) => e.tipo === "aberta") || etapas[0];
  if (!etapa) throw new ErroPipeline("Etapa não encontrada.", 404);
  const lead = leadExistente(companyId, b);
  const clienteNome = txt(b.clienteNome, 120) || lead?.nome || "";
  if (clienteNome.length < 2) throw new ErroPipeline("Informe o nome do cliente.");
  const valor = r2(Math.max(0, Number(b.valor) || 0));
  const erro = erroMovimento({ pipeline: p, destino: etapa, dados: { valor, motivoPerda: b.motivoPerda }, manual: true });
  if (erro) throw new ErroPipeline(erro);
  const resp = responsavelValido(companyId, b.responsavelId);
  const origem = Object.hasOwn(ORIGENS, b.origem) ? b.origem : (lead ? "campanha" : "manual");
  const conversaId = b.conversaId ? db.prepare("SELECT id FROM canais_conversas WHERE id = ? AND companyId = ?").get(String(b.conversaId), companyId)?.id || null : null;
  const agora = Date.now();
  const id = uid();
  const status = statusDaEtapa(etapa);
  db.transaction(() => {
    db.prepare(`INSERT INTO sales_opportunities (id, companyId, pipelineId, stageId, status, clienteNome, clienteEmpresa, telefone, email, valor, produtos, origem,
        campaignId, leadId, conversaId, responsavelId, responsavelNome, proximaAcao, proximaAcaoEm, previsaoFechamento, motivoPerda, etapaDesde, criadoPor, criadoEm, atualizadoEm, fechadoEm)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      id, companyId, p.id, etapa.id, status, clienteNome, txt(b.clienteEmpresa, 120) || lead?.empresa || "", txt(b.telefone, 30) || lead?.telefone || "",
      txt(b.email, 160).toLowerCase() || lead?.email || "", valor, JSON.stringify(normalizarProdutos(b.produtos)), origem,
      campanhaValida(companyId, b.campaignId) || lead?.campaignId || null, lead?.id || null, conversaId, resp.id, resp.nome,
      txt(b.proximaAcao, 200), dataOuNull(b.proximaAcaoEm), dataOuNull(b.previsaoFechamento), txt(b.motivoPerda, 300), agora,
      quem?.id || null, agora, agora, status === "aberta" ? null : agora);
    evento(companyId, id, { tipo: "criada", texto: `Oportunidade criada em "${etapa.name}"`, toStageId: etapa.id }, quem, agora);
  })();
  const outras = db.prepare("SELECT COUNT(*) n FROM sales_opportunities WHERE companyId = ? AND id != ? AND ((leadId IS NOT NULL AND leadId = ?) OR (telefone != '' AND telefone = ?))")
    .get(companyId, id, lead?.id || "", txt(b.telefone, 30) || "#").n;
  return { id, leadVinculado: lead ? { id: lead.id, nome: lead.nome } : null, outrasDoCliente: outras };
}

const CAMPOS_EDITAVEIS = ["clienteNome", "clienteEmpresa", "telefone", "email", "valor", "produtos", "origem", "campaignId", "responsavelId", "proximaAcao", "proximaAcaoEm", "previsaoFechamento", "motivoPerda"];

export function atualizarOportunidade(companyId, id, b = {}, quem = null) {
  const o = oportunidadeDe(companyId, id);
  const v = {};
  if (b.clienteNome !== undefined) { v.clienteNome = txt(b.clienteNome, 120); if (v.clienteNome.length < 2) throw new ErroPipeline("Informe o nome do cliente."); }
  if (b.clienteEmpresa !== undefined) v.clienteEmpresa = txt(b.clienteEmpresa, 120);
  if (b.telefone !== undefined) v.telefone = txt(b.telefone, 30);
  if (b.email !== undefined) v.email = txt(b.email, 160).toLowerCase();
  if (b.valor !== undefined) v.valor = r2(Math.max(0, Number(b.valor) || 0));
  if (b.produtos !== undefined) v.produtos = JSON.stringify(normalizarProdutos(b.produtos));
  if (b.origem !== undefined) { if (!Object.hasOwn(ORIGENS, b.origem)) throw new ErroPipeline("Origem inválida."); v.origem = b.origem; }
  if (b.campaignId !== undefined) v.campaignId = campanhaValida(companyId, b.campaignId);
  if (b.responsavelId !== undefined) { const r = responsavelValido(companyId, b.responsavelId); v.responsavelId = r.id; v.responsavelNome = r.nome; }
  if (b.proximaAcao !== undefined) v.proximaAcao = txt(b.proximaAcao, 200);
  if (b.proximaAcaoEm !== undefined) v.proximaAcaoEm = dataOuNull(b.proximaAcaoEm);
  if (b.previsaoFechamento !== undefined) v.previsaoFechamento = dataOuNull(b.previsaoFechamento);
  if (b.motivoPerda !== undefined) v.motivoPerda = txt(b.motivoPerda, 300);
  const keys = Object.keys(v);
  if (!keys.length) return;
  const agora = Date.now();
  const nomes = { valor: "valor", responsavelId: "responsável", proximaAcao: "próxima ação", proximaAcaoEm: "data da próxima ação", previsaoFechamento: "previsão de fechamento", produtos: "produtos" };
  const mudou = keys.filter((k) => String(v[k] ?? "") !== String(o[k] ?? "") && nomes[k]).map((k) => nomes[k]);
  db.transaction(() => {
    db.prepare(`UPDATE sales_opportunities SET ${keys.map((k) => `${k} = ?`).join(", ")}, atualizadoEm = ? WHERE id = ?`).run(...keys.map((k) => v[k]), agora, o.id);
    if (mudou.length) evento(companyId, o.id, { tipo: "edicao", texto: `Atualizou ${[...new Set(mudou)].join(", ")}` }, quem, agora);
  })();
}

function moverInterno(companyId, o, destino, { quem = null, automatico = false, texto = "", dados = {} } = {}, agora = Date.now()) {
  const status = statusDaEtapa(destino);
  db.prepare("UPDATE sales_opportunities SET stageId = ?, status = ?, etapaDesde = ?, fechadoEm = ?, atualizadoEm = ? WHERE id = ?")
    .run(destino.id, status, agora, status === "aberta" ? null : (o.fechadoEm || agora), agora, o.id);
  evento(companyId, o.id, { tipo: "etapa", texto: texto || `Movida para "${destino.name}"`, dados, fromStageId: o.stageId, toStageId: destino.id, automatico }, quem, agora);
}

// Movimento manual (arrastar no quadro ou pela ficha). Não gera pagamento.
export function moverOportunidade(companyId, id, b = {}, quem = null) {
  const o = oportunidadeDe(companyId, id);
  const p = pipelineDe(companyId, b.pipelineId || o.pipelineId);
  const destino = etapasDe(companyId, p.id).find((e) => e.id === b.stageId);
  if (!destino) throw new ErroPipeline("Etapa de destino não encontrada.", 404);
  if (destino.id === o.stageId) return;
  const valor = b.valor !== undefined ? r2(Math.max(0, Number(b.valor) || 0)) : o.valor;
  const motivoPerda = b.motivoPerda !== undefined ? txt(b.motivoPerda, 300) : o.motivoPerda;
  const erro = erroMovimento({ pipeline: p, destino, dados: { valor, motivoPerda }, manual: true });
  if (erro) throw new ErroPipeline(erro, 422);
  const agora = Date.now();
  db.transaction(() => {
    db.prepare("UPDATE sales_opportunities SET pipelineId = ?, valor = ?, motivoPerda = ? WHERE id = ?").run(p.id, valor, destino.tipo === "perdido" ? motivoPerda : o.motivoPerda, o.id);
    moverInterno(companyId, o, destino, { quem, texto: destino.tipo === "perdido" ? `Marcada como perdida: ${motivoPerda}` : "", dados: { manual: true } }, agora);
  })();
}

export function registrarAtividade(companyId, id, b = {}, quem = null) {
  const o = oportunidadeDe(companyId, id);
  const tipo = String(b.tipo || "");
  if (!Object.hasOwn(TIPOS_ATIVIDADE, tipo)) throw new ErroPipeline("Tipo de atividade inválido.");
  const texto = txt(b.texto, 2000);
  if (!texto && tipo === "nota") throw new ErroPipeline("Escreva a anotação.");
  const agora = Date.now();
  const resumo = `${TIPOS_ATIVIDADE[tipo]}${texto ? `: ${texto.slice(0, 120)}` : ""}`;
  db.transaction(() => {
    evento(companyId, o.id, { tipo, texto, dados: { resultado: txt(b.resultado, 60) } }, quem, agora);
    db.prepare("UPDATE sales_opportunities SET ultimaAtividadeEm = ?, ultimaAtividadeTexto = ?, atualizadoEm = ? WHERE id = ?").run(agora, resumo, agora, o.id);
  })();
}

export function agendarFollowup(companyId, id, b = {}, quem = null) {
  const o = oportunidadeDe(companyId, id);
  const quando = dataOuNull(b.quando);
  if (!quando) throw new ErroPipeline("Informe a data do follow-up.");
  const acao = txt(b.acao, 200) || "Follow-up";
  const agora = Date.now();
  db.transaction(() => {
    db.prepare("UPDATE sales_opportunities SET proximaAcao = ?, proximaAcaoEm = ?, atualizadoEm = ? WHERE id = ?").run(acao, quando, agora, o.id);
    evento(companyId, o.id, { tipo: "followup", texto: `${acao} agendado para ${new Date(quando).toLocaleDateString("pt-BR")}` }, quem, agora);
  })();
}

// Tarefa interna em Gestão de tarefas, vinculada ao lead quando houver.
export function criarTarefa(companyId, id, b = {}, quem = null) {
  const o = oportunidadeDe(companyId, id);
  const title = txt(b.titulo, 160);
  if (!title) throw new ErroPipeline("Dê um título à tarefa.");
  const membros = (Array.isArray(b.responsaveis) ? b.responsaveis : []).map(Number)
    .filter((m) => db.prepare("SELECT 1 FROM internal_team WHERE id = ? AND companyId = ? AND status != 'removed'").get(m, companyId));
  const vinculos = o.leadId ? [{ tipo: "lead", id: o.leadId, nome: o.clienteNome }] : [];
  const agora = Date.now();
  const descricao = `Oportunidade: ${o.clienteNome}${o.clienteEmpresa ? ` (${o.clienteEmpresa})` : ""}. ${txt(b.descricao, 1000)}`.trim();
  const r = db.prepare(`INSERT INTO gestao_tarefas (companyId, title, description, responsaveis, dueDate, priority, vinculos, createdById, createdAt, updatedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(companyId, title, descricao, JSON.stringify(membros), dataOuNull(b.prazo), ["baixa", "normal", "alta", "urgente"].includes(b.prioridade) ? b.prioridade : "normal",
    JSON.stringify(vinculos), quem?.id || "system", agora, agora);
  const tarefaId = Number(r.lastInsertRowid);
  evento(companyId, o.id, { tipo: "tarefa", texto: `Tarefa criada: ${title}`, dados: { tarefaId } }, quem, agora);
  db.prepare("UPDATE sales_opportunities SET ultimaAtividadeEm = ?, ultimaAtividadeTexto = ?, atualizadoEm = ? WHERE id = ?").run(agora, `Tarefa: ${title}`, agora, o.id);
  return tarefaId;
}

// Liga a venda registrada em Fechamentos à oportunidade.
export function vincularVenda(companyId, id, closingId, quem = null) {
  const o = oportunidadeDe(companyId, id);
  const c = db.prepare("SELECT id, totalValue FROM closings WHERE id = ? AND companyId = ?").get(Number(closingId), companyId);
  if (!c) throw new ErroPipeline("Venda não encontrada.", 404);
  const agora = Date.now();
  db.prepare("UPDATE sales_opportunities SET closingId = ?, valor = CASE WHEN valor > 0 THEN valor ELSE ? END, atualizadoEm = ? WHERE id = ?").run(c.id, c.totalValue, agora, o.id);
  evento(companyId, o.id, { tipo: "proposta", texto: `Venda nº ${c.id} registrada em Fechamentos (aguarda validação)`, dados: { closingId: c.id } }, quem, agora);
}

export function excluirOportunidade(companyId, id) {
  const o = oportunidadeDe(companyId, id);
  db.transaction(() => {
    db.prepare("DELETE FROM sales_opportunity_events WHERE opportunityId = ? AND companyId = ?").run(o.id, companyId);
    db.prepare("DELETE FROM sales_opportunities WHERE id = ? AND companyId = ?").run(o.id, companyId);
  })();
}

// Filtros: período (dias), responsável, campanha, origem, produto, etapa e busca.
export function listarOportunidades(companyId, pipelineId, f = {}) {
  const p = pipelineDe(companyId, pipelineId);
  const where = ["companyId = ?", "pipelineId = ?"];
  const params = [companyId, p.id];
  const dias = Number(f.periodo) || 0;
  if (dias > 0) { where.push("criadoEm >= ?"); params.push(Date.now() - dias * 24 * 60 * 60 * 1000); }
  if (f.responsavel === "sem") where.push("(responsavelId IS NULL OR responsavelId = '')");
  else if (f.responsavel) { where.push("responsavelId = ?"); params.push(String(f.responsavel)); }
  if (f.campanha) { where.push("campaignId = ?"); params.push(String(f.campanha)); }
  if (f.origem) { where.push("origem = ?"); params.push(String(f.origem)); }
  if (f.etapa) { where.push("stageId = ?"); params.push(String(f.etapa)); }
  if (f.busca) {
    const q = `%${String(f.busca).trim().toLowerCase().slice(0, 80)}%`;
    where.push("(lower(clienteNome) LIKE ? OR lower(clienteEmpresa) LIKE ? OR lower(email) LIKE ? OR telefone LIKE ?)");
    params.push(q, q, q, q);
  }
  let ops = db.prepare(`SELECT * FROM sales_opportunities WHERE ${where.join(" AND ")} ORDER BY atualizadoEm DESC LIMIT 2000`).all(...params).map(serializar);
  if (f.produto) ops = ops.filter((o) => o.produtos.includes(String(f.produto)));
  const campanhas = new Map(db.prepare("SELECT id, titulo FROM campaigns WHERE companyId = ?").all(companyId).map((c) => [c.id, c.titulo]));
  return ops.map((o) => ({ ...o, campanhaTitulo: o.campaignId ? campanhas.get(o.campaignId) || "" : "" }));
}

// Ficha: dados da oportunidade e o que já existe nas outras áreas da RYCS
// para o mesmo lead ou telefone (sem copiar nada).
export function detalhe(companyId, id) {
  const o = serializar(oportunidadeDe(companyId, id));
  const etapas = new Map(db.prepare("SELECT id, name FROM sales_pipeline_stages WHERE companyId = ?").all(companyId).map((e) => [e.id, e.name]));
  const historico = db.prepare("SELECT * FROM sales_opportunity_events WHERE opportunityId = ? AND companyId = ? ORDER BY criadoEm DESC LIMIT 300").all(o.id, companyId)
    .map((e) => ({ ...e, dados: json(e.dados, {}), de: e.fromStageId ? etapas.get(e.fromStageId) || "" : "", para: e.toStageId ? etapas.get(e.toStageId) || "" : "" }));
  const tel = soDigitos(o.telefone);
  const fim = tel.length >= 8 ? tel.slice(-8) : null;
  const casaTel = (v) => !!fim && soDigitos(v).endsWith(fim);
  const seguro = (fn) => { try { return fn(); } catch { return []; } };

  const conversas = seguro(() => db.prepare("SELECT id, canal, nome, telefone, usuario, ultimaEm, ultimaTexto, ultimaDirecao, naoLidas, leadId FROM canais_conversas WHERE companyId = ? ORDER BY ultimaEm DESC LIMIT 1000").all(companyId)
    .filter((c) => c.id === o.conversaId || (o.leadId && c.leadId === o.leadId) || casaTel(c.telefone)).slice(0, 20));
  const ligacoes = seguro(() => db.prepare("SELECT id, numeroDestino, status, resultado, observacao, duracaoTotal, iniciadaEm, criadoEm, leadId FROM voice_calls WHERE companyId = ? ORDER BY criadoEm DESC LIMIT 2000").all(companyId)
    .filter((c) => (o.leadId && c.leadId === o.leadId) || casaTel(c.numeroDestino)).slice(0, 30));
  const reunioes = o.leadId ? seguro(() => db.prepare("SELECT id, title, status, startAt, endAt, meetingLink FROM calendar_events WHERE companyId = ? AND leadId = ? ORDER BY startAt DESC LIMIT 30").all(companyId, o.leadId)) : [];
  const tarefaIds = historico.filter((e) => e.tipo === "tarefa" && e.dados?.tarefaId).map((e) => e.dados.tarefaId);
  const tarefas = seguro(() => db.prepare("SELECT id, title, status, dueDate, priority, vinculos FROM gestao_tarefas WHERE companyId = ? ORDER BY createdAt DESC LIMIT 1000").all(companyId)
    .filter((t) => tarefaIds.includes(t.id) || (o.leadId && json(t.vinculos, []).some((v) => v.tipo === "lead" && v.id === o.leadId)))
    .map(({ vinculos, ...t }) => t).slice(0, 30));
  const pedidos = seguro(() => db.prepare("SELECT id, numero, status, total, criadoEm, leadId, conversaId, cliente FROM pedidos WHERE companyId = ? ORDER BY criadoEm DESC LIMIT 1000").all(companyId)
    .filter((p) => (o.leadId && p.leadId === o.leadId) || (o.conversaId && p.conversaId === o.conversaId) || casaTel(json(p.cliente, {})?.telefone))
    .map(({ cliente, ...p }) => p).slice(0, 20));
  const vendas = seguro(() => db.prepare("SELECT id, numero, clientName, totalValue, validationStatus, closingDate, createdAt, leadId, dealId, clientPhone FROM closings WHERE companyId = ? ORDER BY createdAt DESC LIMIT 1000").all(companyId)
    .filter((c) => c.id === o.closingId || c.dealId === o.id || (o.leadId && c.leadId === o.leadId) || casaTel(c.clientPhone)).slice(0, 20));
  const lead = o.leadId ? db.prepare("SELECT id, nome, empresa, cargo, telefone, email, origem, etapa, campaignId, sellerId, criadoEm FROM leads WHERE id = ? AND companyId = ?").get(o.leadId, companyId) : null;
  const profissional = lead?.sellerId ? db.prepare("SELECT nome FROM sellers WHERE id = ?").get(lead.sellerId)?.nome || "" : "";
  const outras = db.prepare("SELECT id, clienteNome, valor, status, pipelineId, stageId FROM sales_opportunities WHERE companyId = ? AND id != ? AND ((leadId IS NOT NULL AND leadId = ?) OR (telefone != '' AND telefone = ?)) LIMIT 20")
    .all(companyId, o.id, o.leadId || "", o.telefone || "#").map((x) => ({ ...x, etapa: etapas.get(x.stageId) || "" }));
  return { oportunidade: o, historico, lead: lead ? { ...lead, profissional } : null, conversas, ligacoes, reunioes, tarefas, pedidos, vendas, outras };
}

// Leads que a empresa já tem (profissionais das campanhas) e ainda não estão
// no pipeline. Nada é duplicado: a oportunidade aponta para o lead.
export function importarLeads(companyId, pipelineId, quem = null) {
  const p = pipelineDe(companyId, pipelineId);
  const etapas = etapasDe(companyId, p.id);
  const primeira = etapas.find((e) => e.tipo === "aberta") || etapas[0];
  const porAcao = new Map(etapas.filter((e) => e.acaoAuto).map((e) => [e.acaoAuto, e]));
  const ganho = etapas.find((e) => e.tipo === "ganho");
  const perdido = etapas.find((e) => e.tipo === "perdido");
  const etapaDoLead = (l) => ({
    contatado: porAcao.get("contato_efetivo"), respondeu: porAcao.get("contato_efetivo"), conversando: porAcao.get("contato_efetivo"),
    qualificado: porAcao.get("lead_qualificado"), reuniao: porAcao.get("reuniao_agendada"), proposta: porAcao.get("proposta_enviada"),
    negociacao: porAcao.get("reuniao_realizada"), fechado: ganho, ganho, perdido,
  }[l.etapa]) || primeira;
  const leads = db.prepare(`SELECT l.* FROM leads l WHERE l.companyId = ?
      AND NOT EXISTS (SELECT 1 FROM sales_opportunities o WHERE o.companyId = l.companyId AND o.pipelineId = ? AND o.leadId = l.id)
    ORDER BY l.criadoEm DESC LIMIT 1000`).all(companyId, p.id);
  const agora = Date.now();
  db.transaction(() => {
    for (const l of leads) {
      const etapa = etapaDoLead(l);
      const seller = db.prepare("SELECT nome FROM sellers WHERE id = ?").get(l.sellerId);
      const id = uid();
      const status = statusDaEtapa(etapa);
      db.prepare(`INSERT INTO sales_opportunities (id, companyId, pipelineId, stageId, status, clienteNome, clienteEmpresa, telefone, email, valor, produtos, origem,
          campaignId, leadId, responsavelId, responsavelNome, proximaAcao, proximaAcaoEm, motivoPerda, etapaDesde, ultimaAtividadeEm, criadoPor, criadoEm, atualizadoEm, fechadoEm)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
        id, companyId, p.id, etapa.id, status, l.nome, l.empresa || "", l.telefone || "", l.email || "", r2(l.valorEstimado), l.campaignId ? "campanha" : "manual",
        l.campaignId || null, l.id, seller ? `prof:${l.sellerId}` : null, seller?.nome || "", l.proximaAcao || "", l.proximaAcaoEm || null, l.motivoPerda || "",
        l.atualizadoEm || agora, l.atualizadoEm || null, quem?.id || null, agora, agora, status === "aberta" ? null : agora);
      evento(companyId, id, { tipo: "criada", texto: `Importada de Leads (etapa "${etapa.name}")`, toStageId: etapa.id }, quem, agora);
    }
  })();
  return leads.length;
}

// ── Movimentação automática ────────────────────────────────────────────────

// Chamado quando uma ação comercial é validada na RYCS (comprovação de
// atividade, reunião no calendário, venda aprovada em Fechamentos). Só anda
// para frente, só em pipelines automáticos ou híbridos e nunca gera pagamento.
export function registrarAcaoComercial({ companyId, leadId = null, opportunityId = null, acao, origem = "" }) {
  try {
    const a = ACAO_POR_ATIVIDADE[acao] || (Object.hasOwn(ACOES_AUTOMATICAS, acao) ? acao : null);
    if (!companyId || !a || (!leadId && !opportunityId)) return 0;
    const ops = db.prepare("SELECT * FROM sales_opportunities WHERE companyId = ? AND status = 'aberta' AND (id = ? OR (leadId IS NOT NULL AND leadId = ?))").all(companyId, opportunityId || "", leadId || "");
    let movidas = 0;
    const agora = Date.now();
    for (const o of ops) {
      const p = db.prepare("SELECT * FROM sales_pipelines WHERE id = ? AND isArchived = 0").get(o.pipelineId);
      if (!p || p.moveMode === "manual") continue;
      const etapas = etapasDe(companyId, p.id);
      const destino = etapas.find((e) => e.acaoAuto === a);
      const atual = etapas.find((e) => e.id === o.stageId);
      if (!destino || destino.id === o.stageId || (atual && destino.position < atual.position)) continue;
      db.transaction(() => {
        moverInterno(companyId, o, destino, { automatico: true, texto: `${ACOES_AUTOMATICAS[a]} validado${origem ? ` (${origem})` : ""}: movida para "${destino.name}"`, dados: { acao: a, origem } }, agora);
        db.prepare("UPDATE sales_opportunities SET ultimaAtividadeEm = ?, ultimaAtividadeTexto = ? WHERE id = ?").run(agora, ACOES_AUTOMATICAS[a], o.id);
      })();
      movidas++;
    }
    return movidas;
  } catch (e) {
    console.error("[pipeline] ação comercial", e.message);
    return 0;
  }
}

// ── Assistente (recomendações; nada é executado sem confirmação) ──────────

export function insights(companyId, pipelineId) {
  const p = pipelineDe(companyId, pipelineId);
  const etapas = etapasDe(companyId, p.id);
  const ops = db.prepare("SELECT * FROM sales_opportunities WHERE companyId = ? AND pipelineId = ?").all(companyId, p.id);
  const alertas = analisarPipeline({ ops, etapas });
  const carga = new Map(responsaveis(companyId).map((r) => [r.id, { ...r, abertas: 0 }]));
  for (const o of ops) if (o.status === "aberta" && carga.has(o.responsavelId)) carga.get(o.responsavelId).abertas++;
  const sugeridos = [...carga.values()].sort((a, b) => a.abertas - b.abertas || (a.tipo === "time" ? -1 : 1)).slice(0, 3);
  return { alertas, sugeridos };
}

// Executa uma recomendação que a empresa confirmou na tela.
export function aplicarRecomendacao(companyId, pipelineId, b = {}, quem = null) {
  const p = pipelineDe(companyId, pipelineId);
  const ids = (Array.isArray(b.ids) ? b.ids : []).slice(0, 200).map(String);
  const ops = ids.map((id) => db.prepare("SELECT * FROM sales_opportunities WHERE id = ? AND companyId = ? AND pipelineId = ?").get(id, companyId, p.id)).filter(Boolean);
  if (!ops.length) throw new ErroPipeline("Nenhuma oportunidade selecionada.");
  if (b.acao === "redistribuir") {
    const alvo = (Array.isArray(b.responsaveis) ? b.responsaveis : []).map((r) => responsavelValido(companyId, r)).filter((r) => r.id);
    if (!alvo.length) throw new ErroPipeline("Escolha ao menos um responsável.");
    ops.forEach((o, i) => atualizarOportunidade(companyId, o.id, { responsavelId: alvo[i % alvo.length].id }, quem));
    return ops.length;
  }
  if (b.acao === "followup") {
    const quando = dataOuNull(b.quando) || Date.now() + 24 * 60 * 60 * 1000;
    ops.forEach((o) => agendarFollowup(companyId, o.id, { quando, acao: txt(b.texto, 200) || "Follow-up" }, quem));
    return ops.length;
  }
  if (b.acao === "tarefa") {
    ops.forEach((o) => {
      const membro = String(o.responsavelId || "").startsWith("time:") ? [Number(o.responsavelId.slice(5))] : (b.responsaveis || []).filter((r) => String(r).startsWith("time:")).map((r) => Number(String(r).slice(5)));
      criarTarefa(companyId, o.id, { titulo: txt(b.texto, 160) || `Retomar negociação com ${o.clienteNome}`, responsaveis: membro, prazo: Date.now() + 2 * 24 * 60 * 60 * 1000, prioridade: "alta" }, quem);
    });
    return ops.length;
  }
  throw new ErroPipeline("Recomendação inválida.");
}
