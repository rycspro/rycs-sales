import { Router } from "express";
import db, { uid, agora } from "../db.js";
import { ETAPAS, TIPOS_EVENTO, etapaValida, MOTIVOS_PERDA } from "../../shared/pipeline.js";
import { exigirOportunidadesLiberadas } from "../services/acessoProfissional.js";
import { notificar } from "./notifications.js";
import { registrarEventoCampanha } from "../services/campaignEvents.js";
import { vincularLeadAutomaticamente } from "../services/campaignAutoEntry.js";
import { calcularScore, classificarPrioridade, calcularPreenchimentoFicha, verificarObrigatorios } from "../../shared/qualificacaoLeads.js";

const router = Router();

// Um lead pertence ao vendedor que o cadastrou. A empresa contratante enxerga
// os leads da própria campanha — precisa acompanhar a execução —, mas nunca os
// de outra empresa nem de outro vendedor.
function podeVer(lead, user) {
  if (user.role === "admin") return true;
  if (user.role === "vendedor") return user.entityId === lead.sellerId;
  if (user.role === "empresa") return user.entityId === lead.companyId;
  return false;
}

router.get("/leads", (req, res) => {
  const { role, entityId } = req.user;
  const { etapa, companyId } = req.query;

  let sql = "SELECT * FROM leads WHERE 1=1";
  const args = [];

  if (role === "vendedor") { sql += " AND sellerId = ?"; args.push(entityId); }
  else if (role === "empresa") { sql += " AND companyId = ?"; args.push(entityId); }
  else if (role !== "admin") return res.status(403).json({ error: "Sem permissão" });

  if (etapa && etapaValida(etapa)) { sql += " AND etapa = ?"; args.push(etapa); }
  if (companyId && role !== "empresa") { sql += " AND companyId = ?"; args.push(companyId); }
  if (req.query.campaignId) { sql += " AND campaignId = ?"; args.push(req.query.campaignId); }

  sql += " ORDER BY (proximaAcaoEm IS NULL), proximaAcaoEm ASC, atualizadoEm DESC LIMIT 500";
  res.json(db.prepare(sql).all(...args));
});

router.get("/leads/:id", (req, res) => {
  const lead = db.prepare("SELECT * FROM leads WHERE id = ?").get(req.params.id);
  if (!lead) return res.status(404).json({ error: "Lead não encontrado" });
  if (!podeVer(lead, req.user)) return res.status(403).json({ error: "Sem permissão" });

  const eventos = db.prepare("SELECT * FROM lead_events WHERE leadId = ? ORDER BY criadoEm DESC LIMIT 100").all(lead.id);
  res.json({ ...lead, eventos });
});

router.post("/leads/import", (req, res) => {
  const { role, entityId: companyId } = req.user;
  if (role !== "empresa") return res.status(403).json({ error: "Apenas a empresa pode importar listas" });
  const { campaignId, sellerId, sellerIds, linhas, autoDistribuir } = req.body || {};
  if (!campaignId) return res.status(400).json({ error: "Campanha é obrigatória" });
  if (!Array.isArray(linhas) || !linhas.length || linhas.length > 1000) return res.status(400).json({ error: "Envie entre 1 e 1.000 contatos" });
  const campanha = db.prepare("SELECT id FROM campaigns WHERE id = ? AND companyId = ?").get(campaignId, companyId);
  if (!campanha) return res.status(404).json({ error: "Campanha não encontrada" });

  // Pool de vendedores: auto-distribuir ou vendedor específico
  let sellerPool = [];
  if (Array.isArray(sellerIds) && sellerIds.length) {
    // Distribuir só entre os profissionais escolhidos (ex.: os da discadora),
    // e apenas os que de fato estão aprovados no time.
    const aprovados = new Set(db.prepare("SELECT sellerId FROM applications WHERE companyId = ? AND status = 'aprovado'").all(companyId).map((r) => r.sellerId));
    sellerPool = sellerIds.filter((id) => aprovados.has(id)).sort(() => Math.random() - 0.5);
    if (!sellerPool.length) return res.status(422).json({ error: "Nenhum dos profissionais escolhidos está aprovado no time" });
  } else if (autoDistribuir || !sellerId) {
    const rows = db.prepare("SELECT sellerId FROM applications WHERE companyId = ? AND status = 'aprovado'").all(companyId);
    sellerPool = rows.map((r) => r.sellerId).sort(() => Math.random() - 0.5);
    if (!sellerPool.length) return res.status(422).json({ error: "Nenhum profissional aprovado para distribuir" });
  } else {
    const vinculo = db.prepare("SELECT 1 FROM applications WHERE sellerId = ? AND companyId = ? AND status = 'aprovado'").get(sellerId, companyId);
    if (!vinculo) return res.status(422).json({ error: "O profissional escolhido não pertence ao time" });
    sellerPool = [sellerId];
  }

  const existentes = db.prepare("SELECT id, email, telefone FROM leads WHERE companyId = ?").all(companyId);
  // Mapas contato → id: quem chama (ex.: a discadora) recebe também o id do
  // lead que já existia, para usar a lista inteira sem duplicar o cadastro.
  const emails = new Map(), telefones = new Map();
  existentes.forEach((l) => {
    const e = String(l.email || "").trim().toLowerCase(), t = String(l.telefone || "").replace(/\D/g, "");
    if (e && !emails.has(e)) emails.set(e, l.id);
    if (t && !telefones.has(t)) telefones.set(t, l.id);
  });
  const validos = [], erros = [], idsExistentes = new Set(); let duplicados = 0, sellerIdx = 0;
  linhas.forEach((linha, indice) => {
    const nome = String(linha?.nome || "").trim(), email = String(linha?.email || "").trim().toLowerCase(), telefone = String(linha?.telefone || "").replace(/\D/g, "");
    if (!nome) return erros.push({ linha: indice + 2, erro: "Nome obrigatório" });
    if (!email && !telefone) return erros.push({ linha: indice + 2, erro: "Informe telefone ou e-mail" });
    const jaExiste = (email && emails.get(email)) || (telefone && telefones.get(telefone));
    if (jaExiste) { duplicados++; idsExistentes.add(jaExiste); return; }
    const leadId = uid();
    if (email) emails.set(email, leadId); if (telefone) telefones.set(telefone, leadId);
    const assignedSellerId = sellerPool[sellerIdx++ % sellerPool.length];
    validos.push({ ...linha, nome, email, telefone, sellerId: assignedSellerId, leadId });
  });
  const ts = agora();
  db.transaction(() => validos.forEach((l) => {
    const leadId = l.leadId;
    db.prepare(`INSERT INTO leads
      (id, sellerId, companyId, campaignId, nome, empresa, cargo, telefone, email, origem, etapa, valorEstimado, criadoEm, atualizadoEm)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'empresa', 'novo', ?, ?, ?)`)
      .run(leadId, l.sellerId, companyId, campaignId, l.nome, String(l.empresa || ""), String(l.cargo || ""), l.telefone, l.email, Number(l.valorEstimado) || 0, ts, ts);
    registrarEventoCampanha({ companyId, campaignId, tipo: "LEAD_CREATED", actorId: req.user.id, actorRole: role, sellerId: l.sellerId, leadId, source: "USER", dados: { origem: "importacao" }, criadoEm: ts });
  }))();
  // Auto-vincular leads importados a campanhas com incluirNovosAutomaticamente
  for (const l of validos) {
    if (l._leadId) vincularLeadAutomaticamente(l._leadId, companyId, campaignId);
  }
  // A importação pode acontecer com a empresa em outra tela, e o profissional
  // recebe leads sem ter pedido nada. Os dois precisam saber.
  const resumo = `${validos.length} importado(s)` +
    (duplicados ? `, ${duplicados} duplicado(s)` : "") +
    (erros.length ? `, ${erros.length} com erro` : "");
  const empUser = db.prepare("SELECT id FROM users WHERE entityId = ? AND role = 'empresa'").get(companyId);
  if (empUser) notificar(empUser.id, "importacao", "Importação de contatos concluída", `${resumo} de ${linhas.length} linha(s) enviada(s).`);
  // Notificar cada vendedor que recebeu contatos
  const porSeller = {};
  validos.forEach((l) => { porSeller[l.sellerId] = (porSeller[l.sellerId] || 0) + 1; });
  for (const [sid, qtd] of Object.entries(porSeller)) {
    const vendUser = db.prepare("SELECT id FROM users WHERE entityId = ? AND role = 'vendedor'").get(sid);
    if (vendUser) notificar(vendUser.id, "importacao", "Novos contatos na sua fila", `${qtd} contato(s) foram atribuídos a você.`);
  }

  const ids = validos.map((l) => l.leadId), novos = new Set(ids);
  res.json({
    totalRecebido: linhas.length, validos: validos.length, invalidos: erros.length, duplicados, ignorados: erros.length + duplicados, importados: validos.length, erros,
    ids, idsExistentes: [...idsExistentes].filter((id) => !novos.has(id)),
  });
});

// Redistribuir contatos abertos da campanha entre os profissionais aprovados
router.post("/leads/redistribuir", (req, res) => {
  const { role, entityId: companyId } = req.user;
  if (role !== "empresa") return res.status(403).json({ error: "Apenas a empresa pode redistribuir" });
  const { campaignId } = req.body || {};
  if (!campaignId) return res.status(400).json({ error: "campaignId obrigatório" });
  const campanha = db.prepare("SELECT id FROM campaigns WHERE id = ? AND companyId = ?").get(campaignId, companyId);
  if (!campanha) return res.status(404).json({ error: "Campanha não encontrada" });
  const rows = db.prepare("SELECT sellerId FROM applications WHERE companyId = ? AND status = 'aprovado'").all(companyId);
  const sellerPool = rows.map((r) => r.sellerId).sort(() => Math.random() - 0.5);
  if (!sellerPool.length) return res.status(422).json({ error: "Nenhum profissional aprovado" });
  const abertos = db.prepare("SELECT id FROM leads WHERE campaignId = ? AND etapa NOT IN ('ganho','fechado','perdido')").all(campaignId);
  if (!abertos.length) return res.json({ redistribuidos: 0 });
  const ts = agora();
  const upd = db.prepare("UPDATE leads SET sellerId = ?, atualizadoEm = ? WHERE id = ?");
  db.transaction(() => abertos.forEach((l, i) => upd.run(sellerPool[i % sellerPool.length], ts, l.id)))();
  res.json({ redistribuidos: abertos.length });
});

router.post("/leads", (req, res) => {
  const { role, entityId } = req.user;
  if (role !== "vendedor") return res.status(403).json({ error: "Apenas profissionais criam leads" });
  if (!exigirOportunidadesLiberadas(req, res)) return;

  const { companyId, campaignId, nome, empresa, cargo, telefone, email, valorEstimado } = req.body;
  if (!nome?.trim()) return res.status(400).json({ error: "Nome do contato é obrigatório" });
  if (!companyId) return res.status(400).json({ error: "Escolha a campanha ou empresa" });

  // O vendedor só cria lead para empresa na qual foi aprovado — senão daria
  // para inflar o próprio funil com empresas em que nem trabalha.
  const vinculo = db.prepare("SELECT status FROM applications WHERE sellerId = ? AND companyId = ?").get(entityId, companyId);
  if (vinculo?.status !== "aprovado")
    return res.status(403).json({ error: "Você ainda não foi aprovado nesta empresa" });

  if (campaignId) {
    const campanha = db.prepare("SELECT status, aceitaLeadProprio FROM campaigns WHERE id = ? AND companyId = ?").get(campaignId, companyId);
    if (!campanha) return res.status(404).json({ error: "Campanha não encontrada" });
    if (campanha.status !== "ativa") return res.status(422).json({ error: "Campanha não está ativa" });
    if (!campanha.aceitaLeadProprio) return res.status(422).json({ error: "Esta campanha não aceita leads próprios" });
  }

  const emailNormalizado = String(email || "").trim().toLowerCase();
  const telefoneNormalizado = String(telefone || "").replace(/\D/g, "");
  if (emailNormalizado || telefoneNormalizado) {
    const duplicado = db.prepare(`SELECT id, nome, etapa FROM leads WHERE companyId = ? AND
      ((? <> '' AND lower(trim(email)) = ?) OR (? <> '' AND replace(replace(replace(replace(replace(telefone, ' ', ''), '-', ''), '(', ''), ')', ''), '+', '') = ?))
      LIMIT 1`).get(companyId, emailNormalizado, emailNormalizado, telefoneNormalizado, telefoneNormalizado);
    if (duplicado) return res.status(409).json({ error: "Lead duplicado nesta empresa", duplicado });
  }

  const id = uid();
  const ts = agora();
  db.transaction(() => {
    db.prepare(`INSERT INTO leads (id, sellerId, companyId, campaignId, nome, empresa, cargo, telefone, email, etapa, valorEstimado, criadoEm, atualizadoEm)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'novo', ?, ?, ?)`)
      .run(id, entityId, companyId, campaignId || null, nome.trim(), empresa || "", cargo || "",
           telefoneNormalizado, emailNormalizado, Number(valorEstimado) || 0, ts, ts);
    if (campaignId) registrarEventoCampanha({ companyId, campaignId, tipo: "LEAD_CREATED", actorId: req.user.id, actorRole: role, sellerId: entityId, leadId: id, source: "USER", dados: { origem: "proprio" }, criadoEm: ts });
  })();

  vincularLeadAutomaticamente(id, companyId, campaignId || null);
  res.json({ id, etapa: "novo" });
});

router.patch("/leads/:id", (req, res) => {
  const lead = db.prepare("SELECT * FROM leads WHERE id = ?").get(req.params.id);
  if (!lead) return res.status(404).json({ error: "Lead não encontrado" });
  const isEmpresa = req.user.role === "empresa" && req.user.entityId === lead.companyId;
  const isVendedor = req.user.role === "vendedor" && req.user.entityId === lead.sellerId;
  if (!isEmpresa && !isVendedor && req.user.role !== "admin")
    return res.status(403).json({ error: "Sem permissão" });
  if (isVendedor && !exigirOportunidadesLiberadas(req, res, lead.sellerId)) return;

  const permitidos = ["nome", "empresa", "cargo", "telefone", "email", "valorEstimado", "proximaAcao", "proximaAcaoEm", "responsavelEtapaId"];
  const sets = [], vals = [];
  for (const [k, v] of Object.entries(req.body)) {
    if (permitidos.includes(k)) { sets.push(`${k} = ?`); vals.push(v); }
  }

  // Mudar de etapa é registrado na linha do tempo: o histórico do funil é o
  // que permite auditar a execução depois.
  const novaEtapa = req.body.etapa;
  if (novaEtapa) {
    // Etapas padrão ou etapa customizada da campanha
    const etapaOk = etapaValida(novaEtapa) || (lead.campaignId && (() => {
      const camp = db.prepare("SELECT etapasPipeline FROM campaigns WHERE id = ?").get(lead.campaignId);
      if (!camp) return false;
      try { const eps = JSON.parse(camp.etapasPipeline || "[]"); return eps.some((e) => e.id === novaEtapa || e.nome === novaEtapa); } catch { return false; }
    })());
    if (!etapaOk) return res.status(400).json({ error: "Etapa inválida" });
    if (novaEtapa === "perdido" && !String(req.body.motivoPerda || "").trim())
      return res.status(400).json({ error: `Informe o motivo da perda (${MOTIVOS_PERDA.slice(0, 3).join(", ")}…)` });
    // Ao mover para "ganho": valor da venda obrigatório; calcular comissão
    if (novaEtapa === "ganho" || novaEtapa === "fechado") {
      const valorVenda = Number(req.body.valorVenda) || 0;
      if (valorVenda <= 0) return res.status(400).json({ error: "Informe o valor da venda para registrar como Fechado/Ganho" });
      sets.push("valorVenda = ?"); vals.push(valorVenda);
      if (lead.campaignId) {
        const camp = db.prepare("SELECT percentualComissao FROM campaigns WHERE id = ?").get(lead.campaignId);
        if (camp && Number(camp.percentualComissao) > 0) {
          const comissao = Math.round(valorVenda * Number(camp.percentualComissao) / 100 * 100) / 100;
          sets.push("comissaoCalculada = ?"); vals.push(comissao);
        }
      }
    }
    sets.push("etapa = ?"); vals.push(novaEtapa);
    if (req.body.motivoPerda) { sets.push("motivoPerda = ?"); vals.push(String(req.body.motivoPerda).slice(0, 120)); }
  }

  if (!sets.length) return res.status(400).json({ error: "Nenhum campo válido" });

  sets.push("atualizadoEm = ?"); vals.push(agora()); vals.push(lead.id);

  db.transaction(() => {
    db.prepare(`UPDATE leads SET ${sets.join(", ")} WHERE id = ?`).run(...vals);
    if (novaEtapa && novaEtapa !== lead.etapa) {
      db.prepare(`INSERT INTO lead_events (id, leadId, sellerId, tipo, observacao, etapaAntes, etapaDepois, criadoEm)
                  VALUES (?, ?, ?, 'etapa', ?, ?, ?, ?)`)
        .run(uid(), lead.id, lead.sellerId, req.body.motivoPerda || "", lead.etapa, novaEtapa, agora());
    }
  })();

  res.json({ ok: true, etapa: novaEtapa || lead.etapa });
});

// Registrar uma interação. É aqui que a execução vira evidência.
router.post("/leads/:id/eventos", (req, res) => {
  const lead = db.prepare("SELECT * FROM leads WHERE id = ?").get(req.params.id);
  if (!lead) return res.status(404).json({ error: "Lead não encontrado" });
  if (req.user.role !== "vendedor" || req.user.entityId !== lead.sellerId)
    return res.status(403).json({ error: "Sem permissão" });
  if (!exigirOportunidadesLiberadas(req, res, lead.sellerId)) return;

  const { tipo, resultado, duracao, valor, observacao, proximaAcao, proximaAcaoEm } = req.body;
  const def = TIPOS_EVENTO[tipo];
  if (!def) return res.status(400).json({ error: "Tipo de interação inválido" });

  for (const campo of def.exige) {
    if (!String(req.body[campo] ?? "").trim())
      return res.status(400).json({ error: `Campo "${campo}" é obrigatório para ${def.nome}` });
  }

  const ts = agora();
  const id = uid();

  db.transaction(() => {
    db.prepare(`INSERT INTO lead_events (id, leadId, sellerId, tipo, resultado, duracao, valor, observacao, criadoEm)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, lead.id, lead.sellerId, tipo, String(resultado || "").slice(0, 40),
           Number(duracao) || 0, Number(valor) || 0, String(observacao || "").slice(0, 500), ts);

    // Primeiro contato move o lead sozinho: registrar a ligação e ter de
    // arrastar a etapa na mão seria trabalho duplicado.
    const avanca = lead.etapa === "novo" && ["ligacao", "whatsapp", "email"].includes(tipo);
    const campos = ["atualizadoEm = ?"];
    const args = [ts];
    if (avanca) { campos.push("etapa = ?"); args.push("contatado"); }
    if (proximaAcao !== undefined) { campos.push("proximaAcao = ?"); args.push(String(proximaAcao).slice(0, 160)); }
    if (proximaAcaoEm !== undefined) { campos.push("proximaAcaoEm = ?"); args.push(Number(proximaAcaoEm) || null); }
    args.push(lead.id);
    db.prepare(`UPDATE leads SET ${campos.join(", ")} WHERE id = ?`).run(...args);
  })();

  res.json({ id, ok: true });
});

// Resumo do funil, para a Home do vendedor.
router.get("/leads-resumo", (req, res) => {
  const { role, entityId } = req.user;
  if (role !== "vendedor") return res.status(403).json({ error: "Apenas profissionais" });

  const porEtapa = {};
  db.prepare("SELECT etapa, COUNT(*) n, SUM(valorEstimado) v FROM leads WHERE sellerId = ? GROUP BY etapa")
    .all(entityId).forEach((r) => { porEtapa[r.etapa] = { quantidade: r.n, valor: r.v || 0 }; });

  const agoraTs = agora();
  const atrasados = db.prepare(
    "SELECT COUNT(*) n FROM leads WHERE sellerId = ? AND proximaAcaoEm IS NOT NULL AND proximaAcaoEm < ? AND etapa NOT IN ('ganho','perdido')"
  ).get(entityId, agoraTs).n;

  const hoje = db.prepare(
    "SELECT COUNT(*) n FROM lead_events WHERE sellerId = ? AND criadoEm > ?"
  ).get(entityId, agoraTs - 86400000).n;

  res.json({ porEtapa, atrasados, interacoesUltimas24h: hoje, etapas: ETAPAS });
});

// Painel de comissionamento — visão da empresa
router.get("/leads/comissoes", (req, res) => {
  const { role, entityId } = req.user;
  if (role !== "empresa" && role !== "admin") return res.status(403).json({ error: "Apenas empresas" });

  const companyId = role === "empresa" ? entityId : req.query.companyId;
  if (!companyId) return res.status(400).json({ error: "companyId obrigatório para admin" });

  const rows = db.prepare(`
    SELECT l.id, l.nome, l.sellerId, l.campaignId, l.valorVenda, l.comissaoCalculada, l.etapa, l.atualizadoEm,
           s.nome AS sellerNome, c.titulo AS campanhaTitulo, c.percentualComissao
    FROM leads l
    JOIN sellers s ON s.id = l.sellerId
    LEFT JOIN campaigns c ON c.id = l.campaignId
    WHERE l.companyId = ? AND l.etapa IN ('ganho', 'fechado') AND l.valorVenda > 0
    ORDER BY l.atualizadoEm DESC
  `).all(companyId);

  // Agrupa por vendedor
  const porVendedor = {};
  for (const r of rows) {
    if (!porVendedor[r.sellerId]) porVendedor[r.sellerId] = { sellerId: r.sellerId, nome: r.sellerNome, fechamentos: 0, totalVendas: 0, totalComissoes: 0, leads: [] };
    const v = porVendedor[r.sellerId];
    v.fechamentos++;
    v.totalVendas += Number(r.valorVenda) || 0;
    v.totalComissoes += Number(r.comissaoCalculada) || 0;
    v.leads.push(r);
  }

  res.json({ vendedores: Object.values(porVendedor), total: rows.length });
});

// ── Fase 02: Qualificação do lead ──────────────────────────────────────
router.post("/leads/:id/qualificar", (req, res) => {
  const lead = db.prepare("SELECT * FROM leads WHERE id = ?").get(req.params.id);
  if (!lead) return res.status(404).json({ error: "Lead não encontrado" });
  if (!podeVer(lead, req.user)) return res.status(403).json({ error: "Sem permissão" });

  const { respostas } = req.body;
  if (!Array.isArray(respostas)) return res.status(400).json({ error: "respostas obrigatório (array)" });

  // Buscar critérios da campanha
  let criterios = [];
  if (lead.campaignId) {
    const campanha = db.prepare("SELECT criteriosQualificacaoLeads FROM campaigns WHERE id = ?").get(lead.campaignId);
    try { criterios = JSON.parse(campanha?.criteriosQualificacaoLeads || "[]"); } catch { criterios = []; }
  }

  const resultado = calcularScore(respostas, criterios);

  db.prepare(`UPDATE leads SET qualificacaoRespostas = ?, qualificacaoScore = ?, qualificacaoClassificacao = ? WHERE id = ?`)
    .run(JSON.stringify(respostas), resultado.score, resultado.classificacao, lead.id);

  // Registrar evento
  db.prepare(`INSERT INTO lead_events (id, leadId, tipo, dados, criadoEm) VALUES (?, ?, 'qualificacao', ?, ?)`)
    .run(uid(), lead.id, JSON.stringify({ score: resultado.score, classificacao: resultado.classificacao }), agora());

  res.json(resultado);
});

// ── Fase 02: Próxima atividade recomendada ─────────────────────────────
router.get("/leads/:id/proxima-atividade", (req, res) => {
  const lead = db.prepare("SELECT * FROM leads WHERE id = ?").get(req.params.id);
  if (!lead) return res.status(404).json({ error: "Lead não encontrado" });
  if (!podeVer(lead, req.user)) return res.status(403).json({ error: "Sem permissão" });

  let campanha = null;
  if (lead.campaignId) {
    campanha = db.prepare("SELECT objetivo, tarefas, acoesAtivas, confirmacaoContato FROM campaigns WHERE id = ?").get(lead.campaignId);
  }

  const eventos = db.prepare("SELECT tipo, dados, criadoEm FROM lead_events WHERE leadId = ? ORDER BY criadoEm DESC LIMIT 20").all(lead.id);
  const ultimoEvento = eventos[0];
  const acoesAtivas = JSON.parse(campanha?.acoesAtivas || "[]");
  const confirmacao = JSON.parse(campanha?.confirmacaoContato || "{}");

  // Lógica determinística de próxima atividade
  const recomendacao = { acao: null, motivo: "", prioridade: "normal" };

  if (lead.etapa === "novo" || lead.etapa === "contato") {
    if (acoesAtivas.includes("contato") || acoesAtivas.includes("ligacao")) {
      recomendacao.acao = acoesAtivas.includes("ligacao") ? "ligacao" : "contato";
      recomendacao.motivo = "Primeiro contato com o lead.";
      recomendacao.prioridade = "alta";
    }
  } else if (lead.etapa === "qualificacao") {
    const qualScore = Number(lead.qualificacaoScore) || 0;
    if (qualScore >= 70 && acoesAtivas.includes("agendamento")) {
      recomendacao.acao = "agendamento";
      recomendacao.motivo = "Lead qualificado com score alto. Agende a reunião.";
      recomendacao.prioridade = "alta";
    } else {
      recomendacao.acao = "follow";
      recomendacao.motivo = "Continue o follow-up para qualificar melhor.";
    }
  } else if (lead.etapa === "agendamento" || lead.etapa === "reuniao") {
    if (confirmacao.habilitada && lead.confirmacaoStatus === "nao_enviada") {
      recomendacao.acao = "confirmacao";
      recomendacao.motivo = "Envie a confirmação de contato ao cliente.";
      recomendacao.prioridade = "alta";
    } else if (acoesAtivas.includes("realizada")) {
      recomendacao.acao = "realizada";
      recomendacao.motivo = "Registre a reunião realizada.";
    }
  } else if (lead.etapa === "proposta" || lead.etapa === "negociacao") {
    if (acoesAtivas.includes("venda")) {
      recomendacao.acao = "venda";
      recomendacao.motivo = "Registre a venda quando confirmada.";
    } else {
      recomendacao.acao = "follow";
      recomendacao.motivo = "Acompanhe a decisão do cliente.";
    }
  }

  res.json({ recomendacao, etapaAtual: lead.etapa, qualificacaoScore: lead.qualificacaoScore || 0 });
});

// ── Fase 02: Atualizar origem do lead ──────────────────────────────────
router.patch("/leads/:id/origem", (req, res) => {
  const lead = db.prepare("SELECT * FROM leads WHERE id = ?").get(req.params.id);
  if (!lead) return res.status(404).json({ error: "Lead não encontrado" });
  if (!podeVer(lead, req.user)) return res.status(403).json({ error: "Sem permissão" });

  const { origem } = req.body;
  if (!["empresa", "profissional", "indicacao", "loja"].includes(origem))
    return res.status(400).json({ error: "Origem inválida" });

  db.prepare("UPDATE leads SET origemLead = ? WHERE id = ?").run(origem, lead.id);
  res.json({ ok: true, origem });
});

// ── Fase 02: Classificar e rotear lead ────────────────────────────────
router.post("/leads/:id/classificar", (req, res) => {
  const lead = db.prepare("SELECT * FROM leads WHERE id = ?").get(req.params.id);
  if (!lead) return res.status(404).json({ error: "Lead não encontrado" });
  if (!podeVer(lead, req.user)) return res.status(403).json({ error: "Sem permissão" });

  const score = Number(lead.qualificacaoScore) || 0;
  const classificacao = classificarPrioridade(score);

  // Buscar critérios da campanha para roteamento
  let funcaoDestino = null;
  if (lead.campaignId) {
    const camp = db.prepare("SELECT criteriosQualificacaoLeads, funcao FROM campaigns WHERE id = ?").get(lead.campaignId);
    const criterios = JSON.parse(camp?.criteriosQualificacaoLeads || "[]");
    const temEliminatoria = criterios.some((c) => c.eliminatoria);

    if (classificacao === "alta") {
      funcaoDestino = "closer";
    } else if (classificacao === "media") {
      funcaoDestino = camp?.funcao || "sdr";
    } else {
      funcaoDestino = "sdr";
    }
  }

  db.prepare("UPDATE leads SET qualificacaoClassificacao = ? WHERE id = ?").run(classificacao, lead.id);

  // Rotear: encontrar profissional disponível com a função adequada
  let roteadoPara = null;
  if (funcaoDestino && lead.campaignId) {
    const seller = db.prepare(`
      SELECT cs.sellerId FROM campaign_sellers cs
      JOIN sellers s ON s.id = cs.sellerId
      WHERE cs.campaignId = ? AND cs.status = 'aprovado' AND s.funcao = ?
      ORDER BY RANDOM() LIMIT 1
    `).get(lead.campaignId, funcaoDestino);

    if (seller) {
      db.prepare("UPDATE leads SET responsavelEtapaId = ? WHERE id = ?").run(seller.sellerId, lead.id);
      roteadoPara = seller.sellerId;
    }
  }

  db.prepare("INSERT INTO lead_events (id, leadId, tipo, dados, criadoEm) VALUES (?, ?, 'classificacao', ?, ?)")
    .run(uid(), lead.id, JSON.stringify({ classificacao, funcaoDestino, roteadoPara }), agora());

  res.json({ classificacao, funcaoDestino, roteadoPara });
});

// ── Fase 02: Handoff para closer ──────────────────────────────────────
router.post("/leads/:id/handoff", (req, res) => {
  const lead = db.prepare("SELECT * FROM leads WHERE id = ?").get(req.params.id);
  if (!lead) return res.status(404).json({ error: "Lead não encontrado" });
  if (!podeVer(lead, req.user)) return res.status(403).json({ error: "Sem permissão" });

  const { closerId, motivo } = req.body;

  // Encontrar closer: informado ou buscar na campanha
  let targetCloser = closerId;
  if (!targetCloser && lead.campaignId) {
    const seller = db.prepare(`
      SELECT cs.sellerId FROM campaign_sellers cs
      JOIN sellers s ON s.id = cs.sellerId
      WHERE cs.campaignId = ? AND cs.status = 'aprovado' AND s.funcao = 'closer'
      ORDER BY RANDOM() LIMIT 1
    `).get(lead.campaignId);
    targetCloser = seller?.sellerId;
  }

  if (!targetCloser) return res.status(400).json({ error: "Nenhum closer disponível na campanha" });

  // Avançar etapa e transferir responsabilidade
  db.prepare("UPDATE leads SET etapa = 'negociacao', responsavelEtapaId = ? WHERE id = ?")
    .run(targetCloser, lead.id);

  db.prepare("INSERT INTO lead_events (id, leadId, tipo, dados, criadoEm) VALUES (?, ?, 'handoff', ?, ?)")
    .run(uid(), lead.id, JSON.stringify({ de: req.user.entityId, para: targetCloser, motivo: motivo || "Lead qualificado para fechamento" }), agora());

  // Notificar o closer
  notificar(targetCloser, "lead", "Novo lead para fechamento", `O lead "${lead.nome || "sem nome"}" foi transferido para você.`);

  res.json({ ok: true, closerId: targetCloser, etapa: "negociacao" });
});

// ── Ficha de qualificação revitalizada ────────────────────────────────────

// Salva rascunho da ficha
router.patch("/leads/:id/ficha", (req, res) => {
  const lead = db.prepare("SELECT * FROM leads WHERE id = ?").get(req.params.id);
  if (!lead) return res.status(404).json({ error: "Lead não encontrado" });
  if (!podeVer(lead, req.user)) return res.status(403).json({ error: "Sem permissão" });

  const { ficha } = req.body;
  if (!ficha || typeof ficha !== "object") return res.status(400).json({ error: "ficha obrigatória" });

  const fichaJson = JSON.stringify(ficha);
  const novoStatus = lead.fichaStatus === "nao_iniciada" ? "em_preenchimento" : lead.fichaStatus;

  db.prepare("UPDATE leads SET fichaQualificacao = ?, fichaStatus = ? WHERE id = ?")
    .run(fichaJson, novoStatus, lead.id);

  res.json({ ok: true, status: novoStatus });
});

// Envia ficha para análise da IA
router.post("/leads/:id/ficha/enviar", async (req, res) => {
  const lead = db.prepare("SELECT * FROM leads WHERE id = ?").get(req.params.id);
  if (!lead) return res.status(404).json({ error: "Lead não encontrado" });
  if (!podeVer(lead, req.user)) return res.status(403).json({ error: "Sem permissão" });

  const { ficha } = req.body;
  const fichaAtual = ficha || (() => { try { return JSON.parse(lead.fichaQualificacao || "{}"); } catch { return {}; } })();

  let config = {};
  if (lead.campaignId) {
    const camp = db.prepare("SELECT configQualificacaoLeads, produto, icp FROM campaigns WHERE id = ?").get(lead.campaignId);
    try { config = JSON.parse(camp?.configQualificacaoLeads || "{}"); } catch { config = {}; }
  }

  const obrigatoriosFaltando = verificarObrigatorios(fichaAtual, config);
  const { percentual } = calcularPreenchimentoFicha(fichaAtual, config);
  const percentualMinimo = Number(config.percentualMinimo) || 70;

  // Análise com IA se tiver API key
  let resumoIA = "";
  let criteriosAnalisados = [];
  let proximaAcao = "";
  let aderencia = percentual;

  if (process.env.ANTHROPIC_API_KEY && config.ativa) {
    try {
      const { default: Anthropic } = await import("@anthropic-ai/sdk");
      const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 0, timeout: 25000 });

      const prompt = `Analise a ficha de qualificação de lead abaixo e retorne JSON com:
- aderencia: número 0-100 indicando o grau de aderência ao perfil ideal
- resumo: texto curto (2-3 frases) sobre o potencial do lead
- criteriosAnalisados: array de {nome, aderencia} com análise por critério configurado
- proximaAcao: texto curto com recomendação de próxima ação

Configuração da campanha: ${JSON.stringify({ produto: config.produto, percentualMinimo, criteriosIA: config.criteriosIA })}
Ficha preenchida: ${JSON.stringify(fichaAtual)}
Obrigatórios faltando: ${JSON.stringify(obrigatoriosFaltando)}
Percentual de preenchimento: ${percentual}%`;

      const msg = await client.messages.create({
        model: "claude-haiku-4-5",
        max_tokens: 600,
        messages: [{ role: "user", content: prompt }],
      });

      const txt = msg.content[0]?.text || "";
      const match = txt.match(/\{[\s\S]*\}/);
      if (match) {
        const parsed = JSON.parse(match[0]);
        aderencia = Number(parsed.aderencia) || percentual;
        resumoIA = parsed.resumo || "";
        criteriosAnalisados = parsed.criteriosAnalisados || [];
        proximaAcao = parsed.proximaAcao || "";
      }
    } catch { /* usa fallback */ }
  }

  const statusQualificacao = obrigatoriosFaltando.length > 0
    ? "nao_qualificado"
    : aderencia >= percentualMinimo
    ? "qualificado"
    : "nao_qualificado";

  const fichaFinal = {
    ...fichaAtual,
    statusQualificacao,
    aderencia,
    resumoIA,
    criteriosAnalisados,
    proximaAcao,
    obrigatoriosFaltando,
    analisadoEm: agora(),
  };

  db.prepare("UPDATE leads SET fichaQualificacao = ?, fichaStatus = ?, fichaAderencia = ? WHERE id = ?")
    .run(JSON.stringify(fichaFinal), statusQualificacao, aderencia, lead.id);

  db.prepare("INSERT INTO lead_events (id, leadId, tipo, dados, criadoEm) VALUES (?, ?, 'ficha_analisada', ?, ?)")
    .run(uid(), lead.id, JSON.stringify({ aderencia, status: statusQualificacao }), agora());

  res.json({ status: statusQualificacao, aderencia, resumoIA, criteriosAnalisados, proximaAcao, obrigatoriosFaltando, analisadoEm: fichaFinal.analisadoEm });
});

// Lista fichas da campanha (visão empresa)
router.get("/campaigns/:campaignId/fichas", (req, res) => {
  const { campaignId } = req.params;
  const { status } = req.query;

  if (req.user.role === "empresa") {
    const camp = db.prepare("SELECT companyId FROM campaigns WHERE id = ?").get(campaignId);
    if (!camp || camp.companyId !== req.user.entityId) return res.status(403).json({ error: "Sem permissão" });
  } else if (req.user.role !== "admin") {
    return res.status(403).json({ error: "Sem permissão" });
  }

  let sql = "SELECT id, nome, whatsapp, etapa, fichaStatus, fichaAderencia, fichaQualificacao, qualificacaoEm FROM leads WHERE campaignId = ?";
  const params = [campaignId];
  if (status) { sql += " AND fichaStatus = ?"; params.push(status); }
  sql += " ORDER BY fichaAderencia DESC, criadoEm DESC";

  const leads = db.prepare(sql).all(...params);
  res.json(leads);
});

export default router;
