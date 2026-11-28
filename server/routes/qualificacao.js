import { Router } from "express";
import db, { uid, agora } from "../db.js";
import { salvar, remover, baixarPara, armazenamentoDisponivel, ArquivoGrandeDemais } from "../services/arquivos.js";
import {
  lerConfig, lerPerguntas, lerFicha, podeVerFicha, podeEditarFicha, montarFichaResposta, salvarRespostas,
  analisarEGravar, revisarManualmente, solicitarComplemento,
} from "../services/qualificacaoLeads.js";
import {
  listarRequisitos, formatosAceitos, interpretarQuestionario, criarRequisito, criarCriterioFicha, CAMPOS_DO_LEAD, PERCENTUAL_PADRAO, analisarFicha, chavePergunta,
} from "../../shared/qualificacaoFicha.js";
import { criarPergunta } from "../../shared/qualificacaoLeads.js";
import { notificar } from "./notifications.js";
import { tmpdir } from "os";
import { join } from "path";
import { createReadStream, unlinkSync } from "fs";

const router = Router();
const MODELO_IA = "claude-haiku-4-5-20251001";
const MAX_ARQUIVO = 25 * 1024 * 1024;

const campanhaDaEmpresa = (req, res) => {
  if (req.user.role !== "empresa") { res.status(403).json({ error: "Apenas empresa" }); return null; }
  const c = db.prepare("SELECT * FROM campaigns WHERE id = ? AND companyId = ?").get(req.params.id, req.user.entityId);
  if (!c) { res.status(404).json({ error: "Campanha não encontrada" }); return null; }
  return c;
};

const carregarLead = (req, res) => {
  const lead = db.prepare("SELECT * FROM leads WHERE id = ?").get(req.params.id);
  if (!lead) { res.status(404).json({ error: "Lead não encontrado" }); return null; }
  if (!podeVerFicha(lead, req.user)) { res.status(403).json({ error: "Sem permissão" }); return null; }
  if (!lead.campaignId) { res.status(422).json({ error: "Lead sem campanha vinculada" }); return null; }
  const campanha = db.prepare("SELECT * FROM campaigns WHERE id = ?").get(lead.campaignId);
  if (!campanha) { res.status(404).json({ error: "Campanha não encontrada" }); return null; }
  return { lead, campanha };
};

async function clienteIA() {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  return new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
}
const extrairJson = (t) => JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));

// ── Contexto da empresa/campanha usado pela IA ─────────────────────────
function contexto(campanha) {
  const emp = db.prepare("SELECT nome, segmento, produto, ticket, pais FROM companies WHERE id = ?").get(campanha.companyId) || {};
  const icp = (() => { try { return JSON.parse(campanha.icpEstruturado || "{}"); } catch { return {}; } })();
  return {
    empresa: emp.nome || "", segmento: emp.segmento || "", produto: campanha.produto || emp.produto || "", ticket: emp.ticket || "", pais: emp.pais || "Brasil",
    titulo: campanha.titulo || "", objetivo: campanha.objetivo || "", publico: campanha.publico || "", descricao: (campanha.descricao || "").slice(0, 800), icp,
  };
}

// Modelos por segmento para quando não há IA disponível. Só pede documento ou
// foto quando faz sentido para o segmento.
function sugestaoDeterministica(campanha) {
  const ctx = contexto(campanha);
  const t = `${ctx.segmento} ${ctx.produto} ${ctx.titulo} ${ctx.descricao}`.toLowerCase();
  const b2b = /b2b|empresa|cnpj|corporativ|industria|varejo|saas|software|servi[cç]os? (para|a) empresas/.test(t) || /empresa/.test(ctx.publico.toLowerCase());
  const perguntas = [
    criarPergunta({ texto: "O cliente tem necessidade real do produto ou serviço?", tipo: "sim_nao", obrigatoria: true }),
    criarPergunta({ texto: "Quem toma a decisão de compra?", tipo: "escolha_unica", opcoes: ["O próprio contato", "Decide com outra pessoa", "Outra pessoa decide"] }),
    criarPergunta({ texto: "Em quanto tempo pretende contratar?", tipo: "escolha_unica", opcoes: ["Imediatamente", "Até 3 meses", "Mais de 3 meses", "Sem previsão"] }),
    criarPergunta({ texto: "Qual o orçamento disponível?", tipo: "valor_monetario" }),
  ];
  const r = { documentos: [], fotos: [], midias: [], dados: [], links: [] };
  if (/solar|fotovolt|energia/.test(t)) {
    r.documentos.push(criarRequisito("documentos", { nome: "Conta de energia", descricao: "Conta recente com o consumo dos últimos meses.", formatos: ["pdf", "imagem"], obrigatorio: true, criterioValidacao: "Conta legível, com o consumo mensal visível." }));
    r.fotos.push(criarRequisito("fotos", { nome: "Telhado ou área de instalação", descricao: "Foto mostrando a área disponível e a orientação.", minimo: 2, obrigatorio: true }));
    r.dados.push(criarRequisito("dados", { nome: "Consumo mensal de energia (kWh)", formato: "numero", obrigatorio: true }));
  }
  if (/ar.condicionado|climatiza|refrigera/.test(t)) r.fotos.push(criarRequisito("fotos", { nome: "Ambiente da instalação", descricao: "Foto do ambiente e do local da unidade externa.", minimo: 2, obrigatorio: true }));
  if (/manuten|reparo|assist[eê]ncia t[eé]cnica|equipamento/.test(t)) r.fotos.push(criarRequisito("fotos", { nome: "Equipamento que precisa de manutenção", descricao: "Foto do equipamento e da placa de identificação.", obrigatorio: true }));
  if (/obra|constru|reforma|arquitet/.test(t)) {
    r.fotos.push(criarRequisito("fotos", { nome: "Local da obra", descricao: "Fotos do local atual.", minimo: 2 }));
    r.dados.push(criarRequisito("dados", { nome: "Metragem do imóvel (m²)", formato: "numero" }));
  }
  if (/im[oó]vel|imobili/.test(t)) r.documentos.push(criarRequisito("documentos", { nome: "Documento do imóvel", descricao: "Matrícula ou contrato que comprove a titularidade.", formatos: ["pdf", "imagem"] }));
  if (/cr[eé]dito|financ|empr[eé]stimo|cons[oó]rcio|seguro/.test(t)) r.documentos.push(criarRequisito("documentos", { nome: "Comprovante de renda", descricao: "Comprovante recente.", formatos: ["pdf", "imagem"], obrigatorio: true }));
  if (b2b) {
    r.dados.push(criarRequisito("dados", { nome: "Documento fiscal da empresa (CNPJ)", formato: "documento_fiscal", obrigatorio: true }));
    r.dados.push(criarRequisito("dados", { nome: "Número de funcionários", formato: "numero" }));
    r.links.push(criarRequisito("links", { nome: "Site da empresa", tipo: "site" }));
  }
  const categorias = ["perguntas", ...Object.entries(r).filter(([, v]) => v.length).map(([k]) => k)];
  const criterios = [
    criarCriterioFicha({ nome: "Necessidade comercial", grupo: "Necessidade comercial", requisitoId: perguntas[0].id, condicao: "sim", peso: 3, obrigatorio: true, eliminatorio: true }),
    criarCriterioFicha({ nome: "Poder de decisão", grupo: "Perfil do cliente", requisitoId: perguntas[1].id, positivas: ["O próprio contato", "Decide com outra pessoa"], peso: 2 }),
    criarCriterioFicha({ nome: "Prazo de contratação", grupo: "Intenção de contratação", requisitoId: perguntas[2].id, positivas: ["Imediatamente", "Até 3 meses"], peso: 2 }),
    criarCriterioFicha({ nome: "Orçamento informado", grupo: "Capacidade de investimento", requisitoId: perguntas[3].id, condicao: "nao_vazio", peso: 1 }),
    ...[...r.documentos, ...r.fotos].filter((x) => x.obrigatorio).map((x) => criarCriterioFicha({ nome: `${x.nome} validado`, grupo: "Evidências", requisitoId: x.id, peso: 2, obrigatorio: true })),
  ];
  return { categorias, perguntas: perguntas.map((p, i) => ({ ...p, ordem: i + 1 })), ...r, criterios, percentualMinimo: PERCENTUAL_PADRAO, fonte: "interno" };
}

const semCamposDoLead = (dados) => dados.filter((d) => !CAMPOS_DO_LEAD.some((c) => chavePergunta(d.nome) === c || chavePergunta(d.nome) === `${c} do contato`));

// ── 1. Gerar qualificação completa com IA ──────────────────────────────
router.post("/campaigns/:id/qualificacao/gerar-ia", async (req, res) => {
  const campanha = campanhaDaEmpresa(req, res); if (!campanha) return;
  const base = sugestaoDeterministica(campanha);
  const ia = await clienteIA();
  if (!ia) return res.json(base);
  try {
    const ctx = contexto(campanha);
    const r = await ia.messages.create({
      model: MODELO_IA, max_tokens: 3000,
      system:
        "Você configura a qualificação de leads de uma campanha comercial. Responda APENAS JSON: " +
        "{perguntas:[{texto,tipo,obrigatoria,opcoes}], documentos:[{nome,descricao,formatos,minimo,obrigatorio,criterioValidacao}], fotos:[{nome,descricao,minimo,obrigatorio,criterioValidacao}], " +
        "midias:[{nome,descricao,formato,minimo,obrigatorio}], dados:[{nome,descricao,formato,obrigatorio}], links:[{nome,descricao,tipo,obrigatorio}], " +
        "criterios:[{nome,grupo,ref,condicao,respostaEsperada,positivas,negativas,peso,obrigatorio,eliminatorio}], percentualMinimo}. " +
        "ref = 'perguntas:N' ou 'documentos:N' etc. (índice base 0). tipos de pergunta: texto_curto, texto_longo, sim_nao, escolha_unica, multipla_escolha, numero, valor_monetario, data, escala, menu_suspenso. " +
        "formatos de documento: pdf, imagem. formato de dado: texto, numero, moeda, data, documento_fiscal, email, telefone. condicao: igual, contem, maior_que, menor_que, entre, sim, nao, nao_vazio. " +
        "Regras: no máximo 8 perguntas; peça documento, foto, áudio ou vídeo SOMENTE se for realmente necessário para o segmento (senão deixe vazio); " +
        "não peça nome, telefone, e-mail, empresa ou cargo do contato (já existem); critérios medem aderência ao perfil de cliente ideal, não probabilidade de compra; " +
        "percentualMinimo entre 50 e 90, múltiplo de 5. Português do Brasil.",
      messages: [{ role: "user", content: JSON.stringify(ctx) }],
    });
    const out = extrairJson(r.content.map((b) => b.text || "").join(""));
    const perguntas = (out.perguntas || []).slice(0, 8).map((p, i) => criarPergunta({ texto: String(p.texto || "").slice(0, 300), tipo: p.tipo || "texto_curto", obrigatoria: !!p.obrigatoria, opcoes: Array.isArray(p.opcoes) ? p.opcoes.slice(0, 20).map(String) : [], ordem: i + 1 })).filter((p) => p.texto);
    const sec = { perguntas };
    for (const cat of ["documentos", "fotos", "midias", "dados", "links"]) sec[cat] = (out[cat] || []).slice(0, 8).map((x) => criarRequisito(cat, x)).filter((x) => x.nome);
    sec.dados = semCamposDoLead(sec.dados);
    const ref = (s) => { const [cat, n] = String(s || "").split(":"); return sec[cat]?.[Number(n)]?.id || ""; };
    const criterios = (out.criterios || []).slice(0, 20).map((c) => criarCriterioFicha({ ...c, requisitoId: ref(c.ref) })).filter((c) => c.requisitoId);
    if (!perguntas.length) throw new Error("sem perguntas");
    const categorias = Object.entries(sec).filter(([, v]) => v.length).map(([k]) => k);
    res.json({ categorias, ...sec, criterios, percentualMinimo: Math.min(90, Math.max(50, Math.round((Number(out.percentualMinimo) || PERCENTUAL_PADRAO) / 5) * 5)), fonte: "externo" });
  } catch (e) {
    console.error("[qualificacao] gerar-ia:", e.message);
    res.json(base);
  }
});

// ── 2. Interpretar questionário colado (importação inteligente) ────────
router.post("/campaigns/:id/qualificacao/interpretar", async (req, res) => {
  const campanha = campanhaDaEmpresa(req, res); if (!campanha) return;
  const texto = String(req.body?.texto || "").slice(0, 20000);
  if (!texto.trim()) return res.status(400).json({ error: "Cole o texto do questionário." });
  const existentes = lerPerguntas(campanha);
  const base = interpretarQuestionario(texto, { obrigatorias: !!req.body?.obrigatorias, existentes });
  const ia = await clienteIA();
  if (!ia) return res.json({ perguntas: base, fonte: "interno" });
  try {
    const r = await ia.messages.create({
      model: MODELO_IA, max_tokens: 3000,
      system: "Separe o questionário colado em perguntas. Responda APENAS JSON {perguntas:[{texto,tipo,opcoes}]}. Mantenha o texto original de cada pergunta, identifique alternativas e escolha o tipo: texto_curto, texto_longo, sim_nao, escolha_unica, multipla_escolha, numero, valor_monetario, data, escala, menu_suspenso. Não crie perguntas que não estão no texto.",
      messages: [{ role: "user", content: texto }],
    });
    const out = extrairJson(r.content.map((b) => b.text || "").join(""));
    const vistos = new Set(existentes.map((p) => chavePergunta(p.texto)));
    const perguntas = [];
    for (const p of (out.perguntas || []).slice(0, 100)) {
      const k = chavePergunta(p.texto); if (!k || vistos.has(k)) continue; vistos.add(k);
      perguntas.push(criarPergunta({ texto: String(p.texto).slice(0, 300), tipo: p.tipo || "texto_curto", obrigatoria: !!req.body?.obrigatorias, opcoes: Array.isArray(p.opcoes) ? p.opcoes.slice(0, 20).map(String) : [] }));
    }
    res.json({ perguntas: perguntas.length ? perguntas : base, fonte: perguntas.length ? "externo" : "interno" });
  } catch (e) {
    console.error("[qualificacao] interpretar:", e.message);
    res.json({ perguntas: base, fonte: "interno" });
  }
});

// ── 3. Sugerir critérios para os requisitos configurados ───────────────
router.post("/campaigns/:id/qualificacao/sugerir-criterios", async (req, res) => {
  const campanha = campanhaDaEmpresa(req, res); if (!campanha) return;
  const config = { ...(req.body?.config || lerConfig(campanha)), ativa: true };
  const perguntas = Array.isArray(req.body?.perguntas) ? req.body.perguntas : lerPerguntas(campanha);
  const requisitos = listarRequisitos(config, perguntas);
  if (!requisitos.length) return res.status(422).json({ error: "Configure ao menos uma pergunta ou requisito antes." });
  const deterministico = requisitos.slice(0, 20).map((r) => {
    if (["documentos", "fotos", "midias"].includes(r.categoria)) return criarCriterioFicha({ nome: `${r.nome} validado`, grupo: "Evidências", requisitoId: r.id, peso: r.obrigatorio ? 2 : 1, obrigatorio: r.obrigatorio });
    if (r.tipo === "sim_nao") return criarCriterioFicha({ nome: r.nome, grupo: "Perfil do cliente", requisitoId: r.id, condicao: "sim", peso: r.obrigatorio ? 2 : 1, obrigatorio: r.obrigatorio });
    return criarCriterioFicha({ nome: r.nome, grupo: r.categoria === "dados" ? "Dados do cliente" : "Perfil do cliente", requisitoId: r.id, condicao: "nao_vazio", peso: 1, obrigatorio: r.obrigatorio });
  });
  const ia = await clienteIA();
  if (!ia) return res.json({ criterios: deterministico, percentualMinimo: PERCENTUAL_PADRAO, fonte: "interno" });
  try {
    const ctx = contexto(campanha);
    const r = await ia.messages.create({
      model: MODELO_IA, max_tokens: 2500,
      system: "Crie critérios de aderência ao perfil de cliente ideal (não probabilidade de compra). Responda APENAS JSON {criterios:[{nome,grupo,requisitoId,condicao,respostaEsperada,positivas,negativas,peso,obrigatorio,eliminatorio}], percentualMinimo}. Use somente requisitoId da lista. condicao: igual, contem, maior_que, menor_que, entre, sim, nao, nao_vazio. Para arquivos, deixe condicao 'nao_vazio' (a evidência precisa ser validada). peso de 1 a 5. Agrupe em 3 a 5 grupos (ex.: Perfil do cliente, Necessidade comercial, Capacidade de investimento, Intenção de contratação, Evidências). Eliminatório só quando a resposta comprova que o cliente está fora do perfil. percentualMinimo entre 50 e 90, múltiplo de 5.",
      messages: [{ role: "user", content: JSON.stringify({ contexto: ctx, requisitos: requisitos.map(({ id, categoria, nome, tipo, opcoes, obrigatorio }) => ({ id, categoria, nome, tipo, opcoes, obrigatorio })) }) }],
    });
    const out = extrairJson(r.content.map((b) => b.text || "").join(""));
    const ids = new Set(requisitos.map((x) => x.id));
    const criterios = (out.criterios || []).slice(0, 40).map(criarCriterioFicha).filter((c) => ids.has(c.requisitoId));
    res.json({ criterios: criterios.length ? criterios : deterministico, percentualMinimo: Math.min(90, Math.max(50, Math.round((Number(out.percentualMinimo) || PERCENTUAL_PADRAO) / 5) * 5)), fonte: criterios.length ? "externo" : "interno" });
  } catch (e) {
    console.error("[qualificacao] sugerir-criterios:", e.message);
    res.json({ criterios: deterministico, percentualMinimo: PERCENTUAL_PADRAO, fonte: "interno" });
  }
});

// ── 4. Questionários de outras campanhas da mesma empresa ──────────────
router.get("/campaigns/:id/qualificacao/questionarios", (req, res) => {
  const campanha = campanhaDaEmpresa(req, res); if (!campanha) return;
  const rows = db.prepare("SELECT id, titulo, perguntasQualificacao FROM campaigns WHERE companyId = ? AND id != ? ORDER BY criadoEm DESC LIMIT 50").all(req.user.entityId, campanha.id);
  res.json(rows.map((r) => ({ id: r.id, titulo: r.titulo, perguntas: lerPerguntas(r) })).filter((r) => r.perguntas.length));
});

// ── 5. Acompanhamento da empresa ───────────────────────────────────────
router.get("/campaigns/:id/qualificacao/leads", (req, res) => {
  const { role, entityId } = req.user;
  const campanha = db.prepare("SELECT * FROM campaigns WHERE id = ?").get(req.params.id);
  if (!campanha) return res.status(404).json({ error: "Campanha não encontrada" });
  if (!(role === "admin" || (role === "empresa" && campanha.companyId === entityId))) return res.status(403).json({ error: "Sem permissão" });
  const rows = db.prepare(`SELECT l.id, l.nome, l.empresa, l.origem, l.origemLead, l.sellerId, l.responsavelEtapaId, l.qualificacaoStatus, l.qualificacaoAderencia,
                                  l.qualificacaoPreenchimento, l.atualizadoEm, s.nome AS sellerNome
                           FROM leads l LEFT JOIN sellers s ON s.id = l.sellerId WHERE l.campaignId = ? ORDER BY l.atualizadoEm DESC LIMIT 5000`).all(campanha.id);
  const leads = rows.map((l) => ({ ...l, origem: l.origemLead || l.origem || "", qualificacaoStatus: l.qualificacaoStatus || "nao_iniciado" }));
  const conta = (s) => leads.filter((l) => l.qualificacaoStatus === s).length;
  const trabalhados = leads.filter((l) => l.qualificacaoStatus !== "nao_iniciado").length;
  const qualificados = conta("qualificado");
  const analisados = qualificados + conta("nao_qualificado");
  res.json({
    leads,
    indicadores: {
      total: leads.length, trabalhados, qualificados, naoQualificados: conta("nao_qualificado"), pendentes: conta("pendente_analise"),
      emPreenchimento: conta("em_preenchimento"), naoIniciados: conta("nao_iniciado"),
      taxaQualificacao: analisados ? Math.round((qualificados / analisados) * 100) : 0,
    },
    config: lerConfig(campanha),
  });
});

// ── 6. Ficha individual do lead ────────────────────────────────────────
router.get("/leads/:id/ficha", (req, res) => {
  const ctx = carregarLead(req, res); if (!ctx) return;
  const resposta = montarFichaResposta(ctx.lead, ctx.campanha, req.user);
  resposta.historico = db.prepare("SELECT tipo, dados, criadoEm, sellerId FROM lead_events WHERE leadId = ? ORDER BY criadoEm DESC LIMIT 100").all(ctx.lead.id)
    .map((e) => ({ ...e, dados: (() => { try { return JSON.parse(e.dados || "{}"); } catch { return {}; } })() }));
  res.json(resposta);
});

router.patch("/leads/:id/ficha", (req, res) => {
  const ctx = carregarLead(req, res); if (!ctx) return;
  if (!podeEditarFicha(ctx.lead, req.user)) return res.status(403).json({ error: "Somente o profissional responsável preenche a ficha." });
  if (!lerConfig(ctx.campanha).ativa) return res.status(422).json({ error: "A qualificação não está ativa nesta campanha." });
  const respostas = req.body?.respostas;
  if (!respostas || typeof respostas !== "object" || Array.isArray(respostas)) return res.status(400).json({ error: "respostas obrigatório" });
  res.json(salvarRespostas(ctx.lead, ctx.campanha, req.user, respostas));
});

router.post("/leads/:id/ficha/enviar", async (req, res) => {
  const ctx = carregarLead(req, res); if (!ctx) return;
  if (!podeEditarFicha(ctx.lead, req.user)) return res.status(403).json({ error: "Somente o profissional responsável envia a ficha." });
  if (!lerConfig(ctx.campanha).ativa) return res.status(422).json({ error: "A qualificação não está ativa nesta campanha." });
  if (req.body?.respostas && typeof req.body.respostas === "object") salvarRespostas(ctx.lead, ctx.campanha, req.user, req.body.respostas);
  const lead = db.prepare("SELECT * FROM leads WHERE id = ?").get(ctx.lead.id);
  const analise = await analisarEGravar(lead, ctx.campanha, req.user);
  if (["qualificado", "pendente_analise"].includes(analise.status))
    notificar(ctx.campanha.companyId, "lead", analise.status === "qualificado" ? "Lead qualificado" : "Ficha aguardando análise", `${lead.nome || "Lead"}: ${analise.resumo}`.slice(0, 300));
  res.json({ analise, ...montarFichaResposta(db.prepare("SELECT * FROM leads WHERE id = ?").get(lead.id), ctx.campanha, req.user) });
});

// Arquivos: o corpo é o próprio arquivo (stream para o storage privado).
router.post("/leads/:id/ficha/arquivos/:requisitoId", async (req, res) => {
  const ctx = carregarLead(req, res); if (!ctx) return;
  if (!podeEditarFicha(ctx.lead, req.user)) return res.status(403).json({ error: "Somente o profissional responsável anexa arquivos." });
  if (!armazenamentoDisponivel()) return res.status(503).json({ error: "O envio de arquivos não está disponível no momento." });
  const config = lerConfig(ctx.campanha);
  const req2 = listarRequisitos(config, lerPerguntas(ctx.campanha)).find((r) => r.id === req.params.requisitoId);
  if (!req2 || !["documentos", "fotos", "midias"].includes(req2.categoria)) return res.status(404).json({ error: "Requisito não encontrado." });
  const mimetype = String(req.get("content-type") || "").split(";")[0].trim().slice(0, 120);
  const aceitos = formatosAceitos(req2);
  if (!aceitos.includes(mimetype)) return res.status(415).json({ error: "Formato de arquivo não aceito para este item." });
  const declarado = Number(req.get("content-length") || 0);
  if (declarado > MAX_ARQUIVO) return res.status(413).json({ error: "Arquivo maior que 25 MB." });
  const total = db.prepare("SELECT COUNT(*) n FROM lead_ficha_arquivos WHERE leadId = ? AND requisitoId = ?").get(ctx.lead.id, req2.id).n;
  if (total >= 20) return res.status(422).json({ error: "Limite de 20 arquivos por item." });
  let nome = "";
  try { nome = decodeURIComponent(String(req.get("x-arquivo-nome") || "")); } catch { /* vazio */ }
  nome = nome.replace(/[\\/\u0000-\u001f]/g, "").slice(0, 200) || "arquivo";
  const id = uid();
  const ext = (nome.match(/\.([a-z0-9]{1,6})$/i)?.[1] || mimetype.split("/")[1] || "bin").toLowerCase();
  const chave = `leads/${ctx.lead.companyId}/${ctx.lead.id}/${id}.${ext}`;
  try {
    const tamanho = await salvar(chave, req, { contentType: mimetype, maxBytes: MAX_ARQUIVO });
    db.prepare(`INSERT INTO lead_ficha_arquivos (id, leadId, campaignId, companyId, requisitoId, nome, mimetype, tamanho, chave, autorId, autorRole, validacao, criadoEm)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pendente', ?)`)
      .run(id, ctx.lead.id, ctx.lead.campaignId, ctx.lead.companyId, req2.id, nome, mimetype, tamanho, chave, req.user.entityId, req.user.role, agora());
    if (!["qualificado", "nao_qualificado", "pendente_analise"].includes(ctx.lead.qualificacaoStatus))
      db.prepare("UPDATE leads SET qualificacaoStatus = 'em_preenchimento', atualizadoEm = ? WHERE id = ?").run(agora(), ctx.lead.id);
    res.status(201).json(db.prepare("SELECT id, requisitoId, nome, mimetype, tamanho, autorId, autorRole, validacao, observacao, criadoEm FROM lead_ficha_arquivos WHERE id = ?").get(id));
  } catch (e) {
    if (e instanceof ArquivoGrandeDemais) return res.status(413).json({ error: "Arquivo maior que 25 MB." });
    console.error("[qualificacao] envio de arquivo:", e.message);
    res.status(502).json({ error: "Não foi possível enviar o arquivo. Tente de novo." });
  }
});

router.get("/leads/:id/ficha/arquivos/:arquivoId", async (req, res) => {
  const ctx = carregarLead(req, res); if (!ctx) return;
  const a = db.prepare("SELECT * FROM lead_ficha_arquivos WHERE id = ? AND leadId = ?").get(req.params.arquivoId, ctx.lead.id);
  if (!a) return res.status(404).json({ error: "Arquivo não encontrado." });
  const destino = join(tmpdir(), `ficha-${a.id}-${Date.now()}`);
  try {
    await baixarPara(a.chave, destino);
    res.setHeader("Content-Type", a.mimetype || "application/octet-stream");
    res.setHeader("Content-Disposition", `inline; filename="${encodeURIComponent(a.nome)}"`);
    res.setHeader("Cache-Control", "private, no-store");
    const s = createReadStream(destino);
    s.on("close", () => { try { unlinkSync(destino); } catch { /* já removido */ } });
    s.pipe(res);
  } catch (e) {
    console.error("[qualificacao] leitura de arquivo:", e.message);
    res.status(502).json({ error: "Não foi possível abrir o arquivo." });
  }
});

router.delete("/leads/:id/ficha/arquivos/:arquivoId", async (req, res) => {
  const ctx = carregarLead(req, res); if (!ctx) return;
  if (!podeEditarFicha(ctx.lead, req.user)) return res.status(403).json({ error: "Sem permissão" });
  const a = db.prepare("SELECT * FROM lead_ficha_arquivos WHERE id = ? AND leadId = ?").get(req.params.arquivoId, ctx.lead.id);
  if (!a) return res.status(404).json({ error: "Arquivo não encontrado." });
  if (a.validacao === "validado" && ctx.lead.qualificacaoStatus === "qualificado") return res.status(422).json({ error: "Evidência de um lead já qualificado não pode ser removida." });
  try { await remover(a.chave); } catch (e) { console.error("[qualificacao] remoção:", e.message); }
  db.prepare("DELETE FROM lead_ficha_arquivos WHERE id = ?").run(a.id);
  res.json({ ok: true });
});

// ── 7. Revisão da empresa ──────────────────────────────────────────────
router.post("/leads/:id/ficha/revisao", (req, res) => {
  const ctx = carregarLead(req, res); if (!ctx) return;
  if (!["empresa", "admin"].includes(req.user.role)) return res.status(403).json({ error: "Apenas a empresa revisa a qualificação." });
  try {
    const registro = revisarManualmente(ctx.lead, req.user, req.body || {});
    res.json({ analise: registro, ...montarFichaResposta(db.prepare("SELECT * FROM leads WHERE id = ?").get(ctx.lead.id), ctx.campanha, req.user) });
  } catch (e) { res.status(422).json({ error: e.message }); }
});

router.post("/leads/:id/ficha/reanalisar", async (req, res) => {
  const ctx = carregarLead(req, res); if (!ctx) return;
  if (!["empresa", "admin"].includes(req.user.role)) return res.status(403).json({ error: "Sem permissão" });
  const analise = await analisarEGravar(ctx.lead, ctx.campanha, req.user);
  res.json({ analise, ...montarFichaResposta(db.prepare("SELECT * FROM leads WHERE id = ?").get(ctx.lead.id), ctx.campanha, req.user) });
});

router.post("/leads/:id/ficha/complemento", (req, res) => {
  const ctx = carregarLead(req, res); if (!ctx) return;
  if (!["empresa", "admin"].includes(req.user.role)) return res.status(403).json({ error: "Sem permissão" });
  try {
    const complementos = solicitarComplemento(ctx.lead, req.user, req.body?.mensagem);
    notificar(ctx.lead.responsavelEtapaId || ctx.lead.sellerId, "lead", "Complemento solicitado na qualificação", `${ctx.lead.nome || "Lead"}: ${String(req.body?.mensagem || "").slice(0, 200)}`);
    res.json({ ok: true, complementos });
  } catch (e) { res.status(422).json({ error: e.message }); }
});

// Prévia local (sem gravar) para a empresa conferir a lógica de pontuação.
router.post("/campaigns/:id/qualificacao/simular", (req, res) => {
  const campanha = campanhaDaEmpresa(req, res); if (!campanha) return;
  const config = req.body?.config || lerConfig(campanha);
  const perguntas = Array.isArray(req.body?.perguntas) ? req.body.perguntas : lerPerguntas(campanha);
  res.json(analisarFicha({ config, perguntas, ficha: req.body?.ficha || {} }));
});

export { lerFicha };
export default router;
