// Atendimentos → Redes sociais: Instagram Direct, Messenger e comentários, no
// painel da empresa, do profissional e do colaborador interno (com ?empresa=).
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Instagram, Facebook, Search, Send, Paperclip, Sparkles, Zap, X, Check, CheckCheck, Reply, RefreshCw, Unplug, Plus, PanelRightOpen,
  PanelRightClose, ArrowLeft, UserPlus, Link2, Target, CalendarPlus, ListChecks, FileText, ReceiptText, BadgeDollarSign, Shuffle,
  MessageCircle, ShieldCheck, TriangleAlert, Tag, StickyNote, Trash2, ExternalLink, Lock, Loader2, Users, CircleCheck, RotateCcw,
} from "lucide-react";
import { api, apiPatch, apiDelete, API_URL } from "../../../lib/api.js";

// ── Utilidades ──────────────────────────────────────────────────────────────
const hora = (ts) => {
  if (!ts) return "";
  const d = new Date(ts), hoje = new Date();
  return d.toDateString() === hoje.toDateString() ? d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
};
const dataHora = (ts) => (ts ? new Date(ts).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");
const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const iniciais = (n) => String(n || "?").replace(/^@/, "").trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("") || "?";
const lerPref = (k, p) => { try { return localStorage.getItem(k) || p; } catch { return p; } };
const gravarPref = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sem armazenamento */ } };

const CANAL = {
  instagram: { nome: "Instagram", Icon: Instagram, cor: "var(--orange)" },
  messenger: { nome: "Messenger", Icon: Facebook, cor: "var(--brand)" },
};
const SITUACOES = [
  { key: "", label: "Todas" }, { key: "nao_lidas", label: "Não lidas" }, { key: "aguardando", label: "Aguardando resposta" },
  { key: "em_atendimento", label: "Em atendimento" }, { key: "finalizadas", label: "Finalizadas" },
];
const ATENDIMENTO = { aberta: ["Aberta", "muted"], em_atendimento: ["Em atendimento", "indigo"], finalizada: ["Finalizada", "brand"] };
const ETAPAS_LEAD = [["novo", "Novo"], ["contato", "Em contato"], ["qualificado", "Qualificado"], ["proposta", "Proposta"], ["negociacao", "Negociação"], ["ganho", "Ganho"], ["perdido", "Perdido"]];
const PERMISSOES = {
  instagram: [["instagram_business_basic", "Perfil e conta"], ["instagram_business_manage_messages", "Mensagens do Direct"], ["instagram_business_manage_comments", "Comentários"]],
  messenger: [["pages_show_list", "Listar Páginas"], ["pages_messaging", "Mensagens do Messenger"], ["pages_manage_metadata", "Receber avisos (webhook)"], ["pages_read_engagement", "Ler publicações"], ["pages_manage_engagement", "Responder comentários"], ["pages_read_user_content", "Ler comentários"]],
};
const HIST_LEAD = { nota: "Anotação", etapa: "Mudança de etapa", ligacao: "Ligação", reuniao: "Reunião", venda: "Venda", contato: "Contato" };

function Avatar({ nome, foto, canal, tamanho = 40 }) {
  const C = CANAL[canal];
  return (
    <span style={{ position: "relative", flex: "none", width: tamanho, height: tamanho }}>
      {foto
        ? <img src={foto} alt="" referrerPolicy="no-referrer" style={{ width: tamanho, height: tamanho, borderRadius: "50%", objectFit: "cover", background: "var(--surface-2)" }} onError={(e) => { e.currentTarget.style.display = "none"; }} />
        : <span aria-hidden="true" style={{ width: tamanho, height: tamanho, borderRadius: "50%", background: "var(--brand-100)", color: "var(--brand)", display: "inline-flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: tamanho * 0.36 }}>{iniciais(nome)}</span>}
      {C && <span aria-label={C.nome} style={{ position: "absolute", right: -2, bottom: -2, width: 16, height: 16, borderRadius: "50%", background: "var(--surface-solid)", display: "inline-flex", alignItems: "center", justifyContent: "center", boxShadow: "0 0 0 1px var(--border)" }}><C.Icon size={10} style={{ color: C.cor }} /></span>}
    </span>
  );
}
function Badge({ par }) { const [l, t] = par || ["—", "muted"]; return <span className={`vx-badge vx-badge-${t}`} style={{ whiteSpace: "nowrap" }}>{l}</span>; }
function Modal({ titulo, onFechar, children, rodape, largura = 520 }) {
  const id = useId();
  useEffect(() => { const esc = (e) => { if (e.key === "Escape") onFechar(); }; window.addEventListener("keydown", esc); return () => window.removeEventListener("keydown", esc); }, [onFechar]);
  return (
    <div className="vx-overlay" onClick={(e) => { if (e.target === e.currentTarget) onFechar(); }}>
      <div className="vx-sheet" role="dialog" aria-modal="true" aria-labelledby={id} style={{ maxWidth: largura, display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <h2 id={id} className="vx-disp" style={{ margin: 0, fontSize: 18 }}>{titulo}</h2>
          <button type="button" className="vx-btn vx-btn-ghost" style={{ minWidth: 44, minHeight: 44 }} onClick={onFechar} aria-label="Fechar"><X size={18} /></button>
        </div>
        {children}
        {rodape && <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>{rodape}</div>}
      </div>
    </div>
  );
}
function Campo({ label, children }) { const id = useId(); return <div><label className="vx-label" htmlFor={id}>{label}</label>{children(id)}</div>; }
function Falha({ texto, onTentar }) {
  return (
    <div className="vx-notice" role="alert" style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", margin: 12 }}>
      <TriangleAlert size={16} aria-hidden="true" style={{ color: "var(--red)" }} />
      <span style={{ flex: 1, minWidth: 180 }}>{texto}</span>
      <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} onClick={onTentar}><RotateCcw size={14} aria-hidden="true" /> Tentar novamente</button>
    </div>
  );
}

// ── Página ──────────────────────────────────────────────────────────────────
export default function RedesSociais({ aviso, papel = "empresa", empresaEquipe = "", time = [], campanhas = [], onGerarPedido, onIr }) {
  // Colaborador interno fala com as rotas no contexto da empresa.
  const q = useCallback((caminho) => (empresaEquipe ? `${caminho}${caminho.includes("?") ? "&" : "?"}empresa=${encodeURIComponent(empresaEquipe)}` : caminho), [empresaEquipe]);
  const [aba, setAba] = useState(() => lerPref("rycs:redes:aba", "mensagens"));
  const [info, setInfo] = useState(null);
  const [erroInfo, setErroInfo] = useState("");
  const [pendente, setPendente] = useState(null);

  const carregarInfo = useCallback(async () => {
    setErroInfo("");
    const r = await api(q("/canais"));
    if (!r || r.error) { setErroInfo(r?.error || "Sem conexão com o servidor. Verifique sua internet."); return; }
    setInfo(r);
  }, [q]);
  useEffect(() => { carregarInfo(); }, [carregarInfo]);
  useEffect(() => { gravarPref("rycs:redes:aba", aba); }, [aba]);

  // Volta do login da Meta (o painel guarda o retorno antes de limpar a URL).
  useEffect(() => {
    let r = null;
    try { r = JSON.parse(sessionStorage.getItem("rycs:retorno-redes") || "null"); sessionStorage.removeItem("rycs:retorno-redes"); } catch { /* sem armazenamento */ }
    if (!r) return;
    setAba("contas");
    if (r.messenger === "escolher" && r.pendente) { setPendente(r.pendente); return; }
    const nome = r.instagram ? "Instagram" : "Facebook";
    const res = r.instagram || r.messenger;
    const avisos = { conectado: `${nome} conectado.`, cancelado: `Conexão com o ${nome} cancelada.`, sessao: "A sessão de conexão expirou. Tente de novo.", em_uso: "Esta conta já está conectada em outra conta da RYCS." };
    aviso?.(avisos[res] || `Não foi possível conectar o ${nome}. Tente de novo.`);
  }, []);

  const contas = (info?.conexoes || []).filter((c) => ["instagram", "messenger"].includes(c.canal));
  const membro = info?.contexto?.tipo === "membro";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, minHeight: 0 }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 10, flexWrap: "wrap" }}>
        <div>
          <h1 className="vx-disp" style={{ margin: 0, fontSize: 24 }}>Redes sociais</h1>
          <div className="vx-mut" style={{ fontSize: 13 }}>Directs do Instagram, Messenger e comentários em um só lugar.</div>
        </div>
        <div className="vx-seg" role="tablist" aria-label="Seções">
          {[["mensagens", "Mensagens"], ["comentarios", "Comentários"], ...(membro ? [] : [["contas", `Contas conectadas${contas.length ? ` (${contas.length})` : ""}`]])].map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={aba === k} data-on={aba === k ? "1" : "0"} style={{ minHeight: 40 }} onClick={() => setAba(k)}>{l}</button>
          ))}
        </div>
      </header>

      {erroInfo && <Falha texto={`Não foi possível carregar as redes sociais. ${erroInfo}`} onTentar={carregarInfo} />}
      {!info && !erroInfo && <div className="vx-mut" role="status" style={{ padding: 20 }}><Loader2 size={14} aria-hidden="true" style={{ animation: "vxGiro 1s linear infinite" }} /> Carregando…</div>}
      <style>{"@keyframes vxGiro{to{transform:rotate(360deg)}}"}</style>

      {info && (aba === "mensagens" || aba === "comentarios") && (
        <Atendimento key={aba} tipo={aba === "comentarios" ? "comentario" : "direta"} info={info} q={q} papel={papel} contas={contas} aviso={aviso}
          campanhas={campanhas} time={time} onGerarPedido={onGerarPedido} onIr={onIr} irParaContas={() => setAba("contas")} />
      )}
      {info && aba === "contas" && !membro && <Contas info={info} papel={papel} time={time} aviso={aviso} recarregar={carregarInfo} />}
      {pendente && <EscolherPaginas id={pendente} aviso={aviso} onFechar={() => { setPendente(null); carregarInfo(); }} />}
    </div>
  );
}

// ── Contas conectadas ───────────────────────────────────────────────────────
function Contas({ info, papel, time, aviso, recarregar }) {
  const [conectando, setConectando] = useState(null);
  const contas = info.conexoes.filter((c) => ["instagram", "messenger"].includes(c.canal));
  const blocos = [
    { canal: "instagram", titulo: "Instagram", desc: "Directs e comentários de contas profissionais do Instagram.", configurada: info.instagram?.configurada },
    { canal: "messenger", titulo: "Facebook", desc: "Messenger e comentários das suas Páginas do Facebook.", configurada: info.messenger?.configurada },
  ];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 10 }}>
        {blocos.map((b) => {
          const C = CANAL[b.canal];
          const n = contas.filter((c) => c.canal === b.canal).length;
          return (
            <section key={b.canal} className="vx-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }} aria-labelledby={`bloco-${b.canal}`}>
              <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                <span className="vx-icon-box" aria-hidden="true"><C.Icon size={20} style={{ color: C.cor }} /></span>
                <div style={{ flex: 1 }}>
                  <h2 id={`bloco-${b.canal}`} style={{ margin: 0, fontSize: 15 }}>{b.titulo}</h2>
                  <div className="vx-mut" style={{ fontSize: 12 }}>{n ? `${n} conta(s) conectada(s)` : "Nenhuma conta conectada"}</div>
                </div>
              </div>
              <div className="vx-mut" style={{ fontSize: 12.5 }}>{b.desc} Conexão oficial pela Meta, com o seu login.</div>
              {b.configurada
                ? <button type="button" className="vx-btn vx-btn-primary" style={{ minHeight: 44 }} onClick={() => setConectando(b.canal)}><Plus size={15} aria-hidden="true" /> {n ? "Conectar outra conta" : `Conectar ${b.titulo}`}</button>
                : <div className="vx-notice" role="status" style={{ fontSize: 12.5 }}>A RYCS está concluindo a liberação desta integração junto à Meta. Assim que estiver ativa, o botão de conexão aparece aqui.</div>}
            </section>
          );
        })}
      </div>

      <section aria-labelledby="lista-contas">
        <h2 id="lista-contas" className="vx-ph-title" style={{ margin: "4px 0 8px" }}>Suas contas</h2>
        {!contas.length && <div className="vx-card vx-mut" style={{ padding: 16, fontSize: 13 }}>Nenhuma conta conectada ainda. Conecte o Instagram ou o Facebook acima para começar a atender por aqui.</div>}
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {contas.map((c) => <CartaoConta key={c.id} conta={c} papel={papel} time={time} aviso={aviso} recarregar={recarregar} />)}
        </div>
      </section>

      {papel === "vendedor" && info.autorizadas?.length > 0 && (
        <section aria-labelledby="contas-empresas">
          <h2 id="contas-empresas" className="vx-ph-title" style={{ margin: "4px 0 8px" }}>Contas de empresas que você atende</h2>
          {info.autorizadas.map((a) => { const C = CANAL[a.canal]; return (
            <div key={a.id} className="vx-card" style={{ padding: 12, display: "flex", gap: 10, alignItems: "center", marginBottom: 6 }}>
              {C && <C.Icon size={16} aria-hidden="true" style={{ color: C.cor }} />}<span style={{ flex: 1, fontSize: 13 }}><b>{a.nome}</b> · {a.empresa}</span>
              <span className="vx-mut" style={{ fontSize: 12 }}>Você vê as conversas que a empresa atribuir a você.</span>
            </div>
          ); })}
        </section>
      )}

      {conectando && <Conectar canal={conectando} papel={papel} empresas={info.empresas || []} aviso={aviso} onFechar={() => setConectando(null)} />}
    </div>
  );
}

function CartaoConta({ conta: c, papel, time, aviso, recarregar }) {
  const [ocupado, setOcupado] = useState("");
  const [autorizando, setAutorizando] = useState(false);
  const C = CANAL[c.canal];
  const necessarias = PERMISSOES[c.canal] || [];
  const concedidas = c.permissoes || null;
  const faltando = concedidas ? necessarias.filter(([k]) => !concedidas.includes(k)) : [];
  const status = c.status === "ativa" ? ["Conectada", "brand"] : c.status === "expirada" ? ["Acesso expirado", "red"] : ["Com problema", "amber"];
  const acao = async (nome, fn, ok) => {
    setOcupado(nome);
    const r = await fn();
    setOcupado("");
    if (!r || r.error) { aviso?.(r?.error || "Não foi possível concluir."); return; }
    aviso?.(typeof ok === "function" ? ok(r) : ok);
    recarregar();
  };
  return (
    <article className="vx-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <Avatar nome={c.nome} foto={c.foto} canal={c.canal} tamanho={42} />
        <div style={{ flex: 1, minWidth: 160 }}>
          <b style={{ fontSize: 14 }}>{c.canal === "instagram" ? `@${c.nome}` : c.nome}</b>
          <div className="vx-mut" style={{ fontSize: 12 }}>{C?.nome}{c.instagramVinculado ? ` · Instagram vinculado: @${c.instagramVinculado}` : ""}{c.ultimoEventoEm ? ` · última atividade ${dataHora(c.ultimoEventoEm)}` : ""}</div>
        </div>
        <Badge par={status} />
      </div>
      {c.ultimoErro && <div className="vx-notice vx-notice-amber" style={{ fontSize: 12.5 }}>{c.ultimoErro}</div>}
      {c.tokenExpiraEm && <div className="vx-mut" style={{ fontSize: 12 }}>Acesso válido até {new Date(c.tokenExpiraEm).toLocaleDateString("pt-BR")} (a RYCS renova sozinha antes de vencer).</div>}
      <details>
        <summary style={{ cursor: "pointer", fontSize: 12.5, minHeight: 32 }}>Permissões {concedidas ? (faltando.length ? `· faltam ${faltando.length}` : "· todas concedidas") : ""}</summary>
        <ul style={{ listStyle: "none", margin: "6px 0 0", padding: 0, display: "flex", flexDirection: "column", gap: 4 }}>
          {necessarias.map(([k, l]) => {
            const ok = concedidas ? concedidas.includes(k) : null;
            return <li key={k} style={{ fontSize: 12.5, display: "flex", gap: 6, alignItems: "center" }}>
              {ok === null ? <ShieldCheck size={13} aria-hidden="true" style={{ color: "var(--muted)" }} /> : ok ? <CircleCheck size={13} aria-hidden="true" style={{ color: "var(--green)" }} /> : <TriangleAlert size={13} aria-hidden="true" style={{ color: "var(--amber)" }} />}
              {l} <span className="vx-mut" style={{ fontSize: 11 }}>({k}){ok === false ? " — não concedida: reconecte e autorize" : ""}</span>
            </li>;
          })}
        </ul>
      </details>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} disabled={!!ocupado || c.status !== "ativa"} onClick={() => acao("sync", () => api(`/canais/conexoes/${c.id}/sincronizar`, {}), (r) => (r.novas ? `${r.novas} mensagem(ns) nova(s) sincronizada(s).` : "Tudo em dia: nada novo disponível pela API."))}>
          <RefreshCw size={13} aria-hidden="true" /> {ocupado === "sync" ? "Sincronizando…" : "Sincronizar"}</button>
        <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} disabled={!!ocupado} onClick={() => acao("verificar", () => api(`/canais/conexoes/${c.id}/verificar`, {}), (r) => (r.ok ? "Conexão funcionando." : `Problema na conexão: ${r.erro}`))}>
          <ShieldCheck size={13} aria-hidden="true" /> Verificar conexão</button>
        <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} disabled={!!ocupado} onClick={async () => {
          const r = await api(`/canais/${c.canal}/iniciar`, { consentimento: true, companyId: c.companyId });
          if (r?.url) window.location.href = r.url; else aviso?.(r?.error || "Não foi possível abrir o login da Meta.");
        }}><RotateCcw size={13} aria-hidden="true" /> Reconectar</button>
        {papel === "empresa" && !c.sellerId && <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} onClick={() => setAutorizando(true)}><Users size={13} aria-hidden="true" /> Profissionais autorizados ({c.autorizados?.length || 0})</button>}
        <button type="button" className="vx-btn vx-btn-sm vx-btn-ghost" style={{ minHeight: 44, color: "var(--red)" }} disabled={!!ocupado} onClick={() => {
          if (!window.confirm(`Desconectar ${c.nome}? Novas mensagens deixam de chegar. O histórico já guardado continua disponível e volta a crescer se você reconectar.`)) return;
          acao("desconectar", () => apiDelete(`/canais/conexoes/${c.id}`, {}), "Conta desconectada. O histórico foi preservado.");
        }}><Unplug size={13} aria-hidden="true" /> Desconectar</button>
      </div>
      {autorizando && <Autorizar conta={c} time={time} aviso={aviso} onFechar={() => { setAutorizando(false); recarregar(); }} />}
    </article>
  );
}

function Autorizar({ conta, time, aviso, onFechar }) {
  const [sel, setSel] = useState(() => new Set((conta.autorizados || []).map((a) => String(a.id))));
  const [salvando, setSalvando] = useState(false);
  return (
    <Modal titulo={`Quem pode atender ${conta.nome}`} onFechar={onFechar}
      rodape={<><button type="button" className="vx-btn" style={{ minHeight: 44 }} onClick={onFechar}>Cancelar</button>
        <button type="button" className="vx-btn vx-btn-primary" style={{ minHeight: 44 }} disabled={salvando} onClick={async () => {
          setSalvando(true);
          const r = await apiPatch(`/canais/conexoes/${conta.id}`, { autorizados: [...sel] });
          setSalvando(false);
          if (!r || r.error) { aviso?.(r?.error || "Não foi possível salvar."); return; }
          aviso?.("Autorizações salvas."); onFechar();
        }}>Salvar</button></>}>
      <div className="vx-mut" style={{ fontSize: 12.5 }}>Profissionais RYCS aprovados na sua empresa. O autorizado vê somente as conversas que você atribuir a ele. Colaboradores internos recebem acesso pelo Meu time (permissão “Instagram e Facebook”).</div>
      {!time.length && <div className="vx-mut" style={{ fontSize: 13 }}>Nenhum profissional aprovado ainda.</div>}
      {time.map((s) => (
        <label key={s.id} style={{ display: "flex", gap: 8, alignItems: "center", minHeight: 44, fontSize: 13 }}>
          <input type="checkbox" style={{ width: 20, height: 20 }} checked={sel.has(String(s.id))} onChange={(e) => setSel((x) => { const n = new Set(x); if (e.target.checked) n.add(String(s.id)); else n.delete(String(s.id)); return n; })} />
          {s.nome}
        </label>
      ))}
    </Modal>
  );
}

function Conectar({ canal, papel, empresas, aviso, onFechar }) {
  const [aceite, setAceite] = useState(false);
  const [empresa, setEmpresa] = useState(empresas[0]?.id || "");
  const [ocupado, setOcupado] = useState(false);
  const nome = canal === "instagram" ? "Instagram" : "Facebook";
  return (
    <Modal titulo={`Conectar ${nome}`} onFechar={onFechar}
      rodape={<><button type="button" className="vx-btn" style={{ minHeight: 44 }} onClick={onFechar}>Cancelar</button>
        <button type="button" className="vx-btn vx-btn-primary" style={{ minHeight: 44 }} disabled={!aceite || ocupado || (papel === "vendedor" && !empresa)} onClick={async () => {
          setOcupado(true);
          const r = await api(`/canais/${canal}/iniciar`, { consentimento: true, companyId: papel === "vendedor" ? empresa : undefined });
          if (r?.url) { window.location.href = r.url; return; }
          setOcupado(false); aviso?.(r?.error || "Não foi possível abrir o login da Meta.");
        }}>{ocupado ? "Abrindo a Meta…" : `Continuar no ${nome}`}</button></>}>
      <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, display: "flex", flexDirection: "column", gap: 4 }}>
        <li>Você entra com o seu login {canal === "instagram" ? "do Instagram (conta profissional)" : "do Facebook e escolhe quais Páginas autorizar"}.</li>
        <li>A RYCS recebe as novas mensagens e comentários pelos avisos oficiais da Meta e guarda o histórico recebido.</li>
        <li>Conversas antigas só aparecem quando a Meta as disponibiliza pela API (em geral, as mais recentes).</li>
        <li>Pela regra da Meta, mensagens livres só podem ser enviadas até 24 h depois da última mensagem do cliente.</li>
      </ul>
      {papel === "vendedor" && (
        <Campo label="Empresa em que você vai usar esta conta">{(id) => (
          <select id={id} className="vx-input" style={{ minHeight: 44 }} value={empresa} onChange={(e) => setEmpresa(e.target.value)}>
            {!empresas.length && <option value="">Nenhuma empresa aprovou você ainda</option>}
            {empresas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
          </select>
        )}</Campo>
      )}
      {papel === "vendedor" && <div className="vx-mut" style={{ fontSize: 12 }}>A conta é sua: as conversas ficam visíveis só para você. A empresa vê apenas as que você ligar a um lead dela.</div>}
      <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 13, minHeight: 44 }}>
        <input type="checkbox" style={{ width: 20, height: 20, flex: "none" }} checked={aceite} onChange={(e) => setAceite(e.target.checked)} />
        Entendo que as conversas desta conta serão armazenadas na RYCS para atendimento e auditoria comercial.
      </label>
    </Modal>
  );
}

function EscolherPaginas({ id, aviso, onFechar }) {
  const [p, setP] = useState(null);
  const [erro, setErro] = useState("");
  const [sel, setSel] = useState(new Set());
  const [salvando, setSalvando] = useState(false);
  useEffect(() => { api(`/canais/messenger/pendente/${encodeURIComponent(id)}`).then((r) => { if (!r || r.error) setErro(r?.error || "Não foi possível carregar as Páginas."); else { setP(r); setSel(new Set(r.paginas.filter((x) => x.podeAtender && !x.conectada).map((x) => x.id))); } }); }, [id]);
  return (
    <Modal titulo="Escolha as Páginas do Facebook" onFechar={onFechar} largura={560}
      rodape={p && <><button type="button" className="vx-btn" style={{ minHeight: 44 }} onClick={onFechar}>Cancelar</button>
        <button type="button" className="vx-btn vx-btn-primary" style={{ minHeight: 44 }} disabled={!sel.size || salvando} onClick={async () => {
          setSalvando(true);
          const r = await api(`/canais/messenger/pendente/${encodeURIComponent(id)}`, { paginas: [...sel] });
          setSalvando(false);
          if (!r || r.error) { aviso?.(r?.error || "Não foi possível conectar."); return; }
          aviso?.(r.falhas?.length ? `${r.conectadas} Página(s) conectada(s). Falhou: ${r.falhas.map((f) => `${f.pagina} (${f.erro})`).join("; ")}` : `${r.conectadas} Página(s) conectada(s).`);
          onFechar();
        }}>{salvando ? "Conectando…" : `Conectar ${sel.size} Página(s)`}</button></>}>
      {erro && <div className="vx-notice" role="alert">{erro}</div>}
      {!p && !erro && <div className="vx-mut">Carregando Páginas…</div>}
      {p?.faltando?.length > 0 && <div className="vx-notice vx-notice-amber" style={{ fontSize: 12.5 }}>Permissões não concedidas: {p.faltando.join(", ")}. Algumas funções podem não funcionar; reconecte e autorize todas para atendimento completo.</div>}
      {p && !p.paginas.length && <div className="vx-mut">Sua conta não administra nenhuma Página, ou nenhuma foi autorizada no login.</div>}
      {p?.paginas.map((pg) => (
        <label key={pg.id} style={{ display: "flex", gap: 10, alignItems: "center", minHeight: 48, fontSize: 13, opacity: pg.podeAtender ? 1 : 0.6 }}>
          <input type="checkbox" style={{ width: 20, height: 20 }} disabled={!pg.podeAtender} checked={sel.has(pg.id)} onChange={(e) => setSel((x) => { const n = new Set(x); if (e.target.checked) n.add(pg.id); else n.delete(pg.id); return n; })} />
          <Avatar nome={pg.nome} foto={pg.foto} canal="messenger" tamanho={32} />
          <span style={{ flex: 1 }}><b>{pg.nome}</b>{pg.instagram ? <span className="vx-mut"> · Instagram @{pg.instagram}</span> : null}
            {!pg.podeAtender && <div className="vx-mut" style={{ fontSize: 11.5 }}>Sua função nesta Página não permite responder mensagens.</div>}
            {pg.conectada && <div className="vx-mut" style={{ fontSize: 11.5 }}>Já conectada — selecionar reconecta.</div>}</span>
        </label>
      ))}
    </Modal>
  );
}

// ── Atendimento (três colunas) ──────────────────────────────────────────────
function Atendimento({ tipo, info, q, papel, contas, aviso, campanhas, time, onGerarPedido, onIr, irParaContas }) {
  const [canal, setCanal] = useState("");
  const [conta, setConta] = useState("");
  const [busca, setBusca] = useState("");
  const [buscaAtrasada, setBuscaAtrasada] = useState("");
  const [situacao, setSituacao] = useState("");
  const [responsavel, setResponsavel] = useState("");
  const [lista, setLista] = useState(null);
  const [erro, setErro] = useState("");
  const [aberta, setAberta] = useState("");
  const [painel, setPainel] = useState(() => lerPref("rycs:redes:painel", "1") === "1");
  const [estreito, setEstreito] = useState(() => window.matchMedia("(max-width: 1023px)").matches);
  const distribui = (papel === "empresa" && info.contexto?.tipo !== "membro") || info.contexto?.gerenciar;

  useEffect(() => { const mq = window.matchMedia("(max-width: 1023px)"); const f = () => setEstreito(mq.matches); mq.addEventListener("change", f); return () => mq.removeEventListener("change", f); }, []);
  useEffect(() => { gravarPref("rycs:redes:painel", painel ? "1" : "0"); }, [painel]);
  useEffect(() => { const t = setTimeout(() => setBuscaAtrasada(busca), 300); return () => clearTimeout(t); }, [busca]);

  const carregar = useCallback(async () => {
    const p = new URLSearchParams({ canal: canal || "instagram,messenger", tipo });
    if (conta) p.set("conexaoId", conta);
    if (buscaAtrasada.trim()) p.set("busca", buscaAtrasada.trim());
    if (situacao) p.set("situacao", situacao);
    if (responsavel) p.set("responsavel", responsavel);
    const r = await api(q(`/canais/conversas?${p}`));
    if (!r || r.error || !Array.isArray(r.conversas)) { setErro(r?.error || "Sem conexão com o servidor."); return; }
    setErro(""); setLista(r.conversas);
  }, [canal, conta, buscaAtrasada, situacao, responsavel, tipo, q]);
  useEffect(() => { carregar(); }, [carregar]);
  // Novas mensagens chegam por webhook: a lista se atualiza sozinha.
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) carregar(); }, 15000); return () => clearInterval(t); }, [carregar]);

  const responsaveis = useMemo(() => {
    const m = new Map();
    for (const c of lista || []) if (c.responsavel) m.set(`${c.responsavel.tipo}:${c.responsavel.id}`, c.responsavel.nome);
    return [...m.entries()];
  }, [lista]);

  const semContas = !contas.length;
  const mostrarLista = !estreito || !aberta;
  const mostrarConversa = !estreito || !!aberta;

  return (
    <div className="vx-card" style={{ padding: 0, display: "grid", gridTemplateColumns: estreito ? "1fr" : `minmax(280px, 340px) minmax(0, 1fr)${painel && aberta ? " minmax(260px, 320px)" : ""}`, height: estreito ? "calc(100dvh - 290px)" : "calc(100dvh - 210px)", minHeight: estreito ? 400 : 520, overflow: "hidden" }}>
      {mostrarLista && (
        <aside aria-label="Conversas" style={{ borderRight: estreito ? 0 : "1px solid var(--border)", display: "flex", flexDirection: "column", minHeight: 0 }}>
          <div style={{ padding: 10, display: "flex", flexDirection: "column", gap: 8, borderBottom: "1px solid var(--border)" }}>
            <div style={{ display: "flex", gap: 6 }}>
              <label className="vx-sr" htmlFor={`conta-${tipo}`}>Conta conectada</label>
              <select id={`conta-${tipo}`} className="vx-input" style={{ minHeight: 40, fontSize: 12.5 }} value={conta} onChange={(e) => setConta(e.target.value)}>
                <option value="">Todas as contas</option>
                {contas.map((c) => <option key={c.id} value={c.id}>{c.canal === "instagram" ? `@${c.nome}` : c.nome} ({CANAL[c.canal]?.nome})</option>)}
              </select>
            </div>
            <div className="vx-seg" role="group" aria-label="Rede social" style={{ alignSelf: "flex-start" }}>
              {[["", "Todos"], ["instagram", "Instagram"], ["messenger", "Messenger"]].map(([k, l]) => <button key={k} type="button" data-on={canal === k ? "1" : "0"} aria-pressed={canal === k} style={{ minHeight: 36 }} onClick={() => setCanal(k)}>{l}</button>)}
            </div>
            <div style={{ position: "relative" }}>
              <label className="vx-sr" htmlFor={`busca-${tipo}`}>Buscar conversa</label>
              <Search size={14} aria-hidden="true" style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--muted)" }} />
              <input id={`busca-${tipo}`} className="vx-input" style={{ paddingLeft: 30, minHeight: 40 }} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome, @usuário ou lead" />
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <label className="vx-sr" htmlFor={`sit-${tipo}`}>Situação</label>
              <select id={`sit-${tipo}`} className="vx-input" style={{ minHeight: 40, fontSize: 12.5 }} value={situacao} onChange={(e) => setSituacao(e.target.value)}>
                {SITUACOES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
              {distribui && (
                <>
                  <label className="vx-sr" htmlFor={`resp-${tipo}`}>Responsável</label>
                  <select id={`resp-${tipo}`} className="vx-input" style={{ minHeight: 40, fontSize: 12.5 }} value={responsavel} onChange={(e) => setResponsavel(e.target.value)}>
                    <option value="">Todos os responsáveis</option><option value="nenhum">Sem responsável</option>
                    {responsaveis.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
                  </select>
                </>
              )}
            </div>
          </div>
          <div style={{ flex: 1, overflowY: "auto" }}>
            {erro && <Falha texto={erro} onTentar={carregar} />}
            {!lista && !erro && <div className="vx-mut" role="status" style={{ padding: 16, fontSize: 13 }}>Carregando conversas…</div>}
            {lista && !lista.length && (
              <div style={{ padding: 18, textAlign: "center", display: "flex", flexDirection: "column", gap: 8, alignItems: "center" }}>
                <MessageCircle size={26} aria-hidden="true" style={{ color: "var(--muted-2)" }} />
                <div style={{ fontSize: 13, fontWeight: 600 }}>{semContas ? "Nenhuma conta conectada" : tipo === "comentario" ? "Nenhum comentário por aqui" : "Nenhuma conversa por aqui"}</div>
                <div className="vx-mut" style={{ fontSize: 12 }}>{semContas ? (info.contexto?.tipo === "membro" ? "A empresa ainda não conectou o Instagram ou o Facebook." : "Conecte o Instagram ou o Facebook para receber mensagens aqui.") : "Novas mensagens aparecem assim que a Meta avisar a RYCS."}</div>
                {semContas && info.contexto?.tipo !== "membro" && <button type="button" className="vx-btn vx-btn-primary vx-btn-sm" style={{ minHeight: 44 }} onClick={irParaContas}><Plus size={14} aria-hidden="true" /> Conectar contas</button>}
              </div>
            )}
            <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {(lista || []).map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => setAberta(c.id)} aria-current={aberta === c.id ? "true" : undefined}
                    style={{ width: "100%", display: "flex", gap: 10, padding: "10px 12px", border: 0, borderBottom: "1px solid var(--border)", background: aberta === c.id ? "var(--brand-50)" : "transparent", cursor: "pointer", textAlign: "left", color: "var(--ink)", minHeight: 64 }}>
                    {tipo === "comentario" && c.publicacao?.imagem
                      ? <img src={c.publicacao.imagem} alt="" referrerPolicy="no-referrer" style={{ width: 40, height: 40, borderRadius: 8, objectFit: "cover", flex: "none" }} />
                      : <Avatar nome={c.nome} foto={c.foto} canal={c.canal} />}
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
                        <b style={{ fontSize: 13.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.nome}</b>
                        <span className="vx-mut" style={{ fontSize: 11, flex: "none" }}>{hora(c.ultima?.em)}</span>
                      </span>
                      <span style={{ display: "flex", justifyContent: "space-between", gap: 6, alignItems: "center" }}>
                        <span className="vx-mut" style={{ fontSize: 12.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: c.naoLidas ? 600 : 400, color: c.naoLidas ? "var(--ink)" : undefined }}>
                          {c.ultima?.direcao === "enviada" ? "Você: " : ""}{c.ultima?.texto || "—"}
                        </span>
                        {c.naoLidas > 0 && <span aria-label={`${c.naoLidas} não lidas`} style={{ background: "var(--brand)", color: "#fff", borderRadius: 999, fontSize: 11, fontWeight: 700, minWidth: 20, height: 20, padding: "0 6px", display: "inline-flex", alignItems: "center", justifyContent: "center", flex: "none" }}>{c.naoLidas}</span>}
                      </span>
                      <span className="vx-mut" style={{ fontSize: 11, display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {c.usuario && <span>@{c.usuario}</span>}{c.responsavel && <span>· {c.responsavel.nome || "Responsável"}</span>}
                        {c.atendimento === "finalizada" && <span>· finalizada</span>}{c.propria && <span>· sua conta</span>}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      )}

      {mostrarConversa && (aberta
        ? <Conversa key={aberta} id={aberta} q={q} info={info} papel={papel} aviso={aviso} estreito={estreito} painel={painel} setPainel={setPainel} distribui={distribui}
            campanhas={campanhas} time={time} onGerarPedido={onGerarPedido} onIr={onIr} onVoltar={() => setAberta("")} onMudou={carregar} />
        : !estreito && (
          <section style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }} aria-label="Nenhuma conversa aberta">
            <div style={{ textAlign: "center", maxWidth: 360, display: "flex", flexDirection: "column", gap: 8, alignItems: "center" }}>
              <div style={{ display: "flex", gap: 8 }}><Instagram size={28} aria-hidden="true" style={{ color: "var(--orange)" }} /><Facebook size={28} aria-hidden="true" style={{ color: "var(--brand)" }} /></div>
              <b>{semContas ? "Conecte suas redes sociais" : "Escolha uma conversa"}</b>
              <div className="vx-mut" style={{ fontSize: 13 }}>{semContas ? "Atenda Directs, Messenger e comentários sem sair da RYCS." : "As mensagens aparecem aqui, com as ações comerciais e as informações do contato."}</div>
              {semContas && info.contexto?.tipo !== "membro" && <button type="button" className="vx-btn vx-btn-primary" style={{ minHeight: 44 }} onClick={irParaContas}><Plus size={15} aria-hidden="true" /> Conectar Instagram ou Facebook</button>}
            </div>
          </section>
        ))}
    </div>
  );
}

// ── Conversa ────────────────────────────────────────────────────────────────
function Conversa({ id, q, info, papel, aviso, estreito, painel, setPainel, distribui, campanhas, time, onGerarPedido, onIr, onVoltar, onMudou }) {
  const [c, setC] = useState(null);
  const [erro, setErro] = useState("");
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [respostaA, setRespostaA] = useState(null);
  const [privado, setPrivado] = useState(false);
  const [alvoComentario, setAlvoComentario] = useState("");
  const [sugestoes, setSugestoes] = useState(null);
  const [rapidas, setRapidas] = useState(null);
  const [modal, setModal] = useState(null);
  const [mostrarInfo, setMostrarInfo] = useState(false);
  const fim = useRef(null);
  const arquivo = useRef(null);
  const somenteLeitura = info.contexto?.tipo === "membro" && !info.contexto.responder;

  const carregar = useCallback(async () => {
    const r = await api(q(`/canais/conversas/${id}`));
    if (!r || r.error) { setErro(r?.error || "Sem conexão com o servidor."); return; }
    setErro(""); setC(r);
  }, [id, q]);
  useEffect(() => { carregar().then(onMudou); }, [carregar]);
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) carregar(); }, 10000); return () => clearInterval(t); }, [carregar]);
  useEffect(() => { fim.current?.scrollIntoView({ block: "end" }); }, [c?.mensagens?.length]);

  const atualizar = async (corpo, ok) => {
    const r = await apiPatch(q(`/canais/conversas/${id}/atendimento`), corpo);
    if (!r || r.error) { aviso?.(r?.error || "Não foi possível atualizar."); return false; }
    setC(r); onMudou(); if (ok) aviso?.(ok); return true;
  };

  const enviar = async () => {
    const t = texto.trim();
    if (!t) return;
    setEnviando(true);
    const r = await api(q(`/canais/conversas/${id}/responder`), { texto: t, respostaA: respostaA?.externoId || "", privado, comentarioId: alvoComentario || "" });
    setEnviando(false);
    if (!r || r.error) { aviso?.(r?.error || "Não foi possível enviar."); return; }
    setTexto(""); setRespostaA(null); setSugestoes(null); setPrivado(false); setAlvoComentario("");
    carregar(); onMudou();
  };

  const enviarArquivo = (file) => {
    if (!file) return;
    setEnviando(true);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_URL}/api${q(`/canais/conversas/${id}/anexo`)}`);
    xhr.withCredentials = true;
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.setRequestHeader("X-Arquivo-Nome", encodeURIComponent(file.name));
    if (respostaA?.externoId) xhr.setRequestHeader("X-Resposta-A", respostaA.externoId);
    xhr.onload = () => {
      setEnviando(false);
      let r = {}; try { r = JSON.parse(xhr.responseText); } catch { /* resposta vazia */ }
      if (xhr.status >= 400 || r.error) aviso?.(r.error || "Não foi possível enviar o arquivo.");
      else { setRespostaA(null); carregar(); onMudou(); }
    };
    xhr.onerror = () => { setEnviando(false); aviso?.("Falha na conexão ao enviar o arquivo."); };
    xhr.send(file);
  };

  const pedirSugestoes = async () => {
    setSugestoes("carregando");
    const r = await api(q(`/canais/conversas/${id}/sugestoes`), {});
    if (!r || r.error) { setSugestoes(null); aviso?.(r?.error || "Não foi possível sugerir agora."); return; }
    setSugestoes(r.sugestoes);
  };
  const abrirRapidas = async () => {
    if (rapidas) { setRapidas(null); return; }
    const r = await api(q("/canais/respostas"));
    setRapidas(Array.isArray(r?.respostas) ? r.respostas : []);
  };

  if (erro && !c) return <section style={{ display: "flex", flexDirection: "column" }}>{estreito && <button type="button" className="vx-btn vx-btn-ghost" style={{ minHeight: 44, alignSelf: "flex-start" }} onClick={onVoltar}><ArrowLeft size={15} aria-hidden="true" /> Conversas</button>}<Falha texto={erro} onTentar={carregar} /></section>;
  if (!c) return <section className="vx-mut" role="status" style={{ padding: 20 }}>Carregando conversa…</section>;

  const comentario = c.tipo === "comentario";
  const janelaFechada = !comentario && !c.janelaAte;
  const empresaOuGestor = distribui;
  const contaOff = c.conectada === false;
  const precoLink = (m) => `${API_URL}/api${q(`/canais/mensagens/${m.id}/midia`)}`;
  const ultimaRecebida = [...(c.mensagens || [])].reverse().find((m) => m.direcao === "recebida");

  const acoes = [
    { k: "lead", Icon: c.lead ? Link2 : UserPlus, label: c.lead ? "Lead vinculado" : "Criar ou vincular lead", ok: !somenteLeitura },
    { k: "qualificar", Icon: Target, label: "Qualificar lead", ok: !!c.lead && !somenteLeitura },
    { k: "reuniao", Icon: CalendarPlus, label: "Agendar reunião", ok: !!c.lead && !somenteLeitura && info.contexto?.tipo !== "membro" },
    { k: "tarefa", Icon: ListChecks, label: "Criar tarefa", ok: papel === "empresa" && info.contexto?.tipo !== "membro" },
    { k: "proposta", Icon: FileText, label: "Gerar proposta", ok: !!onGerarPedido },
    { k: "pedido", Icon: ReceiptText, label: "Gerar pedido", ok: !!onGerarPedido },
    { k: "venda", Icon: BadgeDollarSign, label: "Registrar venda", ok: !!onGerarPedido },
    { k: "transferir", Icon: Shuffle, label: "Transferir atendimento", ok: !!empresaOuGestor && !c.propria },
  ].filter((a) => a.ok);
  const executar = (k) => {
    if (["proposta", "pedido", "venda"].includes(k)) { onGerarPedido?.({ conversaIds: [c.id], canal: c.canal, nome: c.nome }); return; }
    setModal(k);
  };

  const conversaUI = (
    <section aria-label={`Conversa com ${c.nome}`} style={{ display: "flex", flexDirection: "column", minHeight: 0, minWidth: 0, height: "100%" }}>
      <header style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", borderBottom: "1px solid var(--border)", flexWrap: "wrap" }}>
        {estreito && <button type="button" className="vx-btn vx-btn-ghost" style={{ minWidth: 44, minHeight: 44 }} onClick={onVoltar} aria-label="Voltar às conversas"><ArrowLeft size={16} /></button>}
        <Avatar nome={c.nome} foto={c.foto} canal={c.canal} />
        <div style={{ flex: 1, minWidth: 120 }}>
          <b style={{ fontSize: 14 }}>{c.nome}</b>
          <div className="vx-mut" style={{ fontSize: 12 }}>{c.usuario ? `@${c.usuario} · ` : ""}{CANAL[c.canal]?.nome}{comentario ? " · comentários" : ""} · {c.conta}</div>
        </div>
        <Badge par={ATENDIMENTO[c.atendimento]} />
        {!somenteLeitura && (c.atendimento === "finalizada"
          ? <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} onClick={() => atualizar({ atendimento: "aberta" }, "Atendimento reaberto.")}><RotateCcw size={13} aria-hidden="true" /> Reabrir</button>
          : <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} onClick={() => atualizar({ atendimento: "finalizada" }, "Atendimento finalizado.")}><Check size={13} aria-hidden="true" /> Finalizar</button>)}
        <button type="button" className="vx-btn vx-btn-ghost" style={{ minWidth: 44, minHeight: 44 }} aria-pressed={estreito ? mostrarInfo : painel} aria-label="Informações do contato"
          onClick={() => (estreito ? setMostrarInfo(true) : setPainel(!painel))}>{painel && !estreito ? <PanelRightClose size={17} /> : <PanelRightOpen size={17} />}</button>
      </header>

      {acoes.length > 0 && (
        <div role="toolbar" aria-label="Ações comerciais" style={{ display: "flex", gap: 4, padding: "6px 10px", borderBottom: "1px solid var(--border)", overflowX: "auto" }}>
          {acoes.map((a) => <button key={a.k} type="button" className="vx-btn vx-btn-sm vx-btn-ghost" style={{ minHeight: 40, whiteSpace: "nowrap" }} onClick={() => executar(a.k)}><a.Icon size={13} aria-hidden="true" /> {a.label}</button>)}
        </div>
      )}

      {comentario && c.publicacao && (c.publicacao.imagem || c.publicacao.legenda) && (
        <a href={c.publicacao.link || undefined} target="_blank" rel="noopener noreferrer" style={{ display: "flex", gap: 10, padding: 10, borderBottom: "1px solid var(--border)", textDecoration: "none", color: "var(--ink)", alignItems: "center" }}>
          {c.publicacao.imagem && <img src={c.publicacao.imagem} alt="Publicação comentada" referrerPolicy="no-referrer" style={{ width: 56, height: 56, borderRadius: 8, objectFit: "cover", flex: "none" }} />}
          <span style={{ fontSize: 12.5, minWidth: 0 }}><b>Publicação</b>{c.publicacao.em ? ` · ${dataHora(c.publicacao.em)}` : ""}<span className="vx-mut" style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.publicacao.legenda || "Sem legenda"}</span></span>
          {c.publicacao.link && <ExternalLink size={14} aria-hidden="true" style={{ flex: "none" }} />}
        </a>
      )}

      <div style={{ flex: 1, overflowY: "auto", padding: "12px 14px", display: "flex", flexDirection: "column", gap: 6, background: "var(--surface-2)" }} aria-live="polite">
        {!c.mensagens.length && <div className="vx-mut" style={{ textAlign: "center", fontSize: 12.5 }}>Sem mensagens guardadas nesta conversa.</div>}
        {c.mensagens.map((m) => {
          const minha = m.direcao === "enviada";
          return (
            <div key={m.id} style={{ alignSelf: minha ? "flex-end" : "flex-start", maxWidth: "min(78%, 520px)", display: "flex", flexDirection: "column", alignItems: minha ? "flex-end" : "flex-start", gap: 2 }}>
              {m.respostaA && <div style={{ fontSize: 11.5, padding: "4px 8px", borderLeft: "3px solid var(--brand)", background: "var(--surface-solid)", borderRadius: 6, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis" }} className="vx-mut">↪ {m.respostaA.texto || "Mensagem"}</div>}
              <div style={{ background: minha ? "var(--brand)" : "var(--surface-solid)", color: minha ? "#fff" : "var(--ink)", padding: "8px 12px", borderRadius: 16, borderBottomRightRadius: minha ? 4 : 16, borderBottomLeftRadius: minha ? 16 : 4, fontSize: 13.5, whiteSpace: "pre-wrap", wordBreak: "break-word", boxShadow: "var(--shadow-card)" }}>
                {m.midia && m.tipo === "imagem" && <a href={precoLink(m)} target="_blank" rel="noopener noreferrer"><img src={precoLink(m)} alt={m.nomeArquivo || "Imagem"} style={{ maxWidth: 240, maxHeight: 240, borderRadius: 10, display: "block", marginBottom: m.texto && m.texto !== m.nomeArquivo ? 6 : 0 }} /></a>}
                {m.midia && m.tipo === "video" && <video src={precoLink(m)} controls style={{ maxWidth: 260, borderRadius: 10, display: "block" }} />}
                {m.midia && m.tipo === "audio" && <audio src={precoLink(m)} controls style={{ maxWidth: 240 }} />}
                {m.midia && m.tipo === "documento" && <a href={precoLink(m)} target="_blank" rel="noopener noreferrer" style={{ color: "inherit" }}><Paperclip size={13} aria-hidden="true" /> {m.nomeArquivo || "Arquivo"}</a>}
                {(!m.midia || (m.texto && m.texto !== m.nomeArquivo)) && (m.texto || (m.tipo !== "texto" ? <i>Conteúdo não suportado pela API</i> : ""))}
              </div>
              <div className="vx-mut" style={{ fontSize: 10.5, display: "flex", gap: 6, alignItems: "center" }}>
                {hora(m.em)}{m.origem === "celular" && minha ? " · pelo app" : ""}{m.origem === "historico" ? " · histórico" : ""}
                {minha && (m.status === "read" ? <CheckCheck size={12} aria-label="Lida" style={{ color: "var(--brand)" }} /> : m.status === "delivered" ? <CheckCheck size={12} aria-label="Entregue" /> : m.status === "sent" ? <Check size={12} aria-label="Enviada" /> : null)}
                {m.erro && <span style={{ color: "var(--red)" }}>{m.erro}</span>}
                {!minha && !somenteLeitura && !comentario && <button type="button" className="vx-btn vx-btn-ghost" style={{ minHeight: 28, padding: "0 6px", fontSize: 11 }} onClick={() => setRespostaA(m)} aria-label="Responder a esta mensagem"><Reply size={12} aria-hidden="true" /> Responder</button>}
                {!minha && !somenteLeitura && comentario && <>
                  <button type="button" className="vx-btn vx-btn-ghost" style={{ minHeight: 28, padding: "0 6px", fontSize: 11 }} onClick={() => { setAlvoComentario(m.comentarioId || m.externoId); setPrivado(false); }}>Responder publicamente</button>
                  {!m.privadaEm && <button type="button" className="vx-btn vx-btn-ghost" style={{ minHeight: 28, padding: "0 6px", fontSize: 11 }} onClick={() => { setAlvoComentario(m.comentarioId || m.externoId); setPrivado(true); }}><Lock size={11} aria-hidden="true" /> Mensagem privada</button>}
                </>}
              </div>
            </div>
          );
        })}
        <div ref={fim} />
      </div>

      {somenteLeitura ? <div className="vx-notice" style={{ margin: 10 }}>Seu acesso a esta conversa é só de leitura.</div> : (
        <div style={{ borderTop: "1px solid var(--border)", padding: 10, display: "flex", flexDirection: "column", gap: 6 }}>
          {contaOff && <div className="vx-notice vx-notice-amber" style={{ fontSize: 12.5 }}>Esta conta está desconectada ou com o acesso expirado. Reconecte em Contas conectadas para responder.</div>}
          {janelaFechada && !contaOff && <div className="vx-notice vx-notice-amber" style={{ fontSize: 12.5 }}>Passaram 24 h desde a última mensagem do cliente. Pela regra da Meta, a resposta livre fica bloqueada até ele escrever de novo.</div>}
          {respostaA && <div style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12 }} className="vx-mut"><Reply size={12} aria-hidden="true" /> Respondendo: “{String(respostaA.texto || "mensagem").slice(0, 80)}”<button type="button" className="vx-btn vx-btn-ghost" style={{ minWidth: 32, minHeight: 32 }} onClick={() => setRespostaA(null)} aria-label="Cancelar resposta"><X size={12} /></button></div>}
          {comentario && <div style={{ fontSize: 12, display: "flex", gap: 6, alignItems: "center" }} className="vx-mut">
            {privado ? <><Lock size={12} aria-hidden="true" /> Mensagem privada para quem comentou (uma por comentário, até 7 dias).</> : "Resposta pública ao comentário."}
            {(alvoComentario || privado) && <button type="button" className="vx-btn vx-btn-ghost" style={{ minHeight: 28, padding: "0 6px", fontSize: 11 }} onClick={() => { setPrivado(false); setAlvoComentario(""); }}>Voltar ao padrão</button>}
          </div>}
          {sugestoes === "carregando" && <div className="vx-mut" style={{ fontSize: 12 }}><Loader2 size={12} aria-hidden="true" style={{ animation: "vxGiro 1s linear infinite" }} /> Gerando sugestões…</div>}
          {Array.isArray(sugestoes) && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }} aria-label="Sugestões de resposta">
              {sugestoes.map((s, i) => <button key={i} type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 40, textAlign: "left", whiteSpace: "normal", maxWidth: 320 }} onClick={() => { setTexto(s); setSugestoes(null); }}><Sparkles size={12} aria-hidden="true" /> {s}</button>)}
              {!sugestoes.length && <span className="vx-mut" style={{ fontSize: 12 }}>Sem sugestões agora.</span>}
            </div>
          )}
          {rapidas && <RespostasRapidas lista={rapidas} q={q} podeCriar={papel !== "membro" && (info.contexto?.tipo !== "membro" || info.contexto.gerenciar)} aviso={aviso}
            onEscolher={(t) => { setTexto((x) => (x ? `${x} ${t}` : t)); setRapidas(null); }} onRecarregar={async () => { const r = await api(q("/canais/respostas")); setRapidas(r?.respostas || []); }} />}
          <div style={{ display: "flex", gap: 6, alignItems: "flex-end" }}>
            <button type="button" className="vx-btn vx-btn-ghost" style={{ minWidth: 44, minHeight: 44 }} aria-label="Respostas rápidas" aria-pressed={!!rapidas} onClick={abrirRapidas}><Zap size={16} /></button>
            <button type="button" className="vx-btn vx-btn-ghost" style={{ minWidth: 44, minHeight: 44 }} aria-label="Sugestões com IA" disabled={sugestoes === "carregando"} onClick={pedirSugestoes}><Sparkles size={16} /></button>
            {!comentario && <>
              <button type="button" className="vx-btn vx-btn-ghost" style={{ minWidth: 44, minHeight: 44 }} aria-label="Enviar arquivo" disabled={enviando || janelaFechada || contaOff} onClick={() => arquivo.current?.click()}><Paperclip size={16} /></button>
              <input ref={arquivo} type="file" className="vx-sr" accept={c.canal === "messenger" ? "image/*,video/mp4,audio/*,application/pdf" : "image/*,video/mp4,audio/*"} onChange={(e) => { enviarArquivo(e.target.files?.[0]); e.target.value = ""; }} />
            </>}
            <label className="vx-sr" htmlFor={`texto-${id}`}>Mensagem</label>
            <textarea id={`texto-${id}`} className="vx-input" rows={1} style={{ flex: 1, minHeight: 44, maxHeight: 140, resize: "vertical" }} value={texto} disabled={janelaFechada || contaOff}
              placeholder={comentario ? (privado ? "Mensagem privada…" : "Responder comentário…") : "Escreva uma mensagem…"}
              onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); enviar(); } }} />
            <button type="button" className="vx-btn vx-btn-primary" style={{ minWidth: 44, minHeight: 44 }} aria-label="Enviar" disabled={enviando || !texto.trim() || janelaFechada || contaOff} onClick={enviar}>
              {enviando ? <Loader2 size={16} style={{ animation: "vxGiro 1s linear infinite" }} /> : <Send size={16} />}</button>
          </div>
          {comentario && !privado && !alvoComentario && ultimaRecebida && <div className="vx-mut" style={{ fontSize: 11 }}>Responde ao comentário mais recente. Use “Responder publicamente” em outro comentário para escolher.</div>}
        </div>
      )}

      {modal === "lead" && <ModalLead c={c} q={q} papel={papel} time={time} campanhas={campanhas} aviso={aviso} onFechar={() => setModal(null)} onFeito={() => { setModal(null); carregar(); onMudou(); }} />}
      {modal === "qualificar" && <ModalQualificar c={c} aviso={aviso} onFechar={() => setModal(null)} onFeito={() => { setModal(null); carregar(); }} />}
      {modal === "reuniao" && <ModalReuniao c={c} aviso={aviso} onFechar={() => setModal(null)} />}
      {modal === "tarefa" && <ModalTarefa c={c} aviso={aviso} onFechar={() => setModal(null)} />}
      {modal === "transferir" && <ModalTransferir c={c} q={q} aviso={aviso} onFechar={() => setModal(null)} onFeito={(r) => { setModal(null); setC(r); onMudou(); }} />}
    </section>
  );

  return (
    <>
      {conversaUI}
      {!estreito && painel && <PainelContato c={c} q={q} aviso={aviso} papel={papel} onIr={onIr} onEtiquetas={(et) => atualizar({ etiquetas: et })} somenteLeitura={somenteLeitura} />}
      {estreito && mostrarInfo && (
        <Modal titulo="Informações do contato" onFechar={() => setMostrarInfo(false)} largura={480}>
          <PainelContato c={c} q={q} aviso={aviso} papel={papel} onIr={onIr} onEtiquetas={(et) => atualizar({ etiquetas: et })} somenteLeitura={somenteLeitura} embutido />
        </Modal>
      )}
    </>
  );
}

function RespostasRapidas({ lista, q, podeCriar, aviso, onEscolher, onRecarregar }) {
  const [nova, setNova] = useState(null);
  return (
    <div className="vx-card" style={{ padding: 8, display: "flex", flexDirection: "column", gap: 4, maxHeight: 220, overflowY: "auto" }}>
      {!lista.length && !nova && <div className="vx-mut" style={{ fontSize: 12 }}>Nenhuma resposta rápida salva.</div>}
      {lista.map((r) => (
        <div key={r.id} style={{ display: "flex", gap: 4, alignItems: "center" }}>
          <button type="button" className="vx-btn vx-btn-ghost" style={{ flex: 1, justifyContent: "flex-start", minHeight: 40, textAlign: "left" }} onClick={() => onEscolher(r.texto)}><b>{r.titulo}</b>&nbsp;<span className="vx-mut" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.texto}</span></button>
          {podeCriar && <button type="button" className="vx-btn vx-btn-ghost" style={{ minWidth: 40, minHeight: 40 }} aria-label={`Apagar ${r.titulo}`} onClick={async () => { const x = await apiDelete(q(`/canais/respostas/${r.id}`)); if (x?.error) aviso?.(x.error); onRecarregar(); }}><Trash2 size={13} /></button>}
        </div>
      ))}
      {podeCriar && (nova ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <label className="vx-sr" htmlFor="rr-titulo">Atalho</label>
          <input id="rr-titulo" className="vx-input" style={{ minHeight: 40 }} placeholder="Atalho (ex.: Horário)" value={nova.titulo} onChange={(e) => setNova({ ...nova, titulo: e.target.value })} />
          <label className="vx-sr" htmlFor="rr-texto">Texto</label>
          <textarea id="rr-texto" className="vx-input" rows={2} placeholder="Texto da resposta" value={nova.texto} onChange={(e) => setNova({ ...nova, texto: e.target.value })} />
          <div style={{ display: "flex", gap: 4 }}>
            <button type="button" className="vx-btn vx-btn-sm vx-btn-primary" style={{ minHeight: 40 }} onClick={async () => { const x = await api(q("/canais/respostas"), nova); if (x?.error) { aviso?.(x.error); return; } setNova(null); onRecarregar(); }}>Salvar</button>
            <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 40 }} onClick={() => setNova(null)}>Cancelar</button>
          </div>
        </div>
      ) : <button type="button" className="vx-btn vx-btn-sm vx-btn-ghost" style={{ minHeight: 40, alignSelf: "flex-start" }} onClick={() => setNova({ titulo: "", texto: "" })}><Plus size={13} aria-hidden="true" /> Nova resposta rápida</button>)}
    </div>
  );
}

// ── Painel do contato ───────────────────────────────────────────────────────
function Secao({ titulo, Icon, children }) {
  return <section style={{ display: "flex", flexDirection: "column", gap: 6 }}><h3 className="vx-label" style={{ margin: 0, display: "flex", gap: 6, alignItems: "center" }}><Icon size={13} aria-hidden="true" /> {titulo}</h3>{children}</section>;
}
function PainelContato({ c, q, aviso, onIr, onEtiquetas, somenteLeitura, embutido }) {
  const [ctx, setCtx] = useState(null);
  const [notas, setNotas] = useState([]);
  const [nota, setNota] = useState("");
  const [etiqueta, setEtiqueta] = useState("");
  const carregar = useCallback(async () => {
    const [x, n] = await Promise.all([api(q(`/canais/conversas/${c.id}/contexto`)), api(q(`/canais/conversas/${c.id}/notas`))]);
    if (x && !x.error) setCtx(x);
    setNotas(Array.isArray(n?.notas) ? n.notas : []);
  }, [c.id, c.lead?.id, q]);
  useEffect(() => { carregar(); }, [carregar]);
  const vazio = (t) => <div className="vx-mut" style={{ fontSize: 12 }}>{t}</div>;
  const etiquetas = c.etiquetas || [];
  return (
    <aside aria-label="Informações do contato" style={{ borderLeft: embutido ? 0 : "1px solid var(--border)", overflowY: "auto", padding: embutido ? 0 : 14, display: "flex", flexDirection: "column", gap: 16, minHeight: 0 }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, textAlign: "center" }}>
        <Avatar nome={c.nome} foto={c.foto} canal={c.canal} tamanho={64} />
        <b>{c.nome}</b>
        <span className="vx-mut" style={{ fontSize: 12 }}>{c.usuario ? `@${c.usuario} · ` : ""}{CANAL[c.canal]?.nome}{ctx?.contato?.desde ? ` · desde ${new Date(ctx.contato.desde).toLocaleDateString("pt-BR")}` : ""}</span>
      </div>
      <Secao titulo="Lead vinculado" Icon={Target}>
        {ctx?.lead ? <div style={{ fontSize: 13 }}><b>{ctx.lead.nome}</b>{ctx.lead.empresa ? ` · ${ctx.lead.empresa}` : ""}
          <div className="vx-mut" style={{ fontSize: 12 }}>Etapa: {ETAPAS_LEAD.find(([k]) => k === ctx.lead.etapa)?.[1] || ctx.lead.etapa}{ctx.lead.valorEstimado ? ` · ${brl(ctx.lead.valorEstimado)}` : ""}</div>
          <div className="vx-mut" style={{ fontSize: 12 }}>Profissional responsável: {ctx.lead.profissional || "—"}</div>
          <div className="vx-mut" style={{ fontSize: 12 }}>Campanha: {ctx.lead.campanha || "—"}</div></div> : vazio("Sem lead. Use “Criar ou vincular lead” acima.")}
      </Secao>
      <Secao titulo="Atendimento" Icon={Users}>
        <div style={{ fontSize: 12.5 }}>Responsável: <b>{c.responsavel?.nome || "ninguém"}</b></div>
      </Secao>
      <Secao titulo="Etiquetas" Icon={Tag}>
        <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
          {etiquetas.map((e) => <span key={e} className="vx-badge vx-badge-muted" style={{ display: "inline-flex", gap: 2, alignItems: "center", padding: "2px 2px 2px 8px" }}>{e}
            {!somenteLeitura && <button type="button" aria-label={`Remover etiqueta ${e}`} style={{ background: "none", border: 0, cursor: "pointer", minWidth: 28, minHeight: 28, color: "inherit" }} onClick={() => onEtiquetas(etiquetas.filter((x) => x !== e))}><X size={11} /></button>}</span>)}
          {!etiquetas.length && vazio("Nenhuma etiqueta.")}
        </div>
        {!somenteLeitura && <form onSubmit={(ev) => { ev.preventDefault(); if (etiqueta.trim()) { onEtiquetas([...etiquetas, etiqueta.trim()]); setEtiqueta(""); } }} style={{ display: "flex", gap: 4 }}>
          <label className="vx-sr" htmlFor={`et-${c.id}`}>Nova etiqueta</label>
          <input id={`et-${c.id}`} className="vx-input" style={{ minHeight: 40 }} value={etiqueta} onChange={(e) => setEtiqueta(e.target.value)} placeholder="Nova etiqueta" maxLength={30} />
          <button type="submit" className="vx-btn vx-btn-sm" style={{ minHeight: 40 }} aria-label="Adicionar etiqueta"><Plus size={13} /></button>
        </form>}
      </Secao>
      <Secao titulo="Anotações internas" Icon={StickyNote}>
        <div className="vx-mut" style={{ fontSize: 11 }}>Visíveis só para a equipe. Nunca são enviadas ao cliente.</div>
        <form onSubmit={async (ev) => { ev.preventDefault(); if (!nota.trim()) return; const r = await api(q(`/canais/conversas/${c.id}/notas`), { texto: nota }); if (r?.error) { aviso?.(r.error); return; } setNota(""); carregar(); }} style={{ display: "flex", gap: 4 }}>
          <label className="vx-sr" htmlFor={`nota-${c.id}`}>Nova anotação</label>
          <textarea id={`nota-${c.id}`} className="vx-input" rows={2} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Escreva uma anotação" />
          <button type="submit" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} aria-label="Salvar anotação"><Plus size={13} /></button>
        </form>
        {notas.map((n) => <div key={n.id} style={{ fontSize: 12.5, background: "var(--amber-50)", borderRadius: 8, padding: "6px 8px" }}>{n.texto}
          <div className="vx-mut" style={{ fontSize: 11, display: "flex", justifyContent: "space-between", alignItems: "center" }}>{n.autorNome} · {dataHora(n.criadoEm)}
            {n.minha && <button type="button" className="vx-btn vx-btn-ghost" style={{ minWidth: 32, minHeight: 32 }} aria-label="Apagar anotação" onClick={async () => { await apiDelete(q(`/canais/conversas/${c.id}/notas/${n.id}`)); carregar(); }}><Trash2 size={12} /></button>}</div></div>)}
      </Secao>
      <Secao titulo="Histórico comercial" Icon={Target}>
        {ctx?.historico?.length ? ctx.historico.slice(0, 8).map((h, i) => <div key={i} style={{ fontSize: 12 }}><b>{HIST_LEAD[h.tipo] || h.tipo}</b> · {dataHora(h.criadoEm)}{h.observacao ? <div className="vx-mut">{h.observacao}</div> : null}</div>) : vazio("Sem registros.")}
      </Secao>
      <Secao titulo="Reuniões" Icon={CalendarPlus}>
        {ctx?.reunioes?.length ? ctx.reunioes.map((r) => <div key={r.id} style={{ fontSize: 12 }}>{dataHora(r.startAt)} · {r.title}</div>) : vazio("Nenhuma reunião.")}
      </Secao>
      {ctx && (ctx.tarefas || ctx.pedidos) && <>
        <Secao titulo="Tarefas" Icon={ListChecks}>
          {ctx.tarefas?.length ? ctx.tarefas.map((t) => <div key={t.id} style={{ fontSize: 12 }}>{t.title} <span className="vx-mut">· {t.status === "done" ? "concluída" : "aberta"}</span></div>) : vazio("Nenhuma tarefa.")}
          {onIr && <button type="button" className="vx-btn vx-btn-ghost vx-btn-sm" style={{ minHeight: 40, alignSelf: "flex-start" }} onClick={() => onIr("gestao-tarefas")}>Abrir Gestão de tarefas</button>}
        </Secao>
        <Secao titulo="Pedidos e vendas" Icon={ReceiptText}>
          {ctx.pedidos?.map((p) => <div key={p.id} style={{ fontSize: 12 }}>Pedido {p.numero} · {brl(p.total)} <span className="vx-mut">· {p.status}</span></div>)}
          {ctx.vendas?.map((v) => <div key={v.id} style={{ fontSize: 12 }}>Venda #{v.numero} · {brl(v.totalValue)} <span className="vx-mut">· {v.validationStatus === "confirmed" ? "aprovada" : "registrada"}</span></div>)}
          {!ctx.pedidos?.length && !ctx.vendas?.length && vazio("Nenhum pedido ou venda.")}
          {onIr && <button type="button" className="vx-btn vx-btn-ghost vx-btn-sm" style={{ minHeight: 40, alignSelf: "flex-start" }} onClick={() => onIr("fechamentos")}>Abrir Fechamentos</button>}
        </Secao>
      </>}
    </aside>
  );
}

// ── Ações comerciais ────────────────────────────────────────────────────────
function ModalLead({ c, q, papel, time, campanhas, aviso, onFechar, onFeito }) {
  const [modo, setModo] = useState(c.lead ? "ver" : "criar");
  const [f, setF] = useState({ nome: c.nome?.replace(/^@/, "") || "", sellerId: time[0]?.id || "", campaignId: "" });
  const [busca, setBusca] = useState("");
  const [leads, setLeads] = useState([]);
  const [salvando, setSalvando] = useState(false);
  const precisaProfissional = papel !== "vendedor";
  useEffect(() => { if (modo !== "vincular") return; const t = setTimeout(() => api(q(`/canais/conversas/${c.id}/leads?q=${encodeURIComponent(busca)}`)).then((r) => setLeads(r?.leads || [])), 250); return () => clearTimeout(t); }, [busca, modo, c.id, q]);
  if (modo === "ver") return <Modal titulo="Lead vinculado" onFechar={onFechar}><div style={{ fontSize: 13 }}><b>{c.lead.nome}</b> · etapa {c.lead.etapa}</div><div className="vx-mut" style={{ fontSize: 12.5 }}>Os detalhes ficam no painel do contato e em Leads.</div></Modal>;
  return (
    <Modal titulo="Criar ou vincular lead" onFechar={onFechar}
      rodape={modo === "criar" && <><button type="button" className="vx-btn" style={{ minHeight: 44 }} onClick={onFechar}>Cancelar</button>
        <button type="button" className="vx-btn vx-btn-primary" style={{ minHeight: 44 }} disabled={salvando || (precisaProfissional && !f.sellerId)} onClick={async () => {
          setSalvando(true);
          const r = await api(q(`/canais/conversas/${c.id}/lead`), { nome: f.nome, sellerId: f.sellerId || undefined, campaignId: f.campaignId || null });
          setSalvando(false);
          if (!r || r.error) { aviso?.(r?.error || "Não foi possível criar o lead."); return; }
          aviso?.("Lead criado e vinculado à conversa."); onFeito();
        }}>{salvando ? "Criando…" : "Criar lead"}</button></>}>
      <div className="vx-seg" role="tablist" aria-label="Opção">
        <button type="button" role="tab" aria-selected={modo === "criar"} data-on={modo === "criar" ? "1" : "0"} style={{ minHeight: 40 }} onClick={() => setModo("criar")}>Criar novo</button>
        <button type="button" role="tab" aria-selected={modo === "vincular"} data-on={modo === "vincular" ? "1" : "0"} style={{ minHeight: 40 }} onClick={() => setModo("vincular")}>Vincular existente</button>
      </div>
      {modo === "criar" && <>
        <Campo label="Nome do lead">{(id) => <input id={id} className="vx-input" style={{ minHeight: 44 }} value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} />}</Campo>
        {precisaProfissional && <Campo label="Profissional responsável">{(id) => (
          <select id={id} className="vx-input" style={{ minHeight: 44 }} value={f.sellerId} onChange={(e) => setF({ ...f, sellerId: e.target.value })}>
            {!time.length && <option value="">Nenhum profissional aprovado</option>}{time.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
          </select>
        )}</Campo>}
        {campanhas.length > 0 && <Campo label="Campanha (opcional)">{(id) => (
          <select id={id} className="vx-input" style={{ minHeight: 44 }} value={f.campaignId} onChange={(e) => setF({ ...f, campaignId: e.target.value })}>
            <option value="">Sem campanha</option>{campanhas.map((x) => <option key={x.id} value={x.id}>{x.titulo}</option>)}
          </select>
        )}</Campo>}
      </>}
      {modo === "vincular" && <>
        <Campo label="Buscar lead">{(id) => <input id={id} className="vx-input" style={{ minHeight: 44 }} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome, empresa ou telefone" autoFocus />}</Campo>
        {leads.map((l) => <button key={l.id} type="button" className="vx-btn vx-btn-ghost" style={{ justifyContent: "flex-start", minHeight: 44 }} onClick={async () => {
          const r = await api(q(`/canais/conversas/${c.id}/vincular-lead`), { leadId: l.id });
          if (!r || r.error) { aviso?.(r?.error || "Não foi possível vincular."); return; }
          aviso?.("Lead vinculado."); onFeito();
        }}><b>{l.nome}</b>&nbsp;<span className="vx-mut">{[l.empresa, l.telefone, l.etapa].filter(Boolean).join(" · ")}</span></button>)}
        {!leads.length && <div className="vx-mut" style={{ fontSize: 12.5 }}>Nenhum lead encontrado.</div>}
      </>}
    </Modal>
  );
}

function ModalQualificar({ c, aviso, onFechar, onFeito }) {
  const [etapa, setEtapa] = useState(c.lead?.etapa || "novo");
  return (
    <Modal titulo={`Qualificar ${c.lead.nome}`} onFechar={onFechar}
      rodape={<><button type="button" className="vx-btn" style={{ minHeight: 44 }} onClick={onFechar}>Cancelar</button>
        <button type="button" className="vx-btn vx-btn-primary" style={{ minHeight: 44 }} onClick={async () => {
          const r = await apiPatch(`/leads/${c.lead.id}`, { etapa });
          if (!r || r.error) { aviso?.(r?.error || "Não foi possível atualizar o lead."); return; }
          aviso?.("Etapa do lead atualizada."); onFeito();
        }}>Salvar etapa</button></>}>
      <Campo label="Etapa do funil">{(id) => <select id={id} className="vx-input" style={{ minHeight: 44 }} value={etapa} onChange={(e) => setEtapa(e.target.value)}>{ETAPAS_LEAD.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}</Campo>
    </Modal>
  );
}

function ModalReuniao({ c, aviso, onFechar }) {
  const [f, setF] = useState({ data: "", hora: "10:00", duracao: 30, titulo: `Reunião com ${c.nome}` });
  return (
    <Modal titulo="Agendar reunião" onFechar={onFechar}
      rodape={<><button type="button" className="vx-btn" style={{ minHeight: 44 }} onClick={onFechar}>Cancelar</button>
        <button type="button" className="vx-btn vx-btn-primary" style={{ minHeight: 44 }} disabled={!f.data} onClick={async () => {
          const ini = new Date(`${f.data}T${f.hora}`).getTime();
          const r = await api("/calendario", { title: f.titulo, startAt: ini, endAt: ini + Number(f.duracao) * 60000, leadId: c.lead?.id, meetingType: "sales_call", participants: [{ name: c.nome, role: "lead" }] });
          if (!r || r.error) { aviso?.(r?.error || "Não foi possível agendar."); return; }
          aviso?.("Reunião agendada no Calendário."); onFechar();
        }}>Agendar</button></>}>
      <Campo label="Título">{(id) => <input id={id} className="vx-input" style={{ minHeight: 44 }} value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} />}</Campo>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 8 }}>
        <Campo label="Data">{(id) => <input id={id} type="date" className="vx-input" style={{ minHeight: 44 }} value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} />}</Campo>
        <Campo label="Horário">{(id) => <input id={id} type="time" className="vx-input" style={{ minHeight: 44 }} value={f.hora} onChange={(e) => setF({ ...f, hora: e.target.value })} />}</Campo>
        <Campo label="Duração (min)">{(id) => <select id={id} className="vx-input" style={{ minHeight: 44 }} value={f.duracao} onChange={(e) => setF({ ...f, duracao: e.target.value })}>{[15, 30, 45, 60, 90].map((m) => <option key={m} value={m}>{m}</option>)}</select>}</Campo>
      </div>
    </Modal>
  );
}

function ModalTarefa({ c, aviso, onFechar }) {
  const [f, setF] = useState({ title: `Retornar ${c.nome}`, dueDate: "", priority: "normal" });
  return (
    <Modal titulo="Criar tarefa" onFechar={onFechar}
      rodape={<><button type="button" className="vx-btn" style={{ minHeight: 44 }} onClick={onFechar}>Cancelar</button>
        <button type="button" className="vx-btn vx-btn-primary" style={{ minHeight: 44 }} disabled={!f.title.trim()} onClick={async () => {
          const r = await api("/gestao/tarefas", { title: f.title.trim(), priority: f.priority, dueDate: f.dueDate ? new Date(`${f.dueDate}T12:00`).getTime() : null, description: `Atendimento ${CANAL[c.canal]?.nome} com ${c.nome}.`, vinculo: { tipo: "conversa", id: c.id } });
          if (!r || r.error) { aviso?.(r?.error || "Não foi possível criar a tarefa."); return; }
          aviso?.("Tarefa criada em Gestão de tarefas."); onFechar();
        }}>Criar tarefa</button></>}>
      <Campo label="Título">{(id) => <input id={id} className="vx-input" style={{ minHeight: 44 }} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />}</Campo>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <Campo label="Prazo">{(id) => <input id={id} type="date" className="vx-input" style={{ minHeight: 44 }} value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} />}</Campo>
        <Campo label="Prioridade">{(id) => <select id={id} className="vx-input" style={{ minHeight: 44 }} value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}><option value="low">Baixa</option><option value="normal">Normal</option><option value="high">Alta</option><option value="urgent">Urgente</option></select>}</Campo>
      </div>
    </Modal>
  );
}

function ModalTransferir({ c, q, aviso, onFechar, onFeito }) {
  const [eq, setEq] = useState(null);
  const [sel, setSel] = useState(c.responsavel ? `${c.responsavel.tipo}:${c.responsavel.id}` : "");
  useEffect(() => { api(q(`/canais/conversas/${c.id}/equipe`)).then((r) => setEq(r && !r.error ? r : { internos: [], externos: [] })); }, [c.id, q]);
  return (
    <Modal titulo="Transferir atendimento" onFechar={onFechar}
      rodape={<><button type="button" className="vx-btn" style={{ minHeight: 44 }} onClick={onFechar}>Cancelar</button>
        <button type="button" className="vx-btn vx-btn-primary" style={{ minHeight: 44 }} onClick={async () => {
          const [tipo, id] = sel.split(":");
          const r = await apiPatch(q(`/canais/conversas/${c.id}/atendimento`), { responsavel: sel ? { tipo, id } : null });
          if (!r || r.error) { aviso?.(r?.error || "Não foi possível transferir."); return; }
          aviso?.(sel ? "Atendimento transferido." : "Atendimento sem responsável."); onFeito(r);
        }}>Salvar</button></>}>
      {!eq && <div className="vx-mut">Carregando equipe…</div>}
      {eq && <>
        <label style={{ display: "flex", gap: 8, alignItems: "center", minHeight: 44, fontSize: 13 }}><input type="radio" name="resp" checked={!sel} onChange={() => setSel("")} style={{ width: 20, height: 20 }} /> Sem responsável</label>
        <div className="vx-label">Meu time</div>
        {!eq.internos.length && <div className="vx-mut" style={{ fontSize: 12 }}>Nenhum colaborador interno ativo.</div>}
        {eq.internos.map((m) => <label key={m.id} style={{ display: "flex", gap: 8, alignItems: "center", minHeight: 44, fontSize: 13 }}><input type="radio" name="resp" checked={sel === `interno:${m.id}`} onChange={() => setSel(`interno:${m.id}`)} style={{ width: 20, height: 20 }} />
          {m.nome}{m.cargo ? <span className="vx-mut"> · {m.cargo}</span> : null}{!m.comAcesso && <span className="vx-mut" style={{ fontSize: 11 }}> · sem acesso às redes sociais no Meu time</span>}</label>)}
        <div className="vx-label">Profissionais RYCS</div>
        {!eq.externos.length && <div className="vx-mut" style={{ fontSize: 12 }}>Nenhum profissional aprovado.</div>}
        {eq.externos.map((s) => <label key={s.id} style={{ display: "flex", gap: 8, alignItems: "center", minHeight: 44, fontSize: 13, opacity: s.autorizado ? 1 : 0.6 }}><input type="radio" name="resp" disabled={!s.autorizado} checked={sel === `externo:${s.id}`} onChange={() => setSel(`externo:${s.id}`)} style={{ width: 20, height: 20 }} />
          {s.nome}{!s.autorizado && <span className="vx-mut" style={{ fontSize: 11 }}> · autorize em Contas conectadas</span>}</label>)}
      </>}
    </Modal>
  );
}
