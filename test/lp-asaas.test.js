import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";

// Compra da landing /agencias: Asaas Checkout (R$ 127, Pix ou cartão) e
// eventos da Meta (InitiateCheckout no clique, Purchase no webhook do Asaas).
const dir = mkdtempSync(join(tmpdir(), "rycs-lp-asaas-"));
const BASE = "https://asaas.teste/v3";
Object.assign(process.env, {
  DB_PATH: join(dir, "test.db"), JWT_SECRET: "segredo-teste-lp-asaas", NODE_ENV: "test",
  ASAAS_API_KEY: "chave-teste", ASAAS_BASE_URL_TESTE: BASE, PUBLIC_URL: "https://app.rycs.pro",
  META_CAPI_TOKEN: "token-teste", RESEND_API_KEY: "", ANTHROPIC_API_KEY: "", STRIPE_SECRET_KEY: "",
});

const asaasChamadas = [];
const metaEnvios = [];
let nCk = 0;
globalThis.fetch = async (url, op = {}) => {
  const u = String(url);
  if (u.includes("graph.facebook.com")) { metaEnvios.push(JSON.parse(op.body)); return { ok: true, status: 200, text: async () => "{}" }; }
  if (u.startsWith(BASE)) {
    const caminho = u.slice(BASE.length);
    const corpo = op.body ? JSON.parse(op.body) : null;
    asaasChamadas.push({ caminho, metodo: op.method || "GET", corpo });
    const ok = (d) => ({ ok: true, status: 200, headers: new Headers({ "content-type": "application/json" }), json: async () => d, text: async () => JSON.stringify(d) });
    if (caminho === "/checkouts") return ok({ id: `ck_${++nCk}`, link: `https://www.asaas.com/checkoutSession/show?id=ck_${nCk}` });
    if (caminho.startsWith("/customers/")) return ok({ id: "cus_1", name: "Maria Souza", email: "Maria@Exemplo.com", mobilePhone: "11988887777", cityName: "São Paulo" });
    if (caminho === "/customers" && op.method === "POST") return ok({ id: "cus_pix" });
    if (caminho === "/payments" && op.method === "POST") return ok({ id: `pay_pix_${++nCk}`, invoiceUrl: "https://www.asaas.com/i/x" });
    if (/^\/payments\/[^/]+\/pixQrCode$/.test(caminho)) return ok({ encodedImage: "QRBASE64", payload: "00020126PIXCOPIAECOLA" });
  }
  throw new Error("fetch inesperado: " + u);
};

await import("../server/services/stripe.js"); // cria lp_checkouts
const lp = await import("../server/services/lpAsaas.js");
const meta = await import("../server/services/metaConversoes.js");
const { OFERTAS_LP } = await import("../shared/ofertasLP.js");
const { default: db } = await import("../server/db.js");
test.after(() => { db.close(); rmSync(dir, { recursive: true, force: true }); });

const esperar = () => new Promise((r) => setTimeout(r, 30));
const sha = (v) => createHash("sha256").update(v).digest("hex");
const linha = (id) => db.prepare("SELECT * FROM lp_checkouts WHERE sessionId = ?").get(id);
const req = () => ({ ip: "::ffff:203.0.113.9", cookies: {}, get: (h) => (h === "user-agent" ? "Mozilla/5.0 teste" : "") });
const sinais = (vid) => meta.sinaisCheckoutLP(req(), { visitanteId: vid, meta: { consentimento: true } });

test("oferta /agencias: R$ 127 em BRL pelo Asaas", () => {
  const o = OFERTAS_LP.agencias;
  assert.deepEqual({ valor: o.valor, moeda: o.moeda, pagina: o.pagina, gateway: o.gateway }, { valor: 127, moeda: "BRL", pagina: "/agencias", gateway: "asaas" });
});

test("checkout: Pix e cartão, R$ 127, volta para /agencias com o event_id, sessão gravada", async () => {
  asaasChamadas.length = 0;
  const r = await lp.criarCheckoutLPAsaas({ oferta: "agencias", eventId: "evt-br-0001", visitanteId: "vis-br-12345", metaDados: sinais("vis-br-12345") });
  assert.match(r.url, /^https:\/\/www\.asaas\.com\/checkoutSession\/show\?id=ck_/);
  const c = asaasChamadas[0];
  assert.equal(c.caminho, "/checkouts");
  assert.equal(c.metodo, "POST");
  assert.deepEqual(c.corpo.billingTypes, ["PIX", "CREDIT_CARD"]);
  assert.deepEqual(c.corpo.chargeTypes, ["DETACHED"]);
  assert.equal(c.corpo.items[0].value, 127);
  assert.ok(c.corpo.items[0].name.length <= 30);
  assert.ok(c.corpo.items[0].imageBase64.length > 100);
  assert.equal(c.corpo.externalReference, "lp:agencias:evt-br-0001");
  assert.equal(c.corpo.callback.successUrl, "https://app.rycs.pro/agencias?checkout=success&ref=evt-br-0001");
  const l = linha(r.sessionId);
  assert.equal(l.status, "aberto");
  assert.equal(l.moeda, "BRL");
  assert.ok(l.metaDados.includes("vis-br-12345"));
});

test("oferta da Stripe não passa pelo Asaas", async () => {
  asaasChamadas.length = 0;
  await assert.rejects(lp.criarCheckoutLPAsaas({ oferta: "agency", eventId: "evt-br-0002" }), (e) => e.status === 400);
  assert.equal(asaasChamadas.length, 0);
});

test("webhook: só eventos da landing são desviados (depósitos da empresa seguem o fluxo normal)", () => {
  assert.equal(lp.ehEventoLP({ event: "CHECKOUT_PAID", checkout: { id: "ck_x" } }), true);
  assert.equal(lp.ehEventoLP({ event: "PAYMENT_RECEIVED", payment: { externalReference: "lp:agencias:evt" } }), true);
  assert.equal(lp.ehEventoLP({ event: "PAYMENT_RECEIVED", payment: { externalReference: "destaque:c1:x" } }), false);
  assert.equal(lp.ehEventoLP({ event: "PAYMENT_RECEIVED", payment: { externalReference: null } }), false);
});

test("pagamento: compra gravada e Purchase com dados do cliente em hash, uma vez só", async () => {
  const { sessionId } = await lp.criarCheckoutLPAsaas({ oferta: "agencias", eventId: "evt-br-0003", visitanteId: "vis-paga-12345", metaDados: sinais("vis-paga-12345") });
  metaEnvios.length = 0;
  const pagamento = { event: "PAYMENT_RECEIVED", payment: { id: "pay_1", value: 127, customer: "cus_1", externalReference: "lp:agencias:evt-br-0003" } };
  assert.equal(await lp.tratarEventoLP(pagamento), "pago");
  await esperar();
  const l = linha(sessionId);
  assert.equal(l.status, "pago");
  assert.equal(l.email, "Maria@Exemplo.com");
  assert.equal(metaEnvios.length, 1);
  const e = metaEnvios[0].data[0];
  assert.equal(e.event_name, "Purchase");
  assert.equal(e.event_id, "evt-br-0003");
  assert.equal(e.custom_data.value, 127);
  assert.equal(e.custom_data.currency, "BRL");
  assert.deepEqual(e.user_data.em, [sha("maria@exemplo.com")]);
  assert.deepEqual(e.user_data.country, [sha("br")]);
  assert.ok(e.user_data.external_id.includes(sha("vis-paga-12345")));

  // O mesmo pagamento chega de novo, e o CHECKOUT_PAID também: nada é reenviado.
  assert.equal(await lp.tratarEventoLP(pagamento), "ja_pago");
  assert.equal(await lp.tratarEventoLP({ event: "CHECKOUT_PAID", checkout: { id: sessionId } }), "ja_pago");
  await esperar();
  assert.equal(metaEnvios.length, 1);
});

test("CHECKOUT_PAID sozinho também confirma a compra", async () => {
  const { sessionId } = await lp.criarCheckoutLPAsaas({ oferta: "agencias", eventId: "evt-br-0004", metaDados: "" });
  assert.equal(await lp.tratarEventoLP({ event: "CHECKOUT_PAID", checkout: { id: sessionId } }), "pago");
  assert.equal(linha(sessionId).status, "pago");
});

test("cobrança vencida ou estornada não vira compra", async () => {
  const { sessionId } = await lp.criarCheckoutLPAsaas({ oferta: "agencias", eventId: "evt-br-0005", metaDados: "" });
  assert.equal(await lp.tratarEventoLP({ event: "PAYMENT_OVERDUE", payment: { externalReference: "lp:agencias:evt-br-0005" } }), "ignorado");
  assert.equal(linha(sessionId).status, "aberto");
});


// ── Pix dentro do pop-up (sem a página do Asaas) ────────────────────────
test("Pix direto: cliente com os dados do pop-up, cobrança Pix com a referência da landing e QR na resposta", async () => {
  asaasChamadas.length = 0;
  const lead = { nome: "Maria Souza", email: "maria@exemplo.com", empresa: "Agência Exemplo", telefone: "+55 (11) 98888-7777", documento: "52998224725" };
  const r = await lp.criarPixLP({ oferta: "agencias", eventId: "evt-br-pix1", visitanteId: "vis-pix-12345", metaDados: sinais("vis-pix-12345"), lead });
  const cli = asaasChamadas.find((c) => c.caminho === "/customers" && c.metodo === "POST").corpo;
  assert.deepEqual([cli.name, cli.cpfCnpj, cli.email, cli.mobilePhone, cli.company], ["Maria Souza", "52998224725", "maria@exemplo.com", "11988887777", "Agência Exemplo"]);
  const cob = asaasChamadas.find((c) => c.caminho === "/payments" && c.metodo === "POST").corpo;
  assert.equal(cob.billingType, "PIX");
  assert.equal(cob.value, 127);
  assert.equal(cob.externalReference, "lp:agencias:evt-br-pix1");
  assert.deepEqual(r.pix, { qrCode: "QRBASE64", copiaECola: "00020126PIXCOPIAECOLA", invoiceUrl: "https://www.asaas.com/i/x" });
  assert.equal(linha(r.sessionId).eventId, "evt-br-pix1");

  // O webhook do pagamento confirma pela mesma referência, e o pop-up vê "pago".
  const st = await import("../server/services/stripe.js");
  assert.deepEqual(st.statusCompraLP(r.sessionId, "evt-br-pix1"), { pago: false });
  assert.equal(st.statusCompraLP(r.sessionId, "outro-evento-1"), null);
  assert.equal(await lp.tratarEventoLP({ event: "PAYMENT_RECEIVED", payment: { id: r.sessionId, value: 127, customer: "cus_1", externalReference: "lp:agencias:evt-br-pix1" } }), "pago");
  assert.deepEqual(st.statusCompraLP(r.sessionId, "evt-br-pix1"), { pago: true });
});

test("pop-up em reais: CPF ou CNPJ válido é obrigatório para o Pix", async () => {
  const st = await import("../server/services/stripe.js");
  const base = { nome: "Maria", email: "m@x.com", empresa: "Ag", telefone: "11988887777" };
  assert.equal(st.validarLeadLP({ ...base, documento: "123.456.789-00" }, "pt", { exigirDocumento: true }).campo, "documento");
  assert.equal(st.validarLeadLP({ ...base, documento: "529.982.247-25" }, "pt", { exigirDocumento: true }).lead.documento, "52998224725");
  assert.equal(st.validarLeadLP({ ...base, documento: "11.222.333/0001-81" }, "pt", { exigirDocumento: true }).lead.documento, "11222333000181");
  assert.ok(st.validarLeadLP(base, "pt").lead); // cartão pela página do Asaas: sem CPF aqui
});

test("cartão escolhido cria checkout exclusivo de cartão no Asaas", async () => {
  await lp.criarCheckoutLPAsaas({ oferta: "agencias", eventId: "evt-card-country", forma: "cartao" });
  assert.deepEqual(asaasChamadas.filter(c => c.caminho === "/checkouts").at(-1).corpo.billingTypes, ["CREDIT_CARD"]);
});
