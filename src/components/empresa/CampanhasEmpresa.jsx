import { useEffect, useMemo, useRef, useState } from "react";
import { Activity, Archive, ChevronDown, FileText, Filter, GitBranch, Globe, LayoutGrid, List, MapPin, Megaphone, MoreHorizontal, Pause, Play, Plus, Rocket, Search, SearchX, SlidersHorizontal, Sparkles, Users, UserCheck, Wallet, Clock, Laptop, Building2, CheckCircle2, Trash2 } from "lucide-react";
import { api, apiPatch, apiDelete } from "../../lib/api.js";
import { lerJson, gravarJson } from "../../lib/armazenamento.js";
import { money } from "../../lib/utils.js";
import NovaCampanha from "./NovaCampanha.jsx";
import RotaPaises from "../ui/RotaPaises.jsx";
import CampaignDetail from "./CampaignDetail.jsx";
import GerenciarOperacao, { EstruturaOperacao } from "./GerenciarOperacao.jsx";
import AbastecerCaixa from "./AbastecerCaixa.jsx";
import { MODELOS_TRABALHO, STATUS_CAMPANHA_V2, OBJETIVOS_UI, rotuloMercado } from "../../../shared/campaignEngine.js";
import { agruparPorOperacao, ehDaOperacao, tituloBaseOperacao } from "../../../shared/operacaoCampanha.js";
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
    campanha.status !== "rascunho" && { label: campanha._grupo ? "Gerenciar operação" : "Gerenciar", acao: () => { setAberto(false); onVisualizar?.(campanha); } },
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

function CampanhaRascunhoCard({ c, onContinuar, onExcluir, menu, titulo, funcoes }) {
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
        <div style={{ fontSize: 15.5, fontWeight: 700, color: "var(--ink)", lineHeight: 1.3, letterSpacing: -0.2, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{titulo || nomeRascunho(c)}</div>
        {funcoes && <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 3 }}>Operação com múltiplos profissionais</div>}
        <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 10px", alignItems: "center", marginTop: 6 }}>
          {funcoes ? <MetricChip icon={Users} label={funcoes.map((f) => FUNCAO_LABEL[f] || f).join(" · ")} />
            : c.funcao && <MetricChip icon={Users} label={FUNCAO_LABEL[c.funcao] || c.funcao.toUpperCase()} />}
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

// Liga/desliga da operação inteira: publicada ↔ pausada.
function ToggleOperacao({ status, onStatus }) {
  if (status !== "ativa" && status !== "pausada") return null;
  const ativa = status === "ativa";
  return (
    <button type="button" role="switch" aria-checked={ativa}
      aria-label={ativa ? "Pausar operação" : "Retomar operação"}
      title={ativa ? "Operação ativa — clique para pausar" : "Operação pausada — clique para retomar"}
      onClick={(e) => { e.stopPropagation(); onStatus(ativa ? "pausada" : "ativa"); }}
      style={{ display: "inline-flex", alignItems: "center", gap: 6, border: "none", background: "transparent", cursor: "pointer", padding: "2px 4px", minHeight: 32 }}>
      {ativa ? <Play size={13} color="var(--brand)" /> : <Pause size={13} color="var(--muted)" />}
      <span style={{ position: "relative", width: 32, height: 18, borderRadius: 999, flexShrink: 0, background: ativa ? "var(--brand)" : "var(--surface-3, #cbd5e1)", transition: "background .18s" }}>
        <span style={{ position: "absolute", top: 2, left: ativa ? 16 : 2, width: 14, height: 14, borderRadius: "50%", background: "#fff", boxShadow: "0 1px 2px rgba(0,0,0,.25)", transition: "left .18s" }} />
      </span>
    </button>
  );
}

// Indicadores somados das funções da operação (profissional contado uma vez).
function statsDaOperacao(membros, porCampanha) {
  const ativos = new Set();
  let recebidas = 0, pendentes = 0, concluidas = 0;
  for (const m of membros) {
    const s = statsDe(m, porCampanha);
    recebidas += s.recebidas; pendentes += s.pendentes; concluidas += s.concluidas;
    for (const a of (m.candidaturas || [])) if (a.status === "aprovado") ativos.add(a.sellerId);
  }
  return { recebidas, pendentes, concluidas, ativos: ativos.size };
}

function BotaoCandidaturas({ s, onClick }) {
  return (
    <button className="vx-btn vx-btn-sm" style={{ justifyContent: "center", whiteSpace: "nowrap" }} onClick={onClick}>
      Candidaturas{s.pendentes > 0 && <span style={{ marginLeft: 6, fontSize: 10.5, fontWeight: 700, padding: "1px 6px", borderRadius: 20, background: "var(--brand-50)", color: "var(--brand)" }}>{s.pendentes}</span>}
    </button>
  );
}

// Card único da operação (várias funções = um card).
function OperacaoCard({ g, s, paisEmpresa, vinculos, onGerenciar, onCandidaturas, onStatus, menu }) {
  const base = g.membros[0];
  const mercado = rotuloMercado(base.mercado, paisEmpresa);
  return (
    <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 14, padding: 16, display: "flex", flexDirection: "column", gap: 12, transition: "border-color .15s, box-shadow .15s" }}
      onMouseEnter={(e) => { e.currentTarget.style.borderColor = "var(--brand-200)"; e.currentTarget.style.boxShadow = "0 4px 18px rgba(17,24,39,.05)"; }}
      onMouseLeave={(e) => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.boxShadow = "none"; }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <StatusBadge status={g.status} />
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <ToggleOperacao status={g.status} onStatus={onStatus} />
          {menu}
        </div>
      </div>
      <div onClick={onGerenciar} style={{ cursor: "pointer" }}>
        <div style={{ fontSize: 15.5, fontWeight: 700, color: "var(--ink)", lineHeight: 1.3, letterSpacing: -0.2, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{g.titulo || "Operação"}</div>
        <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 3 }}>Operação com múltiplos profissionais</div>
      </div>
      <EstruturaOperacao membros={g.membros} vinculos={vinculos} compacto />
      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 10px", alignItems: "center" }}>
        <ModeloBadge modelo={base.modeloTrabalho || "remoto"} />
        {mercado && <MetricChip icon={Globe} label={mercado} />}
        <MetricChip icon={GitBranch} label={`${g.membros.length} funções`} />
      </div>
      <MiniIndicadores s={s} />
      <div style={{ display: "flex", gap: 8 }}>
        <button className="vx-btn vx-btn-primary vx-btn-sm" style={{ flex: 1, justifyContent: "center" }} onClick={onGerenciar}>Gerenciar operação</button>
        <BotaoCandidaturas s={s} onClick={onCandidaturas} />
      </div>
    </div>
  );
}

function OperacaoRow({ g, s, onGerenciar, onCandidaturas, onStatus, menu }) {
  const col = (val, label) => (
    <div style={{ textAlign: "center", minWidth: 70 }}>
      <div style={{ fontSize: 15, fontWeight: 600, color: "var(--ink)", fontVariantNumeric: "tabular-nums", letterSpacing: "-.04em" }}>{val}</div>
      <div style={{ fontSize: 10, color: "var(--muted)", textTransform: "uppercase", letterSpacing: ".03em" }}>{label}</div>
    </div>
  );
  return (
    <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12, padding: "12px 14px", display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
      <div onClick={onGerenciar} style={{ flex: "1 1 160px", minWidth: 0, cursor: "pointer" }}>
        <StatusBadge status={g.status} />
        <div style={{ fontSize: 14, fontWeight: 600, color: "var(--ink)", marginTop: 5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{g.titulo || "Operação"}</div>
        <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 2 }}>Operação · {g.membros.map((m) => FUNCAO_LABEL[m.funcao] || m.funcao).join(" · ")}</div>
      </div>
      <div style={{ display: "flex", gap: 18, flexWrap: "wrap" }}>
        {col(s.recebidas, "Candidat.")}
        {col(s.ativos, "Ativos")}
        {col(s.concluidas, "Concl.")}
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end", flex: "1 1 auto" }}>
        <BotaoCandidaturas s={s} onClick={onCandidaturas} />
        <button className="vx-btn vx-btn-primary vx-btn-sm" onClick={onGerenciar} style={{ whiteSpace: "nowrap" }}>Gerenciar operação</button>
        <ToggleOperacao status={g.status} onStatus={onStatus} />
        {menu}
      </div>
    </div>
  );
}

const VISTA_KEY = "rycs-campanhas-vista";

function CampanhaLista({ paisEmpresa, campanhas, vinculos = [], submissions, onAbrir, onEditar, onCriar, onArquivar, onExcluir, onToggleCandidaturas, onStatus, onCandidaturas, onContinuar, filtroBar }) {
  const [filtro, setFiltro] = useState("");
  const [filtroModelo, setFiltroModelo] = useState("");
  const [filtroFuncao, setFiltroFuncao] = useState("");
  const [arquivadas, setArquivadas] = useState(false);
  const [busca, setBusca] = useState("");
  const [buscaDeb, setBuscaDeb] = useState("");
  const [vista, setVista] = useState(() => (lerJson(VISTA_KEY, "grade") === "lista" ? "lista" : "grade"));
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const filtrosRef = useRef(null);

  useEffect(() => {
    if (!filtrosAbertos) return;
    const fechar = (e) => { if (filtrosRef.current && !filtrosRef.current.contains(e.target)) setFiltrosAbertos(false); };
    document.addEventListener("mousedown", fechar);
    return () => document.removeEventListener("mousedown", fechar);
  }, [filtrosAbertos]);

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

  // Operação (várias funções, mesmo operacaoId) conta e aparece como 1 item.
  const itens = useMemo(() => agruparPorOperacao(campanhas), [campanhas]);
  const statusItem = (it) => it.tipo === "operacao" ? it.status : it.campanha.status;
  const membrosItem = (it) => it.tipo === "operacao" ? it.membros : [it.campanha];

  const counts = useMemo(() => Object.fromEntries(
    FILTROS_STATUS.slice(1).map(([k]) => [k, itens.filter((it) => statusItem(it) === k).length])
  ), [itens]);

  // Indicadores do topo (dados reais)
  const ativas = itens.filter((it) => statusItem(it) === "ativa").length;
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
    let r = itens;
    if (arquivadas) r = r.filter((it) => ARQUIVADAS.includes(statusItem(it)));
    else r = r.filter((it) => !ARQUIVADAS.includes(statusItem(it)));
    if (filtro) r = r.filter((it) => statusItem(it) === filtro);
    if (filtroModelo) r = r.filter((it) => (membrosItem(it)[0].modeloTrabalho || "remoto") === filtroModelo);
    if (filtroFuncao) r = r.filter((it) => membrosItem(it).some((c) => c.funcao === filtroFuncao));
    if (buscaDeb) r = r.filter((it) => membrosItem(it).some((c) => [c.titulo, c.objetivo, c.descricao, c.regiao, c.funcao, FUNCAO_LABEL[c.funcao]]
      .some((v) => String(v || "").toLowerCase().includes(buscaDeb))));
    return r;
  }, [itens, arquivadas, filtro, filtroModelo, filtroFuncao, buscaDeb]); // eslint-disable-line react-hooks/exhaustive-deps

  const pills = arquivadas
    ? FILTROS_STATUS.filter(([k]) => k === "" || ARQUIVADAS.includes(k))
    : FILTROS_STATUS.filter(([k]) => !ARQUIVADAS.includes(k));

  const menuDe = (c) => (
    <MenuCampanha campanha={c} onVisualizar={onAbrir} onEditar={onEditar} onArquivar={onArquivar}
      onExcluir={onExcluir} onStatus={onStatus} />
  );

  const renderItem = (it) => {
    if (it.tipo === "operacao") {
      const rep = { ...it.membros[0], status: it.status, titulo: it.titulo, _grupo: it };
      const menu = menuDe(rep);
      if (it.status === "rascunho") return <CampanhaRascunhoCard key={it.operacaoId} c={rep} titulo={it.titulo} funcoes={it.membros.map((m) => m.funcao)} onContinuar={() => onContinuar(rep)} onExcluir={() => onExcluir(rep)} menu={menu} />;
      const s = statsDaOperacao(it.membros, porCampanha);
      const props = { g: it, s, menu, onGerenciar: () => onAbrir(rep), onCandidaturas: () => onCandidaturas(rep), onStatus: (st) => onStatus(rep, st) };
      return vista === "grade"
        ? <OperacaoCard key={it.operacaoId} {...props} paisEmpresa={paisEmpresa} vinculos={vinculos} />
        : <OperacaoRow key={it.operacaoId} {...props} />;
    }
    const c = it.campanha;
    if (c.status === "rascunho") return <CampanhaRascunhoCard key={c.id} c={c} onContinuar={onContinuar} onExcluir={onExcluir} menu={menuDe(c)} />;
    return vista === "grade"
      ? <CampanhaCard key={c.id} c={c} s={statsDe(c, porCampanha)} paisEmpresa={paisEmpresa} onAbrir={onAbrir} onCandidaturas={onCandidaturas} onToggleCandidaturas={onToggleCandidaturas} menu={menuDe(c)} />
      : <CampanhaRow key={c.id} c={c} s={statsDe(c, porCampanha)} onAbrir={onAbrir} onCandidaturas={onCandidaturas} onToggleCandidaturas={onToggleCandidaturas} menu={menuDe(c)} />;
  };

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
                    const total = key ? counts[key] : (arquivadas ? counts["encerrada"] + counts["cancelada"] : itens.length - counts["encerrada"] - counts["cancelada"]);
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

      {/* Lista de campanhas: operação = 1 card; campanha avulsa = card individual */}
      {visiveis.length > 0 && (
        <div style={vista === "grade"
          ? { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 300px), 1fr))", gap: 12 }
          : { display: "flex", flexDirection: "column", gap: 8 }}>
          {visiveis.map(renderItem)}
        </div>
      )}
    </div>
  );
}

export default function CampanhasEmpresa({ emp, db, up, aviso, recarregar, filtroData, filtroBar, bloqueado, irParaPlano }) {
  const [popupPlano, setPopupPlano] = useState(null); // null | "sem-plano" (só publicação exige plano)
  const [popupVerba, setPopupVerba] = useState(null); // null | { ids, verba, disponivel, faltante, campanhaTitulo, total }
  const [publicando, setPublicando] = useState(false);
  const publicandoRef = useRef(false); // trava contra cliques repetidos em Publicar
  const [popupPublicado, setPopupPublicado] = useState(null); // null | { titulo, funcoes, ids }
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
  const [criando, setCriando] = useState(false);
  const [criarComIA, setCriarComIA] = useState(false);
  // Campanha/operação retomada no assistente. null = criação nova.
  const [rascunhoEdicao, setRascunhoEdicao] = useState(null);
  // lista | detalhe (campanha individual) | operacao (página única da operação)
  const [modo, setModo] = useState("lista");
  const [selecionada, setSelecionada] = useState(null);
  const [detalheInicial, setDetalheInicial] = useState(null); // { aba, filtro } ao abrir pelo botão Candidaturas
  const [operacaoAberta, setOperacaoAberta] = useState(null); // { operacaoId, aba, abaDetalhe }
  const [vinculos, setVinculos] = useState([]);
  const existente = campanhas.find((c) => c.id === selecionada);

  // Vínculos de transferência entre funções (setas da jornada da operação).
  useEffect(() => {
    api("/operacoes").then((r) => { if (Array.isArray(r)) setVinculos(r.flatMap((op) => op.vinculos || [])); }).catch(() => {});
  }, [campanhasBase.length]);

  const membrosDaOperacao = (operacaoId) => campanhasBase
    .filter((c) => c.operacaoId === operacaoId && ehDaOperacao(c) && !["cancelada"].includes(c.status))
    .sort((a, b) => (Number(a.ordemOperacao) || 0) - (Number(b.ordemOperacao) || 0));

  // Publica uma campanha ou todas as funções de uma operação de uma vez só
  // (/campaigns/publicar-lote): mesma transação, sem reservar verba duas vezes
  // e sem criar nada novo. Funções já publicadas são ignoradas no servidor.
  const publicarIds = async (ids, { titulo, total = ids.length, retomada = false } = {}) => {
    if (!ids?.length || publicandoRef.current) return;
    publicandoRef.current = true;
    setPublicando(true);
    let r;
    try { r = await api("/campaigns/publicar-lote", { ids }); }
    finally { publicandoRef.current = false; setPublicando(false); }
    if (!r || r.error) {
      if (r?.acao === "adicionar-saldo") {
        if (popupVerba) aviso("Saldo ainda insuficiente. Aguarde a confirmação do pagamento.");
        setPopupVerba({ ids, verba: r.verba, disponivel: r.disponivel, faltante: r.faltante, campanhaTitulo: titulo, total });
        return;
      }
      if (r?.acao === "escolher-plano") { setPopupVerba(null); setPopupPlano("sem-plano"); return; }
      return aviso(r?.pendencias?.join(" · ") || r?.error || "Não foi possível publicar.");
    }
    up((d) => ({ campaigns: d.campaigns.map((c) => ids.includes(c.id) ? { ...c, status: "ativa" } : c) }));
    setPopupVerba(null);
    if (retomada) { aviso(total > 1 ? "Operação retomada." : "Campanha retomada."); recarregar?.(); return true; }
    setModo("lista");
    setPopupPublicado({ titulo, funcoes: total });
    recarregar?.();
    return true;
  };

  // Campanha salva no assistente com "Publicar": publica a campanha ou todas
  // as funções da operação. Sem plano ou sem saldo, abre o aviso correspondente.
  const publicarCriada = async (criada) => {
    if (bloqueado) { aviso("Campanha salva. Assine um plano para publicar."); setPopupPlano("sem-plano"); return; }
    const ids = criada.campanhasOperacao?.length ? criada.campanhasOperacao : [criada.id];
    return publicarIds(ids, { titulo: tituloBaseOperacao(criada.titulo) || criada.titulo });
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

  const repetirPublicacao = () => publicarIds(popupVerba.ids, { titulo: popupVerba.campanhaTitulo, total: popupVerba.total || popupVerba.ids.length });

  const popupVerbaModal = popupVerba && (
    <div onClick={() => setPopupVerba(null)} style={{ position: "fixed", inset: 0, zIndex: 130, background: "rgba(248,250,252,.45)", backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 18, boxShadow: "0 20px 50px rgba(0,0,0,.14)", width: "100%", maxWidth: 480, padding: "28px 26px", maxHeight: "90vh", overflowY: "auto" }}>
        <div style={{ width: 52, height: 52, borderRadius: "50%", background: "rgba(245,158,11,0.1)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 14px" }}>
          <Wallet size={22} color="#f59e0b" />
        </div>
        <h3 className="vx-disp" style={{ margin: "0 0 6px", fontSize: 18, textAlign: "center" }}>Confirme a verba da campanha</h3>
        <p className="vx-mut" style={{ margin: "0 0 16px", fontSize: 13.5, lineHeight: 1.6, textAlign: "center" }}>
          {popupVerba.campanhaTitulo}{popupVerba.total > 1 ? ` · ${popupVerba.total} funções` : ""}
        </p>
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 16 }}>
          <div className="vx-row" style={{ padding: "10px 14px", borderRadius: 10, background: "var(--surface-2)" }}>
            <span className="vx-mut" style={{ fontSize: 13 }}>{popupVerba.total > 1 ? "Verba da operação" : "Verba da campanha"}</span>
            <b className="vx-mono" style={{ fontSize: 14 }}>{money(popupVerba.verba)}</b>
          </div>
          <div className="vx-row" style={{ padding: "10px 14px", borderRadius: 10, background: "var(--surface-2)" }}>
            <span className="vx-mut" style={{ fontSize: 13 }}>Saldo disponível</span>
            <b className="vx-mono" style={{ fontSize: 14, color: "var(--red, #dc2626)" }}>{money(popupVerba.disponivel)}</b>
          </div>
          <div className="vx-row" style={{ padding: "10px 14px", borderRadius: 10, background: "rgba(245,158,11,0.06)", border: "1px solid rgba(245,158,11,0.2)" }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: "#f59e0b" }}>Valor faltante</span>
            <b className="vx-mono" style={{ fontSize: 14, color: "#f59e0b" }}>{money(popupVerba.faltante)}</b>
          </div>
        </div>
        <div style={{ fontSize: 13, color: "var(--text-2)", marginBottom: 12, lineHeight: 1.6 }}>
          Adicione pelo menos <b className="vx-mono">{money(popupVerba.faltante)}</b> ao caixa para publicar. Após a confirmação do pagamento, clique em <b>Publicar</b>.
        </div>
        <AbastecerCaixa emp={emp} db={db} up={up} aviso={aviso} />
        <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
          <button className="vx-btn vx-btn-primary" style={{ flex: 1 }} disabled={publicando} onClick={repetirPublicacao}>
            <Rocket size={14} /> {publicando ? "Publicando…" : "Adicionar saldo e publicar"}
          </button>
        </div>
        <button className="vx-btn vx-btn-block" style={{ marginTop: 8 }} onClick={() => { setPopupVerba(null); aviso("Campanha mantida como rascunho."); }}>
          Salvar como rascunho
        </button>
      </div>
    </div>
  );

  const popupPublicadoModal = popupPublicado && (
    <div onClick={() => setPopupPublicado(null)} role="dialog" aria-modal="true" aria-labelledby="titulo-publicada" style={{ position: "fixed", inset: 0, zIndex: 140, background: "rgba(248,250,252,.45)", backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 18, boxShadow: "0 20px 50px rgba(0,0,0,.14)", width: "100%", maxWidth: 420, padding: "28px 26px", textAlign: "center" }}>
        <div style={{ width: 56, height: 56, borderRadius: "50%", background: "var(--brand-50)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 14px" }}>
          <CheckCircle2 size={28} color="var(--brand)" />
        </div>
        <h3 id="titulo-publicada" className="vx-disp" style={{ margin: "0 0 6px", fontSize: 19 }}>{popupPublicado.funcoes > 1 ? "Operação publicada!" : "Campanha publicada!"}</h3>
        {popupPublicado.titulo && <p style={{ margin: "0 0 8px", fontSize: 14, fontWeight: 600, color: "var(--ink)" }}>{popupPublicado.titulo}</p>}
        <p className="vx-mut" style={{ margin: "0 0 20px", fontSize: 13.5, lineHeight: 1.6 }}>
          {popupPublicado.funcoes > 1 ? `As ${popupPublicado.funcoes} funções da operação já estão visíveis` : "Ela já está visível"} para os profissionais e a verba foi reservada no caixa.
        </p>
        <button className="vx-btn vx-btn-primary vx-btn-block" autoFocus onClick={() => setPopupPublicado(null)}>Ok, entendi</button>
      </div>
    </div>
  );

  const popups = <>{popupPlanoModal}{popupVerbaModal}{popupPublicadoModal}</>;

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
          return { campaigns: existe ? d.campaigns.map((c) => c.id === criada.id ? { ...c, ...criada, status: c.status === "ativa" ? "ativa" : criada.status } : c) : [...(d.campaigns || []), criada] };
        });
        setCriando(false);
        setCriarComIA(false);
        setRascunhoEdicao(null);
        // Sempre volta para a lista: publicada → popup; com erro → aviso.
        setModo("lista");
        recarregar?.();
        if (publicada) setPopupPublicado({ titulo: tituloBaseOperacao(criada.titulo) || criada.titulo, funcoes: criada.campanhasOperacao?.length || 1 });
        else if (publicar) publicarCriada(criada);
        else aviso("Campanha salva como rascunho. Você pode publicar quando quiser.");
      }}
    />
  );

  // Item do menu: campanha individual ou o "representante" da operação (_grupo).
  const alvos = (c) => c?._grupo ? c._grupo.membros : [c];
  const nomeDe = (c) => c?._grupo ? c._grupo.titulo : c.titulo;

  const aplicarStatus = (ids, status) => up((d) => ({ campaigns: d.campaigns.map((x) => ids.includes(x.id) ? { ...x, status } : x) }));

  const arquivarCampanha = async (c) => {
    const lista = alvos(c).filter((m) => !["encerrada", "cancelada"].includes(m.status));
    if (!window.confirm(`Arquivar "${nomeDe(c) || "esta campanha"}"? ${c._grupo ? "Todas as funções ficarão" : "Ela ficará"} como encerrada${c._grupo ? "s" : ""}.`)) return;
    const ok = [];
    for (const m of lista) {
      const r = await api(`/campaigns/${m.id}/status`, { status: "encerrada" });
      if (!r || r.error) { aviso(r?.error || "Não foi possível arquivar a campanha."); break; }
      ok.push(m.id);
    }
    aplicarStatus(ok, "encerrada");
    if (ok.length === lista.length) aviso(c._grupo ? "Operação arquivada." : "Campanha arquivada.");
    recarregar?.();
  };

  const alternarCandidaturas = async (c) => {
    const abrir = c.candidaturasAbertas === false; // estava encerrada → reabrir
    const r = await apiPatch(`/campaigns/${c.id}`, { candidaturasAbertas: abrir });
    if (!r || r.error) return aviso(r?.error || "Não foi possível atualizar as candidaturas.");
    up((d) => ({ campaigns: d.campaigns.map((x) => x.id === c.id ? { ...x, candidaturasAbertas: abrir } : x) }));
    aviso(abrir ? "Candidaturas reabertas. Os profissionais já podem se candidatar." : "Candidaturas encerradas. A campanha aparece como encerrada para novos profissionais.");
  };

  const excluirCampanha = async (c) => {
    const lista = alvos(c);
    const ehRascunho = lista.every((m) => m.status === "rascunho");
    const msg = ehRascunho
      ? `Deseja excluir este rascunho? As configurações ${c._grupo ? "de todas as funções da operação" : "desta campanha"} serão removidas.`
      : `Excluir "${nomeDe(c) || "esta campanha"}"? Esta ação não pode ser desfeita.`;
    if (!window.confirm(msg)) return;
    for (const m of lista) {
      if (m.status === "rascunho") {
        // Rascunho é removido de fato; leads e materiais da biblioteca são preservados no backend.
        const r = await apiDelete(`/campaigns/${m.id}`);
        if (!r || r.error) return aviso(r?.error || "Não foi possível excluir o rascunho.");
        up((d) => ({ campaigns: (d.campaigns || []).filter((x) => x.id !== m.id) }));
      } else if (m.status !== "cancelada") {
        const r = await api(`/campaigns/${m.id}/status`, { status: "cancelada" });
        if (!r || r.error) return aviso(r?.error || "Não foi possível excluir a campanha.");
        aplicarStatus([m.id], "cancelada");
      }
    }
    aviso(ehRascunho ? "Rascunho excluído." : c._grupo ? "Operação excluída." : "Campanha excluída.");
    if (modo !== "lista") setModo("lista");
    recarregar?.();
  };

  // Editar (menu de 3 pontos): abre o assistente no registro existente — mesmo
  // id, mesma etapa — e nunca cria uma campanha nova. Na operação, todas as
  // funções voltam marcadas, cada uma com a configuração da sua campanha.
  const continuarRascunho = (c) => {
    let alvo = c?._grupo ? c._grupo.membros[0] : c;
    if (alvo.estruturaComercial === "operacao" && alvo.operacaoId) {
      const irmas = (db.campaigns || []).filter((x) => x.operacaoId === alvo.operacaoId && x.funcao && !["cancelada", "encerrada"].includes(x.status))
        .sort((a, b) => (Number(a.ordemOperacao) || 0) - (Number(b.ordemOperacao) || 0));
      if (irmas.length >= 2) {
        const porFuncao = {};
        const configs = {};
        for (const x of irmas) {
          porFuncao[x.funcao] = x.id;
          configs[`config_${x.funcao}`] = {
            vagas: x.vagas, nivelExperiencia: x.nivelExperiencia, processoAdmissao: x.processoAdmissao, origemProfissionais: x.origemProfissionais || "rycs",
            acoesAtivas: x.acoesAtivas || [], tarefas: x.tarefas || {}, remuneracaoCumulativa: x.remuneracaoCumulativa,
            prazoHoras: x.prazoHoras, limitePorProfissional: x.limitePorProfissional, orcamento: x.orcamento,
          };
        }
        alvo = { ...configs, ...alvo, titulo: tituloBaseOperacao(alvo.titulo), funcoesOperacao: irmas.map((x) => x.funcao), operacaoExistente: { operacaoId: alvo.operacaoId, porFuncao } };
      }
    }
    setRascunhoEdicao(alvo); setCriarComIA(false); setCriando(true);
  };

  // Pausar/retomar: na operação vale para todas as funções.
  const mudarStatusCampanha = async (c, status) => {
    if (status === "ativa") {
      if (bloqueado) { setPopupPlano("sem-plano"); return; }
      const pendentes = alvos(c).filter((m) => m.status !== "ativa");
      const ids = pendentes.length ? pendentes.map((m) => m.id) : alvos(c).map((m) => m.id);
      const retomada = pendentes.length > 0 && pendentes.every((m) => m.status === "pausada");
      return publicarIds(ids, { titulo: nomeDe(c), total: alvos(c).length, retomada });
    }
    const lista = alvos(c).filter((m) => status !== "pausada" || m.status === "ativa");
    const ok = [];
    for (const m of lista) {
      const r = await api(`/campaigns/${m.id}/status`, { status });
      if (!r || r.error) { aviso(r?.pendencias?.join(" · ") || r?.error || "Não foi possível alterar a campanha."); break; }
      ok.push(m.id);
    }
    aplicarStatus(ok, status);
    if (ok.length === lista.length) aviso(status === "pausada" ? (c._grupo ? "Operação pausada." : "Campanha pausada.") : "Campanha atualizada.");
  };

  const abrirCampanha = (c, inicial = null) => {
    if (c?._grupo) return abrirOperacao(c._grupo, inicial ? "candidaturas" : null);
    setSelecionada(c.id); setDetalheInicial(inicial); setModo("detalhe");
  };
  const abrirOperacao = (g, foco = null) => {
    let aba = "geral";
    let abaDetalhe = null;
    if (foco === "candidaturas") {
      const alvo = g.membros.find((m) => (m.candidaturas || []).some((a) => a.status === "pendente")) || g.membros[0];
      aba = alvo.id;
      abaDetalhe = { [alvo.id]: { aba: "profissionais", filtro: "pendente" } };
    }
    setOperacaoAberta({ operacaoId: g.operacaoId, aba, abaDetalhe });
    setModo("operacao");
  };

  if (modo === "operacao" && operacaoAberta) {
    const membros = membrosDaOperacao(operacaoAberta.operacaoId);
    if (membros.length) {
      const grupo = { operacaoId: operacaoAberta.operacaoId, membros, titulo: tituloBaseOperacao(membros[0].titulo) };
      const rep = { ...membros[0], _grupo: grupo };
      return <>
        <GerenciarOperacao
          key={`${operacaoAberta.operacaoId}-${operacaoAberta.aba}`}
          membros={membros}
          vinculos={vinculos}
          db={db}
          pais={emp?.pais}
          abaInicial={operacaoAberta.aba}
          abaDetalheInicial={operacaoAberta.abaDetalhe}
          onVoltar={() => setModo("lista")}
          onEditar={() => continuarRascunho(rep)}
          onStatusOperacao={(s) => mudarStatusCampanha(rep, s)}
          onStatusMembro={(m, s) => mudarStatusCampanha(m, s)}
        />
        {popups}
      </>;
    }
  }

  if (modo === "detalhe" && existente) return <>
    <CampaignDetail
      key={existente.id}
      campanha={existente}
      db={db}
      pais={emp?.pais}
      abaInicial={detalheInicial?.aba}
      filtroInicial={detalheInicial?.filtro}
      onVoltar={() => setModo("lista")}
      onEditar={() => continuarRascunho(existente)}
      onStatus={(s) => mudarStatusCampanha(existente, s)}
    />
    {popups}
  </>;

  return <>
    <CampanhaLista
      paisEmpresa={emp?.pais}
      campanhas={campanhas}
      vinculos={vinculos}
      submissions={(db.submissions || []).filter((s) => s.companyId === emp.id)}
      filtroBar={filtroBar}
      onAbrir={(c) => abrirCampanha(c)}
      onEditar={continuarRascunho}
      onContinuar={continuarRascunho}
      onCandidaturas={(c) => abrirCampanha(c, { aba: "profissionais", filtro: "pendente" })}
      onStatus={mudarStatusCampanha}
      onCriar={(ia) => {
        // Criar campanha (manual ou com IA) é liberado em todos os planos,
        // inclusive o gratuito. O plano e o caixa só pesam na hora de PUBLICAR.
        setRascunhoEdicao(null); setCriarComIA(ia); setCriando(true);
      }}
      onArquivar={arquivarCampanha}
      onExcluir={excluirCampanha}
      onToggleCandidaturas={alternarCandidaturas}
    />
    {popups}
  </>;
}
