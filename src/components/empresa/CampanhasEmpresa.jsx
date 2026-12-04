import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { Activity, Archive, ChevronDown, CirclePause, ClipboardCheck, FileText, Filter, GitBranch, LayoutGrid, List, Lock, MapPin, Megaphone, MoreHorizontal, Pause, Play, Plus, Rocket, Save, Search, SearchX, ShieldCheck, SlidersHorizontal, Sparkles, Users, UserCheck, Wallet, Clock, Laptop, Building2, AlertCircle, CheckCircle2, Trash2 } from "lucide-react";
import { EditorEtapas } from "./PipelineKanban.jsx";
import { api, apiPatch, apiDelete } from "../../lib/api.js";
import { lerJson, gravarJson, remover as removerArmazenado } from "../../lib/armazenamento.js";
import { campanhaPodeSerPublicada, saldoDisponivel } from "../../../shared/empresa.js";
import { money } from "../../lib/utils.js";
import { ACOES, ORDEM_ACOES } from "../../lib/constants.js";
import NovaCampanha from "./NovaCampanha.jsx";
import RotaPaises from "../ui/RotaPaises.jsx";
import CampaignsDashboard from "./CampaignsDashboard.jsx";
import CampaignDetail from "./CampaignDetail.jsx";
import AbastecerCaixa from "./AbastecerCaixa.jsx";
import { MODELOS_TRABALHO, STATUS_CAMPANHA_V2, OBJETIVOS_UI, diagnosticoCampanha, migrarCampanhaAntiga } from "../../../shared/campaignEngine.js";
import { FUNCOES } from "../../../shared/funcoes.js";

// ── Status config (V2 — cores derivadas de STATUS_CAMPANHA_V2) ───────
const V2_COR = Object.fromEntries(STATUS_CAMPANHA_V2.map((s) => [s.id, s.cor]));
const STATUS_CONFIG = {
  ativa:     { label: "Publicada",  bg: "#DCFCE7", color: V2_COR.ativa     || "#16A34A" },
  rascunho:  { label: "Rascunho",   bg: "var(--surface-2)", color: V2_COR.rascunho  || "#8496B4" },
  pausada:   { label: "Pausada",    bg: "#FEF9C3", color: V2_COR.pausada   || "#F59E0B" },
  encerrada: { label: "Encerrada",  bg: "var(--surface-2)", color: V2_COR.encerrada || "#EF4444" },
  cancelada: { label: "Cancelada",  bg: "#FEE2E2", color: "#DC2626" },
  arquivada: { label: "Arquivada",  bg: "var(--surface-2)", color: V2_COR.arquivada || "#6B7280" },
};

const FILTROS_STATUS = [
  ["", "Todas"],
  ["rascunho", "Rascunho"],
  ["ativa", "Publicadas"],
  ["pausada", "Pausadas"],
  ["encerrada", "Encerradas"],
  ["cancelada", "Canceladas"],
];

function StatusBadge({ status }) {
  const cfg = STATUS_CONFIG[status] || { label: status, bg: "var(--surface-2)", color: "var(--muted)" };
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5, fontWeight: 600, padding: "3px 9px", borderRadius: 20, background: cfg.bg, color: cfg.color }}>
      <span style={{ width: 6, height: 6, borderRadius: "50%", background: cfg.color, flexShrink: 0 }} />
      {cfg.label}
    </span>
  );
}

function MetricChip({ icon: Icon, label }) {
  if (!label) return null;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, color: "var(--muted)" }}>
      <Icon size={12} strokeWidth={2} />
      {label}
    </span>
  );
}

function MenuCampanha({ campanha, onVisualizar, onEditar, onArquivar, onExcluir, onStatus }) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!aberto) return;
    const fechar = (e) => { if (ref.current && !ref.current.contains(e.target)) setAberto(false); };
    document.addEventListener("mousedown", fechar);
    return () => document.removeEventListener("mousedown", fechar);
  }, [aberto]);

  const arquivavel = campanha.status !== "encerrada" && campanha.status !== "cancelada";
  const opcoes = [
    { label: "Visualizar", acao: () => { setAberto(false); onVisualizar?.(campanha); } },
    { label: "Editar", acao: () => { setAberto(false); onEditar(campanha); } },
    campanha.status === "ativa" && { label: "Pausar", acao: () => { setAberto(false); onStatus?.(campanha, "pausada"); } },
    campanha.status === "pausada" && { label: "Retomar", acao: () => { setAberto(false); onStatus?.(campanha, "ativa"); } },
    arquivavel && { label: "Arquivar", acao: () => { setAberto(false); onArquivar(campanha); }, cor: "var(--muted)" },
    { label: "Excluir", acao: () => { setAberto(false); onExcluir(campanha); }, cor: "var(--red)" },
  ].filter(Boolean);

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button
        className="vx-btn vx-btn-ghost vx-btn-sm"
        onClick={(e) => { e.stopPropagation(); setAberto((v) => !v); }}
        style={{ padding: "4px 6px", lineHeight: 1, color: "var(--muted)" }}
        title="Mais opções"
      >
        <MoreHorizontal size={16} strokeWidth={2} />
      </button>
      {aberto && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            position: "absolute", top: "calc(100% + 4px)", right: 0, zIndex: 50,
            background: "var(--surface)", border: "1px solid var(--border)",
            borderRadius: "var(--radius-sm)", boxShadow: "0 4px 16px rgba(0,0,0,.12)",
            minWidth: 140, overflow: "hidden",
          }}
        >
          {opcoes.map(({ label, acao, cor }) => (
            <button
              key={label}
              onClick={acao}
              style={{
                display: "block", width: "100%", textAlign: "left",
                padding: "9px 14px", border: "none", background: "transparent",
                fontSize: 13, cursor: "pointer", color: cor || "var(--ink)",
                transition: "background .1s",
              }}
              onMouseEnter={(e) => { e.currentTarget.style.background = "var(--surface-2)"; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// Submissões "em execução": enviadas e ainda no fluxo, antes da decisão final.
const EM_EXECUCAO = ["analisando", "ia_aprovado", "revisao", "conferido"];
const FUNCAO_LABEL = Object.fromEntries(Object.entries(FUNCOES).map(([k, f]) => [k, f.nome]));
const MODELO_ICON = { remoto: Laptop, presencial: MapPin, hibrido: Building2 };
const MODELO_LABEL = Object.fromEntries(Object.entries(MODELOS_TRABALHO).map(([k, m]) => [k, m.nome]));
const FILTROS_MODELO = [["", "Todos"], ...Object.entries(MODELOS_TRABALHO).map(([k, m]) => [k, m.nome])];
const FILTROS_FUNCAO = [["", "Todas"], ...Object.entries(FUNCOES).filter(([k]) => k !== "sem-exp").map(([k, f]) => [k, f.nome])];

// Menu "+ Nova campanha": um botão só, com IA e manual no dropdown.
function NovaCampanhaMenu({ onCriar }) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!aberto) return;
    const fechar = (e) => { if (ref.current && !ref.current.contains(e.target)) setAberto(false); };
    document.addEventListener("mousedown", fechar);
    return () => document.removeEventListener("mousedown", fechar);
  }, [aberto]);

  const opcoes = [
    { Icon: Sparkles, titulo: "Criar com IA", desc: "Estruture sua campanha com inteligência artificial.", ia: true },
    { Icon: SlidersHorizontal, titulo: "Criar manualmente", desc: "Configure sua campanha do zero.", ia: false },
  ];

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button type="button" className="vx-btn vx-btn-primary" aria-expanded={aberto}
        style={{ display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap" }}
        onClick={() => setAberto((v) => !v)}>
        <Plus size={15} /> Nova campanha <ChevronDown size={14} style={{ transition: "transform .15s", transform: aberto ? "rotate(180deg)" : "none" }} />
      </button>
      {aberto && (
        <div style={{ position: "absolute", top: "calc(100% + 6px)", right: 0, zIndex: 60, width: 288,
          background: "var(--surface-solid)", border: "1px solid var(--border)", borderRadius: 12,
          boxShadow: "0 12px 32px rgba(17,24,39,.14)", overflow: "hidden", padding: 6 }}>
          {opcoes.map(({ Icon, titulo, desc, ia }) => (
            <button key={titulo} type="button" onClick={() => { setAberto(false); onCriar(ia); }}
              style={{ display: "flex", gap: 11, width: "100%", textAlign: "left", padding: "10px 11px",
                border: "none", background: "transparent", borderRadius: 9, cursor: "pointer", transition: "background .15s" }}
              onMouseEnter={(e) => { e.currentTarget.style.background = "var(--surface-2)"; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}>
              <span style={{ width: 32, height: 32, borderRadius: 8, background: "var(--brand-50)", color: "var(--brand)", display: "grid", placeItems: "center", flexShrink: 0 }}><Icon size={16} /></span>
              <span>
                <span style={{ display: "block", fontSize: 13.5, fontWeight: 600, color: "var(--ink)" }}>{titulo}</span>
                <span style={{ display: "block", fontSize: 11.5, color: "var(--muted)", marginTop: 2, lineHeight: 1.35 }}>{desc}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// Card indicador do topo (Campanhas ativas, Candidaturas pendentes, Tarefas em execução).
function IndicadorTopo({ label, valor, descricao, Icon, destaque }) {
  return (
    <div style={{ background: "var(--surface)", border: `1px solid ${destaque ? "var(--brand-200)" : "var(--border)"}`, borderRadius: 12, padding: "15px 16px" }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}>
        <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: ".06em", textTransform: "uppercase", color: "var(--muted)" }}>{label}</span>
        <Icon size={16} strokeWidth={2} color={destaque ? "var(--brand)" : "var(--muted)"} aria-hidden="true" />
      </div>
      <div style={{ fontSize: 27, fontWeight: 500, color: destaque ? "var(--brand)" : "var(--ink)", fontVariantNumeric: "tabular-nums", letterSpacing: "-.04em", lineHeight: 1, marginTop: 8 }}>{valor}</div>
      {descricao && <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 2 }}>{descricao}</div>}
    </div>
  );
}

// Mini-indicadores reais de uma campanha.
function statsDe(c, porCampanha) {
  const cands = c.candidaturas || [];
  const ex = porCampanha.get(c.id) || { concluidas: 0, emExecucao: 0 };
  return {
    recebidas: cands.length,
    ativos: cands.filter((a) => a.status === "aprovado").length,
    pendentes: cands.filter((a) => a.status === "pendente").length,
    concluidas: ex.concluidas,
  };
}

function MiniIndicadores({ s }) {
  const itens = [
    ["Candidaturas", s.recebidas],
    ["Profiss. ativos", s.ativos],
    ["Tarefas concl.", s.concluidas],
  ];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
      {itens.map(([label, val]) => (
        <div key={label} style={{ background: "var(--surface-2)", borderRadius: 9, padding: "9px 10px", textAlign: "center" }}>
          <div style={{ fontSize: 18, fontWeight: 600, color: "var(--ink)", fontVariantNumeric: "tabular-nums", letterSpacing: "-.04em" }}>{val}</div>
          <div style={{ fontSize: 10, color: "var(--muted)", marginTop: 1, textTransform: "uppercase", letterSpacing: ".03em" }}>{label}</div>
        </div>
      ))}
    </div>
  );
}

function ModeloBadge({ modelo }) {
  if (!modelo) return null;
  const Ic = MODELO_ICON[modelo] || Laptop;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, fontWeight: 500, padding: "2px 8px", borderRadius: 12, background: "var(--surface-2)", color: "var(--muted)" }}>
      <Ic size={11} /> {MODELO_LABEL[modelo] || modelo}
    </span>
  );
}

function ObjetivoLabel({ objetivoUI }) {
  if (!objetivoUI) return null;
  const obj = OBJETIVOS_UI[objetivoUI];
  if (!obj) return null;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, fontWeight: 500, padding: "2px 8px", borderRadius: 12, background: "var(--brand-50)", color: "var(--brand)" }}>
      {obj.nome}
    </span>
  );
}

function InfoCampanha({ c }) {
  const chips = [
    c.funcao && [Users, FUNCAO_LABEL[c.funcao] || c.funcao.toUpperCase()],
    c.regiao && [MapPin, c.regiao],
    c.duracaoDias && [Clock, `${c.duracaoDias} dias`],
  ].filter(Boolean);
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 10px", alignItems: "center" }}>
      <ModeloBadge modelo={c.modeloTrabalho} />
      <ObjetivoLabel objetivoUI={c.objetivoUI} />
      {chips.map(([Icon, label], i) => <MetricChip key={i} icon={Icon} label={label} />)}
    </div>
  );
}

// Liga/desliga de candidaturas, no topo do card ao lado do menu. On = abertas
// (recebendo profissionais); off = encerradas.
function ToggleCandidaturas({ c, onToggle }) {
  const aberta = c.candidaturasAbertas !== false;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={aberta}
      title={aberta ? "Candidaturas abertas — clique para encerrar" : "Candidaturas encerradas — clique para reabrir"}
      aria-label={aberta ? "Encerrar candidaturas" : "Reabrir candidaturas"}
      onClick={(e) => { e.stopPropagation(); onToggle?.(c); }}
      style={{ display: "inline-flex", alignItems: "center", gap: 6, border: "none", background: "transparent", cursor: "pointer", padding: "2px 4px" }}
    >
      <UserCheck size={14} color={aberta ? "var(--brand)" : "var(--muted)"} strokeWidth={2.2} />
      <span style={{ position: "relative", width: 32, height: 18, borderRadius: 999, flexShrink: 0, background: aberta ? "var(--brand)" : "var(--surface-3, #cbd5e1)", transition: "background .18s" }}>
        <span style={{ position: "absolute", top: 2, left: aberta ? 16 : 2, width: 14, height: 14, borderRadius: "50%", background: "#fff", boxShadow: "0 1px 2px rgba(0,0,0,.25)", transition: "left .18s" }} />
      </span>
    </button>
  );
}

// Etapas do wizard (espelham PASSOS_CURTOS de NovaCampanha, índices 0-6)
// Mesmas 10 etapas do assistente (NovaCampanha). A lista antiga tinha 7 e o
// card mostrava "Tipo de campanha" para rascunho parado na Revisão.
const PASSOS_WIZARD = [
  "Tipo de campanha",
  "O que você precisa?",
  "Como vai funcionar?",
  "Configurações",
  "Qualificação de leads",
  "Comprovação",
  "Quem vai trabalhar?",
  "Gestão e validação",
  "Pagamentos",
  "Revisão",
];

// Progresso baseado na etapa em que o rascunho foi salvo pela última vez.
function progressoRascunho(c) {
  const passo = Number(c.passoWizard) || 0;
  return Math.min(100, Math.round((passo / (PASSOS_WIZARD.length - 1)) * 100));
}

function dataEdicao(c) {
  const t = Number(c.atualizadoEm || c.criadoEm || 0);
  if (!t) return "";
  try { return new Date(t).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }); } catch { return ""; }
}

const nomeRascunho = (c) => (c.titulo && c.titulo.trim() && c.titulo !== "Campanha sem título") ? c.titulo : "Campanha sem título";

function CampanhaRascunhoCard({ c, onContinuar, onExcluir, menu }) {
  const pct = progressoRascunho(c);
  const etapa = PASSOS_WIZARD[Number(c.passoWizard) || 0] || PASSOS_WIZARD[0];
  const quando = dataEdicao(c);
  return (
    <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 14, padding: 16, display: "flex", flexDirection: "column", gap: 12, transition: "border-color .15s, box-shadow .15s" }}
      onMouseEnter={(e) => { e.currentTarget.style.borderColor = "var(--brand-200)"; e.currentTarget.style.boxShadow = "0 4px 18px rgba(17,24,39,.05)"; }}
      onMouseLeave={(e) => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.boxShadow = "none"; }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <StatusBadge status="rascunho" />
        {menu}
      </div>
      <div onClick={() => onContinuar(c)} style={{ cursor: "pointer", flex: 1 }}>
        <div style={{ fontSize: 15.5, fontWeight: 700, color: "var(--ink)", lineHeight: 1.3, letterSpacing: -0.2, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{nomeRascunho(c)}</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 10px", alignItems: "center", marginTop: 6 }}>
          {c.funcao && <MetricChip icon={Users} label={FUNCAO_LABEL[c.funcao] || c.funcao.toUpperCase()} />}
          <MetricChip icon={FileText} label={`Etapa: ${etapa}`} />
        </div>
      </div>
      {/* Progresso real */}
      <div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--muted)", marginBottom: 4 }}>
          <span>Progresso</span><span style={{ fontVariantNumeric: "tabular-nums" }}>{pct}%</span>
        </div>
        <div style={{ height: 6, borderRadius: 999, background: "var(--surface-2)", overflow: "hidden" }}>
          <div style={{ width: `${pct}%`, height: "100%", background: "var(--brand)", transition: "width .2s" }} />
        </div>
      </div>
      {quando && <div style={{ fontSize: 11, color: "var(--muted)" }}>Última edição: {quando}</div>}
      <div style={{ display: "flex", gap: 8 }}>
        <button className="vx-btn vx-btn-primary vx-btn-sm" style={{ flex: 1, justifyContent: "center" }} onClick={() => onContinuar(c)}>Continuar edição</button>
        <button className="vx-btn vx-btn-sm" style={{ justifyContent: "center", whiteSpace: "nowrap", color: "var(--red)" }} onClick={() => onExcluir(c)}>
          <Trash2 size={13} /> Excluir
        </button>
      </div>
    </div>
  );
}

function CampanhaCard({ c, s, paisEmpresa, onAbrir, onCandidaturas, onToggleCandidaturas, menu }) {
  return (
    <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 14, padding: 16, display: "flex", flexDirection: "column", gap: 12, transition: "border-color .15s, box-shadow .15s" }}
      onMouseEnter={(e) => { e.currentTarget.style.borderColor = "var(--brand-200)"; e.currentTarget.style.boxShadow = "0 4px 18px rgba(17,24,39,.05)"; }}
      onMouseLeave={(e) => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.boxShadow = "none"; }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <StatusBadge status={c.status} />
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <ToggleCandidaturas c={c} onToggle={onToggleCandidaturas} />
          {menu}
        </div>
      </div>
      <div onClick={() => onAbrir(c)} style={{ cursor: "pointer", flex: 1 }}>
        <div style={{ fontSize: 15.5, fontWeight: 700, color: "var(--ink)", lineHeight: 1.3, letterSpacing: -0.2, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{c.titulo || "Sem título"}</div>
        <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 4, lineHeight: 1.45, minHeight: 34, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{c.descricao || c.objetivo || "Sem descrição."}</div>
        <div style={{ marginTop: 10 }}><InfoCampanha c={c} /></div>
        <div style={{ marginTop: 8 }}><RotaPaises campanha={c} paisEmpresa={paisEmpresa} /></div>
      </div>
      <MiniIndicadores s={s} />
      <div style={{ display: "flex", gap: 8 }}>
        <button className="vx-btn vx-btn-primary vx-btn-sm" style={{ flex: 1, justifyContent: "center" }} onClick={() => onAbrir(c)}>Gerenciar campanha</button>
        <button className="vx-btn vx-btn-sm" style={{ justifyContent: "center", whiteSpace: "nowrap" }} onClick={() => onCandidaturas(c)}>
          Candidaturas{s.pendentes > 0 && <span style={{ marginLeft: 6, fontSize: 10.5, fontWeight: 700, padding: "1px 6px", borderRadius: 20, background: "var(--brand-50)", color: "var(--brand)" }}>{s.pendentes}</span>}
        </button>
      </div>
    </div>
  );
}

function CampanhaRow({ c, s, onAbrir, onCandidaturas, onToggleCandidaturas, menu }) {
  const col = (val, label) => (
    <div style={{ textAlign: "center", minWidth: 70 }}>
      <div style={{ fontSize: 15, fontWeight: 600, color: "var(--ink)", fontVariantNumeric: "tabular-nums", letterSpacing: "-.04em" }}>{val}</div>
      <div style={{ fontSize: 10, color: "var(--muted)", textTransform: "uppercase", letterSpacing: ".03em" }}>{label}</div>
    </div>
  );
  return (
    <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12, padding: "12px 14px", display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
      <div onClick={() => onAbrir(c)} style={{ flex: "1 1 160px", minWidth: 0, cursor: "pointer" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <StatusBadge status={c.status} />
        </div>
        <div style={{ fontSize: 14, fontWeight: 600, color: "var(--ink)", marginTop: 5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.titulo || "Sem título"}</div>
      </div>
      <div style={{ display: "flex", gap: 18, flexWrap: "wrap" }}>
        {col(s.recebidas, "Candidat.")}
        {col(s.ativos, "Ativos")}
        {col(s.concluidas, "Concl.")}
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end", flex: "1 1 auto" }}>
        <button className="vx-btn vx-btn-sm" onClick={() => onCandidaturas(c)} style={{ whiteSpace: "nowrap" }}>
          Candidaturas{s.pendentes > 0 && <span style={{ marginLeft: 6, fontSize: 10.5, fontWeight: 700, padding: "1px 6px", borderRadius: 20, background: "var(--brand-50)", color: "var(--brand)" }}>{s.pendentes}</span>}
        </button>
        <button className="vx-btn vx-btn-primary vx-btn-sm" onClick={() => onAbrir(c)} style={{ whiteSpace: "nowrap" }}>Gerenciar</button>
        <ToggleCandidaturas c={c} onToggle={onToggleCandidaturas} />
        {menu}
      </div>
    </div>
  );
}

const VISTA_KEY = "rycs-campanhas-vista";

function CampanhaLista({ paisEmpresa, campanhas, submissions, onAbrir, onEditar, onCriar, onArquivar, onExcluir, onToggleCandidaturas, onStatus, onCandidaturas, onContinuar, filtroBar }) {
  const [filtro, setFiltro] = useState("");
  const [filtroModelo, setFiltroModelo] = useState("");
  const [filtroFuncao, setFiltroFuncao] = useState("");
  const [arquivadas, setArquivadas] = useState(false);
  const [busca, setBusca] = useState("");
  const [buscaDeb, setBuscaDeb] = useState("");
  const [vista, setVista] = useState(() => (lerJson(VISTA_KEY, "grade") === "lista" ? "lista" : "grade"));
  const [operacoes, setOperacoes] = useState([]);
  const [verOperacoes, setVerOperacoes] = useState(false);
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const filtrosRef = useRef(null);

  useEffect(() => {
    if (!filtrosAbertos) return;
    const fechar = (e) => { if (filtrosRef.current && !filtrosRef.current.contains(e.target)) setFiltrosAbertos(false); };
    document.addEventListener("mousedown", fechar);
    return () => document.removeEventListener("mousedown", fechar);
  }, [filtrosAbertos]);

  useEffect(() => {
    api("/operacoes").then((r) => { if (Array.isArray(r)) setOperacoes(r); }).catch(() => {});
  }, [campanhas.length]);

  useEffect(() => { const t = setTimeout(() => setBuscaDeb(busca.trim().toLowerCase()), 200); return () => clearTimeout(t); }, [busca]);
  const trocarVista = (v) => { setVista(v); gravarJson(VISTA_KEY, v); };

  const porCampanha = useMemo(() => {
    const m = new Map();
    for (const sub of submissions) {
      const e = m.get(sub.campaignId) || { concluidas: 0, emExecucao: 0 };
      if (sub.status === "liberado") e.concluidas++;
      else if (EM_EXECUCAO.includes(sub.status)) e.emExecucao++;
      m.set(sub.campaignId, e);
    }
    return m;
  }, [submissions]);

  const counts = useMemo(() => Object.fromEntries(
    FILTROS_STATUS.slice(1).map(([k]) => [k, campanhas.filter((c) => c.status === k).length])
  ), [campanhas]);

  // Indicadores do topo (dados reais)
  const ativas = campanhas.filter((c) => c.status === "ativa").length;
  // Profissionais trabalhando: distintos aprovados nas campanhas publicadas.
  const profissionaisTrabalhando = useMemo(() => {
    const set = new Set();
    for (const c of campanhas) if (c.status === "ativa") for (const a of (c.candidaturas || [])) if (a.status === "aprovado") set.add(a.sellerId);
    return set.size;
  }, [campanhas]);
  const tarefasExecucao = submissions.filter((sub) => EM_EXECUCAO.includes(sub.status)).length;

  // Arquivadas (encerrada/cancelada) só aparecem quando o usuário pede.
  const ARQUIVADAS = ["encerrada", "cancelada"];
  const visiveis = useMemo(() => {
    let r = campanhas;
    if (arquivadas) r = r.filter((c) => ARQUIVADAS.includes(c.status));
    else r = r.filter((c) => !ARQUIVADAS.includes(c.status));
    if (filtro) r = r.filter((c) => c.status === filtro);
    if (filtroModelo) r = r.filter((c) => c.modeloTrabalho === filtroModelo);
    if (filtroFuncao) r = r.filter((c) => c.funcao === filtroFuncao);
    if (buscaDeb) r = r.filter((c) => [c.titulo, c.objetivo, c.descricao, c.regiao, c.funcao]
      .some((v) => String(v || "").toLowerCase().includes(buscaDeb)));
    return r;
  }, [campanhas, arquivadas, filtro, filtroModelo, filtroFuncao, buscaDeb]);

  const pills = arquivadas
    ? FILTROS_STATUS.filter(([k]) => k === "" || ARQUIVADAS.includes(k))
    : FILTROS_STATUS.filter(([k]) => !ARQUIVADAS.includes(k));

  const menuDe = (c) => (
    <MenuCampanha campanha={c} onVisualizar={onAbrir} onEditar={onEditar} onArquivar={onArquivar}
      onExcluir={onExcluir} onStatus={onStatus} />
  );

  return (
    <div className="vx-fade">
      {/* Cabeçalho */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 18, gap: 12, flexWrap: "wrap" }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700, color: "var(--ink)", margin: "0 0 4px", letterSpacing: -0.4 }}>Campanhas</h1>
          <p style={{ fontSize: 13, color: "var(--muted)", margin: 0 }}>Crie, acompanhe e gerencie suas operações comerciais.</p>
        </div>
        {campanhas.length > 0 && <NovaCampanhaMenu onCriar={onCriar} />}
      </div>

      {/* Linha 1 — indicadores */}
      {campanhas.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 190px), 1fr))", gap: 12, marginBottom: 16 }}>
          <IndicadorTopo label="Campanhas ativas" valor={ativas} descricao="Operações em andamento" Icon={Megaphone} />
          <IndicadorTopo label="Profissionais trabalhando" valor={profissionaisTrabalhando} descricao="Ativos nas campanhas publicadas" Icon={UserCheck} />
          <IndicadorTopo label="Tarefas em execução" valor={tarefasExecucao} descricao="Atividades em andamento" Icon={Activity} />
        </div>
      )}

      {/* Operações vinculadas */}
      {operacoes.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <button type="button" className="vx-btn vx-btn-sm" onClick={() => setVerOperacoes((v) => !v)}
            style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: verOperacoes ? 10 : 0 }}>
            <GitBranch size={14} /> Operações vinculadas
            <span style={{ fontSize: 10.5, fontWeight: 700, padding: "1px 6px", borderRadius: 20, background: "var(--brand-50)", color: "var(--brand)" }}>{operacoes.length}</span>
            <ChevronDown size={13} style={{ transform: verOperacoes ? "rotate(180deg)" : "none", transition: "transform .15s" }} />
          </button>
          {verOperacoes && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 280px), 1fr))", gap: 10 }}>
              {operacoes.map((op) => {
                const campanhasOp = campanhas.filter((c) => c.operacaoId === op.id);
                const ativasOp = campanhasOp.filter((c) => c.status === "ativa").length;
                const profsOp = new Set();
                campanhasOp.forEach((c) => (c.candidaturas || []).filter((a) => a.status === "aprovado").forEach((a) => profsOp.add(a.sellerId)));
                return (
                  <div key={op.id} style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12, padding: 14 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                      <div style={{ width: 32, height: 32, borderRadius: 8, background: "var(--brand-50)", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--brand)" }}>
                        <GitBranch size={15} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 600, color: "var(--ink)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{op.nome}</div>
                        <div style={{ fontSize: 11.5, color: "var(--muted)" }}>{campanhasOp.length} campanha{campanhasOp.length !== 1 ? "s" : ""}</div>
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 12, fontSize: 12, color: "var(--muted)" }}>
                      <span style={{ display: "flex", alignItems: "center", gap: 4 }}><Play size={11} /> {ativasOp} ativa{ativasOp !== 1 ? "s" : ""}</span>
                      <span style={{ display: "flex", alignItems: "center", gap: 4 }}><Users size={11} /> {profsOp.size} profissiona{profsOp.size !== 1 ? "is" : "l"}</span>
                    </div>
                    {campanhasOp.length > 0 && (
                      <div style={{ marginTop: 8, display: "flex", flexWrap: "wrap", gap: 4 }}>
                        {campanhasOp.slice(0, 4).map((c) => (
                          <button key={c.id} onClick={() => onAbrir(c)} className="vx-btn" style={{ padding: "2px 8px", fontSize: 11, borderRadius: 6 }}>
                            {(c.titulo || "Sem título").slice(0, 20)}{c.titulo?.length > 20 ? "…" : ""}
                          </button>
                        ))}
                        {campanhasOp.length > 4 && <span style={{ fontSize: 11, color: "var(--muted)", alignSelf: "center" }}>+{campanhasOp.length - 4}</span>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Linha 2 — busca, período, arquivadas, vista */}
      {campanhas.length > 0 && (
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
          <div style={{ position: "relative", flex: 1, minWidth: 200 }}>
            <Search size={15} style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)", color: "var(--muted)" }} />
            <input className="vx-input" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar campanhas..."
              style={{ paddingLeft: 34, width: "100%", height: "auto", padding: "9px 12px 9px 34px" }} />
          </div>
          {filtroBar}
          <div ref={filtrosRef} style={{ position: "relative" }}>
            <button type="button" className="vx-btn" onClick={() => setFiltrosAbertos((v) => !v)}
              style={{ display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap",
                borderColor: (filtro || filtroModelo || filtroFuncao) ? "var(--brand)" : undefined,
                color: (filtro || filtroModelo || filtroFuncao) ? "var(--brand)" : undefined }}>
              <Filter size={14} /> Filtros
              {(filtro || filtroModelo || filtroFuncao) && (
                <span style={{ fontSize: 10.5, fontWeight: 700, padding: "1px 6px", borderRadius: 20, background: "var(--brand)", color: "#fff" }}>
                  {[filtro, filtroModelo, filtroFuncao].filter(Boolean).length}
                </span>
              )}
              <ChevronDown size={13} style={{ transform: filtrosAbertos ? "rotate(180deg)" : "none", transition: "transform .15s" }} />
            </button>
            {filtrosAbertos && (
              <div style={{ position: "absolute", top: "calc(100% + 6px)", left: 0, zIndex: 50,
                background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12,
                padding: "14px 16px", minWidth: 320, boxShadow: "0 8px 24px rgba(0,0,0,.12)",
                display: "flex", flexDirection: "column", gap: 10 }}>
                {/* Status */}
                <div style={{ fontSize: 11, fontWeight: 600, color: "var(--muted)", textTransform: "uppercase", letterSpacing: 0.5 }}>Status</div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {pills.map(([key, label]) => {
                    const on = filtro === key;
                    const total = key ? counts[key] : (arquivadas ? counts["encerrada"] + counts["cancelada"] : campanhas.length - counts["encerrada"] - counts["cancelada"]);
                    return (
                      <button key={key || "todas"} onClick={() => setFiltro(key)}
                        style={{ display: "inline-flex", alignItems: "center", gap: 5, whiteSpace: "nowrap",
                          padding: "5px 12px", borderRadius: 20, border: `1px solid ${on ? "var(--brand)" : "var(--border)"}`,
                          background: on ? "var(--brand)" : "#fff", cursor: "pointer",
                          fontSize: 12.5, fontWeight: on ? 600 : 400, color: on ? "#fff" : "var(--ink)", transition: "all .15s" }}>
                        {label}{total > 0 && <span style={{ fontSize: 11, opacity: on ? 0.85 : 0.6 }}>{total}</span>}
                      </button>
                    );
                  })}
                </div>
                {/* Modelo + função */}
                {(filtroModelo || filtroFuncao || campanhas.some((c) => c.modeloTrabalho)) && (<>
                  <div style={{ borderTop: "1px solid var(--border)", paddingTop: 10 }}>
                    <div style={{ fontSize: 11, fontWeight: 600, color: "var(--muted)", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 8 }}>Modelo & Função</div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {FILTROS_MODELO.map(([key, label]) => {
                        const on = filtroModelo === key;
                        return (
                          <button key={`m-${key || "all"}`} onClick={() => setFiltroModelo(key)}
                            style={{ display: "inline-flex", alignItems: "center", gap: 4, whiteSpace: "nowrap",
                              padding: "4px 10px", borderRadius: 16, border: `1px solid ${on ? "var(--brand)" : "var(--border)"}`,
                              background: on ? "var(--brand-50)" : "#fff", cursor: "pointer",
                              fontSize: 11.5, fontWeight: on ? 600 : 400, color: on ? "var(--ink)" : "var(--muted)", transition: "all .15s" }}>
                            {key && (MODELO_ICON[key] ? (() => { const Ic = MODELO_ICON[key]; return <Ic size={11} />; })() : null)}
                            {label}
                          </button>
                        );
                      })}
                      <span style={{ width: 1, height: 20, background: "var(--border)", margin: "0 4px", alignSelf: "center" }} />
                      {FILTROS_FUNCAO.map(([key, label]) => {
                        const on = filtroFuncao === key;
                        return (
                          <button key={`f-${key || "all"}`} onClick={() => setFiltroFuncao(key)}
                            style={{ display: "inline-flex", alignItems: "center", gap: 4, whiteSpace: "nowrap",
                              padding: "4px 10px", borderRadius: 16, border: `1px solid ${on ? "var(--brand)" : "var(--border)"}`,
                              background: on ? "var(--brand-50)" : "#fff", cursor: "pointer",
                              fontSize: 11.5, fontWeight: on ? 600 : 400, color: on ? "var(--ink)" : "var(--muted)", transition: "all .15s" }}>
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>)}
                {/* Limpar filtros */}
                {(filtro || filtroModelo || filtroFuncao) && (
                  <button type="button" onClick={() => { setFiltro(""); setFiltroModelo(""); setFiltroFuncao(""); }}
                    style={{ alignSelf: "flex-start", fontSize: 12, color: "var(--brand)", background: "none", border: "none", cursor: "pointer", padding: "4px 0", fontWeight: 500 }}>
                    Limpar filtros
                  </button>
                )}
              </div>
            )}
          </div>
          <button type="button" className="vx-btn" aria-pressed={arquivadas}
            style={{ display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap", borderColor: arquivadas ? "var(--brand)" : undefined, color: arquivadas ? "var(--brand)" : undefined }}
            onClick={() => { setArquivadas((v) => !v); setFiltro(""); }}>
            <Archive size={14} /> Arquivadas
            {(counts["encerrada"] + counts["cancelada"]) > 0 && <span style={{ fontSize: 10.5, fontWeight: 700, padding: "1px 6px", borderRadius: 20, background: "var(--surface-2)", color: "var(--muted)" }}>{counts["encerrada"] + counts["cancelada"]}</span>}
          </button>
          <div style={{ display: "flex", border: "1px solid var(--border)", borderRadius: 9, overflow: "hidden" }}>
            {[["grade", LayoutGrid], ["lista", List]].map(([v, Icon]) => (
              <button key={v} type="button" onClick={() => trocarVista(v)} aria-label={v === "grade" ? "Grade" : "Lista"} title={v === "grade" ? "Grade" : "Lista"}
                style={{ display: "grid", placeItems: "center", width: 34, height: 34, border: "none", cursor: "pointer",
                  background: vista === v ? "var(--brand-50)" : "transparent", color: vista === v ? "var(--brand)" : "var(--muted)" }}>
                <Icon size={15} />
              </button>
            ))}
          </div>
        </div>
      )}


      {/* Estado vazio — nenhuma campanha criada */}
      {campanhas.length === 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))", gap: 14 }}>
          <div onClick={() => onCriar(false)}
            style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 16, padding: 24, cursor: "pointer", display: "flex", flexDirection: "column", gap: 10, transition: "border-color .15s" }}
            onMouseEnter={(e) => { e.currentTarget.style.borderColor = "var(--brand)"; }}
            onMouseLeave={(e) => { e.currentTarget.style.borderColor = "var(--border)"; }}>
            <div style={{ width: 44, height: 44, borderRadius: 12, background: "var(--surface-2)", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--brand)" }}><SlidersHorizontal size={20} /></div>
            <h3 className="vx-disp" style={{ fontSize: 17, margin: 0 }}>Criar campanha manual</h3>
            <p style={{ fontSize: 13, color: "var(--muted)", margin: 0, lineHeight: 1.6, flex: 1 }}>Você monta a campanha do zero — objetivo, tarefas, remuneração e critérios. Controle total sobre cada detalhe.</p>
            <button className="vx-btn vx-btn-block" style={{ marginTop: 4 }}><SlidersHorizontal size={14} /> Criar manual</button>
          </div>
          <div onClick={() => onCriar(true)}
            style={{ background: "var(--brand-50)", border: "1.5px solid var(--brand-200)", borderRadius: 16, padding: 24, cursor: "pointer", display: "flex", flexDirection: "column", gap: 10, transition: "border-color .15s" }}
            onMouseEnter={(e) => { e.currentTarget.style.borderColor = "var(--brand)"; }}
            onMouseLeave={(e) => { e.currentTarget.style.borderColor = "var(--brand-200)"; }}>
            <div style={{ width: 44, height: 44, borderRadius: 12, background: "var(--brand-100)", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--brand)" }}><Sparkles size={20} /></div>
            <h3 className="vx-disp" style={{ fontSize: 17, margin: 0 }}>Criar campanha com IA</h3>
            <p style={{ fontSize: 13, color: "var(--muted)", margin: 0, lineHeight: 1.6, flex: 1 }}>A inteligência artificial monta a campanha com base no seu negócio — você só revisa. Disponível em todos os planos, inclusive o gratuito.</p>
            <button className="vx-btn vx-btn-primary vx-btn-block"><Sparkles size={14} /> Criar com IA</button>
          </div>
        </div>
      )}

      {/* Nenhum resultado para busca/filtro */}
      {campanhas.length > 0 && visiveis.length === 0 && (
        <div style={{ textAlign: "center", padding: "48px 20px", background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 14 }}>
          <SearchX size={28} color="var(--muted)" style={{ marginBottom: 10 }} />
          <div style={{ fontSize: 14.5, fontWeight: 600, color: "var(--ink)", marginBottom: 4 }}>Nenhuma campanha encontrada</div>
          <p style={{ fontSize: 13, color: "var(--muted)", margin: "0 0 12px" }}>Tente ajustar os filtros ou o termo pesquisado.</p>
          <button className="vx-btn vx-btn-sm" onClick={() => { setBusca(""); setFiltro(""); setArquivadas(false); }}>Limpar filtros</button>
        </div>
      )}

      {/* Lista de campanhas */}
      {visiveis.length > 0 && (vista === "grade" ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 300px), 1fr))", gap: 12 }}>
          {visiveis.map((c) => (
            c.status === "rascunho"
              ? <CampanhaRascunhoCard key={c.id} c={c} onContinuar={onContinuar} onExcluir={onExcluir} menu={menuDe(c)} />
              : <CampanhaCard key={c.id} c={c} s={statsDe(c, porCampanha)} paisEmpresa={paisEmpresa} onAbrir={onAbrir} onCandidaturas={onCandidaturas} onToggleCandidaturas={onToggleCandidaturas} menu={menuDe(c)} />
          ))}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {visiveis.map((c) => (
            c.status === "rascunho"
              ? <CampanhaRascunhoCard key={c.id} c={c} onContinuar={onContinuar} onExcluir={onExcluir} menu={menuDe(c)} />
              : <CampanhaRow key={c.id} c={c} s={statsDe(c, porCampanha)} onAbrir={onAbrir} onCandidaturas={onCandidaturas} onToggleCandidaturas={onToggleCandidaturas} menu={menuDe(c)} />
          ))}
        </div>
      ))}
    </div>
  );
}

const novaCampanha = (emp) => ({
  titulo: "", descricao: "", produto: emp.produto || "", objetivo: "Gerar reuniões qualificadas",
  publico: emp.icp || "", regiao: emp.regiao || "", funcao: "sdr", vagas: 2, orcamento: 0,
  prazoHoras: 48, limitePorProfissional: 10, aceitaLeadProprio: false, exigeCertificacao: true,
  duracaoDias: 30,
  tarefas: { agendamento: 0, realizada: 0, venda:0, ligacao:0, follow:0 }, evidencias: {
    agendamento: ["Lead no ICP", "Data e participantes", "Confirmação", "Vídeo ou registro verificável"],
    realizada: ["Presença", "Duração", "Gravação ou transcrição autorizada"],
  }, criteriosAprovacao: { agendamento: "Lead válido, não duplicado e reunião confirmada.", realizada: "Participantes presentes e reunião concluída conforme a campanha." }, treinamento: [], requisitos: "",
});

export default function CampanhasEmpresa({ emp, db, up, aviso, recarregar, filtroData, filtroBar, bloqueado, irParaPlano }) {
  const [popupPlano, setPopupPlano] = useState(null); // null | "sem-plano" (só publicação exige plano)
  const [popupVerba, setPopupVerba] = useState(null); // null | { id, verba, disponivel, faltante, campanhaTitulo }
  const [publicando, setPublicando] = useState(false);
  const [popupPublicado, setPopupPublicado] = useState(null); // null | { titulo, funcoes }
  const campanhasBase = (db.campaigns || []).filter((c) => c.companyId === emp.id);
  const campanhas = (() => {
    if (!filtroData) return campanhasBase;
    const { dataInicio, dataFim, campo, direcao } = filtroData;
    let r = campanhasBase;
    if (dataInicio) r = r.filter((c) => Number(c.criadoEm || 0) >= new Date(dataInicio).getTime());
    if (dataFim)    r = r.filter((c) => Number(c.criadoEm || 0) <= new Date(dataFim + "T23:59:59").getTime());
    if (campo) r = [...r].sort((a, b) => {
      const va = a[campo] ?? ""; const vb = b[campo] ?? "";
      const cmp = typeof va === "number" ? va - vb : String(va).localeCompare(String(vb), "pt-BR", { numeric: true });
      return direcao === "asc" ? cmp : -cmp;
    });
    return r;
  })();
  // Criar e editar deixam de ser a mesma tela. Criar é decisão comercial e
  // ganha um assistente de três passos; editar é ajuste fino e continua no
  // editor completo, com todos os campos à mão.
  const [criando, setCriando] = useState(false);
  const [criarComIA, setCriarComIA] = useState(false);
  // Rascunho que está sendo retomado no wizard (Continuar edição). null = criação nova.
  const [rascunhoEdicao, setRascunhoEdicao] = useState(null);
  const [modo, setModo] = useState(campanhas.length ? "lista" : "lista");
  const [recarregarDashboard, setRecarregarDashboard] = useState(0);
  const [selecionada, setSelecionada] = useState(campanhas[0]?.id || "nova");
  const existente = campanhas.find((c) => c.id === selecionada);
  const [rascunhoNovo, setRascunhoNovo] = useState(() => lerJson(`rycs-campanha-${emp.id}`, null) || novaCampanha(emp));
  const [edicao, setEdicao] = useState(null);
  const [alterado,setAlterado]=useState(false);
  const campanha = edicao?.id === selecionada ? edicao : existente || rascunhoNovo;
  const set = (k, valor) => {
    const atualizar = (c) => ({ ...c, [k]: valor });
    existente ? setEdicao(atualizar(campanha)) : setRascunhoNovo(atualizar(campanha));
    setAlterado(true);
  };
  const check = useMemo(() => campanhaPodeSerPublicada(campanha, emp), [campanha, emp]);
  const disponivel = saldoDisponivel(emp);
  useEffect(()=>{if(!existente)gravarJson(`rycs-campanha-${emp.id}`,rascunhoNovo);},[rascunhoNovo,existente,emp.id]);
  useEffect(()=>{const sair=(e)=>{if(alterado){e.preventDefault();e.returnValue="";}};window.addEventListener("beforeunload",sair);return()=>window.removeEventListener("beforeunload",sair);},[alterado]);
  const passos=["Informações gerais","Objetivo e público","Profissionais e Time","Leads","Academy","Tarefas e Valores","Aprovações","Orçamento e ROI","Revisão","Publicação"];
  const concluidos=[campanha.titulo,campanha.publico,true,true,(campanha.treinamento||[]).length,Object.values(campanha.tarefas||{}).some(Number),campanha.criteriosAprovacao,campanha.orcamento,check.pendencias.length===0,campanha.status==="ativa"].filter(Boolean).length;

  const salvar = async () => {
    if (!campanha.titulo.trim()) return aviso("Dê um título à campanha.");
    let r;
    if (existente) r = await apiPatch(`/campaigns/${existente.id}`, campanha);
    else r = await api("/campaigns", campanha);
    if (!r || r.error) return aviso(r?.error || "Não foi possível salvar.");
    if (existente) {
      up((d) => ({ campaigns: d.campaigns.map((c) => c.id === existente.id ? { ...c, ...campanha } : c) }));
    } else {
      const criada = { ...campanha, id: r.id, companyId: emp.id, status: "rascunho", criadoEm: Date.now() };
      up((d) => ({ campaigns: [...(d.campaigns || []), criada] }));
      setSelecionada(r.id); setEdicao(criada); setRascunhoNovo(novaCampanha(emp));
    }
    aviso("Campanha salva como rascunho.");
    setAlterado(false);removerArmazenado(`rycs-campanha-${emp.id}`);
    return r.id || existente.id;
  };
  // Publica uma campanha. `restantes`: demais funções da operação, que seguem
  // depois desta (inclusive quando o saldo precisa ser completado no meio).
  const executarPublicacao = async (id, dadosCampanha, { restantes = [], titulo, total = 1 } = {}) => {
    const nome = titulo || dadosCampanha?.titulo || campanha.titulo;
    setPublicando(true);
    const r = await api(`/campaigns/${id}/status`, { status: "ativa" });
    setPublicando(false);
    if (!r || r.error) {
      if (r?.acao === "adicionar-saldo") {
        setPopupVerba({ id, verba: r.verba, disponivel: r.disponivel, faltante: r.faltante, campanhaTitulo: nome, dados: dadosCampanha, restantes, total });
        return;
      }
      if (r?.acao === "escolher-plano") { setPopupPlano("sem-plano"); return; }
      return aviso(r?.pendencias?.join(" · ") || r?.error || "Não foi possível publicar.");
    }
    up((d) => ({ campaigns: d.campaigns.map((c) => c.id === id ? { ...c, ...dadosCampanha, status: "ativa" } : c) }));
    setEdicao((c) => c && c.id === id ? { ...c, status: "ativa" } : c);
    setPopupVerba(null);
    if (restantes.length) return publicarIds(restantes, {}, { titulo: nome, total });
    setPopupPublicado({ titulo: nome, funcoes: total });
    recarregar?.();
    return true;
  };

  // Confere o saldo de cada campanha antes de publicar; falta de saldo abre o
  // aviso de verba e a publicação continua de onde parou.
  const publicarIds = async (ids, dados, { titulo, total = ids.length } = {}) => {
    const [id, ...restantes] = ids;
    if (!id) return;
    const cv = await api(`/campaigns/${id}/check-verba`, {});
    if (cv?.faltante > 0) {
      setPopupVerba({ id, verba: cv.verba, disponivel: cv.disponivel, faltante: cv.faltante, campanhaTitulo: titulo || dados?.titulo, dados, restantes, total });
      return;
    }
    return executarPublicacao(id, dados, { restantes, titulo, total });
  };

  // Campanha montada e aprovada na conversa com a Rico: publica direto.
  // Sem plano ou sem saldo, abre o mesmo aviso da publicação manual.
  const publicarCriada = async (criada) => {
    if (bloqueado) { aviso("Campanha salva. Assine um plano para publicar."); setPopupPlano("sem-plano"); return; }
    // Operação: publica a campanha de cada função, não só a primeira.
    const ids = criada.campanhasOperacao?.length ? criada.campanhasOperacao : [criada.id];
    return publicarIds(ids, criada, { titulo: criada.titulo });
  };

  const mudarStatus = async (status) => {
    if (status === "ativa" && bloqueado) { setPopupPlano("sem-plano"); return; }
    const id = existente?.id || await salvar();
    if (!id) return;
    if (existente) await apiPatch(`/campaigns/${id}`, campanha);
    if (status === "ativa") return publicarIds([id], campanha, { titulo: campanha.titulo });
    const r = await api(`/campaigns/${id}/status`, { status });
    if (!r || r.error) return aviso(r?.pendencias?.join(" · ") || r?.error || "Não foi possível alterar a campanha.");
    up((d) => ({ campaigns: d.campaigns.map((c) => c.id === id ? { ...c, ...campanha, status } : c) }));
    setEdicao((c) => c ? { ...c, status } : c);
    aviso(status === "pausada" ? "Campanha pausada." : "Status atualizado.");
  };
  const adicionarModulo = () => set("treinamento", [...(campanha.treinamento || []), { id: `mod-${Date.now()}`, titulo: "", conteudo: "" }]);
  const decidirCandidatura = async (app, status) => {
    const r = await apiPatch(`/campaigns/${campanha.id}/applications/${app.id}`, { status });
    if (!r || r.error) return aviso(r?.error || "Não foi possível decidir a candidatura.");
    aviso(status === "aprovado" ? "Profissional aprovado e liberado para trabalhar." : "Candidatura recusada.");
    await recarregar?.();
  };

  const popupPlanoModal = popupPlano && (
    <div onClick={() => setPopupPlano(null)} style={{ position: "fixed", inset: 0, zIndex: 120, background: "rgba(248,250,252,.45)", backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 18, boxShadow: "0 20px 50px rgba(0,0,0,.14)", width: "100%", maxWidth: 420, padding: "28px 26px", textAlign: "center" }}>
        <div style={{ width: 52, height: 52, borderRadius: "50%", background: "var(--brand-50)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 14px" }}>
          <Wallet size={22} color="var(--brand)" />
        </div>
        <h3 className="vx-disp" style={{ margin: "0 0 6px", fontSize: 18 }}>Assine um plano para publicar</h3>
        <p className="vx-mut" style={{ margin: "0 0 20px", fontSize: 13.5, lineHeight: 1.6 }}>
          Você pode criar campanhas (inclusive com IA) e salvar como rascunho sem plano. Para publicar e deixá-la visível aos profissionais, é preciso ter um plano ativo.
        </p>
        <button className="vx-btn vx-btn-primary vx-btn-block" onClick={() => { setPopupPlano(null); irParaPlano?.(); }}>Ver planos</button>
        <button className="vx-btn vx-btn-block" style={{ marginTop: 8 }} onClick={() => setPopupPlano(null)}>Agora não</button>
      </div>
    </div>
  );

  const popupVerbaModal = popupVerba && (
    <div onClick={() => setPopupVerba(null)} style={{ position: "fixed", inset: 0, zIndex: 130, background: "rgba(248,250,252,.45)", backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 18, boxShadow: "0 20px 50px rgba(0,0,0,.14)", width: "100%", maxWidth: 480, padding: "28px 26px", maxHeight: "90vh", overflowY: "auto" }}>
        <div style={{ width: 52, height: 52, borderRadius: "50%", background: popupVerba.faltante > 0 ? "rgba(245,158,11,0.1)" : "var(--brand-50)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 14px" }}>
          {popupVerba.faltante > 0 ? <Wallet size={22} color="#f59e0b" /> : <ShieldCheck size={22} color="var(--brand)" />}
        </div>
        <h3 className="vx-disp" style={{ margin: "0 0 6px", fontSize: 18, textAlign: "center" }}>
          {popupVerba.faltante > 0 ? "Confirme a verba da campanha" : "Confirmar verba e publicar"}
        </h3>
        <p className="vx-mut" style={{ margin: "0 0 16px", fontSize: 13.5, lineHeight: 1.6, textAlign: "center" }}>
          {popupVerba.campanhaTitulo}
        </p>

        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 16 }}>
          <div className="vx-row" style={{ padding: "10px 14px", borderRadius: 10, background: "var(--surface-2)" }}>
            <span className="vx-mut" style={{ fontSize: 13 }}>Verba da campanha</span>
            <b className="vx-mono" style={{ fontSize: 14 }}>{money(popupVerba.verba)}</b>
          </div>
          <div className="vx-row" style={{ padding: "10px 14px", borderRadius: 10, background: "var(--surface-2)" }}>
            <span className="vx-mut" style={{ fontSize: 13 }}>Saldo disponível</span>
            <b className="vx-mono" style={{ fontSize: 14, color: popupVerba.faltante > 0 ? "var(--red, #dc2626)" : "var(--brand)" }}>{money(popupVerba.disponivel)}</b>
          </div>
          {popupVerba.faltante > 0 && (
            <div className="vx-row" style={{ padding: "10px 14px", borderRadius: 10, background: "rgba(245,158,11,0.06)", border: "1px solid rgba(245,158,11,0.2)" }}>
              <span style={{ fontSize: 13, fontWeight: 600, color: "#f59e0b" }}>Valor faltante</span>
              <b className="vx-mono" style={{ fontSize: 14, color: "#f59e0b" }}>{money(popupVerba.faltante)}</b>
            </div>
          )}
        </div>

        {popupVerba.faltante > 0 ? (
          <>
            <div style={{ fontSize: 13, color: "var(--text-2)", marginBottom: 12, lineHeight: 1.6 }}>
              Adicione pelo menos <b className="vx-mono">{money(popupVerba.faltante)}</b> ao caixa para publicar esta campanha. Após a confirmação do pagamento, clique em <b>Publicar</b>.
            </div>
            <AbastecerCaixa emp={emp} db={db} up={up} aviso={aviso} />
            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <button className="vx-btn vx-btn-primary" style={{ flex: 1 }} disabled={publicando} onClick={async () => {
                const cv = await api(`/campaigns/${popupVerba.id}/check-verba`, {});
                if (cv?.faltante > 0) {
                  setPopupVerba((p) => ({ ...p, verba: cv.verba, disponivel: cv.disponivel, faltante: cv.faltante }));
                  return aviso("Saldo ainda insuficiente. Aguarde a confirmação do pagamento.");
                }
                executarPublicacao(popupVerba.id, popupVerba.dados || {}, { restantes: popupVerba.restantes || [], titulo: popupVerba.campanhaTitulo, total: popupVerba.total || 1 });
              }}>
                <Rocket size={14} /> {publicando ? "Publicando…" : "Adicionar saldo e publicar"}
              </button>
            </div>
            <button className="vx-btn vx-btn-block" style={{ marginTop: 8 }} onClick={() => { setPopupVerba(null); aviso("Campanha mantida como rascunho."); }}>
              Salvar como rascunho
            </button>
          </>
        ) : (
          <>
            <div style={{ fontSize: 13, color: "var(--text-2)", marginBottom: 16, lineHeight: 1.6 }}>
              A verba será reservada integralmente no caixa da empresa. Enquanto a campanha estiver ativa, esse valor não poderá ser usado em outras campanhas.
            </div>
            <button className="vx-btn vx-btn-primary vx-btn-block" disabled={publicando} onClick={() => executarPublicacao(popupVerba.id, popupVerba.dados || {}, { restantes: popupVerba.restantes || [], titulo: popupVerba.campanhaTitulo, total: popupVerba.total || 1 })}>
              <ShieldCheck size={14} /> {publicando ? "Publicando…" : "Confirmar verba e publicar"}
            </button>
            <button className="vx-btn vx-btn-block" style={{ marginTop: 8 }} onClick={() => setPopupVerba(null)}>Agora não</button>
          </>
        )}
      </div>
    </div>
  );

  const popupPublicadoModal = popupPublicado && (
    <div onClick={() => setPopupPublicado(null)} role="dialog" aria-modal="true" aria-labelledby="titulo-publicada" style={{ position: "fixed", inset: 0, zIndex: 140, background: "rgba(248,250,252,.45)", backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 18, boxShadow: "0 20px 50px rgba(0,0,0,.14)", width: "100%", maxWidth: 420, padding: "28px 26px", textAlign: "center" }}>
        <div style={{ width: 56, height: 56, borderRadius: "50%", background: "var(--brand-50)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 14px" }}>
          <CheckCircle2 size={28} color="var(--brand)" />
        </div>
        <h3 id="titulo-publicada" className="vx-disp" style={{ margin: "0 0 6px", fontSize: 19 }}>Campanha publicada!</h3>
        {popupPublicado.titulo && <p style={{ margin: "0 0 8px", fontSize: 14, fontWeight: 600, color: "var(--ink)" }}>{popupPublicado.titulo}</p>}
        <p className="vx-mut" style={{ margin: "0 0 20px", fontSize: 13.5, lineHeight: 1.6 }}>
          {popupPublicado.funcoes > 1 ? `As ${popupPublicado.funcoes} funções da operação já estão visíveis` : "Ela já está visível"} para os profissionais e a verba foi reservada no caixa.
        </p>
        <button className="vx-btn vx-btn-primary vx-btn-block" autoFocus onClick={() => { setPopupPublicado(null); if (selecionada) setModo("detalhe"); }}>Ver campanha</button>
      </div>
    </div>
  );

  if (criando) return (
    <NovaCampanha
      emp={emp}
      aviso={aviso}
      iniciarComIA={criarComIA}
      db={db}
      up={up}
      irParaPlano={irParaPlano}
      rascunho={rascunhoEdicao}
      aoCancelar={() => { setCriando(false); setCriarComIA(false); setRascunhoEdicao(null); recarregar?.(); }}
      aoSair={() => { setCriando(false); setCriarComIA(false); setRascunhoEdicao(null); setModo("lista"); recarregar?.(); }}
      aoCriar={(criada, { publicar = false, publicada = false } = {}) => {
        up((d) => {
          const existe = (d.campaigns || []).some((c) => c.id === criada.id);
          return { campaigns: existe ? d.campaigns.map((c) => c.id === criada.id ? { ...c, ...criada } : c) : [...(d.campaigns || []), criada] };
        });
        setSelecionada(criada.id);
        setEdicao(criada);
        setCriando(false);
        setCriarComIA(false);
        setRascunhoEdicao(null);
        // Publicar leva à lista: deu certo → popup "Campanha publicada!"; não
        // deu → aviso com o motivo. Nunca cai na tela de configuração.
        setModo(publicar || publicada ? "lista" : "editor");
        setRecarregarDashboard((n) => n + 1);
        recarregar?.();
        if (publicada) setPopupPublicado({ titulo: criada.titulo, funcoes: criada.campanhasOperacao?.length || 1 });
        else if (publicar) publicarCriada(criada);
        else aviso("Campanha salva como rascunho. Você pode publicar quando quiser.");
      }}
    />
  );

  const arquivarCampanha = async (c) => {
    if (!window.confirm(`Arquivar "${c.titulo || "esta campanha"}"? Ela ficará como encerrada.`)) return;
    const r = await api(`/campaigns/${c.id}/status`, { status: "encerrada" });
    if (!r || r.error) return aviso(r?.error || "Não foi possível arquivar a campanha.");
    up((d) => ({ campaigns: d.campaigns.map((x) => x.id === c.id ? { ...x, status: "encerrada" } : x) }));
    aviso("Campanha arquivada.");
  };

  const alternarCandidaturas = async (c) => {
    const abrir = c.candidaturasAbertas === false; // estava encerrada → reabrir
    const r = await apiPatch(`/campaigns/${c.id}`, { candidaturasAbertas: abrir });
    if (!r || r.error) return aviso(r?.error || "Não foi possível atualizar as candidaturas.");
    up((d) => ({ campaigns: d.campaigns.map((x) => x.id === c.id ? { ...x, candidaturasAbertas: abrir } : x) }));
    aviso(abrir ? "Candidaturas reabertas. Os profissionais já podem se candidatar." : "Candidaturas encerradas. A campanha aparece como encerrada para novos profissionais.");
  };

  const excluirCampanha = async (c) => {
    const ehRascunho = c.status === "rascunho";
    const msg = ehRascunho
      ? "Deseja excluir este rascunho? As configurações desta campanha serão removidas."
      : `Excluir "${c.titulo || "esta campanha"}"? Esta ação não pode ser desfeita.`;
    if (!window.confirm(msg)) return;
    if (ehRascunho) {
      // Rascunho é removido de fato; leads e materiais da biblioteca são preservados no backend.
      const r = await apiDelete(`/campaigns/${c.id}`);
      if (!r || r.error) return aviso(r?.error || "Não foi possível excluir o rascunho.");
      up((d) => ({ campaigns: (d.campaigns || []).filter((x) => x.id !== c.id) }));
      aviso("Rascunho excluído.");
      return;
    }
    const r = await api(`/campaigns/${c.id}/status`, { status: "cancelada" });
    if (!r || r.error) return aviso(r?.error || "Não foi possível excluir a campanha.");
    up((d) => ({ campaigns: d.campaigns.map((x) => x.id === c.id ? { ...x, status: "cancelada" } : x) }));
    aviso("Campanha excluída.");
  };

  // Continuar edição de um rascunho: reabre o wizard carregando o registro
  // existente (mesmo id, mesma etapa) — nunca cria uma campanha nova.
  // Operação salva vira uma campanha por função (mesmo operacaoId). Ao editar
  // qualquer uma delas, o assistente reabre com todas as funções marcadas e a
  // configuração de cada uma, lidas das campanhas irmãs.
  const continuarRascunho = (c) => {
    let alvo = c;
    if (c.estruturaComercial === "operacao" && c.operacaoId) {
      const irmas = (db.campaigns || []).filter((x) => x.operacaoId === c.operacaoId && x.funcao && !["cancelada", "encerrada"].includes(x.status))
        .sort((a, b) => (Number(a.ordemOperacao) || 0) - (Number(b.ordemOperacao) || 0));
      if (irmas.length >= 2) {
        const porFuncao = {};
        const configs = {};
        for (const x of irmas) {
          porFuncao[x.funcao] = x.id;
          configs[`config_${x.funcao}`] = {
            vagas: x.vagas, nivelExperiencia: x.nivelExperiencia, processoAdmissao: x.processoAdmissao,
            acoesAtivas: x.acoesAtivas || [], tarefas: x.tarefas || {}, remuneracaoCumulativa: x.remuneracaoCumulativa,
            prazoHoras: x.prazoHoras, limitePorProfissional: x.limitePorProfissional, orcamento: x.orcamento,
          };
        }
        const semSufixo = (t, f) => { const fim = ` — ${FUNCOES[f]?.nome || f}`; const v = String(t || ""); return v.endsWith(fim) ? v.slice(0, -fim.length) : v; };
        alvo = { ...configs, ...c, titulo: semSufixo(c.titulo, c.funcao), funcoesOperacao: irmas.map((x) => x.funcao), operacaoExistente: { operacaoId: c.operacaoId, porFuncao } };
      }
    }
    setRascunhoEdicao(alvo); setCriarComIA(false); setCriando(true);
  };

  // Pausar/Retomar a partir do card — reutiliza o mesmo endpoint de status do editor.
  const mudarStatusCampanha = async (c, status) => {
    if (status === "ativa") {
      return publicarIds([c.id], c, { titulo: c.titulo });
    }
    const r = await api(`/campaigns/${c.id}/status`, { status });
    if (!r || r.error) return aviso(r?.pendencias?.join(" · ") || r?.error || "Não foi possível alterar a campanha.");
    up((d) => ({ campaigns: d.campaigns.map((x) => x.id === c.id ? { ...x, status } : x) }));
    aviso(status === "pausada" ? "Campanha pausada." : "Campanha atualizada.");
  };

  const abrirEditor = (c) => { setSelecionada(c.id); setEdicao({ ...c }); setModo("editor"); };

  if (modo === "lista") return <>
    <CampanhaLista
      paisEmpresa={emp?.pais}
      campanhas={campanhas}
      submissions={(db.submissions || []).filter((s) => s.companyId === emp.id)}
      filtroBar={filtroBar}
      onAbrir={(c) => { setSelecionada(c.id); setEdicao({ ...c }); setModo("detalhe"); }}
      onEditar={(c) => c.status === "rascunho" ? continuarRascunho(c) : abrirEditor(c)}
      onContinuar={continuarRascunho}
      onCandidaturas={abrirEditor}
      onStatus={mudarStatusCampanha}
      onCriar={(ia) => {
        // Criar campanha (manual ou com IA) é liberado em todos os planos,
        // inclusive o gratuito: todo mundo tem direito à campanha criada por IA.
        // O plano e o caixa só pesam na hora de PUBLICAR, não de criar.
        setRascunhoEdicao(null); setCriarComIA(ia); setCriando(true);
      }}
      onArquivar={arquivarCampanha}
      onExcluir={excluirCampanha}
      onToggleCandidaturas={alternarCandidaturas}
    />
    {popupPlanoModal}
    {popupVerbaModal}
    {popupPublicadoModal}
  </>;

  if (modo === "detalhe" && existente) return <>
    <CampaignDetail
      campanha={existente}
      db={db}
      pais={emp?.pais}
      onVoltar={() => setModo("lista")}
      onEditar={() => { setEdicao({ ...existente }); setModo("editor"); }}
      onStatus={mudarStatus}
    />
    {popupPlanoModal}
    {popupVerbaModal}
    {popupPublicadoModal}
  </>;

  return <div className="vx-fade">
    <div className="vx-row" style={{ alignItems: "flex-start", gap: 16, marginBottom: 16 }}><div><button className="vx-btn vx-btn-ghost vx-btn-sm" style={{ paddingLeft: 0, marginBottom: 4 }} onClick={() => setModo(existente ? "detalhe" : "lista")}>← {existente ? "Detalhe da campanha" : "Campanhas"}</button><div className="vx-eyebrow">Configuração da campanha</div><h2 className="vx-disp" style={{ fontSize: 24, margin: "5px 0" }}>{campanha.titulo || "Nova campanha"}</h2><p className="vx-mut" style={{ margin: 0, fontSize: 13 }}>Ajuste orçamento, tarefas, evidências e treinamento.</p></div><button className="vx-btn vx-btn-primary vx-btn-sm" onClick={() => { setCriarComIA(false); setCriando(true); }}><Plus size={14} /> Nova campanha</button></div>
    <div className="vx-card" style={{padding:14,marginBottom:14}}><div className="vx-row"><b>Progresso da campanha</b><span className="vx-chip vx-mono">{concluidos}/10 {alterado?"· não salvo":"· salvo"}</span></div><div className="vx-meter-track" style={{margin:"10px 0"}}><div className="vx-meter-fill" style={{width:`${concluidos*10}%`,background:"var(--brand)"}}/></div><div className="vx-steps">{passos.map((p,i)=><span key={p} data-done={i<concluidos?"1":"0"}>{i+1}. {p}</span>)}</div></div>

    <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 10 }}>{campanhas.map((c) => <button key={c.id} className="vx-btn vx-btn-sm" onClick={() => { setSelecionada(c.id); setEdicao({ ...c }); }} style={{ borderColor: selecionada === c.id ? "var(--brand)" : undefined }}>{c.titulo} · {c.status}</button>)}</div>

    <div className="vx-grid vx-g2">
      <section className="vx-card" style={{ padding: 18 }}>
        <div className="vx-disp" style={{ fontSize: 17, marginBottom: 12 }}>Identidade e público</div>
        <label><div className="vx-label">Título</div><input className="vx-input" value={campanha.titulo} onChange={(e) => set("titulo", e.target.value)} /></label>
        <label style={{ display: "block", marginTop: 10 }}><div className="vx-label">Objetivo</div><input className="vx-input" value={campanha.objetivo} onChange={(e) => set("objetivo", e.target.value)} /></label>
        <label style={{ display: "block", marginTop: 10 }}><div className="vx-label">Descrição</div><textarea className="vx-input" style={{ minHeight: 72 }} value={campanha.descricao} onChange={(e) => set("descricao", e.target.value)} /></label>
        <div className="vx-grid vx-g2" style={{ marginTop: 10 }}><label><div className="vx-label">Função</div><select className="vx-input" value={campanha.funcao} onChange={(e) => set("funcao", e.target.value)}><option value="sdr">SDR</option><option value="bdr">BDR</option><option value="closer">Closer</option><option value="pap">PAP</option></select></label><label><div className="vx-label">Região</div><input className="vx-input" value={campanha.regiao} onChange={(e) => set("regiao", e.target.value)} /></label></div>
        <label style={{ display: "block", marginTop: 10 }}><div className="vx-label">ICP da campanha</div><textarea className="vx-input" style={{ minHeight: 72 }} value={campanha.publico} onChange={(e) => set("publico", e.target.value)} /></label>
      </section>

      <section className="vx-card" style={{ padding: 18 }}>
        <div className="vx-row"><div className="vx-disp" style={{ fontSize: 17 }}>Orçamento</div><span className="vx-chip"><Wallet size={12} /> {disponivel === Infinity ? "Sem limite de caixa" : `${money(disponivel)} disponível`}</span></div>
        <div className="vx-grid vx-g2" style={{ marginTop: 12 }}><label><div className="vx-label">Limite da campanha</div><input className="vx-input vx-mono" type="number" min="0" value={campanha.orcamento} onChange={(e) => set("orcamento", Number(e.target.value))} /></label><label><div className="vx-label">Vagas</div><input className="vx-input vx-mono" type="number" min="1" value={campanha.vagas} onChange={(e) => set("vagas", Number(e.target.value))} /></label></div>
        <div className="vx-grid vx-g2" style={{ marginTop: 10 }}>{ORDEM_ACOES.map((k)=><label key={k}><div className="vx-label">{ACOES[k].nome}</div><input className="vx-input vx-mono" type="number" min="0" value={campanha.tarefas?.[k] || 0} onChange={(e) => set("tarefas", { ...campanha.tarefas, [k]: Number(e.target.value) })} /></label>)}</div>
        <div className="vx-grid vx-g3" style={{ marginTop: 10 }}><label><div className="vx-label">Prazo em horas</div><input className="vx-input vx-mono" type="number" min="1" value={campanha.prazoHoras} onChange={(e) => set("prazoHoras", Number(e.target.value))} /></label><label><div className="vx-label">Duração (dias)</div><input className="vx-input vx-mono" type="number" min="1" value={campanha.duracaoDias || 30} onChange={(e) => set("duracaoDias", Number(e.target.value))} /></label><label><div className="vx-label">Limite por profissional</div><input className="vx-input vx-mono" type="number" min="0" value={campanha.limitePorProfissional} onChange={(e) => set("limitePorProfissional", Number(e.target.value))} /></label></div>
        <label style={{ display: "flex", gap: 8, marginTop: 13, fontSize: 13 }}><input type="checkbox" checked={campanha.aceitaLeadProprio} onChange={(e) => set("aceitaLeadProprio", e.target.checked)} /> Aceitar prospecção própria</label>
        <label style={{ display: "flex", gap: 8, marginTop: 9, fontSize: 13 }}><input type="checkbox" checked={campanha.exigeCertificacao} onChange={(e) => set("exigeCertificacao", e.target.checked)} /> Exigir certificação</label>
      </section>
    </div>

    <section className="vx-card" style={{ padding: 18, marginTop: 16 }}><div className="vx-row"><div><div className="vx-disp" style={{ fontSize: 17 }}>Treinamento específico</div><div className="vx-mut" style={{ fontSize: 12 }}>Ao menos um módulo é obrigatório para publicar.</div></div><button className="vx-btn vx-btn-sm" onClick={adicionarModulo}><Plus size={14} /> Módulo</button></div>{(campanha.treinamento || []).map((m, i) => <div key={m.id} className="vx-grid vx-g2" style={{ marginTop: 10 }}><input className="vx-input" placeholder="Título" value={m.titulo} onChange={(e) => set("treinamento", campanha.treinamento.map((x, n) => n === i ? { ...x, titulo: e.target.value } : x))} /><input className="vx-input" placeholder="Conteúdo ou URL" value={m.conteudo} onChange={(e) => set("treinamento", campanha.treinamento.map((x, n) => n === i ? { ...x, conteudo: e.target.value } : x))} /></div>)}</section>

    <section className="vx-card" style={{ padding: 18, marginTop: 16 }}>
      <div className="vx-row" style={{ marginBottom: 12 }}>
        <div><div className="vx-disp" style={{ fontSize: 17 }}>Etapas do pipeline</div><div className="vx-mut" style={{ fontSize: 12 }}>Obrigatório para publicar. Configure as etapas do funil desta campanha.</div></div>
        <GitBranch size={18} color="var(--brand)" />
      </div>
      <EditorEtapas
        etapas={(Array.isArray(campanha.etapasPipeline) && campanha.etapasPipeline.length > 0) ? campanha.etapasPipeline : [
          { id: "novo", nome: "Novo", cor: "#8496B4" },
          { id: "contatado", nome: "Contatado", cor: "#5B8CFF" },
          { id: "respondeu", nome: "Respondeu", cor: "#9AA6FF" },
          { id: "reuniao", nome: "Reunião", cor: "#9AA6FF" },
          { id: "proposta", nome: "Proposta", cor: "#F0B45E" },
          { id: "fechado", nome: "Fechado", cor: "#5FD3A0" },
          { id: "perdido", nome: "Perdido", cor: "#FF8A7A" },
        ]}
        onChange={(etapas) => {
          set("etapasPipeline", etapas);
        }}
        onClose={null}
      />
    </section>

    {!!existente?.candidaturas?.length && <section className="vx-card" style={{ padding: 18, marginTop: 16 }}>
      <div className="vx-disp" style={{ fontSize: 17, marginBottom: 10 }}>Candidaturas e treinamento</div>
      <div className="vx-grid">
        {existente.candidaturas.map((app) => {
          const profissional = db.sellers.find((s) => s.id === app.sellerId);
          const prog = app.progressoTreinamento || {};
          const modulos = existente.treinamento || [];
          const temTreinamento = (existente.modalidadeTreinamento && existente.modalidadeTreinamento !== "sem") || modulos.length > 0;
          const totalMods = modulos.length + (existente.validacaoTreinamento === "teste" ? 1 : 0);
          const concluidos = totalMods ? Object.keys(prog).filter((k) => prog[k]).length : 0;
          const pct = totalMods ? Math.round((concluidos / totalMods) * 100) : 0;
          const statusTrein = app.treinamentoStatus || (
            !temTreinamento ? null :
            app.treinamentoAprovado ? "aprovado" :
            concluidos === 0 ? "nao_iniciado" :
            concluidos < totalMods ? "em_andamento" :
            existente.validacaoTreinamento === "avaliacao" ? "aguardando_avaliacao" : "aprovado"
          );
          const labelStatus = {
            nao_iniciado: "Não iniciado",
            em_andamento: "Em andamento",
            aguardando_avaliacao: "Aguardando avaliação",
            aprovado: "Aprovado",
            nao_aprovado: "Não aprovado",
          };
          const corStatus = { nao_iniciado: "var(--muted)", em_andamento: "var(--amber,#D97706)", aguardando_avaliacao: "var(--brand)", aprovado: "#16a34a", nao_aprovado: "#dc2626" };
          return (
            <div key={app.id} style={{ padding: "12px 0", borderBottom: "1px solid var(--border)" }}>
              <div className="vx-row" style={{ alignItems: "center" }}>
                <div>
                  <b style={{ fontSize: 13.5 }}>{profissional?.nome || "Profissional"}</b>
                  <div className="vx-mut" style={{ fontSize: 12 }}>
                    {app.status === "aprovado" ? "Aprovado na campanha" : app.status === "pendente" ? "Aguardando aprovação" : app.status}
                    {temTreinamento && statusTrein && (
                      <span style={{ marginLeft: 8, color: corStatus[statusTrein] || "var(--muted)", fontWeight: 600 }}>· {labelStatus[statusTrein] || statusTrein}</span>
                    )}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 7, alignItems: "center" }}>
                  {app.status === "pendente" && <>
                    <button className="vx-btn vx-btn-sm" onClick={() => decidirCandidatura(app, "recusado")}>Recusar</button>
                    <button className="vx-btn vx-btn-primary vx-btn-sm" onClick={() => decidirCandidatura(app, "aprovado")}>Aprovar</button>
                  </>}
                  {app.status === "aprovado" && temTreinamento && statusTrein === "aguardando_avaliacao" && (
                    <button className="vx-btn vx-btn-sm vx-btn-primary"
                      onClick={async () => {
                        await apiPatch(`/campaigns/${existente.id}/candidatura/${app.id}`, { treinamentoAprovado: true, treinamentoStatus: "aprovado" });
                        aviso("Treinamento aprovado. Profissional liberado.");
                      }}>
                      Aprovar treinamento
                    </button>
                  )}
                </div>
              </div>
              {temTreinamento && app.status === "aprovado" && totalMods > 0 && (
                <div style={{ marginTop: 6 }}>
                  <div style={{ height: 4, borderRadius: 2, background: "var(--border)", overflow: "hidden" }}>
                    <div style={{ height: "100%", width: `${pct}%`, background: pct === 100 ? "#16a34a" : "var(--brand)", borderRadius: 2, transition: "width .3s" }} />
                  </div>
                  <div className="vx-mut" style={{ fontSize: 11, marginTop: 2 }}>{concluidos}/{totalMods} módulos · {pct}%</div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>}

    <section className="vx-card" style={{ padding: 16, marginTop: 16, borderColor: check.ok ? "var(--brand)" : "var(--amber)" }}>
      <div style={{ display: "flex", gap: 9, marginBottom: 8 }}><ClipboardCheck size={18} color={check.ok ? "var(--brand)" : "var(--amber)"} /><b>{check.ok ? "Pronta para publicar" : "Pendências de publicação"}</b></div>
      {!check.ok && <div className="vx-mut" style={{ fontSize: 12.5, marginBottom: 6 }}>{check.pendencias.join(" · ")}</div>}
      {(() => {
        const diag = diagnosticoCampanha(campanha, emp);
        return <>
          {diag.bloqueios.length > 0 && <div style={{ marginTop: 6 }}>
            {diag.bloqueios.map((b, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "var(--red)", marginTop: 3 }}>
                <AlertCircle size={13} /> {b.msg}
              </div>
            ))}
          </div>}
          {diag.recomendacoes.length > 0 && <div style={{ marginTop: 6 }}>
            {diag.recomendacoes.map((r, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "var(--amber)", marginTop: 3 }}>
                <CheckCircle2 size={13} /> {r.msg}
              </div>
            ))}
          </div>}
        </>;
      })()}
    </section>
    <div style={{ display: "flex", gap: 9, marginTop: 16 }}><button className="vx-btn vx-btn-primary" onClick={salvar}><Save size={14} /> Salvar</button>{campanha.status === "ativa" ? <button className="vx-btn" onClick={() => mudarStatus("pausada")}><CirclePause size={14} /> Pausar</button> : <button className="vx-btn" disabled={!check.ok} onClick={() => mudarStatus("ativa")}><Rocket size={14} /> Publicar</button>}</div>
    {popupPlanoModal}
    {popupVerbaModal}
    {popupPublicadoModal}
  </div>;
}
