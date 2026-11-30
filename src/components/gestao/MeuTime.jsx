import { useEffect, useState, useCallback, useRef } from "react";
import {
  Plus, Search, X, Users, MoreVertical, LayoutGrid, List,
  UserPlus, UserMinus, Pencil, Trash2, Mail, ChevronRight,
  Shield, Activity, Target as TargetIcon, Info, CheckSquare,
  DollarSign, Clock, AlertCircle, ChevronLeft, ChevronDown,
  Briefcase, Calendar, Zap, Flag, Circle, CheckCircle2,
} from "lucide-react";
import { api, apiPatch, apiDelete } from "../../lib/api.js";

const AZUL = "#2563eb";
const AZUL_SUAVE = "#eff6ff";
const BORDA = "#e5e7eb";
const VERDE = "#16a34a";
const AMARELO = "#d97706";
const VERMELHO = "#dc2626";

const JOB_TITLES = ["SDR", "BDR", "Closer", "Vendedor", "Gestor comercial", "Coordenador", "Analista"];

const COMPENSATION_MODELS = [
  { key: "fixo", label: "Salário fixo" },
  { key: "fixo_comissao", label: "Fixo + comissão" },
  { key: "comissionado", label: "Exclusivamente comissionado" },
  { key: "tarefa", label: "Pagamento por tarefa" },
  { key: "personalizado", label: "Personalizado" },
  { key: "nao_informado", label: "Não informado" },
];

const ACCESS_LEVELS = [
  { key: "administrador", label: "Administrador", desc: "Acesso total à conta" },
  { key: "gestor", label: "Gestor", desc: "Gerencia equipe e campanhas" },
  { key: "colaborador", label: "Colaborador", desc: "Acesso às funcionalidades autorizadas" },
  { key: "personalizado", label: "Personalizado", desc: "Permissões individuais" },
];

const STATUS_MAP = {
  active: { label: "Ativo", color: VERDE, bg: "#dcfce7" },
  pending_invite: { label: "Convite enviado", color: AMARELO, bg: "#fef3c7" },
  invited: { label: "Convite enviado", color: AMARELO, bg: "#fef3c7" },
  deactivated: { label: "Desativado", color: VERMELHO, bg: "#fee2e2" },
};

const TASK_STATUS = {
  pending: { label: "Pendente", color: "#6b7280", bg: "#f3f4f6" },
  in_progress: { label: "Em andamento", color: AZUL, bg: "#eff6ff" },
  done: { label: "Concluída", color: VERDE, bg: "#dcfce7" },
  cancelled: { label: "Cancelada", color: VERMELHO, bg: "#fee2e2" },
};

const PRIORITY_MAP = {
  low: { label: "Baixa", color: "#6b7280" },
  normal: { label: "Normal", color: AZUL },
  high: { label: "Alta", color: AMARELO },
  urgent: { label: "Urgente", color: VERMELHO },
};

const initials = (name) => {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

const fmtDate = (ts) => {
  if (!ts) return "—";
  return new Date(ts).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" });
};

const fmtMoney = (v) =>
  v != null ? `R$ ${Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "—";

const EMPTY_FORM = {
  name: "", email: "", phone: "", photo: "", jobTitle: "Vendedor",
  departmentId: "", managerId: "", startDate: "", weeklyHours: "",
  compensationModel: "nao_informado", baseSalary: "", commissionPercent: "",
  taskRate: "", compensationNotes: "", accessLevel: "colaborador",
  sendInvite: true,
};

const STEPS = ["Dados pessoais", "Função", "Remuneração", "Permissões"];

export default function MeuTime({ aviso }) {
  // Resultado do último convite enviado: link para copiar e mandar pelo WhatsApp.
  const [convite, setConvite] = useState(null);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({ total: 0, active: 0, pending: 0, tasksInProgress: 0 });
  const [monthlyCost, setMonthlyCost] = useState(0);
  const [departments, setDepartments] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [search, setSearch] = useState("");
  const [filterRole, setFilterRole] = useState("");
  const [filterDept, setFilterDept] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [viewMode, setViewMode] = useState("cards");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerStep, setDrawerStep] = useState(0);
  const [editingId, setEditingId] = useState(null);
  const [detailMember, setDetailMember] = useState(null);
  const [detailTab, setDetailTab] = useState("info");
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [saving, setSaving] = useState(false);
  const [menuOpen, setMenuOpen] = useState(null);
  const [taskModal, setTaskModal] = useState(null); // memberId
  const menuRef = useRef(null);

  const loadAll = useCallback(async () => {
    const [membersRes, statsRes, deptsRes, costRes] = await Promise.all([
      api("/gestao/team"),
      api("/gestao/team-stats"),
      api("/gestao/departments"),
      api("/gestao/team-cost"),
    ]);
    if (Array.isArray(membersRes)) setMembers(membersRes);
    else if (membersRes?.members) setMembers(membersRes.members);
    else setMembers([]);
    if (statsRes && !statsRes.error) setStats(statsRes);
    if (Array.isArray(deptsRes)) setDepartments(deptsRes);
    else if (deptsRes?.departments) setDepartments(deptsRes.departments);
    else setDepartments([]);
    if (costRes && !costRes.error) setMonthlyCost(costRes.total || 0);
    setLoading(false);
  }, []);

  const loadTasks = useCallback(async () => {
    const r = await api("/gestao/team-tasks");
    if (Array.isArray(r)) setTasks(r);
  }, []);

  useEffect(() => { loadAll(); loadTasks(); }, [loadAll, loadTasks]);

  useEffect(() => {
    if (menuOpen === null) return;
    const handler = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(null);
    };
    document.addEventListener("pointerdown", handler);
    return () => document.removeEventListener("pointerdown", handler);
  }, [menuOpen]);

  const memberTasks = (memberId) => tasks.filter((t) => t.memberId === memberId);
  const memberDoneTasks = (memberId) => tasks.filter((t) => t.memberId === memberId && t.status === "done").length;
  const memberActiveTasks = (memberId) => tasks.filter((t) => t.memberId === memberId && t.status === "in_progress").length;

  const filtered = members.filter((m) => {
    if (filterRole && m.jobTitle !== filterRole) return false;
    if (filterDept && String(m.departmentId) !== filterDept) return false;
    if (filterStatus && m.status !== filterStatus) return false;
    if (search) {
      const s = search.toLowerCase();
      if (!m.name?.toLowerCase().includes(s) && !m.email?.toLowerCase().includes(s) && !m.jobTitle?.toLowerCase().includes(s)) return false;
    }
    return true;
  });

  const openAdd = () => {
    setForm({ ...EMPTY_FORM });
    setEditingId(null);
    setDrawerStep(0);
    setDrawerOpen(true);
    setDetailMember(null);
  };

  const openEdit = (m) => {
    setForm({
      name: m.name || "", email: m.email || "", phone: m.phone || "", photo: m.photo || "",
      jobTitle: m.jobTitle || "Vendedor",
      departmentId: m.departmentId ? String(m.departmentId) : "",
      managerId: m.managerId ? String(m.managerId) : "",
      startDate: m.startDate ? new Date(m.startDate).toISOString().slice(0, 10) : "",
      weeklyHours: m.weeklyHours || "",
      compensationModel: m.compensationModel || "nao_informado",
      baseSalary: m.baseSalary || "", commissionPercent: m.commissionPercent || "",
      taskRate: m.taskRate || "", compensationNotes: m.compensationNotes || "",
      accessLevel: m.accessLevel || "colaborador", sendInvite: false,
    });
    setEditingId(m.id);
    setDrawerStep(0);
    setDrawerOpen(true);
    setDetailMember(null);
    setMenuOpen(null);
  };

  const openDetail = (m) => {
    setDetailMember(m);
    setDetailTab("info");
    setDrawerOpen(false);
  };

  const save = async () => {
    if (!form.name.trim()) return;
    setSaving(true);
    const body = {
      ...form,
      departmentId: form.departmentId ? Number(form.departmentId) : null,
      managerId: form.managerId ? Number(form.managerId) : null,
      startDate: form.startDate ? new Date(form.startDate).getTime() : null,
      weeklyHours: form.weeklyHours ? Number(form.weeklyHours) : null,
      baseSalary: form.baseSalary ? Number(form.baseSalary) : null,
      commissionPercent: form.commissionPercent ? Number(form.commissionPercent) : null,
      taskRate: form.taskRate ? Number(form.taskRate) : null,
    };
    let memberId = editingId;
    if (editingId) {
      await apiPatch("/gestao/team/" + editingId, body);
    } else {
      const r = await api("/gestao/team", body);
      memberId = r?.id;
    }
    if (!editingId && form.sendInvite && form.email && memberId) {
      await gerarConvite({ id: memberId, name: form.name, email: form.email });
    }
    setSaving(false);
    setDrawerOpen(false);
    loadAll();
    loadTasks();
  };

  const toggleStatus = async (m) => {
    const newStatus = m.status === "active" ? "deactivated" : "active";
    await api("/gestao/team/" + m.id + "/status", { status: newStatus });
    setMenuOpen(null);
    if (detailMember?.id === m.id) setDetailMember({ ...m, status: newStatus });
    loadAll();
  };

  const remove = async (m) => {
    if (!confirm(`Remover ${m.name} do time?`)) return;
    await apiDelete("/gestao/team/" + m.id);
    setMenuOpen(null);
    if (detailMember?.id === m.id) setDetailMember(null);
    loadAll();
    loadTasks();
  };

  // O convite cria o acesso do colaborador: pelo link ele define a senha e já
  // entra aprovado nas campanhas da empresa.
  const gerarConvite = async (m) => {
    const r = await api("/gestao/team/" + m.id + "/invite", {});
    if (!r || r.error) { aviso?.(r?.error || "Não foi possível gerar o convite."); return; }
    setConvite({ nome: m.name, email: m.email, link: r.link, emailEnviado: r.emailEnviado, copiado: false });
  };

  const sendInviteFor = async (m) => {
    setMenuOpen(null);
    await gerarConvite(m);
    loadAll();
  };

  const copiarConvite = async () => {
    try { await navigator.clipboard.writeText(convite.link); setConvite((c) => ({ ...c, copiado: true })); }
    catch { aviso?.("Não foi possível copiar. Selecione o link e copie."); }
  };

  const getDeptName = (id) => departments.find((d) => d.id === id)?.name || "—";
  const getManagerName = (id) => members.find((m) => m.id === id)?.name || "—";

  const compLabel = (model) => COMPENSATION_MODELS.find((c) => c.key === model)?.label || "Não informado";

  if (loading) return <div className="vx-fade" style={{ padding: 40, textAlign: "center" }}><div className="vx-spinner" /></div>;

  const statusBadge = (status) => {
    const s = STATUS_MAP[status] || STATUS_MAP.active;
    return (
      <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, fontWeight: 500, padding: "2px 9px", borderRadius: 20, background: s.bg, color: s.color }}>
        <span style={{ width: 5, height: 5, borderRadius: "50%", background: s.color }} />{s.label}
      </span>
    );
  };

  const avatar = (m, size = 36) => (
    <div style={{
      width: size, height: size, borderRadius: "50%", background: AZUL_SUAVE,
      display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
      fontSize: size * 0.36, fontWeight: 700, color: AZUL, overflow: "hidden",
    }}>
      {m.photo
        ? <img src={m.photo} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        : initials(m.name)}
    </div>
  );

  // ── Empty state ──
  if (members.length === 0 && !search && !filterRole && !filterDept && !filterStatus) {
    return (
      <div className="vx-fade">
        <PageHeader onAdd={openAdd} />
        <div style={{ textAlign: "center", padding: "60px 24px", border: `1px dashed ${BORDA}`, borderRadius: 16, marginTop: 24 }}>
          <span style={{ width: 64, height: 64, borderRadius: 16, background: AZUL_SUAVE, display: "inline-flex", alignItems: "center", justifyContent: "center", marginBottom: 20 }}>
            <Users size={32} style={{ color: AZUL }} />
          </span>
          <h2 style={{ fontSize: 20, fontWeight: 700, margin: "0 0 8px" }}>Seu time comercial começa aqui</h2>
          <p style={{ fontSize: 14, color: "#737373", margin: "0 0 24px", maxWidth: 400, marginInline: "auto" }}>
            Cadastre seus colaboradores internos, defina funções, remuneração e permissões de acesso.
          </p>
          <button className="vx-btn vx-btn-primary" onClick={openAdd} style={{ gap: 6, background: AZUL, borderColor: AZUL }}>
            <UserPlus size={18} /> Adicionar primeiro colaborador
          </button>
        </div>
        {drawerOpen && (
          <DrawerForm
            form={form} setForm={setForm} saving={saving} editingId={editingId}
            step={drawerStep} setStep={setDrawerStep}
            departments={departments} members={members}
            onSave={save} onClose={() => setDrawerOpen(false)}
            onAddDept={async (name) => {
              const r = await api("/gestao/departments", { name });
              if (r && !r.error) {
                const res = await api("/gestao/departments");
                setDepartments(Array.isArray(res) ? res : res?.departments || []);
              }
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="vx-fade" style={{ position: "relative" }}>
      <PageHeader onAdd={openAdd} />

      {/* Stats */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(190px,1fr))", gap: 12, marginBottom: 24 }}>
        {[
          { label: "Colaboradores", value: stats.total, icon: Users, color: AZUL, bg: AZUL_SUAVE },
          { label: "Ativos", value: stats.active, icon: CheckCircle2, color: VERDE, bg: "#dcfce7" },
          { label: "Tarefas em andamento", value: stats.tasksInProgress ?? 0, icon: CheckSquare, color: AMARELO, bg: "#fef3c7" },
          { label: "Custo mensal estimado", value: fmtMoney(monthlyCost), icon: DollarSign, color: "#7c3aed", bg: "#f5f3ff", isText: true },
        ].map((s, i) => (
          <div key={i} style={{ background: "#fff", border: `1px solid ${BORDA}`, borderRadius: 12, padding: "14px 16px", display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ width: 40, height: 40, borderRadius: 10, background: s.bg, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <s.icon size={18} style={{ color: s.color }} />
            </span>
            <div>
              <div style={{ fontSize: s.isText ? 15 : 22, fontWeight: 700, color: "#171717", lineHeight: 1 }}>{s.value}</div>
              <div style={{ fontSize: 12, color: "#737373", marginTop: 2 }}>{s.label}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Toolbar */}
      <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 18, flexWrap: "wrap" }}>
        <div style={{ position: "relative", flex: "1 1 220px", maxWidth: 300 }}>
          <Search size={15} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "#9ca3af" }} />
          <input className="vx-input" placeholder="Buscar por nome ou função..." value={search}
            onChange={(e) => setSearch(e.target.value)} style={{ paddingLeft: 32, height: 36, width: "100%" }} />
          {search && (
            <button onClick={() => setSearch("")} style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "#9ca3af", padding: 2 }}>
              <X size={13} />
            </button>
          )}
        </div>
        <select className="vx-input" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} style={{ height: 36, width: "auto", minWidth: 120 }}>
          <option value="">Status</option>
          <option value="active">Ativo</option>
          <option value="invited">Convite enviado</option>
          <option value="deactivated">Desativado</option>
        </select>
        <select className="vx-input" value={filterRole} onChange={(e) => setFilterRole(e.target.value)} style={{ height: 36, width: "auto", minWidth: 120 }}>
          <option value="">Função</option>
          {JOB_TITLES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <select className="vx-input" value={filterDept} onChange={(e) => setFilterDept(e.target.value)} style={{ height: 36, width: "auto", minWidth: 130 }}>
          <option value="">Departamento</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        {(search || filterStatus || filterRole || filterDept) && (
          <button className="vx-btn vx-btn-ghost vx-btn-sm" onClick={() => { setSearch(""); setFilterStatus(""); setFilterRole(""); setFilterDept(""); }}>
            <X size={14} /> Limpar
          </button>
        )}
        <div style={{ marginLeft: "auto", display: "flex", gap: 2, background: "#f3f4f6", borderRadius: 10, padding: 2 }}>
          <button onClick={() => setViewMode("cards")} title="Cards"
            style={{ padding: "6px 8px", borderRadius: 8, border: "none", cursor: "pointer", background: viewMode === "cards" ? AZUL : "transparent", color: viewMode === "cards" ? "#fff" : "#737373" }}>
            <LayoutGrid size={15} />
          </button>
          <button onClick={() => setViewMode("table")} title="Lista"
            style={{ padding: "6px 8px", borderRadius: 8, border: "none", cursor: "pointer", background: viewMode === "table" ? AZUL : "transparent", color: viewMode === "table" ? "#fff" : "#737373" }}>
            <List size={15} />
          </button>
        </div>
      </div>

      {/* Content */}
      <div style={{ display: "flex", gap: 20, alignItems: "flex-start" }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          {filtered.length === 0 ? (
            <div style={{ textAlign: "center", padding: "48px 20px", border: `1px dashed ${BORDA}`, borderRadius: 12 }}>
              <Search size={32} strokeWidth={1.3} style={{ color: "#9ca3af", marginBottom: 10 }} />
              <p style={{ fontSize: 14, color: "#737373", margin: 0 }}>Nenhum colaborador encontrado.</p>
            </div>
          ) : viewMode === "cards" ? (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(min(100%,280px),1fr))", gap: 14 }}>
              {filtered.map((m) => {
                const mTasks = memberTasks(m.id);
                const doneCnt = memberDoneTasks(m.id);
                const pct = mTasks.length > 0 ? Math.round((doneCnt / mTasks.length) * 100) : 0;
                const inProg = memberActiveTasks(m.id);
                return (
                  <article key={m.id} style={{ background: "#fff", border: `1px solid ${BORDA}`, borderRadius: 14, padding: 18, display: "flex", flexDirection: "column", gap: 12, transition: "box-shadow .15s" }}
                    onMouseEnter={(e) => e.currentTarget.style.boxShadow = "0 2px 12px rgba(0,0,0,.08)"}
                    onMouseLeave={(e) => e.currentTarget.style.boxShadow = ""}>
                    {/* Header */}
                    <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                      <div style={{ position: "relative" }}>
                        {avatar(m, 46)}
                        <span style={{
                          position: "absolute", bottom: 0, right: 0, width: 11, height: 11, borderRadius: "50%", border: "2px solid #fff",
                          background: m.status === "active" ? VERDE : m.status === "deactivated" ? VERMELHO : AMARELO,
                        }} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 15, fontWeight: 600, color: "#111", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.name}</div>
                        <div style={{ fontSize: 13, color: "#737373" }}>{m.jobTitle || "—"}</div>
                        {m.departmentId && <div style={{ fontSize: 11, color: "#9ca3af", marginTop: 1 }}>{getDeptName(m.departmentId)}</div>}
                      </div>
                      <div style={{ position: "relative", flexShrink: 0 }} ref={menuOpen === m.id ? menuRef : null}>
                        <button onClick={(e) => { e.stopPropagation(); setMenuOpen(menuOpen === m.id ? null : m.id); }}
                          className="vx-btn vx-btn-ghost vx-btn-sm" style={{ padding: 3 }}>
                          <MoreVertical size={15} />
                        </button>
                        {menuOpen === m.id && (
                          <div style={{ position: "absolute", right: 0, top: 28, background: "#fff", border: `1px solid ${BORDA}`, borderRadius: 10, padding: 4, minWidth: 160, zIndex: 20, boxShadow: "0 8px 24px rgba(0,0,0,.1)" }}>
                            <MenuBtn icon={Pencil} label="Editar" onClick={(e) => { e.stopPropagation(); openEdit(m); }} />
                            {m.status !== "deactivated" && m.email && !m.userId && (
                              <MenuBtn icon={Mail} label={m.status === "active" ? "Convidar para a plataforma" : "Reenviar convite de acesso"} onClick={(e) => { e.stopPropagation(); sendInviteFor(m); }} />
                            )}
                            <MenuBtn icon={CheckSquare} label="Adicionar tarefa" onClick={(e) => { e.stopPropagation(); setMenuOpen(null); setTaskModal(m.id); }} />
                            <MenuBtn icon={m.status === "active" ? UserMinus : UserPlus}
                              label={m.status === "active" ? "Desativar" : "Reativar"}
                              onClick={(e) => { e.stopPropagation(); toggleStatus(m); }} />
                            <MenuBtn icon={Trash2} label="Excluir" danger onClick={(e) => { e.stopPropagation(); remove(m); }} />
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Compensation + Status */}
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {statusBadge(m.status)}
                      <span style={{ fontSize: 11, fontWeight: 500, padding: "2px 8px", borderRadius: 20, background: "#f3f4f6", color: "#374151" }}>
                        {compLabel(m.compensationModel)}
                      </span>
                    </div>

                    {/* Task progress */}
                    {mTasks.length > 0 && (
                      <div>
                        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4, fontSize: 12, color: "#737373" }}>
                          <span>{doneCnt} de {mTasks.length} tarefas concluídas</span>
                          <span style={{ color: inProg > 0 ? AZUL : "#9ca3af" }}>{inProg} em andamento</span>
                        </div>
                        <div style={{ height: 5, background: "#f3f4f6", borderRadius: 10, overflow: "hidden" }}>
                          <div style={{ height: "100%", width: `${pct}%`, background: AZUL, borderRadius: 10, transition: "width .3s" }} />
                        </div>
                      </div>
                    )}

                    {/* Monthly cost */}
                    {["fixo", "fixo_comissao", "personalizado"].includes(m.compensationModel) && m.baseSalary > 0 && (
                      <div style={{ fontSize: 12, color: "#737373" }}>
                        <span style={{ color: "#374151", fontWeight: 600 }}>{fmtMoney(m.baseSalary)}</span> / mês
                      </div>
                    )}

                    {/* Actions */}
                    <div style={{ display: "flex", gap: 6, marginTop: 2 }}>
                      <button className="vx-btn vx-btn-ghost vx-btn-sm" onClick={() => openDetail(m)}
                        style={{ flex: 1, fontSize: 12, gap: 4 }}>
                        <ChevronRight size={13} /> Ver colaborador
                      </button>
                      <button className="vx-btn vx-btn-ghost vx-btn-sm" onClick={() => setTaskModal(m.id)}
                        title="Adicionar tarefa" style={{ padding: "5px 8px" }}>
                        <Plus size={15} />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="vx-table-wrap">
              <table className="vx-table" style={{ fontSize: 13 }}>
                <thead>
                  <tr>
                    <th style={{ width: 44 }}></th>
                    <th>Nome</th>
                    <th>Função</th>
                    <th>Departamento</th>
                    <th>Status</th>
                    <th>Tarefas</th>
                    <th>Remuneração</th>
                    <th style={{ width: 40 }}></th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((m) => {
                    const doneCnt = memberDoneTasks(m.id);
                    const total = memberTasks(m.id).length;
                    return (
                      <tr key={m.id} onClick={() => openDetail(m)} style={{ cursor: "pointer" }}>
                        <td>{avatar(m)}</td>
                        <td style={{ fontWeight: 500 }}>
                          <div>{m.name}</div>
                          {m.email && <div style={{ fontSize: 12, color: "#9ca3af" }}>{m.email}</div>}
                        </td>
                        <td style={{ color: "#737373" }}>{m.jobTitle || "—"}</td>
                        <td style={{ color: "#737373" }}>{m.departmentId ? getDeptName(m.departmentId) : "—"}</td>
                        <td>{statusBadge(m.status)}</td>
                        <td style={{ color: "#737373", fontSize: 12 }}>{total > 0 ? `${doneCnt}/${total}` : "—"}</td>
                        <td style={{ fontSize: 12, color: "#737373" }}>{compLabel(m.compensationModel)}</td>
                        <td>
                          <div style={{ position: "relative" }} ref={menuOpen === m.id ? menuRef : null}>
                            <button onClick={(e) => { e.stopPropagation(); setMenuOpen(menuOpen === m.id ? null : m.id); }}
                              className="vx-btn vx-btn-ghost vx-btn-sm" style={{ padding: 3 }}>
                              <MoreVertical size={15} />
                            </button>
                            {menuOpen === m.id && (
                              <div style={{ position: "absolute", right: 0, top: 28, background: "#fff", border: `1px solid ${BORDA}`, borderRadius: 10, padding: 4, minWidth: 160, zIndex: 20, boxShadow: "0 8px 24px rgba(0,0,0,.1)" }}>
                                <MenuBtn icon={Pencil} label="Editar" onClick={(e) => { e.stopPropagation(); openEdit(m); }} />
                                {m.status !== "deactivated" && m.email && !m.userId && (
                                  <MenuBtn icon={Mail} label={m.status === "active" ? "Convidar para a plataforma" : "Reenviar convite de acesso"} onClick={(e) => { e.stopPropagation(); sendInviteFor(m); }} />
                                )}
                                <MenuBtn icon={CheckSquare} label="Adicionar tarefa" onClick={(e) => { e.stopPropagation(); setMenuOpen(null); setTaskModal(m.id); }} />
                                <MenuBtn icon={m.status === "active" ? UserMinus : UserPlus}
                                  label={m.status === "active" ? "Desativar" : "Reativar"}
                                  onClick={(e) => { e.stopPropagation(); toggleStatus(m); }} />
                                <MenuBtn icon={Trash2} label="Excluir" danger onClick={(e) => { e.stopPropagation(); remove(m); }} />
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Detail panel */}
        {detailMember && (
          <DetailPanel
            member={detailMember}
            tab={detailTab} setTab={setDetailTab}
            tasks={memberTasks(detailMember.id)}
            onClose={() => setDetailMember(null)}
            onEdit={() => openEdit(detailMember)}
            onToggleStatus={() => toggleStatus(detailMember)}
            onRemove={() => remove(detailMember)}
            onAddTask={() => setTaskModal(detailMember.id)}
            onTaskStatusChange={async (taskId, status) => {
              await apiPatch("/gestao/team-tasks/" + taskId, { status });
              loadTasks();
            }}
            onTaskDelete={async (taskId) => {
              await apiDelete("/gestao/team-tasks/" + taskId);
              loadTasks();
            }}
            getDeptName={getDeptName} getManagerName={getManagerName}
            avatar={avatar} statusBadge={statusBadge} fmtMoney={fmtMoney}
            compLabel={compLabel}
          />
        )}
      </div>

      {/* Convite de acesso gerado */}
      {convite && (
        <div role="dialog" aria-modal="true" aria-labelledby="convite-time-titulo"
          style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.45)", zIndex: 60, display: "grid", placeItems: "center", padding: 16 }}
          onClick={() => setConvite(null)}>
          <div className="vx-card" style={{ width: "100%", maxWidth: 460, padding: 20, display: "flex", flexDirection: "column", gap: 12 }}
            onClick={(e) => e.stopPropagation()}>
            <h2 id="convite-time-titulo" className="vx-disp" style={{ fontSize: 18, margin: 0 }}>Convite criado para {convite.nome}</h2>
            <p style={{ margin: 0, fontSize: 14, color: "var(--ink-2)" }}>
              {convite.emailEnviado
                ? `Enviamos o convite para ${convite.email}. Se preferir, mande também o link pelo WhatsApp.`
                : "Copie o link e mande para o colaborador pelo WhatsApp."}
              {" "}Pelo link a pessoa cria a senha e já entra aprovada nas campanhas da empresa. Vale por 7 dias e só uma vez.
            </p>
            <label className="vx-label" htmlFor="convite-time-link">Link do convite</label>
            <div style={{ display: "flex", gap: 8 }}>
              <input id="convite-time-link" className="vx-input vx-mono" readOnly value={convite.link} onFocus={(e) => e.target.select()}
                style={{ flex: 1, minWidth: 0, fontSize: 12, minHeight: 44 }} />
              <button type="button" className="vx-btn vx-btn-primary" style={{ minHeight: 44 }} onClick={copiarConvite}>
                {convite.copiado ? "Copiado" : "Copiar"}
              </button>
            </div>
            <button type="button" className="vx-btn" style={{ minHeight: 44 }} onClick={() => setConvite(null)}>Fechar</button>
          </div>
        </div>
      )}

      {/* Drawer */}
      {drawerOpen && (
        <DrawerForm
          form={form} setForm={setForm} saving={saving} editingId={editingId}
          step={drawerStep} setStep={setDrawerStep}
          departments={departments} members={members}
          onSave={save} onClose={() => setDrawerOpen(false)}
          onAddDept={async (name) => {
            const r = await api("/gestao/departments", { name });
            if (r && !r.error) {
              const res = await api("/gestao/departments");
              setDepartments(Array.isArray(res) ? res : res?.departments || []);
            }
          }}
        />
      )}

      {/* Task Modal */}
      {taskModal && (
        <TaskModal
          memberId={taskModal}
          memberName={members.find((m) => m.id === taskModal)?.name || ""}
          onClose={() => setTaskModal(null)}
          onSaved={() => { setTaskModal(null); loadTasks(); loadAll(); }}
        />
      )}
    </div>
  );
}

function PageHeader({ onAdd }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 20, flexWrap: "wrap" }}>
      <div>
        <div style={{ fontSize: 11, fontWeight: 600, color: "#6b7280", textTransform: "uppercase", letterSpacing: ".6px", marginBottom: 4 }}>Gestão interna</div>
        <h1 className="vx-disp" style={{ fontSize: 22, margin: 0 }}>Meu time</h1>
        <p style={{ color: "#737373", margin: "4px 0 0", fontSize: 14 }}>
          Colaboradores internos da empresa — funções, remuneração e acessos.
        </p>
      </div>
      <button className="vx-btn vx-btn-primary vx-btn-sm" onClick={onAdd} style={{ gap: 6, background: AZUL, borderColor: AZUL, whiteSpace: "nowrap" }}>
        <Plus size={16} /> Adicionar colaborador
      </button>
    </div>
  );
}

function MenuBtn({ icon: Icon, label, onClick, danger }) {
  return (
    <button onClick={onClick} style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", padding: "7px 10px", fontSize: 13, background: "none", border: "none", cursor: "pointer", borderRadius: 6, color: danger ? VERMELHO : "#171717" }}
      onMouseEnter={(e) => e.currentTarget.style.background = "#f9fafb"}
      onMouseLeave={(e) => e.currentTarget.style.background = "none"}>
      <Icon size={14} /> {label}
    </button>
  );
}

// ── Detail Panel ──────────────────────────────────────────────
function DetailPanel({ member: m, tab, setTab, tasks, onClose, onEdit, onToggleStatus, onRemove, onAddTask, onTaskStatusChange, onTaskDelete, getDeptName, getManagerName, avatar, statusBadge, fmtMoney, compLabel }) {
  const TABS = [
    { key: "info", label: "Perfil", Icon: Info },
    { key: "tasks", label: "Tarefas", Icon: CheckSquare },
    { key: "goals", label: "Metas", Icon: TargetIcon },
    { key: "permissions", label: "Acesso", Icon: Shield },
    { key: "history", label: "Histórico", Icon: Activity },
  ];

  const done = tasks.filter((t) => t.status === "done").length;
  const pct = tasks.length > 0 ? Math.round((done / tasks.length) * 100) : 0;

  return (
    <div style={{ width: 340, flexShrink: 0, background: "#fff", border: `1px solid ${BORDA}`, borderRadius: 14, padding: 20, position: "sticky", top: 20, maxHeight: "calc(100vh - 110px)", overflowY: "auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <span style={{ fontSize: 11, fontWeight: 600, color: "#9ca3af", textTransform: "uppercase", letterSpacing: ".5px" }}>Colaborador</span>
        <button className="vx-btn vx-btn-ghost vx-btn-sm" onClick={onClose} style={{ padding: 3 }}><X size={16} /></button>
      </div>

      <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 14 }}>
        {avatar(m, 50)}
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: "#111" }}>{m.name}</div>
          <div style={{ fontSize: 13, color: "#737373" }}>{m.jobTitle || "—"}</div>
          <div style={{ marginTop: 4 }}>{statusBadge(m.status)}</div>
        </div>
      </div>

      {/* Task summary */}
      {tasks.length > 0 && (
        <div style={{ background: "#f9fafb", borderRadius: 10, padding: "10px 12px", marginBottom: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "#737373", marginBottom: 6 }}>
            <span>Progresso de tarefas</span>
            <span style={{ fontWeight: 600, color: "#374151" }}>{pct}%</span>
          </div>
          <div style={{ height: 5, background: "#e5e7eb", borderRadius: 10, overflow: "hidden" }}>
            <div style={{ height: "100%", width: `${pct}%`, background: AZUL, borderRadius: 10 }} />
          </div>
          <div style={{ fontSize: 11, color: "#9ca3af", marginTop: 4 }}>{done} de {tasks.length} concluídas</div>
        </div>
      )}

      {/* Tabs */}
      <div style={{ display: "flex", borderBottom: `1px solid ${BORDA}`, marginBottom: 14, overflowX: "auto" }}>
        {TABS.map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)} style={{
            padding: "7px 10px", fontSize: 11, fontWeight: tab === t.key ? 700 : 400, whiteSpace: "nowrap",
            color: tab === t.key ? AZUL : "#737373", background: "none", border: "none",
            borderBottom: tab === t.key ? `2px solid ${AZUL}` : "2px solid transparent",
            cursor: "pointer", display: "flex", alignItems: "center", gap: 4,
          }}>
            <t.Icon size={12} /> {t.label}
          </button>
        ))}
      </div>

      {tab === "info" && (
        <div style={{ fontSize: 13, color: "#737373", display: "flex", flexDirection: "column", gap: 7 }}>
          <InfoRow label="E-mail" value={m.email} />
          <InfoRow label="WhatsApp" value={m.phone} />
          <InfoRow label="Departamento" value={m.departmentId ? getDeptName(m.departmentId) : null} />
          <InfoRow label="Gestor" value={m.managerId ? getManagerName(m.managerId) : null} />
          <InfoRow label="Entrada" value={m.startDate ? new Date(m.startDate).toLocaleDateString("pt-BR") : null} />
          <InfoRow label="Carga horária" value={m.weeklyHours ? `${m.weeklyHours}h/semana` : null} />
          <div style={{ borderTop: `1px solid ${BORDA}`, paddingTop: 10, marginTop: 4 }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: "#9ca3af", textTransform: "uppercase", letterSpacing: ".5px", marginBottom: 6 }}>Remuneração</div>
            <InfoRow label="Modelo" value={compLabel(m.compensationModel)} />
            {m.baseSalary > 0 && <InfoRow label="Salário" value={fmtMoney(m.baseSalary)} />}
            {m.commissionPercent > 0 && <InfoRow label="Comissão" value={`${m.commissionPercent}%`} />}
            {m.taskRate > 0 && <InfoRow label="Por tarefa" value={fmtMoney(m.taskRate)} />}
            {m.compensationNotes && <InfoRow label="Obs." value={m.compensationNotes} />}
          </div>
        </div>
      )}

      {tab === "tasks" && (
        <div>
          <button className="vx-btn vx-btn-sm" onClick={onAddTask}
            style={{ width: "100%", marginBottom: 10, gap: 6, background: "#f9fafb", border: `1px solid ${BORDA}`, borderRadius: 8 }}>
            <Plus size={14} /> Nova tarefa
          </button>
          {tasks.length === 0
            ? <EmptyTabState icon={CheckSquare} text="Nenhuma tarefa cadastrada." />
            : tasks.map((t) => <TaskCard key={t.id} task={t} onStatusChange={(s) => onTaskStatusChange(t.id, s)} onDelete={() => onTaskDelete(t.id)} />)
          }
        </div>
      )}

      {tab === "goals" && <EmptyTabState icon={TargetIcon} text="Metas individuais integradas em Metas e Desempenho." />}

      {tab === "permissions" && (
        <div style={{ fontSize: 13, color: "#737373" }}>
          <InfoRow label="Nível de acesso" value={ACCESS_LEVELS.find((a) => a.key === m.accessLevel)?.label || "Colaborador"} />
          <p style={{ fontSize: 12, color: "#b8bcc4", marginTop: 12 }}>Configuração detalhada em breve.</p>
        </div>
      )}

      {tab === "history" && <EmptyTabState icon={Activity} text="Nenhuma atividade registrada." />}

      <div style={{ display: "flex", flexDirection: "column", gap: 2, marginTop: 16, borderTop: `1px solid ${BORDA}`, paddingTop: 14 }}>
        <MenuBtn icon={Pencil} label="Editar colaborador" onClick={onEdit} />
        <MenuBtn icon={m.status === "active" ? UserMinus : UserPlus}
          label={m.status === "active" ? "Desativar colaborador" : "Reativar colaborador"}
          onClick={onToggleStatus} />
        <MenuBtn icon={Trash2} label="Excluir colaborador" danger onClick={onRemove} />
      </div>
    </div>
  );
}

function TaskCard({ task: t, onStatusChange, onDelete }) {
  const s = TASK_STATUS[t.status] || TASK_STATUS.pending;
  const p = PRIORITY_MAP[t.priority] || PRIORITY_MAP.normal;
  return (
    <div style={{ border: `1px solid ${BORDA}`, borderRadius: 10, padding: "10px 12px", marginBottom: 8, background: "#fafafa" }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
        <button onClick={() => onStatusChange(t.status === "done" ? "in_progress" : "done")}
          style={{ background: "none", border: "none", cursor: "pointer", color: t.status === "done" ? VERDE : "#d1d5db", padding: 0, marginTop: 1, flexShrink: 0 }}>
          {t.status === "done" ? <CheckCircle2 size={16} /> : <Circle size={16} />}
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 500, color: t.status === "done" ? "#9ca3af" : "#111", textDecoration: t.status === "done" ? "line-through" : "none" }}>{t.title}</div>
          <div style={{ display: "flex", gap: 6, marginTop: 4, flexWrap: "wrap" }}>
            <span style={{ fontSize: 10, fontWeight: 600, padding: "1px 7px", borderRadius: 20, background: s.bg, color: s.color }}>{s.label}</span>
            <span style={{ fontSize: 10, color: p.color, fontWeight: 600 }}>{p.label}</span>
            {t.dueDate && <span style={{ fontSize: 10, color: "#9ca3af" }}>{new Date(t.dueDate).toLocaleDateString("pt-BR")}</span>}
          </div>
        </div>
        <button onClick={onDelete} style={{ background: "none", border: "none", cursor: "pointer", color: "#d1d5db", padding: 0, flexShrink: 0 }}>
          <X size={13} />
        </button>
      </div>
    </div>
  );
}

function EmptyTabState({ icon: Icon, text }) {
  return (
    <div style={{ textAlign: "center", padding: "28px 16px", color: "#9ca3af", fontSize: 13 }}>
      <Icon size={26} strokeWidth={1.3} style={{ color: "#d1d5db", marginBottom: 8 }} />
      <p style={{ margin: 0 }}>{text}</p>
    </div>
  );
}

// ── Task Modal ────────────────────────────────────────────────
function TaskModal({ memberId, memberName, onClose, onSaved }) {
  const [form, setForm] = useState({ title: "", description: "", priority: "normal", estimatedHours: "", dueDate: "" });
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!form.title.trim()) return;
    setSaving(true);
    await api("/gestao/team-tasks", {
      memberId, title: form.title, description: form.description || null,
      priority: form.priority,
      estimatedHours: form.estimatedHours ? Number(form.estimatedHours) : null,
      dueDate: form.dueDate ? new Date(form.dueDate).getTime() : null,
    });
    setSaving(false);
    onSaved();
  };

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", zIndex: 1200, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={{ background: "#fff", borderRadius: 16, padding: 28, width: "100%", maxWidth: 440, boxShadow: "0 24px 48px rgba(0,0,0,.14)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
          <div>
            <h2 style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>Nova tarefa</h2>
            <div style={{ fontSize: 12, color: "#9ca3af", marginTop: 2 }}>{memberName}</div>
          </div>
          <button className="vx-btn vx-btn-ghost vx-btn-sm" onClick={onClose} style={{ padding: 3 }}><X size={18} /></button>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <Field label="Título *">
            <input className="vx-input" value={form.title} onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))} placeholder="Ex: Prospectar 10 leads" autoFocus />
          </Field>
          <Field label="Descrição">
            <textarea className="vx-input" value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} rows={2} style={{ resize: "vertical" }} placeholder="Detalhes opcionais" />
          </Field>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <Field label="Prioridade">
              <select className="vx-input" value={form.priority} onChange={(e) => setForm((p) => ({ ...p, priority: e.target.value }))}>
                <option value="low">Baixa</option>
                <option value="normal">Normal</option>
                <option value="high">Alta</option>
                <option value="urgent">Urgente</option>
              </select>
            </Field>
            <Field label="Horas estimadas">
              <input className="vx-input" type="number" value={form.estimatedHours} onChange={(e) => setForm((p) => ({ ...p, estimatedHours: e.target.value }))} placeholder="Ex: 4" min="0" step="0.5" />
            </Field>
          </div>
          <Field label="Prazo">
            <input className="vx-input" type="date" value={form.dueDate} onChange={(e) => setForm((p) => ({ ...p, dueDate: e.target.value }))} />
          </Field>
          <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
            <button className="vx-btn vx-btn-primary" onClick={save} disabled={saving || !form.title.trim()} style={{ flex: 1, background: AZUL, borderColor: AZUL }}>
              {saving ? "Salvando..." : "Adicionar tarefa"}
            </button>
            <button className="vx-btn vx-btn-ghost" onClick={onClose}>Cancelar</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Drawer Form (4 steps) ────────────────────────────────────
function DrawerForm({ form, setForm, saving, editingId, step, setStep, departments, members, onSave, onClose, onAddDept }) {
  const [newDept, setNewDept] = useState("");
  const [showNewDept, setShowNewDept] = useState(false);

  const set = (key) => (e) => setForm((p) => ({ ...p, [key]: e.target.value }));
  const setVal = (key, val) => setForm((p) => ({ ...p, [key]: val }));

  const isEdit = !!editingId;
  const totalSteps = isEdit ? 3 : 4;
  const stepLabels = isEdit ? ["Dados pessoais", "Função", "Remuneração"] : STEPS;

  const canNext = () => {
    if (step === 0) return form.name.trim().length > 0;
    return true;
  };

  const showBaseSalary = ["fixo", "fixo_comissao", "personalizado"].includes(form.compensationModel);
  const showCommission = ["fixo_comissao", "comissionado", "personalizado"].includes(form.compensationModel);
  const showTaskRate = ["tarefa", "personalizado"].includes(form.compensationModel);

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.4)", zIndex: 1000, display: "flex", justifyContent: "flex-end" }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={{ width: 440, maxWidth: "100vw", background: "#fff", height: "100%", overflowY: "auto", display: "flex", flexDirection: "column", boxShadow: "-4px 0 32px rgba(0,0,0,.1)" }}>
        {/* Header */}
        <div style={{ padding: "24px 28px 0", borderBottom: `1px solid ${BORDA}`, paddingBottom: 20 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
            <h2 style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>{isEdit ? "Editar colaborador" : "Novo colaborador"}</h2>
            <button className="vx-btn vx-btn-ghost vx-btn-sm" onClick={onClose} style={{ padding: 3 }}><X size={18} /></button>
          </div>
          {/* Step indicator */}
          <div style={{ display: "flex", gap: 0 }}>
            {stepLabels.map((label, i) => (
              <div key={i} style={{ flex: 1, textAlign: "center" }}>
                <div style={{ display: "flex", alignItems: "center" }}>
                  {i > 0 && <div style={{ flex: 1, height: 2, background: i <= step ? AZUL : BORDA }} />}
                  <div style={{ width: 24, height: 24, borderRadius: "50%", background: i < step ? AZUL : i === step ? AZUL : "#e5e7eb", color: i <= step ? "#fff" : "#9ca3af", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 700, flexShrink: 0 }}>
                    {i < step ? "✓" : i + 1}
                  </div>
                  {i < stepLabels.length - 1 && <div style={{ flex: 1, height: 2, background: i < step ? AZUL : BORDA }} />}
                </div>
                <div style={{ fontSize: 10, fontWeight: 500, marginTop: 4, color: i === step ? AZUL : "#9ca3af" }}>{label}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Body */}
        <div style={{ flex: 1, padding: "24px 28px", display: "flex", flexDirection: "column", gap: 14 }}>
          {step === 0 && (
            <>
              <Field label="Nome completo *">
                <input className="vx-input" value={form.name} onChange={set("name")} placeholder="Nome do colaborador" autoFocus />
              </Field>
              <Field label="E-mail">
                <input className="vx-input" type="email" value={form.email} onChange={set("email")} placeholder="email@empresa.com" />
              </Field>
              <Field label="WhatsApp">
                <input className="vx-input" value={form.phone} onChange={set("phone")} placeholder="(00) 00000-0000" />
              </Field>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <Field label="Data de entrada">
                  <input className="vx-input" type="date" value={form.startDate} onChange={set("startDate")} />
                </Field>
                <Field label="Horas semanais">
                  <input className="vx-input" type="number" value={form.weeklyHours} onChange={set("weeklyHours")} placeholder="Ex: 44" min="0" max="168" />
                </Field>
              </div>
            </>
          )}

          {step === 1 && (
            <>
              <Field label="Cargo / Função">
                <select className="vx-input" value={JOB_TITLES.includes(form.jobTitle) ? form.jobTitle : "__custom"} onChange={(e) => { if (e.target.value !== "__custom") setVal("jobTitle", e.target.value); }}>
                  {JOB_TITLES.map((t) => <option key={t} value={t}>{t}</option>)}
                  <option value="__custom">Personalizado...</option>
                </select>
                {(!JOB_TITLES.includes(form.jobTitle) || form.jobTitle === "__custom") && (
                  <input className="vx-input" value={form.jobTitle === "__custom" ? "" : form.jobTitle} onChange={(e) => setVal("jobTitle", e.target.value)} placeholder="Digite a função personalizada" style={{ marginTop: 6 }} autoFocus />
                )}
              </Field>
              <Field label="Departamento">
                <div style={{ display: "flex", gap: 6 }}>
                  <select className="vx-input" value={form.departmentId} onChange={set("departmentId")} style={{ flex: 1 }}>
                    <option value="">Nenhum</option>
                    {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                  <button className="vx-btn vx-btn-ghost vx-btn-sm" onClick={() => setShowNewDept(!showNewDept)} style={{ padding: "4px 8px" }}>
                    <Plus size={14} />
                  </button>
                </div>
                {showNewDept && (
                  <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                    <input className="vx-input" value={newDept} onChange={(e) => setNewDept(e.target.value)} placeholder="Nome do departamento" style={{ flex: 1 }} />
                    <button className="vx-btn vx-btn-primary vx-btn-sm" disabled={!newDept.trim()} style={{ background: AZUL, borderColor: AZUL }}
                      onClick={async () => { if (!newDept.trim()) return; await onAddDept(newDept.trim()); setNewDept(""); setShowNewDept(false); }}>
                      Criar
                    </button>
                  </div>
                )}
              </Field>
              <Field label="Gestor responsável">
                <select className="vx-input" value={form.managerId} onChange={set("managerId")}>
                  <option value="">Nenhum</option>
                  {members.filter((m) => m.id !== editingId).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              </Field>
            </>
          )}

          {step === 2 && (
            <>
              <Field label="Modelo de remuneração">
                <select className="vx-input" value={form.compensationModel} onChange={set("compensationModel")}>
                  {COMPENSATION_MODELS.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                </select>
              </Field>
              {showBaseSalary && (
                <Field label="Salário base (R$)">
                  <input className="vx-input" type="number" value={form.baseSalary} onChange={set("baseSalary")} placeholder="0,00" min="0" step="0.01" />
                </Field>
              )}
              {showCommission && (
                <Field label="Comissão (%)">
                  <input className="vx-input" type="number" value={form.commissionPercent} onChange={set("commissionPercent")} placeholder="Ex: 5" min="0" max="100" step="0.1" />
                </Field>
              )}
              {showTaskRate && (
                <Field label="Valor por tarefa (R$)">
                  <input className="vx-input" type="number" value={form.taskRate} onChange={set("taskRate")} placeholder="0,00" min="0" step="0.01" />
                </Field>
              )}
              <Field label="Observações sobre remuneração">
                <textarea className="vx-input" value={form.compensationNotes} onChange={set("compensationNotes")} rows={2} style={{ resize: "vertical" }} placeholder="Opcional" />
              </Field>
            </>
          )}

          {step === 3 && !isEdit && (
            <>
              <Field label="Nível de acesso">
                {ACCESS_LEVELS.map((a) => (
                  <label key={a.key} style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: "10px 12px", borderRadius: 10, border: `1px solid ${form.accessLevel === a.key ? AZUL : BORDA}`, cursor: "pointer", marginBottom: 8, background: form.accessLevel === a.key ? AZUL_SUAVE : "#fff" }}>
                    <input type="radio" name="accessLevel" value={a.key} checked={form.accessLevel === a.key} onChange={() => setVal("accessLevel", a.key)} style={{ marginTop: 2 }} />
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 600, color: "#111" }}>{a.label}</div>
                      <div style={{ fontSize: 12, color: "#737373" }}>{a.desc}</div>
                    </div>
                  </label>
                ))}
              </Field>
              {form.email && (
                <label style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 14px", borderRadius: 10, border: `1px solid ${form.sendInvite ? AZUL : BORDA}`, cursor: "pointer", background: form.sendInvite ? AZUL_SUAVE : "#fff" }}>
                  <input type="checkbox" checked={form.sendInvite} onChange={(e) => setVal("sendInvite", e.target.checked)} />
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: "#111" }}>Enviar convite por e-mail</div>
                    <div style={{ fontSize: 12, color: "#737373" }}>O colaborador receberá um link para criar sua senha e acessar a plataforma.</div>
                  </div>
                </label>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div style={{ padding: "16px 28px 24px", borderTop: `1px solid ${BORDA}`, display: "flex", gap: 8 }}>
          {step > 0 && (
            <button className="vx-btn vx-btn-ghost" onClick={() => setStep(step - 1)} style={{ gap: 4 }}>
              <ChevronLeft size={15} /> Voltar
            </button>
          )}
          {step < (isEdit ? 2 : 3) ? (
            <button className="vx-btn vx-btn-primary" onClick={() => setStep(step + 1)} disabled={!canNext()} style={{ flex: 1, background: AZUL, borderColor: AZUL, gap: 4 }}>
              Próximo <ChevronRight size={15} />
            </button>
          ) : (
            <button className="vx-btn vx-btn-primary" onClick={onSave} disabled={saving || !form.name.trim()} style={{ flex: 1, background: AZUL, borderColor: AZUL }}>
              {saving ? "Salvando..." : isEdit ? "Salvar alterações" : form.sendInvite && form.email ? "Cadastrar e enviar convite" : "Cadastrar colaborador"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function InfoRow({ label, value }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
      <span>{label}</span>
      <span style={{ color: "#171717", fontWeight: 500, textAlign: "right", maxWidth: "60%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {value || "—"}
      </span>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <div>
      <label className="vx-label" style={{ fontSize: 13, fontWeight: 500, marginBottom: 4, display: "block", color: "#374151" }}>{label}</label>
      {children}
    </div>
  );
}
