// Meu time: central dos colaboradores internos da empresa (equipes, remuneração e acessos).
// Profissionais externos das campanhas da RYCS ficam em Profissionais, não aqui.
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Plus, Users, Search, LayoutGrid, List, MoreVertical, X, Mail, ListChecks, Target, Eye, EyeOff, Pencil,
  ShieldCheck, Shuffle, UserMinus, UserCheck, Trash2, Send, Ban, Clock, CircleDollarSign, Hourglass, UserPlus,
  Building2, Camera, ChevronLeft, ChevronRight, ArrowRight, Calculator, History, Briefcase,
} from "lucide-react";
import { api, apiPatch, apiDelete } from "../../lib/api.js";

// ── Formatação ──────────────────────────────────────────────────────────────
const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const brl4 = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 4 });
const data = (ts) => (ts ? new Date(ts).toLocaleDateString("pt-BR") : "—");
const dataHora = (ts) => (ts ? new Date(ts).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");
const paraInput = (ts) => (ts ? new Date(ts - new Date(ts).getTimezoneOffset() * 60000).toISOString().slice(0, 10) : "");
const deInput = (s) => (s ? new Date(`${s}T12:00:00`).getTime() : null);
const num = (v) => { if (v === "" || v === null || v === undefined) return null; const n = Number(String(v).replace(",", ".")); return Number.isFinite(n) ? n : null; };
const iniciais = (n) => String(n || "?").trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("") || "?";
const lerPref = (k, p) => { try { return localStorage.getItem(k) || p; } catch { return p; } };
const gravarPref = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sem armazenamento */ } };

// ── Domínio ─────────────────────────────────────────────────────────────────
const FUNCOES = ["SDR", "BDR", "Closer", "Vendedor", "Atendimento", "Gestor comercial", "Administrativo"];
const MODELOS = [
  { key: "fixo", label: "Remuneração fixa", campos: ["baseSalary"] },
  { key: "comissionado", label: "Comissão por venda", campos: ["commissionPercent", "bonusRules"] },
  { key: "tarefa", label: "Remuneração por tarefa", campos: ["taskRate"] },
  { key: "fixo_comissao", label: "Fixo + comissão", campos: ["baseSalary", "commissionPercent", "bonusRules"] },
  { key: "fixo_bonificacao", label: "Fixo + bonificação", campos: ["baseSalary", "bonusValue", "bonusRules"] },
  { key: "nao_informado", label: "Sem remuneração cadastrada", campos: [] },
];
const MODELO_LABEL = { ...Object.fromEntries(MODELOS.map((m) => [m.key, m.label])), personalizado: "Personalizado" };
const STATUS = { active: ["Ativo", "brand"], deactivated: ["Desativado", "muted"], removed: ["Removido", "red"] };
const ACESSO = { sem_acesso: ["Sem acesso", "muted"], convidado: ["Convite enviado", "amber"], expirado: ["Convite expirado", "red"], ativo: ["Acesso ativo", "indigo"], revogado: ["Acesso revogado", "muted"], cancelado: ["Convite cancelado", "muted"] };

const MODULOS = [
  { key: "leads", label: "Leads" }, { key: "campanhas", label: "Campanhas autorizadas" }, { key: "whatsapp", label: "WhatsApp" },
  { key: "instagram", label: "Instagram e Facebook" }, { key: "discadora", label: "Discadora" }, { key: "calendario", label: "Calendário" },
  { key: "tarefas", label: "Gestão de tarefas" }, { key: "fechamentos", label: "Fechamentos" }, { key: "propostas", label: "Propostas e contratos" },
  { key: "materiais", label: "Materiais" }, { key: "academy", label: "Academy" }, { key: "metas", label: "Metas e desempenho" },
  { key: "financeiro", label: "Informações financeiras" },
];
// Áreas que o ambiente do colaborador já atende, com checagem no servidor.
const MODULOS_ATIVOS = ["tarefas", "metas", "fechamentos", "calendario", "materiais", "financeiro", "instagram"];
const ACOES = [{ key: "ver", label: "Ver" }, { key: "criar", label: "Criar" }, { key: "editar", label: "Editar" }, { key: "aprovar", label: "Aprovar" }, { key: "gerenciar", label: "Gerenciar" }];
const NIVEIS = {
  colaborador: { label: "Colaborador", desc: "Vê e trabalha nas próprias tarefas, metas e vendas.", perms: { tarefas: ["ver", "editar"], metas: ["ver"], fechamentos: ["ver"], calendario: ["ver", "criar"], materiais: ["ver"] } },
  gestor: { label: "Gestor", desc: "Também aprova tarefas e acompanha o time.", perms: { tarefas: ["ver", "criar", "editar", "aprovar"], metas: ["ver", "gerenciar"], fechamentos: ["ver", "gerenciar"], calendario: ["ver", "criar"], materiais: ["ver"], financeiro: ["ver"] } },
  administrador: { label: "Administrador", desc: "Gerencia todas as áreas disponíveis.", perms: Object.fromEntries(MODULOS_ATIVOS.map((m) => [m, ["ver", "criar", "editar", "aprovar", "gerenciar"]])) },
  personalizado: { label: "Personalizado", desc: "Você escolhe área por área.", perms: null },
};
const INDICADORES_META = [
  { key: "sales", label: "Vendas realizadas" }, { key: "sales_value", label: "Valor em vendas" }, { key: "tasks_done", label: "Tarefas concluídas" },
  { key: "calls", label: "Ligações realizadas" }, { key: "meetings_done", label: "Reuniões realizadas" }, { key: "custom", label: "Personalizada" },
];
const EQUIPES_SUGERIDAS = ["Prospecção", "Comercial", "Atendimento", "Pós-venda", "Administrativo"];
const HIST = { created: "Cadastro", edited: "Dados alterados", compensation: "Remuneração alterada", permissions: "Permissões alteradas", team: "Equipe", deactivated: "Desativado", reactivated: "Reativado", removed: "Vínculo removido", invite: "Convite", invite_cancelled: "Convite cancelado", invite_accepted: "Convite aceito" };

// ── Peças de interface ──────────────────────────────────────────────────────
function Badge({ par }) { const [l, t] = par || ["—", "muted"]; return <span className={`vx-badge vx-badge-${t}`} style={{ whiteSpace: "nowrap" }}>{l}</span>; }

function Avatar({ m, tamanho = 44 }) {
  return m?.photo
    ? <img src={m.photo} alt="" style={{ width: tamanho, height: tamanho, borderRadius: "50%", objectFit: "cover", flex: "none" }} />
    : <span aria-hidden="true" style={{ width: tamanho, height: tamanho, borderRadius: "50%", background: "var(--brand-100)", color: "var(--brand)", display: "inline-flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: tamanho * 0.36, flex: "none" }}>{iniciais(m?.name)}</span>;
}

function Indicador({ Icon, label, valor, sub }) {
  return (
    <div className="vx-stat" style={{ padding: "14px 16px", minWidth: 0 }}>
      <div className="vx-tile-top"><span>{label}</span><Icon size={15} aria-hidden="true" /></div>
      <span className="vx-stat-val" style={{ margin: "6px 0 2px", fontSize: "clamp(16px, 1.35vw, 21px)", whiteSpace: "nowrap" }}>{valor}</span>
      {sub && <div className="vx-tile-sub">{sub}</div>}
    </div>
  );
}

function Campo({ label, dica, children }) {
  const id = useId();
  return (
    <div style={{ minWidth: 0 }}>
      <label className="vx-label" htmlFor={id}>{label}</label>
      {children(id)}
      {dica && <div className="vx-mut" style={{ fontSize: 11, marginTop: 3 }}>{dica}</div>}
    </div>
  );
}

function Modal({ titulo, subtitulo, largura = 620, onFechar, children, rodape }) {
  const tid = useId();
  useEffect(() => { const esc = (e) => { if (e.key === "Escape") onFechar(); }; window.addEventListener("keydown", esc); return () => window.removeEventListener("keydown", esc); }, [onFechar]);
  return (
    <div className="vx-overlay" onClick={(e) => { if (e.target === e.currentTarget) onFechar(); }}>
      <div className="vx-sheet" role="dialog" aria-modal="true" aria-labelledby={tid} style={{ maxWidth: largura, display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "flex-start" }}>
          <div style={{ minWidth: 0 }}>
            <h2 id={tid} className="vx-disp" style={{ margin: 0, fontSize: 19, wordBreak: "break-word" }}>{titulo}</h2>
            {subtitulo && <div className="vx-mut" style={{ fontSize: 12.5, marginTop: 3 }}>{subtitulo}</div>}
          </div>
          <button type="button" className="vx-btn vx-btn-ghost" style={{ minWidth: 44, minHeight: 44 }} onClick={onFechar} aria-label="Fechar"><X size={18} /></button>
        </div>
        {children}
        {rodape && <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap", borderTop: "1px solid var(--border)", paddingTop: 12 }}>{rodape}</div>}
      </div>
    </div>
  );
}

function Barra({ pct, rotulo }) {
  const v = Math.max(0, Math.min(100, Number(pct) || 0));
  return <div className="vx-meter-track" role="progressbar" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100} aria-label={rotulo}><div className="vx-meter-fill" style={{ width: `${v}%` }} /></div>;
}

// Reduz a foto no navegador para não guardar arquivo grande no cadastro.
function reduzirFoto(file) {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { reject(new Error("Use uma imagem JPG, PNG ou WEBP.")); return; }
    const img = new Image();
    img.onload = () => {
      const lado = 240, c = document.createElement("canvas");
      const esc = Math.min(1, lado / Math.max(img.width, img.height));
      c.width = Math.round(img.width * esc); c.height = Math.round(img.height * esc);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = () => reject(new Error("Não foi possível ler a imagem."));
    img.src = URL.createObjectURL(file);
  });
}

// ── Formulário do colaborador (4 etapas) ────────────────────────────────────
const VAZIO = {
  name: "", email: "", phone: "", photo: "", jobTitle: "", departmentId: "", teamId: "", managerId: "", startDate: null,
  weeklyHours: "", availability: "", compensationModel: "", baseSalary: "", commissionPercent: "", taskRate: "", bonusValue: "",
  bonusRules: "", chargesPercent: "", benefitsValue: "", compensationNotes: "", accessLevel: "colaborador", permissions: NIVEIS.colaborador.perms,
};
const ETAPAS = ["Dados do colaborador", "Informações profissionais", "Remuneração", "Permissões de acesso"];

function FormColaborador({ membro, etapaInicial = 0, membros, departamentos, equipes, onFechar, onSalvo, onDepartamentoCriado, onConvite, aviso }) {
  const editando = !!membro?.id;
  const [f, setF] = useState(() => {
    const b = { ...VAZIO, ...(membro || {}) };
    for (const k of Object.keys(VAZIO)) if (b[k] === null || b[k] === undefined) b[k] = VAZIO[k];
    return { ...b, departmentId: b.departmentId ? String(b.departmentId) : "", teamId: b.teamId ? String(b.teamId) : "", managerId: b.managerId ? String(b.managerId) : "", compensationModel: membro ? b.compensationModel || "nao_informado" : "" };
  });
  const [etapa, setEtapa] = useState(etapaInicial);
  const [outraFuncao, setOutraFuncao] = useState(() => !!membro?.jobTitle && !FUNCOES.includes(membro.jobTitle));
  const [convidar, setConvidar] = useState(!editando);
  const [salvando, setSalvando] = useState(false);
  const [novoDep, setNovoDep] = useState("");
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));
  const modelo = MODELOS.find((m) => m.key === f.compensationModel) || (f.compensationModel === "personalizado" ? { key: "personalizado", campos: ["baseSalary", "commissionPercent", "bonusRules"] } : null);
  const tem = (c) => modelo?.campos.includes(c);

  // Prévia do custo (mesma conta do servidor).
  const salario = tem("baseSalary") ? num(f.baseSalary) || 0 : 0;
  const mensal = salario + salario * (num(f.chargesPercent) || 0) / 100 + (num(f.benefitsValue) || 0) + (f.compensationModel === "fixo_bonificacao" ? num(f.bonusValue) || 0 : 0);
  const horasMes = (num(f.weeklyHours) || 0) * 4.33;
  const hora = horasMes > 0 && mensal > 0 ? mensal / horasMes : null;

  const validar = (i) => {
    if (i === 0) {
      if (f.name.trim().length < 2) return "Informe o nome completo.";
      if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) return "E-mail inválido.";
    }
    if (i === 2 && !f.compensationModel) return "Escolha um modelo de remuneração.";
    return null;
  };
  const avancar = () => { const e = validar(etapa); if (e) { aviso?.(e); return; } setEtapa((x) => Math.min(3, x + 1)); };

  const salvar = async () => {
    for (let i = 0; i < 3; i++) { const e = validar(i); if (e) { setEtapa(i); aviso?.(e); return; } }
    setSalvando(true);
    const corpo = {
      ...f, departmentId: f.departmentId || null, teamId: f.teamId || null, managerId: f.managerId || null,
      weeklyHours: num(f.weeklyHours), baseSalary: num(f.baseSalary), commissionPercent: num(f.commissionPercent), taskRate: num(f.taskRate),
      bonusValue: num(f.bonusValue), chargesPercent: num(f.chargesPercent), benefitsValue: num(f.benefitsValue),
    };
    for (const k of ["id", "companyId", "userId", "status", "accessStatus", "custo", "tarefas", "metasProgresso", "metasAtivas", "variavelMes", "departmentName", "teamName", "manager", "createdAt", "updatedAt"]) delete corpo[k];
    const r = editando ? await apiPatch(`/gestao/team/${membro.id}`, corpo) : await api("/gestao/team", corpo);
    if (!r || r.error) { setSalvando(false); aviso?.(r?.error || "Não foi possível salvar."); return; }
    const id = editando ? membro.id : r.id;
    if (!editando && convidar && f.email) {
      const c = await api(`/gestao/team/${id}/invite`, {});
      if (c?.error) aviso?.(`Colaborador salvo, mas o convite falhou: ${c.error}`);
      else onConvite?.({ nome: f.name, email: f.email, link: c.link, enviado: c.enviado });
    } else aviso?.(editando ? "Alterações salvas." : "Colaborador adicionado.");
    setSalvando(false);
    onSalvo(id);
  };

  const aplicarNivel = (k) => setF((p) => ({ ...p, accessLevel: k, permissions: NIVEIS[k].perms ? { ...NIVEIS[k].perms } : p.permissions }));
  const alternarAcao = (mod, acao) => setF((p) => {
    const atuais = new Set(p.permissions?.[mod] || []);
    if (atuais.has(acao)) { atuais.delete(acao); if (acao === "ver") atuais.clear(); }
    else { atuais.add(acao); atuais.add("ver"); }
    const perms = { ...p.permissions };
    if (atuais.size) perms[mod] = [...atuais]; else delete perms[mod];
    return { ...p, permissions: perms, accessLevel: "personalizado" };
  });

  return (
    <Modal titulo={editando ? `Editar ${membro.name}` : "Adicionar colaborador"} subtitulo={`Etapa ${etapa + 1} de 4 · ${ETAPAS[etapa]}`} largura={720} onFechar={onFechar}
      rodape={<>
        {etapa > 0 && <button type="button" className="vx-btn" style={{ minHeight: 44 }} onClick={() => setEtapa(etapa - 1)}><ChevronLeft size={14} aria-hidden="true" /> Voltar</button>}
        {etapa < 3 && <button type="button" className="vx-btn" style={{ minHeight: 44 }} onClick={avancar}>Continuar <ChevronRight size={14} aria-hidden="true" /></button>}
        {(etapa === 3 || editando) && <button type="button" className="vx-btn vx-btn-primary" style={{ minHeight: 44 }} disabled={salvando} onClick={salvar}>{salvando ? "Salvando…" : editando ? "Salvar alterações" : "Adicionar colaborador"}</button>}
      </>}>
      <ol className="vx-tabs" aria-label="Etapas do cadastro" style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {ETAPAS.map((e, i) => (
          <li key={e}><button type="button" className="vx-tab" data-on={etapa === i ? "1" : "0"} aria-current={etapa === i ? "step" : undefined} style={{ minHeight: 40 }}
            onClick={() => { if (i <= etapa || editando) setEtapa(i); else avancar(); }}>{i + 1}. {e}</button></li>
        ))}
      </ol>

      {etapa === 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <Avatar m={f} tamanho={64} />
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <label className="vx-btn vx-btn-sm" style={{ minHeight: 44, cursor: "pointer" }}>
                <Camera size={14} aria-hidden="true" /> {f.photo ? "Trocar foto" : "Adicionar foto (opcional)"}
                <input type="file" accept="image/png,image/jpeg,image/webp" className="vx-sr" onChange={async (e) => { const file = e.target.files?.[0]; e.target.value = ""; if (!file) return; try { set("photo", await reduzirFoto(file)); } catch (err) { aviso?.(err.message); } }} />
              </label>
              {f.photo && <button type="button" className="vx-btn vx-btn-sm vx-btn-ghost" style={{ minHeight: 44 }} onClick={() => set("photo", "")}>Remover foto</button>}
            </div>
          </div>
          <div className="vx-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
            <Campo label="Nome completo *">{(id) => <input id={id} className="vx-input" style={{ minHeight: 44 }} autoComplete="off" value={f.name} onChange={(e) => set("name", e.target.value)} />}</Campo>
            <Campo label="E-mail" dica="Usado para o convite de acesso.">{(id) => <input id={id} type="email" className="vx-input" style={{ minHeight: 44 }} value={f.email || ""} onChange={(e) => set("email", e.target.value)} disabled={editando && membro.accessStatus === "ativo"} />}</Campo>
            <Campo label="Telefone">{(id) => <input id={id} className="vx-input" style={{ minHeight: 44 }} inputMode="tel" value={f.phone || ""} onChange={(e) => set("phone", e.target.value)} />}</Campo>
          </div>
        </div>
      )}

      {etapa === 1 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div>
            <div className="vx-label" id="funcoes-label">Cargo ou função</div>
            <div role="group" aria-labelledby="funcoes-label" style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {FUNCOES.map((fn) => <button key={fn} type="button" className={`vx-btn vx-btn-sm${!outraFuncao && f.jobTitle === fn ? " vx-btn-primary" : ""}`} aria-pressed={!outraFuncao && f.jobTitle === fn} style={{ minHeight: 40 }} onClick={() => { setOutraFuncao(false); set("jobTitle", fn); }}>{fn}</button>)}
              <button type="button" className={`vx-btn vx-btn-sm${outraFuncao ? " vx-btn-primary" : ""}`} aria-pressed={outraFuncao} style={{ minHeight: 40 }} onClick={() => { setOutraFuncao(true); if (FUNCOES.includes(f.jobTitle)) set("jobTitle", ""); }}>Outra função</button>
            </div>
            {outraFuncao && <div style={{ marginTop: 8 }}><Campo label="Nome da função">{(id) => <input id={id} className="vx-input" style={{ minHeight: 44 }} value={f.jobTitle || ""} onChange={(e) => set("jobTitle", e.target.value)} placeholder="Ex.: Analista de CRM" />}</Campo></div>}
          </div>
          <div className="vx-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10 }}>
            <Campo label="Departamento">{(id) => (
              <select id={id} className="vx-input" style={{ minHeight: 44 }} value={f.departmentId} onChange={(e) => set("departmentId", e.target.value)}>
                <option value="">Sem departamento</option>{departamentos.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            )}</Campo>
            <Campo label="Equipe">{(id) => (
              <select id={id} className="vx-input" style={{ minHeight: 44 }} value={f.teamId} onChange={(e) => set("teamId", e.target.value)}>
                <option value="">Sem equipe</option>{equipes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            )}</Campo>
            <Campo label="Gestor responsável">{(id) => (
              <select id={id} className="vx-input" style={{ minHeight: 44 }} value={f.managerId} onChange={(e) => set("managerId", e.target.value)}>
                <option value="">Sem gestor</option>{membros.filter((m) => m.id !== membro?.id && m.status === "active").map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            )}</Campo>
            <Campo label="Data de início">{(id) => <input id={id} type="date" className="vx-input" style={{ minHeight: 44 }} value={paraInput(f.startDate)} onChange={(e) => set("startDate", deInput(e.target.value))} />}</Campo>
            <Campo label="Carga horária (horas por semana)">{(id) => <input id={id} className="vx-input" style={{ minHeight: 44 }} inputMode="decimal" value={f.weeklyHours ?? ""} onChange={(e) => set("weeklyHours", e.target.value)} placeholder="Ex.: 40" />}</Campo>
            <Campo label="Disponibilidade">{(id) => <input id={id} className="vx-input" style={{ minHeight: 44 }} value={f.availability || ""} onChange={(e) => set("availability", e.target.value)} placeholder="Ex.: Seg a sex, 9h às 18h" />}</Campo>
          </div>
          <div style={{ display: "flex", gap: 6, alignItems: "flex-end", flexWrap: "wrap" }}>
            <div style={{ flex: "1 1 200px" }}><Campo label="Criar departamento">{(id) => <input id={id} className="vx-input" style={{ minHeight: 44 }} value={novoDep} onChange={(e) => setNovoDep(e.target.value)} placeholder="Nome do departamento" />}</Campo></div>
            <button type="button" className="vx-btn" style={{ minHeight: 44 }} disabled={!novoDep.trim()} onClick={async () => {
              const r = await api("/gestao/departments", { name: novoDep.trim() });
              if (!r || r.error) { aviso?.(r?.error || "Não foi possível criar."); return; }
              await onDepartamentoCriado(); set("departmentId", String(r.id)); setNovoDep("");
            }}><Plus size={14} aria-hidden="true" /> Criar</button>
          </div>
        </div>
      )}

      {etapa === 2 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div role="radiogroup" aria-label="Modelo de remuneração" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 8 }}>
            {MODELOS.map((m) => (
              <button key={m.key} type="button" role="radio" aria-checked={f.compensationModel === m.key} onClick={() => set("compensationModel", m.key)}
                className={`vx-card${f.compensationModel === m.key ? " vx-card--sel" : ""}`} style={{ padding: 12, textAlign: "left", cursor: "pointer", minHeight: 44, fontWeight: 600, fontSize: 13 }}>{m.label}</button>
            ))}
          </div>
          {modelo && modelo.campos.length > 0 && (
            <div className="vx-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 10 }}>
              {tem("baseSalary") && <Campo label="Salário mensal (R$)">{(id) => <input id={id} className="vx-input" style={{ minHeight: 44 }} inputMode="decimal" value={f.baseSalary ?? ""} onChange={(e) => set("baseSalary", e.target.value)} />}</Campo>}
              {tem("commissionPercent") && <Campo label="Comissão por venda (%)" dica="Aplicada automaticamente em Fechamentos.">{(id) => <input id={id} className="vx-input" style={{ minHeight: 44 }} inputMode="decimal" value={f.commissionPercent ?? ""} onChange={(e) => set("commissionPercent", e.target.value)} />}</Campo>}
              {tem("taskRate") && <Campo label="Valor por tarefa concluída (R$)">{(id) => <input id={id} className="vx-input" style={{ minHeight: 44 }} inputMode="decimal" value={f.taskRate ?? ""} onChange={(e) => set("taskRate", e.target.value)} />}</Campo>}
              {tem("bonusValue") && <Campo label="Bonificação mensal prevista (R$)">{(id) => <input id={id} className="vx-input" style={{ minHeight: 44 }} inputMode="decimal" value={f.bonusValue ?? ""} onChange={(e) => set("bonusValue", e.target.value)} />}</Campo>}
            </div>
          )}
          {tem("bonusRules") && <Campo label="Regras de remuneração variável">{(id) => <textarea id={id} className="vx-input" rows={2} value={f.bonusRules || ""} onChange={(e) => set("bonusRules", e.target.value)} placeholder="Ex.: bônus de R$ 500 ao bater 100% da meta mensal" />}</Campo>}
          {modelo && modelo.key !== "nao_informado" && (
            <details>
              <summary style={{ cursor: "pointer", fontSize: 13, minHeight: 32 }}>Encargos e benefícios (opcional, para estimar o custo)</summary>
              <div className="vx-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 10, marginTop: 8 }}>
                <Campo label="Encargos sobre o salário (%)" dica="Ex.: INSS patronal, FGTS, férias e 13º.">{(id) => <input id={id} className="vx-input" style={{ minHeight: 44 }} inputMode="decimal" value={f.chargesPercent ?? ""} onChange={(e) => set("chargesPercent", e.target.value)} />}</Campo>
                <Campo label="Benefícios por mês (R$)" dica="Vale-refeição, transporte, plano de saúde…">{(id) => <input id={id} className="vx-input" style={{ minHeight: 44 }} inputMode="decimal" value={f.benefitsValue ?? ""} onChange={(e) => set("benefitsValue", e.target.value)} />}</Campo>
              </div>
            </details>
          )}
          {modelo && modelo.key !== "nao_informado" && (
            <div className="vx-card" style={{ padding: 12, display: "flex", gap: 16, flexWrap: "wrap", fontSize: 12.5 }}>
              <span><span className="vx-mut">Custo mensal estimado</span> <b className="vx-mono">{brl(mensal)}</b></span>
              <span><span className="vx-mut">Por hora</span> <b className="vx-mono">{hora ? brl(hora) : "—"}</b></span>
              <span><span className="vx-mut">Por minuto</span> <b className="vx-mono">{hora ? brl4(hora / 60) : "—"}</b></span>
              {!horasMes && <span className="vx-mut">Informe a carga horária para calcular o custo por hora.</span>}
            </div>
          )}
          <div className="vx-mut" style={{ fontSize: 11.5 }}>Valores informativos: nenhum pagamento, cobrança ou desconto é gerado automaticamente.</div>
        </div>
      )}

      {etapa === 3 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div role="radiogroup" aria-label="Nível de acesso" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}>
            {Object.entries(NIVEIS).map(([k, n]) => (
              <button key={k} type="button" role="radio" aria-checked={f.accessLevel === k} onClick={() => aplicarNivel(k)}
                className={`vx-card${f.accessLevel === k ? " vx-card--sel" : ""}`} style={{ padding: 10, textAlign: "left", cursor: "pointer", minHeight: 44 }}>
                <div style={{ fontWeight: 600, fontSize: 13 }}>{n.label}</div><div className="vx-mut" style={{ fontSize: 11.5 }}>{n.desc}</div>
              </button>
            ))}
          </div>
          <div className="vx-table-wrap">
            <table className="vx-table" style={{ minWidth: 560 }}>
              <caption className="vx-sr">Permissões por área</caption>
              <thead><tr><th>Área</th>{ACOES.map((a) => <th key={a.key} style={{ textAlign: "center" }}>{a.label}</th>)}</tr></thead>
              <tbody>
                {MODULOS.map((m) => {
                  const ativo = MODULOS_ATIVOS.includes(m.key);
                  return (
                    <tr key={m.key}>
                      <td style={{ whiteSpace: "normal" }}>{m.label}{!ativo && <div className="vx-mut" style={{ fontSize: 10.5 }}>Ainda não disponível no ambiente do colaborador</div>}</td>
                      {ACOES.map((a) => (
                        <td key={a.key} style={{ textAlign: "center" }}>
                          <input type="checkbox" style={{ width: 20, height: 20 }} disabled={!ativo} aria-label={`${a.label} em ${m.label}`}
                            checked={ativo && (f.permissions?.[m.key] || []).includes(a.key)} onChange={() => alternarAcao(m.key, a.key)} />
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="vx-mut" style={{ fontSize: 11.5 }}>O colaborador entra em um ambiente da empresa e vê só o que está marcado aqui. O servidor confere cada acesso.</div>
          {!editando && (
            <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, minHeight: 44, opacity: f.email ? 1 : 0.6 }}>
              <input type="checkbox" style={{ width: 20, height: 20 }} checked={convidar && !!f.email} disabled={!f.email} onChange={(e) => setConvidar(e.target.checked)} />
              {f.email ? `Enviar convite de acesso para ${f.email}` : "Informe o e-mail na etapa 1 para enviar o convite"}
            </label>
          )}
        </div>
      )}
    </Modal>
  );
}

// ── Atribuir tarefa (cria na Gestão de tarefas) ─────────────────────────────
function AtribuirTarefa({ alvo, onFechar, aviso, onFeito }) {
  const [t, setT] = useState({ title: "", description: "", dueDate: null, estimatedHours: "", priority: "normal", validationType: "self" });
  const [salvando, setSalvando] = useState(false);
  const horas = num(t.estimatedHours);
  const custo = alvo.tipo === "membro" && alvo.membro.custo?.hora && horas ? alvo.membro.custo.hora * horas : alvo.tipo === "membro" && alvo.membro.custo?.porTarefa ? alvo.membro.custo.porTarefa : null;
  const salvar = async () => {
    if (!t.title.trim()) { aviso?.("Informe o título da tarefa."); return; }
    setSalvando(true);
    const corpo = { ...t, title: t.title.trim(), estimatedHours: horas };
    const r = alvo.tipo === "membro" ? await api("/gestao/tarefas", { ...corpo, responsaveis: [alvo.membro.id] }) : await api(`/gestao/equipes/${alvo.equipe.id}/tarefa`, corpo);
    setSalvando(false);
    if (!r || r.error) { aviso?.(r?.error || "Não foi possível criar a tarefa."); return; }
    aviso?.("Tarefa criada em Gestão de tarefas.");
    onFeito?.(); onFechar();
  };
  return (
    <Modal titulo="Atribuir tarefa" subtitulo={alvo.tipo === "membro" ? `Para ${alvo.membro.name}` : `Para toda a equipe ${alvo.equipe.name} (${alvo.equipe.membros.filter((m) => m.status === "active").length} pessoas)`} onFechar={onFechar}
      rodape={<><button type="button" className="vx-btn" style={{ minHeight: 44 }} onClick={onFechar}>Cancelar</button><button type="button" className="vx-btn vx-btn-primary" style={{ minHeight: 44 }} disabled={salvando} onClick={salvar}>{salvando ? "Criando…" : "Criar tarefa"}</button></>}>
      <Campo label="Título *">{(id) => <input id={id} className="vx-input" style={{ minHeight: 44 }} value={t.title} onChange={(e) => setT({ ...t, title: e.target.value })} autoFocus />}</Campo>
      <Campo label="Descrição">{(id) => <textarea id={id} className="vx-input" rows={3} value={t.description} onChange={(e) => setT({ ...t, description: e.target.value })} />}</Campo>
      <div className="vx-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
        <Campo label="Prazo">{(id) => <input id={id} type="date" className="vx-input" style={{ minHeight: 44 }} value={paraInput(t.dueDate)} onChange={(e) => setT({ ...t, dueDate: deInput(e.target.value) })} />}</Campo>
        <Campo label="Horas estimadas">{(id) => <input id={id} className="vx-input" style={{ minHeight: 44 }} inputMode="decimal" value={t.estimatedHours} onChange={(e) => setT({ ...t, estimatedHours: e.target.value })} />}</Campo>
        <Campo label="Prioridade">{(id) => <select id={id} className="vx-input" style={{ minHeight: 44 }} value={t.priority} onChange={(e) => setT({ ...t, priority: e.target.value })}><option value="low">Baixa</option><option value="normal">Normal</option><option value="high">Alta</option><option value="urgent">Urgente</option></select>}</Campo>
        <Campo label="Validação">{(id) => <select id={id} className="vx-input" style={{ minHeight: 44 }} value={t.validationType} onChange={(e) => setT({ ...t, validationType: e.target.value })}><option value="self">O próprio colaborador conclui</option><option value="manager">Aprovação do gestor</option><option value="evidence">Envio de evidência</option></select>}</Campo>
      </div>
      {custo != null && <div className="vx-mut" style={{ fontSize: 12 }}><Calculator size={12} aria-hidden="true" /> Custo estimado de execução: <b className="vx-mono" style={{ color: "var(--ink)" }}>{brl(custo)}</b> (informativo)</div>}
    </Modal>
  );
}

// ── Perfil ──────────────────────────────────────────────────────────────────
const ABAS_PERFIL = [
  { key: "geral", label: "Visão geral" }, { key: "profissional", label: "Dados profissionais" }, { key: "tarefas", label: "Tarefas e atividades" },
  { key: "metas", label: "Metas e desempenho" }, { key: "remuneracao", label: "Remuneração e comissões" }, { key: "permissoes", label: "Permissões" }, { key: "historico", label: "Histórico de atividades" },
];
const STATUS_TAREFA = { pending: "Aguardando", in_progress: "Em andamento", awaiting_approval: "Aguard. aprovação", done: "Concluída", cancelled: "Cancelada" };

function Info({ label, children }) {
  return <div style={{ padding: "8px 10px", background: "var(--surface-2)", borderRadius: "var(--radius-sm)", minWidth: 0 }}><div className="vx-mut" style={{ fontSize: 11, fontWeight: 600 }}>{label}</div><div style={{ fontSize: 13, fontWeight: 600, wordBreak: "break-word" }}>{children}</div></div>;
}

function Perfil({ id, mostrarValores, onFechar, onEditar, onTarefa, onIr }) {
  const [p, setP] = useState(null);
  const [aba, setAba] = useState("geral");
  useEffect(() => { api(`/gestao/team/${id}/perfil`).then((r) => setP(r && !r.error ? r : { erro: r?.error || "Não encontrado." })); }, [id]);
  if (!p) return <Modal titulo="Carregando perfil…" largura={880} onFechar={onFechar}><div className="vx-mut">Carregando…</div></Modal>;
  if (p.erro) return <Modal titulo="Perfil indisponível" onFechar={onFechar}><div className="vx-notice">{p.erro}</div></Modal>;
  const v = (x) => (mostrarValores ? x : "••••");
  const c = p.custo || {};
  const Ir = ({ aba: destino, children }) => onIr ? <button type="button" className="vx-btn vx-btn-sm vx-btn-ghost" style={{ minHeight: 44 }} onClick={() => onIr(destino)}>{children} <ArrowRight size={13} aria-hidden="true" /></button> : null;
  return (
    <Modal largura={900} onFechar={onFechar} titulo={<span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}><Avatar m={p} tamanho={40} /> {p.name}</span>}
      subtitulo={<span style={{ display: "inline-flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>{[p.jobTitle, p.teamName, p.departmentName].filter(Boolean).join(" · ") || "Sem função definida"} <Badge par={STATUS[p.status]} /> <Badge par={ACESSO[p.accessStatus]} /></span>}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {p.status !== "removed" && <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} onClick={() => onEditar(p, 0)}><Pencil size={13} aria-hidden="true" /> Editar</button>}
        {p.status === "active" && <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} onClick={() => onTarefa(p)}><ListChecks size={13} aria-hidden="true" /> Atribuir tarefa</button>}
      </div>
      <div className="vx-tabs" role="tablist" aria-label="Seções do perfil">
        {ABAS_PERFIL.map((a) => <button key={a.key} type="button" role="tab" aria-selected={aba === a.key} className="vx-tab" data-on={aba === a.key ? "1" : "0"} style={{ minHeight: 44 }} onClick={() => setAba(a.key)}>{a.label}</button>)}
      </div>
      <div role="tabpanel" style={{ minHeight: 220, display: "flex", flexDirection: "column", gap: 12 }}>
        {aba === "geral" && <>
          <div className="vx-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
            <Info label="Tarefas pendentes">{p.tarefas.pendentes}</Info><Info label="Em andamento">{p.tarefas.emAndamento}</Info>
            <Info label="Concluídas">{p.tarefas.concluidas}</Info><Info label="Atrasadas">{p.tarefas.atrasadas}</Info>
            <Info label="Vendas">{p.resultado.vendas} · {brl(p.resultado.valor)}</Info><Info label="Progresso das metas">{p.metasProgresso != null ? `${p.metasProgresso}%` : "Sem metas individuais"}</Info>
          </div>
          <div className="vx-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
            <Info label="Gestor">{p.manager?.name || "—"}</Info><Info label="Início">{data(p.startDate)}</Info>
            <Info label="Carga horária">{p.weeklyHours ? `${p.weeklyHours}h/semana` : "—"}</Info><Info label="Último acesso">{p.lastActivityAt ? dataHora(p.lastActivityAt) : "—"}</Info>
          </div>
          {p.agenda?.length > 0 && <div><div className="vx-label">Próximos compromissos</div>{p.agenda.map((e) => <div key={e.id} style={{ fontSize: 13 }}>{dataHora(e.startAt)} · {e.title}</div>)}</div>}
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}><Ir aba="gestao-tarefas">Gestão de tarefas</Ir><Ir aba="metas-desempenho">Metas e desempenho</Ir><Ir aba="fechamentos">Fechamentos</Ir><Ir aba="calendario">Calendário</Ir></div>
        </>}
        {aba === "profissional" && <div className="vx-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
          <Info label="Cargo">{p.jobTitle || "—"}</Info><Info label="Departamento">{p.departmentName || "—"}</Info><Info label="Equipe">{p.teamName || "—"}</Info>
          <Info label="Gestor responsável">{p.manager?.name || "—"}</Info><Info label="Lidera">{p.subordinados.map((s) => s.name).join(", ") || "—"}</Info>
          <Info label="Data de início">{data(p.startDate)}</Info><Info label="Carga horária">{p.weeklyHours ? `${p.weeklyHours}h por semana` : "—"}</Info>
          <Info label="Disponibilidade">{p.availability || "—"}</Info><Info label="E-mail">{p.email || "—"}</Info><Info label="Telefone">{p.phone || "—"}</Info>
        </div>}
        {aba === "tarefas" && <>
          {!p.listaTarefas.length && <div className="vx-mut">Nenhuma tarefa atribuída.</div>}
          {p.listaTarefas.map((t) => (
            <div key={t.id} className="vx-row" style={{ justifyContent: "space-between", gap: 8, padding: "8px 10px", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", flexWrap: "wrap" }}>
              <span style={{ fontSize: 13, minWidth: 0 }}>{t.title}<span className="vx-mut"> · prazo {data(t.dueDate)}{t.estimatedHours ? ` · ${t.estimatedHours}h` : ""}{c.hora && t.estimatedHours && mostrarValores ? ` · custo ${brl(c.hora * t.estimatedHours)}` : ""}</span></span>
              <span className="vx-badge vx-badge-muted">{STATUS_TAREFA[t.status] || t.status}</span>
            </div>
          ))}
          <Ir aba="gestao-tarefas">Abrir Gestão de tarefas</Ir>
        </>}
        {aba === "metas" && <>
          {!p.metas.length && <div className="vx-mut">Nenhuma meta vale para este colaborador.</div>}
          {p.metas.map((g) => { const pct = g.targetValue > 0 ? Math.round((g.currentValue / g.targetValue) * 100) : 0; return (
            <div key={g.id} className="vx-card" style={{ padding: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13 }}><b>{g.name}</b><span className="vx-mut">{{ individual: "Individual", team: "Equipe", department: "Departamento", company: "Empresa" }[g.scope]} · até {data(g.endDate)}</span></div>
              <div style={{ marginTop: 6 }}><Barra pct={pct} rotulo={`Progresso de ${g.name}`} /></div>
              <div className="vx-mut" style={{ fontSize: 12, marginTop: 4 }}>{g.indicatorType === "sales_value" ? `${brl(g.currentValue)} de ${brl(g.targetValue)}` : `${g.currentValue} de ${g.targetValue}`} · {pct}%</div>
            </div>); })}
          <div className="vx-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
            <Info label="Vendas">{p.resultado.vendas}</Info><Info label="Aprovadas">{p.resultado.aprovadas}</Info><Info label="Valor vendido">{brl(p.resultado.valor)}</Info>
          </div>
          <Ir aba="metas-desempenho">Abrir Metas e desempenho</Ir>
        </>}
        {aba === "remuneracao" && <>
          <div className="vx-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
            <Info label="Modelo">{MODELO_LABEL[p.compensationModel] || "—"}</Info>
            {c.salario > 0 && <Info label="Salário">{v(brl(c.salario))}</Info>}
            {c.comissaoPercentual != null && <Info label="Comissão">{c.comissaoPercentual}%</Info>}
            {c.porTarefa != null && <Info label="Por tarefa">{v(brl(c.porTarefa))}</Info>}
            {c.bonificacao > 0 && <Info label="Bonificação">{v(brl(c.bonificacao))}</Info>}
            <Info label="Encargos e benefícios">{v(brl(c.encargos + c.beneficios))}</Info>
          </div>
          <div className="vx-card" style={{ padding: 12 }}>
            <div className="vx-label"><Calculator size={12} aria-hidden="true" /> Custo operacional estimado</div>
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 13 }}>
              <span>Mensal <b className="vx-mono">{v(brl(c.mensal))}</b></span><span>Hora <b className="vx-mono">{c.hora ? v(brl(c.hora)) : "—"}</b></span>
              <span>Minuto <b className="vx-mono">{c.minuto ? v(brl4(c.minuto)) : "—"}</b></span>
              <span>Variável no mês <b className="vx-mono">{v(brl((p.variavelMes?.comissoes || 0) + (p.variavelMes?.porTarefa || 0)))}</b></span>
            </div>
          </div>
          {p.bonusRules && <div style={{ fontSize: 13 }}><div className="vx-label">Regras variáveis</div>{p.bonusRules}</div>}
          <div className="vx-label">Comissões das vendas</div>
          {!p.vendas.length && <div className="vx-mut">Nenhuma venda vinculada.</div>}
          {p.vendas.map((s) => (
            <div key={s.id} className="vx-row" style={{ justifyContent: "space-between", gap: 8, padding: "6px 10px", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", fontSize: 13, flexWrap: "wrap" }}>
              <span>#{s.numero} · {s.clientName} · {data(s.closingDate)}</span>
              <span className="vx-mono">{brl(s.totalValue)} · comissão {v(brl(s.comissao))} {s.comissaoStatus === "aprovada" ? "(aprovada)" : s.comissaoStatus === "prevista" ? "(prevista)" : ""}</span>
            </div>
          ))}
          <div className="vx-mut" style={{ fontSize: 11.5 }}>Valores informativos: nada aqui gera pagamento, cobrança ou desconto.</div>
          <Ir aba="fechamentos">Abrir Fechamentos</Ir>
        </>}
        {aba === "permissoes" && <>
          <div style={{ fontSize: 13 }}>Nível: <b>{NIVEIS[p.accessLevel]?.label || "Colaborador"}</b> · Acesso: <Badge par={ACESSO[p.accessStatus]} /></div>
          {Object.keys(p.permissions || {}).length === 0 && <div className="vx-mut">Nenhuma área liberada.</div>}
          {MODULOS.filter((m) => p.permissions?.[m.key]).map((m) => <div key={m.key} style={{ fontSize: 13 }}><b>{m.label}</b>: {p.permissions[m.key].map((a) => ACOES.find((x) => x.key === a)?.label).join(", ")}</div>)}
          {p.status !== "removed" && <div><button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} onClick={() => onEditar(p, 3)}><ShieldCheck size={13} aria-hidden="true" /> Gerenciar permissões</button></div>}
        </>}
        {aba === "historico" && (
          <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
            {p.historico.map((h) => (
              <li key={h.id} style={{ display: "flex", gap: 10, fontSize: 13 }}>
                <History size={14} aria-hidden="true" style={{ color: "var(--muted)", flex: "none", marginTop: 3 }} />
                <span><b>{HIST[h.action] || h.action}</b>{h.details ? <span className="vx-mut"> · {h.details}</span> : null}<div className="vx-mut" style={{ fontSize: 11.5 }}>{dataHora(h.createdAt)} · {h.performedByName}</div></span>
              </li>
            ))}
            {!p.historico.length && <li className="vx-mut">Sem registros.</li>}
          </ol>
        )}
      </div>
    </Modal>
  );
}

// ── Equipes ─────────────────────────────────────────────────────────────────
function FormEquipe({ equipe, membros, nomeSugerido = "", onFechar, onSalvo, aviso }) {
  const [f, setF] = useState({ name: equipe?.name || nomeSugerido, description: equipe?.description || "", managerId: equipe?.managerId ? String(equipe.managerId) : "", memberIds: (equipe?.membros || []).map((m) => m.id) });
  const [salvando, setSalvando] = useState(false);
  const ativos = membros.filter((m) => m.status !== "removed");
  const salvar = async () => {
    if (!f.name.trim()) { aviso?.("Informe o nome da equipe."); return; }
    setSalvando(true);
    const corpo = { ...f, managerId: f.managerId || null };
    const r = equipe ? await apiPatch(`/gestao/equipes/${equipe.id}`, corpo) : await api("/gestao/equipes", corpo);
    setSalvando(false);
    if (!r || r.error) { aviso?.(r?.error || "Não foi possível salvar."); return; }
    aviso?.(equipe ? "Equipe atualizada." : "Equipe criada."); onSalvo();
  };
  return (
    <Modal titulo={equipe ? `Editar ${equipe.name}` : "Nova equipe"} onFechar={onFechar}
      rodape={<><button type="button" className="vx-btn" style={{ minHeight: 44 }} onClick={onFechar}>Cancelar</button><button type="button" className="vx-btn vx-btn-primary" style={{ minHeight: 44 }} disabled={salvando} onClick={salvar}>{salvando ? "Salvando…" : "Salvar equipe"}</button></>}>
      <Campo label="Nome *">{(id) => <input id={id} className="vx-input" style={{ minHeight: 44 }} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}</Campo>
      <Campo label="Descrição">{(id) => <textarea id={id} className="vx-input" rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />}</Campo>
      <Campo label="Gestor responsável">{(id) => <select id={id} className="vx-input" style={{ minHeight: 44 }} value={f.managerId} onChange={(e) => setF({ ...f, managerId: e.target.value })}><option value="">Sem gestor</option>{ativos.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>}</Campo>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="vx-label">Colaboradores da equipe</legend>
        {!ativos.length && <div className="vx-mut" style={{ fontSize: 12.5 }}>Cadastre colaboradores para incluí-los.</div>}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 4 }}>
          {ativos.map((m) => (
            <label key={m.id} style={{ display: "flex", gap: 8, alignItems: "center", minHeight: 44, fontSize: 13 }}>
              <input type="checkbox" style={{ width: 20, height: 20 }} checked={f.memberIds.includes(m.id)} onChange={(e) => setF({ ...f, memberIds: e.target.checked ? [...f.memberIds, m.id] : f.memberIds.filter((x) => x !== m.id) })} />
              {m.name}{m.teamId && m.teamId !== equipe?.id ? <span className="vx-mut" style={{ fontSize: 11 }}> · sai de {m.teamName}</span> : null}
            </label>
          ))}
        </div>
      </fieldset>
    </Modal>
  );
}

function MetaEquipe({ equipe, onFechar, aviso }) {
  const hoje = new Date();
  const [g, setG] = useState({ name: "", indicatorType: "sales", targetValue: "", startDate: new Date(hoje.getFullYear(), hoje.getMonth(), 1).getTime(), endDate: new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0, 12).getTime() });
  const [salvando, setSalvando] = useState(false);
  const salvar = async () => {
    setSalvando(true);
    const r = await api(`/gestao/equipes/${equipe.id}/meta`, { ...g, targetValue: num(g.targetValue) });
    setSalvando(false);
    if (!r || r.error) { aviso?.(r?.error || "Não foi possível criar a meta."); return; }
    aviso?.("Meta da equipe criada em Metas e desempenho."); onFechar();
  };
  return (
    <Modal titulo="Meta da equipe" subtitulo={`Vale para toda a equipe ${equipe.name}`} onFechar={onFechar}
      rodape={<><button type="button" className="vx-btn" style={{ minHeight: 44 }} onClick={onFechar}>Cancelar</button><button type="button" className="vx-btn vx-btn-primary" style={{ minHeight: 44 }} disabled={salvando} onClick={salvar}>{salvando ? "Criando…" : "Criar meta"}</button></>}>
      <Campo label="Nome da meta *">{(id) => <input id={id} className="vx-input" style={{ minHeight: 44 }} value={g.name} onChange={(e) => setG({ ...g, name: e.target.value })} />}</Campo>
      <div className="vx-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10 }}>
        <Campo label="Indicador">{(id) => <select id={id} className="vx-input" style={{ minHeight: 44 }} value={g.indicatorType} onChange={(e) => setG({ ...g, indicatorType: e.target.value })}>{INDICADORES_META.map((i) => <option key={i.key} value={i.key}>{i.label}</option>)}</select>}</Campo>
        <Campo label="Valor alvo *">{(id) => <input id={id} className="vx-input" style={{ minHeight: 44 }} inputMode="decimal" value={g.targetValue} onChange={(e) => setG({ ...g, targetValue: e.target.value })} />}</Campo>
        <Campo label="Início">{(id) => <input id={id} type="date" className="vx-input" style={{ minHeight: 44 }} value={paraInput(g.startDate)} onChange={(e) => setG({ ...g, startDate: deInput(e.target.value) })} />}</Campo>
        <Campo label="Fim">{(id) => <input id={id} type="date" className="vx-input" style={{ minHeight: 44 }} value={paraInput(g.endDate)} onChange={(e) => setG({ ...g, endDate: deInput(e.target.value) })} />}</Campo>
      </div>
    </Modal>
  );
}

function AbaEquipes({ equipes, membros, departamentos, custos, mostrarValores, recarregar, aviso, onTarefa }) {
  const [form, setForm] = useState(null);
  const [meta, setMeta] = useState(null);
  const [dep, setDep] = useState("");
  const v = (x) => (mostrarValores ? x : "••••");
  const sugestoes = EQUIPES_SUGERIDAS.filter((n) => !equipes.some((e) => e.name.toLowerCase() === n.toLowerCase()));
  const nomesAcao = { venda: "Venda", agendamento: "Agendamento", realizada: "Reunião realizada", lead_qualificado: "Lead qualificado", contato: "Contato", follow: "Follow-up", visita: "Visita", ligacao: "Ligação" };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <section aria-labelledby="eq-titulo">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
          <h2 id="eq-titulo" className="vx-ph-title" style={{ margin: 0 }}><Users size={15} aria-hidden="true" /> Equipes</h2>
          <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} onClick={() => setForm({})}><Plus size={14} aria-hidden="true" /> Nova equipe</button>
        </div>
        {sugestoes.length > 0 && (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10, alignItems: "center" }}>
            <span className="vx-mut" style={{ fontSize: 12 }}>Sugestões:</span>
            {sugestoes.map((n) => <button key={n} type="button" className="vx-btn vx-btn-sm vx-btn-ghost" style={{ minHeight: 40 }} onClick={() => setForm({ nome: n })}><Plus size={12} aria-hidden="true" /> {n}</button>)}
          </div>
        )}
        {!equipes.length && <div className="vx-card vx-mut" style={{ padding: 16, fontSize: 13 }}>Nenhuma equipe criada. Equipes permitem atribuir tarefas e metas a várias pessoas de uma vez.</div>}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 10 }}>
          {equipes.map((e) => (
            <article key={e.id} className="vx-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <b style={{ fontSize: 14 }}>{e.name}</b>
                <span style={{ display: "flex", gap: 2 }}>
                  <button type="button" className="vx-btn vx-btn-ghost" style={{ minWidth: 44, minHeight: 44 }} aria-label={`Editar ${e.name}`} onClick={() => setForm({ equipe: e })}><Pencil size={14} /></button>
                  <button type="button" className="vx-btn vx-btn-ghost" style={{ minWidth: 44, minHeight: 44 }} aria-label={`Excluir ${e.name}`} onClick={async () => {
                    if (!window.confirm(`Excluir a equipe ${e.name}? Os colaboradores ficam sem equipe; tarefas e metas continuam.`)) return;
                    const r = await apiDelete(`/gestao/equipes/${e.id}`); if (r?.error) aviso?.(r.error); else { aviso?.("Equipe excluída."); recarregar(); }
                  }}><Trash2 size={14} /></button>
                </span>
              </div>
              {e.description && <div className="vx-mut" style={{ fontSize: 12.5 }}>{e.description}</div>}
              <div style={{ fontSize: 12.5 }}>Gestor: <b>{e.managerName || "—"}</b></div>
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                {e.membros.map((m) => <span key={m.id} title={m.name}><Avatar m={m} tamanho={28} /></span>)}
                {!e.membros.length && <span className="vx-mut" style={{ fontSize: 12 }}>Sem colaboradores</span>}
              </div>
              <div className="vx-mut" style={{ fontSize: 12 }}>{e.membros.length} pessoa(s) · {e.tarefasEmAndamento} tarefa(s) em andamento · custo {v(brl(e.custoMensal))}/mês</div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} disabled={!e.membros.some((m) => m.status === "active")} onClick={() => onTarefa({ tipo: "equipe", equipe: e })}><ListChecks size={13} aria-hidden="true" /> Tarefa para a equipe</button>
                <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} onClick={() => setMeta(e)}><Target size={13} aria-hidden="true" /> Meta da equipe</button>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section aria-labelledby="dep-titulo">
        <h2 id="dep-titulo" className="vx-ph-title" style={{ margin: "0 0 8px" }}><Building2 size={15} aria-hidden="true" /> Departamentos</h2>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
          {departamentos.map((d) => {
            const n = membros.filter((m) => m.departmentId === d.id).length;
            return (
              <span key={d.id} className="vx-badge vx-badge-muted" style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "4px 4px 4px 10px" }}>
                {d.name} · {n}
                <button type="button" aria-label={`Renomear ${d.name}`} style={{ background: "none", border: 0, cursor: "pointer", minWidth: 32, minHeight: 32, color: "inherit" }} onClick={async () => { const nome = window.prompt("Novo nome do departamento", d.name); if (!nome?.trim()) return; const r = await apiPatch(`/gestao/departments/${d.id}`, { name: nome.trim() }); if (r?.error) aviso?.(r.error); recarregar(); }}><Pencil size={12} /></button>
                <button type="button" aria-label={`Arquivar ${d.name}`} style={{ background: "none", border: 0, cursor: "pointer", minWidth: 32, minHeight: 32, color: "inherit" }} onClick={async () => { if (!window.confirm(`Arquivar o departamento ${d.name}?`)) return; const r = await apiPatch(`/gestao/departments/${d.id}`, { isActive: false }); if (r?.error) aviso?.(r.error); recarregar(); }}><X size={12} /></button>
              </span>
            );
          })}
          {!departamentos.length && <span className="vx-mut" style={{ fontSize: 12.5 }}>Nenhum departamento.</span>}
        </div>
        <div style={{ display: "flex", gap: 6, maxWidth: 420 }}>
          <label className="vx-sr" htmlFor="novo-dep">Novo departamento</label>
          <input id="novo-dep" className="vx-input" style={{ minHeight: 44 }} value={dep} onChange={(e) => setDep(e.target.value)} placeholder="Novo departamento" />
          <button type="button" className="vx-btn" style={{ minHeight: 44 }} disabled={!dep.trim()} onClick={async () => { const r = await api("/gestao/departments", { name: dep.trim() }); if (r?.error) aviso?.(r.error); else { setDep(""); recarregar(); } }}><Plus size={14} aria-hidden="true" /> Criar</button>
        </div>
      </section>

      <section aria-labelledby="custo-titulo" className="vx-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
        <h2 id="custo-titulo" className="vx-ph-title" style={{ margin: 0 }}><Calculator size={15} aria-hidden="true" /> Custo operacional</h2>
        <div className="vx-mut" style={{ fontSize: 12 }}>Calculado com remuneração, encargos, benefícios e carga horária. Informativo: não gera cobranças, pagamentos ou descontos.</div>
        {!custos?.breakdown?.length ? <div className="vx-mut" style={{ fontSize: 13 }}>Cadastre colaboradores ativos com remuneração para ver os custos.</div> : <>
          <div className="vx-table-wrap">
            <table className="vx-table">
              <thead><tr><th>Colaborador</th><th>Equipe</th><th style={{ textAlign: "right" }}>Mensal</th><th style={{ textAlign: "right" }}>Hora</th><th style={{ textAlign: "right" }}>Minuto</th><th style={{ textAlign: "right" }}>Por tarefa</th></tr></thead>
              <tbody>{custos.breakdown.map((b) => (
                <tr key={b.id}><td>{b.name}</td><td>{b.teamName || "—"}</td><td className="vx-mono" style={{ textAlign: "right" }}>{v(brl(b.mensal))}</td><td className="vx-mono" style={{ textAlign: "right" }}>{b.hora ? v(brl(b.hora)) : "—"}</td><td className="vx-mono" style={{ textAlign: "right" }}>{b.minuto ? v(brl4(b.minuto)) : "—"}</td><td className="vx-mono" style={{ textAlign: "right" }}>{b.porTarefaMedia != null ? v(brl(b.porTarefaMedia)) : "—"}</td></tr>
              ))}</tbody>
            </table>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {custos.equipes.map((e) => <span key={e.teamId || 0} className="vx-badge vx-badge-muted">{e.nome}: {v(brl(e.mensal))}/mês · {e.pessoas} pessoa(s)</span>)}
          </div>
        </>}
        <div>
          <div className="vx-label">Time interno × profissionais externos da RYCS</div>
          {!custos?.externos?.length ? <div className="vx-mut" style={{ fontSize: 12.5 }}>Crie campanhas com comissões para comparar o custo de contratar profissionais externos com o do seu time.</div> : (
            <div className="vx-table-wrap">
              <table className="vx-table">
                <thead><tr><th>Ação paga na campanha</th><th style={{ textAlign: "right" }}>Comissão média (externo)</th><th style={{ textAlign: "right" }}>Equivale a, no time interno</th></tr></thead>
                <tbody>{custos.externos.map((x) => (
                  <tr key={x.acao}><td>{nomesAcao[x.acao] || x.acao}</td><td className="vx-mono" style={{ textAlign: "right" }}>{brl(x.media)}</td>
                    <td style={{ textAlign: "right" }}>{x.horasInternasEquivalentes != null ? `${v(String(x.horasInternasEquivalentes).replace(".", ","))} h de trabalho (média ${v(brl(custos.horaMedia))}/h)` : "Informe salário e carga horária do time"}</td></tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {form && <FormEquipe equipe={form.equipe} nomeSugerido={form.nome} membros={membros} aviso={aviso} onFechar={() => setForm(null)} onSalvo={() => { setForm(null); recarregar(); }} />}
      {meta && <MetaEquipe equipe={meta} aviso={aviso} onFechar={() => setMeta(null)} />}
    </div>
  );
}

// ── Convites ────────────────────────────────────────────────────────────────
function AbaConvites({ membros, convites, recarregar, aviso, onConvite }) {
  const [ocupado, setOcupado] = useState(null);
  const acao = async (id, url, ok) => {
    setOcupado(id);
    const r = await api(url, {});
    setOcupado(null);
    if (!r || r.error) aviso?.(r?.error || "Não foi possível concluir.");
    else if (r.link) { const m = membros.find((x) => x.id === id) || convites.find((x) => x.id === id); onConvite?.({ nome: m?.name, email: m?.email, link: r.link, enviado: r.enviado }); }
    else aviso?.(ok);
    recarregar();
  };
  const semAcesso = membros.filter((m) => m.status === "active" && ["sem_acesso", "cancelado", "revogado"].includes(m.accessStatus) && !convites.some((c) => c.id === m.id && ["convidado", "expirado"].includes(c.situacao)));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <section aria-labelledby="conv-titulo">
        <h2 id="conv-titulo" className="vx-ph-title" style={{ margin: "0 0 8px" }}><Mail size={15} aria-hidden="true" /> Convites enviados</h2>
        {!convites.length ? <div className="vx-card vx-mut" style={{ padding: 16, fontSize: 13 }}>Nenhum convite enviado ainda.</div> : (
          <div className="vx-table-wrap">
            <table className="vx-table">
              <thead><tr><th>Colaborador</th><th>E-mail</th><th>Enviado</th><th>Situação</th><th>Ações</th></tr></thead>
              <tbody>{convites.map((c) => (
                <tr key={c.id}>
                  <td>{c.name}</td><td>{c.email}</td><td>{dataHora(c.inviteSentAt)}</td>
                  <td><Badge par={ACESSO[c.situacao]} />{c.situacao === "convidado" && <div className="vx-mut" style={{ fontSize: 11 }}>vale até {data(c.inviteExpiresAt)}</div>}{c.situacao === "ativo" && <div className="vx-mut" style={{ fontSize: 11 }}>aceito em {data(c.inviteAcceptedAt)}</div>}</td>
                  <td>
                    <span style={{ display: "flex", gap: 4 }}>
                      {["convidado", "expirado", "cancelado"].includes(c.situacao) && c.status === "active" && <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} disabled={ocupado === c.id} onClick={() => acao(c.id, `/gestao/team/${c.id}/invite`, "Convite reenviado.")}><Send size={13} aria-hidden="true" /> Reenviar</button>}
                      {c.situacao === "convidado" && <button type="button" className="vx-btn vx-btn-sm vx-btn-ghost" style={{ minHeight: 44 }} disabled={ocupado === c.id} onClick={() => acao(c.id, `/gestao/team/${c.id}/invite/cancelar`, "Convite cancelado.")}><Ban size={13} aria-hidden="true" /> Cancelar</button>}
                    </span>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
      <section aria-labelledby="sem-titulo">
        <h2 id="sem-titulo" className="vx-ph-title" style={{ margin: "0 0 8px" }}><UserPlus size={15} aria-hidden="true" /> Colaboradores sem acesso</h2>
        {!semAcesso.length ? <div className="vx-mut" style={{ fontSize: 13 }}>Todos os colaboradores ativos já têm acesso ou convite.</div> : semAcesso.map((m) => (
          <div key={m.id} className="vx-row" style={{ justifyContent: "space-between", gap: 8, padding: "8px 10px", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", marginBottom: 6, flexWrap: "wrap" }}>
            <span style={{ fontSize: 13 }}><b>{m.name}</b> <span className="vx-mut">{m.email || "sem e-mail cadastrado"}</span></span>
            <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} disabled={!m.email || ocupado === m.id} onClick={() => acao(m.id, `/gestao/team/${m.id}/invite`, "Convite enviado.")}><Send size={13} aria-hidden="true" /> Convidar</button>
          </div>
        ))}
      </section>
    </div>
  );
}

// ── Card e menu ─────────────────────────────────────────────────────────────
function MenuMembro({ m, onAcao }) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e) => { if (!ref.current?.contains(e.target)) setAberto(false); };
    const esc = (e) => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("pointerdown", fora); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", fora); document.removeEventListener("keydown", esc); };
  }, [aberto]);
  const item = (Icon, label, k, perigo) => (
    <button type="button" role="menuitem" className="vx-btn vx-btn-ghost" style={{ width: "100%", justifyContent: "flex-start", minHeight: 44, color: perigo ? "var(--red)" : undefined }} onClick={() => { setAberto(false); onAcao(k, m); }}><Icon size={14} aria-hidden="true" /> {label}</button>
  );
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button type="button" className="vx-btn vx-btn-ghost" style={{ minWidth: 44, minHeight: 44 }} aria-haspopup="menu" aria-expanded={aberto} aria-label={`Opções de ${m.name}`} onClick={() => setAberto((v) => !v)}><MoreVertical size={16} /></button>
      {aberto && (
        <div role="menu" className="vx-card" style={{ position: "absolute", right: 0, top: "100%", zIndex: 20, minWidth: 220, padding: 4, boxShadow: "var(--shadow-pop)", background: "var(--surface-solid)" }}>
          {item(Pencil, "Editar informações", "editar")}
          {item(ShieldCheck, "Gerenciar permissões", "permissoes")}
          {item(Shuffle, "Alterar equipe", "equipe")}
          {m.status === "active" && m.email && !["ativo", "convidado"].includes(m.accessStatus) && item(Send, "Enviar convite", "convidar")}
          {m.status === "active" ? item(UserMinus, "Desativar acesso", "desativar") : item(UserCheck, "Reativar", "reativar")}
          {item(Trash2, "Remover vínculo com a empresa", "remover", true)}
        </div>
      )}
    </div>
  );
}

function CardMembro({ m, mostrarValores, onPerfil, onTarefa, onAcao }) {
  return (
    <article className="vx-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10, opacity: m.status === "active" ? 1 : 0.75 }}>
      <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
        <Avatar m={m} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <b style={{ fontSize: 14, display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.name}</b>
          <div className="vx-mut" style={{ fontSize: 12 }}>{m.jobTitle || "Sem função"}{m.departmentName ? ` · ${m.departmentName}` : ""}</div>
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 4 }}><Badge par={STATUS[m.status]} /><Badge par={ACESSO[m.accessStatus]} /></div>
        </div>
        <MenuMembro m={m} onAcao={onAcao} />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6, fontSize: 12 }}>
        <div><div className="vx-mut">Em andamento</div><b>{m.tarefas.emAndamento}</b></div>
        <div><div className="vx-mut">Concluídas</div><b>{m.tarefas.concluidas}</b></div>
        <div><div className="vx-mut">Remuneração</div><b className="vx-mono" style={{ fontSize: 12 }}>{m.custo.salario > 0 ? (mostrarValores ? brl(m.custo.salario) : "••••") : m.compensationModel === "comissionado" ? `${m.custo.comissaoPercentual || 0}%` : m.compensationModel === "tarefa" ? (mostrarValores ? `${brl(m.custo.porTarefa)}/tarefa` : "••••") : "—"}</b></div>
      </div>
      <div>
        <div className="vx-mut" style={{ fontSize: 11.5, display: "flex", justifyContent: "space-between" }}><span>Metas</span><span>{m.metasProgresso != null ? `${m.metasProgresso}%` : "sem metas individuais"}</span></div>
        <Barra pct={m.metasProgresso || 0} rotulo={`Progresso das metas de ${m.name}`} />
      </div>
      <div style={{ display: "flex", gap: 6 }}>
        <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44, flex: 1 }} onClick={() => onPerfil(m)}><Eye size={13} aria-hidden="true" /> Ver perfil</button>
        <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44, flex: 1 }} disabled={m.status !== "active"} onClick={() => onTarefa({ tipo: "membro", membro: m })}><ListChecks size={13} aria-hidden="true" /> Atribuir tarefa</button>
      </div>
    </article>
  );
}

function ConviteGerado({ convite, aviso, onFechar }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <Modal titulo={`Convite criado para ${convite.nome}`} onFechar={onFechar} largura={480}
      rodape={<button type="button" className="vx-btn" style={{ minHeight: 44 }} onClick={onFechar}>Fechar</button>}>
      <div style={{ fontSize: 13.5 }}>
        {convite.enviado ? `Enviamos o convite para ${convite.email}. Se preferir, mande também o link pelo WhatsApp.` : "O e-mail não saiu agora. Copie o link e mande para o colaborador pelo WhatsApp."}
        {" "}Pelo link a pessoa cria a senha (ou entra com a conta que já tem) e acessa só as áreas liberadas. Vale por 7 dias e só uma vez.
      </div>
      <Campo label="Link do convite">{(id) => (
        <div style={{ display: "flex", gap: 8 }}>
          <input id={id} className="vx-input vx-mono" readOnly value={convite.link || ""} onFocus={(e) => e.target.select()} style={{ flex: 1, minWidth: 0, fontSize: 12, minHeight: 44 }} />
          <button type="button" className="vx-btn vx-btn-primary" style={{ minHeight: 44 }} onClick={async () => {
            try { await navigator.clipboard.writeText(convite.link); setCopiado(true); } catch { aviso?.("Não foi possível copiar. Selecione o link e copie."); }
          }}>{copiado ? "Copiado" : "Copiar"}</button>
        </div>
      )}</Campo>
    </Modal>
  );
}

// Vazio só dentro da área da listagem, compacto; a página continua inteira.
function ListaVazia({ carregando, filtrado, onAdicionar, semBorda }) {
  return (
    <div role="status" style={{ gridColumn: "1 / -1", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", padding: "14px 16px",
      border: semBorda ? 0 : "1px dashed var(--border-strong)", borderRadius: "var(--radius-sm)", fontSize: 13 }}>
      <Briefcase size={18} aria-hidden="true" style={{ color: "var(--icon-secondary)" }} />
      <span style={{ flex: 1, minWidth: 180 }}>
        {carregando ? "Carregando colaboradores…" : filtrado ? "Nenhum colaborador com esses filtros." : "Nenhum colaborador cadastrado ainda."}
      </span>
      {!carregando && !filtrado && <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} onClick={onAdicionar}><Plus size={14} aria-hidden="true" /> Adicionar colaborador</button>}
    </div>
  );
}

// ── Página ──────────────────────────────────────────────────────────────────
export default function MeuTime({ aviso, onIr }) {
  const [membros, setMembros] = useState([]);
  const [stats, setStats] = useState({});
  const [departamentos, setDepartamentos] = useState([]);
  const [equipes, setEquipes] = useState([]);
  const [convites, setConvites] = useState([]);
  const [custos, setCustos] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [aba, setAba] = useState("colaboradores");
  const [view, setView] = useState(() => lerPref("rycs:meutime:view", "cards"));
  const [mostrarValores, setMostrarValores] = useState(() => lerPref("rycs:meutime:valores", "1") === "1");
  const [busca, setBusca] = useState("");
  const [filtros, setFiltros] = useState({ status: "", jobTitle: "", teamId: "", departmentId: "", compensationModel: "" });
  const [form, setForm] = useState(null);
  const [perfil, setPerfil] = useState(null);
  const [tarefa, setTarefa] = useState(null);
  const [trocaEquipe, setTrocaEquipe] = useState(null);
  // Último convite gerado: link para copiar e mandar pelo WhatsApp.
  const [convite, setConvite] = useState(null);

  useEffect(() => { gravarPref("rycs:meutime:view", view); }, [view]);
  useEffect(() => { gravarPref("rycs:meutime:valores", mostrarValores ? "1" : "0"); }, [mostrarValores]);

  const carregar = useCallback(async () => {
    const [m, s, d, e, c, k] = await Promise.all([
      api("/gestao/team" + (filtros.status === "removed" ? "?status=removed" : "")), api("/gestao/team-stats"), api("/gestao/departments"),
      api("/gestao/equipes"), api("/gestao/convites"), api("/gestao/team-cost"),
    ]);
    setMembros(Array.isArray(m) ? m : []);
    if (s && !s.error) setStats(s);
    setDepartamentos(Array.isArray(d) ? d : []);
    setEquipes(Array.isArray(e) ? e : []);
    setConvites(Array.isArray(c) ? c : []);
    if (k && !k.error) setCustos(k);
    setCarregando(false);
  }, [filtros.status]);
  useEffect(() => { carregar(); }, [carregar]);

  const lista = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return membros.filter((m) => (!t || [m.name, m.email, m.jobTitle].some((x) => String(x || "").toLowerCase().includes(t)))
      && (!filtros.teamId || String(m.teamId || "") === filtros.teamId)
      && (!filtros.departmentId || String(m.departmentId || "") === filtros.departmentId)
      && (!filtros.status || m.status === filtros.status)
      && (!filtros.compensationModel || m.compensationModel === filtros.compensationModel)
      && (!filtros.jobTitle || (m.jobTitle || "") === filtros.jobTitle));
  }, [membros, busca, filtros]);

  const acaoMembro = async (k, m) => {
    if (k === "editar") return setForm({ membro: m, etapa: 0 });
    if (k === "permissoes") return setForm({ membro: m, etapa: 3 });
    if (k === "equipe") return setTrocaEquipe(m);
    let r;
    if (k === "convidar") { r = await api(`/gestao/team/${m.id}/invite`, {}); if (r && !r.error) setConvite({ nome: m.name, email: m.email, link: r.link, enviado: r.enviado }); }
    if (k === "desativar") { if (!window.confirm(`Desativar ${m.name}? O acesso à empresa é revogado e o histórico de tarefas, vendas e resultados fica preservado.`)) return; r = await api(`/gestao/team/${m.id}/status`, { status: "deactivated" }); if (!r?.error) aviso?.("Colaborador desativado."); }
    if (k === "reativar") { r = await api(`/gestao/team/${m.id}/status`, { status: "active" }); if (!r?.error) aviso?.("Colaborador reativado."); }
    if (k === "remover") { if (!window.confirm(`Remover o vínculo de ${m.name} com a empresa? Ele perde o acesso e sai das listas. Tarefas, vendas e histórico continuam registrados.`)) return; r = await api(`/gestao/team/${m.id}/remover`, {}); if (!r?.error) aviso?.("Vínculo removido."); }
    if (r?.error) aviso?.(r.error);
    carregar();
  };

  const filtrosAtivos = Object.values(filtros).filter(Boolean).length + (busca ? 1 : 0);

  return (
    <div className="vx-fade">
      <header className="vx-page-head">
        <div>
          <h1>Meu time</h1>
          <div className="vx-mut" style={{ fontSize: 13 }}>Gerencie seus colaboradores, equipes e acessos.</div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="vx-btn" style={{ minHeight: 44 }} onClick={() => setAba("equipes")}><Users size={15} aria-hidden="true" /> Gerenciar equipes</button>
          <button type="button" className="vx-btn vx-btn-primary" style={{ minHeight: 44 }} onClick={() => setForm({ membro: null, etapa: 0 })}><UserPlus size={15} aria-hidden="true" /> Adicionar colaborador</button>
        </div>
      </header>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10, marginBottom: 14 }}>
        <Indicador Icon={Users} label="Total de colaboradores" valor={stats.total ?? 0} sub={stats.deactivated ? `${stats.deactivated} desativado(s)` : null} />
        <Indicador Icon={UserCheck} label="Colaboradores ativos" valor={stats.active ?? 0} />
        <Indicador Icon={Mail} label="Convites pendentes" valor={stats.pendingInvites ?? 0} sub={stats.expiredInvites ? `${stats.expiredInvites} expirado(s)` : null} />
        <Indicador Icon={Building2} label="Equipes" valor={equipes.length} />
        <Indicador Icon={Clock} label="Tarefas em andamento" valor={stats.tasksInProgress ?? 0} />
        <Indicador Icon={CircleDollarSign} label="Custo mensal do time" valor={mostrarValores ? brl(stats.monthlyCost) : "••••"}
          sub={mostrarValores && (stats.variableTasks || stats.variableCommissions) ? `${brl(stats.fixedCost)} fixo + ${brl((stats.variableTasks || 0) + (stats.variableCommissions || 0))} variável` : "Remuneração, encargos e benefícios"} />
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <div className="vx-seg" role="tablist" aria-label="Seções do Meu time">
          {[["colaboradores", "Colaboradores"], ["equipes", "Equipes"], ["convites", `Convites${stats.pendingInvites ? ` (${stats.pendingInvites})` : ""}`]].map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={aba === k} data-on={aba === k ? "1" : "0"} style={{ minHeight: 40 }} onClick={() => setAba(k)}>{l}</button>
          ))}
        </div>
        <button type="button" className="vx-btn vx-btn-sm vx-btn-ghost" style={{ minHeight: 44 }} aria-pressed={mostrarValores} onClick={() => setMostrarValores((v) => !v)}>
          {mostrarValores ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />} {mostrarValores ? "Ocultar valores" : "Mostrar valores"}
        </button>
      </div>

      {aba === "colaboradores" && (
        <>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 12 }}>
            <div style={{ position: "relative", flex: "2 1 220px" }}>
              <label className="vx-sr" htmlFor="busca-time">Buscar colaborador</label>
              <Search size={14} aria-hidden="true" style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--muted)" }} />
              <input id="busca-time" className="vx-input" style={{ paddingLeft: 30, minHeight: 44 }} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome, e-mail ou função" />
            </div>
            {[["status", "Status", [["active", "Ativos"], ["deactivated", "Desativados"], ["removed", "Removidos"]]],
              ["jobTitle", "Função", [...new Set([...FUNCOES, ...membros.map((m) => m.jobTitle).filter(Boolean)])].map((f) => [f, f])],
              ["teamId", "Equipe", equipes.map((e) => [e.id, e.name])], ["departmentId", "Departamento", departamentos.map((d) => [d.id, d.name])],
              ["compensationModel", "Remuneração", MODELOS.map((m) => [m.key, m.label])]].map(([k, l, ops]) => (
              <div key={k} style={{ flex: "1 1 150px" }}>
                <label className="vx-sr" htmlFor={`f-${k}`}>{l}</label>
                <select id={`f-${k}`} className="vx-input" style={{ minHeight: 44 }} value={filtros[k]} onChange={(e) => setFiltros((f) => ({ ...f, [k]: e.target.value }))}>
                  <option value="">{l}: todos</option>{ops.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                </select>
              </div>
            ))}
            <div className="vx-seg" role="group" aria-label="Visualização">
              <button type="button" data-on={view === "cards" ? "1" : "0"} aria-pressed={view === "cards"} style={{ minHeight: 40 }} onClick={() => setView("cards")}><LayoutGrid size={14} aria-hidden="true" /> Cards</button>
              <button type="button" data-on={view === "lista" ? "1" : "0"} aria-pressed={view === "lista"} style={{ minHeight: 40 }} onClick={() => setView("lista")}><List size={14} aria-hidden="true" /> Lista</button>
            </div>
          </div>

          {view === "cards" && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(270px, 1fr))", gap: 10 }} aria-label="Colaboradores">
              {lista.map((m) => <CardMembro key={m.id} m={m} mostrarValores={mostrarValores} onPerfil={(x) => setPerfil(x.id)} onTarefa={setTarefa} onAcao={acaoMembro} />)}
              {!lista.length && <ListaVazia carregando={carregando} filtrado={filtrosAtivos > 0} onAdicionar={() => setForm({ membro: null, etapa: 0 })} />}
            </div>
          )}
          {view === "lista" && (
            <div className="vx-table-wrap">
              <table className="vx-table">
                <thead><tr><th>Colaborador</th><th>Função</th><th>Equipe</th><th>Status</th><th>Acesso</th><th style={{ textAlign: "right" }}>Em andamento</th><th style={{ textAlign: "right" }}>Concluídas</th><th style={{ textAlign: "right" }}>Metas</th><th style={{ textAlign: "right" }}>Custo mensal</th><th><span className="vx-sr">Ações</span></th></tr></thead>
                <tbody>
                  {!lista.length && <tr><td colSpan={10} style={{ whiteSpace: "normal", padding: 0 }}><ListaVazia carregando={carregando} filtrado={filtrosAtivos > 0} semBorda onAdicionar={() => setForm({ membro: null, etapa: 0 })} /></td></tr>}
                  {lista.map((m) => (
                  <tr key={m.id}>
                    <td><button type="button" className="vx-btn vx-btn-ghost" style={{ minHeight: 44, padding: "0 4px", gap: 8 }} onClick={() => setPerfil(m.id)}><Avatar m={m} tamanho={28} /> <b>{m.name}</b></button></td>
                    <td>{m.jobTitle || "—"}</td><td>{m.teamName || "—"}</td><td><Badge par={STATUS[m.status]} /></td><td><Badge par={ACESSO[m.accessStatus]} /></td>
                    <td style={{ textAlign: "right" }}>{m.tarefas.emAndamento}</td><td style={{ textAlign: "right" }}>{m.tarefas.concluidas}</td>
                    <td style={{ textAlign: "right" }}>{m.metasProgresso != null ? `${m.metasProgresso}%` : "—"}</td>
                    <td className="vx-mono" style={{ textAlign: "right" }}>{m.custo.mensal ? (mostrarValores ? brl(m.custo.mensal) : "••••") : "—"}</td>
                    <td><span style={{ display: "flex" }}>
                      <button type="button" className="vx-btn vx-btn-ghost" style={{ minWidth: 44, minHeight: 44 }} aria-label={`Atribuir tarefa a ${m.name}`} disabled={m.status !== "active"} onClick={() => setTarefa({ tipo: "membro", membro: m })}><ListChecks size={15} /></button>
                      <MenuMembro m={m} onAcao={acaoMembro} />
                    </span></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </>
      )}

      {aba === "equipes" && <AbaEquipes equipes={equipes} membros={membros} departamentos={departamentos} custos={custos} mostrarValores={mostrarValores} recarregar={carregar} aviso={aviso} onTarefa={setTarefa} />}
      {aba === "convites" && <AbaConvites membros={membros} convites={convites} recarregar={carregar} aviso={aviso} onConvite={setConvite} />}

      {convite && <ConviteGerado convite={convite} aviso={aviso} onFechar={() => setConvite(null)} />}
      {form && <FormColaborador key={form.membro?.id || "novo"} onConvite={setConvite} membro={form.membro} etapaInicial={form.etapa} membros={membros} departamentos={departamentos} equipes={equipes} aviso={aviso}
        onDepartamentoCriado={async () => { const d = await api("/gestao/departments"); setDepartamentos(Array.isArray(d) ? d : []); }}
        onFechar={() => setForm(null)} onSalvo={() => { setForm(null); setPerfil(null); carregar(); }} />}
      {perfil && !form && <Perfil key={perfil} id={perfil} mostrarValores={mostrarValores} onFechar={() => setPerfil(null)} onIr={onIr}
        onEditar={(m, etapa) => setForm({ membro: membros.find((x) => x.id === m.id) || m, etapa })} onTarefa={(m) => setTarefa({ tipo: "membro", membro: membros.find((x) => x.id === m.id) || m })} />}
      {tarefa && <AtribuirTarefa alvo={tarefa} aviso={aviso} onFechar={() => setTarefa(null)} onFeito={carregar} />}
      {trocaEquipe && (
        <Modal titulo={`Alterar equipe de ${trocaEquipe.name}`} onFechar={() => setTrocaEquipe(null)}>
          <Campo label="Equipe">{(id) => (
            <select id={id} className="vx-input" style={{ minHeight: 44 }} defaultValue={trocaEquipe.teamId || ""} onChange={async (e) => {
              const r = await apiPatch(`/gestao/team/${trocaEquipe.id}`, { teamId: e.target.value || null });
              if (r?.error) aviso?.(r.error); else aviso?.("Equipe alterada.");
              setTrocaEquipe(null); carregar();
            }}>
              <option value="">Sem equipe</option>{equipes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          )}</Campo>
          {!equipes.length && <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} onClick={() => { setTrocaEquipe(null); setAba("equipes"); }}>Criar equipes</button>}
        </Modal>
      )}
    </div>
  );
}
