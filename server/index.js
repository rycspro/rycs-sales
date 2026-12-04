import "dotenv/config";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import compression from "compression";
import rateLimit from "express-rate-limit";
import Anthropic from "@anthropic-ai/sdk";
import db from "./db.js";
import { authMiddleware } from "./middleware/auth.js";
import { onboardingGuard } from "./middleware/onboardingGuard.js";
import { ACOES, CAMPOS, SISTEMA_AUDITOR } from "../shared/acoes.js";
import agendaRoutes, { agendaPublica } from "./routes/agendaComercial.js";
import erpRoutes, { erpPublico } from "./routes/erp.js";
import canaisRoutes, { canaisPublico } from "./routes/canais.js";
import grupoSuporteRoutes, { grupoSuportePublico } from "./routes/grupoSuporte.js";
import authRoutes from "./routes/auth.js";
import stateRoutes from "./routes/state.js";
import sellersRoutes from "./routes/sellers.js";
import companiesRoutes from "./routes/companies.js";
import applicationsRoutes from "./routes/applications.js";
import submissionsRoutes from "./routes/submissions.js";
import withdrawalsRoutes from "./routes/withdrawals.js";
import messagesRoutes from "./routes/messages.js";
import courseRoutes from "./routes/course.js";
import notificationsRoutes from "./routes/notifications.js";
import campaignsRoutes from "./routes/campaigns.js";
import { repararOperacoesDuplicadas, ultimoReparoOperacoes, contarFuncoesDuplicadas } from "./services/reparoOperacoes.js";
import uploadsRoutes from "./routes/uploads.js";
import paymentRoutes from "./routes/payments.js";
import academyRoutes from "./routes/academy.js";
import subscriptionRoutes from "./routes/subscriptions.js";
import referralRoutes, { parceriaPublico } from "./routes/referrals.js";
import depositRoutes from "./routes/deposits.js";
import leadRoutes from "./routes/leads.js";
import qualificacaoRoutes from "./routes/qualificacao.js";
import triagemRoutes from "./routes/triagem.js";
import knowledgeRoutes from "./routes/knowledge.js";
import companyInfoRoutes from "./routes/companyInfo.js";
import companyIdentityRoutes from "./routes/companyIdentity.js";
import contactsRoutes from "./routes/contacts.js";
import reportRoutes from "./routes/reports.js";
import auditRoutes from "./routes/audit.js";
import courseRoutes2 from "./routes/courses.js";
import brainRoutes from "./routes/brain.js";
import emailAdminRoutes from "./routes/emailAdmin.js";
import whatsappAdminRoutes from "./routes/whatsappAdmin.js";
import { retomarDisparos as retomarDisparosWhatsapp } from "./services/whatsappDisparo.js";
import billingRoutes from "./routes/billing.js";
import materiaisRoutes, { materiaisPublico } from "./routes/materiais.js";
import voiceRoutes from "./routes/voice.js";
import academyEmpresaRoutes from "./routes/academyEmpresa.js";
import onboardingRoutes, { onboardingPublico } from "./routes/onboarding.js";
import { iniciarWorkerIA } from "./services/iaOnboarding.js";
import { preencherSegmentosVazios } from "./services/segmentoEmpresa.js";
import onboardingProRoutes from "./routes/onboardingProfissional.js";
import discAvaliacaoRoutes from "./routes/discAvaliacao.js";
import bigFiveAvaliacaoRoutes from "./routes/bigFiveAvaliacao.js";
import autossabotagemAvaliacaoRoutes from "./routes/autossabotagemAvaliacao.js";
import inteligenciaEmocionalAvaliacaoRoutes from "./routes/inteligenciaEmocionalAvaliacao.js";
import riasecAvaliacaoRoutes from "./routes/riasecAvaliacao.js";
import julgamentoAvaliacaoRoutes from "./routes/julgamentoAvaliacao.js";
import raciocinioLogicoAvaliacaoRoutes from "./routes/raciocinioLogicoAvaliacao.js";
import resolucaoProblemasAvaliacaoRoutes from "./routes/resolucaoProblemasAvaliacao.js";
import organizacaoAvaliacaoRoutes from "./routes/organizacaoAvaliacao.js";
import comunicacaoAvaliacaoRoutes from "./routes/comunicacaoAvaliacao.js";
import clubeRoutes from "./routes/clube.js";
import jarvasRoutes, { aquecerVozJarvas } from "./routes/jarvas.js";
import stripeRoutes, { stripePublico } from "./routes/stripe.js";
import mundpayRoutes, { mundpayPublico, protegerTrocaGateway } from "./routes/mundpay.js";
import { iniciarMundpay } from "./services/mundpay.js";
import metaRoutes, { metaPublico } from "./routes/meta.js";
import jornadaRoutes, { jornadaPublico } from "./routes/jornada.js";
import whatsappVerificacaoRoutes from "./routes/whatsappVerificacao.js";
import sequenciasEmailRoutes, { sequenciasPublico } from "./routes/sequenciasEmail.js";
import { iniciarSequenciasEmail } from "./services/sequenciasEmail.js";
import { iniciarReativacao } from "./services/reativacaoEmpresas.js";
import webhooksRoutes, { webhooksPublico } from "./routes/webhooks.js";
import evolutionRoutes, { evolutionPublico } from "./routes/evolution.js";
import googleSheetsRoutes from "./routes/googleSheets.js";
import { iniciarWorkerGoogleSheets } from "./services/googleSheets.js";
import calendarioRoutes from "./routes/calendario.js";
import pipelineVendasRoutes from "./routes/pipelineVendas.js";
import gestaoInternaRoutes, { equipePublico } from "./routes/gestaoInterna.js";
import equipeRoutes from "./routes/equipe.js";
import lojaLeadsRoutes from "./routes/lojaLeads.js";
import enriquecimentoRoutes from "./routes/enriquecimento.js";
import planosProfissionalRoutes from "./routes/planosProfissional.js";
import { iniciarWorkerMeta } from "./services/meta.js";
import { iniciarConversoesMeta } from "./services/metaConversoes.js";
import { iniciarLeadsRycs, formularioEmpresasMeta } from "./services/metaLeadsRycs.js";
import { semearCatalogo, sincronizarCursoInterativo } from "./services/academy.js";
import { garantirDadosCriticosProfissionalBeta, isBetaEnvironment, resetBetaEnvironment } from "./services/betaEnvironment.js";
// O registro dos adapters acontece no import: cada arquivo se declara na
// camada de providers. Trocar de fornecedor é trocar esta linha.
import "./services/audit/providers/anthropic.js";
import { semearPoliticasPadrao, iniciarWorker, capacidadesDisponiveis } from "./services/audit/index.js";
import { liberarRetidosPorCiclo } from "./services/financeiro.js";
import { iniciarSaquesParados } from "./routes/payments.js";
import { iniciarLiberacaoComissoesCanal } from "./services/parceriaCanal.js";
import colaboradoresRoutes from "./routes/colaboradores.js";
import { iniciarColaboradores } from "./services/colaboradores.js";

const app = express();
const PORT = process.env.PORT || 3001;

// Health check toca o banco: um container que subiu mas perdeu o /data não é
// saudável. O deploy (e o monitor) tratam != 200 como falha — então um banco
// quebrado não é promovido nem fica no ar silenciosamente.
app.get("/api/health", (_, res) => {
  // commit: carimbado na imagem no build (APP_COMMIT). Permite confirmar QUAL
  // versão está no ar sem acesso ao servidor. "desconhecido" em dev/local.
  const commit = process.env.APP_COMMIT || "desconhecido";
  try {
    db.prepare("SELECT 1").get();
    // Só contagens: confirma em produção que não há função repetida no ar.
    let operacoes = null;
    try { operacoes = { reparo: ultimoReparoOperacoes(), funcoesDuplicadas: contarFuncoesDuplicadas() }; } catch { /* informativo */ }
    res.json({ status: "ok", commit, operacoes });
  } catch (e) {
    console.error("[health] banco indisponível:", e?.message || e);
    res.status(503).json({ status: "degraded", erro: "banco", commit });
  }
});
app.get("/api/environment", (_, res) => res.json({ environment: process.env.RYCS_ENVIRONMENT === "beta" ? "beta" : "production" }));
// ID do formulário instantâneo de empresas na Página da RYCS, para ligar aos anúncios.
app.get("/api/meta/formulario-empresas", (_, res) => res.json(formularioEmpresasMeta()));
const isProd = process.env.NODE_ENV === "production";

// A ausência da chave não pode derrubar todo o backend: o motor de auditoria
// possui fallback local e a rota dedicada informa indisponibilidade.
const client = process.env.ANTHROPIC_API_KEY
  ? new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
  : null;

// --- Compression ---
app.use(compression());

// --- Security ---
app.use(helmet({ contentSecurityPolicy: false }));
app.set("trust proxy", 1);

const FRONTEND = process.env.FRONTEND_URL || "http://localhost:5173";

// Origens permitidas.
//
// O produto vive em mais de um host: a landing em rycs.pro e www.rycs.pro, o
// app em app.rycs.pro. Permitir só o FRONTEND_URL derrubava todo mundo que
// chegava pela landing — e o navegador manda Origin também em POST de mesma
// origem, então a quebra atingia login, não só chamada entre domínios.
//
// CORS_ORIGINS aceita lista separada por vírgula para acrescentar outras.
function origensPermitidas() {
  const lista = new Set([FRONTEND]);

  for (const extra of String(process.env.CORS_ORIGINS || "").split(",")) {
    const limpo = extra.trim();
    if (limpo) lista.add(limpo);
  }

  // A família do domínio: apex, www e app são o mesmo produto. Derivar aqui
  // evita depender de alguém lembrar de listar as três em toda instalação.
  try {
    const { protocol, hostname } = new URL(FRONTEND);
    const raiz = hostname.replace(/^(www|app)\./, "");
    if (raiz.includes(".")) {
      for (const h of [raiz, `www.${raiz}`, `app.${raiz}`]) lista.add(`${protocol}//${h}`);
    }
  } catch { /* FRONTEND_URL malformada: fica só com o valor bruto */ }

  return lista;
}

const PERMITIDAS = origensPermitidas();
console.log(`[cors] origens permitidas: ${[...PERMITIDAS].join(", ")}`);

app.use(cors({
  origin(origin, callback) {
    // Sem Origin é requisição que não veio de navegador — curl, webhook,
    // healthcheck. Não há o que restringir.
    if (!origin) return callback(null, true);
    if (PERMITIDAS.has(origin)) return callback(null, true);
    if (!isProd && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)) return callback(null, true);

    // Recusa NÃO é erro de servidor. Devolver `false` omite o cabeçalho e
    // deixa o navegador aplicar a política, que é o comportamento correto.
    // Lançar transformava uma decisão de política em 500 — e era isso que
    // deixava o app fora do ar para quem vinha da landing.
    console.warn(`[cors] origem recusada: ${String(origin).slice(0, 120)}`);
    callback(null, false);
  },
  credentials: true,
}));

// Os webhooks da Meta e do Stripe são assinados sobre o corpo cru; guardamos só nessas rotas.
app.use(express.json({ limit: "15mb", verify: (req, _res, buf) => { if (req.originalUrl.startsWith("/api/webhooks/meta") || req.originalUrl.startsWith("/api/webhooks/stripe") || req.originalUrl.startsWith("/api/webhooks/resend")) req.rawBody = buf; } }));
app.use(cookieParser());

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: "Muitas tentativas. Aguarde 15 minutos." },
  standardHeaders: true,
  legacyHeaders: false,
});

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  // Os avisos da Meta vêm de poucos IPs e somam as conversas de todas as
  // empresas: têm limite próprio, abaixo.
  skip: (req) => req.path === "/webhooks/meta",
  message: { error: "Limite de requisições atingido." },
  standardHeaders: true,
  legacyHeaders: false,
});

app.use("/api/auth/login", authLimiter);
app.use("/api/auth/register", authLimiter);
app.use("/api/auth/admin/login", authLimiter);
app.use("/api/auth/convite-equipe", authLimiter);
app.use("/api/auth/forgot-password", authLimiter);
app.use("/api/auth/reset-password", authLimiter);
app.use("/api/auth/change-password", authLimiter);
app.use("/api/onboarding/convites", authLimiter);
app.use("/api/parceiros/inscricao", authLimiter);
// Botão de compra das landing pages avulsas: cada clique cria uma sessão na Stripe.
app.use("/api/lp/checkout", rateLimit({ windowMs: 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false }));
app.use("/api", apiLimiter);
app.use("/api/webhooks/meta", rateLimit({ windowMs: 60 * 1000, max: 3000, standardHeaders: true, legacyHeaders: false }));
app.use("/api/webhooks/evolution", rateLimit({ windowMs: 60 * 1000, max: 1000, standardHeaders: true, legacyHeaders: false }));

// --- Routes ---
app.use("/api", authRoutes);
// Antes das rotas protegidas: o gateway chama o webhook sem cookie, e o
// authMiddleware registrado abaixo responderia 401 antes de chegar aqui.
app.use("/api", paymentRoutes);
// Consulta do convite de onboarding: quem abre o link ainda não tem conta.
app.use("/api", onboardingPublico);
app.use("/api", agendaPublica);
// Convite do grupo de suporte: aberto pelo botão do WhatsApp, sem sessão.
app.use("/api", grupoSuportePublico);
// Retorno do login do Instagram: chega sem cookie de sessão.
app.use("/api", canaisPublico);
// Retorno do login do Bling e entrada do ERP (auth = token na URL).
app.use("/api", erpPublico);
app.use("/api", equipePublico);
// Webhook e retorno do login da Meta: chegam sem cookie de sessão.
app.use("/api", metaPublico);
// Webhook do Stripe (pagamento internacional): também chega sem cookie.
app.use("/api", stripePublico);
app.use("/api", mundpayPublico);
iniciarMundpay();
// Pré-visualização assinada de materiais: o visualizador do Office busca sem cookie.
app.use("/api", materiaisPublico);
// Entrada de leads por webhook: sistemas externos chamam sem cookie (auth = token na URL).
app.use("/api", webhooksPublico);
// Webhook da Evolution API: chega sem cookie de sessão (auth = apikey no header).
app.use("/api/webhooks", evolutionPublico);
// Callback do OAuth do Google Sheets: redireciona sem cookie de sessão.
// Passos da jornada antes do cadastro (visita, formulário): visitante sem conta.
app.use("/api", jornadaPublico);
// Formulário de rycs.pro/parceiros: visitante sem conta.
app.use("/api", parceriaPublico);
// Descadastro dos e-mails de sequência: link do rodapé, sem login.
app.use("/api", sequenciasPublico);

// Bloqueia ações de escrita para empresas "livre" com onboarding incompleto.
app.use("/api", authMiddleware, protegerTrocaGateway, mundpayRoutes);
app.use("/api", authMiddleware, onboardingGuard);

app.use("/api", authMiddleware, stateRoutes);
app.use("/api", authMiddleware, sellersRoutes);
app.use("/api", authMiddleware, companiesRoutes);
app.use("/api", authMiddleware, applicationsRoutes);
app.use("/api", authMiddleware, submissionsRoutes);
app.use("/api", authMiddleware, withdrawalsRoutes);
app.use("/api", authMiddleware, messagesRoutes);
app.use("/api", authMiddleware, courseRoutes);
app.use("/api", authMiddleware, notificationsRoutes);
app.use("/api", authMiddleware, campaignsRoutes);
app.use("/api", authMiddleware, uploadsRoutes);
app.use("/api", authMiddleware, academyRoutes);
app.use("/api", authMiddleware, subscriptionRoutes);
app.use("/api", authMiddleware, referralRoutes);
app.use("/api", authMiddleware, depositRoutes);
app.use("/api", authMiddleware, leadRoutes);
app.use("/api", authMiddleware, qualificacaoRoutes);
app.use("/api", authMiddleware, triagemRoutes);
app.use("/api", authMiddleware, knowledgeRoutes);
app.use("/api", authMiddleware, companyInfoRoutes);
app.use("/api", authMiddleware, companyIdentityRoutes);
app.use("/api", authMiddleware, contactsRoutes);
app.use("/api", authMiddleware, reportRoutes);
app.use("/api", authMiddleware, auditRoutes);
app.use("/api", authMiddleware, courseRoutes2);
app.use("/api", authMiddleware, brainRoutes);
app.use("/api", authMiddleware, emailAdminRoutes);
app.use("/api", authMiddleware, jornadaRoutes);
app.use("/api", authMiddleware, whatsappVerificacaoRoutes);
app.use("/api", authMiddleware, sequenciasEmailRoutes);
app.use("/api", authMiddleware, whatsappAdminRoutes);
app.use("/api", authMiddleware, billingRoutes);
app.use("/api", authMiddleware, onboardingRoutes);
app.use("/api", authMiddleware, onboardingProRoutes);
app.use("/api", authMiddleware, discAvaliacaoRoutes);
app.use("/api", authMiddleware, bigFiveAvaliacaoRoutes);
app.use("/api", authMiddleware, autossabotagemAvaliacaoRoutes);
app.use("/api", authMiddleware, inteligenciaEmocionalAvaliacaoRoutes);
app.use("/api", authMiddleware, riasecAvaliacaoRoutes);
app.use("/api", authMiddleware, julgamentoAvaliacaoRoutes);
app.use("/api", authMiddleware, raciocinioLogicoAvaliacaoRoutes);
app.use("/api", authMiddleware, resolucaoProblemasAvaliacaoRoutes);
app.use("/api", authMiddleware, organizacaoAvaliacaoRoutes);
app.use("/api", authMiddleware, comunicacaoAvaliacaoRoutes);
app.use("/api", authMiddleware, clubeRoutes);
app.use("/api", authMiddleware, jarvasRoutes);
app.use("/api", authMiddleware, metaRoutes);
app.use("/api", authMiddleware, webhooksRoutes);
app.use("/api", authMiddleware, googleSheetsRoutes);
app.use("/api", authMiddleware, lojaLeadsRoutes);
app.use("/api", authMiddleware, enriquecimentoRoutes);
app.use("/api", authMiddleware, planosProfissionalRoutes);
app.use("/api", authMiddleware, stripeRoutes);
app.use("/api", authMiddleware, materiaisRoutes);
app.use("/api", authMiddleware, academyEmpresaRoutes);
app.use("/api", authMiddleware, colaboradoresRoutes);
app.use("/api", authMiddleware, agendaRoutes);
app.use("/api", authMiddleware, calendarioRoutes);
app.use("/api", authMiddleware, gestaoInternaRoutes);
app.use("/api", authMiddleware, pipelineVendasRoutes);
app.use("/api", authMiddleware, equipeRoutes);
app.use("/api", authMiddleware, grupoSuporteRoutes);
app.use("/api", authMiddleware, canaisRoutes);
app.use("/api", authMiddleware, evolutionRoutes);
app.use("/api", authMiddleware, erpRoutes);
app.use("/api", authMiddleware, voiceRoutes);

// --- AI Audit ---
app.post("/api/analisar", authMiddleware, async (req, res) => {
  const { tipo, prova } = req.body;

  if (!tipo || !prova || !ACOES[tipo]) {
    return res.status(400).json({ error: "tipo e prova são obrigatórios" });
  }
  if (!client) return res.status(503).json({ error: "Auditoria por IA não configurada neste ambiente" });

  const acao = ACOES[tipo];
  const linhas = acao.prova
    .map((c) => `${CAMPOS[c]?.label || c}: ${prova[c] || "(vazio)"}`)
    .join("\n");
  const mensagem = `Ação: ${acao.nome}\nRegra: ${acao.regra}\n\nDados enviados pelo vendedor:\n${linhas}`;

  try {
    const resposta = await client.messages.create({
      model: "claude-sonnet-4-6",
      max_tokens: 200,
      system: SISTEMA_AUDITOR,
      messages: [{ role: "user", content: mensagem }],
    });

    const texto = resposta.content
      .map((b) => b.text || "")
      .join("")
      .replace(/```json|```/g, "")
      .trim();

    const j = JSON.parse(texto);
    const veredito = ["aprovado", "revisao", "recusado"].includes(j.veredito)
      ? j.veredito
      : "revisao";
    const confianca = Math.max(0, Math.min(100, Math.round(Number(j.confianca) || 50)));
    const motivo = String(j.motivo || "Analisado pela IA.").slice(0, 200);

    res.json({ veredito, confianca, motivo, fonte: "ia" });
  } catch (err) {
    console.error("Erro na API Anthropic:", err.message);
    res.status(502).json({ error: "Falha ao consultar a IA", detail: err.message });
  }
});

// --- Serve frontend in production ---
// Páginas avulsas (privacidade, termos, grupo...) ficam em public/<nome>/index.html.
if (isProd) {
  const { dirname, join } = await import("path");
  const { fileURLToPath } = await import("url");
  const __dirname = dirname(fileURLToPath(import.meta.url));
  // Páginas avulsas: rotas explícitas ANTES do express.static para evitar
  // redirect 301 de diretório e garantir que nunca caiam no SPA catch-all.
  // /low e /low/ → LP standalone, sem sessão, sem React.
  const sendLP = (res) => {
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    res.sendFile(join(__dirname, "../dist/low/index.html"));
  };
  // /agencias → LP das 15 ferramentas em português (antes /low2).
  // /agency   → mesma LP em inglês.
  //
  // Velocidade: o HTML nunca fica em cache, mas os JS/CSS das páginas avulsas
  // ficam um ano no navegador. Para isso ser seguro, os links ganham ?h=<hash
  // do conteúdo do arquivo> na hora de servir (calculado uma vez por deploy):
  // mudou o arquivo, muda o link. O ?v= manual do HTML vira irrelevante.
  const { readFileSync } = await import("fs");
  const { createHash } = await import("crypto");
  const ASSET_LP = /(["'])(\/(?:agencias|agency|low)\/[\w.-]+\.(?:js|css))(?:\?v=[^"']*)?\1/g;
  const htmlLP = new Map();
  const htmlVersionado = (file) => {
    if (!htmlLP.has(file)) {
      const html = readFileSync(join(__dirname, "../dist/" + file), "utf8").replace(ASSET_LP, (m, q, caminho) => {
        try {
          const h = createHash("sha256").update(readFileSync(join(__dirname, "../dist" + caminho))).digest("hex").slice(0, 12);
          return `${q}${caminho}?h=${h}${q}`;
        } catch {
          return m;
        }
      });
      htmlLP.set(file, html);
    }
    return htmlLP.get(file);
  };
  const sendStatic = (file, extra) => (req, res) => {
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    if (extra) extra(req, res);
    let html;
    try { html = htmlVersionado(file); } catch { return res.sendFile(join(__dirname, "../dist/" + file)); }
    res.type("html").send(html);
  };
  // Em 30/11/2026, por alguns minutos, /agency respondeu 301 → /agencias. O
  // navegador guarda 301 e passa a pular direto para /agencias sem consultar o
  // servidor. Na primeira visita a /agencias o navegador recebe
  // Clear-Site-Data: "cache" (só o cache HTTP de app.rycs.pro: não mexe em
  // login, cookies nem armazenamento), o que apaga esse 301 guardado; daí em
  // diante /agency abre a versão em inglês. Uma vez por navegador (cookie), e
  // só para quem já tinha cookie do app.rycs.pro (visitou antes): o Chrome
  // segura a página enquanto limpa — mediu 6 s num navegador com cache cheio —,
  // e visitante novo vindo do anúncio não tem esse 301 guardado.
  // Temporário: pode sair depois de 31/12/2026.
  const LIMPA_301_AGENCY_ATE = Date.UTC(2026, 11, 31, 23, 59, 59);
  const COOKIE_LIMPOU_301 = "rycs_limpou301";
  const limpaRedirectAntigo = (req, res) => {
    const restante = LIMPA_301_AGENCY_ATE - Date.now();
    const jaVisitou = Object.keys(req.cookies || {}).some((c) => c !== COOKIE_LIMPOU_301);
    if (restante <= 0 || !jaVisitou || req.cookies?.[COOKIE_LIMPOU_301]) return;
    res.setHeader("Clear-Site-Data", '"cache"');
    res.cookie(COOKIE_LIMPOU_301, "1", { maxAge: restante, path: "/", sameSite: "lax", secure: req.secure, httpOnly: true });
  };
  // Endereços antigos redirecionam mantendo a query (UTMs dos anúncios).
  const redirectAgencias = (req, res) => {
    const qs = req.originalUrl.includes("?") ? req.originalUrl.slice(req.originalUrl.indexOf("?")) : "";
    res.redirect(301, "/agencias" + qs);
  };
  app.get("/low", (req, res) => sendLP(res));
  app.get("/low/", (req, res) => sendLP(res));
  app.get(["/agencias", "/agencias/"], sendStatic("agencias/index.html", limpaRedirectAntigo));
  app.get(["/agency", "/agency/"], sendStatic("agency/index.html"));
  app.get(["/low2", "/low2/"], redirectAgencias);
  // /low4 → LP do RYCS Toolkit (fonte em landings/low4, build versionado em public/low4).
  app.get(["/low4", "/low4/"], sendStatic("low4/index.html"));
  // Assets com hash no nome → cache longo (1 ano). HTML sempre sem cache.
  app.use("/assets", express.static(join(__dirname, "../dist/assets"), { maxAge: "1y", immutable: true }));
  app.use(express.static(join(__dirname, "../dist"), {
    maxAge: 0,
    setHeaders: (res, filePath) => {
      if (filePath.endsWith("index.html")) res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
      // JS/CSS das páginas avulsas pedidos com o hash do conteúdo (?h=, ver
      // htmlVersionado): podem ficar um ano no navegador.
      else if (res.req?.query?.h && /\.(js|css)$/.test(filePath)) res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      // Imagens soltas (favicon, logos): um dia.
      else if (/\.(png|jpe?g|webp|svg|ico)$/i.test(filePath)) res.setHeader("Cache-Control", "public, max-age=86400");
    },
  }));
  app.get("*", (req, res) => {
    if (req.path.startsWith("/assets/")) return res.status(404).end();
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    res.sendFile(join(__dirname, "../dist/index.html"));
  });
}

// RYCS Audit Engine: políticas padrão no primeiro boot e worker da fila.
// O worker vive no mesmo processo — adequado ao volume atual e sem adicionar
// Redis a um MVP. O contrato da fila não muda quando isso virar serviço à
// parte.
// Primeiro boot do serviço Beta recebe somente a massa sintética. O marcador
// mora no mesmo volume isolado, portanto nunca executa em bancos já usados.
if (isBetaEnvironment() && !db.prepare("SELECT 1 FROM beta_environment WHERE id = 1").get()) resetBetaEnvironment();
garantirDadosCriticosProfissionalBeta();
semearPoliticasPadrao();
semearCatalogo();
sincronizarCursoInterativo();
const capacidades = capacidadesDisponiveis();
console.log("[audit] capacidades:", Object.entries(capacidades)
  .map(([c, v]) => `${c}=${v.disponivel ? v.provider : "não configurado"}`).join(" "));

// Rede de segurança: erro não tratado vira JSON com identificador, nunca uma
// página de stack trace. O CORS que derrubava o app aparecia como um 500 mudo;
// com isto, qualquer falha futura deixa um rastro procurável no log.
app.use((err, req, res, _next) => {
  const ref = Math.random().toString(36).slice(2, 10);
  console.error(`[erro ${ref}] ${req.method} ${req.path}:`, err?.message || err);
  if (res.headersSent) return;
  res.status(err?.status || 500).json({
    error: "Falha ao processar a requisição.",
    referencia: ref,
  });
});

// Rede de segurança para erros assíncronos: o Express 4 não captura rejeição de
// Promise das rotas, e uma rejeição/exceção fora de rota derrubaria o processo
// sem rastro. Aqui elas viram log procurável. Não forçamos exit: o container tem
// restart, e matar o processo a cada erro arriscaria loop de reinício — a
// prioridade é não falhar em silêncio (mesma lógica do handler global acima).
process.on("unhandledRejection", (motivo) => {
  console.error("[unhandledRejection]", motivo?.stack || motivo);
});
process.on("uncaughtException", (err) => {
  console.error("[uncaughtException]", err?.stack || err);
});

// Aviso no boot: variável importante ausente não derruba o processo (o health
// check passaria mesmo assim), mas o recurso que depende dela só falharia quando
// um usuário o usasse. Deixar o rastro no boot evita o 500 invisível em produção.
if (isProd) {
  for (const v of ["JWT_SECRET", "ASAAS_API_KEY", "ASAAS_WEBHOOK_TOKEN", "FRONTEND_URL"]) {
    if (!process.env[v]) console.warn(`[env] ${v} não configurada — recursos que dependem dela vão falhar.`);
  }
}

// Uma vez por subida, idempotente: solta para o saldo disponível o que o ciclo
// do antigo pós-pago deixou retido em "em análise".
try {
  const ciclo = liberarRetidosPorCiclo();
  if (ciclo.liberadas) console.log(`[ciclo] ${ciclo.liberadas} tarefa(s) retidas liberadas para saque: R$ ${ciclo.valorTotal.toFixed(2)}`);
} catch (e) { console.error("[ciclo] falha ao liberar valores retidos:", e.message); }

// Uma vez por subida, idempotente: empresas sem segmento ganham o segmento
// deduzido do próprio cadastro, em vez de "Segmento não informado".
try {
  const segs = preencherSegmentosVazios();
  if (segs.length) console.log(`[segmento] ${segs.length} empresa(s) com segmento preenchido automaticamente`);
} catch (e) { console.error("[segmento] falha ao preencher segmentos:", e.message); }

// Operações duplicadas por publicações antigas: consolida antes de atender.
try {
  const r = repararOperacoesDuplicadas();
  if (r.operacoesCriadas || r.duplicadasCanceladas || r.titulosAjustados || r.erros.length) console.log("[reparo-operacoes]", JSON.stringify(r));
} catch (e) { console.error("[reparo-operacoes] falhou:", e.message); }
// Roda de novo a cada 10 min: nenhuma função repetida fica no ar até o próximo deploy.
setInterval(() => { try { if (contarFuncoesDuplicadas() > 0) repararOperacoesDuplicadas(); } catch (e) { console.error("[reparo-operacoes]", e.message); } }, 10 * 60 * 1000).unref?.();

app.listen(PORT, () => {
  console.log(`RYCS API rodando em http://localhost:${PORT} [${isProd ? "PRODUÇÃO" : "DEV"}]`);
  iniciarWorker();
  iniciarWorkerIA();
  iniciarWorkerMeta();
  iniciarConversoesMeta();
  iniciarLeadsRycs();
  iniciarSequenciasEmail();
  iniciarSaquesParados();
  iniciarLiberacaoComissoesCanal();
  iniciarColaboradores();
  iniciarReativacao();
  iniciarWorkerGoogleSheets();
  retomarDisparosWhatsapp();
  // Frases fixas do Rico gravadas uma vez no disco (não roda nos testes,
  // que usam um ElevenLabs falso e contam as chamadas).
  if (process.env.NODE_ENV !== "test") aquecerVozJarvas().catch((e) => console.warn("[jarvas] aquecimento:", e.message));
});
