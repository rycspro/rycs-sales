import { isIP } from "node:net";
import { Router } from "express";
import { randomBytes, createHash } from "crypto";
import db, { uid, agora } from "../db.js";
import { notificar } from "./notifications.js";
import { asaas, asaasAtivo, AsaasError, garantirCliente, rotaAsaasDaAssinatura, cobrancasDaAssinaturaAsaas } from "../services/asaas.js";
import { cancelarAssinaturaStripe, encerrarCheckoutPendente } from "../services/stripe.js";
import { acessoDaEmpresa, primeiraCobranca, primeiroDebitoPixAutomatico } from "../../shared/assinatura.js";
import { PLANOS, ORDEM_PLANOS, planoDe, TAXA_ATIVACAO_PIX_AUTOMATICO, CICLOS, valorCobradoNoCiclo, normalizarCiclo, mesesDoCiclo, precoCheioNoCiclo, PROPOSTA_VALIDADE_DIAS, FORMAS_PROPOSTA, formasAceitasNaProposta, normalizarParcelas } from "../../shared/planos.js";
import { emailComprovantePagamento } from "../services/email.js";

// Mapa do ciclo RYCS para o ciclo cobrado pelo Asaas, e rótulo em português.
const CICLO_ASAAS = { MENSAL: "MONTHLY", SEMESTRAL: "SEMIANNUALLY", ANUAL: "YEARLY" };
const CICLO_LABEL = { MENSAL: "mensal", SEMESTRAL: "semestral", ANUAL: "anual" };
import { calcularVoucher, normalizarVoucher, validarVoucher } from "../services/vouchers.js";
import { qualificarIndicacao } from "../services/indicacoes.js";
import { aoPagarPlano } from "../services/grupoSuporte.js";
import { trialDoOnboarding, concluir as concluirEtapaOnboarding } from "../services/onboarding.js";
import { normalizarDocumento } from "../../shared/onboarding.js";
import { TRIAL_SECRETO_DIAS, TRIAL_LINK_VALIDADE_DIAS, podeConcederTrialSecreto, podeResgatarConvite, estadoDoConvite, MOTIVOS_CONVITE } from "../../shared/trialSecreto.js";

const router = Router();
const creditosEmCurso = new Set();

router.get("/plans", (_req, res) => {
  res.json(ORDEM_PLANOS.map((k) => ({ chave: k, ...PLANOS[k] })));
});

router.get("/vouchers/history", (req, res) => {
  if (req.user.role !== "empresa") return res.status(403).json({ error: "Apenas empresas" });
  const rows = db.prepare(
    "SELECT v.codigo, v.tipo, v.valor, MAX(r.criadoEm) AS criadoEm FROM voucher_redemptions r JOIN vouchers v ON v.id = r.voucherId WHERE r.companyId = ? GROUP BY v.id ORDER BY criadoEm DESC"
  ).all(req.user.entityId);
  res.json(rows);
});

router.get("/vouchers/validate", (req, res) => {
  if (req.user.role !== "empresa") return res.status(403).json({ error:"Apenas empresas" });
  const plano = String(req.query.plano || ""), base = PLANOS[plano];
  if (!base || !base.preco) return res.status(400).json({ error:"Plano inválido" });
  const ciclo = normalizarCiclo(req.query.ciclo);
  const valorBase = valorCobradoNoCiclo(plano, ciclo);
  const validacao = validarVoucher(db,{codigo:req.query.codigo,plano,companyId:req.user.entityId});
  if (!validacao.ok) return res.status(422).json({ error:validacao.error });
  res.json({ ok:true, codigo:validacao.voucher.codigo, tipo:validacao.voucher.tipo, valor:validacao.voucher.valor, ...calcularVoucher(valorBase,validacao.voucher) });
});

router.post("/vouchers", (req, res) => {
  if (req.user.role !== "admin") return res.status(403).json({ error:"Apenas a plataforma" });
  const codigo=normalizarVoucher(req.body?.codigo), tipo=req.body?.tipo, valor=Number(req.body?.valor);
  if(!codigo||!["fixo","percentual"].includes(tipo)||!valor||valor<0) return res.status(400).json({error:"Código, tipo e valor válidos são obrigatórios"});
  if(tipo==="percentual"&&valor>100) return res.status(400).json({error:"Percentual máximo de 100%"});
  try{const id=uid();db.prepare(`INSERT INTO vouchers (id,codigo,tipo,valor,validadeEm,limiteTotal,limitePorEmpresa,planos,status,criadoEm) VALUES (?,?,?,?,?,?,?,?,?,?)`).run(id,codigo,tipo,valor,req.body.validadeEm||null,Number(req.body.limiteTotal)||0,Number(req.body.limitePorEmpresa)||1,JSON.stringify(req.body.planos||[]),req.body.status||"ativo",agora());res.json({id,codigo});}catch{return res.status(409).json({error:"Código já existe"});}
});

// Lista de vouchers (admin), com contagem de usos efetivos.
router.get("/admin/vouchers", (req, res) => {
  if (req.user.role !== "admin") return res.status(403).json({ error: "Apenas a plataforma" });
  const vouchers = db.prepare("SELECT * FROM vouchers ORDER BY criadoEm DESC").all();
  const linhas = vouchers.map((v) => {
    const usos = db.prepare("SELECT COUNT(*) n FROM voucher_redemptions WHERE voucherId = ? AND status IN ('reservado','confirmado')").get(v.id).n;
    let planos = []; try { planos = JSON.parse(v.planos || "[]"); } catch {}
    return { ...v, planos, usos };
  });
  res.json({ vouchers: linhas });
});

// Atualizar voucher (status, limites). limiteTotal=0 e limitePorEmpresa=0 = ilimitado.
router.patch("/vouchers/:id", (req, res) => {
  if (req.user.role !== "admin") return res.status(403).json({ error: "Apenas a plataforma" });
  const voucher = db.prepare("SELECT * FROM vouchers WHERE id = ?").get(req.params.id);
  if (!voucher) return res.status(404).json({ error: "Voucher não encontrado" });
  const campos = [];
  const vals = [];
  if (req.body?.status === "ativo" || req.body?.status === "inativo") { campos.push("status = ?"); vals.push(req.body.status); }
  if (req.body?.limiteTotal !== undefined) { campos.push("limiteTotal = ?"); vals.push(Number(req.body.limiteTotal) || 0); }
  if (req.body?.limitePorEmpresa !== undefined) { campos.push("limitePorEmpresa = ?"); vals.push(Number(req.body.limitePorEmpresa) || 0); }
  if (!campos.length) return res.status(400).json({ error: "Nenhum campo para atualizar" });
  vals.push(req.params.id);
  db.prepare(`UPDATE vouchers SET ${campos.join(", ")} WHERE id = ?`).run(...vals);
  res.json({ ok: true });
});

// Excluir um voucher — só quando nunca foi resgatado (preserva auditoria).
router.delete("/vouchers/:id", (req, res) => {
  if (req.user.role !== "admin") return res.status(403).json({ error: "Apenas a plataforma" });
  const usos = db.prepare("SELECT COUNT(*) n FROM voucher_redemptions WHERE voucherId = ?").get(req.params.id).n;
  if (usos > 0) return res.status(409).json({ error: "Voucher já utilizado — inative em vez de excluir." });
  db.prepare("DELETE FROM vouchers WHERE id = ?").run(req.params.id);
  res.json({ ok: true });
});

const TRIAL_DIAS_PUBLICO = 5;

// O estado de acesso da empresa. A tela pergunta aqui em vez de decidir
// sozinha — duas decisões separadas produziriam o caso em que a tela libera e
// a API recusa.
// Visão da plataforma: toda empresa e o estado da cobrança dela.
//
// Inclui quem nunca assinou. Listar só quem tem assinatura esconderia
// exatamente o grupo que a operação precisa ver — as empresas usando a
// plataforma sem pagar.
router.get("/admin/subscriptions", (req, res) => {
  if (req.user.role !== "admin") return res.status(403).json({ error: "Apenas a plataforma" });

  const empresas = db.prepare("SELECT id, nome, assinatura, tipoEmpresa, criadoEm FROM companies ORDER BY nome").all();
  const assinaturas = db.prepare(
    "SELECT * FROM subscriptions WHERE status != 'cancelada' ORDER BY criadoEm DESC"
  ).all();
  const trialsUsados = new Set(db.prepare(
    "SELECT DISTINCT companyId FROM subscriptions WHERE trialDias > 0"
  ).all().map((s) => s.companyId));
  const porEmpresa = new Map();
  for (const a of assinaturas) if (!porEmpresa.has(a.companyId)) porEmpresa.set(a.companyId, a);

  const linhas = empresas.map((e) => {
    const assinatura = porEmpresa.get(e.id) || null;
    const acesso = acessoDaEmpresa({ empresa: e, assinatura });
    return {
      companyId: e.id,
      empresa: e.nome,
      plano: acesso.plano ? planoDe(acesso.plano).nome : null,
      planoChave: acesso.plano || null,
      valor: assinatura?.valor ?? (acesso.plano ? planoDe(acesso.plano).preco : null),
      estado: acesso.estado,
      liberado: acesso.liberado,
      proximaCobranca: assinatura?.proximaCobranca || assinatura?.trialFim || null,
      trialFim: assinatura?.trialFim || null,
      formaPagamento: assinatura?.formaPagamento || null,
      cartaoFinal: assinatura?.cartaoFinal || null,
      falhaMotivo: assinatura?.falhaMotivo || null,
      trialUsado: trialsUsados.has(e.id),
      trialElegivel: podeConcederTrialSecreto({
        estadoAtual: acesso.estado,
        jaUsouTrial: trialsUsados.has(e.id),
      }).ok,
      desde: e.criadoEm,
    };
  });

  const resumo = linhas.reduce((acc, l) => ({ ...acc, [l.estado]: (acc[l.estado] || 0) + 1 }), {});
  res.json({ linhas, resumo, total: linhas.length });
});

// Receita recorrente do dashboard. Conta só quem paga de fato: assinatura de
// empresa com status 'ativa' (trial, pendente, inadimplente e premium/isenção
// sem cobrança ficam de fora) e plano Pro/Premium de profissional ativo e
// cobrado pelo gateway (concessões do admin e migrações não são receita).
// `valor` é o total do ciclo; o MRR divide pelos meses do ciclo.
router.get("/admin/receita-recorrente", (req, res) => {
  if (req.user.role !== "admin") return res.status(403).json({ error: "Apenas a plataforma" });

  const mensal = (valor, ciclo) => (Number(valor) || 0) / mesesDoCiclo(normalizarCiclo(ciclo));
  const somarMoeda = (acc, moeda, v) => { const m = String(moeda || "BRL").toUpperCase(); acc[m] = (acc[m] || 0) + v; };

  const empresasSubs = db.prepare(
    "SELECT companyId, valor, ciclo, moeda FROM subscriptions WHERE status = 'ativa' AND valor > 0 ORDER BY criadoEm DESC"
  ).all();
  const porEmpresa = new Map();
  for (const s of empresasSubs) if (!porEmpresa.has(s.companyId)) porEmpresa.set(s.companyId, s);
  const mrrEmpresas = {};
  for (const s of porEmpresa.values()) somarMoeda(mrrEmpresas, s.moeda, mensal(s.valor, s.ciclo));

  const profSubs = db.prepare(`
    SELECT sellerId, valor, ciclo FROM assinaturas_profissional
    WHERE status = 'ativa' AND origem NOT IN ('admin', 'migracao') AND valor > 0 AND pagoAte > ?
    ORDER BY criadoEm DESC
  `).all(agora());
  const porProfissional = new Map();
  for (const s of profSubs) if (!porProfissional.has(s.sellerId)) porProfissional.set(s.sellerId, s);
  const mrrProfissionais = {};
  for (const s of porProfissional.values()) somarMoeda(mrrProfissionais, "BRL", mensal(s.valor, s.ciclo));

  const arred = (n) => Math.round((n || 0) * 100) / 100;
  const mrrBrl = (mrrEmpresas.BRL || 0) + (mrrProfissionais.BRL || 0);
  const outrasMoedas = Object.fromEntries(
    Object.entries(mrrEmpresas).filter(([m]) => m !== "BRL").map(([m, v]) => [m, arred(v)])
  );

  res.json({
    mrr: arred(mrrBrl),
    arr: arred(mrrBrl * 12),
    outrasMoedas,
    assinantesPagos: porEmpresa.size + porProfissional.size,
    empresas: { pagantes: porEmpresa.size, mrr: arred(mrrEmpresas.BRL) },
    profissionais: { pagantes: porProfissional.size, mrr: arred(mrrProfissionais.BRL) },
  });
});

router.get("/admin/cancellations", (req, res) => {
  if (req.user.role !== "admin") return res.status(403).json({ error: "Apenas a plataforma" });
  const rows = db.prepare(`
    SELECT s.id, s.companyId, c.nome AS empresa, s.plano, s.motivoCancelamento, s.canceladoEm, s.valor, s.formaPagamento
    FROM subscriptions s
    LEFT JOIN companies c ON c.id = s.companyId
    WHERE s.status = 'cancelada' AND s.motivoCancelamento IS NOT NULL AND s.motivoCancelamento != ''
    ORDER BY s.canceladoEm DESC
    LIMIT 100
  `).all();
  res.json({ cancelamentos: rows });
});

router.get("/subscription/access", (req, res) => {
  const { role, entityId } = req.user;
  if (role !== "empresa") return res.json({ liberado: true, estado: "ativa" });

  const billing = db.prepare("SELECT billing_status, access_status FROM company_billing WHERE companyId = ?").get(entityId);

  // Bloqueio administrativo vem antes de tudo — inclusive de isenção e de
  // premium. É a decisão deliberada de um humano sobre um caso concreto, e
  // deixá-la depois da isenção criava o estado em que o admin bloqueia a
  // empresa, a tela continua liberada, e ninguém entende por quê.
  if (billing?.access_status === "bloqueado") {
    return res.json({ liberado: false, estado: "inadimplente", plano: null, titulo: "Acesso suspenso", mensagem: "Entre em contato com a RYCS para regularizar seu acesso.", acao: null, assinatura: null, trialDisponivel: TRIAL_DIAS_PUBLICO });
  }

  // Isenção de mensalidade concedida pelo admin sobrepõe o status de
  // assinatura: a empresa tem acesso completo sem precisar de cobrança.
  if (billing?.billing_status === "isenta") {
    return res.json({ liberado: true, estado: "ativa", plano: "pro", titulo: "", mensagem: "", acao: null, assinatura: null, trialDisponivel: TRIAL_DIAS_PUBLICO });
  }

  const empresa = db.prepare("SELECT assinatura, tipoEmpresa FROM companies WHERE id = ?").get(entityId);
  const assinatura = db.prepare(
    "SELECT * FROM subscriptions WHERE companyId = ? AND status != 'cancelada' ORDER BY criadoEm DESC LIMIT 1"
  ).get(entityId);

  res.json({ ...acessoDaEmpresa({ empresa, assinatura }), assinatura: assinatura || null, trialDisponivel: TRIAL_DIAS_PUBLICO });
});

// Concessão interna, deliberada e rastreável de sete dias. Não chama o Asaas,
// não usa cartão e não é exposta à empresa no checkout público.
// ---------------------------------------------------------------------------
// Convites de trial por link
//
// O token só existe em claro uma vez: na resposta que cria o convite. O banco
// guarda o hash. Se alguém copiar a tabela inteira, não sai um trial de lá.
const hashDoToken = (t) => createHash("sha256").update(String(t)).digest("hex");

router.post("/admin/trial-links", (req, res) => {
  if (req.user.role !== "admin") return res.status(403).json({ error: "Apenas a plataforma" });

  const dias = Math.max(1, Math.min(90, Number(req.body?.dias) || TRIAL_SECRETO_DIAS));
  const plano = String(req.body?.plano || "").trim();
  if (plano && !PLANOS[plano]?.preco) return res.status(400).json({ error: "Plano inválido." });

  const token = randomBytes(32).toString("hex");
  const id = uid();
  const criadoEm = agora();
  const expiraEm = criadoEm + TRIAL_LINK_VALIDADE_DIAS * 86400000;

  db.prepare(`INSERT INTO trial_links (id, tokenHash, dias, plano, criadoPor, criadoEm, expiraEm, observacao)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, hashDoToken(token), dias, plano, req.user.id, criadoEm, expiraEm, String(req.body?.observacao || "").slice(0, 200));

  console.log(`[trial] convite gerado por ${req.user.id} — ${dias} dias${plano ? `, plano ${plano}` : ", qualquer plano"}`);

  const base = String(process.env.FRONTEND_URL || "").replace(/\/$/, "");
  res.status(201).json({
    id, dias, plano: plano || null, expiraEm,
    // Mostrado uma vez só. Não há como recuperá-lo depois, por desenho.
    token,
    url: `${base}/trial/${token}`,
    aviso: "Copie agora: este link não pode ser exibido de novo.",
  });
});

// Lista os convites para a operação acompanhar. Sem token nenhum — só o
// estado, para não transformar a tela do admin em fonte de links ativos.
router.get("/admin/trial-links", (req, res) => {
  if (req.user.role !== "admin") return res.status(403).json({ error: "Apenas a plataforma" });

  const links = db.prepare("SELECT * FROM trial_links ORDER BY criadoEm DESC LIMIT 100").all().map((l) => {
    const empresa = l.usadoPor ? db.prepare("SELECT nome FROM companies WHERE id = ?").get(l.usadoPor) : null;
    const estado = estadoDoConvite(l);
    return {
      id: l.id, dias: l.dias, plano: l.plano || null,
      criadoEm: l.criadoEm, expiraEm: l.expiraEm,
      usadoEm: l.usadoEm, usadoPor: empresa?.nome || null,
      estado: l.usadoEm ? "usado" : estado.ok ? "disponivel" : "expirado",
    };
  });
  res.json({ links });
});

// Consulta pública do convite. Diz se serve, sem consumir e sem revelar nada
// além do necessário para a tela se desenhar.
router.get("/trial/:token", (req, res) => {
  const link = db.prepare("SELECT * FROM trial_links WHERE tokenHash = ?").get(hashDoToken(req.params.token));
  const estado = estadoDoConvite(link);
  if (!estado.ok) return res.status(404).json({ ok: false, motivo: estado.motivo, error: MOTIVOS_CONVITE[estado.motivo] });
  res.json({ ok: true, dias: link.dias, plano: link.plano || null, expiraEm: link.expiraEm });
});

// Resgate. A empresa logada troca o convite por sete dias no plano que ela
// escolher — sem checkout, sem cartão e sem passar pelo Asaas.
router.post("/trial/:token/resgatar", (req, res) => {
  const { role, entityId } = req.user;
  if (role !== "empresa") return res.status(403).json({ error: "Apenas empresas podem resgatar um convite." });

  const link = db.prepare("SELECT * FROM trial_links WHERE tokenHash = ?").get(hashDoToken(req.params.token));

  const empresa = db.prepare("SELECT id, assinatura FROM companies WHERE id = ?").get(entityId);
  if (!empresa) return res.status(404).json({ error: "Empresa não encontrada." });

  const atual = db.prepare(
    "SELECT * FROM subscriptions WHERE companyId = ? AND status != 'cancelada' ORDER BY criadoEm DESC LIMIT 1"
  ).get(entityId);
  const acesso = acessoDaEmpresa({ empresa, assinatura: atual || null });
  const jaUsouTrial = !!db.prepare("SELECT 1 FROM subscriptions WHERE companyId = ? AND trialDias > 0 LIMIT 1").get(entityId);

  const permissao = podeResgatarConvite({ link, estadoAtual: acesso.estado, jaUsouTrial });
  if (!permissao.ok) return res.status(409).json({ error: permissao.erro, motivo: permissao.motivo });

  // O convite pode fixar o plano; quando não fixa, a empresa escolhe qualquer
  // um dos pagos. Plano inválido não vira trial silenciosamente.
  const plano = link.plano || String(req.body?.plano || "").trim();
  if (!PLANOS[plano]?.preco) return res.status(400).json({ error: "Escolha um plano para ativar o período gratuito." });

  const inicio = agora();
  const trialFim = inicio + link.dias * 86400000;
  const subId = uid();

  let consumido = false;
  db.transaction(() => {
    // Marcar o uso e criar a assinatura na MESMA transação, com a condição
    // usadoEm IS NULL, é o que torna o uso único de verdade: dois resgates
    // simultâneos do mesmo link, só um passa.
    const marca = db.prepare(
      "UPDATE trial_links SET usadoPor = ?, usadoEm = ?, subscriptionId = ? WHERE id = ? AND usadoEm IS NULL"
    ).run(entityId, inicio, subId, link.id);
    if (marca.changes === 0) return;
    consumido = true;

    db.prepare(`INSERT INTO subscriptions
      (id, companyId, plano, status, valor, valorOriginal, inicio, proximaCobranca, trialFim, trialDias, trialOrigem, formaPagamento, criadoEm, atualizadoEm)
      VALUES (?, ?, ?, 'trial', ?, ?, ?, ?, ?, ?, 'convite_link', 'ADMIN_TRIAL', ?, ?)`)
      .run(subId, entityId, plano, PLANOS[plano].preco, PLANOS[plano].preco,
           inicio, trialFim, trialFim, link.dias, inicio, inicio);
    db.prepare("UPDATE companies SET assinatura = ? WHERE id = ?").run(plano, entityId);
  })();

  if (!consumido) return res.status(409).json({ error: MOTIVOS_CONVITE.usado, motivo: "usado" });

  const user = db.prepare("SELECT id FROM users WHERE entityId = ? AND role = 'empresa'").get(entityId);
  if (user) {
    notificar(user.id, "assinatura", "Período gratuito liberado",
      `Seu acesso ao plano ${planoDe(plano).nome} está liberado até ${new Date(trialFim).toLocaleDateString("pt-BR")}. ` +
      "Depois dessa data será necessário contratar um plano para continuar.");
  }
  console.log(`[trial] convite resgatado pela empresa ${entityId} — plano ${plano}, até ${new Date(trialFim).toISOString()}`);

  res.status(201).json({ ok: true, plano, dias: link.dias, trialFim, subscriptionId: subId });
});

router.post("/admin/subscriptions/:companyId/secret-trial", (req, res) => {
  if (req.user.role !== "admin") return res.status(403).json({ error: "Apenas a plataforma" });

  const companyId = String(req.params.companyId || "");
  const plano = String(req.body?.plano || "").trim();
  if (!PLANOS[plano]?.preco) return res.status(400).json({ error: "Selecione um plano pago válido." });

  const empresa = db.prepare("SELECT id, assinatura FROM companies WHERE id = ?").get(companyId);
  if (!empresa) return res.status(404).json({ error: "Empresa não encontrada." });

  const atual = db.prepare(
    "SELECT * FROM subscriptions WHERE companyId = ? AND status != 'cancelada' ORDER BY criadoEm DESC LIMIT 1"
  ).get(companyId);
  const acesso = acessoDaEmpresa({ empresa, assinatura: atual || null });
  const jaUsouTrial = !!db.prepare(
    "SELECT 1 FROM subscriptions WHERE companyId = ? AND trialDias > 0 LIMIT 1"
  ).get(companyId);
  const elegibilidade = podeConcederTrialSecreto({ estadoAtual: acesso.estado, jaUsouTrial });
  if (!elegibilidade.ok) return res.status(409).json({ error: elegibilidade.erro });

  const inicio = agora();
  const trialFim = inicio + TRIAL_SECRETO_DIAS * 86400000;
  const subId = uid();

  db.transaction(() => {
    db.prepare(`INSERT INTO subscriptions
      (id, companyId, plano, status, valor, valorOriginal, inicio, proximaCobranca, trialFim, trialDias, trialOrigem, formaPagamento, criadoEm, atualizadoEm)
      VALUES (?, ?, ?, 'trial', ?, ?, ?, ?, ?, ?, 'admin_secreto', 'ADMIN_TRIAL', ?, ?)`)
      .run(subId, companyId, plano, PLANOS[plano].preco, PLANOS[plano].preco,
        inicio, trialFim, trialFim, TRIAL_SECRETO_DIAS, inicio, inicio);
    db.prepare("UPDATE companies SET assinatura = ? WHERE id = ?").run(plano, companyId);
  })();

  const user = db.prepare("SELECT id FROM users WHERE entityId = ? AND role = 'empresa'").get(companyId);
  if (user) {
    notificar(user.id, "assinatura", "Período de acesso liberado",
      `Seu acesso ao plano ${planoDe(plano).nome} está liberado até ${new Date(trialFim).toLocaleDateString("pt-BR")}.`);
  }

  res.status(201).json({
    ok: true,
    subscriptionId: subId,
    plano,
    status: "trial",
    trialDias: TRIAL_SECRETO_DIAS,
    trialFim,
  });
});

// ---------------------------------------------------------------------------
// Propostas Enterprise
//
// O admin combina com uma empresa o plano-base, o ciclo, o valor e as
// condições (nicho, território, metas) e gera um link. A empresa abre o link
// logada, lê tudo, marca "li e aceito" e paga com Pix. O que nasce é uma
// assinatura comum do plano-base, com o valor da proposta: ativação pelo
// webhook, renovação e cancelamento seguem o caminho de qualquer assinatura.

// Mínimo cobrável no Asaas, o mesmo do checkout (MINIMO_ASAAS lá embaixo).
const MINIMO_PROPOSTA = 6;
const PLANOS_BASE_PROPOSTA = ORDEM_PLANOS.filter((k) => PLANOS[k]?.preco > 0);
const arred2 = (n) => Math.round(Number(n) * 100) / 100;

// O que a empresa aceitou, num hash: se alguém mexer na linha depois, dá
// para provar que não foi aquilo que ela leu.
const hashDaProposta = (p) => createHash("sha256")
  .update(JSON.stringify([p.planoBase, p.ciclo, p.valorFinal, p.nicho, p.territorio, p.condicoes]))
  .digest("hex");

// Paga = alguma assinatura dela já ativou (inicio só é gravado na ativação,
// porque proposta não tem trial). Depois de paga o link não serve mais.
function estadoDaProposta(p) {
  if (!p) return "inexistente";
  if (p.status === "cancelada") return "cancelada";
  if (db.prepare("SELECT 1 FROM subscriptions WHERE propostaId = ? AND inicio IS NOT NULL LIMIT 1").get(p.id)) return "paga";
  if (p.expiraEm < agora()) return "expirada";
  if (db.prepare("SELECT 1 FROM subscriptions WHERE propostaId = ? AND status = 'pendente' LIMIT 1").get(p.id)) return "aguardando_pagamento";
  return p.aceitoEm ? "aceita" : "aberta";
}

const ERROS_PROPOSTA = {
  inexistente: [404, "Proposta não encontrada. Confira o link com o time RYCS."],
  cancelada: [410, "Esta proposta foi cancelada. Fale com o time RYCS."],
  paga: [410, "Esta proposta já foi paga."],
  expirada: [410, "Esta proposta expirou. Peça um novo link ao time RYCS."],
};

function propostaUtilizavel(token, companyId) {
  const p = token ? db.prepare("SELECT * FROM propostas_plano WHERE tokenHash = ?").get(hashDoToken(token)) : null;
  const estado = estadoDaProposta(p);
  if (ERROS_PROPOSTA[estado]) {
    const [status, error] = ERROS_PROPOSTA[estado];
    return { ok: false, status, error };
  }
  if (p.companyId && p.companyId !== companyId)
    return { ok: false, status: 403, error: "Esta proposta foi feita para outra empresa." };
  return { ok: true, proposta: p, estado };
}

// Lê e confere os dados da proposta (criação e edição usam a mesma regra).
function lerDadosProposta(b = {}) {
  const dados = {
    cliente: String(b.cliente || "").trim().slice(0, 120),
    planoBase: String(b.planoBase || "").trim(),
    ciclo: normalizarCiclo(b.ciclo),
    valorFinal: arred2(b.valorFinal),
    nicho: String(b.nicho || "").trim().slice(0, 120),
    territorio: String(b.territorio || "").trim().slice(0, 120),
    condicoes: String(b.condicoes || "").trim().slice(0, 6000),
    companyId: String(b.companyId || "").trim() || null,
    dias: Math.max(1, Math.min(90, Number(b.validadeDias) || PROPOSTA_VALIDADE_DIAS)),
    formaPagamento: String(b.formaPagamento || "PIX").toUpperCase(),
    parcelas: normalizarParcelas(b.parcelas),
  };
  if (!dados.cliente) return { erro: [400, "Informe o nome do cliente."] };
  if (!PLANOS_BASE_PROPOSTA.includes(dados.planoBase)) return { erro: [400, "Escolha o plano-base da proposta."] };
  if (!Number.isFinite(dados.valorFinal) || dados.valorFinal < MINIMO_PROPOSTA)
    return { erro: [400, `O valor da proposta precisa ser de pelo menos R$ ${MINIMO_PROPOSTA},00.`] };
  if (!dados.condicoes) return { erro: [400, "Escreva as condições da proposta."] };
  if (!FORMAS_PROPOSTA[dados.formaPagamento]) return { erro: [400, "Escolha a forma de pagamento: Pix, cartão ou as duas."] };
  // Parcelar só existe no cartão.
  if (dados.formaPagamento === "PIX") dados.parcelas = 1;
  if (dados.companyId && !db.prepare("SELECT 1 FROM companies WHERE id = ?").get(dados.companyId))
    return { erro: [404, "Empresa não encontrada."] };
  dados.valorOriginal = precoCheioNoCiclo(dados.planoBase, dados.ciclo);
  return { dados };
}

// Cobranças geradas e ainda não pagas de uma proposta são canceladas no
// gateway antes de a proposta mudar ou fechar — senão o Pix ou o cartão antigo
// ativaria o plano com o valor velho. Falso se o gateway não confirmou.
async function cancelarCobrancasDaProposta(propostaId) {
  const pendentes = db.prepare("SELECT * FROM subscriptions WHERE propostaId = ? AND status = 'pendente'").all(propostaId);
  for (const sub of pendentes) {
    if (sub.asaasId && asaasAtivo()) {
      try { await asaas(rotaAsaasDaAssinatura(sub), { method: "DELETE" }); }
      catch (e) { if (e.status !== 404) return false; }
    }
  }
  db.prepare("UPDATE subscriptions SET status = 'cancelada', atualizadoEm = ? WHERE propostaId = ? AND status = 'pendente'").run(agora(), propostaId);
  return true;
}

router.post("/admin/propostas", (req, res) => {
  if (req.user.role !== "admin") return res.status(403).json({ error: "Apenas a plataforma" });
  const { erro, dados: d } = lerDadosProposta(req.body);
  if (erro) return res.status(erro[0]).json({ error: erro[1] });

  const token = randomBytes(32).toString("hex");
  const id = uid();
  const criadoEm = agora();
  const expiraEm = criadoEm + d.dias * 86400000;

  db.prepare(`INSERT INTO propostas_plano
    (id, tokenHash, cliente, companyId, planoBase, ciclo, valorOriginal, valorFinal, nicho, territorio, condicoes, formaPagamento, parcelas, status, criadoPor, criadoEm, expiraEm)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'aberta', ?, ?, ?)`)
    .run(id, hashDoToken(token), d.cliente, d.companyId, d.planoBase, d.ciclo, d.valorOriginal, d.valorFinal, d.nicho, d.territorio, d.condicoes, d.formaPagamento, d.parcelas, req.user.id, criadoEm, expiraEm);

  console.log(`[proposta] criada por ${req.user.id} — ${d.cliente}, ${d.planoBase} ${d.ciclo}, R$ ${d.valorFinal}`);

  const base = String(process.env.FRONTEND_URL || "").replace(/\/$/, "");
  res.status(201).json({
    id, cliente: d.cliente, planoBase: d.planoBase, ciclo: d.ciclo, valorOriginal: d.valorOriginal,
    valorFinal: d.valorFinal, formaPagamento: d.formaPagamento, parcelas: d.parcelas, expiraEm,
    // Mostrado uma vez só, como o convite de trial.
    url: `${base}/proposta/${token}`,
    aviso: "Copie agora: este link não pode ser exibido de novo.",
  });
});

// Editar mantém o mesmo link. Enquanto não for paga, tudo pode mudar. Se mudou
// o que a empresa aceita (plano, ciclo, valor, nicho, território, condições)
// ou a empresa da proposta, o aceite anterior deixa de valer: ela lê e aceita
// de novo. Cobrança já gerada com os dados antigos é cancelada no gateway.
router.put("/admin/propostas/:id", async (req, res) => {
  if (req.user.role !== "admin") return res.status(403).json({ error: "Apenas a plataforma" });
  const p = db.prepare("SELECT * FROM propostas_plano WHERE id = ?").get(req.params.id);
  const estado = estadoDaProposta(p);
  if (estado === "inexistente") return res.status(404).json({ error: "Proposta não encontrada." });
  if (estado === "paga") return res.status(409).json({ error: "Esta proposta já foi paga e não pode mais ser editada." });
  if (estado === "cancelada") return res.status(409).json({ error: "Esta proposta foi cancelada. Gere uma nova." });

  const { erro, dados: d } = lerDadosProposta(req.body);
  if (erro) return res.status(erro[0]).json({ error: erro[1] });

  const mudouTermos = hashDaProposta(d) !== hashDaProposta(p) || (d.companyId || null) !== (p.companyId || null);
  const mudouForma = d.formaPagamento !== (p.formaPagamento || "PIX") || d.parcelas !== (p.parcelas || 1);
  if ((mudouTermos || mudouForma) && !(await cancelarCobrancasDaProposta(p.id)))
    return res.status(502).json({ error: "Não foi possível cancelar a cobrança já gerada. Tente de novo." });

  const t = agora();
  db.prepare(`UPDATE propostas_plano SET cliente = ?, companyId = ?, planoBase = ?, ciclo = ?, valorOriginal = ?, valorFinal = ?,
      nicho = ?, territorio = ?, condicoes = ?, formaPagamento = ?, parcelas = ?, expiraEm = ?, editadoEm = ?
    WHERE id = ?`)
    .run(d.cliente, d.companyId, d.planoBase, d.ciclo, d.valorOriginal, d.valorFinal, d.nicho, d.territorio, d.condicoes,
      d.formaPagamento, d.parcelas, t + d.dias * 86400000, t, p.id);
  const aceiteReiniciado = mudouTermos && !!p.aceitoEm;
  if (mudouTermos) db.prepare("UPDATE propostas_plano SET aceitoEm = NULL, aceitoPor = NULL, aceiteHash = NULL WHERE id = ?").run(p.id);

  console.log(`[proposta] editada por ${req.user.id} — ${d.cliente}${aceiteReiniciado ? " (aceite reiniciado)" : ""}`);
  res.json({ ok: true, id: p.id, aceiteReiniciado });
});

router.get("/admin/propostas", (req, res) => {
  if (req.user.role !== "admin") return res.status(403).json({ error: "Apenas a plataforma" });
  const propostas = db.prepare("SELECT * FROM propostas_plano ORDER BY criadoEm DESC LIMIT 100").all().map((p) => ({
    id: p.id, cliente: p.cliente, companyId: p.companyId || null,
    empresa: p.companyId ? db.prepare("SELECT nome FROM companies WHERE id = ?").get(p.companyId)?.nome || null : null,
    planoBase: p.planoBase, planoNome: planoDe(p.planoBase).nome, ciclo: p.ciclo,
    valorOriginal: p.valorOriginal, valorFinal: p.valorFinal,
    nicho: p.nicho, territorio: p.territorio, condicoes: p.condicoes, formaPagamento: p.formaPagamento || "PIX", parcelas: p.parcelas || 1,
    criadoEm: p.criadoEm, expiraEm: p.expiraEm, aceitoEm: p.aceitoEm, editadoEm: p.editadoEm || null,
    estado: estadoDaProposta(p),
  }));
  res.json({ propostas });
});

// Cancelar fecha o link. Se havia cobrança gerada e ainda não paga, ela também
// é cancelada no gateway — senão o Pix antigo continuaria ativando o plano.
router.post("/admin/propostas/:id/cancelar", async (req, res) => {
  if (req.user.role !== "admin") return res.status(403).json({ error: "Apenas a plataforma" });
  const p = db.prepare("SELECT * FROM propostas_plano WHERE id = ?").get(req.params.id);
  const estado = estadoDaProposta(p);
  if (estado === "inexistente") return res.status(404).json({ error: "Proposta não encontrada." });
  if (estado === "paga") return res.status(409).json({ error: "Esta proposta já foi paga. Para encerrar, cancele a assinatura da empresa." });

  if (!(await cancelarCobrancasDaProposta(p.id)))
    return res.status(502).json({ error: "Não foi possível cancelar o Pix já gerado. Tente de novo." });
  db.prepare("UPDATE propostas_plano SET status = 'cancelada' WHERE id = ?").run(p.id);
  res.json({ ok: true });
});

// A empresa abre o link (logada). Mostra tudo o que ela vai aceitar e pagar.
router.get("/proposta/:token", (req, res) => {
  if (req.user.role !== "empresa") return res.status(403).json({ error: "Entre com a conta da empresa para ver a proposta." });
  const uso = propostaUtilizavel(req.params.token, req.user.entityId);
  if (!uso.ok) return res.status(uso.status).json({ error: uso.error });
  const p = uso.proposta;
  const base = planoDe(p.planoBase);
  res.json({
    ok: true,
    cliente: p.cliente,
    planoBase: p.planoBase, planoNome: base.nome, inclui: base.inclui, takeRate: base.takeRate,
    ciclo: p.ciclo, meses: mesesDoCiclo(p.ciclo),
    valorOriginal: p.valorOriginal, valorFinal: p.valorFinal,
    desconto: Math.max(0, arred2(p.valorOriginal - p.valorFinal)),
    nicho: p.nicho, territorio: p.territorio, condicoes: p.condicoes,
    formasPagamento: formasAceitasNaProposta(p.formaPagamento),
    parcelasMax: formasAceitasNaProposta(p.formaPagamento).includes("CREDIT_CARD") ? (p.parcelas || 1) : 1,
    expiraEm: p.expiraEm, aceitoEm: p.aceitoEm, estado: uso.estado,
    // Sem CPF/CNPJ não há cliente no gateway: a tela pede ali mesmo.
    precisaDocumento: !db.prepare("SELECT documento FROM companies WHERE id = ?").get(req.user.entityId)?.documento,
  });
});

// "Falar com a RYCS" no card Enterprise: avisa o time da plataforma. Um aviso
// por empresa por dia basta — clicar de novo não vira enxurrada de e-mail.
const interesseEnterprise = new Map();
router.post("/enterprise/interesse", (req, res) => {
  const { role, entityId } = req.user;
  if (role !== "empresa") return res.status(403).json({ error: "Apenas empresas" });
  const ultimo = interesseEnterprise.get(entityId) || 0;
  if (agora() - ultimo > 86400000) {
    interesseEnterprise.set(entityId, agora());
    const empresa = db.prepare("SELECT nome FROM companies WHERE id = ?").get(entityId);
    const contato = db.prepare("SELECT email FROM users WHERE id = ?").get(req.user.id)?.email || "";
    for (const admin of db.prepare("SELECT id FROM users WHERE role = 'admin'").all()) {
      notificar(admin.id, "assinatura", "Interesse no plano Enterprise",
        `${empresa?.nome || "Uma empresa"} quer falar sobre o plano Enterprise (exclusividade por nicho).${contato ? ` Contato: ${contato}.` : ""}`);
    }
    console.log(`[enterprise] interesse da empresa ${entityId}`);
  }
  res.json({ ok: true, message: "Recebemos seu interesse. O time RYCS vai falar com você." });
});

router.get("/subscription", async (req, res) => {
  const { role, entityId } = req.user;
  if (role !== "empresa") return res.status(403).json({ error: "Apenas empresas" });

  // Prefere a assinatura ativa; se não houver, pega a mais recente não-cancelada;
  // só cai para cancelada se nada mais existir. Isso evita que um cancelamento
  // antigo mascare uma assinatura nova que ainda não ativou.
  let atual = db.prepare(`
    SELECT * FROM subscriptions
    WHERE companyId = ?
    ORDER BY
      CASE status
        WHEN 'ativa' THEN 1
        WHEN 'trial' THEN 2
        WHEN 'pendente' THEN 3
        WHEN 'inadimplente' THEN 4
        WHEN 'cancelada' THEN 5
        ELSE 6 END,
      criadoEm DESC
    LIMIT 1
  `).get(entityId);

  // Auto-ativar: se a assinatura não está ativa e o Asaas já confirmou o
  // pagamento, ativa agora (cobre webhook atrasado ou perdido).
  if (atual && ["pendente", "inadimplente"].includes(atual.status) && atual.asaasId && asaasAtivo()) {
    try {
      const pgtos = await cobrancasDaAssinaturaAsaas(atual, 10);
      const confirmado = pgtos.find((p) => ["RECEIVED", "CONFIRMED"].includes(p.status));
      console.log(`[subscription] auto-ativar check: sub=${atual.id} status=${atual.status} asaasId=${atual.asaasId} pagamentos=${pgtos.length} confirmado=${!!confirmado}`);
      if (confirmado) {
        ativarAssinatura(atual.asaasId);
        atual = db.prepare("SELECT * FROM subscriptions WHERE id = ?").get(atual.id);
      }
    } catch (e) { console.warn("[subscription] auto-ativar:", e.message); }
  }

  const empresa = db.prepare("SELECT assinatura FROM companies WHERE id = ?").get(entityId);
  const chave = empresa?.assinatura || "free";

  res.json({ plano: chave, detalhes: { chave, ...planoDe(chave) }, assinatura: atual || null });
});

// Contratar um plano. O Free é imediato; os pagos geram cobrança recorrente e
// só passam a valer quando o gateway confirmar o pagamento.
router.post("/subscription", async (req, res) => {
  const formaSolicitada = String(req.body?.formaPagamento || "CREDIT_CARD").toUpperCase();
  if (formaSolicitada === "DEBIT_CARD")
    return res.status(400).json({ error: "Assinaturas no Asaas aceitam cartão de crédito." });
  const credito = formaSolicitada === "CREDIT_CARD";
  let empresaEmCurso;
  const timeout = credito ? null : setTimeout(() => {
    if (!res.headersSent) {
      console.error("[assinatura] timeout de 50 s — resposta forçada");
      res.status(504).json({ error: "O servidor demorou demais para responder. Tente novamente." });
    }
  }, 50000);
  try {
  const { role, entityId } = req.user;
  if (role !== "empresa") return res.status(403).json({ error: "Apenas empresas podem assinar" });

  // Proposta Enterprise: plano, ciclo e valor vêm da proposta, nunca do corpo
  // da requisição. Sem o aceite explícito das condições, não há cobrança.
  let proposta = null;
  let parcelasProposta = 1;
  if (req.body?.proposta) {
    const uso = propostaUtilizavel(String(req.body.proposta), entityId);
    if (!uso.ok) return res.status(uso.status).json({ error: uso.error });
    if (req.body.aceiteCondicoes !== true)
      return res.status(400).json({ error: "Leia e aceite as condições da proposta para continuar." });
    // A forma de pagamento é a que a RYCS definiu na proposta.
    if (!formasAceitasNaProposta(uso.proposta.formaPagamento).includes(formaSolicitada))
      return res.status(400).json({ error: `Esta proposta é paga com ${FORMAS_PROPOSTA[uso.proposta.formaPagamento] || "Pix"}.` });
    proposta = uso.proposta;
    // Parcelado: a empresa escolhe até o máximo que a RYCS liberou na proposta.
    if (formaSolicitada === "CREDIT_CARD") parcelasProposta = normalizarParcelas(req.body?.parcelas, proposta.parcelas || 1);
    // Aceitar prende a proposta a esta empresa. A condição no WHERE faz isso
    // valer mesmo com duas empresas abrindo o mesmo link ao mesmo tempo.
    const marca = db.prepare(`UPDATE propostas_plano
      SET companyId = ?, aceitoEm = COALESCE(aceitoEm, ?), aceitoPor = COALESCE(aceitoPor, ?), aceiteHash = COALESCE(aceiteHash, ?)
      WHERE id = ? AND status = 'aberta' AND (companyId IS NULL OR companyId = ?)`)
      .run(entityId, agora(), req.user.id, hashDaProposta(proposta), proposta.id, entityId);
    if (marca.changes === 0) return res.status(409).json({ error: "Esta proposta não está mais disponível para esta empresa." });
    // CPF/CNPJ informado na tela da proposta (ou o do titular do cartão) vale
    // como documento da empresa quando ela ainda não tem um — mesmo critério
    // do checkout do onboarding.
    const doc = normalizarDocumento(req.body?.documento || req.body?.titular?.documento);
    if (doc) db.prepare("UPDATE companies SET documento = ? WHERE id = ? AND (documento IS NULL OR documento = '')").run(doc, entityId);
  }

  const chave = proposta ? proposta.planoBase : String(req.body?.plano || "").trim();
  if (!PLANOS[chave]) return res.status(400).json({ error: "Plano inválido" });

  const plano = PLANOS[chave];
  // Ciclo de cobrança: mensal (padrão), semestral ou anual (6/12 meses com
  // desconto, cobrados de uma vez). O valor vem de shared/planos.js, nunca aqui.
  const ciclo = proposta ? proposta.ciclo : normalizarCiclo(req.body?.ciclo);
  const valorBase = PLANOS[chave]?.preco ? valorCobradoNoCiclo(chave, ciclo) : 0;
  // Checkout da etapa 5 do onboarding: Pix (avulso), cartão ou Pix Automático,
  // com o trial do convite (se houver) e o documento do titular servindo de
  // documento da empresa quando ela ainda não tem um.
  const doOnboarding = !proposta && req.body?.onboarding === true;
  if (doOnboarding) {
    if (!PLANOS[chave]?.preco) return res.status(400).json({ error: "Escolha um dos planos." });
    if (!["PIX", "PIX_AUTOMATICO"].includes(req.body.formaPagamento)) req.body.formaPagamento = "CREDIT_CARD";
    const ehPix = ["PIX", "PIX_AUTOMATICO"].includes(req.body.formaPagamento);
    const doc = normalizarDocumento(req.body?.titular?.documento);
    if (!doc) return res.status(400).json({ error: ehPix ? "Informe o CPF ou CNPJ da empresa." : "Informe o CPF ou CNPJ do titular do cartão.", campo: "documento" });
    db.prepare("UPDATE companies SET documento = ? WHERE id = ? AND (documento IS NULL OR documento = '')").run(doc, entityId);
  }
  const empresa = db.prepare("SELECT * FROM companies WHERE id = ?").get(entityId);
  if (!empresa) return res.status(404).json({ error: "Empresa não encontrada" });

  let tentativaCredito;
  if (credito && chave !== "free") {
    if (creditosEmCurso.has(entityId))
      return res.status(409).json({ error: "Já existe uma solicitação de assinatura em processamento." });
    creditosEmCurso.add(entityId);
    empresaEmCurso = entityId;
    tentativaCredito = db.prepare("SELECT * FROM credit_subscription_attempts WHERE companyId = ?").get(entityId);
    if (tentativaCredito && (tentativaCredito.plano !== chave || tentativaCredito.ciclo !== ciclo))
      return res.status(409).json({ error: "Uma contratação anterior está em conciliação. Aguarde a confirmação antes de escolher outro plano." });
  }

  if (credito && !tentativaCredito && chave !== "free") {
    // Mesma origem: um cartão já cadastrado pelo checkout normal não serve
    // para a proposta (valores diferentes), e vice-versa.
    const existente = db.prepare(`SELECT * FROM subscriptions WHERE companyId = ? AND plano = ? AND ciclo = ?
      AND formaPagamento = 'CREDIT_CARD' AND asaasId IS NOT NULL AND status IN ('pendente', 'trial', 'ativa')
      AND COALESCE(propostaId, '') = ?
      ORDER BY criadoEm DESC LIMIT 1`).get(entityId, chave, ciclo, proposta?.id || "");
    if (existente) {
      const onboarding = doOnboarding ? concluirEtapaOnboarding(entityId, "plano") : null;
      return res.json({
        ok: true, reaproveitado: true, onboardingConcluido: !!onboarding, subscriptionId: existente.id,
        status: existente.status, jaPago: existente.status === "ativa", trialDias: existente.trialDias,
        primeiraCobranca: existente.proximaCobranca, formaPagamento: "CREDIT_CARD",
      });
    }
  }

  // Checkout pendente não pode mais ser um beco sem saída. Antes isto recusava
  // com 409 e a empresa ficava presa: sem link válido e sem como gerar outro.
  //
  // Mas gerar uma assinatura nova a cada clique também não serve — cada
  // POST /subscriptions abre uma recorrência DE VERDADE no gateway, e duas
  // recorrências é cobrança dobrada todo mês.
  //
  // A saída é reaproveitar: mesmo plano, mesma assinatura, link novo.
  const pendente = db.prepare(
    "SELECT * FROM subscriptions WHERE companyId = ? AND status = 'pendente' ORDER BY criadoEm DESC LIMIT 1"
  ).get(entityId);

  // Só o Pix se reaproveita. Cartão pendente é cobrança em análise ou recusada:
  // ali a empresa precisa informar os dados de novo, e renovar o link sem
  // cartão criaria uma cobrança que ninguém consegue pagar.
  const pendenteEhPix = pendente && (pendente.formaPagamento || "PIX") === "PIX";

  // Só reaproveita checkout da mesma origem: o Pix de uma proposta não serve
  // para o checkout normal, e vice-versa — os valores são diferentes.
  const mesmaOrigem = (pendente?.propostaId || null) === (proposta?.id || null);
  if (pendente && pendenteEhPix && pendente.plano === chave && mesmaOrigem && pendente.asaasId && asaasAtivo()) {
    try {
      const link = await renovarLinkDePagamento(pendente);
      if (link) {
        return res.json({
          ok: true, reaproveitado: true,
          subscriptionId: pendente.id, asaasId: pendente.asaasId,
          valorOriginal: pendente.valorOriginal, desconto: pendente.desconto, valorFinal: pendente.valor,
          status: "pendente", formaPagamento: pendente.formaPagamento || null,
          ...link,
          message: "Geramos um novo link para o checkout que já estava aberto.",
        });
      }
    } catch (err) {
      // Se o gateway não devolver um link utilizável, seguimos adiante e
      // criamos uma assinatura nova — depois de cancelar esta, logo abaixo.
      console.warn("[assinatura] não deu para renovar o link:", err.message);
    }
  }

  // Pendente de OUTRO plano, ou pendente sem link recuperável: cancela antes
  // de abrir a próxima. Deixar as duas vivas no gateway é cobrar duas vezes.
  if (pendente && !tentativaCredito) {
    // Checkout em dólar aberto antes: o link do Stripe deixa de valer.
    if (pendente.gateway === "stripe") await encerrarCheckoutPendente(pendente);
    if (pendente.asaasId && asaasAtivo()) {
      try { await asaas(rotaAsaasDaAssinatura(pendente), { method: "DELETE" }); }
      catch (e) {
        console.warn("[asaas] cancelamento do checkout anterior:", e.status ?? 0);
        if (credito && e.status !== 404)
          return res.status(502).json({ error: "Não foi possível confirmar o cancelamento da assinatura anterior." });
      }
    }
    // Pix Automático ainda não autorizado: o QR antigo não pode continuar valendo.
    if (pendente.asaasAutorizacaoId && !pendente.asaasId && asaasAtivo()) {
      try { await asaas(`/pix/automatic/authorizations/${pendente.asaasAutorizacaoId}`, { method: "DELETE" }); }
      catch (e) { console.warn("[asaas] cancelamento da autorização anterior:", e.message); }
    }
    db.transaction(() => {
      db.prepare("UPDATE subscriptions SET status = 'cancelada', atualizadoEm = ? WHERE id = ?").run(agora(), pendente.id);
      db.prepare("UPDATE voucher_redemptions SET status = 'cancelado' WHERE subscriptionId = ? AND status = 'reservado'").run(pendente.id);
    })();
    console.log(`[assinatura] checkout anterior cancelado para abrir outro: empresa ${entityId}`);
  }

  if (chave === "free") {
    db.transaction(() => {
      db.prepare("UPDATE companies SET assinatura = 'free' WHERE id = ?").run(entityId);
      db.prepare("UPDATE subscriptions SET status = 'cancelada' WHERE companyId = ? AND status = 'ativa'").run(entityId);
    })();
    return res.json({ ok: true, plano: "free", message: "Plano alterado para Free." });
  }

  if (!asaasAtivo())
    return res.status(503).json({ error: "Pagamentos indisponíveis no momento. Tente mais tarde." });
  if (!empresa.documento)
    return res.status(400).json({ error: "Cadastre o CNPJ ou CPF da empresa antes de assinar." });

  // Antes exigia depósito prévio para existir cliente no gateway. Ninguém
  // deposita caixa de campanha só para poder assinar: o cliente nasce aqui.
  let customerId;
  try {
    customerId = tentativaCredito?.customerId || await garantirCliente(db, empresa);
  } catch (err) {
    return res.status(err.faltaDocumento ? 400 : 502).json({ error: err.message });
  }

  const subId = tentativaCredito?.id || uid();
  const forma = String(req.body?.formaPagamento || "CREDIT_CARD").toUpperCase();
  try {
    let voucher=null, calculo={valorOriginal:valorBase,desconto:0,valorFinal:valorBase};
    if (proposta) {
      // Valor combinado na proposta. Se ficou acima do preço cheio, não há
      // desconto a mostrar: o original passa a ser o próprio valor.
      const desconto = Math.max(0, arred2(proposta.valorOriginal - proposta.valorFinal));
      calculo = { valorOriginal: arred2(proposta.valorFinal + desconto), desconto, valorFinal: proposta.valorFinal };
    } else if(!tentativaCredito && req.body?.voucher){const v=validarVoucher(db,{codigo:req.body.voucher,plano:chave,companyId:entityId});if(!v.ok)return res.status(422).json({error:v.error});voucher=v.voucher;calculo=calcularVoucher(valorBase,voucher);}
    // Cartão é a forma prioritária; Pix continua aceito, e o Pix Automático
    // entra pela etapa 5 do onboarding.
    if (!["CREDIT_CARD", "PIX", "PIX_AUTOMATICO"].includes(forma))
      return res.status(400).json({ error: "Forma de pagamento inválida." });
    if (forma === "PIX_AUTOMATICO" && !doOnboarding)
      return res.status(400).json({ error: "O Pix Automático é contratado na etapa de plano do cadastro." });

    // Com trial, a primeira cobrança cai no fim dele. Sem trial, cobra na hora.
    const dadosTentativa = tentativaCredito ? JSON.parse(tentativaCredito.dados) : null;
    if (dadosTentativa) ({ voucher, calculo } = dadosTentativa);
    // Retomada de tentativa: vale o parcelamento da primeira chamada.
    const parcelas = dadosTentativa ? (dadosTentativa.parcelas || 1) : parcelasProposta;
    // Proposta é paga adiantado: sem período gratuito.
    const trialDias = proposta ? 0 : dadosTentativa?.trialDias ?? (PLANOS[chave]?.trial === false
      ? 0
      : (doOnboarding ? trialDoOnboarding(entityId) : TRIAL_DIAS_PUBLICO));
    const vencimento = dadosTentativa ? new Date(dadosTentativa.vencimento) : trialDias
      ? primeiraCobranca({ trialDias })
      : new Date();

    if (forma === "PIX_AUTOMATICO") {
      const r = await criarPixAutomatico({ subId, entityId, chave, plano, customerId, calculo, voucher, trialDias });
      return res.json({ ok: true, subscriptionId: subId, ...calculo, ...r });
    }

    // Asaas exige mínimo de R$ 5 — quando voucher deixa abaixo, cobra o mínimo
    // e registra a taxa complementar para o cliente saber.
    const MINIMO_ASAAS = 6;
    let valorAsaas = calculo.valorFinal;
    let taxaComplementar = 0;
    if (valorAsaas > 0 && valorAsaas < MINIMO_ASAAS) {
      taxaComplementar = +(MINIMO_ASAAS - valorAsaas).toFixed(2);
      valorAsaas = MINIMO_ASAAS;
    } else if (valorAsaas === 0) {
      valorAsaas = MINIMO_ASAAS;
      taxaComplementar = MINIMO_ASAAS;
    }

    const corpo = {
      customer: customerId,
      billingType: forma,
      value: valorAsaas,
      nextDueDate: vencimento.toISOString().split("T")[0],
      cycle: CICLO_ASAAS[ciclo] || "MONTHLY",
      description: `RYCS ${proposta ? `Enterprise (${plano.nome})` : plano.nome} — assinatura ${CICLO_LABEL[ciclo] || "mensal"}`,
      externalReference: credito ? `sub:${subId}` : `sub:${entityId}`,
    };

    // Dados do cartão vão ao gateway e não ficam aqui. O que voltamos a
    // guardar é o que o Asaas devolve tokenizado: bandeira e quatro dígitos.
    if (credito && !tentativaCredito) {
      if (!isIP(req.ip))
        return res.status(400).json({ error: "Não foi possível identificar o IP do pagador." });
      corpo.remoteIp = req.ip;
      const savedCardId = req.body?.savedCardId;
      if (savedCardId) {
        const saved = db.prepare("SELECT * FROM saved_cards WHERE id = ? AND companyId = ?").get(savedCardId, entityId);
        if (!saved) return res.status(400).json({ error: "Cartão salvo não encontrado." });
        corpo.creditCardToken = saved.token;
      } else {
        const cartao = req.body?.cartao || {};
        const titular = req.body?.titular || {};
        const LABELS = { numero: "número", validadeMes: "mês", validadeAno: "ano", cvv: "CVV", nome: "nome" };
        const faltando = ["numero", "validadeMes", "validadeAno", "cvv", "nome"].filter((k) => !String(cartao[k] || "").trim());
        if (faltando.length) return res.status(400).json({ error: `Preencha: ${faltando.map((k) => LABELS[k]).join(", ")}.` });

        corpo.creditCard = {
          holderName: cartao.nome,
          number: String(cartao.numero).replace(/\D/g, ""),
          expiryMonth: String(cartao.validadeMes).padStart(2, "0"),
          expiryYear: String(cartao.validadeAno).length === 2 ? `20${cartao.validadeAno}` : String(cartao.validadeAno),
          ccv: String(cartao.cvv),
        };
        const email = String(titular.email || "").trim() ||
          db.prepare("SELECT email FROM users WHERE id = ?").get(req.user.id)?.email;
        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
          return res.status(400).json({ error: "Informe um e-mail válido do titular.", campo: "email" });

        const documento = normalizarDocumento(titular.documento);
        const cep = String(titular.cep || "").replace(/\D/g, "");
        const endereco = String(titular.numero || "").trim();
        const { number, expiryMonth, expiryYear, ccv } = corpo.creditCard;
        const mes = Number(expiryMonth);
        const ano = Number(expiryYear);
        const hoje = new Date();
        if (!/^\d{13,19}$/.test(number) || !/^\d{3,4}$/.test(ccv) ||
            !/^\d{2}$/.test(expiryMonth) || mes < 1 || mes > 12 ||
            !/^\d{4}$/.test(expiryYear) || new Date(ano, mes, 1) <= hoje)
          return res.status(400).json({ error: "Confira o número, a validade e o CVV do cartão." });
        if (!documento || cep.length !== 8 || !endereco)
          return res.status(400).json({ error: "Informe CPF ou CNPJ, CEP e número do endereço do titular." });
        const phoneRaw = String(titular.telefone || empresa.telefoneEmpresa || empresa.whatsapp || "").replace(/\D/g, "");
        if (!phoneRaw)
          return res.status(400).json({ error: "Cadastre um telefone nos dados da empresa antes de pagar com cartão.", campo: "telefone" });
        corpo.creditCardHolderInfo = {
          name: titular.nome || cartao.nome,
          email: email || undefined,
          cpfCnpj: documento,
          postalCode: cep,
          addressNumber: endereco,
          phone: phoneRaw,
        };
      }
    }

    let cobranca;
    try {
      if (tentativaCredito) {
        const filtros = new URLSearchParams({ customer: customerId, externalReference: corpo.externalReference });
        const lista = await asaas(`${parcelas > 1 ? "/payments" : "/subscriptions"}?${filtros}`);
        // Parcelado: cada parcela é uma cobrança; o que identifica é o parcelamento.
        const resultados = parcelas > 1
          ? [...new Set((lista?.data || []).map((c) => c.installment).filter(Boolean))].map((id) => ({ id }))
          : lista?.data || [];
        if (resultados.length !== 1 || !resultados[0].id)
          return res.status(409).json({ error: "A contratação anterior ainda não pôde ser conciliada. Consulte o suporte antes de tentar outro pagamento." });
        cobranca = resultados[0];
      } else {
        if (credito) db.prepare("INSERT INTO credit_subscription_attempts (companyId, id, customerId, plano, ciclo, dados, criadoEm) VALUES (?, ?, ?, ?, ?, ?, ?)")
          .run(entityId, subId, customerId, chave, ciclo,
            JSON.stringify({ voucher: voucher ? { id: voucher.id } : null, calculo, trialDias, vencimento: vencimento.getTime(), parcelas }), agora());
        if (parcelas > 1) {
          // Assinatura recorrente no Asaas não parcela: a proposta parcelada
          // vira uma cobrança parcelada do valor do ciclo, cobrada no cartão.
          const { value, nextDueDate, cycle, ...resto } = corpo;
          const primeira = await asaas("/payments", {
            method: "POST", timeoutMs: 60_000,
            body: { ...resto, dueDate: nextDueDate, installmentCount: parcelas, totalValue: value,
              description: `${corpo.description.replace(/ — assinatura .*/, "")} — ${CICLO_LABEL[ciclo] || "mensal"} em ${parcelas}x no cartão` },
          });
          if (!primeira?.installment) throw new Error("Asaas retornou um parcelamento sem identificador");
          cobranca = { id: primeira.installment, invoiceUrl: primeira.invoiceUrl, creditCard: primeira.creditCard };
        } else {
          cobranca = await asaas("/subscriptions", {
            method: "POST", body: corpo, timeoutMs: credito ? 60_000 : undefined,
          });
        }
        if (!cobranca?.id) throw new Error("Asaas retornou uma assinatura sem identificador");
      }
    } catch (err) {
      if (credito) {
        const codigos = Array.isArray(err.corpo?.errors) ? err.corpo.errors.map((erro) => erro.code).filter(Boolean) : [];
        console.warn("[asaas] checkout de crédito", {
          tentativa: subId, etapa: tentativaCredito ? "conciliar" : "criar", status: err.status ?? 0,
          codigos, causa: err.cause?.cause?.code || err.cause?.name,
        });
        if (!tentativaCredito && [400, 401, 403, 404, 422, 429].includes(err.status)) {
          db.prepare("DELETE FROM credit_subscription_attempts WHERE id = ?").run(subId);
          return res.status(400).json({ error: err.message || "O serviço de pagamento recusou a solicitação." });
        }
        return res.status(err.cause?.name === "AbortError" ? 504 : 502)
          .json({ error: err.message || "Não foi possível confirmar a contratação. Uma nova tentativa consultará a solicitação anterior." });
      }
      throw err;
    }

    let pagamento = null, pix = null;
    // Busca sempre o pagamento da assinatura: para Pix pegamos o QR, para cartão
    // precisamos do creditCardToken (que vem no pagamento, não na subscription).
    try {
      pagamento = (await cobrancasDaAssinaturaAsaas({ asaasId: cobranca.id, parcelas }, 1))[0] || null;
      if (!credito && pagamento?.id) pix = await asaas(`/payments/${pagamento.id}/pixQrCode`);
    } catch (e) {
      console.warn("[asaas] QR da assinatura:", e.message);
    }

    // Com trial, a assinatura já nasce liberando acesso: o cartão foi
    // cadastrado e a cobrança está agendada. Sem trial, fica pendente até o
    // gateway confirmar — liberar antes seria dar acesso sem receber.
    const statusInicial = trialDias > 0 ? "trial" : "pendente";
    const trialFim = trialDias > 0 ? vencimento.getTime() : null;
    // creditCardToken vem no pagamento (depois da cobrança), não na subscription.
    // Mesclamos as duas fontes para ter tudo num só lugar.
    const cartaoInfo = {
      ...(cobranca.creditCard || {}),
      ...(pagamento?.creditCard || {}),
    };

    db.transaction(()=>{db.prepare(`INSERT INTO subscriptions (id, companyId, plano, status, asaasId, valor, valorOriginal, desconto, voucherId, paymentId, invoiceUrl, criadoEm, trialFim, trialDias, formaPagamento, cartaoFinal, cartaoBandeira, proximaCobranca, ciclo, atualizadoEm, propostaId, parcelas)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(subId, entityId, chave, statusInicial, cobranca.id, calculo.valorFinal, calculo.valorOriginal, calculo.desconto, voucher?.id||null, pagamento?.id||null, pagamento?.invoiceUrl||cobranca.invoiceUrl||null, agora(),
           trialFim, trialDias, forma, cartaoInfo.creditCardNumber || "", cartaoInfo.creditCardBrand || "", vencimento.getTime(), ciclo, agora(), proposta?.id || null, parcelas);
      // Trial já vale como plano corrente na empresa: é o que libera as telas.
      if (trialDias > 0) db.prepare("UPDATE companies SET assinatura = ? WHERE id = ?").run(chave, entityId);
      if(voucher)db.prepare(`INSERT INTO voucher_redemptions (id,voucherId,companyId,subscriptionId,valorOriginal,desconto,valorFinal,status,criadoEm) VALUES (?,?,?,?,?,?,?,'reservado',?)`).run(uid(),voucher.id,entityId,subId,calculo.valorOriginal,calculo.desconto,calculo.valorFinal,agora());
      if (credito) db.prepare("DELETE FROM credit_subscription_attempts WHERE id = ?").run(subId);
    })();

    // Salvar cartão para uso futuro, se pedido
    if (!tentativaCredito && req.body?.salvarCartao) {
      if (!cartaoInfo.creditCardToken) {
        console.warn(`[assinatura] salvarCartao pedido mas Asaas não devolveu creditCardToken. Sub=${cobranca.id} pgto=${pagamento?.id || "sem"} sub.creditCard=${JSON.stringify(cobranca.creditCard || null)} pgto.creditCard=${JSON.stringify(pagamento?.creditCard || null)}`);
      } else {
        const jaExiste = db.prepare("SELECT id FROM saved_cards WHERE companyId = ? AND token = ?").get(entityId, cartaoInfo.creditCardToken);
        if (!jaExiste) {
          db.prepare(`INSERT INTO saved_cards (id, companyId, apelido, bandeira, final4, token, holderName, tipo, criadoEm)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(uid(), entityId, "", cartaoInfo.creditCardBrand || "", cartaoInfo.creditCardNumber || "", cartaoInfo.creditCardToken, req.body?.cartao?.nome || "", forma, agora());
        }
      }
    }

    // Cartão de crédito: o Asaas cobra de forma síncrona. Verificar se o
    // pagamento já foi confirmado antes de responder — ativa na hora em vez
    // de depender do webhook (que pode atrasar).
    let jaPago = false;
    if (credito && statusInicial === "pendente") {
      try {
        const pgtos = await cobrancasDaAssinaturaAsaas({ asaasId: cobranca.id, parcelas }, 5);
        const confirmado = pgtos.find((p) => ["RECEIVED", "CONFIRMED"].includes(p.status));
        if (confirmado) {
          ativarAssinatura(cobranca.id);
          jaPago = true;
        }
      } catch (e) { console.warn("[asaas] verificação pós-checkout:", e.message); }
    }

    const onboarding = doOnboarding ? concluirEtapaOnboarding(entityId, "plano") : null;

    res.json({
      onboardingConcluido: !!onboarding,
      ok: true, subscriptionId: subId, asaasId: cobranca.id, ...calculo,
      taxaComplementar, valorCobrado: valorAsaas,
      pixCopiaECola:pix?.payload||null, pixQrCodeBase64:pix?.encodedImage||null,
      invoiceUrl: pagamento?.invoiceUrl||cobranca.invoiceUrl||null,
      status: jaPago ? "ativa" : statusInicial,
      jaPago,
      formaPagamento: forma,
      parcelas,
      trialDias,
      trialFim,
      primeiraCobranca: vencimento.getTime(),
      cartaoFinal: cartaoInfo.creditCardNumber || null,
      cartaoBandeira: cartaoInfo.creditCardBrand || null,
      message: jaPago
        ? `Plano ${planoDe(chave).nome} ativado!`
        : trialDias > 0
          ? `Conta ativada. Seu período gratuito termina em ${vencimento.toLocaleDateString("pt-BR")} e a cobrança de R$ ${calculo.valorFinal.toFixed(2).replace(".", ",")} acontece automaticamente nessa data.`
          : "Assinatura registrada. A cobrança será realizada na data do vencimento.",
    });
  } catch (err) {
    console.error("[asaas] assinatura:", err.message, err.corpo || "");
    const msg = err instanceof AsaasError
      ? err.message
      : (err.message || "Erro ao criar assinatura. Tente novamente.");
    if (!res.headersSent) res.status(502).json({ error: msg });
  }
  } catch (fatalErr) {
    console.error("[assinatura] erro inesperado:", fatalErr);
    if (!res.headersSent) res.status(500).json({ error: "Erro interno ao processar a assinatura. Tente novamente." });
  } finally {
    clearTimeout(timeout);
    if (empresaEmCurso) creditosEmCurso.delete(empresaEmCurso);
  }
});

// ---------------------------------------------------------------------------
// Pix Automático (etapa 5 do onboarding).
//
// 1. A RYCS cria a autorização no Asaas, no modo SUBSCRIPTION: depois de
//    ativa, o próprio Asaas gera e agenda a mensalidade todo mês.
// 2. A autorização vem com um QR de pagamento imediato de
//    TAXA_ATIVACAO_PIX_AUTOMATICO (R$ 1,00). Ao pagar, a empresa autoriza os
//    débitos no app do banco dela.
// 3. Quando o banco confirma, o Asaas manda PIX_AUTOMATIC_RECURRING_
//    AUTHORIZATION_ACTIVATED. A tela também consulta o status, para não
//    depender só do webhook. Aí a assinatura daqui ganha o id da assinatura
//    do Asaas e segue o fluxo de sempre (pagamento confirmado ativa,
//    vencido marca inadimplência).
// O primeiro débito cai no fim do trial, nunca antes de 3 dias úteis.

const iso = (d) => new Date(d).toISOString().split("T")[0];
// Fim do dia do vencimento em Brasília: o débito acontece ao longo do dia.
const fimDoDia = (d) => new Date(`${iso(d)}T23:59:59-03:00`).getTime();

async function criarPixAutomatico({ subId, entityId, chave, plano, customerId, calculo, voucher, trialDias }) {
  const vencimento = primeiroDebitoPixAutomatico({ trialDias });
  const MINIMO_ASAAS = 6;
  let valorPix = calculo.valorFinal;
  if (valorPix > 0 && valorPix < MINIMO_ASAAS) valorPix = MINIMO_ASAAS;
  else if (valorPix === 0) valorPix = MINIMO_ASAAS;
  const autorizacao = await asaas("/pix/automatic/authorizations", {
    method: "POST",
    body: {
      customerId,
      frequency: "MONTHLY",
      contractId: `RYCS-${subId}`.slice(0, 35),
      description: `RYCS ${plano.nome}`.slice(0, 35),
      startDate: iso(vencimento),
      value: valorPix,
      paymentCreationMode: "SUBSCRIPTION",
      retryPolicy: "ALLOW_THREE_IN_SEVEN_DAYS",
      immediateQrCode: {
        originalValue: TAXA_ATIVACAO_PIX_AUTOMATICO,
        expirationSeconds: 24 * 3600,
        description: "Ativação do Pix Automático RYCS",
      },
    },
  });

  db.transaction(() => {
    db.prepare(`INSERT INTO subscriptions (id, companyId, plano, status, asaasAutorizacaoId, valor, valorOriginal, desconto, voucherId, criadoEm, trialFim, trialDias, formaPagamento, proximaCobranca, atualizadoEm)
                VALUES (?, ?, ?, 'pendente', ?, ?, ?, ?, ?, ?, ?, ?, 'PIX_AUTOMATICO', ?, ?)`)
      .run(subId, entityId, chave, autorizacao.id, calculo.valorFinal, calculo.valorOriginal, calculo.desconto, voucher?.id || null, agora(),
        trialDias > 0 ? fimDoDia(vencimento) : null, trialDias, vencimento.getTime(), agora());
    if (voucher) db.prepare(`INSERT INTO voucher_redemptions (id,voucherId,companyId,subscriptionId,valorOriginal,desconto,valorFinal,status,criadoEm) VALUES (?,?,?,?,?,?,?,'reservado',?)`)
      .run(uid(), voucher.id, entityId, subId, calculo.valorOriginal, calculo.desconto, calculo.valorFinal, agora());
  })();

  return {
    status: "aguardando_autorizacao", formaPagamento: "PIX_AUTOMATICO", trialDias,
    taxaAtivacao: TAXA_ATIVACAO_PIX_AUTOMATICO,
    primeiraCobranca: vencimento.getTime(),
    pixCopiaECola: autorizacao.payload || null,
    pixQrCodeBase64: autorizacao.encodedImage || null,
    expiraEm: autorizacao.immediateQrCode?.expirationDate || null,
  };
}

// Autorização ativa no Asaas: a assinatura daqui passa a apontar para a
// assinatura que o Asaas criou. Confere o status na API antes de mexer:
// webhook e consulta da tela podem chegar juntos, e só um deve valer.
export async function ativarPixAutomatico(autorizacaoId) {
  const sub = db.prepare("SELECT * FROM subscriptions WHERE asaasAutorizacaoId = ?").get(autorizacaoId);
  if (!sub || sub.asaasId || sub.status !== "pendente") return sub || null;
  const aut = await asaas(`/pix/automatic/authorizations/${encodeURIComponent(autorizacaoId)}`);
  if (aut?.status !== "ACTIVE") {
    if (["REFUSED", "CANCELLED", "EXPIRED"].includes(aut?.status)) encerrarPixAutomatico(autorizacaoId, `Autorização ${aut.status}`);
    return db.prepare("SELECT * FROM subscriptions WHERE id = ?").get(sub.id);
  }

  const status = sub.trialDias > 0 ? "trial" : "pendente";
  const mudou = db.transaction(() => {
    const r = db.prepare("UPDATE subscriptions SET asaasId = ?, status = ?, atualizadoEm = ? WHERE id = ? AND asaasId IS NULL")
      .run(aut.subscriptionId || null, status, agora(), sub.id);
    if (r.changes && status === "trial") db.prepare("UPDATE companies SET assinatura = ? WHERE id = ?").run(sub.plano, sub.companyId);
    return r.changes > 0;
  })();
  if (!mudou) return db.prepare("SELECT * FROM subscriptions WHERE id = ?").get(sub.id);

  // Débito autorizado equivale ao cartão cadastrado: a etapa 5 está cumprida.
  concluirEtapaOnboarding(sub.companyId, "plano");
  const user = db.prepare("SELECT id FROM users WHERE entityId = ? AND role = 'empresa'").get(sub.companyId);
  if (user) notificar(user.id, "assinatura", "Pix Automático autorizado",
    `A mensalidade do plano ${planoDe(sub.plano).nome} será debitada automaticamente a partir de ${new Date(sub.proximaCobranca).toLocaleDateString("pt-BR")}.`);
  console.log(`[assinatura] Pix Automático ativo: empresa ${sub.companyId}`);
  return db.prepare("SELECT * FROM subscriptions WHERE id = ?").get(sub.id);
}

// Autorização recusada, cancelada pelo pagador ou expirada.
export function encerrarPixAutomatico(autorizacaoId, motivo) {
  const sub = db.prepare("SELECT * FROM subscriptions WHERE asaasAutorizacaoId = ?").get(autorizacaoId);
  if (!sub || sub.status === "cancelada") return;
  if (!sub.asaasId) {
    // Nunca chegou a valer: o checkout fica cancelado e a empresa escolhe de novo.
    db.transaction(() => {
      db.prepare("UPDATE subscriptions SET status = 'cancelada', falhaMotivo = ?, atualizadoEm = ? WHERE id = ?").run(motivo, agora(), sub.id);
      db.prepare("UPDATE voucher_redemptions SET status = 'cancelado' WHERE subscriptionId = ? AND status = 'reservado'").run(sub.id);
    })();
    return;
  }
  // Já valia: sem autorização, o próximo débito não acontece.
  marcarInadimplencia(sub.asaasId, `Pix Automático: ${motivo}`);
}

// O Pix de ativação chega como cobrança avulsa e não é depósito de campanha.
// Os depósitos do app sempre levam externalReference; a cobrança de ativação
// não leva, é do valor da taxa e é de uma empresa com Pix Automático aberto.
export function ehAtivacaoPixAutomatico(payment, companyId) {
  if (!payment || payment.subscription || payment.externalReference) return null;
  const porId = payment.pixAutomaticAuthorizationId
    && db.prepare("SELECT * FROM subscriptions WHERE asaasAutorizacaoId = ?").get(payment.pixAutomaticAuthorizationId);
  if (porId) return porId;
  if (Number(payment.value) !== TAXA_ATIVACAO_PIX_AUTOMATICO) return null;
  return db.prepare(`SELECT * FROM subscriptions WHERE companyId = ? AND formaPagamento = 'PIX_AUTOMATICO'
                     AND asaasAutorizacaoId IS NOT NULL ORDER BY criadoEm DESC LIMIT 1`).get(companyId) || null;
}

// A tela da etapa 5 consulta aqui enquanto o QR está aberto.
router.get("/subscription/pix-automatico", async (req, res) => {
  if (req.user.role !== "empresa") return res.status(403).json({ error: "Apenas empresas" });
  let sub = db.prepare(`SELECT * FROM subscriptions WHERE companyId = ? AND formaPagamento = 'PIX_AUTOMATICO'
                        ORDER BY criadoEm DESC LIMIT 1`).get(req.user.entityId);
  if (!sub) return res.json({ status: "nenhum" });
  if (sub.status === "pendente" && !sub.asaasId && asaasAtivo()) {
    try { sub = (await ativarPixAutomatico(sub.asaasAutorizacaoId)) || sub; }
    catch (e) { console.warn("[asaas] consulta da autorização:", e.message); }
  }
  res.json({
    status: sub.status === "cancelada" ? "cancelada" : sub.asaasId ? "autorizada" : "aguardando_autorizacao",
    motivo: sub.status === "cancelada" ? sub.falhaMotivo || "" : "",
    primeiraCobranca: sub.proximaCobranca, plano: sub.plano, valor: sub.valor,
  });
});

router.delete("/subscription", async (req, res) => {
  const { role, entityId } = req.user;
  if (role !== "empresa") return res.status(403).json({ error: "Apenas empresas" });

  const motivo = String(req.body?.motivo || "").trim();
  if (!motivo) return res.status(400).json({ error: "Informe o motivo do cancelamento.", campo: "motivo" });

  const atual = db.prepare("SELECT * FROM subscriptions WHERE companyId = ? AND status IN ('ativa','pendente','trial') ORDER BY criadoEm DESC LIMIT 1").get(entityId);
  if (!atual) return res.status(404).json({ error: "Nenhuma assinatura ativa" });

  // Assinatura em dólar: cancela no Stripe. Se o Stripe recusar, não marca
  // como cancelada aqui — senão a empresa seguiria sendo cobrada lá.
  if (atual.gateway === "stripe") {
    try { await cancelarAssinaturaStripe(atual); }
    catch (e) {
      console.error("[stripe] cancelamento:", e.message);
      return res.status(502).json({ error: "Não foi possível cancelar agora. Tente de novo em instantes." });
    }
  }

  if (atual.asaasId && asaasAtivo()) {
    try { await asaas(rotaAsaasDaAssinatura(atual), { method: "DELETE" }); }
    catch (e) { console.warn("[asaas] cancelamento:", e.message); }
  }
  // Pix Automático: sem cancelar a autorização, o banco da empresa continuaria
  // com o débito autorizado.
  if (atual.asaasAutorizacaoId && asaasAtivo()) {
    try { await asaas(`/pix/automatic/authorizations/${atual.asaasAutorizacaoId}`, { method: "DELETE" }); }
    catch (e) { console.warn("[asaas] cancelamento da autorização:", e.message); }
  }

  const agr = agora();
  const vencimento = atual.proximaCobranca || atual.trialFim || null;

  db.transaction(() => {
    db.prepare("UPDATE subscriptions SET status = 'cancelada', motivoCancelamento = ?, canceladoEm = ?, atualizadoEm = ? WHERE id = ?").run(motivo, agr, agr, atual.id);
    db.prepare("UPDATE voucher_redemptions SET status = 'cancelado' WHERE subscriptionId = ? AND status = 'reservado'").run(atual.id);
    db.prepare("UPDATE companies SET assinatura = 'free' WHERE id = ?").run(entityId);
  })();

  const fimFormatado = vencimento ? new Date(vencimento).toLocaleDateString("pt-BR") : null;
  const msg = fimFormatado
    ? `Assinatura cancelada. Seu plano continua ativo até ${fimFormatado}.`
    : "Assinatura cancelada. Sua conta voltou ao plano Free.";

  res.json({ ok: true, message: msg, ativoAte: vencimento });
});

// Chamado pelo webhook do gateway quando uma cobrança de assinatura é paga.
// Cobrança que falhou ou venceu. Não cancela nem apaga nada: marca o estado
// para a empresa conseguir entrar e regularizar. Bloquear o login de quem
// precisa atualizar o cartão é impedir exatamente quem quer pagar.
// Um link de pagamento vivo para uma assinatura que já existe no gateway.
//
// Cobrança de Pix vence. Quando isso acontece, o checkout continua "pendente"
// aqui mas o QR não paga mais nada — que é exatamente a situação em que a
// empresa precisa de link novo e antes recebia uma recusa.
//
// A assinatura no Asaas NÃO é recriada: pedimos a ela a cobrança corrente, e
// só se não houver nenhuma pagável é que geramos a próxima dentro dela.
async function renovarLinkDePagamento(sub) {
  const PAGAVEL = ["PENDING", "AWAITING_RISK_ANALYSIS", "AWAITING_PAYMENT"];

  const lista = await asaas(`/payments?subscription=${encodeURIComponent(sub.asaasId)}&limit=10`);
  const cobrancas = lista?.data || [];

  // Já pago? Então não é caso de link novo: o webhook é que está atrasado.
  const paga = cobrancas.find((c) => ["RECEIVED", "CONFIRMED"].includes(c.status));
  if (paga) {
    ativarAssinatura(sub.asaasId);
    return { jaPago: true, invoiceUrl: paga.invoiceUrl || null };
  }

  let cobranca = cobrancas.find((c) => PAGAVEL.includes(c.status));

  // Nenhuma cobrança pagável: todas venceram. Cria a próxima dentro da mesma
  // assinatura — uma cobrança a mais, não uma recorrência a mais.
  if (!cobranca) {
    cobranca = await asaas("/payments", {
      method: "POST",
      body: {
        customer: (await asaas(`/subscriptions/${sub.asaasId}`))?.customer,
        billingType: sub.formaPagamento || "PIX",
        value: Math.max(sub.valor, 6),
        dueDate: new Date(Date.now() + 3 * 86400000).toISOString().split("T")[0],
        description: `RYCS ${planoDe(sub.plano).nome} — nova tentativa de pagamento`,
        externalReference: `sub:${sub.companyId}`,
      },
    });
  }

  if (!cobranca?.id) return null;

  let pix = null;
  if ((sub.formaPagamento || "PIX") === "PIX") {
    try { pix = await asaas(`/payments/${cobranca.id}/pixQrCode`); }
    catch (e) { console.warn("[asaas] QR da renovação:", e.message); }
  }

  db.prepare("UPDATE subscriptions SET paymentId = ?, invoiceUrl = ?, atualizadoEm = ? WHERE id = ?")
    .run(cobranca.id, cobranca.invoiceUrl || null, agora(), sub.id);

  return {
    pixCopiaECola: pix?.payload || null,
    pixQrCodeBase64: pix?.encodedImage || null,
    invoiceUrl: cobranca.invoiceUrl || null,
  };
}

export function marcarInadimplencia(asaasSubscriptionId, motivo = "") {
  const sub = db.prepare("SELECT * FROM subscriptions WHERE asaasId = ?").get(asaasSubscriptionId);
  if (!sub || sub.status === "cancelada") return;

  db.prepare("UPDATE subscriptions SET status = 'inadimplente', falhaMotivo = ?, atualizadoEm = ? WHERE id = ?")
    .run(String(motivo).slice(0, 300), agora(), sub.id);

  const user = db.prepare("SELECT id FROM users WHERE entityId = ? AND role = 'empresa'").get(sub.companyId);
  if (user) {
    notificar(user.id, "assinatura", "Não conseguimos processar seu pagamento",
      "Atualize a forma de pagamento para voltar a usar a plataforma. Seus dados continuam salvos.");
  }
  console.warn(`[assinatura] inadimplente: empresa ${sub.companyId} — ${motivo}`);
}

export function ativarAssinatura(asaasSubscriptionId, { gateway = "asaas" } = {}) {
  const sub = gateway === "mundpay"
    ? db.prepare("SELECT * FROM subscriptions WHERE id = ? AND gateway = 'mundpay'").get(asaasSubscriptionId)
    : db.prepare("SELECT * FROM subscriptions WHERE asaasId = ?").get(asaasSubscriptionId);
  if (!sub || sub.status === "ativa" || sub.status === "cancelada") return;

  db.transaction(() => {
    // A próxima cobrança é um mês à frente. Guardada aqui para o painel do
    // admin mostrar sem precisar consultar o gateway a cada abertura de tela.
    // Parcelado não renova sozinho: o plano vale até o fim do ciclo pago.
    const proxima = new Date();
    proxima.setMonth(proxima.getMonth() + ((sub.parcelas || 1) > 1 ? mesesDoCiclo(sub.ciclo) : 1));
    db.prepare("UPDATE subscriptions SET status = 'ativa', inicio = COALESCE(inicio, ?), proximaCobranca = ?, falhaMotivo = NULL, atualizadoEm = ? WHERE id = ?")
      .run(agora(), proxima.getTime(), agora(), sub.id);
    db.prepare("UPDATE companies SET assinatura = ? WHERE id = ?").run(sub.plano, sub.companyId);
    db.prepare("UPDATE voucher_redemptions SET status = 'confirmado', confirmadoEm = ? WHERE subscriptionId = ? AND status = 'reservado'").run(agora(),sub.id);
  })();
  // Pagou o plano: entra na fila do grupo de suporte no WhatsApp.
  aoPagarPlano(sub.companyId);

  const user = db.prepare("SELECT id, email FROM users WHERE entityId = ? AND role = 'empresa'").get(sub.companyId);
  if (user) {
    notificar(user.id, "assinatura", `Plano ${planoDe(sub.plano).nome} ativado!`);
    qualificarIndicacao(user.id, sub.plano);
    const empresa = db.prepare("SELECT nome FROM companies WHERE id = ?").get(sub.companyId);
    const valor = Number(sub.valor) || valorCobradoNoCiclo(sub.plano, sub.ciclo);
    try { if (!sub.moeda || sub.moeda === "BRL") emailComprovantePagamento({ nome: empresa?.nome, email: user.email, tipo: "plano", valor, nomePlano: planoDe(sub.plano).nome }); }
    catch (e) { console.warn("[assinatura] comprovante e-mail:", e.message); }
  }
}

// --- Cartões salvos ---

router.get("/saved-cards", (req, res) => {
  const cards = db.prepare("SELECT id, apelido, bandeira, final4, holderName, tipo, criadoEm FROM saved_cards WHERE companyId = ? ORDER BY criadoEm DESC").all(req.user.entityId);
  res.json(cards);
});

router.delete("/saved-cards/:id", (req, res) => {
  const card = db.prepare("SELECT * FROM saved_cards WHERE id = ? AND companyId = ?").get(req.params.id, req.user.entityId);
  if (!card) return res.status(404).json({ error: "Cartão não encontrado." });
  db.prepare("DELETE FROM saved_cards WHERE id = ?").run(card.id);
  res.json({ ok: true });
});

router.put("/saved-cards/:id", (req, res) => {
  const card = db.prepare("SELECT * FROM saved_cards WHERE id = ? AND companyId = ?").get(req.params.id, req.user.entityId);
  if (!card) return res.status(404).json({ error: "Cartão não encontrado." });
  const apelido = String(req.body?.apelido || "").slice(0, 60);
  db.prepare("UPDATE saved_cards SET apelido = ? WHERE id = ?").run(apelido, card.id);
  res.json({ ok: true });
});

export default router;
