import { useState, useEffect, useCallback } from "react";
import { api, apiPatch, apiDelete } from "../../lib/api.js";
import {
  Plus, Search, Filter, LayoutList, LayoutGrid, CalendarDays,
  ChevronDown, ChevronRight, MoreVertical, Clock, User, Flag,
  CheckCircle2, Circle, AlertTriangle, Sparkles, X, Check,
  ArrowLeft, Trash2, Edit3, MessageSquare, Paperclip, RefreshCw,
  Tag, Link2, ChevronUp, Play, Pause, RotateCcw, Send,
  ListChecks, Zap, Users,
} from "lucide-react";

const STATUS = {
  pending:           { label: "Aguardando",       color: "var(--muted)" },
  in_progress:       { label: "Em andamento",      color: "var(--brand)" },
  awaiting_approval: { label: "Aguard. aprovação", color: "var(--amber)" },
  done:              { label: "Concluída",          color: "var(--green)" },
  cancelled:         { label: "Cancelada",          color: "var(--red)" },
};

const PRIORITY = {
  low:    { label: "Baixa",  color: "var(--muted)" },
  normal: { label: "Normal", color: "var(--brand)" },
  high:   { label: "Alta",   color: "var(--amber)" },
  urgent: { label: "Urgente",color: "var(--red)" },
};

const TIPO = {
  unica:      "Única",
  recorrente: "Recorrente",
  quantidade: "Por quantidade",
};

const KANBAN_COLS = [
  { key: "pending",           label: "Aguardando" },
  { key: "in_progress",       label: "Em andamento" },
  { key: "awaiting_approval", label: "Aguard. aprovação" },
  { key: "done",              label: "Concluídas" },
];

const TEMPLATES = [
  { id: "visita",       titulo: "Visita comercial",    category: "Comercial",    estimatedHours: 2 },
  { id: "proposta",     titulo: "Envio de proposta",   category: "Comercial",    estimatedHours: 1 },
  { id: "followup",     titulo: "Follow-up de lead",   category: "Comercial",    estimatedHours: 0.5 },
  { id: "onboarding",   titulo: "Onboarding de cliente",category:"Pós-venda",    estimatedHours: 3 },
  { id: "relatorio",    titulo: "Relatório semanal",   category: "Administrativo",estimatedHours: 1 },
  { id: "reuniao",      titulo: "Reunião de equipe",   category: "Interno",      estimatedHours: 1 },
  { id: "treinamento",  titulo: "Treinamento",         category: "Capacitação",  estimatedHours: 4 },
  { id: "ligacao",      titulo: "Ligação de prospecção",category:"Comercial",    estimatedHours: 0.5 },
  { id: "entrega",      titulo: "Entrega de produto",  category: "Operacional",  estimatedHours: 2 },
  { id: "manutencao",   titulo: "Manutenção técnica",  category: "Operacional",  estimatedHours: 3 },
  { id: "marketing",    titulo: "Publicação de conteúdo",category:"Marketing",   estimatedHours: 1 },
  { id: "financeiro",   titulo: "Conciliação financeira",category:"Financeiro",  estimatedHours: 2 },
];

const s = {
  page: { padding: "24px", maxWidth: 1200, margin: "0 auto" },
  row: { display: "flex", alignItems: "center", gap: 12 },
  title: { fontSize: 22, fontWeight: 700, color: "var(--ink)", margin: 0 },
  cards: { display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(160px,1fr))", gap: 12, margin: "20px 0" },
  card: (active) => ({
    background: "var(--surface-solid)", border: `1px solid ${active ? "var(--brand)" : "var(--border)"}`,
    borderRadius: 10, padding: "14px 16px", cursor: "pointer",
    transition: "border-color .15s",
  }),
  cardVal: { fontSize: 28, fontWeight: 700, color: "var(--ink)", lineHeight: 1.1 },
  cardLbl: { fontSize: 12, color: "var(--muted)", marginTop: 2 },
  toolbar: { display: "flex", alignItems: "center", gap: 8, marginBottom: 16, flexWrap: "wrap" },
  search: {
    display: "flex", alignItems: "center", gap: 8, background: "var(--surface-2)",
    border: "1px solid var(--border)", borderRadius: 8, padding: "0 12px",
    height: 36, flex: 1, minWidth: 160,
  },
  searchInput: {
    border: "none", background: "transparent", outline: "none",
    color: "var(--ink)", fontSize: 13, flex: 1,
  },
  iconBtn: (active) => ({
    display: "flex", alignItems: "center", justifyContent: "center",
    width: 36, height: 36, borderRadius: 8, cursor: "pointer",
    background: active ? "var(--brand)" : "var(--surface-2)",
    border: `1px solid ${active ? "var(--brand)" : "var(--border)"}`,
    color: active ? "#fff" : "var(--muted)",
  }),
  btn: {
    display: "flex", alignItems: "center", gap: 6, padding: "0 14px",
    height: 36, borderRadius: 8, fontWeight: 600, fontSize: 13,
    cursor: "pointer", border: "none", background: "var(--brand)", color: "#fff",
  },
  outBtn: {
    display: "flex", alignItems: "center", gap: 6, padding: "0 12px",
    height: 36, borderRadius: 8, fontWeight: 500, fontSize: 13,
    cursor: "pointer", border: "1px solid var(--border)", background: "var(--surface-2)", color: "var(--ink)",
  },
  table: { width: "100%", borderCollapse: "collapse" },
  th: { padding: "10px 12px", textAlign: "left", fontSize: 11, fontWeight: 600,
        color: "var(--muted)", borderBottom: "1px solid var(--border)", whiteSpace: "nowrap" },
  td: { padding: "11px 12px", fontSize: 13, color: "var(--ink)",
        borderBottom: "1px solid var(--border)", verticalAlign: "middle" },
  badge: (color) => ({
    display: "inline-flex", alignItems: "center", gap: 4,
    padding: "2px 8px", borderRadius: 20, fontSize: 11, fontWeight: 600,
    background: `color-mix(in srgb, ${color} 12%, transparent)`, color,
  }),
  kanban: { display: "flex", gap: 12, overflowX: "auto", paddingBottom: 16 },
  col: { minWidth: 240, maxWidth: 280, flex: "0 0 260px", background: "var(--surface-2)",
         borderRadius: 10, padding: 12 },
  colHead: { fontSize: 13, fontWeight: 700, color: "var(--ink)", marginBottom: 10,
             display: "flex", alignItems: "center", justifyContent: "space-between" },
  kCard: {
    background: "var(--surface-solid)", border: "1px solid var(--border)",
    borderRadius: 8, padding: 12, marginBottom: 8, cursor: "grab",
  },
  kTitle: { fontSize: 13, fontWeight: 600, color: "var(--ink)", marginBottom: 6 },
  cal: { display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: 2 },
  calHead: { fontSize: 11, color: "var(--muted)", fontWeight: 600, textAlign: "center", padding: "4px 0" },
  calDay: (hasTask, today) => ({
    minHeight: 70, background: today ? "var(--brand-50)" : "var(--surface-2)",
    borderRadius: 6, padding: 4, fontSize: 11,
    border: `1px solid ${today ? "var(--brand)" : "var(--border)"}`,
  }),
  calNum: (today) => ({ fontSize: 11, fontWeight: today ? 700 : 400,
                        color: today ? "var(--brand)" : "var(--muted)", marginBottom: 2 }),
  calDot: (color) => ({
    fontSize: 10, background: `color-mix(in srgb, ${color} 12%, transparent)`, color,
    borderRadius: 4, padding: "1px 4px", marginBottom: 1,
    overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
  }),
  overlay: {
    position: "fixed", inset: 0, background: "rgba(0,0,0,.45)",
    display: "flex", alignItems: "flex-end", justifyContent: "flex-end",
    zIndex: 999,
  },
  drawer: {
    width: "min(100vw,520px)", height: "100vh", background: "var(--surface-solid)",
    borderLeft: "1px solid var(--border)", overflowY: "auto",
    display: "flex", flexDirection: "column",
  },
  drawerHead: {
    padding: "20px 24px 16px", borderBottom: "1px solid var(--border)",
    display: "flex", alignItems: "center", justifyContent: "space-between",
  },
  drawerBody: { flex: 1, padding: "20px 24px", display: "flex", flexDirection: "column", gap: 16 },
  drawerFoot: { padding: "16px 24px", borderTop: "1px solid var(--border)", display: "flex", gap: 10 },
  label: { fontSize: 12, fontWeight: 600, color: "var(--muted)", marginBottom: 4 },
  input: {
    width: "100%", padding: "9px 12px", borderRadius: 8, fontSize: 13,
    border: "1px solid var(--border)", background: "var(--surface-2)", color: "var(--ink)", outline: "none",
    boxSizing: "border-box",
  },
  textarea: {
    width: "100%", padding: "9px 12px", borderRadius: 8, fontSize: 13,
    border: "1px solid var(--border)", background: "var(--surface-2)", color: "var(--ink)", outline: "none",
    boxSizing: "border-box", resize: "vertical", minHeight: 72,
  },
  row2: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 },
  section: { borderTop: "1px solid var(--border)", paddingTop: 16, marginTop: 4 },
};

// ── Componentes de suporte ──────────────────────────────────────────────────

function StatCard({ label, value, color, active, onClick }) {
  return (
    <div style={s.card(active)} onClick={onClick}>
      <div style={{ ...s.cardVal, color: color || "var(--ink)" }}>{value ?? "—"}</div>
      <div style={s.cardLbl}>{label}</div>
    </div>
  );
}

function StatusBadge({ status }) {
  const st = STATUS[status] || { label: status, color: "var(--muted)" };
  return <span style={s.badge(st.color)}>{st.label}</span>;
}

function PriBadge({ priority }) {
  const pr = PRIORITY[priority] || { label: priority, color: "var(--muted)" };
  return <span style={s.badge(pr.color)}><Flag size={10} />{pr.label}</span>;
}

// Custo/hora a partir da remuneração cadastrada em Meu time (≈4,33 semanas/mês).
function custoHora(m) {
  if (!m?.baseSalary || !["fixo", "fixo_comissao", "personalizado"].includes(m.compensationModel)) return 0;
  return m.baseSalary / ((m.weeklyHours || 44) * 4.33);
}

function custoEstimado(task, members) {
  const horas = parseFloat(task.estimatedHours) || 0;
  if (!horas) return null;
  const ids = task.responsaveis || [];
  const porHora = ids.reduce((sum, id) => sum + custoHora(members.find((m) => m.id === id)), 0);
  const extraTarefa = ids.reduce((sum, id) => {
    const m = members.find((x) => x.id === id);
    return sum + (m?.compensationModel === "tarefa" ? m.taskRate || 0 : 0);
  }, 0);
  const total = porHora * horas + extraTarefa;
  return total > 0 ? total : null;
}

function fmtBRL(v) {
  if (v == null) return "—";
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function fmtDate(ts) {
  if (!ts) return "—";
  return new Date(ts).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" });
}

function isOverdue(task) {
  return task.dueDate && task.dueDate < Date.now() && !["done", "cancelled"].includes(task.status);
}

function ChecklistBar({ items }) {
  if (!items?.length) return null;
  const done = items.filter((i) => i.done).length;
  const pct = Math.round((done / items.length) * 100);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
      <div style={{ flex: 1, height: 4, background: "var(--border)", borderRadius: 4 }}>
        <div style={{ width: `${pct}%`, height: "100%", background: "var(--brand)", borderRadius: 4 }} />
      </div>
      <span style={{ fontSize: 10, color: "var(--muted)" }}>{done}/{items.length}</span>
    </div>
  );
}

// ── Drawer de criação/edição ────────────────────────────────────────────────

function TaskDrawer({ task, members, onClose, onSaved, aviso }) {
  const editing = !!task?.id;
  const [step, setStep] = useState(0); // 0=base, 1=config, 2=checklist, 3=ai
  const [form, setForm] = useState({
    title: "", description: "", instructions: "", category: "",
    tipo: "unica", priority: "normal", validationType: "self",
    responsaveis: [], startDate: "", dueDate: "", estimatedHours: "",
    checklist: [], criterios: "", bonificacao: "",
    templateId: null,
    ...(task || {}),
    startDate: task?.startDate ? new Date(task.startDate).toISOString().split("T")[0] : "",
    dueDate: task?.dueDate ? new Date(task.dueDate).toISOString().split("T")[0] : "",
  });
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [checkInput, setCheckInput] = useState("");

  const set = (k, v) => setForm((p) => ({ ...p, [k]: v }));

  async function gerarComIA() {
    if (!aiPrompt.trim()) return;
    setAiLoading(true);
    try {
      const data = await api.post("/gestao/tarefas/ia", { prompt: aiPrompt });
      if (data.tarefa) setForm((p) => ({ ...p, ...data.tarefa, templateId: null }));
      setStep(0);
      aviso?.("Rascunho gerado pela IA. Revise antes de salvar.");
    } catch (e) { aviso?.(e.message || "Erro ao gerar com IA."); }
    setAiLoading(false);
  }

  async function salvar() {
    if (!form.title.trim()) { aviso?.("Título é obrigatório."); return; }
    setSaving(true);
    try {
      const payload = {
        ...form,
        startDate: form.startDate ? new Date(form.startDate).getTime() : null,
        dueDate: form.dueDate ? new Date(form.dueDate).getTime() : null,
        estimatedHours: form.estimatedHours ? parseFloat(form.estimatedHours) : null,
        bonificacao: form.bonificacao ? parseFloat(form.bonificacao) : null,
      };
      if (editing) await api.patch(`/gestao/tarefas/${task.id}`, payload);
      else await api.post("/gestao/tarefas", payload);
      onSaved?.();
      onClose();
    } catch (e) { aviso?.(e.message); }
    setSaving(false);
  }

  function addCheck() {
    if (!checkInput.trim()) return;
    set("checklist", [...form.checklist, { text: checkInput.trim(), done: false }]);
    setCheckInput("");
  }

  function toggleCheck(i) {
    const c = [...form.checklist];
    c[i] = { ...c[i], done: !c[i].done };
    set("checklist", c);
  }

  function removeCheck(i) {
    set("checklist", form.checklist.filter((_, idx) => idx !== i));
  }

  const steps = ["Base", "Config.", "Checklist", "IA"];

  return (
    <div style={s.overlay} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div style={s.drawer}>
        <div style={s.drawerHead}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)" }}>
              {editing ? "Editar tarefa" : "Nova tarefa"}
            </div>
            <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
              {steps.map((lbl, i) => (
                <button
                  key={i}
                  onClick={() => setStep(i)}
                  style={{
                    padding: "3px 10px", borderRadius: 20, fontSize: 11, fontWeight: 600,
                    border: "none", cursor: "pointer",
                    background: step === i ? "var(--brand)" : "var(--surface-2)",
                    color: step === i ? "#fff" : "var(--muted)",
                  }}
                >{lbl}</button>
              ))}
            </div>
          </div>
          <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted)" }}>
            <X size={18} />
          </button>
        </div>

        <div style={s.drawerBody}>
          {step === 0 && (
            <>
              {!editing && (
                <div>
                  <div style={s.label}>Modelo de tarefa</div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {TEMPLATES.map((t) => (
                      <button
                        key={t.id}
                        onClick={() => setForm((p) => ({
                          ...p, title: t.titulo, category: t.category,
                          estimatedHours: t.estimatedHours, templateId: t.id,
                        }))}
                        style={{
                          padding: "4px 10px", borderRadius: 20, fontSize: 11,
                          cursor: "pointer",
                          background: form.templateId === t.id ? "var(--brand)" : "var(--surface-2)",
                          border: `1px solid ${form.templateId === t.id ? "var(--brand)" : "var(--border)"}`,
                          color: form.templateId === t.id ? "#fff" : "var(--ink)",
                        }}
                      >{t.titulo}</button>
                    ))}
                  </div>
                </div>
              )}
              <div>
                <div style={s.label}>Título *</div>
                <input style={s.input} value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="Nome da tarefa" />
              </div>
              <div>
                <div style={s.label}>Descrição</div>
                <textarea style={s.textarea} value={form.description} onChange={(e) => set("description", e.target.value)} placeholder="O que precisa ser feito" />
              </div>
              <div style={s.row2}>
                <div>
                  <div style={s.label}>Categoria</div>
                  <input style={s.input} value={form.category} onChange={(e) => set("category", e.target.value)} placeholder="Ex: Comercial" />
                </div>
                <div>
                  <div style={s.label}>Tipo</div>
                  <select style={s.input} value={form.tipo} onChange={(e) => set("tipo", e.target.value)}>
                    {Object.entries(TIPO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </div>
              </div>
              <div style={s.row2}>
                <div>
                  <div style={s.label}>Início</div>
                  <input type="date" style={s.input} value={form.startDate} onChange={(e) => set("startDate", e.target.value)} />
                </div>
                <div>
                  <div style={s.label}>Prazo</div>
                  <input type="date" style={s.input} value={form.dueDate} onChange={(e) => set("dueDate", e.target.value)} />
                </div>
              </div>
            </>
          )}

          {step === 1 && (
            <>
              <div>
                <div style={s.label}>Responsáveis</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
                  {members.map((m) => {
                    const sel = form.responsaveis.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        onClick={() => set("responsaveis", sel
                          ? form.responsaveis.filter((r) => r !== m.id)
                          : [...form.responsaveis, m.id]
                        )}
                        style={{
                          display: "flex", alignItems: "center", gap: 6,
                          padding: "4px 10px", borderRadius: 20, fontSize: 12,
                          cursor: "pointer",
                          background: sel ? "var(--brand)" : "var(--surface-2)",
                          border: `1px solid ${sel ? "var(--brand)" : "var(--border)"}`,
                          color: sel ? "#fff" : "var(--ink)",
                        }}
                      >
                        <User size={12} />{m.name}
                      </button>
                    );
                  })}
                  {!members.length && <span style={{ fontSize: 12, color: "var(--muted)" }}>Nenhum membro cadastrado.</span>}
                </div>
              </div>
              <div style={s.row2}>
                <div>
                  <div style={s.label}>Prioridade</div>
                  <select style={s.input} value={form.priority} onChange={(e) => set("priority", e.target.value)}>
                    {Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                  </select>
                </div>
                <div>
                  <div style={s.label}>Horas estimadas</div>
                  <input type="number" style={s.input} value={form.estimatedHours} onChange={(e) => set("estimatedHours", e.target.value)} placeholder="0.0" step="0.5" />
                </div>
              </div>
              {custoEstimado(form, members) != null && (
                <div style={{ display: "flex", alignItems: "center", gap: 8, background: "var(--brand-50)", borderRadius: 8, padding: "8px 12px", fontSize: 12, color: "var(--ink)" }}>
                  <Zap size={14} style={{ color: "var(--brand)" }} />
                  Custo estimado com base na remuneração do time: <b>{fmtBRL(custoEstimado(form, members))}</b>
                </div>
              )}
              {form.tipo === "quantidade" && (
                <div>
                  <div style={s.label}>Meta de quantidade</div>
                  <input type="number" style={s.input} value={form.quantidadeMeta || ""} onChange={(e) => set("quantidadeMeta", e.target.value ? parseInt(e.target.value, 10) : null)} placeholder="Ex: 30 ligações" />
                </div>
              )}
              {form.tipo === "recorrente" && (
                <div>
                  <div style={s.label}>Frequência</div>
                  <select style={s.input} value={form.recorrencia?.frequencia || "semanal"} onChange={(e) => set("recorrencia", { ...(form.recorrencia || {}), frequencia: e.target.value })}>
                    <option value="diaria">Diária</option>
                    <option value="semanal">Semanal</option>
                    <option value="quinzenal">Quinzenal</option>
                    <option value="mensal">Mensal</option>
                  </select>
                </div>
              )}
              <div>
                <div style={s.label}>Tipo de validação</div>
                <select style={s.input} value={form.validationType} onChange={(e) => set("validationType", e.target.value)}>
                  <option value="self">Auto-avaliação</option>
                  <option value="manager">Aprovação do gestor</option>
                  <option value="evidence">Envio de evidência</option>
                  <option value="checklist">Checklist completo</option>
                </select>
              </div>
              <div>
                <div style={s.label}>Instruções detalhadas</div>
                <textarea style={s.textarea} value={form.instructions} onChange={(e) => set("instructions", e.target.value)} placeholder="Passo a passo, links, referências..." />
              </div>
              <div>
                <div style={s.label}>Critérios de aceitação</div>
                <textarea style={{ ...s.textarea, minHeight: 56 }} value={form.criterios} onChange={(e) => set("criterios", e.target.value)} placeholder="O que define que a tarefa está pronta?" />
              </div>
              <div>
                <div style={s.label}>Bonificação (R$)</div>
                <input type="number" style={s.input} value={form.bonificacao} onChange={(e) => set("bonificacao", e.target.value)} placeholder="0.00" step="0.01" />
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div>
                <div style={s.label}>Itens do checklist</div>
                <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
                  <input
                    style={{ ...s.input }}
                    value={checkInput}
                    onChange={(e) => setCheckInput(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && addCheck()}
                    placeholder="Adicionar item e pressionar Enter"
                  />
                  <button onClick={addCheck} style={{ ...s.btn, padding: "0 12px" }}><Plus size={15} /></button>
                </div>
                {form.checklist.map((item, i) => (
                  <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 0", borderBottom: "1px solid var(--border)" }}>
                    <button onClick={() => toggleCheck(i)} style={{ background: "none", border: "none", cursor: "pointer", color: item.done ? "var(--brand)" : "var(--muted)" }}>
                      {item.done ? <CheckCircle2 size={16} /> : <Circle size={16} />}
                    </button>
                    <span style={{ flex: 1, fontSize: 13, color: "var(--ink)", textDecoration: item.done ? "line-through" : "none" }}>{item.text}</span>
                    <button onClick={() => removeCheck(i)} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted)" }}><X size={14} /></button>
                  </div>
                ))}
                {!form.checklist.length && <div style={{ fontSize: 12, color: "var(--muted)", padding: "8px 0" }}>Nenhum item adicionado.</div>}
              </div>
            </>
          )}

          {step === 3 && (
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
                <Sparkles size={18} style={{ color: "var(--brand)" }} />
                <span style={{ fontWeight: 700, color: "var(--ink)" }}>Gerar tarefa com IA</span>
              </div>
              <div style={s.label}>Descreva o que precisa ser feito</div>
              <textarea
                style={{ ...s.textarea, minHeight: 100 }}
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="Ex: Criar uma rotina de follow-up para leads que não responderam em 3 dias..."
              />
              <button
                onClick={gerarComIA}
                disabled={aiLoading}
                style={{ ...s.btn, marginTop: 12, opacity: aiLoading ? 0.6 : 1 }}
              >
                {aiLoading ? <RefreshCw size={14} style={{ animation: "spin 1s linear infinite" }} /> : <Sparkles size={14} />}
                {aiLoading ? "Gerando..." : "Gerar com IA"}
              </button>
            </div>
          )}
        </div>

        <div style={s.drawerFoot}>
          <button onClick={onClose} style={s.outBtn}>Cancelar</button>
          <button onClick={salvar} disabled={saving} style={{ ...s.btn, flex: 1, justifyContent: "center", opacity: saving ? 0.7 : 1 }}>
            {saving ? "Salvando..." : (editing ? "Salvar alterações" : "Criar tarefa")}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Painel de detalhe da tarefa ─────────────────────────────────────────────

function TaskDetail({ task: t, members, onClose, onRefresh, aviso }) {
  const [comentario, setComentario] = useState("");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  const memberName = (id) => members.find((m) => m.id === id)?.name || `#${id}`;

  async function changeStatus(status, reason) {
    setSaving(true);
    try {
      await api.post(`/gestao/tarefas/${t.id}/status`, { status, reason });
      onRefresh?.();
    } catch (e) { aviso?.(e.message); }
    setSaving(false);
  }

  async function enviarComentario() {
    if (!comentario.trim()) return;
    const novos = [...(t.comentarios || []), { texto: comentario.trim(), at: Date.now() }];
    await apiPatch(`/gestao/tarefas/${t.id}`, { comentarios: novos });
    setComentario("");
    onRefresh?.();
  }

  async function toggleItem(i) {
    const c = [...(t.checklist || [])];
    c[i] = { ...c[i], done: !c[i].done };
    await apiPatch(`/gestao/tarefas/${t.id}`, { checklist: c });
    onRefresh?.();
  }

  async function deletar() {
    if (!confirm("Excluir esta tarefa?")) return;
    await apiDelete(`/gestao/tarefas/${t.id}`);
    onClose();
    onRefresh?.();
  }

  const overdue = isOverdue(t);

  return (
    <div style={s.overlay} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div style={{ ...s.drawer, width: "min(100vw,580px)" }}>
        <div style={s.drawerHead}>
          <div style={{ flex: 1 }}>
            <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
              <div>
                <div style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)", marginBottom: 4 }}>{t.title}</div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <StatusBadge status={t.status} />
                  <PriBadge priority={t.priority} />
                  {overdue && <span style={s.badge("var(--red)")}><AlertTriangle size={10} />Atrasada</span>}
                  {t.category && <span style={s.badge("var(--muted)")}><Tag size={10} />{t.category}</span>}
                </div>
              </div>
            </div>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button onClick={() => setEditing(true)} style={{ ...s.outBtn, padding: "0 10px" }}><Edit3 size={14} /></button>
            <button onClick={deletar} style={{ ...s.outBtn, padding: "0 10px", color: "var(--red)", borderColor: "var(--red)" }}><Trash2 size={14} /></button>
            <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted)" }}><X size={18} /></button>
          </div>
        </div>

        <div style={{ ...s.drawerBody, gap: 12 }}>
          {/* Info grid */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {[
              ["Prazo", fmtDate(t.dueDate)],
              ["Início", fmtDate(t.startDate)],
              ["Horas est.", t.estimatedHours ? `${t.estimatedHours}h` : "—"],
              ["Tipo", TIPO[t.tipo] || t.tipo],
              ["Custo estimado", fmtBRL(custoEstimado(t, members))],
              ["Bonificação", t.bonificacao ? fmtBRL(t.bonificacao) : "—"],
            ].map(([k, v]) => (
              <div key={k} style={{ background: "var(--surface-2)", borderRadius: 8, padding: "8px 10px" }}>
                <div style={{ fontSize: 10, color: "var(--muted)", fontWeight: 600, marginBottom: 2 }}>{k}</div>
                <div style={{ fontSize: 13, color: "var(--ink)", fontWeight: 600 }}>{v}</div>
              </div>
            ))}
          </div>

          {/* Responsáveis */}
          {t.responsaveis?.length > 0 && (
            <div>
              <div style={s.label}>Responsáveis</div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {t.responsaveis.map((id) => (
                  <span key={id} style={{ ...s.badge("var(--brand)"), gap: 4 }}><User size={10} />{memberName(id)}</span>
                ))}
              </div>
            </div>
          )}

          {/* Descrição */}
          {t.description && (
            <div>
              <div style={s.label}>Descrição</div>
              <div style={{ fontSize: 13, color: "var(--ink)", lineHeight: 1.5 }}>{t.description}</div>
            </div>
          )}

          {/* Checklist */}
          {t.checklist?.length > 0 && (
            <div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <div style={s.label}>Checklist</div>
              </div>
              <ChecklistBar items={t.checklist} />
              {t.checklist.map((item, i) => (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 0", borderBottom: "1px solid var(--border)" }}>
                  <button onClick={() => toggleItem(i)} style={{ background: "none", border: "none", cursor: "pointer", color: item.done ? "var(--brand)" : "var(--muted)" }}>
                    {item.done ? <CheckCircle2 size={15} /> : <Circle size={15} />}
                  </button>
                  <span style={{ flex: 1, fontSize: 13, color: "var(--ink)", textDecoration: item.done ? "line-through" : "none" }}>{item.text}</span>
                </div>
              ))}
            </div>
          )}

          {/* Critérios */}
          {t.criterios && (
            <div>
              <div style={s.label}>Critérios de aceitação</div>
              <div style={{ fontSize: 13, color: "var(--ink)", background: "var(--surface-2)", borderRadius: 8, padding: "8px 10px" }}>{t.criterios}</div>
            </div>
          )}

          {/* Ações de status */}
          <div style={s.section}>
            <div style={s.label}>Ações</div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {t.status === "pending" && (
                <button onClick={() => changeStatus("in_progress")} style={s.btn}><Play size={13} />Iniciar</button>
              )}
              {t.status === "in_progress" && (
                t.validationType === "self"
                  ? <button onClick={() => changeStatus("done")} style={{ ...s.btn, background: "var(--green)" }}><Check size={13} />Concluir</button>
                  : <button
                      onClick={() => {
                        if (t.validationType === "checklist" && (t.checklist || []).some((i) => !i.done)) {
                          aviso?.("Conclua todos os itens do checklist antes de enviar.");
                          return;
                        }
                        changeStatus("awaiting_approval");
                      }}
                      style={s.btn}
                    ><Send size={13} />Enviar para aprovação</button>
              )}
              {t.status === "awaiting_approval" && (
                <>
                  <button onClick={() => changeStatus("done")} style={{ ...s.btn, background: "var(--green)" }}><Check size={13} />Aprovar</button>
                  <button onClick={() => { const r = prompt("Motivo da devolução:"); if (r) changeStatus("in_progress", r); }}
                    style={{ ...s.btn, background: "var(--red)" }}><RotateCcw size={13} />Devolver</button>
                </>
              )}
              {t.status === "done" && (
                <button onClick={() => changeStatus("in_progress")} style={s.outBtn}><RotateCcw size={13} />Reabrir</button>
              )}
            </div>
          </div>

          {/* Comentários */}
          <div style={s.section}>
            <div style={s.label}>Comentários ({t.comentarios?.length || 0})</div>
            {t.comentarios?.map((c, i) => (
              <div key={i} style={{ padding: "8px 10px", background: "var(--surface-2)", borderRadius: 8, marginBottom: 6, fontSize: 13 }}>
                <div style={{ color: "var(--ink)" }}>{c.texto}</div>
                <div style={{ fontSize: 10, color: "var(--muted)", marginTop: 2 }}>{fmtDate(c.at)}</div>
              </div>
            ))}
            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <input style={{ ...s.input, flex: 1 }} value={comentario} onChange={(e) => setComentario(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && enviarComentario()}
                placeholder="Adicionar comentário..." />
              <button onClick={enviarComentario} style={{ ...s.btn, padding: "0 12px" }}><Send size={14} /></button>
            </div>
          </div>
        </div>
      </div>

      {editing && (
        <TaskDrawer
          task={t}
          members={members}
          onClose={() => setEditing(false)}
          onSaved={onRefresh}
          aviso={aviso}
        />
      )}
    </div>
  );
}

// ── Visualização calendário ─────────────────────────────────────────────────

function CalView({ tasks, onSelect }) {
  const today = new Date();
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth());

  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = Array.from({ length: 42 }, (_, i) => {
    const day = i - firstDay + 1;
    return day > 0 && day <= daysInMonth ? day : null;
  });

  const tasksByDay = {};
  tasks.forEach((t) => {
    if (!t.dueDate) return;
    const d = new Date(t.dueDate);
    if (d.getFullYear() === year && d.getMonth() === month) {
      const k = d.getDate();
      if (!tasksByDay[k]) tasksByDay[k] = [];
      tasksByDay[k].push(t);
    }
  });

  const months = ["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"];
  const prev = () => { if (month === 0) { setMonth(11); setYear(y => y - 1); } else setMonth(m => m - 1); };
  const next = () => { if (month === 11) { setMonth(0); setYear(y => y + 1); } else setMonth(m => m + 1); };

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
        <button onClick={prev} style={s.outBtn}>&lt;</button>
        <span style={{ fontWeight: 700, color: "var(--ink)", minWidth: 120, textAlign: "center" }}>
          {months[month]} {year}
        </span>
        <button onClick={next} style={s.outBtn}>&gt;</button>
      </div>
      <div style={s.cal}>
        {["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"].map((d) => (
          <div key={d} style={s.calHead}>{d}</div>
        ))}
        {cells.map((day, i) => {
          const isToday = day === today.getDate() && month === today.getMonth() && year === today.getFullYear();
          const dayTasks = day ? (tasksByDay[day] || []) : [];
          return (
            <div key={i} style={s.calDay(dayTasks.length > 0, isToday)}>
              {day && <div style={s.calNum(isToday)}>{day}</div>}
              {dayTasks.slice(0, 2).map((t) => (
                <div key={t.id} onClick={() => onSelect(t)} style={s.calDot(STATUS[t.status]?.color || "var(--muted)")}>
                  {t.title}
                </div>
              ))}
              {dayTasks.length > 2 && (
                <div style={{ fontSize: 9, color: "var(--muted)" }}>+{dayTasks.length - 2}</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Componente principal ────────────────────────────────────────────────────

export default function GestaoTarefas({ aviso }) {
  const [tasks, setTasks] = useState([]);
  const [members, setMembers] = useState([]);
  const [stats, setStats] = useState({});
  const [view, setView] = useState("lista"); // lista | kanban | calendario
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterPri, setFilterPri] = useState("");
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [dragId, setDragId] = useState(null);

  const load = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (filterStatus) params.set("status", filterStatus);
      if (filterPri) params.set("priority", filterPri);

      const [tData, mData, sData] = await Promise.all([
        api(`/gestao/tarefas?${params}`),
        api("/gestao/team?status=active"),
        api("/gestao/tarefas/stats"),
      ]);
      setTasks(Array.isArray(tData) ? tData : []);
      setMembers(Array.isArray(mData) ? mData : []);
      setStats(sData && !sData.error ? sData : {});
    } catch { aviso?.("Erro ao carregar tarefas."); }
    setLoading(false);
  }, [filterStatus, filterPri]);

  useEffect(() => { load(); }, [load]);

  const memberName = (id) => members.find((m) => m.id === id)?.name || `#${id}`;

  // Kanban drag
  async function onDrop(status) {
    if (!dragId) return;
    await apiPatch(`/gestao/tarefas/${dragId}`, { status });
    setDragId(null);
    load();
  }

  const STAT_CARDS = [
    { key: "total",             label: "Total",               value: stats.total },
    { key: "pending",           label: "Aguardando",          value: stats.pending },
    { key: "in_progress",       label: "Em andamento",        value: stats.in_progress, color: "var(--brand)" },
    { key: "awaiting_approval", label: "Aguard. aprovação",   value: stats.awaiting_approval, color: "var(--amber)" },
    { key: "done",              label: "Concluídas",          value: stats.done, color: "var(--green)" },
    { key: "atrasadas",         label: "Atrasadas",           value: stats.atrasadas, color: "var(--red)" },
  ];

  const filteredTasks = tasks.filter((t) => {
    if (search && !t.title.toLowerCase().includes(search.toLowerCase())) return false;
    if (onlyOverdue && !isOverdue(t)) return false;
    return true;
  });

  const selected = selectedId ? tasks.find((t) => t.id === selectedId) : null;
  const setSelected = (t) => setSelectedId(t?.id ?? null);

  function clicarCard(key) {
    if (key === "atrasadas") { setOnlyOverdue((v) => !v); setFilterStatus(""); return; }
    setOnlyOverdue(false);
    setFilterStatus(key === "total" || filterStatus === key ? "" : key);
  }

  return (
    <div style={s.page}>
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>

      {/* Header */}
      <div style={{ ...s.row, justifyContent: "space-between", marginBottom: 4 }}>
        <h2 style={s.title}>Gestão de Tarefas</h2>
        <button style={s.btn} onClick={() => setDrawerOpen(true)}>
          <Plus size={15} />Nova tarefa
        </button>
      </div>

      {/* Stats */}
      <div style={s.cards}>
        {STAT_CARDS.map((c) => (
          <StatCard key={c.key} label={c.label} value={c.value} color={c.color}
            active={c.key === "atrasadas" ? onlyOverdue : (filterStatus === c.key || (c.key === "total" && !filterStatus && !onlyOverdue))}
            onClick={() => clicarCard(c.key)} />
        ))}
      </div>

      {/* Toolbar */}
      <div style={s.toolbar}>
        <div style={s.search}>
          <Search size={14} style={{ color: "var(--muted)", flexShrink: 0 }} />
          <input style={s.searchInput} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar tarefas..." />
          {search && <button onClick={() => setSearch("")} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted)" }}><X size={12} /></button>}
        </div>

        <select style={{ ...s.outBtn, padding: "0 10px" }} value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
          <option value="">Todos os status</option>
          {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>

        <select style={{ ...s.outBtn, padding: "0 10px" }} value={filterPri} onChange={(e) => setFilterPri(e.target.value)}>
          <option value="">Todas as prioridades</option>
          {Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>

        <div style={{ display: "flex", gap: 4 }}>
          {[["lista", LayoutList], ["kanban", LayoutGrid], ["calendario", CalendarDays]].map(([v, Icon]) => (
            <button key={v} style={s.iconBtn(view === v)} onClick={() => setView(v)}><Icon size={15} /></button>
          ))}
        </div>
      </div>

      {loading && <div style={{ color: "var(--muted)", fontSize: 13, padding: "24px 0", textAlign: "center" }}>Carregando...</div>}

      {!loading && filteredTasks.length === 0 && (
        <div style={{ textAlign: "center", padding: "48px 0" }}>
          <ListChecks size={40} style={{ color: "var(--muted)", margin: "0 auto 12px", display: "block" }} />
          <div style={{ fontWeight: 700, color: "var(--ink)", marginBottom: 6 }}>Nenhuma tarefa encontrada</div>
          <div style={{ color: "var(--muted)", fontSize: 13, marginBottom: 16 }}>Crie a primeira tarefa da sua equipe</div>
          <button style={s.btn} onClick={() => setDrawerOpen(true)}><Plus size={14} />Nova tarefa</button>
        </div>
      )}

      {/* Vista Lista */}
      {!loading && view === "lista" && filteredTasks.length > 0 && (
        <div style={{ overflowX: "auto" }}>
          <table style={s.table}>
            <thead>
              <tr>
                <th style={s.th}>Tarefa</th>
                <th style={s.th}>Status</th>
                <th style={s.th}>Prioridade</th>
                <th style={s.th}>Responsáveis</th>
                <th style={s.th}>Prazo</th>
                <th style={s.th}>Progresso</th>
              </tr>
            </thead>
            <tbody>
              {filteredTasks.map((t) => (
                <tr key={t.id} onClick={() => setSelected(t)} style={{ cursor: "pointer" }}
                  onMouseEnter={(e) => e.currentTarget.style.background = "var(--surface-2)"}
                  onMouseLeave={(e) => e.currentTarget.style.background = ""}>
                  <td style={s.td}>
                    <div style={{ fontWeight: 600, color: "var(--ink)" }}>{t.title}</div>
                    {t.category && <div style={{ fontSize: 11, color: "var(--muted)" }}>{t.category}</div>}
                  </td>
                  <td style={s.td}><StatusBadge status={t.status} /></td>
                  <td style={s.td}><PriBadge priority={t.priority} /></td>
                  <td style={s.td}>
                    <div style={{ display: "flex", gap: 4 }}>
                      {(t.responsaveis || []).slice(0, 3).map((id) => (
                        <span key={id} style={{ fontSize: 11, background: "var(--surface-2)", borderRadius: 20, padding: "2px 6px", color: "var(--ink)" }}>
                          {memberName(id)}
                        </span>
                      ))}
                      {(t.responsaveis || []).length > 3 && (
                        <span style={{ fontSize: 11, color: "var(--muted)" }}>+{t.responsaveis.length - 3}</span>
                      )}
                    </div>
                  </td>
                  <td style={{ ...s.td, color: isOverdue(t) ? "var(--red)" : "var(--ink)" }}>
                    {fmtDate(t.dueDate)}
                    {isOverdue(t) && <AlertTriangle size={11} style={{ marginLeft: 4, verticalAlign: "middle" }} />}
                  </td>
                  <td style={s.td} onClick={(e) => e.stopPropagation()}>
                    <ChecklistBar items={t.checklist} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Vista Kanban */}
      {!loading && view === "kanban" && (
        <div style={s.kanban}>
          {KANBAN_COLS.map((col) => {
            const colTasks = filteredTasks.filter((t) => t.status === col.key);
            return (
              <div
                key={col.key}
                style={s.col}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => onDrop(col.key)}
              >
                <div style={s.colHead}>
                  <span>{col.label}</span>
                  <span style={{ background: "var(--surface-solid)", borderRadius: 20, padding: "1px 7px", fontSize: 11 }}>
                    {colTasks.length}
                  </span>
                </div>
                {colTasks.map((t) => (
                  <div
                    key={t.id}
                    draggable
                    onDragStart={() => setDragId(t.id)}
                    onClick={() => setSelected(t)}
                    style={{ ...s.kCard, opacity: dragId === t.id ? 0.5 : 1 }}
                  >
                    <div style={s.kTitle}>{t.title}</div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 4 }}>
                      <PriBadge priority={t.priority} />
                      {t.category && <span style={{ ...s.badge("var(--muted)"), fontSize: 10 }}>{t.category}</span>}
                    </div>
                    {t.dueDate && (
                      <div style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: isOverdue(t) ? "var(--red)" : "var(--muted)" }}>
                        <Clock size={10} />{fmtDate(t.dueDate)}
                      </div>
                    )}
                    {(t.responsaveis || []).length > 0 && (
                      <div style={{ display: "flex", gap: 4, marginTop: 6 }}>
                        {t.responsaveis.slice(0, 2).map((id) => (
                          <span key={id} style={{ fontSize: 10, background: "var(--surface-2)", borderRadius: 20, padding: "1px 5px", color: "var(--muted)" }}>
                            {memberName(id)}
                          </span>
                        ))}
                      </div>
                    )}
                    <ChecklistBar items={t.checklist} />
                  </div>
                ))}
                {colTasks.length === 0 && (
                  <div style={{ fontSize: 11, color: "var(--muted)", textAlign: "center", padding: "12px 0" }}>
                    Nenhuma tarefa
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Vista Calendário */}
      {!loading && view === "calendario" && (
        <CalView tasks={filteredTasks} onSelect={setSelected} />
      )}

      {/* Drawer criação */}
      {drawerOpen && (
        <TaskDrawer
          members={members}
          onClose={() => setDrawerOpen(false)}
          onSaved={load}
          aviso={aviso}
        />
      )}

      {/* Detalhe da tarefa */}
      {selected && (
        <TaskDetail
          task={selected}
          members={members}
          onClose={() => setSelected(null)}
          onRefresh={load}
          aviso={aviso}
        />
      )}
    </div>
  );
}
