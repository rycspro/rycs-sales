// Stripe: cobrança em dólar para empresas fora do Brasil.
//
// O Asaas continua sendo o gateway do Brasil (Pix, Pix Automático, boleto,
// cartão nacional e os saques dos profissionais). O Stripe entra só para quem
// paga de fora, pelo Checkout hospedado deles: o cartão nunca passa pela RYCS,
// e o Stripe cuida sozinho de 3DS, Apple/Google Pay e do e-mandate exigido
// para cartões indianos em cobrança recorrente.
//
// Fluxo da assinatura:
//   1. POST /subscription/stripe cria a linha em `subscriptions` (pendente,
//      gateway='stripe') e uma Checkout Session com o id dela nos metadados.
//   2. A empresa paga no Stripe e volta para a plataforma.
//   3. O webhook (checkout.session.completed, invoice.paid,
//      customer.subscription.*) é quem libera, renova, marca inadimplência e
//      cancela. A volta da tela nunca libera nada sozinha.
//
// Sem dependência nova: a API REST do Stripe é chamada com fetch, como na
// integração da Meta, e o fetch é injetável nos testes.

import { normalizarPaisMundpay } from "../../shared/mundpayCountries.js";
import { createHmac, timingSafeEqual } from "crypto";
import db, { agora } from "../db.js";
import { notificar } from "../routes/notifications.js";
import { planoDe, CICLOS, mesesDoCiclo } from "../../shared/planos.js";

// Rótulo em inglês do ciclo, para a descrição da assinatura no Stripe.
const CICLO_LABEL_EN = { MENSAL: "monthly", SEMESTRAL: "semiannual", ANUAL: "annual" };
import { MOEDA_INTERNACIONAL, valorInternacionalNoCiclo } from "../../shared/precosInternacionais.js";
import { normalizarMoeda, paraMenorUnidade, semCentavos, formatarMoeda } from "../../shared/moedas.js";
import { registrarMovimento } from "./financeiro.js";
import { qualificarIndicacao } from "./indicacoes.js";
import { aoPagarPlano } from "./grupoSuporte.js";
import { concluir as concluirEtapaOnboarding } from "./onboarding.js";
import { OFERTAS_LP } from "../../shared/ofertasLP.js";
import { registrarCompraLPMeta } from "./metaConversoes.js";
import { cpfValido, cnpjValido } from "./regras.js";

const API = "https://api.stripe.com/v1";

function adicionarColuna(tabela, coluna, definicao) {
  const existe = db.prepare(`PRAGMA table_info(${tabela})`).all().some((c) => c.name === coluna);
  if (!existe) db.exec(`ALTER TABLE ${tabela} ADD COLUMN ${coluna} ${definicao}`);
}
adicionarColuna("subscriptions", "gateway", "TEXT DEFAULT 'asaas'");
adicionarColuna("subscriptions", "moeda", "TEXT DEFAULT 'BRL'");
adicionarColuna("subscriptions", "stripeSessionId", "TEXT");
adicionarColuna("subscriptions", "stripeSubscriptionId", "TEXT");
adicionarColuna("companies", "stripeCustomerId", "TEXT");
db.exec("CREATE INDEX IF NOT EXISTS idx_subscriptions_stripe ON subscriptions(stripeSubscriptionId)");
// Compras das landing pages avulsas (ex.: /agency). metaDados guarda só o que
// a Meta precisa para casar a compra com o anúncio (id do visitante, IP,
// navegador, fbp/fbc), e só de quem aceitou cookies; é apagado após 30 dias.
db.exec(`CREATE TABLE IF NOT EXISTS lp_checkouts (
  sessionId TEXT PRIMARY KEY,
  oferta TEXT NOT NULL,
  valor REAL NOT NULL,
  moeda TEXT NOT NULL,
  eventId TEXT,
  visitanteId TEXT,
  metaDados TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'aberto',
  email TEXT,
  nome TEXT,
  pais TEXT,
  criadoEm INTEGER NOT NULL,
  pagoEm INTEGER
)`);
// Dados que o visitante preenche no pop-up antes de pagar (nome e e-mail vão
// nas colunas nome/email). companyId: empresa já cadastrada na RYCS com o
// mesmo e-mail, quando existe.
adicionarColuna("lp_checkouts", "empresa", "TEXT");
adicionarColuna("lp_checkouts", "telefone", "TEXT");
adicionarColuna("lp_checkouts", "companyId", "TEXT");
adicionarColuna("lp_checkouts", "documento", "TEXT"); // CPF/CNPJ (Pix pelo Asaas)

let fetchImpl = (...a) => fetch(...a);
export function usarFetch(f) { fetchImpl = f; }

export const stripeAtivo = () => !!process.env.STRIPE_SECRET_KEY;
export const chavePublicaStripe = () => process.env.STRIPE_PUBLISHABLE_KEY || null;
export const modoStripe = () => (String(process.env.STRIPE_SECRET_KEY || "").startsWith("sk_live_") ? "producao" : "teste");

export class ErroStripe extends Error {
  constructor(mensagem, { status = 0, codigo = "", tipo = "" } = {}) {
    super(mensagem);
    this.status = status;
    this.codigo = codigo;
    this.tipo = tipo;
  }
}

// Corpo no formato que o Stripe espera: a[b][0][c]=valor.
export function formulario(obj, prefixo = "", saida = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj || {})) {
    if (v === undefined || v === null) continue;
    const chave = prefixo ? `${prefixo}[${k}]` : k;
    if (typeof v === "object") formulario(Array.isArray(v) ? Object.fromEntries(v.map((x, i) => [i, x])) : v, chave, saida);
    else saida.append(chave, String(v));
  }
  return saida;
}

export async function stripe(caminho, { method = "GET", body, idempotencia } = {}) {
  if (!stripeAtivo()) throw new ErroStripe("Pagamento internacional indisponível no momento.", { status: 503 });
  const headers = { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` };
  if (body) headers["Content-Type"] = "application/x-www-form-urlencoded";
  if (idempotencia) headers["Idempotency-Key"] = String(idempotencia);
  const r = await fetchImpl(`${API}${caminho}`, { method, headers, body: body ? formulario(body).toString() : undefined });
  const json = await r.json().catch(() => ({}));
  if (!r.ok || json?.error) {
    const e = json?.error || {};
    throw new ErroStripe(e.message || `Stripe respondeu ${r.status}`, { status: r.status, codigo: e.code || "", tipo: e.type || "" });
  }
  return json;
}

// Cabeçalho Stripe-Signature: "t=<unix>,v1=<hmac>[,v1=…]". O HMAC-SHA256 é
// sobre "<t>.<corpo cru>" com o segredo do endpoint. Eventos com mais de
// cinco minutos são recusados para impedir reenvio de um aviso capturado.
export function assinaturaValida(corpoCru, cabecalho, segredo = process.env.STRIPE_WEBHOOK_SECRET, agoraSeg = Math.floor(Date.now() / 1000)) {
  if (!segredo || !corpoCru || !cabecalho) return false;
  const partes = String(cabecalho).split(",").map((p) => p.trim().split("="));
  const t = Number(partes.find(([k]) => k === "t")?.[1]);
  const assinaturas = partes.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!t || !assinaturas.length || Math.abs(agoraSeg - t) > 300) return false;
  const esperado = createHmac("sha256", segredo).update(`${t}.`).update(corpoCru).digest();
  return assinaturas.some((a) => {
    const b = Buffer.from(String(a), "hex");
    return b.length === esperado.length && timingSafeEqual(b, esperado);
  });
}

const centavos = (v) => Math.round(Number(v) * 100);
const segParaMs = (s) => (s ? Number(s) * 1000 : null);

// Retorno para a tela: só caminho relativo da própria plataforma.
function urlDeRetorno(retorno, extra) {
  const base = (process.env.PUBLIC_URL || process.env.FRONTEND_URL || "https://app.rycs.pro").replace(/\/+$/, "");
  const caminho = typeof retorno === "string" && /^\/(?!\/)[\w\-./]*$/.test(retorno) ? retorno : "/plataforma";
  return `${base}${caminho}${caminho.includes("?") ? "&" : "?"}${extra}`;
}

async function garantirClienteStripe(empresa, email) {
  if (empresa.stripeCustomerId) return empresa.stripeCustomerId;
  const c = await stripe("/customers", {
    method: "POST",
    idempotencia: `cliente-${empresa.id}`,
    body: { name: empresa.nome || undefined, email: email || undefined, metadata: { companyId: empresa.id } },
  });
  db.prepare("UPDATE companies SET stripeCustomerId = ? WHERE id = ?").run(c.id, empresa.id);
  return c.id;
}

// Checkout pendente anterior do Stripe: a sessão é encerrada lá para o link
// antigo não conseguir abrir uma segunda assinatura.
export async function encerrarCheckoutPendente(sub) {
  if (sub?.gateway !== "stripe" || !sub.stripeSessionId || sub.stripeSubscriptionId) return;
  try { await stripe(`/checkout/sessions/${sub.stripeSessionId}/expire`, { method: "POST" }); }
  catch (e) { if (e.codigo !== "resource_missing") console.warn("[stripe] encerrar checkout anterior:", e.message); }
}

// embutido = true: o checkout abre dentro da RYCS (Embedded Checkout). A tela
// recebe o client_secret e monta o formulário do Stripe num iframe; o cliente
// não sai da plataforma. Sem embutido, devolve a URL da página do Stripe.
export async function criarCheckoutAssinatura({ empresa, email, subId, chave, ciclo = CICLOS.MENSAL, trialDias = 0, retorno, embutido = false, valorFinal = null }) {
  const plano = planoDe(chave);
  const valorBase = valorInternacionalNoCiclo(chave, ciclo);
  if (!valorBase) throw new ErroStripe("Plano inválido.", { status: 400 });
  // Com voucher aplicado, usa o valor final (já com desconto). Sem voucher, usa o valor normal.
  const valor = valorFinal != null ? Math.max(0.5, Number(valorFinal)) : valorBase;
  const customer = await garantirClienteStripe(empresa, email);
  // valor já é o total do período (N meses com desconto); a recorrência cobra
  // esse total a cada N meses — ano a ano no anual, semestre a semestre, etc.
  const meses = mesesDoCiclo(ciclo);
  const recorrencia = meses % 12 === 0
    ? { interval: "year", interval_count: meses / 12 }
    : { interval: "month", interval_count: meses };
  const metadados = { subId, companyId: empresa.id, plano: chave, ciclo };

  const sessao = await stripe("/checkout/sessions", {
    method: "POST",
    idempotencia: `checkout-${subId}`,
    body: {
      mode: "subscription",
      customer,
      client_reference_id: subId,
      line_items: [{
        quantity: 1,
        price_data: {
          currency: MOEDA_INTERNACIONAL.toLowerCase(),
          unit_amount: centavos(valor),
          recurring: recorrencia,
          product_data: { name: `RYCS ${plano.nome}`, metadata: { plano: chave } },
        },
      }],
      subscription_data: {
        metadata: metadados,
        description: `RYCS ${plano.nome} — ${CICLO_LABEL_EN[ciclo] || "monthly"} subscription`,
        ...(trialDias > 0 ? { trial_period_days: trialDias } : {}),
      },
      metadata: metadados,
      // Empresa de fora informa endereço e, se quiser, o tax ID para a fatura.
      billing_address_collection: "required",
      tax_id_collection: { enabled: true },
      customer_update: { name: "auto", address: "auto" },
      allow_promotion_codes: true,
      ...(embutido
        ? { ui_mode: "embedded_page", redirect_on_completion: "if_required", return_url: urlDeRetorno(retorno, "stripe=ok") }
        : { success_url: urlDeRetorno(retorno, "stripe=ok"), cancel_url: urlDeRetorno(retorno, "stripe=cancelado") }),
    },
  });

  db.prepare("UPDATE subscriptions SET stripeSessionId = ?, invoiceUrl = ?, atualizadoEm = ? WHERE id = ?")
    .run(sessao.id, sessao.url || null, agora(), subId);
  return { url: sessao.url || null, clientSecret: sessao.client_secret || null, sessionId: sessao.id, valor, moeda: MOEDA_INTERNACIONAL };
}

// Destaque via Stripe (cartão internacional): assinatura mensal no Stripe.
// O destaque é ativado pelo webhook quando o pagamento é confirmado.
export async function criarCheckoutDestaque({ empresa, email, depositId, tipo, valor, retorno }) {
  const customer = await garantirClienteStripe(empresa, email);
  const metadados = { type: "destaque", depositId, companyId: empresa.id, destaqueTipo: tipo };

  const sessao = await stripe("/checkout/sessions", {
    method: "POST",
    idempotencia: `destaque-${depositId}`,
    body: {
      mode: "subscription",
      customer,
      client_reference_id: depositId,
      line_items: [{
        quantity: 1,
        price_data: {
          currency: MOEDA_INTERNACIONAL.toLowerCase(),
          unit_amount: centavos(valor),
          recurring: { interval: "month", interval_count: 1 },
          product_data: { name: `RYCS Destaque — ${tipo}`, metadata: { destaqueTipo: tipo } },
        },
      }],
      subscription_data: { metadata: metadados, description: `RYCS Destaque — monthly subscription` },
      metadata: metadados,
      billing_address_collection: "required",
      tax_id_collection: { enabled: true },
      customer_update: { name: "auto", address: "auto" },
      success_url: urlDeRetorno(retorno, "stripe=destaque_ok"),
      cancel_url: urlDeRetorno(retorno, "stripe=cancelado"),
    },
  });

  db.prepare("UPDATE deposit_requests SET stripeSessionId = ? WHERE id = ?").run(sessao.id, depositId);
  return { url: sessao.url || null, sessionId: sessao.id, valor, moeda: MOEDA_INTERNACIONAL };
}

// Depósito de caixa via Stripe (cartão internacional), cobrança ONE-TIME na
// moeda escolhida. Usa o mesmo cliente do Stripe (mostra o cartão salvo do
// plano e deixa adicionar outro) e salva o cartão para próximos aportes. O
// crédito do saldo acontece no webhook (checkout.session.completed, mode=payment).
export async function criarCheckoutDeposito({ empresa, email, depositId, valor, moeda, retorno }) {
  const cur = normalizarMoeda(moeda);
  const bruto = Number(valor) || 0;
  if (bruto <= 0) throw new ErroStripe("Valor inválido.", { status: 400 });
  const customer = await garantirClienteStripe(empresa, email);
  const metadados = { type: "deposit", depositId, companyId: empresa.id, moeda: cur };

  const sessao = await stripe("/checkout/sessions", {
    method: "POST",
    idempotencia: `deposit-${depositId}`,
    body: {
      mode: "payment",
      customer,
      client_reference_id: depositId,
      line_items: [{
        quantity: 1,
        price_data: {
          currency: cur.toLowerCase(),
          unit_amount: paraMenorUnidade(bruto, cur),
          product_data: { name: "RYCS — depósito de caixa" },
        },
      }],
      payment_intent_data: { setup_future_usage: "off_session", metadata: metadados },
      metadata: metadados,
      billing_address_collection: "required",
      success_url: urlDeRetorno(retorno, "stripe=deposito_ok"),
      cancel_url: urlDeRetorno(retorno, "stripe=cancelado"),
    },
  });

  db.prepare("UPDATE deposit_requests SET stripeSessionId = ? WHERE id = ?").run(sessao.id, depositId);
  return { url: sessao.url || null, sessionId: sessao.id, valor: bruto, moeda: cur };
}

// Landing page avulsa (ex.: /agency): pagamento único, sem conta na RYCS. O
// Checkout coleta o e-mail; a compra só vale quando o webhook confirma.
const URL_BASE = () => (process.env.PUBLIC_URL || process.env.FRONTEND_URL || "https://app.rycs.pro").replace(/\/+$/, "");

// Pop-up antes do pagamento: nome, e-mail, empresa e telefone (obrigatórios).
const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MSG_LEAD = {
  pt: { nome: "Informe seu nome.", email: "Informe um e-mail válido.", empresa: "Informe o nome da empresa.", telefone: "Informe um telefone com DDD.", documento: "Informe um CPF ou CNPJ válido." },
  en: { nome: "Please enter your name.", email: "Please enter a valid email.", empresa: "Please enter your company name.", telefone: "Please enter a valid phone number." },
};
// exigirDocumento: o Pix do Asaas precisa de CPF ou CNPJ (página em português).
export function validarLeadLP(dados, idioma = "en", { exigirDocumento = false, exigirPais = false } = {}) {
  const d = dados && typeof dados === "object" ? dados : {};
  const limpa = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  const lead = {
    nome: limpa(d.nome, 120),
    email: limpa(d.email, 160).toLowerCase(),
    empresa: limpa(d.empresa, 160),
    telefone: limpa(d.telefone, 30),
  };
  const m = MSG_LEAD[idioma === "pt" ? "pt" : "en"];
  const digitos = lead.telefone.replace(/\D/g, "").length;
  if (lead.nome.length < 2) return { erro: m.nome, campo: "nome" };
  if (!EMAIL_OK.test(lead.email)) return { erro: m.email, campo: "email" };
  if (exigirPais) {
    lead.pais = limpa(d.pais, 3).toUpperCase();
    if (!/^[A-Z]{2}$/.test(lead.pais) || normalizarPaisMundpay(lead.pais).length !== 3) return { erro: idioma === "pt" ? "Selecione um país válido." : "Please select a valid country.", campo: "pais" };
  }
  if (!exigirPais && lead.empresa.length < 2) return { erro: m.empresa, campo: "empresa" };
  if (digitos < 8 || digitos > 15) return { erro: m.telefone, campo: "telefone" };
  if (exigirDocumento) {
    const doc = String(d.documento ?? "").replace(/\D/g, "");
    if (!(doc.length === 11 ? cpfValido(doc) : doc.length === 14 ? cnpjValido(doc) : false))
      return { erro: (MSG_LEAD.pt.documento), campo: "documento" };
    lead.documento = doc;
  }
  return { lead };
}

// Empresa já cadastrada na RYCS com o mesmo e-mail de login.
export function empresaPorEmailLP(email) {
  if (!email) return null;
  const u = db.prepare("SELECT entityId FROM users WHERE role = 'empresa' AND lower(email) = lower(?) AND entityId IS NOT NULL LIMIT 1").get(email);
  return u?.entityId || null;
}

export function gravarLeadLP(sessionId, lead) {
  if (!sessionId || !lead) return null;
  const companyId = empresaPorEmailLP(lead.email);
  db.prepare("UPDATE lp_checkouts SET nome = ?, email = ?, empresa = ?, telefone = ?, documento = COALESCE(?, documento), companyId = COALESCE(?, companyId), pais = COALESCE(?, pais) WHERE sessionId = ?")
    .run(lead.nome, lead.email, lead.empresa, lead.telefone, lead.documento || null, companyId, lead.pais || null, sessionId);
  return companyId;
}

// Quem preencheu o pop-up das landing pages (pagou ou não), para o admin ver
// e exportar. Sem documento nem sinais de rastreio.
export function leadsCheckoutLP({ desde = 0 } = {}) {
  return db.prepare(`SELECT sessionId, oferta, valor, moeda, status, nome, email, telefone, pais, empresa, companyId, criadoEm, pagoEm
    FROM lp_checkouts WHERE criadoEm >= ? AND (COALESCE(email, '') != '' OR COALESCE(telefone, '') != '') ORDER BY criadoEm DESC`).all(desde)
    .map((l) => ({
      id: l.sessionId, em: l.criadoEm, nome: l.nome || "", email: l.email || "", telefone: l.telefone || "", pais: l.pais || "",
      empresa: l.empresa || "", oferta: l.oferta, pagina: OFERTAS_LP[l.oferta]?.pagina || "", valor: l.valor, moeda: l.moeda,
      pago: l.status === "pago", pagoEm: l.pagoEm || null, conta: !!l.companyId,
    }));
}

// embutido: o formulário da Stripe abre dentro do pop-up da página (Embedded
// Checkout, ui_mode "embedded_page" na versão da API da conta). Sem embutido,
// devolve a URL da página da Stripe.
export async function criarCheckoutLP({ oferta, eventId, visitanteId = "", metaDados = "", lead = null, embutido = false }) {
  const o = OFERTAS_LP[oferta];
  if (!o) throw new ErroStripe("Oferta inválida.", { status: 400 });
  const metadados = {
    type: "lp", oferta, eventId, visitanteId,
    ...(lead && { lead_nome: lead.nome, lead_empresa: lead.empresa, lead_telefone: lead.telefone }),
  };
  const pagina = `${URL_BASE()}${o.pagina}`;
  const sessao = await stripe("/checkout/sessions", {
    method: "POST",
    idempotencia: `lp-${oferta}-${eventId}${embutido ? "-e" : ""}`,
    body: {
      mode: "payment",
      locale: o.idioma || "auto",
      customer_creation: "always",
      ...(lead?.email && { customer_email: lead.email }),
      client_reference_id: eventId,
      line_items: [{
        quantity: 1,
        price_data: {
          currency: o.moeda.toLowerCase(),
          unit_amount: paraMenorUnidade(o.valor, o.moeda),
          product_data: { name: o.nome, ...(o.descricao && { description: o.descricao }) },
        },
      }],
      payment_intent_data: { description: o.nome, metadata: metadados },
      metadata: metadados,
      ...(o.aposPagamento && { custom_text: { submit: { message: o.aposPagamento } } }),
      ...(embutido
        ? { ui_mode: "embedded_page", redirect_on_completion: "if_required", return_url: `${pagina}?checkout=success&session_id={CHECKOUT_SESSION_ID}` }
        : { success_url: `${pagina}?checkout=success&session_id={CHECKOUT_SESSION_ID}`, cancel_url: `${pagina}?checkout=cancel#offer` }),
    },
  });
  const t = agora();
  db.prepare(`INSERT OR IGNORE INTO lp_checkouts (sessionId, oferta, valor, moeda, eventId, visitanteId, metaDados, criadoEm)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(sessao.id, oferta, o.valor, o.moeda, eventId, visitanteId, metaDados, t);
  db.prepare("UPDATE lp_checkouts SET metaDados = '' WHERE metaDados != '' AND criadoEm < ?").run(t - 30 * 24 * 60 * 60 * 1000);
  return { url: sessao.url || null, clientSecret: sessao.client_secret || null, sessionId: sessao.id, valor: o.valor, moeda: o.moeda };
}

// O pop-up pergunta se já foi pago (Pix no Asaas; Stripe embutido). Só com o
// event_id do clique, para ninguém consultar compra alheia pelo id.
export function statusCompraLP(sessionId, eventId) {
  if (!sessionId || !eventId) return null;
  const l = db.prepare("SELECT status FROM lp_checkouts WHERE sessionId = ? AND eventId = ?").get(String(sessionId), String(eventId));
  return l ? { pago: l.status === "pago" } : null;
}

function concluirCompraLP(s) {
  const oferta = s.metadata?.oferta;
  const o = OFERTAS_LP[oferta];
  if (!o) return console.warn("[lp] checkout de oferta desconhecida:", s.id);
  let linha = db.prepare("SELECT * FROM lp_checkouts WHERE sessionId = ?").get(s.id);
  if (!linha) {
    db.prepare(`INSERT INTO lp_checkouts (sessionId, oferta, valor, moeda, eventId, visitanteId, criadoEm) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run(s.id, oferta, o.valor, o.moeda, s.metadata?.eventId || "", s.metadata?.visitanteId || "", agora());
    linha = db.prepare("SELECT * FROM lp_checkouts WHERE sessionId = ?").get(s.id);
  }
  if (s.payment_status !== "paid") {
    db.prepare("UPDATE lp_checkouts SET status = ? WHERE sessionId = ?").run(String(s.payment_status || "pendente"), s.id);
    return;
  }
  const cd = s.customer_details || {};
  const moeda = String(s.currency || o.moeda).toUpperCase();
  const valor = Number(s.amount_total) > 0 ? Number(s.amount_total) / 100 : o.valor;
  // Nome/e-mail do pop-up têm preferência; os da Stripe completam o que faltar.
  db.prepare(`UPDATE lp_checkouts SET status = 'pago', email = COALESCE(email, ?), nome = COALESCE(nome, ?), pais = ?, valor = ?, moeda = ?, pagoEm = ?,
    companyId = COALESCE(companyId, ?) WHERE sessionId = ?`)
    .run(cd.email || null, cd.name || null, cd.address?.country || null, valor, moeda, agora(), empresaPorEmailLP(linha.email || cd.email), s.id);
  console.log(`[lp] compra confirmada: ${oferta} ${valor} ${moeda} (${s.id})`);
  registrarCompraLPMeta({
    sessionId: s.id, eventId: linha.eventId, metaDados: linha.metaDados, oferta, valor, moeda,
    email: cd.email || linha.email, nome: cd.name || linha.nome, telefone: cd.phone || linha.telefone, pais: cd.address?.country, cidade: cd.address?.city,
    url: `${URL_BASE()}${o.pagina}`,
  });
}

// Crédito do depósito pago pelo Stripe. Idempotente de fato pelo dedupe de
// eventos (gateway_events) em processarEvento; o saldo entra na moeda da empresa.
function creditarDepositoStripe(session) {
  const companyId = session.metadata?.companyId;
  const depositId = session.metadata?.depositId || session.client_reference_id;
  const moeda = normalizarMoeda(session.metadata?.moeda);
  if (!companyId) return console.warn("[stripe] depósito sem empresa:", session.id);
  if (session.payment_status && session.payment_status !== "paid") return;

  const empresa = db.prepare("SELECT * FROM companies WHERE id = ?").get(companyId);
  if (!empresa) return console.warn("[stripe] depósito de empresa inexistente:", companyId);

  const total = Number(session.amount_total);
  const valor = Number.isFinite(total) ? (semCentavos(moeda) ? total : total / 100) : 0;
  if (valor <= 0) return;

  db.transaction(() => {
    db.prepare("UPDATE companies SET saldo = saldo + ?, totalAportado = totalAportado + ?, moeda = ?, stripeCustomerId = COALESCE(stripeCustomerId, ?) WHERE id = ?")
      .run(valor, valor, moeda, session.customer || null, companyId);
    const aportes = JSON.parse(empresa.aportes || "[]");
    aportes.push({ valor, moeda, ts: agora(), stripeSessionId: session.id });
    db.prepare("UPDATE companies SET aportes = ? WHERE id = ?").run(JSON.stringify(aportes), companyId);
    if (depositId) db.prepare("UPDATE deposit_requests SET status = 'confirmado', confirmadoEm = ? WHERE id = ?").run(agora(), depositId);
    registrarMovimento({ companyId, tipo: "deposito", valor, idempotencyKey: `stripe-deposit:${session.id}`, dados: { gateway: "stripe", moeda, stripeSessionId: session.id } });
  })();

  const user = db.prepare("SELECT id FROM users WHERE entityId = ? AND role = 'empresa'").get(companyId);
  if (user) notificar(user.id, "pagamento", `Depósito de ${formatarMoeda(valor, moeda)} confirmado!`);
}

export async function cancelarAssinaturaStripe(sub) {
  if (sub?.stripeSubscriptionId) {
    try { await stripe(`/subscriptions/${sub.stripeSubscriptionId}`, { method: "DELETE" }); }
    catch (e) { if (e.codigo !== "resource_missing") throw e; }
  } else {
    await encerrarCheckoutPendente(sub);
  }
}

// Portal do Stripe: a empresa troca o cartão, baixa faturas e cancela lá.
export async function portalDoCliente(empresa, retorno) {
  if (!empresa?.stripeCustomerId) throw new ErroStripe("Esta empresa ainda não tem pagamento internacional.", { status: 404 });
  const s = await stripe("/billing_portal/sessions", {
    method: "POST",
    body: { customer: empresa.stripeCustomerId, return_url: urlDeRetorno(retorno, "stripe=portal") },
  });
  return s.url;
}

// ---------------------------------------------------------------------------
// Webhook
// ---------------------------------------------------------------------------

const usuarioDaEmpresa = (companyId) => db.prepare("SELECT id FROM users WHERE entityId = ? AND role = 'empresa'").get(companyId);

// Campos que mudaram de lugar entre versões da API do Stripe.
const subscriptionDaFatura = (inv) => inv?.subscription || inv?.parent?.subscription_details?.subscription || null;
const fimDoPeriodo = (s) => s?.current_period_end || s?.items?.data?.[0]?.current_period_end || null;

function subPorStripe(stripeSubscriptionId, metadados) {
  return (stripeSubscriptionId && db.prepare("SELECT * FROM subscriptions WHERE stripeSubscriptionId = ?").get(stripeSubscriptionId))
    || (metadados?.subId && db.prepare("SELECT * FROM subscriptions WHERE id = ? AND gateway = 'stripe'").get(metadados.subId))
    || null;
}

function liberar(sub, { status, proximaCobranca = null, trialFim = null }) {
  const jaEstava = sub.status === status;
  db.transaction(() => {
    db.prepare(`UPDATE subscriptions SET status = ?, inicio = COALESCE(inicio, ?), proximaCobranca = COALESCE(?, proximaCobranca),
                trialFim = COALESCE(?, trialFim), falhaMotivo = NULL, atualizadoEm = ? WHERE id = ?`)
      .run(status, agora(), proximaCobranca, trialFim, agora(), sub.id);
    db.prepare("UPDATE companies SET assinatura = ? WHERE id = ?").run(sub.plano, sub.companyId);
    // A assinatura nova substitui qualquer outra que estivesse valendo.
    db.prepare("UPDATE subscriptions SET status = 'cancelada', atualizadoEm = ? WHERE companyId = ? AND id != ? AND status IN ('pendente')")
      .run(agora(), sub.companyId, sub.id);
  })();
  try { concluirEtapaOnboarding(sub.companyId, "plano"); } catch { /* empresa fora do onboarding */ }
  if (jaEstava) return;
  // Trial ainda não é pagamento: o grupo de suporte sai quando o plano é pago.
  if (status === "ativa") aoPagarPlano(sub.companyId);
  const user = usuarioDaEmpresa(sub.companyId);
  if (!user) return;
  if (status === "trial") notificar(user.id, "assinatura", `Plano ${planoDe(sub.plano).nome} liberado`, "Seu período gratuito começou. A cobrança acontece no fim dele, no cartão cadastrado.");
  else { notificar(user.id, "assinatura", `Plano ${planoDe(sub.plano).nome} ativado!`); qualificarIndicacao(user.id, sub.plano); }
}

function inadimplente(sub, motivo) {
  if (!sub || sub.status === "cancelada") return;
  db.prepare("UPDATE subscriptions SET status = 'inadimplente', falhaMotivo = ?, atualizadoEm = ? WHERE id = ?")
    .run(String(motivo).slice(0, 300), agora(), sub.id);
  const user = usuarioDaEmpresa(sub.companyId);
  if (user && sub.status !== "inadimplente") {
    notificar(user.id, "assinatura", "Não conseguimos processar seu pagamento",
      "Atualize o cartão para voltar a usar a plataforma. Seus dados continuam salvos.");
  }
  console.warn(`[stripe] inadimplente: empresa ${sub.companyId} — ${motivo}`);
}

function encerrar(sub, motivo) {
  if (!sub || sub.status === "cancelada") return;
  db.transaction(() => {
    db.prepare("UPDATE subscriptions SET status = 'cancelada', falhaMotivo = ?, atualizadoEm = ? WHERE id = ?").run(motivo, agora(), sub.id);
    // Só volta para o Free se esta era a assinatura que valia.
    const outra = db.prepare("SELECT 1 FROM subscriptions WHERE companyId = ? AND id != ? AND status IN ('ativa','trial')").get(sub.companyId, sub.id);
    if (!outra) db.prepare("UPDATE companies SET assinatura = 'free' WHERE id = ?").run(sub.companyId);
  })();
}

function aplicarEstado(sub, s) {
  if (!sub || !s) return;
  const proxima = segParaMs(fimDoPeriodo(s));
  switch (s.status) {
    case "trialing": return liberar(sub, { status: "trial", proximaCobranca: segParaMs(s.trial_end) || proxima, trialFim: segParaMs(s.trial_end) });
    case "active": return liberar(sub, { status: "ativa", proximaCobranca: proxima });
    case "past_due":
    case "unpaid": return inadimplente(sub, `Stripe: ${s.status}`);
    case "canceled":
    case "incomplete_expired": return encerrar(sub, `Stripe: ${s.status}`);
    default: return; // incomplete / paused: aguarda o próximo aviso
  }
}

async function tratarEvento(evento) {
  const o = evento?.data?.object || {};
  switch (evento.type) {
    case "checkout.session.completed": {
      // Compra de landing page avulsa (pagamento único, sem conta).
      if (o.mode === "payment" && o.metadata?.type === "lp") return concluirCompraLP(o);
      // Depósito de caixa (cobrança one-time), não assinatura.
      if (o.mode === "payment" && o.metadata?.type === "deposit") return creditarDepositoStripe(o);
      if (o.mode !== "subscription") return;
      const sub = subPorStripe(null, { subId: o.metadata?.subId || o.client_reference_id });
      if (!sub) return console.warn("[stripe] checkout sem assinatura conhecida:", o.id);
      db.prepare("UPDATE subscriptions SET stripeSubscriptionId = ?, stripeSessionId = ?, atualizadoEm = ? WHERE id = ?")
        .run(o.subscription, o.id, agora(), sub.id);
      if (o.customer) db.prepare("UPDATE companies SET stripeCustomerId = COALESCE(stripeCustomerId, ?) WHERE id = ?").run(o.customer, sub.companyId);
      // A sessão não diz se é trial; a assinatura diz.
      const s = await stripe(`/subscriptions/${o.subscription}`);
      return aplicarEstado({ ...sub, stripeSubscriptionId: o.subscription }, s);
    }
    case "invoice.paid": {
      if (!(Number(o.amount_paid) > 0)) return; // fatura zerada do início do trial
      const sub = subPorStripe(subscriptionDaFatura(o));
      if (!sub) return;
      const fim = o.lines?.data?.[0]?.period?.end;
      return liberar(sub, { status: "ativa", proximaCobranca: segParaMs(fim) });
    }
    case "invoice.payment_failed": {
      const sub = subPorStripe(subscriptionDaFatura(o));
      return inadimplente(sub, `Stripe: pagamento recusado (${o.last_finalization_error?.code || o.billing_reason || "fatura"})`);
    }
    case "customer.subscription.updated":
      return aplicarEstado(subPorStripe(o.id, o.metadata), o);
    case "customer.subscription.deleted":
      return encerrar(subPorStripe(o.id, o.metadata), "Stripe: assinatura encerrada");
    case "charge.dispute.created":
      return console.warn(`[stripe] contestação aberta: ${o.id} (${o.amount / 100} ${String(o.currency).toUpperCase()}) — responder no painel do Stripe`);
    case "charge.refunded":
      return console.warn(`[stripe] estorno: ${o.id}`);
    default:
      return;
  }
}

// Cada evento é tratado uma vez: o Stripe reentrega o mesmo aviso. Se o
// tratamento falhar, a marca sai e o Stripe tenta de novo mais tarde.
export async function processarEvento(evento) {
  if (!evento?.id || !evento?.type) return { ok: false };
  const chave = `stripe:${evento.id}`;
  const novo = db.prepare("INSERT OR IGNORE INTO gateway_events (id, evento, criadoEm) VALUES (?, ?, ?)").run(chave, evento.type, agora());
  if (novo.changes === 0) return { ok: true, duplicado: true };
  try {
    await tratarEvento(evento);
    return { ok: true };
  } catch (e) {
    db.prepare("DELETE FROM gateway_events WHERE id = ?").run(chave);
    throw e;
  }
}

if (stripeAtivo()) console.log(`[stripe] pagamento internacional ativo (modo ${modoStripe()})`);
