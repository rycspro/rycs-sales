import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";

// Compra da landing /agency: Checkout da Stripe (pagamento único) e eventos da
// Meta (InitiateCheckout no clique, Purchase no webhook) com o mesmo event_id.
const dir = mkdtempSync(join(tmpdir(), "rycs-lp-"));
Object.assign(process.env, {
  DB_PATH: join(dir, "test.db"), JWT_SECRET: "segredo-teste-lp", NODE_ENV: "test",
  STRIPE_SECRET_KEY: "sk_test_x", STRIPE_WEBHOOK_SECRET: "whsec_teste", PUBLIC_URL: "https://app.rycs.pro",
  META_CAPI_TOKEN: "token-teste", RESEND_API_KEY: "", ANTHROPIC_API_KEY: "",
});
const st = await import("../server/services/stripe.js");
const meta = await import("../server/services/metaConversoes.js");
const { OFERTAS_LP } = await import("../shared/ofertasLP.js");
const { default: db } = await import("../server/db.js");
test.after(() => { db.close(); rmSync(dir, { recursive: true, force: true }); });

// Stripe falsa (fetch injetável do serviço).
const stripeChamadas = [];
let nSessao = 0;
st.usarFetch(async (url, op = {}) => {
  const caminho = new URL(url).pathname.replace(/^\/v1/, "");
  stripeChamadas.push({ caminho, corpo: new URLSearchParams(op.body || ""), headers: op.headers });
  if (caminho === "/checkout/sessions") return { ok: true, status: 200, json: async () => ({ id: `cs_test_${++nSessao}`, url: "https://checkout.stripe.com/c/pay/cs_test" }) };
  return { ok: false, status: 404, json: async () => ({ error: { message: "não mockado" } }) };
});

// Meta falsa: a API de Conversões usa o fetch global.
const metaEnvios = [];
globalThis.fetch = async (url, op = {}) => {
  if (String(url).includes("graph.facebook.com")) { metaEnvios.push(JSON.parse(op.body)); return { ok: true, status: 200, text: async () => "{}" }; }
  throw new Error("fetch inesperado: " + url);
};
const esperar = () => new Promise((r) => setTimeout(r, 30));
const sha = (v) => createHash("sha256").update(v).digest("hex");
const linha = (id) => db.prepare("SELECT * FROM lp_checkouts WHERE sessionId = ?").get(id);
const req = (consentimento) => ({ ip: "::ffff:203.0.113.7", cookies: {}, get: (h) => (h === "user-agent" ? "Mozilla/5.0 teste" : "") });
let nEvt = 0;
const evento = (object) => ({ id: `evt_lp_${++nEvt}`, type: "checkout.session.completed", data: { object } });

test("oferta /agency: $27.77 em USD, página /agency", () => {
  assert.deepEqual({ valor: OFERTAS_LP.agency.valor, moeda: OFERTAS_LP.agency.moeda, pagina: OFERTAS_LP.agency.pagina }, { valor: 27.77, moeda: "USD", pagina: "/agency" });
});

test("sem aceite de cookies, nada da Meta é guardado", () => {
  assert.equal(meta.sinaisCheckoutLP(req(), { visitanteId: "vis-abc-12345", meta: { consentimento: false } }), "");
  const s = JSON.parse(meta.sinaisCheckoutLP(req(), { visitanteId: "vis-abc-12345", meta: { consentimento: true, fbp: "fb.1.1700000000000.123456789" } }));
  assert.equal(s.visitanteId, "vis-abc-12345");
  assert.equal(s.sinais.client_ip_address, "203.0.113.7");
  assert.equal(s.sinais.fbp, "fb.1.1700000000000.123456789");
});

test("checkout: pagamento único de US$ 27,77, volta para /agency, sessão gravada", async () => {
  stripeChamadas.length = 0;
  const metaDados = meta.sinaisCheckoutLP(req(), { visitanteId: "vis-abc-12345", meta: { consentimento: true } });
  const r = await st.criarCheckoutLP({ oferta: "agency", eventId: "evt-click-0001", visitanteId: "vis-abc-12345", metaDados });
  assert.equal(r.url, "https://checkout.stripe.com/c/pay/cs_test");
  const c = stripeChamadas[0];
  assert.equal(c.caminho, "/checkout/sessions");
  assert.equal(c.headers["Idempotency-Key"], "lp-agency-evt-click-0001");
  assert.equal(c.corpo.get("mode"), "payment");
  assert.equal(c.corpo.get("line_items[0][price_data][currency]"), "usd");
  assert.equal(c.corpo.get("line_items[0][price_data][unit_amount]"), "2777");
  assert.equal(c.corpo.get("metadata[type]"), "lp");
  assert.equal(c.corpo.get("metadata[eventId]"), "evt-click-0001");
  assert.equal(c.corpo.get("success_url"), "https://app.rycs.pro/agency?checkout=success&session_id={CHECKOUT_SESSION_ID}");
  assert.equal(c.corpo.get("cancel_url"), "https://app.rycs.pro/agency?checkout=cancel#offer");
  const l = linha(r.sessionId);
  assert.equal(l.status, "aberto");
  assert.equal(l.valor, 27.77);
  assert.ok(l.metaDados.includes("vis-abc-12345"));
});

test("oferta desconhecida é recusada sem chamar a Stripe", async () => {
  stripeChamadas.length = 0;
  await assert.rejects(st.criarCheckoutLP({ oferta: "nada", eventId: "evt-click-0002" }), (e) => e.status === 400);
  assert.equal(stripeChamadas.length, 0);
});

test("InitiateCheckout sai pelo servidor com o event_id do clique", async () => {
  metaEnvios.length = 0;
  const metaDados = meta.sinaisCheckoutLP(req(), { visitanteId: "vis-abc-12345", meta: { consentimento: true } });
  meta.registrarInicioCheckoutLPMeta({ eventId: "evt-click-0003", metaDados, oferta: "agency", valor: 27.77, moeda: "USD", url: "https://app.rycs.pro/agency" });
  await esperar();
  assert.equal(metaEnvios.length, 1);
  const e = metaEnvios[0].data[0];
  assert.equal(e.event_name, "InitiateCheckout");
  assert.equal(e.event_id, "evt-click-0003");
  assert.equal(e.custom_data.value, 27.77);
  assert.deepEqual(e.user_data.external_id, [sha("vis-abc-12345")]);
});

test("webhook pago: compra gravada e Purchase com e-mail em hash, uma vez só", async () => {
  const metaDados = meta.sinaisCheckoutLP(req(), { visitanteId: "vis-paga-12345", meta: { consentimento: true } });
  const { sessionId } = await st.criarCheckoutLP({ oferta: "agency", eventId: "evt-click-0004", visitanteId: "vis-paga-12345", metaDados });
  metaEnvios.length = 0;
  const sessao = {
    id: sessionId, mode: "payment", payment_status: "paid", amount_total: 2777, currency: "usd",
    metadata: { type: "lp", oferta: "agency", eventId: "evt-click-0004", visitanteId: "vis-paga-12345" },
    customer_details: { email: "Buyer@Example.com", name: "Jane Doe", phone: "+1 305 555 0101", address: { country: "US", city: "Miami" } },
  };
  const ev = evento(sessao);
  await st.processarEvento(ev);
  await esperar();
  const l = linha(sessionId);
  assert.equal(l.status, "pago");
  assert.equal(l.email, "Buyer@Example.com");
  assert.equal(l.pais, "US");
  assert.equal(metaEnvios.length, 1);
  const e = metaEnvios[0].data[0];
  assert.equal(e.event_name, "Purchase");
  assert.equal(e.event_id, "evt-click-0004");
  assert.equal(e.custom_data.value, 27.77);
  assert.equal(e.custom_data.currency, "USD");
  assert.deepEqual(e.user_data.em, [sha("buyer@example.com")]);
  assert.deepEqual(e.user_data.fn, [sha("jane")]);
  assert.deepEqual(e.user_data.country, [sha("us")]);
  assert.ok(e.user_data.external_id.includes(sha("vis-paga-12345")));
  assert.equal(e.user_data.client_ip_address, "203.0.113.7");

  // A Stripe reentrega o mesmo aviso: nada muda e a Meta não recebe de novo.
  await st.processarEvento(ev);
  await st.processarEvento(evento(sessao));
  await esperar();
  assert.equal(metaEnvios.length, 1);
});

test("sem aceite de cookies a compra vale, mas nada vai para a Meta", async () => {
  const { sessionId } = await st.criarCheckoutLP({ oferta: "agency", eventId: "evt-click-0005", visitanteId: "", metaDados: "" });
  metaEnvios.length = 0;
  await st.processarEvento(evento({
    id: sessionId, mode: "payment", payment_status: "paid", amount_total: 2777, currency: "usd",
    metadata: { type: "lp", oferta: "agency", eventId: "evt-click-0005" }, customer_details: { email: "x@example.com" },
  }));
  await esperar();
  assert.equal(linha(sessionId).status, "pago");
  assert.equal(metaEnvios.length, 0);
});

test("sessão não paga não vira compra", async () => {
  const { sessionId } = await st.criarCheckoutLP({ oferta: "agency", eventId: "evt-click-0006" });
  await st.processarEvento(evento({
    id: sessionId, mode: "payment", payment_status: "unpaid", amount_total: 2777, currency: "usd",
    metadata: { type: "lp", oferta: "agency", eventId: "evt-click-0006" },
  }));
  assert.equal(linha(sessionId).status, "unpaid");
});

// ── Pop-up de dados antes do pagamento ──────────────────────────────────
test("pop-up: exige nome, e-mail, empresa e telefone, com mensagem no idioma da página", () => {
  const ok = st.validarLeadLP({ nome: "  Jane   Doe ", email: "Jane@Acme.COM", empresa: "Acme Agency", telefone: "+1 (305) 555-0101" }, "en");
  assert.deepEqual(ok.lead, { nome: "Jane Doe", email: "jane@acme.com", empresa: "Acme Agency", telefone: "+1 (305) 555-0101" });
  assert.equal(st.validarLeadLP({ nome: "J", email: "a@b.co", empresa: "Ac", telefone: "11999999999" }, "pt").campo, "nome");
  assert.equal(st.validarLeadLP({ nome: "Jo", email: "sem-arroba", empresa: "Ac", telefone: "11999999999" }, "pt").erro, "Informe um e-mail válido.");
  assert.equal(st.validarLeadLP({ nome: "Jo", email: "a@b.co", empresa: "", telefone: "11999999999" }, "en").campo, "empresa");
  assert.equal(st.validarLeadLP({ nome: "Jo", email: "a@b.co", empresa: "Ac", telefone: "123" }, "pt").campo, "telefone");
  assert.equal(st.validarLeadLP(undefined, "en").campo, "nome");
});

test("Stripe: abre com o e-mail do pop-up, dados no painel e o que o cliente recebe", async () => {
  stripeChamadas.length = 0;
  const lead = { nome: "Jane Doe", email: "jane@acme.com", empresa: "Acme Agency", telefone: "+13055550101" };
  await st.criarCheckoutLP({ oferta: "agency", eventId: "evt-click-0007", lead });
  const c = stripeChamadas[0].corpo;
  assert.equal(c.get("customer_email"), "jane@acme.com");
  assert.equal(c.get("metadata[lead_empresa]"), "Acme Agency");
  assert.equal(c.get("metadata[lead_telefone]"), "+13055550101");
  assert.ok(c.get("line_items[0][price_data][product_data][description]").includes("15 AI sales tools"));
  assert.ok(c.get("custom_text[submit][message]").startsWith("What you get after payment"));
});

test("dados do pop-up gravados e ligados à empresa já cadastrada com o mesmo e-mail", async () => {
  const t = Date.now();
  db.prepare("INSERT INTO companies (id, nome, produto, criadoEm) VALUES ('emp-lp', 'Acme Inc', 'CRM', ?)").run(t);
  db.prepare("INSERT INTO users (id, email, senha, role, entityId, criadoEm) VALUES ('u-lp', 'Dono@Acme.com', 'x', 'empresa', 'emp-lp', ?)").run(t);
  const { sessionId } = await st.criarCheckoutLP({ oferta: "agency", eventId: "evt-click-0008" });
  assert.equal(st.gravarLeadLP(sessionId, { nome: "Dono", email: "dono@acme.com", empresa: "Acme", telefone: "11999998888" }), "emp-lp");
  let l = linha(sessionId);
  assert.deepEqual([l.nome, l.email, l.empresa, l.telefone, l.companyId], ["Dono", "dono@acme.com", "Acme", "11999998888", "emp-lp"]);

  // Sem empresa com esse e-mail: grava o lead, sem vínculo.
  const outra = await st.criarCheckoutLP({ oferta: "agency", eventId: "evt-click-0009" });
  assert.equal(st.gravarLeadLP(outra.sessionId, { nome: "Novo", email: "novo@x.com", empresa: "X", telefone: "11999997777" }), null);
  assert.equal(linha(outra.sessionId).companyId, null);

  // No pagamento, o e-mail e o nome do pop-up ficam; o Purchase usa o telefone do pop-up.
  metaEnvios.length = 0;
  const md = meta.sinaisCheckoutLP(req(), { visitanteId: "vis-lead-12345", meta: { consentimento: true } });
  const comMeta = await st.criarCheckoutLP({ oferta: "agency", eventId: "evt-click-0010", metaDados: md });
  st.gravarLeadLP(comMeta.sessionId, { nome: "Lead Nome", email: "lead@x.com", empresa: "X", telefone: "+1 305 555 0199" });
  await st.processarEvento(evento({
    id: comMeta.sessionId, mode: "payment", payment_status: "paid", amount_total: 2777, currency: "usd",
    metadata: { type: "lp", oferta: "agency", eventId: "evt-click-0010" }, customer_details: { email: "pagador@y.com", name: "Pagador" },
  }));
  await esperar();
  l = linha(comMeta.sessionId);
  assert.equal(l.status, "pago");
  assert.equal(l.email, "lead@x.com");
  assert.equal(l.nome, "Lead Nome");
  assert.deepEqual(metaEnvios.at(-1).data[0].user_data.ph, [sha("13055550199")]);
});

test("InitiateCheckout pelo servidor leva e-mail e telefone do pop-up", async () => {
  metaEnvios.length = 0;
  const md = meta.sinaisCheckoutLP(req(), { visitanteId: "vis-lead-99999", meta: { consentimento: true } });
  meta.registrarInicioCheckoutLPMeta({ eventId: "evt-click-0011", metaDados: md, oferta: "agency", valor: 27.77, moeda: "USD", url: "https://app.rycs.pro/agency",
    lead: { nome: "Jane Doe", email: "jane@acme.com", telefone: "+13055550101" } });
  await esperar();
  const e = metaEnvios[0].data[0];
  assert.deepEqual(e.user_data.em, [sha("jane@acme.com")]);
  assert.deepEqual(e.user_data.ph, [sha("13055550101")]);
  assert.deepEqual(e.user_data.fn, [sha("jane")]);
});


test("Stripe embutida no pop-up: embedded_page, sem sair da página, devolve o client_secret", async () => {
  stripeChamadas.length = 0;
  await st.criarCheckoutLP({ oferta: "agency", eventId: "evt-click-0012", embutido: true, lead: { nome: "Jane", email: "jane@acme.com", empresa: "Acme", telefone: "+13055550101" } });
  const c = stripeChamadas[0];
  assert.equal(c.corpo.get("ui_mode"), "embedded_page");
  assert.equal(c.corpo.get("redirect_on_completion"), "if_required");
  assert.equal(c.corpo.get("return_url"), "https://app.rycs.pro/agency?checkout=success&session_id={CHECKOUT_SESSION_ID}");
  assert.equal(c.corpo.get("success_url"), null);
  assert.equal(c.corpo.get("customer_email"), "jane@acme.com");
  assert.equal(c.headers["Idempotency-Key"], "lp-agency-evt-click-0012-e");
});

test("agências aceita país no lugar de empresa e preserva país no lead", () => {
  const dados = { nome: "Maria Souza", email: "maria@exemplo.com", telefone: "+5511988887777", pais: "BR" };
  const op = { exigirPais: true };
  const { lead } = st.validarLeadLP(dados, "pt", op);
  assert.equal(lead.pais, "BR");
  assert.equal(lead.empresa, "");
  for (const pais of ["", "ZZ", "BRASIL"]) assert.equal(st.validarLeadLP({ ...dados, pais }, "pt", op).campo, "pais");
  assert.equal(st.validarLeadLP(dados, "pt", { ...op, exigirDocumento: true }).campo, "documento");
});

test("US checkout accepts country instead of company and validates in English", () => {
  const dados = { nome: "Jane Doe", email: "jane@example.com", telefone: "+13055550101", pais: "US" };
  const op = { exigirPais: true };
  assert.equal(st.validarLeadLP(dados, "en", op).lead.pais, "US");
  assert.deepEqual(st.validarLeadLP({ ...dados, pais: "ZZ" }, "en", op), { erro: "Please select a valid country.", campo: "pais" });
});
