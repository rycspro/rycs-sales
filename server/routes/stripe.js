import { Router } from "express";
import db, { uid, agora } from "../db.js";
import { PLANOS, CICLOS, ORDEM_PLANOS, normalizarCiclo, DESTAQUES } from "../../shared/planos.js";
import { MOEDA_INTERNACIONAL, valorInternacionalNoCiclo } from "../../shared/precosInternacionais.js";
import { trialDoOnboarding } from "../services/onboarding.js";
import { asaas, asaasAtivo, rotaAsaasDaAssinatura } from "../services/asaas.js";
import {
  stripeAtivo, modoStripe, chavePublicaStripe, assinaturaValida, processarEvento, criarCheckoutAssinatura,
  encerrarCheckoutPendente, portalDoCliente, criarCheckoutDestaque, ErroStripe, criarCheckoutLP,
  validarLeadLP, gravarLeadLP, statusCompraLP,
} from "../services/stripe.js";
import { OFERTAS_LP } from "../../shared/ofertasLP.js";
import { sinaisCheckoutLP, registrarInicioCheckoutLPMeta } from "../services/metaConversoes.js";
import { criarCheckoutLPAsaas, criarPixLP } from "../services/lpAsaas.js";
import { validarVoucher, calcularVoucher } from "../services/vouchers.js";

// Mesmo prazo de teste do checkout em reais (server/routes/subscriptions.js).
const TRIAL_DIAS_PUBLICO = 5;

// --- Sem login: o Stripe chama o webhook sem cookie ---
export const stripePublico = Router();

stripePublico.post("/webhooks/stripe", async (req, res) => {
  if (!assinaturaValida(req.rawBody, req.headers["stripe-signature"]))
    return res.status(400).json({ error: "Assinatura inválida" });
  try {
    const r = await processarEvento(req.body);
    res.json({ received: true, ...r });
  } catch (e) {
    console.error("[stripe] webhook:", req.body?.type, e.message);
    res.status(500).json({ error: "Falha ao processar; o Stripe tenta de novo." });
  }
});

// --- Sem login: botão de compra das landing pages avulsas (ex.: /agency) ---
// Cria a Checkout Session de pagamento único e devolve a URL da Stripe. A
// compra só vale pelo webhook (checkout.session.completed).
const ID_LP = /^[A-Za-z0-9_-]{8,64}$/;
stripePublico.post("/lp/checkout", async (req, res) => {
  const corpo = req.body || {};
  const oferta = String(corpo.oferta || "");
  const o = OFERTAS_LP[oferta];
  if (!o) return res.status(400).json({ error: "Invalid offer." });
  // Nome, e-mail, empresa e telefone do pop-up: obrigatórios antes de pagar.
  const pixDireto = o.gateway === "asaas" && corpo.forma !== "cartao";
  const { lead, erro, campo } = validarLeadLP(corpo.lead, o.idioma, { exigirDocumento: pixDireto, exigirPais: oferta === "agencias" || oferta === "agency" });
  if (!lead) return res.status(400).json({ error: erro, campo });
  const eventId = ID_LP.test(String(corpo.eventId || "")) ? String(corpo.eventId) : uid();
  const visitanteId = ID_LP.test(String(corpo.visitanteId || "")) ? String(corpo.visitanteId) : "";
  const metaDados = sinaisCheckoutLP(req, corpo);
  try {
    // Pagamento dentro do pop-up: Pix direto (Asaas) ou Stripe embutido. O
    // cartão em reais segue pela página do Asaas; sem chave pública, a Stripe
    // também volta para a página dela.
    const embutidoStripe = o.gateway !== "asaas" && corpo.embutido === true && !!chavePublicaStripe();
    let r;
    if (pixDireto && corpo.embutido === true) r = await criarPixLP({ oferta, eventId, visitanteId, metaDados, lead });
    else if (o.gateway === "asaas") r = await criarCheckoutLPAsaas({ oferta, eventId, visitanteId, metaDados, lead, forma: corpo.forma });
    else r = await criarCheckoutLP({ oferta, eventId, visitanteId, metaDados, lead, embutido: embutidoStripe });
    if (!r.url && !r.clientSecret && !r.pix) throw new ErroStripe("Checkout sem URL", { status: 502 });
    gravarLeadLP(r.sessionId, lead);
    registrarInicioCheckoutLPMeta({
      eventId, metaDados, oferta, valor: o.valor, moeda: o.moeda, lead, pais: o.gateway === "asaas" ? "BR" : "",
      url: `${(process.env.PUBLIC_URL || process.env.FRONTEND_URL || "https://app.rycs.pro").replace(/\/+$/, "")}${o.pagina}`,
    });
    if (r.pix) return res.json({ modo: "pix", sessionId: r.sessionId, valor: r.valor, pix: r.pix });
    if (embutidoStripe && r.clientSecret) return res.json({ modo: "stripe", sessionId: r.sessionId, clientSecret: r.clientSecret, chavePublica: chavePublicaStripe() });
    res.json({ url: r.url });
  } catch (e) {
    console.error("[lp] checkout:", oferta, e?.status || "", e?.message, e?.corpo?.errors ? JSON.stringify(e.corpo.errors).slice(0, 500) : "");
    const status = e instanceof ErroStripe && e.status === 503 ? 503 : 502;
    res.status(status).json({ error: o.idioma === "pt"
      ? "O pagamento está indisponível no momento. Tente de novo em instantes."
      : "Checkout is temporarily unavailable. Please try again in a moment." });
  }
});

// O pop-up consulta se a compra já foi confirmada pelo webhook.
stripePublico.get("/lp/checkout/status", (req, res) => {
  const r = statusCompraLP(String(req.query.id || "").slice(0, 120), String(req.query.e || "").slice(0, 64));
  if (!r) return res.status(404).json({ error: "Not found" });
  res.set("Cache-Control", "no-store").json(r);
});

// --- Empresa logada ---
const router = Router();

const soEmpresa = (req, res, next) => (req.user?.role === "empresa" ? next() : res.status(403).json({ error: "Apenas empresas" }));

router.get("/stripe/status", soEmpresa, (_req, res) => {
  res.json({
    ativo: stripeAtivo(),
    modo: stripeAtivo() ? modoStripe() : null,
    moeda: MOEDA_INTERNACIONAL,
    // Chave publicável (pública por natureza): habilita o checkout embutido.
    chavePublica: stripeAtivo() ? chavePublicaStripe() : null,
    planos: ORDEM_PLANOS.filter((k) => PLANOS[k]?.preco > 0).map((k) => ({
      chave: k, nome: PLANOS[k].nome,
      mensal: valorInternacionalNoCiclo(k, CICLOS.MENSAL), semestral: valorInternacionalNoCiclo(k, CICLOS.SEMESTRAL), anual: valorInternacionalNoCiclo(k, CICLOS.ANUAL),
    })),
  });
});

// Abre o checkout do Stripe e devolve a URL para a tela redirecionar.
// Não pede CPF/CNPJ: é o caminho da empresa estrangeira.
router.post("/subscription/stripe", soEmpresa, async (req, res) => {
  const { entityId, id: userId } = req.user;
  if (!stripeAtivo()) return res.status(503).json({ error: "Pagamento internacional indisponível no momento." });

  const chave = String(req.body?.plano || "").trim();
  if (!PLANOS[chave]?.preco) return res.status(400).json({ error: "Escolha um dos planos pagos." });
  const ciclo = normalizarCiclo(req.body?.ciclo);
  const doOnboarding = req.body?.onboarding === true;

  const empresa = db.prepare("SELECT * FROM companies WHERE id = ?").get(entityId);
  if (!empresa) return res.status(404).json({ error: "Empresa não encontrada" });
  const email = db.prepare("SELECT email FROM users WHERE id = ?").get(userId)?.email || null;

  // Checkout aberto antes (de qualquer gateway) deixa de valer: duas
  // assinaturas vivas seriam cobrança dobrada. O em reais é cancelado no
  // Asaas; se o Asaas não confirmar, não abrimos o em dólar.
  const pendentes = db.prepare("SELECT * FROM subscriptions WHERE companyId = ? AND status = 'pendente'").all(entityId);
  for (const p of pendentes) {
    if (p.gateway === "stripe") await encerrarCheckoutPendente(p);
    else if (p.asaasId || p.asaasAutorizacaoId) {
      if (!asaasAtivo()) return res.status(503).json({ error: "Não foi possível encerrar o checkout em reais aberto. Tente de novo em instantes." });
      try {
        if (p.asaasId) await asaas(rotaAsaasDaAssinatura(p), { method: "DELETE" });
        else await asaas(`/pix/automatic/authorizations/${p.asaasAutorizacaoId}`, { method: "DELETE" });
      } catch (e) {
        if (e.status !== 404) {
          console.warn("[stripe] cancelar checkout em reais:", e.message);
          return res.status(502).json({ error: "Não foi possível encerrar o checkout em reais aberto. Tente de novo em instantes." });
        }
      }
      db.prepare("UPDATE voucher_redemptions SET status = 'cancelado' WHERE subscriptionId = ? AND status = 'reservado'").run(p.id);
    }
    db.prepare("UPDATE subscriptions SET status = 'cancelada', atualizadoEm = ? WHERE id = ?").run(agora(), p.id);
  }

  const trialDias = PLANOS[chave]?.trial === false ? 0 : (doOnboarding ? trialDoOnboarding(entityId) : TRIAL_DIAS_PUBLICO);
  const valorBase = valorInternacionalNoCiclo(chave, ciclo);

  // Valida o voucher (se informado) e calcula o valor final em USD. Voucher
  // inválido rejeita o checkout antes de abrir sessão no Stripe. Para voucher
  // de valor fixo (em BRL), converte para o mesmo % de desconto aplicado em
  // USD — senão R$ 50 virariam US$ 50, que é bem diferente.
  let voucher = null;
  let calculo = { valorOriginal: valorBase, desconto: 0, valorFinal: valorBase };
  if (req.body?.voucher) {
    const v = validarVoucher(db, { codigo: req.body.voucher, plano: chave, companyId: entityId });
    if (!v.ok) return res.status(400).json({ error: v.error });
    voucher = v.voucher;
    if (voucher.tipo === "percentual") {
      calculo = calcularVoucher(valorBase, voucher);
    } else {
      // Valor fixo em BRL: converter para % sobre o preço em BRL e aplicar no USD.
      const { valorCobradoNoCiclo } = await import("../../shared/planos.js");
      const precoBrl = valorCobradoNoCiclo(chave, ciclo);
      const pct = precoBrl > 0 ? Math.min(1, (Number(voucher.valor) || 0) / precoBrl) : 0;
      const desconto = Math.round(valorBase * pct * 100) / 100;
      calculo = { valorOriginal: valorBase, desconto, valorFinal: Math.max(0.5, Math.round((valorBase - desconto) * 100) / 100) };
    }
  }

  const subId = uid();
  db.prepare(`INSERT INTO subscriptions (id, companyId, plano, status, valor, valorOriginal, desconto, voucherId, criadoEm, trialDias, formaPagamento, ciclo, gateway, moeda, atualizadoEm)
              VALUES (?, ?, ?, 'pendente', ?, ?, ?, ?, ?, ?, 'STRIPE', ?, 'stripe', ?, ?)`)
    .run(subId, entityId, chave, calculo.valorFinal, calculo.valorOriginal, calculo.desconto, voucher?.id || null, agora(), trialDias, ciclo, MOEDA_INTERNACIONAL, agora());

  if (voucher) {
    db.prepare(`INSERT INTO voucher_redemptions (id, voucherId, companyId, subscriptionId, valorOriginal, desconto, valorFinal, status, criadoEm) VALUES (?, ?, ?, ?, ?, ?, ?, 'reservado', ?)`)
      .run(uid(), voucher.id, entityId, subId, calculo.valorOriginal, calculo.desconto, calculo.valorFinal, agora());
  }

  try {
    const embutido = req.body?.embutido === true && !!chavePublicaStripe();
    const r = await criarCheckoutAssinatura({ empresa, email, subId, chave, ciclo, trialDias, retorno: req.body?.retorno, embutido, valorFinal: voucher ? calculo.valorFinal : null });
    res.json({ ok: true, subscriptionId: subId, url: r.url, clientSecret: r.clientSecret, chavePublica: embutido ? chavePublicaStripe() : null,
               valor: r.valor, moeda: r.moeda, trialDias, desconto: calculo.desconto, voucherAplicado: voucher?.codigo || null });
  } catch (e) {
    db.prepare("UPDATE subscriptions SET status = 'cancelada', falhaMotivo = ?, atualizadoEm = ? WHERE id = ?").run(String(e.message).slice(0, 300), agora(), subId);
    db.prepare("UPDATE voucher_redemptions SET status = 'cancelado' WHERE subscriptionId = ? AND status = 'reservado'").run(subId);
    console.error("[stripe] checkout:", e.message);
    res.status(e instanceof ErroStripe && e.status === 400 ? 400 : 502).json({ error: "Não foi possível abrir o pagamento internacional. Tente de novo." });
  }
});

// Destaque via Stripe (pagamento internacional, US$).
router.post("/destaque/stripe", soEmpresa, async (req, res) => {
  if (!stripeAtivo()) return res.status(503).json({ error: "Pagamento internacional indisponível no momento." });
  const tipo = String(req.body?.tipo || "");
  const d = DESTAQUES[tipo];
  if (!d) return res.status(400).json({ error: "Tipo de destaque inválido." });

  const empresa = db.prepare("SELECT * FROM companies WHERE id = ?").get(req.user.entityId);
  if (!empresa) return res.status(404).json({ error: "Empresa não encontrada" });
  const email = db.prepare("SELECT email FROM users WHERE id = ?").get(req.user.id)?.email || null;

  const depositId = uid();
  db.prepare(`INSERT INTO deposit_requests (id, companyId, valor, status, referencia, gateway, observacao, criadoEm)
              VALUES (?, ?, ?, 'pendente', ?, 'stripe', 'destaque', ?)`).run(depositId, req.user.entityId, d.preco, "", agora());

  try {
    const r = await criarCheckoutDestaque({ empresa, email, depositId, tipo, valor: d.preco, retorno: req.body?.retorno });
    res.json({ ok: true, depositId, url: r.url, valor: r.valor, moeda: r.moeda });
  } catch (e) {
    db.prepare("UPDATE deposit_requests SET status = 'cancelado' WHERE id = ?").run(depositId);
    console.error("[stripe] destaque:", e.message);
    res.status(e instanceof ErroStripe && e.status === 400 ? 400 : 502).json({ error: "Não foi possível abrir o pagamento internacional." });
  }
});

// Portal do Stripe: trocar cartão, ver faturas, cancelar.
router.post("/subscription/stripe/portal", soEmpresa, async (req, res) => {
  const empresa = db.prepare("SELECT * FROM companies WHERE id = ?").get(req.user.entityId);
  try {
    res.json({ url: await portalDoCliente(empresa, req.body?.retorno) });
  } catch (e) {
    console.warn("[stripe] portal:", e.message);
    res.status(e.status === 404 ? 404 : 502).json({ error: e.status === 404 ? e.message : "Não foi possível abrir o portal de pagamento." });
  }
});

export default router;
