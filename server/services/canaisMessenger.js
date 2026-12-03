// Facebook (Páginas) pela API oficial da Meta: Messenger e comentários das
// publicações da Página. Login do Facebook (OAuth); a empresa ou o profissional
// escolhe quais Páginas autorizar. Cada Página vira uma conexão "messenger".
//
// Ambiente: META_APP_ID e META_APP_SECRET (o mesmo app dos anúncios), com o
// produto Messenger e o webhook "page" assinado (messages, messaging_postbacks,
// message_deliveries, message_reads, message_echoes, feed).

import db, { uid, agora } from "../db.js";
import { graph, cifrar, decifrar, versaoGraph, ErroMeta, metaConfigurada } from "./meta.js";
import { notificar } from "../routes/notifications.js";
import {
  conexaoPorId, salvarConexao, marcarErroConexao, encerrarConexao, registrarMensagem, atualizarStatus, conversaDoUsuario, erroCanal, ler,
} from "./canais.js";
import { janelaAberta, bytes, LIMITE_TEXTO } from "../../shared/canais.js";

const DIA = 24 * 60 * 60 * 1000;
const FB = () => `https://graph.facebook.com/${versaoGraph()}`;

// O que a RYCS precisa para atender pelo Messenger e pelos comentários da Página.
export const ESCOPOS = ["pages_show_list", "pages_messaging", "pages_manage_metadata", "pages_read_engagement", "pages_manage_engagement", "pages_read_user_content"];
export const messengerConfigurado = () => metaConfigurada();

export const redirectMessenger = () => `${(process.env.PUBLIC_URL || process.env.FRONTEND_URL || "https://app.rycs.pro").replace(/\/+$/, "")}/api/messenger/callback`;

export function urlLogin(state) {
  const u = new URL(`https://www.facebook.com/${versaoGraph()}/dialog/oauth`);
  u.searchParams.set("client_id", process.env.META_APP_ID || "");
  u.searchParams.set("redirect_uri", redirectMessenger());
  u.searchParams.set("state", state);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", ESCOPOS.join(","));
  // Pede de novo as permissões recusadas antes (reconectar).
  u.searchParams.set("auth_type", "rerequest");
  return u.toString();
}

// Troca o código por token de longa duração e guarda as Páginas para a escolha.
// Nada é conectado até a pessoa escolher as Páginas na RYCS.
export async function concluirLogin({ companyId, sellerId = null, userId, code }) {
  const base = { client_id: process.env.META_APP_ID, client_secret: process.env.META_APP_SECRET };
  const curto = await graph(`${FB()}/oauth/access_token`, { params: { ...base, redirect_uri: redirectMessenger(), code } });
  let token = curto.access_token;
  try { token = (await graph(`${FB()}/oauth/access_token`, { params: { ...base, grant_type: "fb_exchange_token", fb_exchange_token: token } })).access_token || token; }
  catch { /* segue com o token curto: as Páginas ainda vêm com token próprio */ }
  const permissoes = ((await graph(`${FB()}/me/permissions`, { token })).data || []).filter((p) => p.status === "granted").map((p) => p.permission);
  const paginas = [];
  let url = `${FB()}/me/accounts`, params = { fields: "id,name,access_token,tasks,picture{url},instagram_business_account{id,username}", limit: 50 };
  for (let i = 0; i < 5 && url; i++) {
    const r = await graph(url, { token, params });
    for (const p of r.data || []) paginas.push({ id: p.id, nome: p.name, token: cifrar(p.access_token || ""), tarefas: p.tasks || [], foto: p.picture?.data?.url || "", instagram: p.instagram_business_account || null });
    url = r.paging?.next || null; params = {};
  }
  const id = uid();
  db.prepare("DELETE FROM canais_pendentes WHERE expiraEm < ?").run(agora());
  db.prepare("INSERT INTO canais_pendentes (id, canal, companyId, sellerId, userId, token, opcoes, permissoes, expiraEm, criadoEm) VALUES (?, 'messenger', ?, ?, ?, ?, ?, ?, ?, ?)")
    .run(id, companyId, sellerId, userId, cifrar(token), JSON.stringify(paginas), JSON.stringify(permissoes), agora() + 30 * 60 * 1000, agora());
  return id;
}

export function pendente(id, userId) {
  const p = db.prepare("SELECT * FROM canais_pendentes WHERE id = ? AND userId = ? AND expiraEm > ?").get(String(id), userId, agora());
  if (!p) return null;
  const permissoes = ler(p.permissoes, []);
  const ja = new Set(db.prepare("SELECT externoId FROM canais_conexoes WHERE canal = 'messenger' AND companyId = ? AND status != 'desconectada'").all(p.companyId).map((r) => r.externoId));
  return {
    id: p.id, companyId: p.companyId, permissoes, faltando: ESCOPOS.filter((e) => !permissoes.includes(e)),
    paginas: ler(p.opcoes, []).map((pg) => ({
      id: pg.id, nome: pg.nome, foto: pg.foto, instagram: pg.instagram?.username || null, conectada: ja.has(pg.id),
      podeAtender: (pg.tarefas || []).some((t) => ["MESSAGING", "MODERATE", "MANAGE"].includes(t)),
    })),
  };
}

const CAMPOS_ASSINATURA = "messages,messaging_postbacks,message_deliveries,message_reads,message_echoes,feed";
async function assinar(paginaId, token) {
  try { await graph(`${FB()}/${paginaId}/subscribed_apps`, { token, metodo: "POST", params: { subscribed_fields: CAMPOS_ASSINATURA } }); }
  catch (e) { if (e?.codigo !== 100) throw e; await graph(`${FB()}/${paginaId}/subscribed_apps`, { token, metodo: "POST", params: { subscribed_fields: "messages,messaging_postbacks,feed" } }); }
}

export async function confirmarPaginas(id, userId, ids) {
  const p = db.prepare("SELECT * FROM canais_pendentes WHERE id = ? AND userId = ? AND expiraEm > ?").get(String(id), userId, agora());
  if (!p) throw erroCanal("A escolha expirou. Conecte o Facebook de novo.", 410);
  const escolhidas = ler(p.opcoes, []).filter((pg) => (ids || []).map(String).includes(String(pg.id)));
  if (!escolhidas.length) throw erroCanal("Escolha ao menos uma Página.");
  const permissoes = ler(p.permissoes, []);
  const feitas = [], falhas = [];
  for (const pg of escolhidas) {
    const token = decifrar(pg.token);
    if (!token) { falhas.push({ pagina: pg.nome, erro: "A Meta não liberou acesso a esta Página." }); continue; }
    try {
      const c = salvarConexao({
        companyId: p.companyId, sellerId: p.sellerId || null, canal: "messenger", externoId: pg.id, nome: pg.nome, foto: pg.foto,
        token: cifrar(token), tokenExpiraEm: null, userId,
        dados: { permissoes, nomePerfil: pg.nome, instagramVinculado: pg.instagram?.username || null, autorizados: autorizadosAnteriores(p.companyId, pg.id) },
      });
      await assinar(pg.id, token);
      feitas.push(c.id);
      importarRecentes(c.id).catch((e) => console.warn("[canais] messenger recentes:", e?.message));
    } catch (e) {
      falhas.push({ pagina: pg.nome, erro: e?.message || "Falha ao conectar." });
    }
  }
  db.prepare("DELETE FROM canais_pendentes WHERE id = ?").run(p.id);
  return { conectadas: feitas.length, falhas };
}

// Reconectar não apaga quem já estava autorizado a atender a Página.
function autorizadosAnteriores(companyId, paginaId) {
  const antiga = db.prepare("SELECT dados FROM canais_conexoes WHERE canal = 'messenger' AND externoId = ? AND companyId = ?").get(String(paginaId), companyId);
  return ler(antiga?.dados, {}).autorizados || [];
}

export async function desconectar(conexao) {
  if (conexao.token) await graph(`${FB()}/${conexao.externoId}/subscribed_apps`, { token: decifrar(conexao.token), metodo: "DELETE" }).catch(() => null);
  encerrarConexao(conexao.id);
}

// ── Histórico disponível pela API (conversas recentes da Página) ─────────

export async function importarRecentes(conexaoId) {
  const c = conexaoPorId(conexaoId);
  if (!c?.token) return 0;
  const token = decifrar(c.token);
  let n = 0;
  const lista = (await graph(`${FB()}/${c.externoId}/conversations`, { token, params: { platform: "messenger", limit: 25, fields: "id,participants,updated_time" } })).data || [];
  for (const item of lista) {
    try {
      const conv = await graph(`${FB()}/${item.id}`, { token, params: { fields: "messages.limit(50){id,created_time,from,to,message,attachments{mime_type,name,image_data{url},video_data{url},file_url}}" } });
      const msgs = (conv.messages?.data || []).map((m) => ({ ...m, em: Date.parse(m.created_time) || 0 })).sort((a, b) => a.em - b.em);
      for (const m of msgs) {
        const minha = String(m.from?.id) === String(c.externoId);
        const outro = minha ? m.to?.data?.[0] : m.from;
        if (!outro?.id || !m.em) continue;
        const anexo = m.attachments?.data?.[0];
        const url = anexo?.image_data?.url || anexo?.video_data?.url || anexo?.file_url || "";
        const recente = m.em > agora() - DIA;
        if (registrarMensagem(c, {
          contato: outro.id, nome: outro.name || "", externoId: m.id, direcao: minha ? "enviada" : "recebida",
          origem: recente ? (minha ? "celular" : "cliente") : "historico", em: m.em,
          tipo: m.message ? "texto" : anexo ? tipoDoMime(anexo.mime_type) : "outro", texto: m.message || "",
          dados: url ? { url, nomeArquivo: anexo?.name || "" } : {},
        })?.nova) n++;
      }
    } catch (e) { console.warn("[canais] messenger histórico:", e?.message); }
  }
  return n;
}

const tipoDoMime = (mime = "") => (/^image\//.test(mime) ? "imagem" : /^video\//.test(mime) ? "video" : /^audio\//.test(mime) ? "audio" : "documento");

// ── Avisos da Meta (objeto "page") ────────────────────────────────────────

const conexaoDaPagina = (id) => db.prepare("SELECT * FROM canais_conexoes WHERE canal = 'messenger' AND status = 'ativa' AND externoId = ?").get(String(id || ""));
const ANEXO = { image: "imagem", video: "video", audio: "audio", file: "documento" };

export function receberAviso(corpo) {
  if (corpo?.object !== "page") return 0;
  let n = 0;
  for (const entrada of corpo.entry || []) {
    const c = conexaoDaPagina(entrada.id);
    if (!c) continue;
    for (const e of entrada.messaging || []) {
      try { if (tratarEvento(c, e)) n++; } catch (err) { console.warn("[canais] messenger:", err?.message); }
    }
    for (const m of entrada.changes || []) {
      try { if (tratarComentario(c, m)) n++; } catch (err) { console.warn("[canais] comentário facebook:", err?.message); }
    }
  }
  return n;
}

function tratarEvento(c, e) {
  const pagina = String(c.externoId);
  // Entregue / lida: o Messenger avisa por "até este momento".
  if (e.delivery || e.read) {
    const ate = Number(e.delivery?.watermark || e.read?.watermark) || 0;
    const status = e.read ? "read" : "delivered";
    const contato = String(e.sender?.id || "");
    const linhas = db.prepare(`SELECT m.externoId FROM canais_mensagens m JOIN canais_conversas v ON v.id = m.conversaId
      WHERE v.conexaoId = ? AND v.contatoExterno = ? AND m.direcao = 'enviada' AND m.em <= ?`).all(c.id, contato, ate || agora());
    let mudou = false;
    for (const l of linhas) mudou = atualizarStatus(c, l.externoId, status) || mudou;
    return mudou;
  }
  const m = e.message || (e.postback ? { mid: e.postback.mid || `pb-${e.timestamp}-${e.sender?.id}`, text: e.postback.title } : null);
  if (!m?.mid) return false;
  const minha = m.is_echo === true || String(e.sender?.id) === pagina;
  const contato = String((minha ? e.recipient?.id : e.sender?.id) || "");
  if (!contato || contato === pagina) return false;
  const anexo = (m.attachments || [])[0];
  const respostaA = m.reply_to?.mid ? resumoDe(c, m.reply_to.mid) : null;
  const r = registrarMensagem(c, {
    contato, externoId: m.mid, direcao: minha ? "enviada" : "recebida", origem: minha ? "celular" : "cliente", em: Number(e.timestamp) || agora(), status: minha ? "sent" : "",
    tipo: anexo ? ANEXO[anexo.type] || "outro" : "texto", texto: m.text || "",
    dados: { ...(anexo?.payload?.url ? { url: anexo.payload.url } : {}), ...(respostaA ? { respostaA } : {}) },
  });
  if (r?.nova && !minha) buscarPerfil(c, r.conversaId, contato).catch(() => null);
  return !!r?.nova;
}

const resumoDe = (c, mid) => {
  const m = db.prepare(`SELECT m.externoId, m.texto, m.tipo FROM canais_mensagens m JOIN canais_conversas v ON v.id = m.conversaId WHERE v.conexaoId = ? AND m.externoId = ?`).get(c.id, String(mid));
  return m ? { externoId: m.externoId, texto: (m.texto || "").slice(0, 140), tipo: m.tipo } : { externoId: String(mid), texto: "" };
};

// Comentários nas publicações da Página (campo "feed").
function tratarComentario(c, { field, value: v = {} }) {
  if (field !== "feed" || v.item !== "comment") return false;
  if (v.verb && v.verb !== "add") return false;
  const comentarioId = String(v.comment_id || "");
  if (!comentarioId) return false;
  const postId = String(v.post_id || "");
  const dados = { comentarioId, postId };
  if (String(v.from?.id) === String(c.externoId)) {
    const pai = v.parent_id && db.prepare(`SELECT k.contatoExterno FROM canais_mensagens m JOIN canais_conversas k ON k.id = m.conversaId WHERE m.externoId = ? AND k.conexaoId = ?`).get(String(v.parent_id), c.id);
    if (!pai) return false;
    return !!registrarMensagem(c, { conversaTipo: "comentario", contato: pai.contatoExterno, externoId: comentarioId, direcao: "enviada", origem: "celular", texto: v.message || "", dados, em: agora() })?.nova;
  }
  const contato = String(v.from?.id || "");
  if (!contato) return false;
  const r = registrarMensagem(c, {
    conversaTipo: "comentario", contato, nome: v.from?.name || "", midiaId: postId, externoId: comentarioId,
    direcao: "recebida", origem: "cliente", texto: v.message || "", dados, em: (Number(v.created_time) * 1000) || agora(),
  });
  if (r?.nova) buscarPublicacao(c, r.conversaId, postId).catch(() => null);
  return !!r?.nova;
}

async function buscarPerfil(c, conversaId, psid) {
  const v = db.prepare("SELECT nome, foto FROM canais_conversas WHERE id = ?").get(conversaId);
  if (!v || (v.nome && v.foto)) return;
  const p = await graph(`${FB()}/${psid}`, { token: decifrar(c.token), params: { fields: "first_name,last_name,name,profile_pic" } });
  const nome = p.name || [p.first_name, p.last_name].filter(Boolean).join(" ");
  db.prepare("UPDATE canais_conversas SET nome = CASE WHEN nome = '' THEN ? ELSE nome END, foto = CASE WHEN ? != '' THEN ? ELSE foto END WHERE id = ?").run(nome || "", p.profile_pic || "", p.profile_pic || "", conversaId);
}

export async function buscarPublicacao(c, conversaId, postId) {
  if (!postId) return;
  const v = db.prepare("SELECT midiaInfo FROM canais_conversas WHERE id = ?").get(conversaId);
  if (ler(v?.midiaInfo, {}).id === postId) return;
  const p = await graph(`${FB()}/${postId}`, { token: decifrar(c.token), params: { fields: "id,message,permalink_url,full_picture,created_time" } });
  db.prepare("UPDATE canais_conversas SET midiaInfo = ? WHERE id = ?").run(JSON.stringify({ id: p.id, legenda: String(p.message || "").slice(0, 300), link: p.permalink_url || "", imagem: p.full_picture || "", em: Date.parse(p.created_time) || null }), conversaId);
}

// ── Responder ─────────────────────────────────────────────────────────────

// Messenger: texto livre em até 24h da última mensagem da pessoa (regra da Meta).
// Comentário: resposta pública, ou uma mensagem privada em até 7 dias.
export async function responder(user, conversaId, { texto, comentarioId = "", privado = false, respostaA = "", anexo = null }) {
  const v = conversaDoUsuario(user, conversaId);
  if (!v || v.canal !== "messenger") throw erroCanal("Conversa não encontrada.", 404);
  const t = String(texto || "").trim();
  if (!t && !anexo) throw erroCanal("Escreva a mensagem.");
  if (bytes(t) > LIMITE_TEXTO.messenger) throw erroCanal("Mensagem muito longa para o Messenger (máximo 2000 caracteres).");
  const c = conexaoPorId(v.conexaoId);
  if (c?.status !== "ativa") throw erroCanal("Esta Página está desconectada. Conecte de novo para responder.", 409);
  const token = decifrar(c.token);
  try {
    if (v.tipo === "comentario") {
      if (anexo) throw erroCanal("Comentários aceitam só texto.");
      const alvo = db.prepare(`SELECT externoId, em, dados FROM canais_mensagens WHERE conversaId = ? AND direcao = 'recebida' ${comentarioId ? "AND externoId = ?" : ""} ORDER BY em DESC LIMIT 1`)
        .get(v.id, ...(comentarioId ? [String(comentarioId)] : []));
      if (!alvo) throw erroCanal("Comentário não encontrado.", 404);
      if (privado) {
        if (alvo.em < agora() - 7 * DIA) throw erroCanal("A Meta só permite mensagem privada até 7 dias depois do comentário.", 409);
        if (ler(alvo.dados, {}).privadaEm) throw erroCanal("A Meta só permite uma mensagem privada por comentário, e ela já foi enviada.", 409);
        const r = await graph(`${FB()}/${c.externoId}/messages`, { token, metodo: "POST", dados: { recipient: { comment_id: alvo.externoId }, message: { text: t } } });
        db.prepare("UPDATE canais_mensagens SET dados = ? WHERE conversaId = ? AND externoId = ?").run(JSON.stringify({ ...ler(alvo.dados, {}), privadaEm: agora() }), v.id, alvo.externoId);
        registrarMensagem(c, { contato: r.recipient_id || v.contatoExterno, nome: v.nome, externoId: r.message_id, direcao: "enviada", origem: "rycs", texto: t, status: "sent", autorUserId: user.id, em: agora() });
        return { id: r.message_id };
      }
      const r = await graph(`${FB()}/${alvo.externoId}/comments`, { token, metodo: "POST", dados: { message: t } });
      registrarMensagem(c, { conversaTipo: "comentario", contato: v.contatoExterno, externoId: r.id, direcao: "enviada", origem: "rycs", texto: t, status: "sent", autorUserId: user.id, em: agora(), dados: { comentarioId: r.id } });
      return { id: r.id };
    }
    if (!janelaAberta(v.ultimaRecebidaEm)) throw erroCanal("Passaram 24h desde a última mensagem da pessoa. Pela regra da Meta, só ela pode retomar a conversa.", 409);
    const mensagem = anexo ? { attachment: { type: anexo.tipoMeta, payload: { url: anexo.url, is_reusable: false } } } : { text: t };
    const corpo = { recipient: { id: v.contatoExterno }, messaging_type: "RESPONSE", message: mensagem, ...(respostaA ? { reply_to: { mid: respostaA } } : {}) };
    const r = await graph(`${FB()}/${c.externoId}/messages`, { token, metodo: "POST", dados: corpo });
    const resumo = respostaA ? resumoDe(c, respostaA) : null;
    registrarMensagem(c, {
      contato: v.contatoExterno, externoId: r.message_id, direcao: "enviada", origem: "rycs", texto: anexo ? anexo.nome : t, status: "sent", autorUserId: user.id, em: agora(),
      tipo: anexo ? anexo.tipo : "texto", dados: { ...(anexo ? { arquivoId: anexo.arquivoId, nomeArquivo: anexo.nome } : {}), ...(resumo ? { respostaA: resumo } : {}) },
    });
    return { id: r.message_id };
  } catch (e) {
    if (e instanceof ErroMeta && e.tokenInvalido) {
      marcarErroConexao(c.id, e.message, { expirou: e.codigo === 190 });
      if (e.codigo === 190) notificar(c.consentimentoUserId, "integracao", "Reconecte o Facebook", `O acesso da RYCS à Página ${c.nome} expirou ou foi removido. Abra Atendimentos → Redes sociais e reconecte.`);
    }
    throw e;
  }
}

// Confere se o token da Página ainda vale e quais permissões continuam concedidas.
export async function verificar(conexao) {
  try {
    const token = decifrar(conexao.token);
    await graph(`${FB()}/${conexao.externoId}`, { token, params: { fields: "id,name" } });
    db.prepare("UPDATE canais_conexoes SET ultimoErro = '', status = 'ativa', atualizadoEm = ? WHERE id = ?").run(agora(), conexao.id);
    return { ok: true };
  } catch (e) {
    marcarErroConexao(conexao.id, e.message, { expirou: e instanceof ErroMeta && e.codigo === 190 });
    return { ok: false, erro: e.message };
  }
}
