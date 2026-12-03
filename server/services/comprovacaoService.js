// Comprovação de atividades comerciais.
//
// Gerencia o ciclo de vida de cada método de comprovação por atividade:
// - envio de solicitação de confirmação via WhatsApp oficial da RYCS
// - atualização de status via webhook
// - vinculação automática de registros gerados pelo sistema

import db, { uid, agora } from "../db.js";
import { envioConfigurado, enviarTexto, enviarTemplate, numeroWhatsapp } from "./whatsappDisparo.js";
import { urlApp } from "./email.js";
import { DEFINICAO_ATIVIDADES, STATUS_COMPROVACAO, montarMensagemComprovacao, METODOS_WHATSAPP } from "../../shared/comprovacaoAtividades.js";
import { createHash } from "node:crypto";
import { registrarAcaoComercial } from "./pipelineVendas.js";

const LIMITE_REENVIOS = 3;
const JANELA_REENVIO_MS = 24 * 60 * 60 * 1000; // 24h

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

// ── Leitura ─────────────────────────────────────────────────────────────────

export function listarComprovacoes(leadId, campaignId) {
  return db.prepare(
    "SELECT * FROM comprovacao_atividades WHERE leadId = ? AND campaignId = ? ORDER BY criadoEm ASC"
  ).all(leadId, campaignId).map(row => ({
    ...row,
    pessoaContato: jsonSafe(row.pessoaContato, {}),
    dadosExtras: jsonSafe(row.dadosExtras, {}),
  }));
}

export function buscarPorToken(tokenHash) {
  return db.prepare("SELECT * FROM comprovacao_atividades WHERE tokenHash = ?").get(tokenHash);
}

export function pessoasDoLead(leadId) {
  return db.prepare("SELECT * FROM lead_pessoas WHERE leadId = ? ORDER BY principal DESC, criadoEm ASC").all(leadId);
}

// ── Inicializar comprovações recomendadas ───────────────────────────────────

export function inicializarComprovacoes({ leadId, campaignId, sellerId, atividadeId, metodos }) {
  const ts = agora();
  const existing = db.prepare(
    "SELECT metodoId FROM comprovacao_atividades WHERE leadId = ? AND campaignId = ? AND atividadeId = ?"
  ).all(leadId, campaignId, atividadeId).map(r => r.metodoId);

  for (const metodoId of metodos) {
    if (existing.includes(metodoId)) continue;
    db.prepare(
      `INSERT OR IGNORE INTO comprovacao_atividades
       (id, leadId, campaignId, sellerId, atividadeId, metodoId, status, criadoEm, atualizadoEm)
       VALUES (?, ?, ?, ?, ?, ?, 'nao_solicitada', ?, ?)`
    ).run(uid(), leadId, campaignId, sellerId, atividadeId, metodoId, ts, ts);
  }
}

// ── Envio de solicitação via WhatsApp ───────────────────────────────────────

export async function solicitarConfirmacaoWhatsapp({
  leadId, campaignId, sellerId, atividadeId, metodoId,
  pessoaContato, nomeEmpresa, nomeProfissional, camposExtras = {},
}) {
  if (!METODOS_WHATSAPP.has(metodoId)) {
    return { enviado: false, motivo: "metodo_sem_whatsapp" };
  }

  const comprov = db.prepare(
    "SELECT * FROM comprovacao_atividades WHERE leadId = ? AND campaignId = ? AND atividadeId = ? AND metodoId = ?"
  ).get(leadId, campaignId, atividadeId, metodoId);

  // Verificar limite de reenvios
  const enviados = comprov?.enviosCount || 0;
  const ultimoEnvio = comprov?.ultimoEnvioEm || 0;
  const agoraMs = agora();
  if (enviados >= LIMITE_REENVIOS && (agoraMs - ultimoEnvio) < JANELA_REENVIO_MS) {
    return { enviado: false, motivo: "limite_reenvio", enviosRestantes: 0 };
  }

  if (!envioConfigurado()) {
    return { enviado: false, motivo: "whatsapp_nao_configurado" };
  }

  const whats = pessoaContato?.telefone || pessoaContato?.whatsapp || "";
  const numero = numeroWhatsapp(whats);
  if (!numero) {
    return { enviado: false, motivo: "numero_invalido" };
  }

  const token = uid();
  const tokenHash = hashToken(token);
  const APP_URL = urlApp();
  const linkConfirmacao = `${APP_URL}/comprovar/${token}`;
  const nomeCliente = pessoaContato?.nome || "";

  const texto = montarMensagemComprovacao({
    atividadeId, nomeCliente, nomeProfissional, nomeEmpresa, camposExtras, linkConfirmacao,
  });

  try {
    const wamid = await enviarTexto({ numero, texto, origem: `comprovacao_${atividadeId}` });
    const expiraEm = agoraMs + 48 * 60 * 60 * 1000;
    const ts = agora();

    if (comprov) {
      db.prepare(
        `UPDATE comprovacao_atividades
         SET status = 'aguardando_resposta', token = ?, tokenHash = ?, expiraEm = ?,
             pessoaContato = ?, wamid = ?, enviosCount = enviosCount + 1,
             ultimoEnvioEm = ?, dadosExtras = ?, atualizadoEm = ?
         WHERE id = ?`
      ).run(token, tokenHash, expiraEm, JSON.stringify(pessoaContato), wamid,
        ts, JSON.stringify(camposExtras), ts, comprov.id);
    } else {
      db.prepare(
        `INSERT INTO comprovacao_atividades
         (id, leadId, campaignId, sellerId, atividadeId, metodoId, status, token, tokenHash,
          expiraEm, pessoaContato, wamid, enviosCount, ultimoEnvioEm, dadosExtras, criadoEm, atualizadoEm)
         VALUES (?, ?, ?, ?, ?, ?, 'aguardando_resposta', ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`
      ).run(uid(), leadId, campaignId, sellerId, atividadeId, metodoId, token, tokenHash,
        expiraEm, JSON.stringify(pessoaContato), wamid, ts, JSON.stringify(camposExtras), ts, ts);
    }

    return { enviado: true, wamid, enviosRestantes: Math.max(0, LIMITE_REENVIOS - enviados - 1) };
  } catch (err) {
    const ts = agora();
    if (comprov) {
      db.prepare(
        "UPDATE comprovacao_atividades SET status = 'falha_envio', atualizadoEm = ? WHERE id = ?"
      ).run(ts, comprov.id);
    } else {
      db.prepare(
        `INSERT OR IGNORE INTO comprovacao_atividades
         (id, leadId, campaignId, sellerId, atividadeId, metodoId, status, criadoEm, atualizadoEm)
         VALUES (?, ?, ?, ?, ?, ?, 'falha_envio', ?, ?)`
      ).run(uid(), leadId, campaignId, sellerId, atividadeId, metodoId, ts, ts);
    }
    return { enviado: false, motivo: "erro_envio", detalhe: err.message };
  }
}

// ── Resposta do cliente (via link ou webhook) ───────────────────────────────

export function processarResposta({ tokenHash, confirmada }) {
  const comprov = db.prepare("SELECT * FROM comprovacao_atividades WHERE tokenHash = ?").get(tokenHash);
  if (!comprov) return { ok: false, motivo: "token_invalido" };

  const agoraMs = agora();
  if (comprov.expiraEm && agoraMs > comprov.expiraEm) {
    db.prepare("UPDATE comprovacao_atividades SET status = 'expirada', atualizadoEm = ? WHERE id = ?").run(agoraMs, comprov.id);
    return { ok: false, motivo: "token_expirado", status: "expirada" };
  }

  if (["confirmada", "nao_reconhecida"].includes(comprov.status)) {
    return { ok: false, motivo: "ja_respondida", status: comprov.status };
  }

  const novoStatus = confirmada ? "confirmada" : "nao_reconhecida";
  db.prepare(
    "UPDATE comprovacao_atividades SET status = ?, respondidaEm = ?, atualizadoEm = ? WHERE id = ?"
  ).run(novoStatus, agoraMs, agoraMs, comprov.id);
  if (confirmada) moverPipeline(comprov.leadId, comprov.campaignId, comprov.atividadeId, "confirmada pelo cliente");

  return { ok: true, status: novoStatus, leadId: comprov.leadId, campaignId: comprov.campaignId, atividadeId: comprov.atividadeId };
}

// ── Vinculação automática (registro pelo sistema) ───────────────────────────

export function vincularRegistroAutomatico({ leadId, campaignId, atividadeId, metodoId, status = "confirmada" }) {
  const existing = db.prepare(
    "SELECT id FROM comprovacao_atividades WHERE leadId = ? AND campaignId = ? AND atividadeId = ? AND metodoId = ?"
  ).get(leadId, campaignId, atividadeId, metodoId);

  const ts = agora();
  if (existing) {
    db.prepare(
      "UPDATE comprovacao_atividades SET status = ?, respondidaEm = ?, atualizadoEm = ? WHERE id = ?"
    ).run(status, ts, ts, existing.id);
    if (status === "confirmada") moverPipeline(leadId, campaignId, atividadeId, "registro do sistema");
  }
}

// Atividade validada move a oportunidade do lead no Pipeline de vendas
// (somente pipelines automáticos ou híbridos; nunca gera pagamento).
function moverPipeline(leadId, campaignId, atividadeId, origem) {
  const companyId = db.prepare("SELECT companyId FROM campaigns WHERE id = ?").get(campaignId)?.companyId;
  if (companyId) registrarAcaoComercial({ companyId, leadId, acao: atividadeId, origem });
}

// ── Adicionar pessoa de contato ao lead ─────────────────────────────────────

export function adicionarPessoaLead({ leadId, nome, cargo, telefone, email, principal = false }) {
  const ts = agora();
  const id = uid();
  if (principal) {
    db.prepare("UPDATE lead_pessoas SET principal = 0 WHERE leadId = ?").run(leadId);
  }
  db.prepare(
    "INSERT INTO lead_pessoas (id, leadId, nome, cargo, telefone, email, principal, criadoEm) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(id, leadId, nome, cargo || "", telefone || "", email || "", principal ? 1 : 0, ts);
  return { id, leadId, nome, cargo, telefone, email, principal };
}

// ── Helpers ─────────────────────────────────────────────────────────────────

function jsonSafe(v, padrao) {
  try { return JSON.parse(v || JSON.stringify(padrao)); } catch { return padrao; }
}
