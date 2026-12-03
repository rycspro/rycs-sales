// Landing pages avulsas cobradas em reais pelo Asaas Checkout (ex.: /agencias).
// Mesmo desenho da Stripe (server/services/stripe.js → criarCheckoutLP): o
// clique cria um checkout hospedado, a compra só vale pelo webhook e a Meta
// recebe InitiateCheckout no clique e Purchase no pagamento, com o event_id do
// pixel. Usa a tabela lp_checkouts (criada em stripe.js); sessionId aqui é o
// id do checkout no Asaas.
//
// O Asaas avisa o pagamento de dois jeitos: CHECKOUT_PAID (checkout) e
// PAYMENT_RECEIVED/CONFIRMED (a cobrança que o checkout gerou, com a nossa
// externalReference). Os dois são aceitos; só a primeira passagem para "pago"
// manda o Purchase.
import { readFileSync } from "node:fs";
import db from "../db.js";
import { asaas, AsaasError } from "./asaas.js";
import { OFERTAS_LP } from "../../shared/ofertasLP.js";
import { registrarCompraLPMeta } from "./metaConversoes.js";

const PREFIXO = "lp:";
const agora = () => Date.now();
const URL_BASE = () => (process.env.PUBLIC_URL || process.env.FRONTEND_URL || "https://app.rycs.pro").replace(/\/+$/, "");
const urlCheckout = (id) =>
  `https://${process.env.ASAAS_ENV === "sandbox" ? "sandbox.asaas.com" : "www.asaas.com"}/checkoutSession/show?id=${encodeURIComponent(id)}`;

// O Asaas exige items[].imageBase64 e limita items[].name a 30 caracteres.
let imagemItem = null;
function imagemDoItem() {
  if (imagemItem === null) {
    try { imagemItem = readFileSync(new URL("../../public/favicon-rycs.png", import.meta.url)).toString("base64"); }
    catch (e) { console.warn("[lp] imagem do item indisponível:", e?.message); imagemItem = ""; }
  }
  return imagemItem;
}

export const referenciaLP = (oferta, eventId) => `${PREFIXO}${oferta}:${eventId}`;

export async function criarCheckoutLPAsaas({ oferta, eventId, visitanteId = "", metaDados = "", forma }) {
  const o = OFERTAS_LP[oferta];
  if (!o || o.gateway !== "asaas") throw new AsaasError("Oferta inválida.", 400, null);
  const pagina = `${URL_BASE()}${o.pagina}`;
  const ref = encodeURIComponent(eventId);
  const ck = await asaas("/checkouts", {
    method: "POST",
    body: {
      billingTypes: forma === "cartao" ? ["CREDIT_CARD"] : ["PIX", "CREDIT_CARD"],
      chargeTypes: ["DETACHED"],
      minutesToExpire: 60,
      externalReference: referenciaLP(oferta, eventId),
      callback: {
        successUrl: `${pagina}?checkout=success&ref=${ref}`,
        cancelUrl: `${pagina}?checkout=cancel`,
        expiredUrl: `${pagina}?checkout=cancel`,
      },
      items: [{
        name: (o.nomeCurto || o.nome).slice(0, 30),
        description: o.nome.slice(0, 150),
        quantity: 1,
        value: o.valor,
        ...(imagemDoItem() ? { imageBase64: imagemDoItem() } : {}),
      }],
    },
  });
  if (!ck?.id) throw new AsaasError("Checkout sem id", 502, ck);
  db.prepare(`INSERT OR IGNORE INTO lp_checkouts (sessionId, oferta, valor, moeda, eventId, visitanteId, metaDados, criadoEm)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(ck.id, oferta, o.valor, o.moeda, eventId, visitanteId, metaDados, agora());
  return { url: ck.link || urlCheckout(ck.id), sessionId: ck.id, valor: o.valor, moeda: o.moeda };
}

// Pix direto, sem a página do Asaas: cria o cliente com os dados do pop-up
// (nome, e-mail, telefone, empresa e CPF/CNPJ), a cobrança Pix com a mesma
// externalReference do checkout (o webhook já sabe tratar) e devolve o QR.
const telefoneAsaas = (t) => {
  let d = String(t || "").replace(/\D/g, "");
  if (d.length >= 12 && d.startsWith("55")) d = d.slice(2);
  return d.length === 10 || d.length === 11 ? d : undefined;
};

export async function criarPixLP({ oferta, eventId, visitanteId = "", metaDados = "", lead }) {
  const o = OFERTAS_LP[oferta];
  if (!o || o.gateway !== "asaas") throw new AsaasError("Oferta inválida.", 400, null);
  if (!lead?.documento) throw new AsaasError("CPF ou CNPJ obrigatório.", 400, null);
  const cliente = await asaas("/customers", {
    method: "POST",
    body: {
      name: lead.nome, cpfCnpj: lead.documento, email: lead.email, mobilePhone: telefoneAsaas(lead.telefone),
      company: lead.empresa, externalReference: referenciaLP(oferta, eventId), notificationDisabled: true,
    },
  });
  const cobranca = await asaas("/payments", {
    method: "POST",
    body: {
      customer: cliente.id,
      billingType: "PIX",
      value: o.valor,
      dueDate: new Date(Date.now() + 86_400_000).toISOString().split("T")[0],
      description: o.nome.slice(0, 500),
      externalReference: referenciaLP(oferta, eventId),
    },
  });
  if (!cobranca?.id) throw new AsaasError("Cobrança sem id", 502, cobranca);
  db.prepare(`INSERT OR IGNORE INTO lp_checkouts (sessionId, oferta, valor, moeda, eventId, visitanteId, metaDados, criadoEm)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(cobranca.id, oferta, o.valor, o.moeda, eventId, visitanteId, metaDados, agora());
  let pix = null;
  try { pix = await asaas(`/payments/${encodeURIComponent(cobranca.id)}/pixQrCode`); }
  catch (e) { console.warn("[lp] QR Pix indisponível:", cobranca.id, e?.message); }
  return {
    sessionId: cobranca.id, valor: o.valor, moeda: o.moeda,
    pix: { qrCode: pix?.encodedImage || null, copiaECola: pix?.payload || null, invoiceUrl: cobranca.invoiceUrl || null },
  };
}

export const ehEventoLP = (body) =>
  body?.event === "CHECKOUT_PAID" || String(body?.payment?.externalReference || "").startsWith(PREFIXO);

function linhaPorReferencia(ref) {
  const s = String(ref || "");
  if (!s.startsWith(PREFIXO)) return null;
  const [oferta, ...resto] = s.slice(PREFIXO.length).split(":");
  return db.prepare("SELECT * FROM lp_checkouts WHERE oferta = ? AND eventId = ?").get(oferta, resto.join(":")) || null;
}

async function dadosCliente(customerId) {
  if (!customerId) return {};
  try {
    const c = await asaas(`/customers/${encodeURIComponent(customerId)}`);
    return { email: c?.email || null, nome: c?.name || null, telefone: c?.mobilePhone || c?.phone || null, cidade: c?.cityName || null };
  } catch (e) {
    console.warn("[lp] cliente do Asaas indisponível:", customerId, e?.message);
    return {};
  }
}

export async function tratarEventoLP(body) {
  const { event, payment, checkout } = body || {};
  const linha = event === "CHECKOUT_PAID"
    ? (checkout?.id && db.prepare("SELECT * FROM lp_checkouts WHERE sessionId = ?").get(checkout.id)) || linhaPorReferencia(checkout?.externalReference)
    : linhaPorReferencia(payment?.externalReference);
  if (!linha) { console.warn("[lp] checkout do Asaas não encontrado:", checkout?.id || payment?.externalReference); return "sem_checkout"; }

  const pago = event === "CHECKOUT_PAID" || event === "PAYMENT_RECEIVED" || event === "PAYMENT_CONFIRMED";
  if (!pago) return "ignorado";

  const o = OFERTAS_LP[linha.oferta];
  const cliente = await dadosCliente(payment?.customer || checkout?.customer);
  const valor = Number(payment?.value) > 0 ? Number(payment.value) : linha.valor;
  // Nome/e-mail do pop-up (antes do pagamento) têm preferência; os do Asaas completam.
  const mudou = db.prepare(`UPDATE lp_checkouts SET status = 'pago', email = COALESCE(email, ?), nome = COALESCE(nome, ?),
    pais = COALESCE(pais, 'BR'), valor = ?, pagoEm = ? WHERE sessionId = ? AND status != 'pago'`)
    .run(cliente.email || null, cliente.nome || null, valor, agora(), linha.sessionId);
  if (mudou.changes === 0) return "ja_pago";

  console.log(`[lp] compra confirmada: ${linha.oferta} ${valor} ${linha.moeda} (${linha.sessionId})`);
  registrarCompraLPMeta({
    sessionId: linha.sessionId, eventId: linha.eventId, metaDados: linha.metaDados, oferta: linha.oferta, valor, moeda: linha.moeda,
    email: cliente.email || linha.email, nome: cliente.nome || linha.nome, telefone: cliente.telefone || linha.telefone, pais: "BR", cidade: cliente.cidade,
    url: `${URL_BASE()}${o?.pagina || ""}`,
  });
  return "pago";
}
