// Gestão Interna — Meu Time, Metas e Desempenho, Fechamentos.
import { Router } from "express";
import db, { uid } from "../db.js";
import { randomBytes } from "crypto";
import { sendEmail } from "../services/email.js";
import { notificar } from "./notifications.js";
import * as pedidos from "../services/pedidos.js";
import { conexaoErp, buscarContatos } from "../services/erp.js";
import { armazenamentoDisponivel, salvar, lerBuffer, remover, ArquivoGrandeDemais } from "../services/arquivos.js";
import { normalizarPedido, totais, editavel } from "../../shared/pedidos.js";
import { normalizarServicos } from "../../shared/onboarding.js";
import Anthropic from "@anthropic-ai/sdk";

const router = Router();

function garantirTabelas() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS departments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      companyId TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT,
      isActive INTEGER DEFAULT 1,
      createdAt INTEGER NOT NULL,
      updatedAt INTEGER NOT NULL
    )
  `);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_dept_company ON departments(companyId)`);

  db.exec(`
    CREATE TABLE IF NOT EXISTS internal_team (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      companyId TEXT NOT NULL,
      userId TEXT,
      name TEXT NOT NULL,
      email TEXT,
      phone TEXT,
      photo TEXT,
      role TEXT DEFAULT 'colaborador',
      jobTitle TEXT DEFAULT 'Vendedor',
      departmentId INTEGER REFERENCES departments(id),
      managerId INTEGER REFERENCES internal_team(id),
      startDate INTEGER,
      weeklyHours REAL,
      compensationModel TEXT DEFAULT 'nao_informado',
      baseSalary REAL,
      commissionPercent REAL,
      taskRate REAL,
      compensationNotes TEXT,
      accessLevel TEXT DEFAULT 'colaborador',
      permissions TEXT,
      status TEXT DEFAULT 'active',
      inviteToken TEXT,
      inviteExpiresAt INTEGER,
      inviteSentAt INTEGER,
      inviteAcceptedAt INTEGER,
      lastActivityAt INTEGER,
      deactivatedAt INTEGER,
      createdAt INTEGER NOT NULL,
      updatedAt INTEGER NOT NULL
    )
  `);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_it_company ON internal_team(companyId)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_it_user ON internal_team(userId)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_it_status ON internal_team(status)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_it_invite ON internal_team(inviteToken)`);

  db.exec(`
    CREATE TABLE IF NOT EXISTS goals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      companyId TEXT NOT NULL,
      name TEXT NOT NULL,
      indicatorType TEXT NOT NULL,
      targetValue REAL NOT NULL,
      currentValue REAL DEFAULT 0,
      scope TEXT DEFAULT 'individual',
      assigneeId INTEGER,
      departmentId INTEGER,
      startDate INTEGER NOT NULL,
      endDate INTEGER NOT NULL,
      recurrence TEXT,
      status TEXT DEFAULT 'in_progress',
      createdById TEXT,
      createdAt INTEGER NOT NULL,
      updatedAt INTEGER NOT NULL
    )
  `);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_goals_company ON goals(companyId)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_goals_assignee ON goals(assigneeId)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_goals_status ON goals(status)`);

  db.exec(`
    CREATE TABLE IF NOT EXISTS closing_pipeline_stages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      companyId TEXT NOT NULL,
      name TEXT NOT NULL,
      color TEXT DEFAULT '#318CE7',
      position INTEGER DEFAULT 0,
      isInitial INTEGER DEFAULT 0,
      isCompletion INTEGER DEFAULT 0,
      isArchived INTEGER DEFAULT 0,
      createdAt INTEGER NOT NULL,
      updatedAt INTEGER NOT NULL
    )
  `);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_cps_company ON closing_pipeline_stages(companyId)`);

  db.exec(`
    CREATE TABLE IF NOT EXISTS closings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      companyId TEXT NOT NULL,
      clientName TEXT NOT NULL,
      clientEmail TEXT,
      clientPhone TEXT,
      leadId TEXT,
      dealId TEXT,
      productOrService TEXT,
      description TEXT,
      sellerId INTEGER,
      sellerName TEXT,
      origin TEXT DEFAULT 'internal',
      campaignId TEXT,
      totalValue REAL NOT NULL DEFAULT 0,
      currency TEXT DEFAULT 'BRL',
      closingDate INTEGER NOT NULL,
      paymentMethod TEXT,
      commissionValue REAL,
      commissionPercent REAL,
      notes TEXT,
      attachments TEXT,
      validationStatus TEXT DEFAULT 'pending',
      validatedById TEXT,
      validatedAt INTEGER,
      validationNotes TEXT,
      stageId INTEGER REFERENCES closing_pipeline_stages(id),
      customFields TEXT,
      createdById TEXT,
      createdAt INTEGER NOT NULL,
      updatedAt INTEGER NOT NULL
    )
  `);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_cls_company ON closings(companyId)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_cls_seller ON closings(sellerId)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_cls_stage ON closings(stageId)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_cls_validation ON closings(validationStatus)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_cls_date ON closings(closingDate)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_cls_deal ON closings(dealId)`);

  db.exec(`
    CREATE TABLE IF NOT EXISTS closing_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      closingId INTEGER NOT NULL REFERENCES closings(id) ON DELETE CASCADE,
      action TEXT NOT NULL,
      fromStageId INTEGER,
      toStageId INTEGER,
      fromStatus TEXT,
      toStatus TEXT,
      notes TEXT,
      performedById TEXT,
      performedByName TEXT,
      createdAt INTEGER NOT NULL
    )
  `);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_clh_closing ON closing_history(closingId)`);

  // ── Fechamentos v2: colunas aditivas (registros antigos seguem válidos) ──
  const colunaSeFaltar = (tabela, coluna, def) => {
    if (!db.prepare(`PRAGMA table_info(${tabela})`).all().some((c) => c.name === coluna)) db.exec(`ALTER TABLE ${tabela} ADD COLUMN ${coluna} ${def}`);
  };
  for (const [col, def] of [
    ["numero", "INTEGER"], ["requestKey", "TEXT"], ["pedidoId", "TEXT"], ["conversaId", "TEXT"],
    ["clientDocument", "TEXT"], ["clientAddress", "TEXT"], ["erpClientId", "TEXT"],
    ["itens", "TEXT NOT NULL DEFAULT '[]'"], ["subtotal", "REAL"], ["discountValue", "REAL NOT NULL DEFAULT 0"],
    ["discountStatus", "TEXT NOT NULL DEFAULT 'none'"], ["paymentTerms", "TEXT"], ["paymentDueDate", "INTEGER"],
    ["receivedValue", "REAL NOT NULL DEFAULT 0"], ["payments", "TEXT NOT NULL DEFAULT '[]'"],
    ["professionals", "TEXT NOT NULL DEFAULT '[]'"], ["documents", "TEXT NOT NULL DEFAULT '[]'"],
    ["deliveryDate", "INTEGER"], ["fontes", "TEXT NOT NULL DEFAULT '[]'"], ["cancelledAt", "INTEGER"],
    ["alertas", "TEXT NOT NULL DEFAULT '{}'"],
  ]) colunaSeFaltar("closings", col, def);
  for (const [col, def] of [["responsibleId", "INTEGER"], ["slaDays", "INTEGER"], ["autoTasks", "TEXT NOT NULL DEFAULT '[]'"]])
    colunaSeFaltar("closing_pipeline_stages", col, def);
  // Numera vendas antigas na ordem em que foram criadas.
  const semNumero = db.prepare("SELECT id, companyId FROM closings WHERE numero IS NULL ORDER BY createdAt ASC").all();
  if (semNumero.length) db.transaction(() => {
    for (const r of semNumero) {
      const n = (db.prepare("SELECT MAX(numero) AS n FROM closings WHERE companyId = ?").get(r.companyId).n || 0) + 1;
      db.prepare("UPDATE closings SET numero = ? WHERE id = ?").run(n, r.id);
    }
  })();
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS uq_cls_numero ON closings(companyId, numero)`);
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS uq_cls_request ON closings(companyId, requestKey) WHERE requestKey IS NOT NULL`);
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS uq_cls_pedido ON closings(companyId, pedidoId) WHERE pedidoId IS NOT NULL`);
  db.exec(`
    CREATE TABLE IF NOT EXISTS closing_settings (
      companyId TEXT PRIMARY KEY,
      template TEXT NOT NULL DEFAULT 'personalizado',
      automacoes TEXT NOT NULL DEFAULT '{}',
      limiteDesconto REAL NOT NULL DEFAULT 10,
      updatedAt INTEGER NOT NULL
    )
  `);

  // ── Tarefas do time interno (simples — usadas em Meu Time) ──
  db.exec(`
    CREATE TABLE IF NOT EXISTS team_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      companyId TEXT NOT NULL,
      memberId INTEGER NOT NULL REFERENCES internal_team(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT,
      estimatedHours REAL,
      status TEXT DEFAULT 'pending',
      priority TEXT DEFAULT 'normal',
      dueDate INTEGER,
      completedAt INTEGER,
      createdById TEXT,
      createdAt INTEGER NOT NULL,
      updatedAt INTEGER NOT NULL
    )
  `);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_tt_company ON team_tasks(companyId)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_tt_member ON team_tasks(memberId)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_tt_status ON team_tasks(status)`);

  // ── Gestão de Tarefas completa ──
  db.exec(`
    CREATE TABLE IF NOT EXISTS gestao_tarefas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      companyId TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      instructions TEXT,
      category TEXT,
      tipo TEXT NOT NULL DEFAULT 'unica',
      recorrencia TEXT,
      quantidadeMeta INTEGER,
      responsaveis TEXT NOT NULL DEFAULT '[]',
      startDate INTEGER,
      dueDate INTEGER,
      estimatedHours REAL,
      registeredHours REAL NOT NULL DEFAULT 0,
      priority TEXT NOT NULL DEFAULT 'normal',
      status TEXT NOT NULL DEFAULT 'pending',
      validationType TEXT NOT NULL DEFAULT 'self',
      checklist TEXT NOT NULL DEFAULT '[]',
      criterios TEXT,
      vinculo TEXT,
      templateId INTEGER,
      bonificacao REAL,
      comentarios TEXT NOT NULL DEFAULT '[]',
      evidencias TEXT NOT NULL DEFAULT '[]',
      completedAt INTEGER,
      returnedAt INTEGER,
      returnedReason TEXT,
      createdById TEXT,
      createdAt INTEGER NOT NULL,
      updatedAt INTEGER NOT NULL
    )
  `);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_gt_company ON gestao_tarefas(companyId)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_gt_status ON gestao_tarefas(status)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_gt_due ON gestao_tarefas(dueDate)`);

  db.exec(`
    CREATE TABLE IF NOT EXISTS gestao_tarefa_modelos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      companyId TEXT,
      titulo TEXT NOT NULL,
      dados TEXT NOT NULL DEFAULT '{}',
      builtin INTEGER NOT NULL DEFAULT 0,
      createdAt INTEGER NOT NULL
    )
  `);
}

try { garantirTabelas(); } catch (e) { console.error("[gestao-interna] erro ao criar tabelas:", e.message); }

// A sessão da empresa guarda o id dela em `entityId`. Só a empresa acessa a Gestão interna.
const getCompanyId = (req) => (req.user?.role === "empresa" ? req.user.entityId : null);
router.use("/gestao", (req, res, next) => (getCompanyId(req) ? next() : res.status(403).json({ error: "Apenas a empresa acessa a Gestão interna." })));

// ═══════════════════════════════════════════════════════════════
// DEPARTAMENTOS
// ═══════════════════════════════════════════════════════════════

router.get("/gestao/departments", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const rows = db.prepare("SELECT * FROM departments WHERE companyId = ? AND isActive = 1 ORDER BY name ASC").all(companyId);
    res.json(rows);
  } catch (e) { res.json([]); }
});

router.post("/gestao/departments", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { name, description } = req.body;
    if (!name) return res.status(400).json({ error: "Nome é obrigatório." });
    const now = Date.now();
    const result = db.prepare(
      "INSERT INTO departments (companyId, name, description, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?)"
    ).run(companyId, name, description || null, now, now);
    res.json({ success: true, id: Number(result.lastInsertRowid) });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.patch("/gestao/departments/:id", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { name, description, isActive } = req.body;
    const sets = []; const params = [];
    if (name !== undefined) { sets.push("name = ?"); params.push(name); }
    if (description !== undefined) { sets.push("description = ?"); params.push(description); }
    if (isActive !== undefined) { sets.push("isActive = ?"); params.push(isActive ? 1 : 0); }
    if (!sets.length) return res.json({ success: true });
    sets.push("updatedAt = ?"); params.push(Date.now());
    params.push(req.params.id, companyId);
    db.prepare(`UPDATE departments SET ${sets.join(", ")} WHERE id = ? AND companyId = ?`).run(...params);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ═══════════════════════════════════════════════════════════════
// MEU TIME
// ═══════════════════════════════════════════════════════════════

router.get("/gestao/team", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { status, departmentId, role, search } = req.query;
    let sql = "SELECT t.*, d.name as departmentName FROM internal_team t LEFT JOIN departments d ON t.departmentId = d.id WHERE t.companyId = ?";
    const params = [companyId];
    if (status) { sql += " AND t.status = ?"; params.push(status); }
    if (departmentId) { sql += " AND t.departmentId = ?"; params.push(Number(departmentId)); }
    if (role) { sql += " AND t.jobTitle = ?"; params.push(role); }
    if (search) {
      sql += " AND (t.name LIKE '%' || ? || '%' OR t.email LIKE '%' || ? || '%' OR t.jobTitle LIKE '%' || ? || '%')";
      params.push(search, search, search);
    }
    sql += " ORDER BY t.name ASC";
    const rows = db.prepare(sql).all(...params);
    res.json(rows);
  } catch (e) { res.json([]); }
});

router.get("/gestao/team-stats", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const rows = db.prepare("SELECT status, COUNT(*) as cnt FROM internal_team WHERE companyId = ? GROUP BY status").all(companyId);
    const stats = { total: 0, active: 0, pending: 0, invited: 0, deactivated: 0, tasksInProgress: 0, tasksDone: 0 };
    for (const r of rows) {
      stats.total += r.cnt;
      if (r.status === "active") stats.active = r.cnt;
      else if (r.status === "pending_invite" || r.status === "invited") { stats.pending += r.cnt; stats.invited += r.cnt; }
      else if (r.status === "deactivated") stats.deactivated = r.cnt;
    }
    try {
      const tRows = db.prepare("SELECT status, COUNT(*) as cnt FROM team_tasks WHERE companyId = ? GROUP BY status").all(companyId);
      for (const r of tRows) {
        if (r.status === "in_progress") stats.tasksInProgress = r.cnt;
        if (r.status === "done") stats.tasksDone = r.cnt;
      }
    } catch (_) {}
    res.json(stats);
  } catch (e) { res.json({ total: 0, active: 0, pending: 0, invited: 0, deactivated: 0, tasksInProgress: 0, tasksDone: 0 }); }
});

router.get("/gestao/team-cost", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const members = db.prepare("SELECT * FROM internal_team WHERE companyId = ? AND status = 'active'").all(companyId);
    const startOfMonth = new Date(); startOfMonth.setDate(1); startOfMonth.setHours(0, 0, 0, 0);
    let total = 0;
    const breakdown = members.map((m) => {
      let cost = 0;
      if (["fixo", "fixo_comissao", "personalizado"].includes(m.compensationModel)) cost = m.baseSalary || 0;
      else if (m.compensationModel === "tarefa") {
        try {
          const r = db.prepare("SELECT COUNT(*) as cnt FROM team_tasks WHERE memberId = ? AND status = 'done' AND completedAt >= ?").get(m.id, startOfMonth.getTime());
          cost = (m.taskRate || 0) * (r?.cnt || 0);
        } catch (_) {}
      }
      total += cost;
      return { id: m.id, name: m.name, cost, model: m.compensationModel };
    });
    res.json({ total, breakdown });
  } catch (e) { res.json({ total: 0, breakdown: [] }); }
});

router.get("/gestao/team/:id", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const member = db.prepare(
      "SELECT t.*, d.name as departmentName FROM internal_team t LEFT JOIN departments d ON t.departmentId = d.id WHERE t.id = ? AND t.companyId = ?"
    ).get(req.params.id, companyId);
    if (!member) return res.status(404).json({ error: "Colaborador não encontrado." });
    if (member.managerId) {
      member.manager = db.prepare("SELECT id, name, jobTitle FROM internal_team WHERE id = ?").get(member.managerId);
    }
    res.json(member);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post("/gestao/team", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { name, email, phone, photo, jobTitle, departmentId, managerId, startDate,
      weeklyHours, compensationModel, baseSalary, commissionPercent, taskRate,
      compensationNotes, accessLevel, permissions } = req.body;
    if (!name) return res.status(400).json({ error: "Nome é obrigatório." });
    const now = Date.now();
    const result = db.prepare(`
      INSERT INTO internal_team (companyId, name, email, phone, photo, jobTitle, departmentId,
        managerId, startDate, weeklyHours, compensationModel, baseSalary, commissionPercent,
        taskRate, compensationNotes, accessLevel, permissions, status, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
    `).run(
      companyId, name, email || null, phone || null, photo || null,
      jobTitle || "Vendedor", departmentId || null, managerId || null,
      startDate || null, weeklyHours || null, compensationModel || "nao_informado",
      baseSalary || null, commissionPercent || null, taskRate || null,
      compensationNotes || null, accessLevel || "colaborador",
      permissions ? JSON.stringify(permissions) : null, now, now
    );
    res.json({ success: true, id: Number(result.lastInsertRowid) });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.patch("/gestao/team/:id", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const fields = ["name", "email", "phone", "photo", "jobTitle", "departmentId",
      "managerId", "startDate", "weeklyHours", "compensationModel", "baseSalary",
      "commissionPercent", "taskRate", "compensationNotes", "accessLevel"];
    const sets = []; const params = [];
    for (const f of fields) {
      if (req.body[f] !== undefined) { sets.push(`${f} = ?`); params.push(req.body[f]); }
    }
    if (req.body.permissions !== undefined) {
      sets.push("permissions = ?");
      params.push(JSON.stringify(req.body.permissions));
    }
    if (!sets.length) return res.json({ success: true });
    sets.push("updatedAt = ?"); params.push(Date.now());
    params.push(req.params.id, companyId);
    db.prepare(`UPDATE internal_team SET ${sets.join(", ")} WHERE id = ? AND companyId = ?`).run(...params);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post("/gestao/team/:id/status", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { status } = req.body;
    if (!status) return res.status(400).json({ error: "Status é obrigatório." });
    const now = Date.now();
    const extra = status === "deactivated" ? ", deactivatedAt = ?" : "";
    const params = [status, now];
    if (status === "deactivated") params.push(now);
    params.push(req.params.id, companyId);
    db.prepare(`UPDATE internal_team SET status = ?, updatedAt = ?${extra} WHERE id = ? AND companyId = ?`).run(...params);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post("/gestao/team/:id/invite", async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const member = db.prepare("SELECT * FROM internal_team WHERE id = ? AND companyId = ?").get(req.params.id, companyId);
    if (!member) return res.status(404).json({ error: "Colaborador não encontrado." });
    const token = randomBytes(32).toString("hex");
    const now = Date.now();
    const expiresAt = now + 7 * 24 * 60 * 60 * 1000;
    db.prepare(
      "UPDATE internal_team SET inviteToken = ?, inviteExpiresAt = ?, inviteSentAt = ?, status = 'pending_invite', updatedAt = ? WHERE id = ? AND companyId = ?"
    ).run(token, expiresAt, now, now, req.params.id, companyId);
    if (member.email) {
      const APP_URL = process.env.FRONTEND_URL || "http://localhost:5173";
      const link = `${APP_URL}/convite-colaborador?token=${token}`;
      const companyRow = db.prepare("SELECT nome FROM companies WHERE id = ?").get(companyId);
      const companyName = companyRow?.nome || "RYCS";
      await sendEmail(member.email, `Você foi convidado para a equipe da ${companyName} na RYCS`,
        `<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#1f2937">
          <h2 style="margin:0 0 12px">Olá, ${member.name}!</h2>
          <p style="color:#4b5563;line-height:1.6">Você foi adicionado ao time de <b>${companyName}</b> na plataforma RYCS Sales Machine.</p>
          <p style="color:#4b5563;line-height:1.6">Clique no botão abaixo para criar sua senha e acessar a plataforma.</p>
          <div style="text-align:center;margin:24px 0">
            <a href="${link}" style="background:#2563eb;color:#fff;padding:12px 28px;border-radius:8px;text-decoration:none;font-weight:600;display:inline-block">Aceitar convite</a>
          </div>
          <p style="color:#9ca3af;font-size:12px">Este convite expira em 7 dias. Se não esperava este e-mail, ignore-o.</p>
        </div>`
      ).catch(() => {});
    }
    res.json({ success: true, token });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ═══════════════════════════════════════════════════════════════
// METAS
// ═══════════════════════════════════════════════════════════════

router.get("/gestao/goals", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { status, scope, assigneeId, startDate, endDate } = req.query;
    let sql = "SELECT g.*, t.name as assigneeName, d.name as departmentName FROM goals g LEFT JOIN internal_team t ON g.assigneeId = t.id LEFT JOIN departments d ON g.departmentId = d.id WHERE g.companyId = ?";
    const params = [companyId];
    if (status) { sql += " AND g.status = ?"; params.push(status); }
    if (scope) { sql += " AND g.scope = ?"; params.push(scope); }
    if (assigneeId) { sql += " AND g.assigneeId = ?"; params.push(Number(assigneeId)); }
    if (startDate) { sql += " AND g.endDate >= ?"; params.push(Number(startDate)); }
    if (endDate) { sql += " AND g.startDate <= ?"; params.push(Number(endDate)); }
    sql += " ORDER BY g.endDate ASC";
    const rows = db.prepare(sql).all(...params);
    res.json(rows);
  } catch (e) { res.json([]); }
});

router.get("/gestao/goals-summary", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const rows = db.prepare("SELECT status, COUNT(*) as cnt FROM goals WHERE companyId = ? GROUP BY status").all(companyId);
    const stats = { total: 0, in_progress: 0, achieved: 0, exceeded: 0, not_achieved: 0 };
    for (const r of rows) {
      stats.total += r.cnt;
      if (stats[r.status] !== undefined) stats[r.status] = r.cnt;
    }
    res.json(stats);
  } catch (e) { res.json({ total: 0, in_progress: 0, achieved: 0, exceeded: 0, not_achieved: 0 }); }
});

router.get("/gestao/goals/:id", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const goal = db.prepare(
      "SELECT g.*, t.name as assigneeName, d.name as departmentName FROM goals g LEFT JOIN internal_team t ON g.assigneeId = t.id LEFT JOIN departments d ON g.departmentId = d.id WHERE g.id = ? AND g.companyId = ?"
    ).get(req.params.id, companyId);
    if (!goal) return res.status(404).json({ error: "Meta não encontrada." });
    res.json(goal);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post("/gestao/goals", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { name, indicatorType, targetValue, scope, assigneeId, departmentId,
      startDate, endDate, recurrence } = req.body;
    if (!name || !indicatorType || !targetValue || !startDate || !endDate) {
      return res.status(400).json({ error: "Nome, indicador, valor, início e fim são obrigatórios." });
    }
    const now = Date.now();
    const result = db.prepare(`
      INSERT INTO goals (companyId, name, indicatorType, targetValue, scope, assigneeId,
        departmentId, startDate, endDate, recurrence, createdById, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      companyId, name, indicatorType, targetValue, scope || "individual",
      assigneeId || null, departmentId || null, startDate, endDate,
      recurrence || null, req.user?.id || "system", now, now
    );
    res.json({ success: true, id: Number(result.lastInsertRowid) });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.patch("/gestao/goals/:id", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const fields = ["name", "indicatorType", "targetValue", "currentValue", "scope",
      "assigneeId", "departmentId", "startDate", "endDate", "recurrence", "status"];
    const sets = []; const params = [];
    for (const f of fields) {
      if (req.body[f] !== undefined) { sets.push(`${f} = ?`); params.push(req.body[f]); }
    }
    if (!sets.length) return res.json({ success: true });
    sets.push("updatedAt = ?"); params.push(Date.now());
    params.push(req.params.id, companyId);
    db.prepare(`UPDATE goals SET ${sets.join(", ")} WHERE id = ? AND companyId = ?`).run(...params);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.delete("/gestao/goals/:id", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    db.prepare("DELETE FROM goals WHERE id = ? AND companyId = ?").run(req.params.id, companyId);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ═══════════════════════════════════════════════════════════════
// FECHAMENTOS — configuração (modelos de etapas e automações)
// ═══════════════════════════════════════════════════════════════

const DIA = 86400000;
const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const txt = (v, max) => String(v ?? "").trim().slice(0, max);
const dataOuNull = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };
const quem = (req) => [req.user?.id || "system", req.user?.nome || "Empresa"];

const MODELOS_ETAPAS = {
  servicos: ["Venda realizada", "Contrato", "Pagamento", "Onboarding", "Em execução", "Concluído"],
  produtos: ["Pedido aprovado", "Separação", "Envio", "Entrega", "Concluído"],
};

// Ligadas por padrão só as que não criam nada sozinhas.
const AUTOMACOES_PADRAO = {
  tarefaAposFechamento: false,
  notificarResponsavelEtapa: true,
  alertarPagamentos: true,
  alertarEntregas: true,
  aprovarDescontos: false,
  registrarMetas: true,
  sincronizarErp: false,
};

function configDe(companyId) {
  const r = db.prepare("SELECT * FROM closing_settings WHERE companyId = ?").get(companyId);
  return {
    template: r?.template || "personalizado",
    limiteDesconto: r?.limiteDesconto ?? 10,
    automacoes: { ...AUTOMACOES_PADRAO, ...tryParse(r?.automacoes, {}) },
  };
}

router.get("/gestao/closings-config", (req, res) => {
  const companyId = getCompanyId(req);
  res.json({ ...configDe(companyId), erpConectado: !!conexaoErp(companyId) });
});

router.put("/gestao/closings-config", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const atual = configDe(companyId);
    const automacoes = { ...atual.automacoes };
    for (const k of Object.keys(AUTOMACOES_PADRAO)) if (typeof req.body?.automacoes?.[k] === "boolean") automacoes[k] = req.body.automacoes[k];
    const limite = req.body?.limiteDesconto === undefined ? atual.limiteDesconto : Math.min(100, Math.max(0, Number(req.body.limiteDesconto) || 0));
    db.prepare(`INSERT INTO closing_settings (companyId, template, automacoes, limiteDesconto, updatedAt) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(companyId) DO UPDATE SET automacoes = excluded.automacoes, limiteDesconto = excluded.limiteDesconto, updatedAt = excluded.updatedAt`)
      .run(companyId, atual.template, JSON.stringify(automacoes), limite, Date.now());
    res.json(configDe(companyId));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ═══════════════════════════════════════════════════════════════
// PIPELINE STAGES (etapas operacionais pós-venda)
// ═══════════════════════════════════════════════════════════════

const etapasAtivas = (companyId) => db.prepare(
  "SELECT * FROM closing_pipeline_stages WHERE companyId = ? AND isArchived = 0 ORDER BY position ASC"
).all(companyId);

function criarEtapas(companyId, nomes) {
  const now = Date.now();
  const ins = db.prepare("INSERT INTO closing_pipeline_stages (companyId, name, position, isInitial, isCompletion, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)");
  nomes.forEach((n, i) => ins.run(companyId, n, i, i === 0 ? 1 : 0, i === nomes.length - 1 ? 1 : 0, now, now));
}

function serializarEtapa(s) {
  return { ...s, autoTasks: tryParse(s.autoTasks, []) };
}

router.get("/gestao/pipeline-stages", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!etapasAtivas(companyId).length) criarEtapas(companyId, ["Venda registrada", "Em processamento", "Em acompanhamento", "Concluído"]);
    const contagem = new Map(db.prepare("SELECT stageId, COUNT(*) AS n FROM closings WHERE companyId = ? AND validationStatus != 'cancelled' GROUP BY stageId").all(companyId).map((r) => [r.stageId, r.n]));
    res.json(etapasAtivas(companyId).map((s) => ({ ...serializarEtapa(s), vendas: contagem.get(s.id) || 0 })));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

function normalizarAutoTasks(lista) {
  return (Array.isArray(lista) ? lista : []).slice(0, 10)
    .map((t) => ({ titulo: txt(t?.titulo, 160), prazoDias: Math.max(0, Math.min(365, parseInt(t?.prazoDias, 10) || 0)) }))
    .filter((t) => t.titulo);
}

function responsavelValido(companyId, id) {
  if (id === null || id === "" || id === undefined) return null;
  return db.prepare("SELECT id FROM internal_team WHERE id = ? AND companyId = ?").get(Number(id), companyId)?.id ?? null;
}

router.post("/gestao/pipeline-stages", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const name = txt(req.body?.name, 60);
    if (!name) return res.status(400).json({ error: "Nome é obrigatório." });
    const now = Date.now();
    const position = (db.prepare("SELECT MAX(position) as mx FROM closing_pipeline_stages WHERE companyId = ? AND isArchived = 0").get(companyId)?.mx ?? -1) + 1;
    const result = db.prepare(`
      INSERT INTO closing_pipeline_stages (companyId, name, color, position, isInitial, isCompletion, responsibleId, slaDays, autoTasks, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?)
    `).run(companyId, name, txt(req.body?.color, 20) || "#318CE7", position, responsavelValido(companyId, req.body?.responsibleId),
      dataOuNull(req.body?.slaDays), JSON.stringify(normalizarAutoTasks(req.body?.autoTasks)), now, now);
    db.prepare("UPDATE closing_settings SET template = 'personalizado' WHERE companyId = ?").run(companyId);
    res.json({ success: true, id: Number(result.lastInsertRowid) });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.patch("/gestao/pipeline-stages/:id", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const etapa = db.prepare("SELECT * FROM closing_pipeline_stages WHERE id = ? AND companyId = ? AND isArchived = 0").get(req.params.id, companyId);
    if (!etapa) return res.status(404).json({ error: "Etapa não encontrada." });
    const b = req.body || {};
    const sets = []; const params = [];
    const set = (k, v) => { sets.push(`${k} = ?`); params.push(v); };
    if (b.name !== undefined) { const n = txt(b.name, 60); if (!n) return res.status(400).json({ error: "Nome é obrigatório." }); set("name", n); }
    if (b.color !== undefined) set("color", txt(b.color, 20));
    if (b.isCompletion !== undefined) set("isCompletion", b.isCompletion ? 1 : 0);
    if (b.isInitial !== undefined) set("isInitial", b.isInitial ? 1 : 0);
    if (b.responsibleId !== undefined) set("responsibleId", responsavelValido(companyId, b.responsibleId));
    if (b.slaDays !== undefined) set("slaDays", dataOuNull(b.slaDays));
    if (b.autoTasks !== undefined) set("autoTasks", JSON.stringify(normalizarAutoTasks(b.autoTasks)));
    if (!sets.length) return res.json({ success: true });
    set("updatedAt", Date.now());
    db.transaction(() => {
      if (b.isInitial) db.prepare("UPDATE closing_pipeline_stages SET isInitial = 0 WHERE companyId = ?").run(companyId);
      db.prepare(`UPDATE closing_pipeline_stages SET ${sets.join(", ")} WHERE id = ? AND companyId = ?`).run(...params, etapa.id, companyId);
    })();
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post("/gestao/pipeline-stages/reorder", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { stages } = req.body;
    if (!Array.isArray(stages)) return res.status(400).json({ error: "Lista de etapas é obrigatória." });
    const now = Date.now();
    const upd = db.prepare("UPDATE closing_pipeline_stages SET position = ?, updatedAt = ? WHERE id = ? AND companyId = ?");
    db.transaction(() => { for (const s of stages) upd.run(Number(s.position) || 0, now, s.id, companyId); })();
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Excluir etapa: as vendas dela precisam ir para outra etapa antes. A etapa é
// arquivada (não apagada) para o histórico continuar apontando para ela.
router.post("/gestao/pipeline-stages/:id/excluir", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const etapa = db.prepare("SELECT * FROM closing_pipeline_stages WHERE id = ? AND companyId = ? AND isArchived = 0").get(req.params.id, companyId);
    if (!etapa) return res.status(404).json({ error: "Etapa não encontrada." });
    const restantes = etapasAtivas(companyId).filter((s) => s.id !== etapa.id);
    if (!restantes.length) return res.status(400).json({ error: "Mantenha ao menos uma etapa." });
    const vinculadas = db.prepare("SELECT id FROM closings WHERE companyId = ? AND stageId = ?").all(companyId, etapa.id);
    const destino = req.body?.transferTo ? restantes.find((s) => s.id === Number(req.body.transferTo)) : null;
    if (vinculadas.length && !destino) {
      return res.status(409).json({ error: `Esta etapa tem ${vinculadas.length} venda(s). Escolha para qual etapa transferir.`, vendas: vinculadas.length });
    }
    const [porId, porNome] = quem(req);
    const now = Date.now();
    db.transaction(() => {
      const hist = db.prepare("INSERT INTO closing_history (closingId, action, fromStageId, toStageId, notes, performedById, performedByName, createdAt) VALUES (?, 'stage_change', ?, ?, ?, ?, ?, ?)");
      for (const v of vinculadas) {
        db.prepare("UPDATE closings SET stageId = ?, updatedAt = ? WHERE id = ?").run(destino.id, now, v.id);
        hist.run(v.id, etapa.id, destino.id, `Etapa "${etapa.name}" excluída`, porId, porNome, now);
      }
      db.prepare("UPDATE closing_pipeline_stages SET isArchived = 1, isInitial = 0, updatedAt = ? WHERE id = ?").run(now, etapa.id);
      if (etapa.isInitial) db.prepare("UPDATE closing_pipeline_stages SET isInitial = 1 WHERE id = ?").run(restantes[0].id);
    })();
    res.json({ success: true, transferidas: vinculadas.length });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Aplica um modelo de etapas. As etapas atuais são arquivadas e as vendas
// abertas vão para a primeira etapa do novo modelo (a tela avisa antes).
router.post("/gestao/pipeline-stages/modelo", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const modelo = String(req.body?.modelo || "");
    if (modelo !== "personalizado" && !MODELOS_ETAPAS[modelo]) return res.status(400).json({ error: "Modelo inválido." });
    const now = Date.now();
    const [porId, porNome] = quem(req);
    db.transaction(() => {
      if (modelo !== "personalizado") {
        const antigas = etapasAtivas(companyId);
        db.prepare("UPDATE closing_pipeline_stages SET isArchived = 1, isInitial = 0, updatedAt = ? WHERE companyId = ? AND isArchived = 0").run(now, companyId);
        criarEtapas(companyId, MODELOS_ETAPAS[modelo]);
        const primeira = etapasAtivas(companyId)[0];
        const vendas = db.prepare("SELECT id, stageId FROM closings WHERE companyId = ?").all(companyId);
        const hist = db.prepare("INSERT INTO closing_history (closingId, action, fromStageId, toStageId, notes, performedById, performedByName, createdAt) VALUES (?, 'stage_change', ?, ?, 'Novo modelo de etapas aplicado', ?, ?, ?)");
        for (const v of vendas) {
          db.prepare("UPDATE closings SET stageId = ?, updatedAt = ? WHERE id = ?").run(primeira.id, now, v.id);
          if (antigas.some((a) => a.id === v.stageId)) hist.run(v.id, v.stageId, primeira.id, porId, porNome, now);
        }
      }
      db.prepare(`INSERT INTO closing_settings (companyId, template, automacoes, limiteDesconto, updatedAt) VALUES (?, ?, '{}', 10, ?)
        ON CONFLICT(companyId) DO UPDATE SET template = excluded.template, updatedAt = excluded.updatedAt`).run(companyId, modelo, now);
    })();
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ═══════════════════════════════════════════════════════════════
// FECHAMENTOS — vendas
// ═══════════════════════════════════════════════════════════════

const ORIGENS_VENDA = ["manual", "internal", "rycs", "erp", "whatsapp", "instagram"];

function situacaoPagamento(c) {
  if (c.validationStatus === "cancelled") return "cancelado";
  const total = c.totalValue || 0, recebido = c.receivedValue || 0;
  if (recebido >= total - 0.005) return "pago";
  if (c.paymentDueDate && c.paymentDueDate < Date.now()) return "atrasado";
  return recebido > 0 ? "parcial" : "pendente";
}

function serializarVenda(c) {
  if (!c) return c;
  const out = {
    ...c,
    itens: tryParse(c.itens, []), payments: tryParse(c.payments, []), professionals: tryParse(c.professionals, []),
    documents: tryParse(c.documents, []).map(({ chave, ...d }) => d), fontes: tryParse(c.fontes, []),
    customFields: tryParse(c.customFields, null), alertas: undefined, requestKey: undefined,
  };
  out.paymentStatus = situacaoPagamento(c);
  out.pendingValue = c.validationStatus === "cancelled" ? 0 : r2(Math.max(0, (c.totalValue || 0) - (c.receivedValue || 0)));
  out.commissionTotal = r2(out.professionals.reduce((s, p) => s + (p.comissaoValor || 0), 0) || c.commissionValue || 0);
  return out;
}

const vendaBruta = (companyId, id) => db.prepare(
  "SELECT c.*, s.name as stageName, s.color as stageColor, s.isCompletion as stageIsCompletion FROM closings c LEFT JOIN closing_pipeline_stages s ON c.stageId = s.id WHERE c.id = ? AND c.companyId = ?"
).get(id, companyId);

// Comissões seguem as regras já cadastradas: interno usa o percentual do Meu
// time; externo usa o valor de "venda" da campanha, que é pago pelo fluxo de
// validação da campanha — aqui só fica registrado.
function calcularProfissionais(companyId, lista, total, campaignId, anteriores = []) {
  const campanha = campaignId ? db.prepare("SELECT comissoes FROM campaigns WHERE id = ? AND companyId = ?").get(campaignId, companyId) : null;
  const valorCampanha = Number(tryParse(campanha?.comissoes, {}).venda) || 0;
  const vistos = new Set();
  const out = [];
  for (const p of (Array.isArray(lista) ? lista : []).slice(0, 20)) {
    const chave = `${p?.tipo}:${p?.id}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    const antes = anteriores.find((a) => `${a.tipo}:${a.id}` === chave);
    if (p?.tipo === "interno") {
      const m = db.prepare("SELECT id, name, compensationModel, commissionPercent FROM internal_team WHERE id = ? AND companyId = ?").get(Number(p.id), companyId);
      if (!m) continue;
      const pct = ["fixo_comissao", "comissionado", "personalizado"].includes(m.compensationModel) ? Number(m.commissionPercent) || 0 : 0;
      const valor = r2(total * pct / 100);
      out.push({
        tipo: "interno", id: m.id, nome: m.name, papel: txt(p.papel, 40) || "Responsável",
        comissaoPercentual: pct, comissaoValor: valor, regra: pct ? `${pct}% do valor (Meu time)` : "Sem comissão no cadastro do Meu time",
        // Aprovação vale só para o valor aprovado: mudou o valor, volta a "prevista".
        comissaoStatus: antes?.comissaoStatus === "aprovada" && antes.comissaoValor === valor ? "aprovada" : "prevista",
      });
    } else if (p?.tipo === "externo") {
      const s = db.prepare("SELECT s.id, s.nome FROM sellers s JOIN applications a ON a.sellerId = s.id WHERE s.id = ? AND a.companyId = ? AND a.status = 'aprovado'").get(String(p.id), companyId);
      if (!s) continue;
      out.push({
        tipo: "externo", id: s.id, nome: s.nome, papel: txt(p.papel, 40) || "Profissional RYCS",
        comissaoPercentual: null, comissaoValor: campaignId ? valorCampanha : 0,
        regra: campaignId ? "Comissão de venda da campanha, paga após a validação na campanha" : "Vincule a campanha para registrar a comissão",
        comissaoStatus: "campanha",
      });
    }
  }
  return out;
}

// Junta o que veio da tela com o registro atual e calcula os valores no servidor.
function montarVenda(companyId, b, atual = null) {
  const base = atual ? serializarVenda(atual) : {};
  const pega = (k) => (b[k] !== undefined ? b[k] : base[k]);
  const clientName = txt(pega("clientName"), 120);
  if (clientName.length < 2) return { erro: "Informe o cliente." };
  const p = normalizarPedido({ itens: pega("itens") || [], desconto: pega("discountValue") || 0 });
  // Itens marcados como serviço continuam serviço depois de normalizados.
  const tipos = (pega("itens") || []).filter((i) => String(i?.nome || "").trim()).map((i) => (i.tipo === "servico" ? "servico" : "produto"));
  const itens = p.itens.map((i, idx) => ({ ...i, tipo: tipos[idx] || "produto" }));
  const { subtotal } = totais({ itens });
  let totalValue, discountValue;
  if (itens.length) {
    discountValue = Math.min(p.desconto, subtotal);
    totalValue = r2(subtotal - discountValue);
  } else {
    // Vendas antigas, sem itens, guardam só o valor total.
    discountValue = 0;
    totalValue = r2(Math.max(0, Number(pega("totalValue")) || 0));
  }
  if (!(totalValue > 0)) return { erro: itens.length ? "Informe quantidade e valor dos itens." : "Inclua ao menos um produto ou serviço." };
  const campaignIdBruto = pega("campaignId");
  const campaignId = campaignIdBruto ? db.prepare("SELECT id FROM campaigns WHERE id = ? AND companyId = ?").get(String(campaignIdBruto), companyId)?.id || null : null;
  if (campaignIdBruto && !campaignId) return { erro: "Campanha não encontrada." };
  const sellerId = responsavelValido(companyId, pega("sellerId"));
  const seller = sellerId ? db.prepare("SELECT name FROM internal_team WHERE id = ?").get(sellerId) : null;
  const lista = [...(sellerId ? [{ tipo: "interno", id: sellerId, papel: "Responsável" }] : []), ...(pega("professionals") || [])];
  const professionals = calcularProfissionais(companyId, lista, totalValue, campaignId, base.professionals || []);
  const origin = ORIGENS_VENDA.includes(pega("origin")) ? pega("origin") : "manual";
  return {
    v: {
      clientName, clientEmail: txt(pega("clientEmail"), 160).toLowerCase() || null, clientPhone: txt(pega("clientPhone"), 30) || null,
      clientDocument: txt(pega("clientDocument"), 20).replace(/\D/g, "") || null, clientAddress: txt(pega("clientAddress"), 300) || null,
      erpClientId: txt(pega("erpClientId"), 80) || null, leadId: txt(pega("leadId"), 80) || null,
      itens: JSON.stringify(itens), subtotal: itens.length ? subtotal : totalValue, discountValue, totalValue,
      productOrService: itens.length ? itens.map((i) => i.nome).join(", ").slice(0, 500) : txt(pega("productOrService"), 500) || null,
      description: txt(pega("description"), 1000) || null, notes: txt(pega("notes"), 2000) || null,
      sellerId, sellerName: seller?.name || null, origin, campaignId,
      paymentMethod: txt(pega("paymentMethod"), 40) || null, paymentTerms: txt(pega("paymentTerms"), 200) || null,
      paymentDueDate: dataOuNull(pega("paymentDueDate")), deliveryDate: dataOuNull(pega("deliveryDate")),
      closingDate: dataOuNull(pega("closingDate")) || Date.now(),
      professionals: JSON.stringify(professionals),
      commissionValue: r2(professionals.filter((x) => x.tipo === "interno").reduce((s, x) => s + x.comissaoValor, 0)) || null,
    },
  };
}

function precisaAprovarDesconto(companyId, v) {
  if (!(v.discountValue > 0)) return false;
  const cfg = configDe(companyId);
  if (!cfg.automacoes.aprovarDescontos) return false;
  return v.subtotal > 0 && (v.discountValue / v.subtotal) * 100 > cfg.limiteDesconto;
}

function historico(closingId, action, req, extra = {}) {
  const [porId, porNome] = quem(req);
  db.prepare(`INSERT INTO closing_history (closingId, action, fromStageId, toStageId, fromStatus, toStatus, notes, performedById, performedByName, createdAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(closingId, action, extra.fromStageId ?? null, extra.toStageId ?? null,
    extra.fromStatus ?? null, extra.toStatus ?? null, extra.notes ?? null, porId, porNome, Date.now());
}

// Itens novos digitados na venda podem entrar no catálogo de serviços da empresa (Materiais).
function adicionarAoCatalogo(companyId, itens) {
  const novos = itens.filter((i) => i.salvarNoCatalogo && String(i.nome || "").trim());
  if (!novos.length) return;
  const emp = db.prepare("SELECT servicos FROM companies WHERE id = ?").get(companyId);
  if (!emp) return;
  const lista = tryParse(emp.servicos, []);
  const nomes = new Set(lista.map((s) => String(s?.nome || "").toLowerCase()));
  for (const i of novos) {
    const nome = String(i.nome).trim();
    if (nomes.has(nome.toLowerCase())) continue;
    nomes.add(nome.toLowerCase());
    lista.push({ nome, valor: (Number(i.valor) || 0).toFixed(2).replace(".", ",") });
  }
  db.prepare("UPDATE companies SET servicos = ? WHERE id = ?").run(JSON.stringify(normalizarServicos(lista)), companyId);
}

const usuariosDaEmpresa = (companyId) => db.prepare("SELECT id FROM users WHERE role = 'empresa' AND entityId = ?").all(companyId).map((u) => u.id);
const usuarioDoMembro = (memberId) => (memberId ? db.prepare("SELECT userId FROM internal_team WHERE id = ?").get(memberId)?.userId || null : null);

function criarTarefaVinculada(companyId, closing, { titulo, prazoDias, responsavelId, etapaId = null, chave }, criadoPor) {
  const vinculo = { tipo: "fechamento", id: closing.id, numero: closing.numero, etapa: etapaId, chave };
  const ja = db.prepare(`SELECT 1 FROM gestao_tarefas WHERE companyId = ? AND json_extract(vinculo, '$.tipo') = 'fechamento'
    AND json_extract(vinculo, '$.id') = ? AND json_extract(vinculo, '$.chave') = ?`).get(companyId, closing.id, chave);
  if (ja) return;
  const now = Date.now();
  db.prepare(`INSERT INTO gestao_tarefas (companyId, title, description, category, tipo, responsaveis, dueDate, priority, status, validationType, checklist, vinculo, createdById, createdAt, updatedAt)
    VALUES (?, ?, ?, 'Pós-venda', 'unica', ?, ?, 'normal', 'pending', 'self', '[]', ?, ?, ?, ?)`)
    .run(companyId, `${titulo} — ${closing.clientName} (#${closing.numero})`, `Gerada pelo fechamento #${closing.numero}.`,
      JSON.stringify(responsavelId ? [responsavelId] : []), prazoDias ? now + prazoDias * DIA : null, JSON.stringify(vinculo), criadoPor, now, now);
}

// Ao entrar numa etapa: tarefas automáticas da etapa e aviso ao responsável.
function aoEntrarNaEtapa(companyId, closingId, req) {
  const c = vendaBruta(companyId, closingId);
  const etapa = c?.stageId ? db.prepare("SELECT * FROM closing_pipeline_stages WHERE id = ?").get(c.stageId) : null;
  if (!etapa) return;
  const responsavelId = etapa.responsibleId || c.sellerId || null;
  tryParse(etapa.autoTasks, []).forEach((t, i) => criarTarefaVinculada(companyId, c, {
    titulo: t.titulo, prazoDias: t.prazoDias || etapa.slaDays || 0, responsavelId, etapaId: etapa.id, chave: `etapa-${etapa.id}-${i}`,
  }, req.user?.id || "system"));
  const cfg = configDe(companyId);
  const userId = usuarioDoMembro(etapa.responsibleId);
  if (cfg.automacoes.notificarResponsavelEtapa && userId) {
    try { notificar(userId, "fechamento", `Venda #${c.numero} chegou em "${etapa.name}"`, `${c.clientName} — ${Number(c.totalValue).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`); }
    catch (e) { console.warn("[fechamentos] notificar:", e.message); }
  }
}

// Recalcula as metas de vendas a partir das vendas aprovadas (idempotente).
function sincronizarMetas(companyId) {
  const metas = db.prepare("SELECT * FROM goals WHERE companyId = ? AND indicatorType IN ('sales', 'sales_value')").all(companyId);
  for (const g of metas) {
    let where = "companyId = ? AND validationStatus = 'confirmed' AND closingDate >= ? AND closingDate <= ?";
    const params = [companyId, g.startDate, g.endDate];
    if (g.scope === "individual") { if (!g.assigneeId) continue; where += " AND sellerId = ?"; params.push(g.assigneeId); }
    else if (g.scope === "department") { if (!g.departmentId) continue; where += " AND sellerId IN (SELECT id FROM internal_team WHERE departmentId = ?)"; params.push(g.departmentId); }
    const r = db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(totalValue), 0) AS v FROM closings WHERE ${where}`).get(...params);
    db.prepare("UPDATE goals SET currentValue = ?, updatedAt = ? WHERE id = ?").run(g.indicatorType === "sales" ? r.n : r2(r.v), Date.now(), g.id);
  }
}

const dadosDoPedido = (c) => ({
  cliente: { nome: c.clientName, documento: c.clientDocument || "", telefone: c.clientPhone || "", email: c.clientEmail || "", endereco: c.clientAddress || "", erpId: c.erpClientId || "" },
  itens: tryParse(c.itens, []), desconto: c.discountValue || 0, frete: 0, observacoes: c.notes || "",
});

// Venda aprovada vira pedido aprovado (o mesmo pedido do gerador), uma vez só.
function aprovarPedidoDaVenda(companyId, closingId, req) {
  const c = vendaBruta(companyId, closingId);
  if (!tryParse(c.itens, []).length) return null;
  let pid = c.pedidoId;
  if (!pid) {
    pid = pedidos.criarManual(companyId, req.user.id, dadosDoPedido(c)).id;
    db.prepare("UPDATE closings SET pedidoId = ? WHERE id = ?").run(pid, c.id);
  } else {
    const p = pedidos.pedidoDe(companyId, pid);
    if (p && editavel(p.status)) pedidos.editar(companyId, pid, dadosDoPedido(c));
  }
  const p = pedidos.pedidoDe(companyId, pid);
  if (p && editavel(p.status)) pedidos.aprovar(companyId, pid, req.user.id);
  return pid;
}

async function enviarVendaAoErp(companyId, closingId, req) {
  const pid = aprovarPedidoDaVenda(companyId, closingId, req);
  if (!pid) throw Object.assign(new Error("Inclua os itens da venda para enviar ao ERP."), { validacao: true });
  const p = pedidos.pedidoDe(companyId, pid);
  if (p.status === "enviado") return p;
  return pedidos.enviarAoErp(companyId, pid, { reenviar: false });
}

router.get("/gestao/closings", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const q = req.query;
    const now = Date.now();
    let sql = "SELECT c.*, s.name as stageName, s.color as stageColor, s.isCompletion as stageIsCompletion FROM closings c LEFT JOIN closing_pipeline_stages s ON c.stageId = s.id WHERE c.companyId = ?";
    const params = [companyId];
    if (q.startDate) { sql += " AND c.closingDate >= ?"; params.push(Number(q.startDate)); }
    if (q.endDate) { sql += " AND c.closingDate <= ?"; params.push(Number(q.endDate)); }
    if (q.sellerId) {
      sql += " AND (c.sellerId = ? OR EXISTS (SELECT 1 FROM json_each(c.professionals) WHERE json_extract(value, '$.tipo') = 'interno' AND json_extract(value, '$.id') = ?))";
      params.push(Number(q.sellerId), Number(q.sellerId));
    }
    if (q.professionalId) {
      sql += " AND EXISTS (SELECT 1 FROM json_each(c.professionals) WHERE json_extract(value, '$.tipo') = 'externo' AND json_extract(value, '$.id') = ?)";
      params.push(String(q.professionalId));
    }
    if (q.campaignId) { sql += " AND c.campaignId = ?"; params.push(String(q.campaignId)); }
    if (q.origin) { sql += " AND c.origin = ?"; params.push(String(q.origin)); }
    if (q.validationStatus) { sql += " AND c.validationStatus = ?"; params.push(String(q.validationStatus)); }
    if (q.stageId) { sql += " AND c.stageId = ?"; params.push(Number(q.stageId)); }
    if (q.product) { sql += " AND lower(COALESCE(c.productOrService, '')) LIKE ?"; params.push(`%${String(q.product).toLowerCase()}%`); }
    if (q.paymentStatus) {
      const naoCancelada = " AND c.validationStatus != 'cancelled'";
      const cond = {
        pago: "c.receivedValue >= c.totalValue - 0.005",
        atrasado: "c.receivedValue < c.totalValue - 0.005 AND c.paymentDueDate IS NOT NULL AND c.paymentDueDate < ?",
        parcial: "c.receivedValue > 0 AND c.receivedValue < c.totalValue - 0.005 AND (c.paymentDueDate IS NULL OR c.paymentDueDate >= ?)",
        pendente: "c.receivedValue <= 0 AND c.totalValue > 0 AND (c.paymentDueDate IS NULL OR c.paymentDueDate >= ?)",
      }[q.paymentStatus];
      if (cond) { sql += ` AND (${cond})${naoCancelada}`; if (cond.includes("?")) params.push(now); }
    }
    if (q.search) {
      const t = String(q.search).trim();
      sql += " AND (c.clientName LIKE '%' || ? || '%' OR c.clientPhone LIKE '%' || ? || '%' OR c.clientEmail LIKE '%' || ? || '%' OR CAST(c.numero AS TEXT) = ?)";
      params.push(t, t, t, t.replace(/^#/, ""));
    }
    sql += " ORDER BY c.closingDate DESC, c.id DESC LIMIT 500";
    res.json(db.prepare(sql).all(...params).map(serializarVenda));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.get("/gestao/closings-stats", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { startDate, endDate } = req.query;
    let where = "companyId = ? AND validationStatus != 'cancelled'";
    const params = [companyId];
    if (startDate) { where += " AND closingDate >= ?"; params.push(Number(startDate)); }
    if (endDate) { where += " AND closingDate <= ?"; params.push(Number(endDate)); }
    const vendas = db.prepare(`SELECT * FROM closings WHERE ${where}`).all(...params).map(serializarVenda);
    const soma = (lista, f) => r2(lista.reduce((s, c) => s + f(c), 0));
    const aprovadas = vendas.filter((c) => c.validationStatus === "confirmed");
    const count = vendas.length;
    const totalValue = soma(vendas, (c) => c.totalValue || 0);

    // Alertas olham todas as vendas abertas, não só as do período.
    const cfg = configDe(companyId);
    const now = Date.now();
    const abertas = db.prepare("SELECT c.*, s.isCompletion AS stageIsCompletion FROM closings c LEFT JOIN closing_pipeline_stages s ON s.id = c.stageId WHERE c.companyId = ? AND c.validationStatus != 'cancelled'").all(companyId);
    const pagAtrasados = abertas.filter((c) => situacaoPagamento(c) === "atrasado");
    const entAtrasadas = abertas.filter((c) => c.deliveryDate && c.deliveryDate < now && !c.stageIsCompletion);
    const proximos = abertas.filter((c) => (c.paymentDueDate && c.paymentDueDate >= now && c.paymentDueDate <= now + 7 * DIA && situacaoPagamento(c) !== "pago")
      || (c.deliveryDate && c.deliveryDate >= now && c.deliveryDate <= now + 7 * DIA && !c.stageIsCompletion));

    res.json({
      totalValue, count, avgTicket: count ? r2(totalValue / count) : 0,
      receivedValue: soma(vendas, (c) => c.receivedValue || 0),
      pendingValue: soma(vendas, (c) => c.pendingValue),
      commissions: soma(vendas, (c) => c.commissionTotal),
      approvedCount: aprovadas.length, approvedValue: soma(aprovadas, (c) => c.totalValue || 0),
      registeredCount: vendas.filter((c) => c.validationStatus === "pending").length,
      alertas: {
        pagamentosAtrasados: cfg.automacoes.alertarPagamentos ? { n: pagAtrasados.length, valor: soma(pagAtrasados, (c) => (c.totalValue || 0) - (c.receivedValue || 0)) } : null,
        entregasAtrasadas: cfg.automacoes.alertarEntregas ? { n: entAtrasadas.length } : null,
        descontosPendentes: abertas.filter((c) => c.discountStatus === "pending").length,
        proximos7dias: proximos.length,
      },
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── Gerador inteligente: busca nas fontes e rascunho pela IA ─────────────

router.get("/gestao/closings/busca", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const fonte = String(req.query.fonte || "");
    const t = String(req.query.q || "").trim();
    const like = `%${t.toLowerCase()}%`;
    let itens = [];
    if (fonte === "erp") {
      itens = buscarContatos(companyId, t, 15).map((c) => ({ id: c.externoId, nome: c.nome, sub: c.documento || c.telefone || c.email || "" }));
    } else if (fonte === "rycs") {
      itens = db.prepare(`SELECT id, nome, empresa, telefone FROM leads WHERE companyId = ? AND (lower(nome) LIKE ? OR lower(COALESCE(empresa, '')) LIKE ? OR telefone LIKE ? OR lower(COALESCE(email, '')) LIKE ?)
        ORDER BY atualizadoEm DESC LIMIT 15`).all(companyId, like, like, like, like)
        .map((l) => ({ id: l.id, nome: l.nome, sub: [l.empresa, l.telefone].filter(Boolean).join(" · ") }));
    } else if (fonte === "whatsapp" || fonte === "instagram") {
      const canais = fonte === "whatsapp" ? ["whatsapp", "evolution"] : ["instagram"];
      itens = db.prepare(`SELECT id, nome, usuario, telefone, ultimaTexto FROM canais_conversas WHERE companyId = ? AND canal IN (${canais.map(() => "?").join(",")})
        AND (sellerId IS NULL OR leadId IS NOT NULL) AND (lower(nome) LIKE ? OR lower(usuario) LIKE ? OR telefone LIKE ?)
        ORDER BY ultimaEm DESC LIMIT 15`).all(companyId, ...canais, like, like, like)
        .map((v) => ({ id: v.id, nome: v.nome || (v.usuario ? `@${v.usuario}` : v.telefone), sub: String(v.ultimaTexto || "").slice(0, 60) }));
    } else return res.status(400).json({ error: "Fonte inválida." });
    res.json({ itens });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.get("/gestao/closings/fontes", (req, res) => {
  const companyId = getCompanyId(req);
  const conta = (canais) => db.prepare(`SELECT COUNT(*) AS n FROM canais_conversas WHERE companyId = ? AND canal IN (${canais.map(() => "?").join(",")})`).get(companyId, ...canais).n;
  res.json({
    erp: !!conexaoErp(companyId),
    rycs: true,
    whatsapp: conta(["whatsapp", "evolution"]) > 0,
    instagram: conta(["instagram"]) > 0,
  });
});

router.post("/gestao/closings/gerar", async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const b = req.body || {};
    const r = await pedidos.rascunho(companyId, {
      conversaIds: Array.isArray(b.conversaIds) ? b.conversaIds : [], leadId: String(b.leadId || ""), erpClienteId: String(b.erpClienteId || ""),
    });
    const c = r.cliente || {};
    res.json({
      clientName: c.nome || "", clientPhone: c.telefone || "", clientEmail: c.email || "", clientDocument: c.documento || "",
      clientAddress: c.endereco || "", erpClientId: c.erpId || "", leadId: r.leadId || "", conversaId: r.conversaId || "",
      itens: r.itens.map((i) => ({ ...i, tipo: i.origem === "rycs" ? "servico" : "produto" })),
      notes: r.observacoes || "", fontes: r.fontes, motor: r.motor, origin: ORIGENS_VENDA.includes(r.canal) ? r.canal : "manual",
    });
  } catch (e) {
    if (e?.validacao) return res.status(e.http || 400).json({ error: e.message });
    console.error("[fechamentos] gerar:", e?.message);
    res.status(500).json({ error: "Não foi possível gerar o pedido agora." });
  }
});

// Pedidos já gerados pelas conversas que ainda não viraram venda.
router.get("/gestao/closings/pedidos-pendentes", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const rows = db.prepare(`SELECT p.id, p.numero, p.status, p.cliente, p.total, p.criadoEm FROM pedidos p
      WHERE p.companyId = ? AND p.status NOT IN ('cancelado') AND NOT EXISTS (SELECT 1 FROM closings c WHERE c.companyId = p.companyId AND c.pedidoId = p.id)
      ORDER BY p.criadoEm DESC LIMIT 20`).all(companyId);
    res.json(rows.map((p) => ({ ...p, cliente: tryParse(p.cliente, {}).nome || "" })));
  } catch (e) { res.json([]); }
});

router.get("/gestao/closings/:id", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const c = vendaBruta(companyId, req.params.id);
    if (!c) return res.status(404).json({ error: "Venda não encontrada." });
    const out = serializarVenda(c);
    out.history = db.prepare(`SELECT h.*, fs.name AS fromStageName, ts.name AS toStageName FROM closing_history h
      LEFT JOIN closing_pipeline_stages fs ON fs.id = h.fromStageId LEFT JOIN closing_pipeline_stages ts ON ts.id = h.toStageId
      WHERE h.closingId = ? ORDER BY h.createdAt DESC, h.id DESC`).all(c.id);
    out.tarefas = db.prepare(`SELECT id, title, status, dueDate, responsaveis FROM gestao_tarefas WHERE companyId = ?
      AND json_extract(vinculo, '$.tipo') = 'fechamento' AND json_extract(vinculo, '$.id') = ? ORDER BY createdAt ASC`).all(companyId, c.id)
      .map((t) => ({ ...t, responsaveis: tryParse(t.responsaveis, []) }));
    out.campanha = c.campaignId ? db.prepare("SELECT id, titulo FROM campaigns WHERE id = ? AND companyId = ?").get(c.campaignId, companyId) || null : null;
    out.pedido = c.pedidoId ? (({ id, numero, status, erpNumero, erro }) => ({ id, numero, status, erpNumero, erro }))(pedidos.pedidoDe(companyId, c.pedidoId) || {}) : null;
    out.lead = c.leadId ? db.prepare("SELECT id, nome, etapa, telefone FROM leads WHERE id = ? AND companyId = ?").get(c.leadId, companyId) || null : null;
    res.json(out);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post("/gestao/closings", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const b = req.body || {};
    const requestKey = txt(b.requestKey, 64) || null;
    if (requestKey) {
      const ja = db.prepare("SELECT id, numero FROM closings WHERE companyId = ? AND requestKey = ?").get(companyId, requestKey);
      if (ja) return res.json({ success: true, id: ja.id, numero: ja.numero, duplicado: true });
    }
    const { v, erro } = montarVenda(companyId, b);
    if (erro) return res.status(400).json({ error: erro });
    if (b.dealId && db.prepare("SELECT id FROM closings WHERE dealId = ? AND companyId = ?").get(String(b.dealId), companyId)) {
      return res.status(409).json({ error: "Já existe um fechamento para este negócio." });
    }
    const pedidoId = txt(b.pedidoId, 80) || null;
    if (pedidoId) {
      if (!pedidos.pedidoDe(companyId, pedidoId)) return res.status(404).json({ error: "Pedido não encontrado." });
      if (db.prepare("SELECT 1 FROM closings WHERE companyId = ? AND pedidoId = ?").get(companyId, pedidoId)) return res.status(409).json({ error: "Este pedido já virou uma venda." });
    }
    const conversaId = txt(b.conversaId, 80) || null;
    if (conversaId && !db.prepare("SELECT 1 FROM canais_conversas WHERE id = ? AND companyId = ?").get(conversaId, companyId)) return res.status(404).json({ error: "Conversa não encontrada." });
    if (v.leadId && !db.prepare("SELECT 1 FROM leads WHERE id = ? AND companyId = ?").get(v.leadId, companyId)) v.leadId = null;

    const now = Date.now();
    const etapa = db.prepare("SELECT id FROM closing_pipeline_stages WHERE companyId = ? AND isInitial = 1 AND isArchived = 0 LIMIT 1").get(companyId)
      || etapasAtivas(companyId)[0];
    const recebidoInicial = r2(Math.min(Math.max(0, Number(b.receivedValue) || 0), v.totalValue));
    const payments = recebidoInicial > 0 ? [{ id: uid(), valor: recebidoInicial, data: now, metodo: v.paymentMethod || "", obs: "Registrado com a venda" }] : [];
    const discountStatus = v.discountValue > 0 ? (precisaAprovarDesconto(companyId, v) ? "pending" : "approved") : "none";
    const fontes = JSON.stringify(Array.isArray(b.fontes) ? b.fontes.slice(0, 60) : []);

    const id = db.transaction(() => {
      const numero = (db.prepare("SELECT MAX(numero) AS n FROM closings WHERE companyId = ?").get(companyId).n || 0) + 1;
      const cols = { ...v, companyId, numero, requestKey, pedidoId, conversaId, dealId: txt(b.dealId, 80) || null, currency: "BRL",
        stageId: etapa?.id || null, validationStatus: "pending", discountStatus, receivedValue: recebidoInicial,
        payments: JSON.stringify(payments), documents: "[]", fontes, createdById: req.user?.id || "system", createdAt: now, updatedAt: now };
      const keys = Object.keys(cols);
      const r = db.prepare(`INSERT INTO closings (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`).run(...keys.map((k) => cols[k]));
      return Number(r.lastInsertRowid);
    })();

    historico(id, "created", req, { toStageId: etapa?.id, toStatus: "pending", notes: b.fontes?.length ? "Pedido gerado com IA e conferido pela empresa" : null });
    if (recebidoInicial > 0) historico(id, "payment", req, { notes: `Recebido ${recebidoInicial.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}` });
    if (discountStatus === "pending") historico(id, "discount_requested", req, { notes: "Desconto acima do limite: aguardando aprovação" });
    adicionarAoCatalogo(companyId, Array.isArray(b.itens) ? b.itens : []);

    const cfg = configDe(companyId);
    const venda = vendaBruta(companyId, id);
    if (cfg.automacoes.tarefaAposFechamento) criarTarefaVinculada(companyId, venda, { titulo: "Acompanhar venda", prazoDias: 2, responsavelId: venda.sellerId, chave: "pos-venda" }, req.user?.id || "system");
    aoEntrarNaEtapa(companyId, id, req);
    res.json({ success: true, id, numero: venda.numero });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.patch("/gestao/closings/:id", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const atual = vendaBruta(companyId, req.params.id);
    if (!atual) return res.status(404).json({ error: "Venda não encontrada." });
    if (atual.validationStatus === "cancelled") return res.status(409).json({ error: "Venda cancelada não pode ser editada." });
    const { v, erro } = montarVenda(companyId, req.body || {}, atual);
    if (erro) return res.status(400).json({ error: erro });
    if (r2(atual.receivedValue) > v.totalValue + 0.005) return res.status(400).json({ error: "O valor da venda ficou menor que o já recebido. Ajuste os pagamentos antes." });
    // Mudou o desconto: passa de novo pela regra de aprovação.
    const descontoMudou = r2(atual.discountValue) !== v.discountValue || r2(atual.subtotal) !== r2(v.subtotal);
    if (descontoMudou) v.discountStatus = v.discountValue > 0 ? (precisaAprovarDesconto(companyId, v) ? "pending" : "approved") : "none";
    const keys = Object.keys(v);
    db.prepare(`UPDATE closings SET ${keys.map((k) => `${k} = ?`).join(", ")}, updatedAt = ? WHERE id = ? AND companyId = ?`)
      .run(...keys.map((k) => v[k]), Date.now(), atual.id, companyId);
    historico(atual.id, "edited", req, { notes: descontoMudou && v.discountStatus === "pending" ? "Desconto alterado: aguardando aprovação" : null });
    adicionarAoCatalogo(companyId, Array.isArray(req.body?.itens) ? req.body.itens : []);
    if (atual.validationStatus === "confirmed" && configDe(companyId).automacoes.registrarMetas) sincronizarMetas(companyId);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Aprovação do pedido (confirmed), volta para registrada (pending) ou cancelamento.
router.post("/gestao/closings/:id/validate", async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const status = String(req.body?.validationStatus || "");
    if (!["confirmed", "pending", "cancelled"].includes(status)) return res.status(400).json({ error: "Situação inválida." });
    const c = vendaBruta(companyId, req.params.id);
    if (!c) return res.status(404).json({ error: "Venda não encontrada." });
    if (c.validationStatus === status) return res.json({ success: true });
    if (c.validationStatus === "cancelled") return res.status(409).json({ error: "Venda cancelada não pode ser reaberta. Duplique para registrar de novo." });
    if (status === "confirmed" && c.discountStatus === "pending") return res.status(409).json({ error: "Aprove ou recuse o desconto antes de aprovar o pedido." });
    const now = Date.now();
    const notes = txt(req.body?.notes, 500) || null;
    db.prepare("UPDATE closings SET validationStatus = ?, validatedById = ?, validatedAt = ?, validationNotes = ?, cancelledAt = ?, updatedAt = ? WHERE id = ? AND companyId = ?")
      .run(status, req.user?.id || "system", now, notes, status === "cancelled" ? now : null, now, c.id, companyId);
    historico(c.id, status === "cancelled" ? "cancelled" : "validation", req, { fromStatus: c.validationStatus, toStatus: status, notes });

    const cfg = configDe(companyId);
    const avisos = [];
    if (status === "cancelled" && c.pedidoId) {
      try { const p = pedidos.pedidoDe(companyId, c.pedidoId); if (p && ["rascunho", "aprovado", "erro"].includes(p.status)) pedidos.cancelar(companyId, c.pedidoId); }
      catch (e) { avisos.push(e.message); }
    }
    if (status === "confirmed") {
      try { aprovarPedidoDaVenda(companyId, c.id, req); } catch (e) { avisos.push(`Pedido: ${e.message}`); }
      if (cfg.automacoes.sincronizarErp && conexaoErp(companyId)) {
        try { const p = await enviarVendaAoErp(companyId, c.id, req); historico(c.id, "erp_sync", req, { notes: `Pedido enviado ao ERP${p?.erpNumero ? ` (nº ${p.erpNumero})` : ""}` }); }
        catch (e) { avisos.push(`ERP: ${e.message}`); historico(c.id, "erp_error", req, { notes: e.message }); }
      }
    }
    if (cfg.automacoes.registrarMetas && (status === "confirmed" || c.validationStatus === "confirmed")) sincronizarMetas(companyId);
    res.json({ success: true, avisos });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post("/gestao/closings/:id/erp", async (req, res) => {
  const companyId = getCompanyId(req);
  const c = vendaBruta(companyId, req.params.id);
  if (!c) return res.status(404).json({ error: "Venda não encontrada." });
  if (c.validationStatus !== "confirmed") return res.status(409).json({ error: "Aprove o pedido antes de enviar ao ERP." });
  if (!conexaoErp(companyId)) return res.status(409).json({ error: "Conecte o ERP em Leads → Integrações." });
  try {
    const p = await enviarVendaAoErp(companyId, c.id, req);
    historico(c.id, "erp_sync", req, { notes: `Pedido enviado ao ERP${p?.erpNumero ? ` (nº ${p.erpNumero})` : ""}` });
    res.json({ success: true, pedido: { status: p.status, erpNumero: p.erpNumero } });
  } catch (e) {
    historico(c.id, "erp_error", req, { notes: e.message });
    res.status(e?.http || 400).json({ error: e.message });
  }
});

router.post("/gestao/closings/:id/move", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const c = vendaBruta(companyId, req.params.id);
    if (!c) return res.status(404).json({ error: "Venda não encontrada." });
    if (c.validationStatus === "cancelled") return res.status(409).json({ error: "Venda cancelada não muda de etapa." });
    const etapa = db.prepare("SELECT id FROM closing_pipeline_stages WHERE id = ? AND companyId = ? AND isArchived = 0").get(Number(req.body?.stageId), companyId);
    if (!etapa) return res.status(400).json({ error: "Etapa não encontrada." });
    if (etapa.id === c.stageId) return res.json({ success: true });
    db.prepare("UPDATE closings SET stageId = ?, updatedAt = ? WHERE id = ? AND companyId = ?").run(etapa.id, Date.now(), c.id, companyId);
    historico(c.id, "stage_change", req, { fromStageId: c.stageId, toStageId: etapa.id, notes: txt(req.body?.notes, 500) || null });
    aoEntrarNaEtapa(companyId, c.id, req);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post("/gestao/closings/:id/duplicar", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const c = vendaBruta(companyId, req.params.id);
    if (!c) return res.status(404).json({ error: "Venda não encontrada." });
    const base = serializarVenda(c);
    const { v, erro } = montarVenda(companyId, {
      ...base, professionals: base.professionals.filter((p) => !(p.tipo === "interno" && p.id === base.sellerId)).map(({ tipo, id, papel }) => ({ tipo, id, papel })),
      closingDate: Date.now(), paymentDueDate: null, deliveryDate: null,
    });
    if (erro) return res.status(400).json({ error: erro });
    const etapa = db.prepare("SELECT id FROM closing_pipeline_stages WHERE companyId = ? AND isInitial = 1 AND isArchived = 0 LIMIT 1").get(companyId) || etapasAtivas(companyId)[0];
    const now = Date.now();
    const id = db.transaction(() => {
      const numero = (db.prepare("SELECT MAX(numero) AS n FROM closings WHERE companyId = ?").get(companyId).n || 0) + 1;
      const cols = { ...v, companyId, numero, currency: "BRL", stageId: etapa?.id || null, validationStatus: "pending",
        discountStatus: v.discountValue > 0 ? (precisaAprovarDesconto(companyId, v) ? "pending" : "approved") : "none",
        receivedValue: 0, payments: "[]", documents: "[]", fontes: "[]", createdById: req.user?.id || "system", createdAt: now, updatedAt: now };
      const keys = Object.keys(cols);
      return Number(db.prepare(`INSERT INTO closings (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`).run(...keys.map((k) => cols[k])).lastInsertRowid);
    })();
    historico(id, "created", req, { toStageId: etapa?.id, toStatus: "pending", notes: `Duplicada da venda #${c.numero}` });
    aoEntrarNaEtapa(companyId, id, req);
    res.json({ success: true, id });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post("/gestao/closings/:id/desconto", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const c = vendaBruta(companyId, req.params.id);
    if (!c) return res.status(404).json({ error: "Venda não encontrada." });
    if (c.discountStatus !== "pending") return res.status(409).json({ error: "Não há desconto aguardando aprovação." });
    const aprovar = req.body?.aprovar === true;
    if (aprovar) {
      db.prepare("UPDATE closings SET discountStatus = 'approved', updatedAt = ? WHERE id = ?").run(Date.now(), c.id);
    } else {
      // Recusado: a venda volta ao valor sem desconto.
      const { v } = montarVenda(companyId, { discountValue: 0 }, c);
      db.prepare("UPDATE closings SET discountStatus = 'rejected', discountValue = 0, totalValue = ?, professionals = ?, commissionValue = ?, updatedAt = ? WHERE id = ?")
        .run(v.totalValue, v.professionals, v.commissionValue, Date.now(), c.id);
    }
    historico(c.id, aprovar ? "discount_approved" : "discount_rejected", req, { notes: `Desconto de ${Number(c.discountValue).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}` });
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Aprovar comissão só registra a aprovação; nenhum pagamento é gerado aqui.
router.post("/gestao/closings/:id/comissoes", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const c = vendaBruta(companyId, req.params.id);
    if (!c) return res.status(404).json({ error: "Venda não encontrada." });
    if (c.validationStatus !== "confirmed") return res.status(409).json({ error: "Aprove o pedido antes de aprovar comissões." });
    const lista = tryParse(c.professionals, []);
    const alvo = lista.find((p) => p.tipo === "interno" && p.id === Number(req.body?.memberId));
    if (!alvo) return res.status(404).json({ error: "Profissional interno não encontrado nesta venda." });
    alvo.comissaoStatus = req.body?.status === "aprovada" ? "aprovada" : "prevista";
    db.prepare("UPDATE closings SET professionals = ?, updatedAt = ? WHERE id = ?").run(JSON.stringify(lista), Date.now(), c.id);
    historico(c.id, "commission", req, { notes: `Comissão de ${alvo.nome}: ${alvo.comissaoStatus}` });
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── Pagamentos (situação financeira independe da etapa) ──────────────────

router.post("/gestao/closings/:id/pagamentos", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const c = vendaBruta(companyId, req.params.id);
    if (!c) return res.status(404).json({ error: "Venda não encontrada." });
    if (c.validationStatus === "cancelled") return res.status(409).json({ error: "Venda cancelada." });
    const valor = r2(req.body?.valor);
    if (!(valor > 0)) return res.status(400).json({ error: "Informe o valor recebido." });
    const lista = tryParse(c.payments, []);
    const recebido = r2(lista.reduce((s, p) => s + p.valor, 0) + valor);
    if (recebido > r2(c.totalValue) + 0.005) return res.status(400).json({ error: "O valor passa do total da venda." });
    lista.push({ id: uid(), valor, data: dataOuNull(req.body?.data) || Date.now(), metodo: txt(req.body?.metodo, 40), obs: txt(req.body?.obs, 200) });
    db.prepare("UPDATE closings SET payments = ?, receivedValue = ?, updatedAt = ? WHERE id = ?").run(JSON.stringify(lista), recebido, Date.now(), c.id);
    historico(c.id, "payment", req, { notes: `Recebido ${valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}` });
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.delete("/gestao/closings/:id/pagamentos/:pid", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const c = vendaBruta(companyId, req.params.id);
    if (!c) return res.status(404).json({ error: "Venda não encontrada." });
    const lista = tryParse(c.payments, []);
    const alvo = lista.find((p) => p.id === req.params.pid);
    if (!alvo) return res.status(404).json({ error: "Pagamento não encontrado." });
    const resto = lista.filter((p) => p.id !== alvo.id);
    db.prepare("UPDATE closings SET payments = ?, receivedValue = ?, updatedAt = ? WHERE id = ?").run(JSON.stringify(resto), r2(resto.reduce((s, p) => s + p.valor, 0)), Date.now(), c.id);
    historico(c.id, "payment_removed", req, { notes: `Removido recebimento de ${alvo.valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}` });
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── Documentos (contratos, propostas, comprovantes) ──────────────────────

const DOC_FORMATOS = ["pdf", "doc", "docx", "xls", "xlsx", "jpg", "jpeg", "png", "webp"];
const DOC_TIPOS = ["contrato", "proposta", "comprovante", "outro"];
const DOC_LIMITE = 20 * 1024 * 1024;

router.post("/gestao/closings/:id/documentos", async (req, res) => {
  const companyId = getCompanyId(req);
  const c = vendaBruta(companyId, req.params.id);
  if (!c) return res.status(404).json({ error: "Venda não encontrada." });
  if (!armazenamentoDisponivel()) return res.status(503).json({ error: "O envio de arquivos ainda não está disponível." });
  let nome = "";
  try { nome = decodeURIComponent(String(req.get("x-arquivo-nome") || "")); } catch { /* vazio */ }
  nome = nome.replace(/[\\/\u0000-\u001f]/g, "").slice(0, 200);
  const ext = (nome.split(".").pop() || "").toLowerCase();
  if (!nome || !DOC_FORMATOS.includes(ext)) return res.status(422).json({ error: `Use ${DOC_FORMATOS.map((f) => f.toUpperCase()).join(", ")}.` });
  const declarado = Number(req.get("content-length") || 0);
  if (!(declarado > 0)) return res.status(422).json({ error: "O arquivo está vazio." });
  if (declarado > DOC_LIMITE) return res.status(413).json({ error: "Arquivo acima de 20 MB." });
  const tipo = DOC_TIPOS.includes(req.get("x-tipo")) ? req.get("x-tipo") : "outro";
  const mimetype = String(req.get("content-type") || "").split(";")[0].slice(0, 120);
  const id = uid();
  const chave = `fechamentos/${companyId}/${c.id}/${id}.${ext}`;
  try {
    const tamanho = await salvar(chave, req, { contentType: mimetype, maxBytes: DOC_LIMITE });
    // Relê a lista depois do upload: outro envio pode ter terminado no meio.
    const lista = tryParse(vendaBruta(companyId, c.id).documents, []);
    lista.push({ id, nome, tipo, chave, mimetype, tamanho, em: Date.now(), por: req.user?.id || "" });
    db.prepare("UPDATE closings SET documents = ?, updatedAt = ? WHERE id = ?").run(JSON.stringify(lista), Date.now(), c.id);
    historico(c.id, "document", req, { notes: `Anexado: ${nome}` });
    res.status(201).json({ id, nome, tipo, tamanho });
  } catch (e) {
    if (e instanceof ArquivoGrandeDemais) return res.status(413).json({ error: "Arquivo acima de 20 MB." });
    console.error("[fechamentos] upload:", e.message);
    res.status(502).json({ error: "Não foi possível enviar o arquivo. Tente de novo." });
  }
});

router.get("/gestao/closings/:id/documentos/:docId", async (req, res) => {
  const companyId = getCompanyId(req);
  const c = vendaBruta(companyId, req.params.id);
  const doc = c && tryParse(c.documents, []).find((d) => d.id === req.params.docId);
  if (!doc) return res.status(404).json({ error: "Documento não encontrado." });
  try {
    const buf = await lerBuffer(doc.chave, DOC_LIMITE + 1024);
    res.setHeader("Content-Type", doc.mimetype || "application/octet-stream");
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(doc.nome)}`);
    res.send(buf);
  } catch (e) { res.status(502).json({ error: "Não foi possível baixar o arquivo." }); }
});

router.delete("/gestao/closings/:id/documentos/:docId", async (req, res) => {
  const companyId = getCompanyId(req);
  const c = vendaBruta(companyId, req.params.id);
  if (!c) return res.status(404).json({ error: "Venda não encontrada." });
  const lista = tryParse(c.documents, []);
  const doc = lista.find((d) => d.id === req.params.docId);
  if (!doc) return res.status(404).json({ error: "Documento não encontrado." });
  db.prepare("UPDATE closings SET documents = ?, updatedAt = ? WHERE id = ?").run(JSON.stringify(lista.filter((d) => d.id !== doc.id)), Date.now(), c.id);
  historico(c.id, "document_removed", req, { notes: `Removido: ${doc.nome}` });
  try { await remover(doc.chave); } catch (e) { console.warn("[fechamentos] remover arquivo:", e.message); }
  res.json({ success: true });
});

// Só vendas canceladas e sem recebimentos podem ser apagadas de vez.
router.delete("/gestao/closings/:id", async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const c = vendaBruta(companyId, req.params.id);
    if (!c) return res.status(404).json({ error: "Venda não encontrada." });
    if (c.validationStatus !== "cancelled" || (c.receivedValue || 0) > 0) return res.status(409).json({ error: "Cancele a venda antes. Vendas com recebimentos não podem ser apagadas." });
    for (const d of tryParse(c.documents, [])) { try { await remover(d.chave); } catch { /* segue */ } }
    db.prepare("DELETE FROM closing_history WHERE closingId = ?").run(c.id);
    db.prepare("DELETE FROM closings WHERE id = ? AND companyId = ?").run(c.id, companyId);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── Alertas por notificação (pagamentos e entregas atrasados) ────────────
// Cada venda avisa uma vez por tipo de atraso; o aviso volta a valer se o prazo mudar.
function verificarAlertasFechamentos() {
  try {
    const now = Date.now();
    const vendas = db.prepare(`SELECT c.*, s.isCompletion AS stageIsCompletion FROM closings c LEFT JOIN closing_pipeline_stages s ON s.id = c.stageId
      WHERE c.validationStatus != 'cancelled' AND ((c.paymentDueDate IS NOT NULL AND c.paymentDueDate < ? AND c.receivedValue < c.totalValue - 0.005)
      OR (c.deliveryDate IS NOT NULL AND c.deliveryDate < ?))`).all(now, now);
    const cfgs = new Map();
    for (const c of vendas) {
      if (!cfgs.has(c.companyId)) cfgs.set(c.companyId, configDe(c.companyId));
      const cfg = cfgs.get(c.companyId);
      const alertas = tryParse(c.alertas, {});
      const enviar = [];
      if (cfg.automacoes.alertarPagamentos && c.paymentDueDate < now && c.receivedValue < c.totalValue - 0.005 && alertas.pagamento !== c.paymentDueDate) {
        enviar.push([`Pagamento atrasado: venda #${c.numero}`, `${c.clientName} — falta receber ${r2(c.totalValue - c.receivedValue).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`]);
        alertas.pagamento = c.paymentDueDate;
      }
      if (cfg.automacoes.alertarEntregas && c.deliveryDate && c.deliveryDate < now && !c.stageIsCompletion && alertas.entrega !== c.deliveryDate) {
        enviar.push([`Entrega atrasada: venda #${c.numero}`, `${c.clientName} — prazo era ${new Date(c.deliveryDate).toLocaleDateString("pt-BR")}`]);
        alertas.entrega = c.deliveryDate;
      }
      if (!enviar.length) continue;
      const destinos = new Set([...usuariosDaEmpresa(c.companyId), usuarioDoMembro(c.sellerId)].filter(Boolean));
      for (const [titulo, corpo] of enviar) for (const u of destinos) {
        try { notificar(u, "fechamento", titulo, corpo); } catch (e) { console.warn("[fechamentos] alerta:", e.message); }
      }
      db.prepare("UPDATE closings SET alertas = ? WHERE id = ?").run(JSON.stringify(alertas), c.id);
    }
  } catch (e) { console.warn("[fechamentos] verificar alertas:", e.message); }
}
setTimeout(verificarAlertasFechamentos, 60 * 1000).unref?.();
setInterval(verificarAlertasFechamentos, 60 * 60 * 1000).unref?.();

// ═══════════════════════════════════════════════════════════════
// TAREFAS DO TIME INTERNO
// ═══════════════════════════════════════════════════════════════

router.get("/gestao/team-tasks", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { memberId, status, priority } = req.query;
    let sql = "SELECT t.*, m.name as memberName FROM team_tasks t JOIN internal_team m ON t.memberId = m.id WHERE t.companyId = ?";
    const params = [companyId];
    if (memberId) { sql += " AND t.memberId = ?"; params.push(Number(memberId)); }
    if (status) { sql += " AND t.status = ?"; params.push(status); }
    if (priority) { sql += " AND t.priority = ?"; params.push(priority); }
    sql += " ORDER BY CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END, t.dueDate ASC NULLS LAST, t.createdAt DESC";
    res.json(db.prepare(sql).all(...params));
  } catch (e) { res.json([]); }
});

router.post("/gestao/team-tasks", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { memberId, title, description, estimatedHours, priority, dueDate } = req.body;
    if (!memberId || !title) return res.status(400).json({ error: "Membro e título são obrigatórios." });
    const now = Date.now();
    const result = db.prepare(`
      INSERT INTO team_tasks (companyId, memberId, title, description, estimatedHours, priority, dueDate, createdById, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(companyId, memberId, title, description || null, estimatedHours || null,
      priority || "normal", dueDate || null, req.user?.id || "system", now, now);
    res.json({ success: true, id: Number(result.lastInsertRowid) });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.patch("/gestao/team-tasks/:id", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const fields = ["title", "description", "estimatedHours", "priority", "dueDate", "status"];
    const sets = []; const params = [];
    for (const f of fields) {
      if (req.body[f] !== undefined) { sets.push(`${f} = ?`); params.push(req.body[f]); }
    }
    if (!sets.length) return res.json({ success: true });
    const now = Date.now();
    if (req.body.status === "done") { sets.push("completedAt = ?"); params.push(now); }
    else if (req.body.status && req.body.status !== "done") { sets.push("completedAt = ?"); params.push(null); }
    sets.push("updatedAt = ?"); params.push(now);
    params.push(req.params.id, companyId);
    db.prepare(`UPDATE team_tasks SET ${sets.join(", ")} WHERE id = ? AND companyId = ?`).run(...params);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.delete("/gestao/team-tasks/:id", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    db.prepare("DELETE FROM team_tasks WHERE id = ? AND companyId = ?").run(req.params.id, companyId);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ══════════════════════════════════════════════════════
//  GESTÃO DE TAREFAS
// ══════════════════════════════════════════════════════

router.get("/gestao/tarefas/stats", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const now = Date.now();
    const rows = db.prepare(
      "SELECT status, COUNT(*) as cnt FROM gestao_tarefas WHERE companyId = ? GROUP BY status"
    ).all(companyId);
    const get = (s) => rows.find((r) => r.status === s)?.cnt || 0;
    const total = rows.reduce((s, r) => s + r.cnt, 0);
    const atrasadas = db.prepare(
      "SELECT COUNT(*) as cnt FROM gestao_tarefas WHERE companyId = ? AND dueDate < ? AND status NOT IN ('done','cancelled')"
    ).get(companyId, now)?.cnt || 0;
    res.json({
      total,
      pending: get("pending"),
      in_progress: get("in_progress"),
      awaiting_approval: get("awaiting_approval"),
      done: get("done"),
      atrasadas,
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.get("/gestao/tarefas", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { status, priority, category, memberId, search } = req.query;
    let where = "companyId = ?";
    const params = [companyId];
    if (status) { where += " AND status = ?"; params.push(status); }
    if (priority) { where += " AND priority = ?"; params.push(priority); }
    if (category) { where += " AND category = ?"; params.push(category); }
    if (memberId) { where += " AND EXISTS (SELECT 1 FROM json_each(responsaveis) WHERE value = ?)"; params.push(Number(memberId)); }
    if (search) { where += " AND title LIKE ?"; params.push(`%${search}%`); }
    const rows = db.prepare(
      `SELECT * FROM gestao_tarefas WHERE ${where} ORDER BY dueDate ASC, createdAt DESC LIMIT 200`
    ).all(...params);
    res.json(rows.map((r) => ({
      ...r,
      responsaveis: tryParse(r.responsaveis, []),
      checklist: tryParse(r.checklist, []),
      recorrencia: tryParse(r.recorrencia, null),
      vinculo: tryParse(r.vinculo, null),
      comentarios: tryParse(r.comentarios, []),
      evidencias: tryParse(r.evidencias, []),
    })));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Rascunho de tarefa gerado pela IA — só preenche o formulário; nada é salvo sem o gestor confirmar.
const SCHEMA_TAREFA = {
  type: "object", additionalProperties: false,
  required: ["title", "description", "instructions", "category", "priority", "estimatedHours", "validationType", "checklist", "criterios"],
  properties: {
    title: { type: "string" },
    description: { type: "string" },
    instructions: { type: "string" },
    category: { type: "string" },
    priority: { type: "string", enum: ["low", "normal", "high", "urgent"] },
    estimatedHours: { type: "number" },
    validationType: { type: "string", enum: ["self", "manager", "evidence", "checklist"] },
    checklist: { type: "array", items: { type: "string" } },
    criterios: { type: "string" },
  },
};
let clienteIA = null;
router.post("/gestao/tarefas/ia", async (req, res) => {
  try {
    const prompt = String(req.body?.prompt || "").trim().slice(0, 2000);
    if (!prompt) return res.status(400).json({ error: "Descreva a tarefa." });
    if (!process.env.ANTHROPIC_API_KEY) return res.status(503).json({ error: "IA indisponível no momento." });
    clienteIA ||= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 1, timeout: 60000 });
    const r = await clienteIA.beta.messages.create({
      model: process.env.IA_TAREFAS_MODELO || "claude-sonnet-5-5", max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA_TAREFA } },
      system: "Você monta tarefas operacionais para colaboradores internos de uma empresa brasileira. Responda em português do Brasil. Título curto e objetivo. Instruções em passos práticos. Checklist com 3 a 8 itens verificáveis. estimatedHours realista. Use validationType \"manager\" quando houver entrega para o gestor conferir, \"evidence\" quando precisar de comprovante, \"checklist\" quando os itens bastarem e \"self\" para rotinas simples.",
      messages: [{ role: "user", content: `<pedido>\n${prompt.replace(/<\/?pedido>/gi, "")}\n</pedido>` }],
    });
    if (["refusal", "max_tokens"].includes(r.stop_reason)) return res.status(502).json({ error: "A IA não conseguiu gerar a tarefa." });
    const j = JSON.parse(r.content.find((b) => b.type === "text")?.text || "{}");
    res.json({ tarefa: { ...j, checklist: (j.checklist || []).map((text) => ({ text, done: false })) } });
  } catch (e) { res.status(500).json({ error: "Erro ao gerar com IA." }); }
});

router.get("/gestao/tarefas/:id", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const r = db.prepare("SELECT * FROM gestao_tarefas WHERE id = ? AND companyId = ?").get(req.params.id, companyId);
    if (!r) return res.status(404).json({ error: "Tarefa não encontrada." });
    res.json({
      ...r,
      responsaveis: tryParse(r.responsaveis, []),
      checklist: tryParse(r.checklist, []),
      recorrencia: tryParse(r.recorrencia, null),
      vinculo: tryParse(r.vinculo, null),
      comentarios: tryParse(r.comentarios, []),
      evidencias: tryParse(r.evidencias, []),
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

function tryParse(v, fallback) {
  try { return v ? JSON.parse(v) : fallback; } catch { return fallback; }
}

router.post("/gestao/tarefas", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const {
      title, description, instructions, category, tipo, recorrencia,
      quantidadeMeta, responsaveis, startDate, dueDate, estimatedHours,
      priority, validationType, checklist, criterios, vinculo,
      templateId, bonificacao,
    } = req.body;
    if (!title) return res.status(400).json({ error: "Título é obrigatório." });
    const now = Date.now();
    const result = db.prepare(`
      INSERT INTO gestao_tarefas
        (companyId,title,description,instructions,category,tipo,recorrencia,quantidadeMeta,
         responsaveis,startDate,dueDate,estimatedHours,priority,validationType,checklist,
         criterios,vinculo,templateId,bonificacao,createdById,createdAt,updatedAt)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).run(
      companyId, title, description || null, instructions || null,
      category || null, tipo || "unica",
      recorrencia ? JSON.stringify(recorrencia) : null,
      quantidadeMeta || null,
      JSON.stringify(responsaveis || []),
      startDate || null, dueDate || null, estimatedHours || null,
      priority || "normal", validationType || "self",
      JSON.stringify(checklist || []),
      criterios || null,
      vinculo ? JSON.stringify(vinculo) : null,
      templateId || null, bonificacao || null,
      req.user?.id || "system", now, now,
    );
    res.json({ success: true, id: Number(result.lastInsertRowid) });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.patch("/gestao/tarefas/:id", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const jsonFields = new Set(["responsaveis", "checklist", "recorrencia", "vinculo", "comentarios", "evidencias"]);
    const allowed = [
      "title","description","instructions","category","tipo","recorrencia","quantidadeMeta",
      "responsaveis","startDate","dueDate","estimatedHours","registeredHours","priority",
      "status","validationType","checklist","criterios","vinculo","bonificacao",
      "returnedReason","comentarios","evidencias",
    ];
    const sets = []; const params = [];
    for (const f of allowed) {
      if (req.body[f] !== undefined) {
        sets.push(`${f} = ?`);
        params.push(jsonFields.has(f) ? JSON.stringify(req.body[f]) : req.body[f]);
      }
    }
    if (!sets.length) return res.json({ success: true });
    const now = Date.now();
    if (req.body.status === "done") { sets.push("completedAt = ?"); params.push(now); }
    if (req.body.status === "awaiting_approval") { sets.push("returnedAt = ?"); params.push(null); }
    sets.push("updatedAt = ?"); params.push(now);
    params.push(req.params.id, companyId);
    db.prepare(`UPDATE gestao_tarefas SET ${sets.join(", ")} WHERE id = ? AND companyId = ?`).run(...params);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post("/gestao/tarefas/:id/status", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { status, reason } = req.body;
    if (!status) return res.status(400).json({ error: "Status é obrigatório." });
    const now = Date.now();
    const extra = {};
    if (status === "done") extra.completedAt = now;
    if (status === "in_progress") extra.returnedAt = null;
    if (reason) extra.returnedReason = reason;
    const sets = Object.keys(extra).map((k) => `${k} = ?`);
    const params = Object.values(extra);
    sets.push("status = ?", "updatedAt = ?");
    params.push(status, now, req.params.id, companyId);
    db.prepare(`UPDATE gestao_tarefas SET ${sets.join(", ")} WHERE id = ? AND companyId = ?`).run(...params);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.delete("/gestao/tarefas/:id", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    db.prepare("DELETE FROM gestao_tarefas WHERE id = ? AND companyId = ?").run(req.params.id, companyId);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Modelos de tarefa
router.get("/gestao/tarefa-modelos", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const rows = db.prepare(
      "SELECT * FROM gestao_tarefa_modelos WHERE companyId = ? OR builtin = 1 ORDER BY builtin DESC, titulo ASC"
    ).all(companyId);
    res.json(rows.map((r) => ({ ...r, dados: tryParse(r.dados, {}) })));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post("/gestao/tarefa-modelos", (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { titulo, dados } = req.body;
    if (!titulo) return res.status(400).json({ error: "Título é obrigatório." });
    const now = Date.now();
    const result = db.prepare(
      "INSERT INTO gestao_tarefa_modelos (companyId, titulo, dados, builtin, createdAt) VALUES (?, ?, ?, 0, ?)"
    ).run(companyId, titulo, JSON.stringify(dados || {}), now);
    res.json({ success: true, id: Number(result.lastInsertRowid) });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

export default router;
