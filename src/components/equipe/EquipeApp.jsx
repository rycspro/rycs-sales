// Equipe interna das empresas: aceite de convite e ambiente do colaborador.
// O colaborador só vê as áreas que a empresa liberou; o servidor confere cada acesso.
import { lazy, Suspense, useCallback, useEffect, useId, useState } from "react";
import { MessageCircle, Building2, CheckCircle2, Circle, Download, FileText, Link2, ListChecks, LogOut, Play, Send, Target, Wallet, ReceiptText, CalendarDays, FolderOpen, ArrowLeft, Home } from "lucide-react";
import { api, API_URL } from "../../lib/api.js";
import { navegar } from "../../lib/rotas.js";
import { SENHA_MIN_EMPRESA } from "../../../shared/onboarding.js";

const CalendarioComercial = lazy(() => import("../calendario/CalendarioComercial.jsx"));
const RedesSociais = lazy(() => import("../empresa/redesSociais/RedesSociais.jsx"));

const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const data = (ts) => (ts ? new Date(ts).toLocaleDateString("pt-BR") : "—");

const AREAS = {
  inicio: { label: "Início", Icon: Home },
  tarefas: { label: "Minhas tarefas", Icon: ListChecks },
  metas: { label: "Metas", Icon: Target },
  fechamentos: { label: "Vendas", Icon: ReceiptText },
  calendario: { label: "Calendário", Icon: CalendarDays },
  materiais: { label: "Materiais", Icon: FolderOpen },
  financeiro: { label: "Remuneração", Icon: Wallet },
  instagram: { label: "Redes sociais", Icon: MessageCircle },
};
const STATUS_TAREFA = { pending: ["Aguardando", "muted"], in_progress: ["Em andamento", "indigo"], awaiting_approval: ["Aguardando aprovação", "amber"], done: ["Concluída", "brand"], cancelled: ["Cancelada", "red"] };

function Campo({ label, children }) {
  const id = useId();
  return <div><label className="vx-label" htmlFor={id}>{label}</label>{children(id)}</div>;
}

function Moldura({ children, largura = 460 }) {
  return (
    <main style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, background: "var(--bg)" }}>
      <div className="vx-card" style={{ width: "100%", maxWidth: largura, padding: 24, display: "flex", flexDirection: "column", gap: 14 }}>
        <img src="/logo-rycs-sm.png" alt="RYCS Sales Machine" style={{ height: 34, width: "auto", alignSelf: "flex-start" }} />
        {children}
      </div>
    </main>
  );
}

// ── Convite ─────────────────────────────────────────────────────────────────
function AceitarConvite({ user, onLogin, onLogout, onEntrou }) {
  const token = new URLSearchParams(window.location.search).get("token") || "";
  const [convite, setConvite] = useState(null);
  const [erro, setErro] = useState("");
  const [senha, setSenha] = useState("");
  const [nome, setNome] = useState("");
  const [termos, setTermos] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    api(`/equipe/convite/${encodeURIComponent(token)}`).then((r) => {
      if (!r || r.error) { setErro(r?.error || "Convite inválido."); return; }
      setConvite(r); setNome(r.nome || "");
    });
  }, [token]);

  const aceitar = async () => {
    setOcupado(true);
    const r = await api(`/equipe/convite/${encodeURIComponent(token)}/aceitar`, {});
    setOcupado(false);
    if (!r || r.error) { setErro(r?.error || "Não foi possível aceitar."); return; }
    navegar(`/equipe?empresa=${encodeURIComponent(r.companyId)}`, { manterQuery: false });
  };

  const entrarEAceitar = async (e) => {
    e.preventDefault();
    setOcupado(true); setErro("");
    const r = await onLogin(convite.email, senha);
    if (!r?.ok) { setOcupado(false); setErro(r?.error || "E-mail ou senha incorretos."); return; }
    await aceitar();
  };

  const cadastrar = async (e) => {
    e.preventDefault();
    if (senha.length < SENHA_MIN_EMPRESA) { setErro(`A senha precisa ter pelo menos ${SENHA_MIN_EMPRESA} caracteres.`); return; }
    if (!termos) { setErro("Aceite os termos de uso para continuar."); return; }
    setOcupado(true); setErro("");
    const r = await api(`/equipe/convite/${encodeURIComponent(token)}/cadastro`, { nome, senha, aceitouTermos: true });
    setOcupado(false);
    if (!r || r.error) { setErro(r?.error || "Não foi possível criar o acesso."); return; }
    onEntrou(r);
    navegar("/equipe", { manterQuery: false });
  };

  if (erro && !convite) return <Moldura><h1 className="vx-disp" style={{ fontSize: 20, margin: 0 }}>Convite indisponível</h1><div className="vx-notice" role="alert">{erro}</div></Moldura>;
  if (!convite) return <Moldura><div className="vx-mut" role="status">Carregando convite…</div></Moldura>;

  const mesmaConta = user && String(user.email || "").toLowerCase() === String(convite.email || "").toLowerCase();
  return (
    <Moldura>
      <div>
        <div className="vx-eyebrow">Convite para a equipe</div>
        <h1 className="vx-disp" style={{ fontSize: 22, margin: "4px 0" }}>{convite.empresa}</h1>
        <div className="vx-mut" style={{ fontSize: 13 }}>{convite.nome}{convite.cargo ? ` · ${convite.cargo}` : ""} · {convite.email}</div>
      </div>
      <div className="vx-mut" style={{ fontSize: 12.5 }}>Você terá acesso somente às áreas que a empresa liberar. Este acesso é da equipe interna da empresa e não muda o tipo da sua conta.</div>
      {erro && <div className="vx-notice" role="alert">{erro}</div>}

      {user && mesmaConta && (
        <button type="button" className="vx-btn vx-btn-primary" style={{ minHeight: 44 }} disabled={ocupado} onClick={aceitar}>{ocupado ? "Aceitando…" : "Aceitar com minha conta"}</button>
      )}
      {user && !mesmaConta && (
        <>
          <div className="vx-notice" role="status">Você está conectado como {user.email}. Este convite é para {convite.email}.</div>
          <button type="button" className="vx-btn" style={{ minHeight: 44 }} onClick={async () => { await api("/auth/logout", {}); window.location.reload(); }}>Sair e entrar com {convite.email}</button>
        </>
      )}
      {!user && convite.contaExiste && (
        <form onSubmit={entrarEAceitar} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ fontSize: 13 }}>Você já tem conta na RYCS. Entre com ela para aceitar.</div>
          <Campo label="Senha">{(id) => <input id={id} type="password" className="vx-input" style={{ minHeight: 44 }} autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} autoFocus />}</Campo>
          <button type="submit" className="vx-btn vx-btn-primary" style={{ minHeight: 44 }} disabled={ocupado || !senha}>{ocupado ? "Entrando…" : "Entrar e aceitar"}</button>
        </form>
      )}
      {!user && !convite.contaExiste && (
        <form onSubmit={cadastrar} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <Campo label="Nome completo">{(id) => <input id={id} className="vx-input" style={{ minHeight: 44 }} autoComplete="name" value={nome} onChange={(e) => setNome(e.target.value)} />}</Campo>
          <Campo label={`Crie uma senha (mínimo ${SENHA_MIN_EMPRESA} caracteres)`}>{(id) => <input id={id} type="password" className="vx-input" style={{ minHeight: 44 }} autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} />}</Campo>
          <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 12.5, minHeight: 44 }}>
            <input type="checkbox" checked={termos} onChange={(e) => setTermos(e.target.checked)} style={{ width: 20, height: 20, flex: "none" }} />
            <span>Li e aceito os <a href="/termos" target="_blank" rel="noopener noreferrer">termos de uso</a> e a <a href="/privacidade" target="_blank" rel="noopener noreferrer">política de privacidade</a>.</span>
          </label>
          <button type="submit" className="vx-btn vx-btn-primary" style={{ minHeight: 44 }} disabled={ocupado}>{ocupado ? "Criando acesso…" : "Criar acesso e entrar"}</button>
        </form>
      )}
    </Moldura>
  );
}

// ── Ambiente ────────────────────────────────────────────────────────────────
function Entrar({ onLogin }) {
  const [email, setEmail] = useState(""); const [senha, setSenha] = useState("");
  const [erro, setErro] = useState(""); const [ocupado, setOcupado] = useState(false);
  return (
    <Moldura>
      <h1 className="vx-disp" style={{ fontSize: 20, margin: 0 }}>Entrar na equipe</h1>
      {erro && <div className="vx-notice" role="alert">{erro}</div>}
      <form onSubmit={async (e) => { e.preventDefault(); setOcupado(true); const r = await onLogin(email, senha); setOcupado(false); if (!r?.ok) setErro(r?.error || "E-mail ou senha incorretos."); }}
        style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <Campo label="E-mail">{(id) => <input id={id} type="email" className="vx-input" style={{ minHeight: 44 }} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />}</Campo>
        <Campo label="Senha">{(id) => <input id={id} type="password" className="vx-input" style={{ minHeight: 44 }} autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} />}</Campo>
        <button type="submit" className="vx-btn vx-btn-primary" style={{ minHeight: 44 }} disabled={ocupado}>{ocupado ? "Entrando…" : "Entrar"}</button>
      </form>
    </Moldura>
  );
}

function Ambiente({ user, onLogout }) {
  const [vinculos, setVinculos] = useState(null);
  const [cid, setCid] = useState(() => new URLSearchParams(window.location.search).get("empresa") || "");
  const [eu, setEu] = useState(null);
  const [area, setArea] = useState("inicio");
  const [erro, setErro] = useState("");

  useEffect(() => {
    api("/equipe/vinculos").then((r) => {
      const l = Array.isArray(r) ? r : [];
      setVinculos(l);
      if (l.length && !l.some((v) => v.companyId === cid)) setCid(l[0].companyId);
    });
  }, []);
  useEffect(() => {
    if (!cid) return;
    setEu(null); setArea("inicio");
    api(`/equipe/${encodeURIComponent(cid)}/eu`).then((r) => { if (!r || r.error) setErro(r?.error || "Sem acesso."); else { setErro(""); setEu(r); } });
  }, [cid]);

  if (vinculos === null) return <Moldura><div className="vx-mut" role="status">Carregando…</div></Moldura>;
  if (!vinculos.length) {
    return (
      <Moldura>
        <h1 className="vx-disp" style={{ fontSize: 20, margin: 0 }}>Nenhuma equipe ativa</h1>
        <div className="vx-mut" style={{ fontSize: 13 }}>Esta conta não faz parte da equipe de nenhuma empresa no momento. Se você foi desligado ou o acesso foi revogado, fale com a empresa.</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {user.role !== "membro" && <button type="button" className="vx-btn" style={{ minHeight: 44 }} onClick={() => navegar("/", { manterQuery: false })}><ArrowLeft size={14} aria-hidden="true" /> Voltar ao meu painel</button>}
          <button type="button" className="vx-btn" style={{ minHeight: 44 }} onClick={onLogout}><LogOut size={14} aria-hidden="true" /> Sair</button>
        </div>
      </Moldura>
    );
  }

  const areas = ["inicio", ...(eu?.modulos || [])];
  const base = `/equipe/${encodeURIComponent(cid)}`;
  return (
    <div style={{ minHeight: "100dvh", background: "var(--bg)" }}>
      <header style={{ borderBottom: "1px solid var(--border)", background: "var(--surface-solid)", padding: "10px 16px" }}>
        <div style={{ maxWidth: 1100, margin: "0 auto", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <Building2 size={18} aria-hidden="true" style={{ color: "var(--brand)" }} />
          {vinculos.length > 1 ? (
            <>
              <label className="vx-sr" htmlFor="empresa-equipe">Empresa</label>
              <select id="empresa-equipe" className="vx-input" style={{ minHeight: 44, width: "auto" }} value={cid} onChange={(e) => setCid(e.target.value)}>
                {vinculos.map((v) => <option key={v.companyId} value={v.companyId}>{v.empresa}</option>)}
              </select>
            </>
          ) : <b style={{ fontSize: 15 }}>{vinculos[0].empresa}</b>}
          <span className="vx-mut" style={{ fontSize: 12.5, flex: 1, minWidth: 120 }}>{eu ? `${eu.name}${eu.jobTitle ? ` · ${eu.jobTitle}` : ""}` : ""}</span>
          {user.role !== "membro" && <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} onClick={() => navegar("/", { manterQuery: false })}><ArrowLeft size={14} aria-hidden="true" /> Meu painel</button>}
          <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} onClick={onLogout}><LogOut size={14} aria-hidden="true" /> Sair</button>
        </div>
      </header>
      <div style={{ maxWidth: 1100, margin: "0 auto", padding: 16 }}>
        {erro && <div className="vx-notice" role="alert">{erro}</div>}
        {eu && (
          <>
            <nav className="vx-tabs" aria-label="Áreas" style={{ marginBottom: 14 }}>
              {areas.map((k) => { const A = AREAS[k]; return <button key={k} type="button" className="vx-tab" data-on={area === k ? "1" : "0"} aria-current={area === k ? "page" : undefined} style={{ minHeight: 44 }} onClick={() => setArea(k)}><A.Icon size={14} aria-hidden="true" /> {A.label}</button>; })}
            </nav>
            {area === "inicio" && <Inicio eu={eu} irPara={setArea} />}
            {area === "tarefas" && <Tarefas base={base} eu={eu} />}
            {area === "metas" && <Metas base={base} />}
            {area === "fechamentos" && <Vendas base={base} />}
            {area === "calendario" && <Suspense fallback={<div className="vx-spinner" />}><CalendarioComercial companyId={cid} /></Suspense>}
            {area === "materiais" && <Materiais base={base} />}
            {area === "financeiro" && <Remuneracao base={base} />}
            {area === "instagram" && <Suspense fallback={<div className="vx-spinner" />}><RedesSociais papel="membro" empresaEquipe={cid} aviso={(t) => setErro(t)} /></Suspense>}
          </>
        )}
      </div>
    </div>
  );
}

function Inicio({ eu, irPara }) {
  const t = eu.tarefas || {};
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div>
        <h1 className="vx-disp" style={{ fontSize: 22, margin: 0 }}>Olá, {String(eu.name || "").split(" ")[0]}</h1>
        <div className="vx-mut" style={{ fontSize: 13 }}>{[eu.jobTitle, eu.teamName, eu.departmentName].filter(Boolean).join(" · ") || "Equipe interna"} · {eu.empresa}</div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
        {[["Pendentes", t.pendentes], ["Em andamento", t.emAndamento], ["Atrasadas", t.atrasadas], ["Concluídas", t.concluidas]].map(([l, v]) => (
          <div key={l} className="vx-stat" style={{ padding: "12px 14px" }}><div className="vx-tile-top">{l}</div><span className="vx-stat-val" style={{ fontSize: 22 }}>{v ?? 0}</span></div>
        ))}
      </div>
      {eu.modulos?.length ? (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {eu.modulos.map((k) => { const A = AREAS[k]; return <button key={k} type="button" className="vx-btn" style={{ minHeight: 44 }} onClick={() => irPara(k)}><A.Icon size={14} aria-hidden="true" /> {A.label}</button>; })}
        </div>
      ) : <div className="vx-notice">A empresa ainda não liberou nenhuma área para você.</div>}
    </div>
  );
}

function useLista(url) {
  const [lista, setLista] = useState(null);
  const carregar = useCallback(() => api(url).then((r) => setLista(r && !r.error ? r : [])), [url]);
  useEffect(() => { carregar(); }, [carregar]);
  return [lista, carregar];
}

function Tarefas({ base, eu }) {
  const [lista, carregar] = useLista(`${base}/tarefas`);
  const [msg, setMsg] = useState("");
  const mover = async (t, status) => {
    const r = await api(`${base}/tarefas/${t.id}/status`, { status });
    setMsg(!r || r.error ? r?.error || "Não foi possível atualizar." : "Tarefa atualizada.");
    carregar();
  };
  const marcar = async (t, i, feito) => { const r = await api(`${base}/tarefas/${t.id}/checklist`, { indice: i, feito }); if (r?.error) setMsg(r.error); carregar(); };
  const podeAprovar = (eu.permissions?.tarefas || []).some((a) => ["aprovar", "gerenciar"].includes(a));
  if (!lista) return <div className="vx-mut">Carregando…</div>;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {msg && <div className="vx-notice" role="status">{msg}</div>}
      {!lista.length && <div className="vx-mut">Nenhuma tarefa atribuída a você.</div>}
      {lista.map((t) => {
        const [rot, tom] = STATUS_TAREFA[t.status] || [t.status, "muted"];
        const atrasada = t.dueDate && t.dueDate < Date.now() && !["done", "cancelled"].includes(t.status);
        return (
          <article key={t.id} className="vx-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <b style={{ fontSize: 14 }}>{t.title}</b>
              <span style={{ display: "flex", gap: 6 }}><span className={`vx-badge vx-badge-${tom}`}>{rot}</span>{atrasada && <span className="vx-badge vx-badge-red">Atrasada</span>}</span>
            </div>
            <div className="vx-mut" style={{ fontSize: 12 }}>Prazo {data(t.dueDate)}{t.estimatedHours ? ` · ${t.estimatedHours}h estimadas` : ""}{t.responsaveis.length > 1 ? ` · com ${t.responsaveis.length - 1} colega(s)` : ""}</div>
            {t.description && <div style={{ fontSize: 13 }}>{t.description}</div>}
            {t.instructions && <details><summary style={{ cursor: "pointer", fontSize: 12.5, minHeight: 32 }}>Instruções</summary><div style={{ fontSize: 13, whiteSpace: "pre-wrap" }}>{t.instructions}</div></details>}
            {t.returnedReason && t.status === "in_progress" && <div className="vx-notice vx-notice-amber">Devolvida: {t.returnedReason}</div>}
            {t.checklist.length > 0 && (
              <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                {t.checklist.map((c, i) => (
                  <li key={i}>
                    <button type="button" className="vx-btn vx-btn-ghost" style={{ minHeight: 44, justifyContent: "flex-start", width: "100%" }} disabled={!t.minha || ["done", "awaiting_approval"].includes(t.status)} onClick={() => marcar(t, i, !c.done)} aria-pressed={!!c.done}>
                      {c.done ? <CheckCircle2 size={16} aria-hidden="true" style={{ color: "var(--brand)" }} /> : <Circle size={16} aria-hidden="true" />} <span style={{ textDecoration: c.done ? "line-through" : "none" }}>{c.text}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {t.minha && t.status === "pending" && <button type="button" className="vx-btn vx-btn-primary vx-btn-sm" style={{ minHeight: 44 }} onClick={() => mover(t, "in_progress")}><Play size={13} aria-hidden="true" /> Iniciar</button>}
              {t.minha && t.status === "in_progress" && (t.validationType === "self"
                ? <button type="button" className="vx-btn vx-btn-primary vx-btn-sm" style={{ minHeight: 44 }} onClick={() => mover(t, "done")}><CheckCircle2 size={13} aria-hidden="true" /> Concluir</button>
                : <button type="button" className="vx-btn vx-btn-primary vx-btn-sm" style={{ minHeight: 44 }} onClick={() => mover(t, "awaiting_approval")}><Send size={13} aria-hidden="true" /> Enviar para aprovação</button>)}
              {podeAprovar && t.status === "awaiting_approval" && <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} onClick={() => mover(t, "done")}>Aprovar</button>}
            </div>
          </article>
        );
      })}
    </div>
  );
}

function Metas({ base }) {
  const [lista] = useLista(`${base}/metas`);
  if (!lista) return <div className="vx-mut">Carregando…</div>;
  if (!lista.length) return <div className="vx-mut">Nenhuma meta para você no momento.</div>;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 10 }}>
      {lista.map((g) => {
        const pct = g.targetValue > 0 ? Math.min(100, Math.round((g.currentValue / g.targetValue) * 100)) : 0;
        const valor = (v) => (g.indicatorType === "sales_value" ? brl(v) : v);
        return (
          <div key={g.id} className="vx-card" style={{ padding: 14 }}>
            <b style={{ fontSize: 13.5 }}>{g.name}</b>
            <div className="vx-mut" style={{ fontSize: 12 }}>{{ individual: "Individual", team: "Equipe", department: "Departamento", company: "Empresa" }[g.scope] || g.scope} · até {data(g.endDate)}</div>
            <div className="vx-meter-track" style={{ marginTop: 10 }} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`Progresso de ${g.name}`}><div className="vx-meter-fill" style={{ width: `${pct}%` }} /></div>
            <div style={{ fontSize: 12.5, marginTop: 6 }}>{valor(g.currentValue)} de {valor(g.targetValue)} · {pct}%</div>
          </div>
        );
      })}
    </div>
  );
}

function Vendas({ base }) {
  const [lista] = useLista(`${base}/fechamentos`);
  if (!lista) return <div className="vx-mut">Carregando…</div>;
  if (!lista.length) return <div className="vx-mut">Nenhuma venda vinculada a você.</div>;
  return (
    <div className="vx-table-wrap">
      <table className="vx-table">
        <thead><tr><th>Pedido</th><th>Cliente</th><th style={{ textAlign: "right" }}>Valor</th><th>Data</th><th>Etapa</th><th>Situação</th><th style={{ textAlign: "right" }}>Minha comissão</th></tr></thead>
        <tbody>
          {lista.map((v) => (
            <tr key={v.id}>
              <td className="vx-mono">#{v.numero}</td><td>{v.clientName}</td><td className="vx-mono" style={{ textAlign: "right" }}>{brl(v.totalValue)}</td>
              <td>{data(v.closingDate)}</td><td>{v.stageName || "—"}</td>
              <td>{{ pending: "Registrada", confirmed: "Aprovada", cancelled: "Cancelada" }[v.validationStatus] || v.validationStatus}</td>
              <td className="vx-mono" style={{ textAlign: "right" }}>{v.minhaComissao ? `${brl(v.minhaComissao.valor)} · ${v.minhaComissao.status === "aprovada" ? "aprovada" : "prevista"}` : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Materiais({ base }) {
  const [lista] = useLista(`${base}/materiais`);
  const [msg, setMsg] = useState("");
  const baixar = async (m) => {
    const r = await fetch(`${API_URL}/api${base}/materiais/${m.id}/arquivo`, { credentials: "include" });
    if (!r.ok) { setMsg("Não foi possível baixar o arquivo."); return; }
    const url = URL.createObjectURL(await r.blob());
    const a = document.createElement("a"); a.href = url; a.download = m.nome; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };
  if (!lista) return <div className="vx-mut">Carregando…</div>;
  if (!lista.length) return <div className="vx-mut">A empresa ainda não publicou materiais.</div>;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {msg && <div className="vx-notice" role="alert">{msg}</div>}
      {lista.map((m) => (
        <div key={m.id} className="vx-card vx-row" style={{ padding: 12, justifyContent: "space-between", gap: 8 }}>
          <span style={{ minWidth: 0, fontSize: 13 }}>{m.categoria === "link" ? <Link2 size={14} aria-hidden="true" /> : <FileText size={14} aria-hidden="true" />} {m.nome}{m.descricao ? <span className="vx-mut"> · {m.descricao}</span> : null}</span>
          {m.url ? <a className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} href={m.url} target="_blank" rel="noopener noreferrer">Abrir</a>
            : m.arquivo ? <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} onClick={() => baixar(m)}><Download size={13} aria-hidden="true" /> Baixar</button> : null}
        </div>
      ))}
    </div>
  );
}

function Remuneracao({ base }) {
  const [r, setR] = useState(null);
  useEffect(() => { api(`${base}/remuneracao`).then((x) => setR(x && !x.error ? x : {})); }, [base]);
  if (!r) return <div className="vx-mut">Carregando…</div>;
  const MODELO = { fixo: "Remuneração fixa", comissionado: "Comissão por venda", tarefa: "Remuneração por tarefa", fixo_comissao: "Fixo + comissão", fixo_bonificacao: "Fixo + bonificação", personalizado: "Personalizado", nao_informado: "Não cadastrada" };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10 }}>
        <div className="vx-card" style={{ padding: 12 }}><div className="vx-label">Modelo</div><b>{MODELO[r.modelo] || "—"}</b></div>
        {r.salario != null && <div className="vx-card" style={{ padding: 12 }}><div className="vx-label">Salário mensal</div><b className="vx-mono">{brl(r.salario)}</b></div>}
        {r.comissaoPercentual != null && <div className="vx-card" style={{ padding: 12 }}><div className="vx-label">Comissão</div><b>{r.comissaoPercentual}%</b></div>}
        {r.valorPorTarefa != null && <div className="vx-card" style={{ padding: 12 }}><div className="vx-label">Por tarefa</div><b className="vx-mono">{brl(r.valorPorTarefa)}</b></div>}
        {r.bonificacao != null && <div className="vx-card" style={{ padding: 12 }}><div className="vx-label">Bonificação</div><b className="vx-mono">{brl(r.bonificacao)}</b></div>}
        <div className="vx-card" style={{ padding: 12 }}><div className="vx-label">Variável do mês</div><b className="vx-mono">{brl((r.variavelMes?.comissoes || 0) + (r.variavelMes?.porTarefa || 0))}</b></div>
      </div>
      {r.regras && <div style={{ fontSize: 13 }}><div className="vx-label">Regras</div>{r.regras}</div>}
      <div className="vx-mut" style={{ fontSize: 11.5 }}>Valores informativos. O pagamento segue o processo da empresa.</div>
      {r.comissoes?.length > 0 && (
        <div className="vx-table-wrap">
          <table className="vx-table">
            <thead><tr><th>Venda</th><th>Cliente</th><th>Data</th><th style={{ textAlign: "right" }}>Comissão</th><th>Situação</th></tr></thead>
            <tbody>{r.comissoes.map((c) => <tr key={c.numero}><td className="vx-mono">#{c.numero}</td><td>{c.clientName}</td><td>{data(c.closingDate)}</td><td className="vx-mono" style={{ textAlign: "right" }}>{brl(c.valor)}</td><td>{c.status === "aprovada" ? "Aprovada" : c.aprovada ? "Prevista" : "Venda a aprovar"}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function EquipeApp({ user, onLogin, onLogout, onEntrou }) {
  const convite = window.location.pathname.replace(/\/+$/, "").toLowerCase() === "/equipe/convite";
  if (convite) return <AceitarConvite user={user} onLogin={onLogin} onLogout={onLogout} onEntrou={onEntrou} />;
  if (!user) return <Entrar onLogin={onLogin} />;
  return <Ambiente user={user} onLogout={onLogout} />;
}
