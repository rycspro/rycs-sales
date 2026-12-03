// Qualificação de leads: ficha individual por lead, análise e regras de
// remuneração da atividade "Lead qualificado".
//
// A pontuação é sempre determinística (shared/qualificacaoFicha.js) e usa os
// critérios aprovados pela empresa. A IA só valida evidências que consegue ler
// (imagens e PDFs) e escreve o resumo em linguagem simples; ela não altera o
// percentual. Evidência que não pôde ser analisada fica pendente para revisão.

import db, { uid, agora } from "../db.js";
import { analisarFicha, listarRequisitos, normalizarConfig, configPadrao } from "../../shared/qualificacaoFicha.js";
import { lerBuffer } from "./arquivos.js";

const json = (v, padrao) => {
  if (v == null || v === "") return padrao;
  try {
    let r = JSON.parse(v);
    if (typeof r === "string") r = JSON.parse(r);
    return r ?? padrao;
  } catch { return padrao; }
};

export function lerConfig(campanha) {
  const legados = json(campanha?.criteriosQualificacaoLeads, []);
  return normalizarConfig(json(campanha?.qualificacaoConfig, configPadrao()), Array.isArray(legados) ? legados : []);
}

export function lerPerguntas(campanha) {
  const p = json(campanha?.perguntasQualificacao, []);
  return Array.isArray(p) ? p : [];
}

export function acoesDaCampanha(campanha) {
  const a = json(campanha?.acoesAtivas, []);
  if (Array.isArray(a) && a.length) return a.map((x) => (typeof x === "string" ? x : x?.id)).filter(Boolean);
  return Object.keys(json(campanha?.tarefas, {}) || {});
}

// Ficha do lead com os arquivos (que ficam em tabela própria, com a chave
// privada do storage fora do que vai para o cliente).
export function lerFicha(lead) {
  const f = json(lead?.qualificacaoFicha, {});
  const ficha = { respostas: {}, autores: {}, complementos: [], historicoRevisoes: [], ...(f && typeof f === "object" ? f : {}) };
  // Respostas do questionário antigo (lista) entram na ficha nova.
  if (!Object.keys(ficha.respostas || {}).length) {
    const antigas = json(lead?.qualificacaoParcial, null) || json(lead?.qualificacaoRespostas, []);
    if (Array.isArray(antigas)) for (const r of antigas) if (r?.perguntaId) ficha.respostas[r.perguntaId] = r.valor;
  }
  const arquivos = {};
  const linhas = lead?.id ? db.prepare("SELECT id, requisitoId, nome, mimetype, tamanho, autorId, autorRole, validacao, observacao, validadoPor, criadoEm FROM lead_ficha_arquivos WHERE leadId = ? ORDER BY criadoEm").all(lead.id) : [];
  for (const a of linhas) (arquivos[a.requisitoId] ||= []).push(a);
  ficha.arquivos = arquivos;
  return ficha;
}

const fichaParaSalvar = (ficha) => {
  const { arquivos, ...resto } = ficha;
  return JSON.stringify(resto).slice(0, 200000);
};

// Quem recebeu o lead por handoff (closer) também vê a ficha.
function recebeuPorHandoff(leadId, sellerId) {
  const evs = db.prepare("SELECT dados FROM lead_events WHERE leadId = ? AND tipo = 'handoff'").all(leadId);
  return evs.some((e) => json(e.dados, {})?.para === sellerId);
}

export function podeVerFicha(lead, user) {
  if (!lead || !user) return false;
  if (user.role === "admin") return true;
  if (user.role === "empresa") return user.entityId === lead.companyId;
  if (user.role === "vendedor") return user.entityId === lead.sellerId || user.entityId === lead.responsavelEtapaId || recebeuPorHandoff(lead.id, user.entityId);
  return false;
}

export function podeEditarFicha(lead, user) {
  if (!lead || user?.role !== "vendedor") return false;
  return user.entityId === lead.sellerId || user.entityId === lead.responsavelEtapaId || recebeuPorHandoff(lead.id, user.entityId);
}

export function montarFichaResposta(lead, campanha, user) {
  const config = lerConfig(campanha);
  const perguntas = lerPerguntas(campanha);
  const ficha = lerFicha(lead);
  const requisitos = listarRequisitos(config, perguntas);
  const previa = analisarFicha({ config, perguntas, ficha, acoes: acoesDaCampanha(campanha) });
  return {
    lead: { id: lead.id, nome: lead.nome, empresa: lead.empresa, cargo: lead.cargo, telefone: lead.telefone, email: lead.email, origem: lead.origemLead || lead.origem, sellerId: lead.sellerId, campaignId: lead.campaignId },
    ativa: config.ativa,
    config: { categorias: config.categorias, percentualMinimo: config.percentualMinimo, versao: config.versao },
    requisitos,
    ficha,
    status: lead.qualificacaoStatus || "nao_iniciado",
    analise: ficha.analise || null,
    progresso: { preenchidos: previa.preenchidos, total: previa.total, percentual: previa.preenchimento, obrigatoriosFaltando: previa.obrigatoriosFaltando },
    podeEditar: podeEditarFicha(lead, user),
    podeRevisar: user?.role === "empresa" || user?.role === "admin",
  };
}

// Salva respostas parciais (salvamento automático). Só o profissional
// responsável edita; cada resposta guarda quem a deu.
export function salvarRespostas(lead, campanha, user, respostas = {}) {
  const ficha = lerFicha(lead);
  const permitidos = new Set(listarRequisitos(lerConfig(campanha), lerPerguntas(campanha)).map((r) => r.id));
  for (const [k, v] of Object.entries(respostas || {})) {
    if (!permitidos.has(k)) continue;
    const valor = Array.isArray(v) ? v.slice(0, 50).map((x) => String(x).slice(0, 500)) : v == null ? "" : String(v).slice(0, 5000);
    ficha.respostas[k] = valor;
    ficha.autores[k] = user.entityId;
  }
  const status = ["qualificado", "nao_qualificado", "pendente_analise"].includes(lead.qualificacaoStatus) ? lead.qualificacaoStatus : "em_preenchimento";
  ficha.atualizadoEm = agora();
  const prog = analisarFicha({ config: lerConfig(campanha), perguntas: lerPerguntas(campanha), ficha }).preenchimento;
  db.prepare("UPDATE leads SET qualificacaoFicha = ?, qualificacaoStatus = ?, qualificacaoPreenchimento = ?, atualizadoEm = ? WHERE id = ?")
    .run(fichaParaSalvar(ficha), status, prog, agora(), lead.id);
  return { ok: true, status, preenchimento: prog };
}

const CLASSIFICACAO_LEGADA = { qualificado: "qualificado", nao_qualificado: "desqualificado", pendente_analise: "insuficiente", em_preenchimento: "pendente", nao_iniciado: "pendente" };

// ── IA: validação de evidências legíveis e resumo ──────────────────────
async function clienteIA() {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  return new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
}
const MODELO_IA = "claude-haiku-4-5-20251001";

export async function validarEvidenciasComIA(lead, requisitos, { cliente } = {}) {
  const ia = cliente || (await clienteIA());
  if (!ia) return 0;
  const porId = new Map(requisitos.map((r) => [r.id, r]));
  const pendentes = db.prepare("SELECT * FROM lead_ficha_arquivos WHERE leadId = ? AND validacao = 'pendente' ORDER BY criadoEm LIMIT 6").all(lead.id);
  let analisados = 0;
  for (const a of pendentes) {
    const req = porId.get(a.requisitoId);
    const ehImagem = /^image\/(jpeg|png|webp)$/.test(a.mimetype);
    const ehPdf = a.mimetype === "application/pdf";
    if (!req || !(ehImagem || ehPdf) || a.tamanho > 5 * 1024 * 1024) continue; // áudio/vídeo/HEIC: revisão humana
    try {
      const buf = await lerBuffer(a.chave, 5 * 1024 * 1024);
      const bloco = ehImagem
        ? { type: "image", source: { type: "base64", media_type: a.mimetype, data: buf.toString("base64") } }
        : { type: "document", source: { type: "base64", media_type: "application/pdf", data: buf.toString("base64") } };
      const r = await ia.messages.create({
        model: MODELO_IA, max_tokens: 300,
        system: "Você valida evidências de qualificação comercial. Responda APENAS JSON {\"status\":\"validado|insuficiente|inconsistente|indeterminado\",\"observacao\":\"...\"}. Use 'indeterminado' se não for possível concluir. Não invente informações. Português do Brasil, uma frase curta.",
        messages: [{ role: "user", content: [bloco, { type: "text", text: `Requisito: ${req.nome}\nOrientações: ${req.descricao || "—"}\nCritério de validação: ${req.criterioValidacao || "O arquivo corresponde ao que foi pedido e está legível."}\nLead: ${lead.nome || "—"}` }] }],
      });
      const t = r.content.map((b) => b.text || "").join("");
      const out = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
      if (["validado", "insuficiente", "inconsistente"].includes(out.status)) {
        db.prepare("UPDATE lead_ficha_arquivos SET validacao = ?, observacao = ?, validadoPor = 'ia' WHERE id = ?").run(out.status, String(out.observacao || "").slice(0, 300), a.id);
        analisados++;
      }
    } catch (e) {
      console.error("[qualificacao] validação de evidência:", e.message);
    }
  }
  return analisados;
}

async function resumoComIA(lead, requisitos, ficha, analise, { cliente } = {}) {
  const ia = cliente || (await clienteIA());
  if (!ia) return null;
  try {
    const linhas = requisitos.filter((r) => ficha.respostas?.[r.id] != null && ficha.respostas[r.id] !== "")
      .map((r) => `- ${r.nome}: ${Array.isArray(ficha.respostas[r.id]) ? ficha.respostas[r.id].join(", ") : ficha.respostas[r.id]}`).join("\n").slice(0, 6000);
    const r = await ia.messages.create({
      model: MODELO_IA, max_tokens: 400,
      system: "Você explica, em até 4 frases simples em português do Brasil, o resultado da qualificação de um lead. Use apenas os dados fornecidos, não invente nada, não altere o resultado nem o percentual. Aponte inconsistências entre respostas, se houver, e o que falta coletar.",
      messages: [{ role: "user", content: `Lead: ${lead.nome}\nResultado calculado: ${analise.status} — aderência ${analise.aderencia ?? "sem critérios"}% (mínimo ${analise.percentualMinimo}%)\nMotivos: ${analise.motivos.join(" ")}\nEvidências: ${analise.evidencias.map((e) => `${e.nome}: ${e.status}`).join("; ") || "nenhuma"}\nRespostas:\n${linhas || "(nenhuma)"}` }],
    });
    return r.content.map((b) => b.text || "").join("").trim().slice(0, 1500) || null;
  } catch (e) {
    console.error("[qualificacao] resumo IA:", e.message);
    return null;
  }
}

// Analisa e grava o resultado. Guarda a versão dos critérios e um retrato
// deles no histórico do lead — mudanças futuras não reescrevem o passado.
export async function analisarEGravar(lead, campanha, user, { usarIA = true, cliente } = {}) {
  const config = lerConfig(campanha);
  const perguntas = lerPerguntas(campanha);
  const requisitos = listarRequisitos(config, perguntas);
  if (usarIA) await validarEvidenciasComIA(lead, requisitos, { cliente });
  const ficha = lerFicha(lead);
  const analise = analisarFicha({ config, perguntas, ficha, acoes: acoesDaCampanha(campanha) });
  const resumoIA = usarIA ? await resumoComIA(lead, requisitos, ficha, analise, { cliente }) : null;
  const registro = {
    ...analise,
    resumoIA,
    analisadoEm: agora(),
    analisadoPor: user?.entityId || "sistema",
    enviadoPor: user?.role === "vendedor" ? user.entityId : ficha.enviadoPor || "",
    revisaoManual: null,
  };
  ficha.analise = registro;
  ficha.enviadoEm = agora();
  if (user?.role === "vendedor") ficha.enviadoPor = user.entityId;
  if (registro.status === "qualificado") ficha.qualificadoPor = ficha.enviadoPor || lead.sellerId;
  gravarResultado(lead, ficha, registro, { tipoEvento: "qualificacao_analise", criterios: config.criterios, actorSellerId: user?.role === "vendedor" ? user.entityId : lead.sellerId });
  return registro;
}

function gravarResultado(lead, ficha, registro, { tipoEvento, criterios, actorSellerId, extra = {} }) {
  db.prepare(`UPDATE leads SET qualificacaoFicha = ?, qualificacaoStatus = ?, qualificacaoAderencia = ?, qualificacaoPreenchimento = ?,
              qualificacaoScore = ?, qualificacaoClassificacao = ?, atualizadoEm = ? WHERE id = ?`)
    .run(fichaParaSalvar(ficha), registro.status, registro.aderencia, registro.preenchimento ?? 0,
      registro.aderencia ?? 0, CLASSIFICACAO_LEGADA[registro.status] || "pendente", agora(), lead.id);
  db.prepare("INSERT INTO lead_events (id, leadId, sellerId, tipo, dados, criadoEm) VALUES (?, ?, ?, ?, ?, ?)")
    .run(uid(), lead.id, actorSellerId || lead.sellerId, tipoEvento, JSON.stringify({
      status: registro.status, aderencia: registro.aderencia, preenchimento: registro.preenchimento,
      versaoCriterios: registro.versaoCriterios, percentualMinimo: registro.percentualMinimo,
      criterios: (criterios || []).map(({ id, nome, requisitoId, peso, obrigatorio, eliminatorio, condicao, respostaEsperada }) => ({ id, nome, requisitoId, peso, obrigatorio, eliminatorio, condicao, respostaEsperada })),
      ...extra,
    }).slice(0, 20000), agora());
}

// Revisão manual da empresa: muda o status com justificativa e responsável.
// Não mexe em pagamentos já aprovados.
export function revisarManualmente(lead, user, { status, justificativa, validacoes = [] }) {
  if (!["qualificado", "nao_qualificado", "pendente_analise", "", undefined, null].includes(status)) throw new Error("Status inválido.");
  if (status && !String(justificativa || "").trim()) throw new Error("Informe a justificativa da revisão.");
  for (const v of validacoes) {
    if (!["validado", "insuficiente", "inconsistente", "pendente"].includes(v.validacao)) continue;
    db.prepare("UPDATE lead_ficha_arquivos SET validacao = ?, observacao = ?, validadoPor = ? WHERE id = ? AND leadId = ?")
      .run(v.validacao, String(v.observacao || "").slice(0, 300), user.entityId, v.id, lead.id);
  }
  const ficha = lerFicha(lead);
  const anterior = ficha.analise || {};
  const porNome = user.role === "empresa" ? db.prepare("SELECT nome FROM companies WHERE id = ?").get(user.entityId)?.nome || "Empresa" : "Administrador";
  const revisao = { por: user.entityId, porNome, papel: user.role, em: agora(), statusAnterior: lead.qualificacaoStatus, status: status || lead.qualificacaoStatus, justificativa: String(justificativa || "").slice(0, 1000) };
  ficha.historicoRevisoes = [...(ficha.historicoRevisoes || []), revisao].slice(-50);
  const registro = { ...anterior, status: revisao.status, revisaoManual: revisao };
  if (revisao.status === "qualificado") ficha.qualificadoPor = ficha.qualificadoPor || ficha.enviadoPor || lead.sellerId;
  ficha.analise = registro;
  gravarResultado(lead, ficha, { ...registro, aderencia: anterior.aderencia ?? null, preenchimento: anterior.preenchimento ?? lead.qualificacaoPreenchimento ?? 0 }, { tipoEvento: "qualificacao_revisao", criterios: [], actorSellerId: lead.sellerId, extra: { revisao } });
  return registro;
}

export function solicitarComplemento(lead, user, mensagem) {
  const texto = String(mensagem || "").trim().slice(0, 1000);
  if (!texto) throw new Error("Descreva o que precisa ser complementado.");
  const ficha = lerFicha(lead);
  ficha.complementos = [...(ficha.complementos || []), { mensagem: texto, por: user.entityId, em: agora(), atendido: false }].slice(-30);
  db.prepare("UPDATE leads SET qualificacaoFicha = ?, qualificacaoStatus = 'em_preenchimento', atualizadoEm = ? WHERE id = ?").run(fichaParaSalvar(ficha), agora(), lead.id);
  db.prepare("INSERT INTO lead_events (id, leadId, sellerId, tipo, dados, criadoEm) VALUES (?, ?, ?, 'qualificacao_complemento', ?, ?)")
    .run(uid(), lead.id, lead.sellerId, JSON.stringify({ mensagem: texto, por: user.entityId }), agora());
  return ficha.complementos;
}

// ── Remuneração "Lead qualificado" ────────────────────────────────────
export function leadQualificadoJaRemunerado(campaignId, leadId) {
  return !!db.prepare("SELECT 1 FROM submissions WHERE campaignId = ? AND leadId = ? AND tipo = 'lead_qualificado' AND status NOT IN ('recusado','ia_recusado') LIMIT 1").get(campaignId, leadId);
}

// Retorna null quando o envio pode seguir, ou { status, error }.
// Só vale para campanhas com a qualificação ativa; nas demais, só impede
// pagar duas vezes pelo mesmo lead.
export function bloqueioLeadQualificado({ campanha, sellerId, leadId }) {
  if (!campanha) return null;
  const config = lerConfig(campanha);
  if (!config.ativa) {
    if (leadId && leadQualificadoJaRemunerado(campanha.id, leadId)) return { status: 409, error: "Este lead qualificado já gerou uma remuneração nesta campanha." };
    return null;
  }
  if (!leadId) return { status: 400, error: "Selecione o lead qualificado." };
  const lead = db.prepare("SELECT * FROM leads WHERE id = ? AND campaignId = ?").get(leadId, campanha.id);
  if (!lead) return { status: 422, error: "Lead não pertence a esta campanha." };
  if (lead.qualificacaoStatus !== "qualificado") return { status: 422, error: "A remuneração só é liberada para leads com a qualificação aprovada." };
  const ficha = lerFicha(lead);
  const autorizados = new Set([lead.sellerId, lead.responsavelEtapaId, ficha.qualificadoPor].filter(Boolean));
  if (!autorizados.has(sellerId)) return { status: 403, error: "Somente o profissional que qualificou este lead pode registrar a atividade." };
  if (leadQualificadoJaRemunerado(campanha.id, leadId)) return { status: 409, error: "Este lead qualificado já gerou uma remuneração nesta campanha." };
  return null;
}
