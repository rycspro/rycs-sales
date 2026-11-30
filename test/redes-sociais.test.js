import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHmac } from "node:crypto";

const dir = mkdtempSync(join(tmpdir(), "rycs-redes-"));
Object.assign(process.env, {
  DB_PATH: join(dir, "test.db"), ARQUIVOS_DIR: join(dir, "arquivos"), JWT_SECRET: "segredo-redes", NODE_ENV: "test", RESEND_API_KEY: "", ANTHROPIC_API_KEY: "",
  META_APP_ID: "app", META_APP_SECRET: "segmeta", INSTAGRAM_APP_ID: "igapp", INSTAGRAM_APP_SECRET: "igseg", PUBLIC_URL: "https://app.teste",
});
const { default: express } = await import("express");
const { default: cookieParser } = await import("cookie-parser");
const meta = await import("../server/services/meta.js");
const { default: db } = await import("../server/db.js");
const { authMiddleware, signToken } = await import("../server/middleware/auth.js");
const canaisRotas = await import("../server/routes/canais.js");
const metaRotas = await import("../server/routes/meta.js");
await import("../server/routes/gestaoInterna.js");

let chamadas = [];
let responder = () => ({});
meta.usarFetch(async (url, o = {}) => {
  const c = { url: String(url), metodo: o.method || "GET", corpo: o.body && String(o.body).startsWith("{") ? JSON.parse(o.body) : o.body };
  chamadas.push(c);
  const r = await responder(c);
  if (r === "timeout") throw Object.assign(new Error("timeout"), { name: "TimeoutError" });
  return { ok: !r.error, status: r.error ? 400 : 200, json: async () => r };
});

const app = express();
app.use(express.json({ verify: (req, _r, buf) => { req.rawBody = buf; } }));
app.use(cookieParser());
app.use("/api", canaisRotas.canaisPublico, metaRotas.metaPublico);
app.use("/api", authMiddleware, canaisRotas.default);
const srv = app.listen(0);
const base = `http://localhost:${srv.address().port}/api`;
test.after(() => { srv.close(); db.close(); rmSync(dir, { recursive: true, force: true }); });

const T = Date.now();
const ins = (sql, ...a) => db.prepare(sql).run(...a);
for (const c of ["c1", "c2"]) ins("INSERT INTO companies (id, nome, produto, criadoEm) VALUES (?, ?, 'Consultoria', ?)", c, `Empresa ${c}`, T);
for (const s of ["s1", "s2"]) ins("INSERT INTO sellers (id, nome, email, whats, status, criadoEm) VALUES (?, ?, ?, '', 'aprovado', ?)", s, `Prof ${s}`, `${s}@x.invalid`, T);
ins("INSERT INTO applications (sellerId, companyId, status) VALUES ('s1', 'c1', 'aprovado')");
ins("INSERT INTO applications (sellerId, companyId, status) VALUES ('s2', 'c1', 'aprovado')");
ins("INSERT INTO users (id, email, senha, role, entityId, criadoEm) VALUES ('u1', 'c1@x.invalid', 'x', 'empresa', 'c1', ?)", T);
ins("INSERT INTO users (id, email, senha, role, entityId, criadoEm) VALUES ('um', 'm@x.invalid', 'x', 'membro', NULL, ?)", T);
const cookie = (u) => `sm_token=${signToken(u)}`;
const EMP = cookie({ id: "u1", role: "empresa", entityId: "c1" }), EMP2 = cookie({ id: "u2", role: "empresa", entityId: "c2" });
const S1 = cookie({ id: "us1", role: "vendedor", entityId: "s1" }), S2 = cookie({ id: "us2", role: "vendedor", entityId: "s2" });
const MEMB = cookie({ id: "um", role: "membro", entityId: null });
async function req(caminho, { cookie: ck = EMP, metodo, body, headers = {}, raw } = {}) {
  const r = await fetch(base + caminho, {
    method: metodo || (body !== undefined || raw ? "POST" : "GET"),
    headers: { ...(raw ? {} : { "Content-Type": "application/json" }), cookie: ck, ...headers },
    body: raw || (body !== undefined ? JSON.stringify(body) : undefined),
  });
  const texto = await r.text();
  let corpo; try { corpo = JSON.parse(texto); } catch { corpo = texto; }
  return { status: r.status, corpo, headers: r.headers };
}
const webhook = (corpo) => {
  const raw = JSON.stringify(corpo);
  const sig = "sha256=" + createHmac("sha256", "segmeta").update(raw).digest("hex");
  return fetch(`${base}/webhooks/meta`, { method: "POST", headers: { "Content-Type": "application/json", "x-hub-signature-256": sig }, body: raw });
};
const espera = () => new Promise((r) => setTimeout(r, 60));

test("página abre sem contas: nada de spinner eterno nem chamada à Meta", async () => {
  chamadas = [];
  const r = await req("/canais");
  assert.equal(r.status, 200);
  assert.deepEqual(r.corpo.conexoes, []);
  assert.equal(r.corpo.messenger.configurada, true);
  assert.equal((await req("/canais/conversas?canal=instagram,messenger")).status, 200);
  assert.equal(chamadas.length, 0);
});

test("Facebook: login OAuth, escolha das Páginas, inscrição no webhook e permissões", async () => {
  const ini = await req("/canais/messenger/iniciar", { body: { consentimento: true } });
  assert.equal(ini.status, 200);
  const u = new URL(ini.corpo.url);
  assert.equal(u.hostname, "www.facebook.com");
  assert.match(u.searchParams.get("scope"), /pages_messaging/);
  responder = ({ url }) => {
    if (url.includes("oauth/access_token")) return { access_token: "TOKUSER" };
    if (url.includes("/me/permissions")) return { data: [{ permission: "pages_show_list", status: "granted" }, { permission: "pages_messaging", status: "granted" }, { permission: "pages_manage_metadata", status: "granted" }, { permission: "pages_read_engagement", status: "declined" }] };
    if (url.includes("/me/accounts")) return { data: [{ id: "PG1", name: "Loja Página", access_token: "TOKPG1", tasks: ["MESSAGING"] }, { id: "PG2", name: "Outra", access_token: "TOKPG2", tasks: ["ANALYZE"] }] };
    if (url.includes("subscribed_apps")) return { success: true };
    if (url.includes("/conversations")) return { data: [] };
    return {};
  };
  const r = await fetch(`${base}/messenger/callback?code=abc&state=${encodeURIComponent((await import("jsonwebtoken")).default.sign({ tipo: "messenger-login", companyId: "c1", sellerId: null, userId: "u1" }, "segredo-redes"))}`, { redirect: "manual" });
  const destino = new URL(r.headers.get("location"), "https://x");
  assert.equal(destino.searchParams.get("messenger"), "escolher");
  const pend = await req(`/canais/messenger/pendente/${destino.searchParams.get("pendente")}`);
  assert.equal(pend.corpo.paginas.length, 2);
  assert.deepEqual(pend.corpo.faltando.sort(), ["pages_manage_engagement", "pages_read_engagement", "pages_read_user_content"].sort());
  assert.equal((await req(`/canais/messenger/pendente/${destino.searchParams.get("pendente")}`, { cookie: EMP2 })).status, 410, "outra empresa não vê a escolha");
  chamadas = [];
  const ok = await req(`/canais/messenger/pendente/${destino.searchParams.get("pendente")}`, { body: { paginas: ["PG1"] } });
  assert.equal(ok.corpo.conectadas, 1);
  assert.ok(chamadas.some((c) => c.url.includes("/PG1/subscribed_apps") && c.metodo === "POST"));
  const contas = (await req("/canais")).corpo.conexoes;
  assert.equal(contas.length, 1);
  assert.equal(contas[0].canal, "messenger");
  assert.ok(contas[0].permissoes.includes("pages_messaging"));
});

let conversa;
test("Messenger: webhook guarda mensagem, sem duplicar, com foto do contato", async () => {
  responder = ({ url }) => (url.includes("/PSID1") ? { name: "Carla Dias", profile_pic: "https://cdn/x.jpg" } : {});
  const evento = { object: "page", entry: [{ id: "PG1", messaging: [{ sender: { id: "PSID1" }, recipient: { id: "PG1" }, timestamp: Date.now(), message: { mid: "m.1", text: "Oi, quero um orçamento" } }] }] };
  assert.equal((await webhook(evento)).status, 200);
  await webhook(evento);
  await espera();
  const lista = (await req("/canais/conversas?canal=messenger")).corpo.conversas;
  assert.equal(lista.length, 1);
  conversa = lista[0];
  assert.equal(conversa.naoLidas, 1);
  assert.equal(conversa.nome, "Carla Dias");
  assert.equal(conversa.foto, "https://cdn/x.jpg");
  assert.equal((await req(`/canais/conversas/${conversa.id}`)).corpo.mensagens.length, 1);
  assert.equal((await req(`/canais/conversas/${conversa.id}`, { cookie: EMP2 })).status, 404, "isolamento entre empresas");
});

test("Messenger: responder dentro de 24h, com resposta a uma mensagem e confirmação de leitura", async () => {
  responder = ({ url }) => (url.includes("/PG1/messages") ? { recipient_id: "PSID1", message_id: "m.2" } : {});
  const abre = await req(`/canais/conversas/${conversa.id}`);
  const r = await req(`/canais/conversas/${conversa.id}/responder`, { body: { texto: "Claro! Qual produto?", respostaA: abre.corpo.mensagens[0].externoId } });
  assert.equal(r.status, 200);
  const enviada = chamadas.find((c) => c.url.includes("/PG1/messages"));
  assert.equal(enviada.corpo.reply_to.mid, "m.1");
  assert.equal(enviada.corpo.messaging_type, "RESPONSE");
  await webhook({ object: "page", entry: [{ id: "PG1", messaging: [{ sender: { id: "PSID1" }, recipient: { id: "PG1" }, timestamp: Date.now(), read: { watermark: Date.now() + 1000 } }] }] });
  await espera();
  const msgs = (await req(`/canais/conversas/${conversa.id}`)).corpo.mensagens;
  const minha = msgs.find((m) => m.direcao === "enviada");
  assert.equal(minha.status, "read");
  assert.equal(minha.respostaA.texto, "Oi, quero um orçamento");
  assert.equal((await req(`/canais/conversas/${conversa.id}`)).corpo.atendimento, "em_atendimento");
});

test("erros da Meta viram 424 com mensagem clara; demora vira aviso, não 502", async () => {
  responder = () => ({ error: { message: "Token expirado", code: 190 } });
  const r = await req(`/canais/conversas/${conversa.id}/responder`, { body: { texto: "teste" } });
  assert.equal(r.status, 424);
  assert.match(r.corpo.error, /Token expirado.*Reconecte/);
  assert.equal((await req("/canais")).corpo.conexoes[0].status, "expirada");
  db.prepare("UPDATE canais_conexoes SET status = 'ativa' WHERE canal = 'messenger'").run();
  responder = () => "timeout";
  const t = await req(`/canais/conversas/${conversa.id}/responder`, { body: { texto: "teste" } });
  assert.equal(t.status, 424);
  assert.match(t.corpo.error, /não respondeu a tempo/);
});

test("comentário do Facebook: publicação, resposta pública e privada única", async () => {
  responder = ({ url }) => (url.includes("/PG1_P1") ? { id: "PG1_P1", message: "Promoção de verão", permalink_url: "https://fb/p1", full_picture: "https://cdn/p1.jpg" }
    : url.includes("/c1/comments") ? { id: "c1r" } : url.includes("/PG1/messages") ? { recipient_id: "PSID9", message_id: "m.p" } : {});
  await webhook({ object: "page", entry: [{ id: "PG1", changes: [{ field: "feed", value: { item: "comment", verb: "add", comment_id: "c1", post_id: "PG1_P1", from: { id: "PSID9", name: "Davi" }, message: "Quanto custa?", created_time: Math.floor(Date.now() / 1000) } }] }] });
  await espera();
  const com = (await req("/canais/conversas?canal=messenger&tipo=comentario")).corpo.conversas[0];
  assert.equal(com.publicacao.imagem, "https://cdn/p1.jpg");
  assert.equal((await req(`/canais/conversas/${com.id}/responder`, { body: { texto: "Te chamei no privado!" } })).status, 200);
  assert.equal((await req(`/canais/conversas/${com.id}/responder`, { body: { texto: "Oi Davi", privado: true } })).status, 200);
  assert.equal((await req(`/canais/conversas/${com.id}/responder`, { body: { texto: "De novo", privado: true } })).status, 409, "uma mensagem privada por comentário");
});

test("distribuição: profissional só atende conta autorizada e conversa atribuída a ele", async () => {
  const conta = (await req("/canais")).corpo.conexoes[0];
  assert.equal((await req(`/canais/conversas/${conversa.id}/atendimento`, { metodo: "PATCH", body: { responsavel: { tipo: "externo", id: "s1" } } })).status, 403, "precisa autorizar antes");
  assert.equal((await req(`/canais/conexoes/${conta.id}`, { metodo: "PATCH", body: { autorizados: ["s1", "s-nao-aprovado"] } })).status, 200);
  assert.deepEqual((await req("/canais")).corpo.conexoes[0].autorizados, [{ tipo: "externo", id: "s1" }]);
  assert.equal((await req(`/canais/conversas/${conversa.id}`, { cookie: S1 })).status, 404, "autorizado mas sem atribuição");
  const t = await req(`/canais/conversas/${conversa.id}/atendimento`, { metodo: "PATCH", body: { responsavel: { tipo: "externo", id: "s1" }, etiquetas: ["orçamento", "quente", "orçamento"] } });
  assert.deepEqual(t.corpo.etiquetas, ["orçamento", "quente"]);
  assert.equal(t.corpo.responsavel.nome, "Prof s1");
  assert.equal((await req(`/canais/conversas/${conversa.id}`, { cookie: S1 })).status, 200);
  assert.equal((await req(`/canais/conversas/${conversa.id}`, { cookie: S2 })).status, 404);
  assert.equal((await req(`/canais/conversas/${conversa.id}/atendimento`, { cookie: S1, metodo: "PATCH", body: { responsavel: { tipo: "externo", id: "s2" } } })).status, 403, "profissional não redistribui");
  assert.equal((await req("/canais/conversas?situacao=em_atendimento&responsavel=externo:s1")).corpo.conversas.length, 1);
  assert.equal((await req("/canais/conversas?etiqueta=quente")).corpo.conversas.length, 1);
  // Perdeu a autorização: perde a conversa.
  await req(`/canais/conexoes/${conta.id}`, { metodo: "PATCH", body: { autorizados: [] } });
  assert.equal((await req(`/canais/conversas/${conversa.id}`, { cookie: S1 })).status, 404);
  const f = await req(`/canais/conversas/${conversa.id}/atendimento`, { metodo: "PATCH", body: { atendimento: "finalizada" } });
  assert.equal(f.corpo.atendimento, "finalizada");
  assert.equal((await req("/canais/conversas?situacao=finalizadas")).corpo.conversas.length, 1);
});

test("colaborador interno: acesso pela permissão do Meu time, só ao que é dele", async () => {
  const now = Date.now();
  const id = Number(db.prepare(`INSERT INTO internal_team (companyId, userId, name, status, accessStatus, permissions, createdAt, updatedAt) VALUES ('c1', 'um', 'Rita', 'active', 'ativo', ?, ?, ?)`)
    .run(JSON.stringify({ instagram: ["ver", "editar"] }), now, now).lastInsertRowid);
  assert.equal((await req("/canais?empresa=c2", { cookie: MEMB })).status, 403);
  assert.equal((await req("/canais/conversas?empresa=c1", { cookie: MEMB })).corpo.conversas.length, 0, "sem atribuição");
  await req(`/canais/conversas/${conversa.id}/atendimento`, { metodo: "PATCH", body: { responsavel: { tipo: "interno", id: String(id) } } });
  assert.equal((await req("/canais/conversas?empresa=c1", { cookie: MEMB })).corpo.conversas.length, 1);
  assert.equal((await req(`/canais/conversas/${conversa.id}/notas?empresa=c1`, { cookie: MEMB, body: { texto: "Cliente pediu desconto" } })).status, 200);
  assert.equal((await req(`/canais/conversas/${conversa.id}/notas`)).corpo.notas[0].autorNome, "Rita");
  assert.equal((await req(`/canais/conexoes/x/sincronizar?empresa=c1`, { cookie: MEMB, body: {} })).status, 403, "não mexe em contas");
  db.prepare("UPDATE internal_team SET status = 'deactivated' WHERE id = ?").run(id);
  assert.equal((await req("/canais/conversas?empresa=c1", { cookie: MEMB })).status, 403, "desativado perde o acesso");
});

test("lead pela conversa, vínculo, contexto e respostas rápidas", async () => {
  const l = await req(`/canais/conversas/${conversa.id}/lead`, { body: { sellerId: "s1", nome: "Carla Dias" } });
  assert.equal(l.status, 200);
  const ctx = (await req(`/canais/conversas/${conversa.id}/contexto`)).corpo;
  assert.equal(ctx.lead.nome, "Carla Dias");
  assert.equal(ctx.lead.profissional, "Prof s1");
  assert.ok(ctx.historico.some((h) => /Messenger/.test(h.observacao)));
  assert.equal((await req(`/canais/conversas/${conversa.id}/lead`, { body: { sellerId: "s1" } })).status, 409, "não duplica lead");
  assert.equal((await req("/canais/respostas", { body: { titulo: "/ola", texto: "Olá! Como posso ajudar?" } })).status, 200);
  assert.equal((await req("/canais/respostas")).corpo.respostas.length, 1);
  assert.equal((await req("/canais/respostas", { cookie: EMP2 })).corpo.respostas.length, 0);
});

test("anexo: guardado na RYCS, entregue à Meta por link assinado e exibido na conversa", async () => {
  db.prepare("UPDATE canais_conversas SET ultimaRecebidaEm = ?, responsavelTipo = NULL, responsavelId = NULL WHERE id = ?").run(Date.now(), conversa.id);
  let urlEnviada = "";
  responder = ({ url, corpo }) => { if (url.includes("/PG1/messages")) { urlEnviada = corpo.message.attachment.payload.url; return { recipient_id: "PSID1", message_id: "m.anexo" }; } return {}; };
  const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
  const r = await req(`/canais/conversas/${conversa.id}/anexo`, { raw: png, headers: { "Content-Type": "image/png", "X-Arquivo-Nome": "foto.png" } });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  const u = new URL(urlEnviada);
  assert.equal(u.origin, "https://app.teste");
  const publico = await fetch(`${base}${u.pathname.replace(/^\/api/, "")}${u.search}`);
  assert.equal(publico.status, 200);
  assert.equal((await fetch(`${base}${u.pathname.replace(/^\/api/, "")}?exp=${u.searchParams.get("exp")}&sig=errada000000000000000000000000000000000`)).status, 403);
  const m = (await req(`/canais/conversas/${conversa.id}`)).corpo.mensagens.find((x) => x.nomeArquivo === "foto.png");
  assert.equal(m.tipo, "imagem");
  const midia = await req(`/canais/mensagens/${m.id}/midia`);
  assert.equal(midia.status, 200);
  assert.equal((await req(`/canais/mensagens/${m.id}/midia`, { cookie: EMP2 })).status, 404);
  assert.equal((await req(`/canais/conversas/${conversa.id}/anexo`, { raw: png, headers: { "Content-Type": "application/x-msdownload", "X-Arquivo-Nome": "virus.exe" } })).status, 422);
});

test("profissional conecta a própria conta só numa empresa em que está aprovado", async () => {
  assert.equal((await req("/canais/messenger/iniciar", { cookie: S1, body: { consentimento: true, companyId: "c2" } })).status, 403);
  const r = await req("/canais/instagram/iniciar", { cookie: S1, body: { consentimento: true, companyId: "c1" } });
  assert.equal(r.status, 200);
  assert.equal(new URL(r.corpo.url).hostname, "www.instagram.com");
});

test("Instagram: direct respondendo a mensagem, visualizado e publicação do comentário", async () => {
  const canais = await import("../server/services/canais.js");
  const { cifrar } = await import("../server/services/meta.js");
  canais.salvarConexao({ companyId: "c1", canal: "instagram", externoId: "IG1", contaId: "IGAPP1", nome: "loja", token: cifrar("TIG"), userId: "u1", dados: {} });
  responder = ({ url }) => (url.includes("/IGU1") ? { username: "joana", name: "Joana", profile_pic: "https://cdn/j.jpg" }
    : url.includes("/MID1") ? { id: "MID1", caption: "Nova coleção", media_type: "IMAGE", media_url: "https://cdn/post.jpg", permalink: "https://ig/p/1" }
      : url.includes("/IG1/messages") ? { message_id: "ig.m3" } : {});
  await webhook({ object: "instagram", entry: [{ id: "IG1", messaging: [{ sender: { id: "IGU1" }, recipient: { id: "IG1" }, timestamp: Date.now(), message: { mid: "ig.m1", text: "Tem no tamanho M?" } }] }] });
  await espera();
  const v = (await req("/canais/conversas?canal=instagram")).corpo.conversas[0];
  assert.equal(v.usuario, "joana");
  assert.equal(v.foto, "https://cdn/j.jpg");
  assert.equal((await req(`/canais/conversas/${v.id}/responder`, { body: { texto: "Temos sim!", respostaA: "ig.m1" } })).status, 200);
  assert.equal(chamadas.find((c) => c.url.includes("/IG1/messages")).corpo.reply_to.mid, "ig.m1");
  await webhook({ object: "instagram", entry: [{ id: "IG1", messaging: [{ sender: { id: "IGU1" }, recipient: { id: "IG1" }, timestamp: Date.now(), read: { mid: "ig.m3" } }] }] });
  await espera();
  assert.equal((await req(`/canais/conversas/${v.id}`)).corpo.mensagens.find((m) => m.externoId === "ig.m3").status, "read");
  await webhook({ object: "instagram", entry: [{ id: "IG1", changes: [{ field: "comments", value: { id: "igc1", text: "Lindo!", from: { id: "IGU2", username: "bia" }, media: { id: "MID1" } } }] }] });
  await espera();
  const com = (await req("/canais/conversas?canal=instagram&tipo=comentario")).corpo.conversas[0];
  assert.equal(com.publicacao.imagem, "https://cdn/post.jpg");
  assert.equal(com.publicacao.legenda, "Nova coleção");
});
