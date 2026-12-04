import React, { useState, useMemo, useEffect, useRef, useCallback } from "react";
import {
  ArrowLeft, Target, BookOpen, Zap, Users, BarChart2, Award,
  CheckCircle, XCircle, TrendingUp, Calendar,
  DollarSign, Shield, ChevronDown, ChevronUp, ClipboardCheck,
  ShieldCheck, AlertCircle, ArrowRight, MessageCircle, Phone, Mail, Clock,
  GraduationCap, Lock, FileText, Video, Sparkles, Check,
  MapPin, HandCoins, Filter, CalendarCheck, RotateCcw, Settings, UserPlus,
  Upload, X, Plus, Info
} from "lucide-react";
import { money } from "../../lib/utils.js";
import { ACOES, TAXA } from "../../lib/constants.js";
import { api, apiPatch } from "../../lib/api.js";
import CertificacaoCampanha from "./CertificacaoCampanha.jsx";
import FichaLeadCompleta from "./FichaLeadCompleta.jsx";
import Tarefas from "./Tarefas.jsx";
import MeusEnvios from "./MeusEnvios.jsx";
import Curso from "./Curso.jsx";
import Chat from "../Chat.jsx";
import FichaQualificacaoLead, { StatusFichaChip } from "./FichaQualificacaoLead.jsx";
import RoteiroGuiado from "../voice/RoteiroGuiado.jsx";
import { TIPOS_RESPOSTA, CLASSIFICACOES, calcularScore } from "../../../shared/qualificacaoLeads.js";
import { STATUS_CONFIRMACAO } from "../../../shared/confirmacaoContato.js";
import { DEFINICAO_ATIVIDADES, ATIVIDADES_POR_OBJETIVO, STATUS_COMPROVACAO, METODOS_WHATSAPP } from "../../../shared/comprovacaoAtividades.js";
import { numeroWhatsappLink } from "../../../shared/onboarding.js";
import EstruturaOperacao from "../ui/EstruturaOperacao.jsx";
import { FUNCOES } from "../../../shared/funcoes.js";
import { STATUS_EQUIPE, DISPONIBILIDADE } from "../../../shared/operacaoCampanha.js";

// Campos JSON da campanha podem chegar já como lista/objeto ou como texto.
const lerCampoJson = (v, padrao) => {
  let val = v;
  for (let i = 0; i < 2 && typeof val === "string"; i++) { try { val = JSON.parse(val || "null"); } catch { return padrao; } }
  if (Array.isArray(padrao)) return Array.isArray(val) ? val : padrao;
  return val && typeof val === "object" && !Array.isArray(val) ? val : padrao;
};

const ABAS = [
  { id: "visao", label: "Visão Geral", Icon: Target },
  { id: "treinamento", label: "Treinamento", Icon: BookOpen },
  { id: "operacao", label: "Operação", Icon: Zap },
  { id: "leads", label: "Leads", Icon: ClipboardCheck },
  { id: "equipe", label: "Equipe", Icon: Users },
  { id: "resultados", label: "Meus Resultados", Icon: BarChart2 },
  { id: "envios", label: "Meus Envios", Icon: CheckCircle },
  { id: "agenda", label: "Agenda", Icon: Calendar },
  { id: "chat", label: "Chat", Icon: null },
];

// Orçamento da campanha calculado a partir das submissions aprovadas/pendentes
function calcularOrcamento(campanha, submissions) {
  const subs = submissions.filter((s) => s.campaignId === campanha.id);
  const aprovados = subs.filter((s) => ["liberado", "aprovado"].includes(s.status));
  const pendentes = subs.filter((s) => ["pendente", "revisao", "ia_aprovado"].includes(s.status));
  const consumido = aprovados.reduce((a, s) => a + (s.valor || 0), 0);
  const aguardando = pendentes.reduce((a, s) => a + (s.valor || 0), 0);
  const total = campanha.orcamento || 0;
  const disponivel = Math.max(0, total - consumido - aguardando);
  return { total, consumido, aguardando, disponivel };
}

function BadgeStatus({ status }) {
  const mapa = {
    ativa: { label: "Ativa", color: "#16a34a", bg: "#f0fdf4" },
    pausada: { label: "Pausada", color: "#92400e", bg: "#fef3c7" },
    encerrada: { label: "Encerrada", color: "#6b7280", bg: "var(--surface-3)" },
  };
  const s = mapa[status] || mapa.encerrada;
  return (
    <span style={{ background: s.bg, color: s.color, borderRadius: 99, padding: "2px 10px", fontSize: 11.5, fontWeight: 700 }}>{s.label}</span>
  );
}

function InfoRow({ label, value }) {
  if (!value) return null;
  return (
    <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderBottom: "1px solid var(--border)", fontSize: 13 }}>
      <span className="vx-mut">{label}</span>
      <span style={{ fontWeight: 500, maxWidth: "55%", textAlign: "right" }}>{value}</span>
    </div>
  );
}

function OrcamentoCard({ campanha, submissions }) {
  const orc = calcularOrcamento(campanha, submissions);
  if (!orc.total) return null;
  const pct = orc.total > 0 ? Math.min(100, Math.round(((orc.consumido + orc.aguardando) / orc.total) * 100)) : 0;
  return (
    <div className="vx-card" style={{ padding: 16, marginBottom: 14 }}>
      <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 12, display: "flex", alignItems: "center", gap: 6 }}>
        <DollarSign size={14} color="var(--brand)" /> Orçamento da campanha
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
        {[
          { l: "Total", v: money(orc.total), accent: false },
          { l: "Consumido", v: money(orc.consumido), accent: false },
          { l: "Disponível", v: money(orc.disponivel), accent: true },
          { l: "Aguardando aprovação", v: money(orc.aguardando), accent: false },
        ].map(({ l, v, accent }) => (
          <div key={l} style={{ background: "var(--surface-2)", borderRadius: 10, padding: "10px 12px" }}>
            <div style={{ fontSize: 11, color: "var(--ink-2)", marginBottom: 3 }}>{l}</div>
            <div style={{ fontWeight: 700, fontSize: 15, color: accent ? "var(--brand)" : "var(--ink)" }}>{v}</div>
          </div>
        ))}
      </div>
      <div style={{ background: "var(--surface-3)", height: 6, borderRadius: 99, overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${pct}%`, background: pct > 85 ? "#dc2626" : "var(--brand)", borderRadius: 99 }} />
      </div>
      <div style={{ fontSize: 11, color: "var(--ink-2)", marginTop: 4, textAlign: "right" }}>{pct}% utilizado</div>
    </div>
  );
}

function BloqueioCard({ onIrTreinamento }) {
  return (
    <div className="vx-card" style={{ padding: 24, textAlign: "center", border: "2px dashed var(--border)" }}>
      <Shield size={28} color="var(--muted)" />
      <div style={{ fontWeight: 700, fontSize: 15, marginTop: 12, marginBottom: 8 }}>Conclua a certificação para operar</div>
      <p className="vx-mut" style={{ fontSize: 13, margin: "0 0 16px" }}>Esta campanha exige que você seja aprovado no quiz de certificação antes de executar tarefas.</p>
      <button className="vx-btn" onClick={onIrTreinamento}>Ir para o Treinamento</button>
    </div>
  );
}

function AcaoCard({ tipo, valor, acoes, onRegistrar }) {
  const def = acoes[tipo];
  if (!def) return null;
  const { Icon, nome, regra } = def;
  return (
    <div className="vx-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600, fontSize: 14 }}>
          {Icon && <Icon size={16} color="var(--brand)" />}
          {nome}
        </div>
        <span style={{ fontWeight: 700, fontSize: 16, color: "var(--brand)" }}>{money(valor)}</span>
      </div>
      <p className="vx-mut" style={{ fontSize: 12.5, margin: 0, lineHeight: 1.5 }}>{regra}</p>
      <button className="vx-btn vx-btn-sm" onClick={() => onRegistrar(tipo)}>Registrar ação</button>
    </div>
  );
}

function PrepararBlock({ campanha, eu, onConcluirModulo }) {
  const [aberto, setAberto] = useState({});
  const mod = campanha.modalidadeTreinamento || (campanha.exigeCertificacao ? "obrigatorio" : "sem");
  const obrigatorio = mod === "obrigatorio";

  // Coleta todos os módulos disponíveis
  const modulos = [];
  const conts = campanha.conteudosTreinamento || [];
  if (conts.includes("kit") || (!conts.length && campanha.treinamento?.length)) {
    (campanha.treinamento || []).forEach((m, i) => modulos.push({ id: m.id || `m${i}`, tipo: "proprio", label: m.titulo || `Módulo ${i + 1}`, Icon: FileText, conteudo: m.conteudo }));
  }
  if (conts.includes("academy") && (campanha.academySelecionados || []).length) {
    campanha.academySelecionados.forEach((t) => modulos.push({ id: t.id, tipo: "academy", label: t.titulo || t.nome || "Treinamento", Icon: GraduationCap }));
  }
  if (conts.includes("ia") && campanha.treinamento?.length && !conts.includes("proprio")) {
    campanha.treinamento.forEach((m, i) => modulos.push({ id: m.id || `ia${i}`, tipo: "ia", label: m.titulo || `Módulo ${i + 1}`, Icon: Sparkles, conteudo: m.conteudo }));
  }
  const temQuiz = campanha.validacaoTreinamento === "teste" && (campanha.perguntas || campanha.quiz || []).length > 0;
  if (temQuiz) modulos.push({ id: "quiz", tipo: "quiz", label: "Teste de conhecimento", Icon: ClipboardCheck });

  // Fallback legado
  if (!modulos.length && campanha.treinamento?.length) {
    campanha.treinamento.forEach((m, i) => modulos.push({ id: m.id || `leg${i}`, tipo: "proprio", label: m.titulo || `Módulo ${i + 1}`, Icon: FileText, conteudo: m.conteudo }));
  }

  const progresso = campanha.progressoTreinamento || {};
  const concluidos = modulos.filter((m) => progresso[m.id]).length;
  const pct = modulos.length ? Math.round((concluidos / modulos.length) * 100) : 0;
  const tudo = pct === 100;
  const proximoPendente = modulos.find((m) => !progresso[m.id]);

  if (mod === "sem" && !campanha.treinamento?.length) {
    return (
      <div className="vx-card" style={{ padding: 20, textAlign: "center" }}>
        <BookOpen size={22} color="var(--muted)" />
        <p className="vx-mut" style={{ marginTop: 8 }}>Nenhum treinamento configurado para esta campanha.</p>
      </div>
    );
  }

  return (
    <div>
      {/* Header: Prepare-se para começar */}
      <div className="vx-card" style={{ padding: 18, marginBottom: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 10 }}>
          <div style={{ width: 40, height: 40, borderRadius: 10, background: tudo ? "#dcfce7" : "var(--brand-50,#EFF6FF)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
            <GraduationCap size={20} color={tudo ? "#16a34a" : "var(--brand)"} />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 1 }}>Prepare-se para começar</div>
            <div className="vx-mut" style={{ fontSize: 12.5 }}>Conclua seu treinamento para liberar as atividades.</div>
          </div>
          <div style={{ textAlign: "right", flexShrink: 0 }}>
            <div style={{ fontSize: 18, fontWeight: 800, color: tudo ? "#16a34a" : "var(--brand)" }}>{pct}%</div>
            <div className="vx-mut" style={{ fontSize: 11 }}>{concluidos}/{modulos.length}</div>
          </div>
        </div>
        <div style={{ height: 8, borderRadius: 4, background: "var(--border)", overflow: "hidden" }}>
          <div style={{ height: "100%", width: `${pct}%`, background: tudo ? "#16a34a" : "var(--brand)", borderRadius: 4, transition: "width .4s" }} />
        </div>
      </div>

      {/* Lista de módulos */}
      <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 12 }}>
        {modulos.map((m) => {
          const feito = !!progresso[m.id];
          const { Icon } = m;
          return (
            <div key={m.id}
              className="vx-card"
              style={{ padding: 0, overflow: "hidden", border: feito ? "1px solid #bbf7d0" : undefined }}>
              <button
                style={{ width: "100%", padding: "12px 14px", display: "flex", alignItems: "center", gap: 12, background: feito ? "#f0fdf4" : "transparent", border: "none", cursor: m.conteudo ? "pointer" : "default", textAlign: "left" }}
                onClick={() => m.conteudo && setAberto((p) => ({ ...p, [m.id]: !p[m.id] }))}
              >
                <div style={{ width: 32, height: 32, borderRadius: 8, background: feito ? "#dcfce7" : "var(--brand-50,#EFF6FF)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  <Icon size={15} color={feito ? "#16a34a" : "var(--brand)"} />
                </div>
                <span style={{ flex: 1, fontSize: 13.5, fontWeight: 600 }}>{m.label}</span>
                {feito
                  ? <CheckCircle size={18} color="#16a34a" />
                  : m.conteudo ? (aberto[m.id] ? <ChevronUp size={14} /> : <ChevronDown size={14} />) : null}
              </button>
              {aberto[m.id] && m.conteudo && (
                <div style={{ padding: "0 14px 14px", fontSize: 13, lineHeight: 1.7, whiteSpace: "pre-wrap" }}>{m.conteudo}</div>
              )}
            </div>
          );
        })}
      </div>

      {/* Certificação / quiz */}
      {temQuiz && !campanha.quizAprovado && (
        <div style={{ marginBottom: 12 }}>
          <CertificacaoCampanha campanha={campanha} eu={eu} onAprovado={() => {}} />
        </div>
      )}
      {temQuiz && campanha.quizAprovado && (
        <div style={{ display: "flex", alignItems: "center", gap: 6, color: "#16a34a", fontWeight: 600, fontSize: 13, marginBottom: 12 }}>
          <CheckCircle size={15} /> Teste de conhecimento concluído
        </div>
      )}

      {/* Botão continuar */}
      {!tudo && proximoPendente && (
        <button className="vx-btn vx-btn-primary" style={{ width: "100%", background: "var(--brand)", borderColor: "var(--brand)", justifyContent: "center", gap: 8 }}>
          <BookOpen size={15} /> Continuar treinamento
        </button>
      )}

      {/* Aviso bloqueio */}
      {obrigatorio && !tudo && (
        <div style={{ display: "flex", alignItems: "center", gap: 7, marginTop: 10, fontSize: 12.5, color: "var(--muted)", justifyContent: "center" }}>
          <Lock size={13} /> Atividades aguardando liberação
        </div>
      )}
      {tudo && obrigatorio && (
        <div style={{ display: "flex", alignItems: "center", gap: 7, marginTop: 10, fontSize: 12.5, color: "#16a34a", fontWeight: 600, justifyContent: "center" }}>
          <CheckCircle size={13} /> Treinamento concluído — atividades liberadas
        </div>
      )}
    </div>
  );
}

// Operação em equipe: estrutura, quem está em cada função, formação e a
// disponibilidade do profissional (com o motivo quando falta uma etapa).
function MinhaEquipe({ campanha }) {
  const [eq, setEq] = useState(null);
  useEffect(() => {
    let ativo = true;
    api(`/operacoes/${campanha.operacaoId}/equipe`).then((r) => { if (ativo && r && !r.error) setEq(r); }).catch(() => {});
    return () => { ativo = false; };
  }, [campanha.operacaoId]);
  if (!eq) return null;
  const membros = eq.funcoes.map((f) => ({ id: f.campaignId, funcao: f.funcao }));
  const nome = (f) => FUNCOES[f]?.nome || String(f || "").toUpperCase();
  const preenchidas = eq.funcoes.filter((f) => f.ocupada).length;
  const pct = Math.round((preenchidas / Math.max(1, eq.funcoes.length)) * 100);
  const disp = eq.minha?.disponibilidade;
  const situacao = (f) => {
    if (f.ocupada) return f.internos && !f.aprovados ? "Equipe interna" : `${f.aprovados}${f.vagas ? `/${f.vagas}` : ""} aprovado${f.aprovados === 1 ? "" : "s"}`;
    if (f.pendentes) return "Em seleção";
    return "Aguardando profissional";
  };
  return (
    <div className="vx-card" style={{ padding: 16, marginBottom: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        <div style={{ fontWeight: 700, fontSize: 14, display: "flex", alignItems: "center", gap: 6 }}><Users size={15} /> Minha equipe</div>
        <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--brand)", background: "var(--brand-50)", borderRadius: 999, padding: "2px 10px" }}>{STATUS_EQUIPE[eq.status] || eq.status}</span>
      </div>
      <EstruturaOperacao membros={membros} vinculos={eq.vinculos} compacto
        rodape={(m) => { const f = eq.funcoes.find((x) => x.campaignId === m.id); return `${m.id === campanha.id ? "Você · " : ""}${situacao(f)}`; }} />
      <div style={{ marginTop: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--muted)", marginBottom: 4 }}>
          <span>Formação da equipe</span><span>{preenchidas} de {eq.funcoes.length} funções preenchidas</span>
        </div>
        <div role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Formação da equipe" style={{ height: 6, borderRadius: 999, background: "var(--surface-2)", overflow: "hidden" }}>
          <div style={{ width: `${pct}%`, height: "100%", background: "var(--brand)" }} />
        </div>
      </div>
      <div style={{ display: "grid", gap: 6, marginTop: 12 }}>
        {eq.funcoes.map((f) => (
          <div key={f.campaignId} style={{ fontSize: 12.5, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "baseline" }}>
            <b style={{ color: f.campaignId === campanha.id ? "var(--brand)" : "var(--ink)" }}>{nome(f.funcao)}{f.campaignId === campanha.id ? " (sua função)" : ""}:</b>
            <span className="vx-mut">
              {f.profissionais?.length ? f.profissionais.map((p) => p.eu ? "Você" : p.nome).join(", ") : situacao(f)}
              {f.internos > 0 && f.aprovados > 0 ? " + equipe interna" : ""}
              {!f.soInterno && f.vagasDisponiveis > 0 ? ` · ${f.vagasDisponiveis} vaga${f.vagasDisponiveis > 1 ? "s" : ""} aberta${f.vagasDisponiveis > 1 ? "s" : ""}` : ""}
            </span>
          </div>
        ))}
      </div>
      {disp && (
        <div role="status" style={{ marginTop: 12, padding: "10px 12px", borderRadius: 10, background: "var(--surface-2)", border: "1px solid var(--border)", fontSize: 12.5, display: "flex", gap: 8, alignItems: "flex-start" }}>
          <Info size={15} style={{ flexShrink: 0, marginTop: 1 }} />
          <span><b>{DISPONIBILIDADE[disp.status] || disp.status}.</b> {disp.mensagem}</span>
        </div>
      )}
    </div>
  );
}

function EquipeCard({ campanha, db }) {
  const apps = (campanha.candidaturas || []).filter((a) => a.status === "aprovado");
  const subs = (db.submissions || []).filter((s) => s.campaignId === campanha.id);
  const hoje = new Date().toDateString();
  const ativosHoje = new Set(
    subs.filter((s) => new Date(s.criadoEm).toDateString() === hoje).map((s) => s.sellerId)
  ).size;
  const aprovadas = subs.filter((s) => ["liberado", "aprovado"].includes(s.status)).length;
  const reunioes = subs.filter((s) => ["agendamento", "realizada"].includes(s.tipo) && ["liberado", "aprovado"].includes(s.status)).length;
  const vendas = subs.filter((s) => s.tipo === "venda" && ["liberado", "aprovado"].includes(s.status)).length;

  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 14 }}>
        {[
          { l: "Profissionais ativos", v: apps.length },
          { l: "Operando hoje", v: ativosHoje },
          { l: "Tarefas aprovadas", v: aprovadas },
          { l: "Reuniões", v: reunioes },
          { l: "Vendas fechadas", v: vendas },
        ].map(({ l, v }) => (
          <div key={l} className="vx-card" style={{ padding: "12px 14px" }}>
            <div style={{ fontSize: 11, color: "var(--ink-2)", marginBottom: 4 }}>{l}</div>
            <div style={{ fontWeight: 700, fontSize: 22 }}>{v}</div>
          </div>
        ))}
      </div>
      {apps.length === 0 && (
        <p className="vx-mut" style={{ textAlign: "center", fontSize: 13 }}>Nenhum profissional aprovado ainda.</p>
      )}
    </div>
  );
}

function MeusResultadosCard({ campanha, eu, db }) {
  const subs = (db.submissions || []).filter((s) => s.campaignId === campanha.id && s.sellerId === eu.id);
  const aprovadas = subs.filter((s) => ["liberado", "aprovado"].includes(s.status));
  const pendentes = subs.filter((s) => ["pendente", "revisao", "ia_aprovado", "ia_recusado"].includes(s.status));
  const recusadas = subs.filter((s) => ["recusado"].includes(s.status));
  const ganhoAprovado = aprovadas.reduce((a, s) => a + (s.valor || 0) * (1 - TAXA), 0);
  const ganhoPendente = pendentes.reduce((a, s) => a + (s.valor || 0) * (1 - TAXA), 0);
  const taxa = subs.length ? Math.round((aprovadas.length / subs.length) * 100) : null;
  const reunioes = aprovadas.filter((s) => ["agendamento", "realizada"].includes(s.tipo)).length;
  const vendas = aprovadas.filter((s) => s.tipo === "venda").length;

  if (!subs.length) {
    return (
      <div className="vx-card" style={{ padding: 24, textAlign: "center" }}>
        <TrendingUp size={24} color="var(--muted)" />
        <p className="vx-mut" style={{ marginTop: 10 }}>Você ainda não possui envios nesta campanha.</p>
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 14 }}>
        {[
          { l: "Realizadas", v: subs.length },
          { l: "Aprovadas", v: aprovadas.length },
          { l: "Pendentes", v: pendentes.length },
          { l: "Recusadas", v: recusadas.length },
          { l: "Reuniões", v: reunioes },
          { l: "Vendas", v: vendas },
        ].map(({ l, v }) => (
          <div key={l} className="vx-card" style={{ padding: "12px 14px" }}>
            <div style={{ fontSize: 11, color: "var(--ink-2)", marginBottom: 4 }}>{l}</div>
            <div style={{ fontWeight: 700, fontSize: 22 }}>{v}</div>
          </div>
        ))}
      </div>
      <div className="vx-card" style={{ padding: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10, padding: "6px 0", borderBottom: "1px solid var(--border)" }}>
          <span style={{ fontSize: 12.5, color: "var(--ink-2)" }}>Ganho aprovado</span>
          <span style={{ fontWeight: 700, color: "#16a34a" }}>{money(ganhoAprovado)}</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: "1px solid var(--border)" }}>
          <span style={{ fontSize: 12.5, color: "var(--ink-2)" }}>Ganho pendente</span>
          <span style={{ fontWeight: 700, color: "#92400e" }}>{money(ganhoPendente)}</span>
        </div>
        {taxa !== null && (
          <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0" }}>
            <span style={{ fontSize: 12.5, color: "var(--ink-2)" }}>Taxa de aprovação</span>
            <span style={{ fontWeight: 700 }}>{taxa}%</span>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Fase 02: Qualificação do lead pelo profissional ────────────────────
function QualificacaoLeadCard({ lead, campanha, onQualificado }) {
  const perguntas = lerCampoJson(campanha?.perguntasQualificacao, []);
  const criterios = lerCampoJson(campanha?.criteriosQualificacaoLeads, []);
  const [respostas, setRespostas] = useState(() => {
    try { return JSON.parse(lead?.qualificacaoParcial || lead?.qualificacaoRespostas || "[]"); } catch { return []; }
  });
  const [salvando, setSalvando] = useState(false);
  const [autoSalvo, setAutoSalvo] = useState(false);
  const autoSaveRef = useRef(null);

  if (!perguntas.length) return null;

  const setResposta = (perguntaId, valor) => {
    setRespostas((prev) => {
      const idx = prev.findIndex((r) => r.perguntaId === perguntaId);
      const novas = idx >= 0 ? prev.map((r, i) => i === idx ? { ...r, valor } : r) : [...prev, { perguntaId, valor }];
      if (autoSaveRef.current) clearTimeout(autoSaveRef.current);
      autoSaveRef.current = setTimeout(() => {
        apiPatch(`/campaigns/${campanha.id}/leads/${lead.id}/qualificacao-parcial`, { respostas: novas }).then((r) => {
          if (r && !r.error) { setAutoSalvo(true); setTimeout(() => setAutoSalvo(false), 2000); }
        });
      }, 1500);
      return novas;
    });
  };

  const resultado = calcularScore(respostas, criterios);

  const salvar = async () => {
    if (autoSaveRef.current) clearTimeout(autoSaveRef.current);
    setSalvando(true);
    const r = await api(`/leads/${lead.id}/qualificar`, { respostas });
    setSalvando(false);
    if (r && !r.error && onQualificado) onQualificado(r);
  };

  return (
    <div className="vx-card" style={{ padding: 16, marginBottom: 14 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
        <ClipboardCheck size={16} color="var(--brand)" />
        <span style={{ fontWeight: 700, fontSize: 14 }}>Qualificação: {lead.nome || "Lead"}</span>
        {resultado.score > 0 && (
          <span style={{ marginLeft: "auto", fontSize: 12, fontWeight: 700, color: CLASSIFICACOES[resultado.classificacao]?.cor || "var(--ink)" }}>
            Score: {resultado.score}
          </span>
        )}
      </div>
      <div style={{ display: "grid", gap: 10 }}>
        {perguntas.filter((p) => {
          if (!p.condicionalDe) return true;
          const respDep = respostas.find((r) => r.perguntaId === p.condicionalDe);
          return respDep && String(respDep.valor) === String(p.condicionalValor);
        }).map((p) => {
          const resp = respostas.find((r) => r.perguntaId === p.id);
          return (
            <div key={p.id}>
              <div style={{ fontSize: 13, fontWeight: 500, marginBottom: 4 }}>
                {p.texto}{p.obrigatoria && <span style={{ color: "#dc2626" }}> *</span>}
              </div>
              {p.tipo === "sim_nao" ? (
                <div style={{ display: "flex", gap: 8 }}>
                  {["Sim", "Não"].map((opt) => (
                    <button key={opt} className="vx-btn vx-btn-sm" style={{
                      background: resp?.valor === opt ? "var(--brand-50)" : "var(--surface)",
                      border: `1px solid ${resp?.valor === opt ? "var(--brand)" : "var(--border)"}`,
                      color: resp?.valor === opt ? "var(--brand)" : "var(--ink)",
                    }} onClick={() => setResposta(p.id, opt)}>{opt}</button>
                  ))}
                </div>
              ) : p.tipo === "escolha_unica" ? (
                <select className="vx-input" style={{ fontSize: 13 }} value={resp?.valor || ""}
                  onChange={(e) => setResposta(p.id, e.target.value)}>
                  <option value="">Selecione...</option>
                  {(p.opcoes || []).map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              ) : p.tipo === "escala" ? (
                <div style={{ display: "flex", gap: 4 }}>
                  {[1,2,3,4,5,6,7,8,9,10].map((n) => (
                    <button key={n} style={{
                      width: 28, height: 28, borderRadius: 6, fontSize: 11, fontWeight: 600,
                      border: `1px solid ${Number(resp?.valor) === n ? "var(--brand)" : "var(--border)"}`,
                      background: Number(resp?.valor) === n ? "var(--brand)" : "var(--surface)",
                      color: Number(resp?.valor) === n ? "#fff" : "var(--ink)", cursor: "pointer",
                    }} onClick={() => setResposta(p.id, n)}>{n}</button>
                  ))}
                </div>
              ) : p.tipo === "numero" || p.tipo === "valor_monetario" ? (
                <input className="vx-input" type="number" style={{ fontSize: 13 }} value={resp?.valor || ""}
                  onChange={(e) => setResposta(p.id, e.target.value)} placeholder={p.tipo === "valor_monetario" ? "R$ 0,00" : "0"} />
              ) : (
                <input className="vx-input" style={{ fontSize: 13 }} value={resp?.valor || ""}
                  onChange={(e) => setResposta(p.id, e.target.value)} placeholder="Responda aqui..." />
              )}
            </div>
          );
        })}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 14 }}>
        <div className="vx-mut" style={{ fontSize: 11.5 }}>
          {resultado.respondidas}/{resultado.total} respondidas
          {autoSalvo && <span style={{ marginLeft: 8, color: "var(--brand)", fontSize: 11 }}>Salvo automaticamente</span>}
        </div>
        <button className="vx-btn vx-btn-sm vx-btn-primary" disabled={salvando} onClick={salvar}>
          {salvando ? "Salvando..." : "Salvar qualificação"}
        </button>
      </div>
    </div>
  );
}

// ── Comprovação de atividades ────────────────────────────────────────────────

const ICONES_ATIVIDADE = {
  cadastro_lead: UserPlus, autenticidade_lead: ShieldCheck,
  contato_efetivo: MessageCircle, lead_qualificado: Filter,
  reuniao_agendada: CalendarCheck, reuniao_realizada: Users,
  negociacao: TrendingUp, venda_realizada: HandCoins,
  visita_presencial: MapPin, atendimento: ClipboardCheck,
  reativacao_cliente: RotateCcw, atividades_personalizadas: Settings,
};

const COR_STATUS = {
  nao_solicitada: "var(--muted)",
  aguardando_envio: "#F59E0B",
  enviada: "#3B82F6",
  aguardando_resposta: "#6366F1",
  confirmada: "#16A34A",
  nao_reconhecida: "#EF4444",
  expirada: "#F59E0B",
  falha_envio: "#DC2626",
  em_analise: "#8B5CF6",
};

const NOME_STATUS = {
  nao_solicitada: "Não solicitada",
  aguardando_envio: "Aguardando envio",
  enviada: "Enviada",
  aguardando_resposta: "Aguardando resposta",
  confirmada: "Confirmada",
  nao_reconhecida: "Não reconhecida",
  expirada: "Expirada",
  falha_envio: "Falha no envio",
  em_analise: "Em análise",
};

function ModalSolicitarConfirmacao({ campanha, lead, atividadeId, metodoId, pessoas, onEnviado, onFechar, aviso }) {
  const [pessoaSel, setPessoaSel] = useState(null);
  const [addPessoa, setAddPessoa] = useState(false);
  const [novaPessoa, setNovaPessoa] = useState({ nome: "", cargo: "", telefone: "" });
  const [salvandoPessoa, setSalvandoPessoa] = useState(false);
  const [enviando, setEnviando] = useState(false);

  const def = DEFINICAO_ATIVIDADES[atividadeId] || {};
  const contatos = pessoas.length > 0 ? pessoas : [{ id: "lead", nome: lead.nome, cargo: lead.cargo || "", telefone: lead.telefone || "", principal: 1 }];
  const sel = pessoaSel || contatos[0];

  const previaMensagem = `Olá, ${sel?.nome || ""}! Tudo bem?\nO profissional [nome], que está atuando comercialmente em nome da ${campanha.titulo}, informou que realizou um atendimento com você.\n\n${def.perguntaCliente || "Você confirma esta atividade?"}`;

  async function cadastrarPessoa() {
    if (!novaPessoa.nome.trim()) { aviso("Informe o nome."); return; }
    setSalvandoPessoa(true);
    const r = await api(`/campaigns/${campanha.id}/leads/${lead.id}/pessoas`, novaPessoa);
    setSalvandoPessoa(false);
    if (r?.id) {
      pessoas.push(r);
      setPessoaSel(r);
      setAddPessoa(false);
      setNovaPessoa({ nome: "", cargo: "", telefone: "" });
    } else {
      aviso(r?.error || "Não foi possível salvar.");
    }
  }

  async function enviar() {
    if (!sel?.telefone) { aviso("Selecione um contato com telefone."); return; }
    setEnviando(true);
    const r = await api(`/campaigns/${campanha.id}/leads/${lead.id}/solicitar-comprovacao`, {
      atividadeId, metodoId, pessoaContato: sel,
    });
    setEnviando(false);
    if (r?.enviado) {
      aviso("Solicitação enviada!");
      onEnviado({ atividadeId, metodoId, status: "aguardando_resposta", pessoaContato: sel });
    } else {
      aviso(r?.motivo === "limite_reenvio" ? "Limite de reenvios atingido." : r?.motivo === "numero_invalido" ? "Número de WhatsApp inválido." : "Falha ao enviar.");
    }
  }

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", zIndex: 1200, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div className="vx-card" style={{ width: "100%", maxWidth: 480, maxHeight: "90vh", overflowY: "auto", padding: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: "var(--ink)" }}>Solicitar confirmação pelo WhatsApp</div>
          <button onClick={onFechar} style={{ background: "none", border: "none", cursor: "pointer", padding: 4 }}><X size={18} color="var(--muted)" /></button>
        </div>

        <div style={{ padding: "10px 12px", borderRadius: 8, background: "var(--brand-50, #EFF6FF)", marginBottom: 16, display: "flex", gap: 10, alignItems: "center" }}>
          <MessageCircle size={16} color="var(--brand)" />
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: "var(--brand)" }}>{def.nome || atividadeId}</div>
            <div className="vx-mut" style={{ fontSize: 11.5 }}>{def.descricaoBreve}</div>
          </div>
        </div>

        <div style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)", marginBottom: 8 }}>Destinatário</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 10 }}>
          {contatos.map((p) => (
            <button key={p.id || p.nome} type="button" onClick={() => setPessoaSel(p)} style={{
              display: "flex", alignItems: "center", gap: 10, padding: "9px 12px", borderRadius: 8, textAlign: "left",
              border: `1.5px solid ${(pessoaSel?.id || contatos[0]?.id) === (p.id) ? "var(--brand)" : "var(--border)"}`,
              background: (pessoaSel?.id || contatos[0]?.id) === (p.id) ? "var(--brand-50, #EFF6FF)" : "var(--surface)",
              cursor: "pointer", width: "100%",
            }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: "var(--ink)" }}>{p.nome}</div>
                {p.cargo && <div className="vx-mut" style={{ fontSize: 11.5 }}>{p.cargo}</div>}
                <div style={{ fontSize: 11.5, color: "var(--muted)" }}>{p.telefone || "Sem telefone"}</div>
              </div>
              {(pessoaSel?.id || contatos[0]?.id) === p.id && <Check size={14} color="var(--brand)" />}
            </button>
          ))}
        </div>

        {addPessoa ? (
          <div style={{ padding: "12px", borderRadius: 8, border: "1px solid var(--border)", marginBottom: 10 }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 8 }}>Novo responsável</div>
            <input className="vx-input" placeholder="Nome *" value={novaPessoa.nome} onChange={(e) => setNovaPessoa((p) => ({ ...p, nome: e.target.value }))} style={{ marginBottom: 6 }} />
            <input className="vx-input" placeholder="Cargo" value={novaPessoa.cargo} onChange={(e) => setNovaPessoa((p) => ({ ...p, cargo: e.target.value }))} style={{ marginBottom: 6 }} />
            <input className="vx-input" placeholder="WhatsApp *" value={novaPessoa.telefone} onChange={(e) => setNovaPessoa((p) => ({ ...p, telefone: e.target.value }))} style={{ marginBottom: 10 }} />
            <div style={{ display: "flex", gap: 6 }}>
              <button className="vx-btn vx-btn-primary vx-btn-sm" onClick={cadastrarPessoa} disabled={salvandoPessoa}>{salvandoPessoa ? "Salvando..." : "Salvar"}</button>
              <button className="vx-btn vx-btn-ghost vx-btn-sm" onClick={() => setAddPessoa(false)}>Cancelar</button>
            </div>
          </div>
        ) : (
          <button className="vx-btn vx-btn-ghost vx-btn-sm" style={{ marginBottom: 14, gap: 6 }} onClick={() => setAddPessoa(true)}>
            <Plus size={13} /> Cadastrar outro responsável
          </button>
        )}

        <div style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)", marginBottom: 6 }}>Prévia da mensagem</div>
        <div style={{ padding: "10px 12px", borderRadius: 8, background: "#E7F9EE", border: "1px solid #A7F3C0", fontSize: 12, lineHeight: 1.6, whiteSpace: "pre-line", color: "#166534", marginBottom: 16 }}>
          {previaMensagem}
        </div>

        <button className="vx-btn vx-btn-primary" style={{ width: "100%", justifyContent: "center", gap: 8 }} onClick={enviar} disabled={enviando || !sel?.telefone}>
          <MessageCircle size={14} /> {enviando ? "Enviando..." : "Enviar solicitação"}
        </button>
      </div>
    </div>
  );
}

function CardAtividadeComprovacao({ atividadeId, metodos, comprovacoes, onSolicitarWpp, valorRemuneracao }) {
  const [expandido, setExpandido] = useState(false);
  const def = DEFINICAO_ATIVIDADES[atividadeId];
  if (!def) return null;
  const Icon = ICONES_ATIVIDADE[atividadeId] || ClipboardCheck;

  const getComprovacao = (metodoId) => comprovacoes.find((c) => c.atividadeId === atividadeId && c.metodoId === metodoId);
  const total = metodos.length;
  const confirmados = metodos.filter((m) => getComprovacao(m)?.status === "confirmada").length;
  const temPendente = metodos.some((m) => {
    const st = getComprovacao(m)?.status || "nao_solicitada";
    return st !== "confirmada";
  });

  const statusGeral = confirmados === total && total > 0 ? "confirmada"
    : metodos.some((m) => getComprovacao(m)?.status === "aguardando_resposta") ? "aguardando_resposta"
    : metodos.some((m) => getComprovacao(m)?.status === "nao_reconhecida") ? "nao_reconhecida"
    : "nao_solicitada";

  return (
    <div style={{ border: "1.5px solid var(--border)", borderRadius: 12, overflow: "hidden", background: "var(--surface)", marginBottom: 8 }}>
      <button type="button" onClick={() => setExpandido((v) => !v)} style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "13px 16px", background: "none", border: "none", cursor: "pointer", textAlign: "left" }}>
        <div style={{ width: 36, height: 36, borderRadius: 8, background: statusGeral === "confirmada" ? "#DCFCE7" : "var(--brand-50, #EFF6FF)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <Icon size={18} color={statusGeral === "confirmada" ? "#16A34A" : "var(--brand)"} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--ink)" }}>{def.nome}</div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            {valorRemuneracao > 0 && <span style={{ fontSize: 11.5, fontWeight: 600, color: "var(--brand)" }}>R$ {valorRemuneracao.toFixed(2)}</span>}
            <span style={{ fontSize: 11.5, color: COR_STATUS[statusGeral] || "var(--muted)", fontWeight: 600 }}>{NOME_STATUS[statusGeral] || statusGeral}</span>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
          <span style={{ fontSize: 11, color: confirmados === total && total > 0 ? "#16A34A" : "var(--muted)", fontWeight: 600 }}>{confirmados}/{total}</span>
          {expandido ? <ChevronUp size={16} color="var(--muted)" /> : <ChevronDown size={16} color="var(--muted)" />}
        </div>
      </button>

      {expandido && (
        <div style={{ borderTop: "1px solid var(--border)", padding: "12px 16px" }}>
          {metodos.map((metodoId) => {
            const metDef = def.metodos.find((m) => m.id === metodoId);
            if (!metDef) return null;
            const comprov = getComprovacao(metodoId);
            const status = comprov?.status || "nao_solicitada";
            const cor = COR_STATUS[status] || "var(--muted)";
            const podeEnviarWpp = metDef.exigeWhatsapp && !["confirmada", "nao_reconhecida", "aguardando_resposta"].includes(status);
            const podeReenviar = metDef.exigeWhatsapp && ["expirada", "falha_envio", "nao_reconhecida"].includes(status);
            return (
              <div key={metodoId} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 0", borderBottom: "1px solid var(--border-light, var(--border))" }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, color: "var(--ink)" }}>{metDef.label}</div>
                  <div style={{ fontSize: 11.5, fontWeight: 600, color: cor }}>{NOME_STATUS[status] || status}</div>
                </div>
                {(podeEnviarWpp || podeReenviar) && (
                  <button className="vx-btn vx-btn-sm" style={{ gap: 5, flexShrink: 0, marginLeft: 10 }} onClick={() => onSolicitarWpp(atividadeId, metodoId)}>
                    <MessageCircle size={12} />
                    {podeReenviar ? "Reenviar" : "Solicitar confirmação"}
                  </button>
                )}
                {metDef.automatico && status === "nao_solicitada" && (
                  <span className="vx-mut" style={{ fontSize: 11, flexShrink: 0, marginLeft: 8 }}>Automático</span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ComprovacaoAtividades({ campanha, lead, eu, aviso }) {
  const [dados, setDados] = useState(null);
  const [loading, setLoading] = useState(false);
  const [modal, setModal] = useState(null); // { atividadeId, metodoId }

  const carregarComprovacoes = useCallback(async () => {
    if (!lead?.id || !campanha?.id) return;
    setLoading(true);
    const r = await api(`/campaigns/${campanha.id}/leads/${lead.id}/comprovacoes`, null, "GET");
    setLoading(false);
    if (r && !r.error) setDados(r);
  }, [lead?.id, campanha?.id]);

  useEffect(() => { carregarComprovacoes(); }, [carregarComprovacoes]);

  if (!dados && !loading) return null;
  if (loading) return <div className="vx-mut" style={{ fontSize: 12.5, padding: "10px 0" }}>Carregando comprovações...</div>;
  if (!dados) return null;

  const { comprovacoes = [], pessoas = [], objetivoUI = "personalizar", validacaoAtividades = {} } = dados;
  const atividadesDoObjetivo = ATIVIDADES_POR_OBJETIVO[objetivoUI] || ATIVIDADES_POR_OBJETIVO.personalizar;

  const metodosDaAtividade = (atId) => {
    if (validacaoAtividades[atId]) return validacaoAtividades[atId];
    return DEFINICAO_ATIVIDADES[atId]?.recomendados || [];
  };

  const handleEnviado = ({ atividadeId, metodoId, status, pessoaContato }) => {
    setDados((prev) => {
      const existing = (prev.comprovacoes || []).find((c) => c.atividadeId === atividadeId && c.metodoId === metodoId);
      const updated = existing
        ? prev.comprovacoes.map((c) => c.atividadeId === atividadeId && c.metodoId === metodoId ? { ...c, status, pessoaContato } : c)
        : [...prev.comprovacoes, { atividadeId, metodoId, status, pessoaContato, leadId: lead.id, campaignId: campanha.id }];
      return { ...prev, comprovacoes: updated };
    });
    setModal(null);
  };

  return (
    <div className="vx-card" style={{ padding: 16, marginBottom: 14 }}>
      <div style={{ fontSize: 14, fontWeight: 700, color: "var(--ink)", marginBottom: 4 }}>Comprovação das atividades</div>
      <p className="vx-mut" style={{ fontSize: 12, marginTop: 0, marginBottom: 12 }}>Requisitos de comprovação definidos pela empresa para esta campanha.</p>

      {atividadesDoObjetivo.map((atId) => {
        const metodos = metodosDaAtividade(atId);
        if (!metodos.length) return null;
        const valor = campanha.tarefas?.[atId] || 0;
        return (
          <CardAtividadeComprovacao
            key={atId}
            atividadeId={atId}
            metodos={metodos}
            comprovacoes={comprovacoes}
            valorRemuneracao={valor}
            onSolicitarWpp={(atividadeId, metodoId) => setModal({ atividadeId, metodoId })}
          />
        );
      })}

      {modal && (
        <ModalSolicitarConfirmacao
          campanha={{ id: campanha.id, titulo: campanha.titulo || campanha.objetivo || "campanha" }}
          lead={lead}
          atividadeId={modal.atividadeId}
          metodoId={modal.metodoId}
          pessoas={pessoas}
          onEnviado={handleEnviado}
          onFechar={() => setModal(null)}
          aviso={aviso}
        />
      )}
    </div>
  );
}

// ── Fase 02: Recomendação de próxima atividade ─────────────────────────
function ProximaAtividadeCard({ lead, campanha, onAcao }) {
  const [rec, setRec] = useState(null);
  useEffect(() => {
    if (!lead?.id) return;
    api(`/leads/${lead.id}/proxima-atividade`, null, "GET").then((r) => {
      if (r && !r.error) setRec(r);
    });
  }, [lead?.id, lead?.etapa]);

  if (!rec || !rec.recomendacao?.acao) return null;
  const { acao, motivo, prioridade } = rec.recomendacao;
  const def = ACOES[acao];

  return (
    <div className="vx-card" style={{ padding: 14, marginBottom: 10, border: `1px solid ${prioridade === "alta" ? "var(--brand-100)" : "var(--border)"}`, background: prioridade === "alta" ? "var(--brand-50)" : "var(--surface)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <Zap size={14} color="var(--brand)" />
        <span style={{ fontSize: 12, fontWeight: 600 }}>Próxima ação sugerida:</span>
        <span style={{ fontSize: 13, fontWeight: 700, color: "var(--brand)" }}>{def?.nome || acao}</span>
      </div>
      <div className="vx-mut" style={{ fontSize: 11.5, marginTop: 4 }}>{motivo}</div>
      {acao !== "confirmacao" && onAcao && (
        <button className="vx-btn vx-btn-sm" style={{ marginTop: 8 }} onClick={() => onAcao(acao)}>
          Registrar <ArrowRight size={12} />
        </button>
      )}
    </div>
  );
}

// ── Fase 02: Status de confirmação ─────────────────────────────────────
function ConfirmacaoStatusCard({ lead }) {
  if (!lead || lead.confirmacaoStatus === "nao_enviada") return null;
  const st = STATUS_CONFIRMACAO[lead.confirmacaoStatus] || {};
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", borderRadius: 8, background: "var(--surface-2)", marginBottom: 8, fontSize: 12 }}>
      <ShieldCheck size={14} color={st.cor || "var(--ink-2)"} />
      <span>Confirmação: <b style={{ color: st.cor }}>{st.nome || lead.confirmacaoStatus}</b></span>
      {lead.confirmacaoRespondidaEm && <span className="vx-mut" style={{ marginLeft: "auto" }}>{new Date(lead.confirmacaoRespondidaEm).toLocaleDateString("pt-BR")}</span>}
    </div>
  );
}

function pedirRevisaoHumana(setDb, aviso, sub) {
  const liquido = +(sub.valor * (1 - TAXA)).toFixed(2);
  const motivo = "Vendedor contestou e pediu revisão humana. Motivo original da IA: " + (sub.motivo || "—");
  apiPatch(`/submissions/${sub.id}`, { status: "revisao", motivo });
  setDb((d) => ({
    ...d,
    submissions: d.submissions.map((s) => s.id === sub.id ? { ...s, status: "revisao", motivo } : s),
  }));
  aviso("Enviado para conferência humana da empresa.");
}

export default function CampanhaPage({ campanha, empresa, eu, db, setDb, up, aviso, voltar, recarregar }) {
  const [aba, setAba] = useState("visao");
  const [tipoAcao, setTipoAcao] = useState(null);
  const [leadSelecionado, setLeadSelecionado] = useState(null);
  const [leadsLocal, setLeadsLocal] = useState([]);

  useEffect(() => {
    const cl = (db.leads || []).filter((l) => l.campaignId === campanha.id);
    setLeadsLocal(cl);
  }, [db.leads, campanha.id]);

  const quizAprovado = campanha.quizAprovado || !campanha.exigeCertificacao || !(campanha.quiz?.length);
  const tarefas = campanha.tarefas || {};
  const tiposAtivos = Object.entries(tarefas).filter(([, v]) => v > 0);
  const fichaAtiva = !!lerCampoJson(campanha.qualificacaoConfig, {}).ativa;

  function abrirOperacao(tipo) {
    setTipoAcao(tipo);
    setAba("operacao");
  }

  const abas = ABAS.filter((a) => {
    if (a.id === "chat") return true;
    return true;
  });

  return (
    <div className="vx-fade">
      <button className="vx-btn vx-btn-ghost vx-btn-sm" style={{ marginBottom: 12, marginLeft: -8 }} onClick={voltar}>
        <ArrowLeft size={14} /> Campanhas
      </button>

      {/* Header da campanha */}
      <div className="vx-card" style={{ padding: 16, marginBottom: 14, background: "var(--surface-2)" }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
          <div style={{ flex: 1 }}>
            <div className="vx-eyebrow">{empresa.nome}</div>
            <div className="vx-disp" style={{ fontSize: 20, margin: "4px 0" }}>{campanha.titulo}</div>
            {campanha.descricao && <p className="vx-mut" style={{ fontSize: 12.5, margin: "4px 0 0" }}>{campanha.descricao}</p>}
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
            <BadgeStatus status={campanha.status} />
            {campanha.funcao && <span className="vx-chip">{campanha.funcao.toUpperCase()}</span>}
            {quizAprovado && campanha.quiz?.length > 0 && (
              <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "#16a34a", fontWeight: 600 }}>
                <Award size={12} /> Certificado
              </span>
            )}
          </div>
        </div>
        {tiposAtivos.length > 0 && (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}>
            {tiposAtivos.map(([tipo, valor]) => (
              <span key={tipo} className="vx-chip vx-mono" style={{ fontSize: 11 }}>
                {ACOES[tipo]?.nome || tipo} <b style={{ color: "var(--brand)" }}>{money(valor)}</b>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Abas */}
      <div className="vx-tabs" style={{ margin: "0 0 18px", overflowX: "auto" }}>
        {abas.map(({ id, label, Icon }) => (
          <button key={id} className="vx-tab" data-on={aba === id ? "1" : "0"} onClick={() => { setAba(id); setTipoAcao(null); }}>
            {Icon && <Icon size={13} style={{ marginRight: 4 }} />}
            {label}
          </button>
        ))}
      </div>

      {/* VISÃO GERAL */}
      {aba === "visao" && (
        <div className="vx-fade">
          {campanha.operacaoId && campanha.estruturaComercial === "operacao" && <MinhaEquipe campanha={campanha} />}
          <OrcamentoCard campanha={campanha} submissions={db.submissions || []} />
          <div className="vx-card" style={{ padding: 16, marginBottom: 14 }}>
            <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 10 }}>Detalhes da operação</div>
            <InfoRow label="Produto / serviço" value={campanha.produto || empresa.produto} />
            <InfoRow label="Objetivo" value={campanha.objetivo} />
            <InfoRow label="Público / ICP" value={campanha.publico || campanha.icp || empresa.icp} />
            <InfoRow label="Região" value={campanha.regiao} />
            <InfoRow label="Modelo de operação" value={campanha.modeloOperacao || campanha.funcao} />
            <InfoRow label="Prazo da campanha" value={campanha.duracaoDias ? `${campanha.duracaoDias} dias` : null} />
            <InfoRow label="Prazo de envio de evidência" value={campanha.prazoHoras ? `${campanha.prazoHoras}h após a ação` : null} />
            <InfoRow label="Candidaturas" value={campanha.candidaturasAbertas === false ? "Encerradas" : "Abertas"} />
            {campanha.requisitos && (
              <div className="vx-notice" style={{ marginTop: 10, fontSize: 12.5 }}>
                <b>Requisitos:</b> {campanha.requisitos}
              </div>
            )}
          </div>
          {tiposAtivos.length > 0 && (
            <div className="vx-card" style={{ padding: 16, marginBottom: 14 }}>
              <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 10 }}>Remuneração por ação</div>
              {tiposAtivos.map(([tipo, valor]) => (
                <div key={tipo} style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderBottom: "1px solid var(--border)", fontSize: 13 }}>
                  <span>{ACOES[tipo]?.nome || tipo}</span>
                  <span style={{ fontWeight: 700, color: "var(--brand)" }}>{money(valor)}</span>
                </div>
              ))}
            </div>
          )}
          {/* Suporte da empresa */}
          {(() => {
            const sup = campanha.suporte;
            if (!sup?.canais?.length) return null;
            const canaisVisiveis = [
              { key: "chat", Icon: MessageCircle, label: "Chat da RYCS", acao: () => setAba("chat") },
              { key: "whatsapp", Icon: Phone, label: "WhatsApp", acao: () => { const num = numeroWhatsappLink(sup.whatsappSuporte); if (num) window.open(`https://wa.me/${num}`, "_blank"); } },
              { key: "email", Icon: Mail, label: "E-mail", acao: () => { if (sup.emailSuporte) window.open(`mailto:${sup.emailSuporte}`, "_blank"); } },
            ].filter((c) => sup.canais.includes(c.key) && (c.key === "chat" || (c.key === "whatsapp" && sup.whatsappSuporte) || (c.key === "email" && sup.emailSuporte)));
            if (!canaisVisiveis.length) return null;
            const descDisp = {
              comercial: "Seg–Sex, 09h–18h",
              sempre: "24 horas, 7 dias por semana",
              personalizado: (() => {
                const h = sup.horariosPersonalizados || {};
                const nomes = { seg: "Seg", ter: "Ter", qua: "Qua", qui: "Qui", sex: "Sex", sab: "Sáb", dom: "Dom" };
                const dias = (h.dias || []).map((d) => nomes[d] || d).join(", ");
                return [dias, h.inicio && h.fim ? `${h.inicio}–${h.fim}` : ""].filter(Boolean).join(", ");
              })(),
            }[sup.disponibilidade || "comercial"];
            return (
              <div className="vx-card" style={{ padding: 16, marginBottom: 14 }}>
                <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 3 }}>Precisa de ajuda nesta campanha?</div>
                <div className="vx-mut" style={{ fontSize: 12.5, marginBottom: 12 }}>Entre em contato com a equipe responsável.</div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {canaisVisiveis.map(({ key, Icon: Ic, label, acao }) => (
                    <button key={key} onClick={acao} style={{
                      display: "flex", flexDirection: "column", alignItems: "center", gap: 7, padding: "12px 18px",
                      border: "1px solid var(--border)", borderRadius: 10, background: "var(--surface)", cursor: "pointer",
                      flex: "1 0 auto", minWidth: 90, transition: "border-color .15s",
                    }}>
                      <Ic size={20} color="var(--brand)" />
                      <span style={{ fontSize: 12, fontWeight: 600, color: "var(--ink)" }}>{label}</span>
                    </button>
                  ))}
                </div>
                {descDisp && (
                  <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 10, fontSize: 12 }} className="vx-mut">
                    <Clock size={13} /> {descDisp}
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* TREINAMENTO */}
      {aba === "treinamento" && (
        <div className="vx-fade">
          <PrepararBlock campanha={campanha} eu={eu} />
          {/* Academy da empresa */}
          <div style={{ marginTop: 20 }}>
            <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 10 }}>Academy da empresa</div>
            <Curso empresa={empresa} eu={eu} up={up} aviso={aviso} />
          </div>
        </div>
      )}

      {/* OPERAÇÃO */}
      {aba === "operacao" && (
        <div className="vx-fade">
          {!quizAprovado ? (
            <BloqueioCard onIrTreinamento={() => setAba("treinamento")} />
          ) : tipoAcao ? (
            <div>
              <button className="vx-btn vx-btn-ghost vx-btn-sm" style={{ marginBottom: 12, marginLeft: -8 }} onClick={() => setTipoAcao(null)}>
                <ArrowLeft size={14} /> Ações disponíveis
              </button>
              <Tarefas
                campanha={campanha}
                empresa={empresa}
                eu={eu}
                db={db}
                setDb={setDb}
                aviso={aviso}
                liberado={true}
                irCurso={() => setAba("treinamento")}
                recarregar={recarregar}
                tipoInicial={tipoAcao}
              />
            </div>
          ) : (
            <div className="vx-fade">
              <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>Ações disponíveis</div>
              <p className="vx-mut" style={{ fontSize: 12.5, marginBottom: 16 }}>Escolha uma ação para registrar. Cada ação tem valor e requisitos específicos desta campanha.</p>
              {tiposAtivos.length === 0 ? (
                <div className="vx-card" style={{ padding: 24, textAlign: "center" }}>
                  <Zap size={22} color="var(--muted)" />
                  <p className="vx-mut" style={{ marginTop: 8 }}>Nenhuma ação configurada nesta campanha.</p>
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {tiposAtivos.map(([tipo, valor]) => (
                    <AcaoCard key={tipo} tipo={tipo} valor={valor} acoes={ACOES} onRegistrar={abrirOperacao} />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* LEADS */}
      {aba === "leads" && (
        <div className="vx-fade">
          <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>Leads da campanha</div>
          <p className="vx-mut" style={{ fontSize: 12.5, marginBottom: 16 }}>Gerencie, qualifique e acompanhe os leads vinculados a esta campanha.</p>

          {leadSelecionado ? (
            <div>
              <FichaLeadCompleta
                lead={leadSelecionado}
                campanha={campanha}
                eu={eu}
                empresa={empresa}
                db={db}
                aviso={aviso}
                recarregar={recarregar}
                onVoltar={() => setLeadSelecionado(null)}
                onLeadAtualizado={(patch) => {
                  const limpo = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
                  setLeadsLocal((prev) => prev.map((l) => l.id === leadSelecionado.id ? { ...l, ...limpo } : l));
                  setLeadSelecionado((prev) => ({ ...prev, ...limpo }));
                }}
              />
            </div>
          ) : (
            <div>
              {leadsLocal.length === 0 ? (
                <div className="vx-card" style={{ padding: 24, textAlign: "center" }}>
                  <ClipboardCheck size={22} color="var(--muted)" />
                  <p className="vx-mut" style={{ marginTop: 8 }}>Nenhum lead vinculado a esta campanha ainda.</p>
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {leadsLocal.map((lead) => {
                    const cls = CLASSIFICACOES[lead.qualificacaoClassificacao];
                    return (
                      <button key={lead.id} className="vx-card" style={{ padding: 14, textAlign: "left", cursor: "pointer", border: "1px solid var(--border)", width: "100%" }} onClick={() => setLeadSelecionado(lead)}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <div>
                            <div style={{ fontWeight: 600, fontSize: 13.5 }}>{lead.nome || "Lead"}</div>
                            {lead.empresa && <div className="vx-mut" style={{ fontSize: 11.5 }}>{lead.empresa}</div>}
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                            {fichaAtiva && <StatusFichaChip compacto status={lead.qualificacaoStatus || "nao_iniciado"} aderencia={lead.qualificacaoAderencia ?? null} />}
                            {!fichaAtiva && lead.qualificacaoScore > 0 && (
                              <span style={{ fontSize: 11, fontWeight: 700, color: cls?.cor || "var(--ink)", background: "var(--surface-2)", padding: "2px 8px", borderRadius: 10 }}>
                                {lead.qualificacaoScore}
                              </span>
                            )}
                            {lead.etapa && <span className="vx-chip" style={{ fontSize: 10.5 }}>{lead.etapa}</span>}
                            {lead.confirmacaoStatus && lead.confirmacaoStatus !== "nao_enviada" && (
                              <ShieldCheck size={14} color={(STATUS_CONFIRMACAO[lead.confirmacaoStatus] || {}).cor || "var(--ink-2)"} />
                            )}
                            <ArrowRight size={14} color="var(--muted)" />
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* EQUIPE */}
      {aba === "equipe" && (
        <div className="vx-fade">
          <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 12 }}>Equipe da campanha</div>
          {campanha.operacaoId && campanha.estruturaComercial === "operacao" && <MinhaEquipe campanha={campanha} />}
          <EquipeCard campanha={campanha} db={db} />
        </div>
      )}

      {/* MEUS RESULTADOS */}
      {aba === "resultados" && (
        <div className="vx-fade">
          <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 12 }}>Meus resultados nesta campanha</div>
          <MeusResultadosCard campanha={campanha} eu={eu} db={db} />
        </div>
      )}

      {/* MEUS ENVIOS */}
      {aba === "envios" && (
        <MeusEnvios
          empresa={empresa}
          eu={eu}
          db={{ ...db, submissions: (db.submissions || []).filter((s) => s.campaignId === campanha.id) }}
          pedirRevisao={(sub) => pedirRevisaoHumana(setDb, aviso, sub)}
        />
      )}

      {/* AGENDA */}
      {aba === "agenda" && <AgendaCampanhaTab campanha={campanha} eu={eu} aviso={aviso} />}

      {/* CHAT */}
      {aba === "chat" && <Chat empresa={empresa} sellerId={eu.id} db={db} up={up} de="vendedor" />}
    </div>
  );
}

// ── Componente: Agenda da Campanha (disponibilidade + reuniões) ──────────
const DIAS_SEMANA = [
  { id: "seg", label: "Seg" }, { id: "ter", label: "Ter" }, { id: "qua", label: "Qua" },
  { id: "qui", label: "Qui" }, { id: "sex", label: "Sex" }, { id: "sab", label: "Sáb" }, { id: "dom", label: "Dom" },
];

function AgendaCampanhaTab({ campanha, eu, aviso }) {
  const [slots, setSlots] = useState([]);
  const [reunioes, setReunioes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [novoSlot, setNovoSlot] = useState({ diaSemana: "seg", horaInicio: "09:00", horaFim: "10:00" });
  // Roteiro guiado da campanha para a videochamada (só o publicado).
  const [roteiro, setRoteiro] = useState(null);
  const [reuniaoGuiada, setReuniaoGuiada] = useState(null);

  useEffect(() => {
    api(`/voice/roteiros/campanha/${campanha.id}`).then((r) => setRoteiro(r?.roteiro || null));
  }, [campanha.id]);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      api(`/campaigns/${campanha.id}/disponibilidade`),
      api(`/campaigns/${campanha.id}/reunioes`),
    ]).then(([d, r]) => {
      setSlots(d?.slots || []);
      setReunioes(r?.reunioes || []);
    }).finally(() => setLoading(false));
  }, [campanha.id]);

  const adicionarSlot = () => {
    if (novoSlot.horaInicio >= novoSlot.horaFim) return aviso("Horário de início deve ser antes do fim");
    const existe = slots.find((s) => s.diaSemana === novoSlot.diaSemana && s.horaInicio === novoSlot.horaInicio);
    if (existe) return aviso("Já existe um slot neste horário");
    const novos = [...slots, { ...novoSlot, id: "temp-" + Date.now() }];
    setSlots(novos);
    salvarSlots(novos);
  };

  const removerSlot = (id) => {
    const novos = slots.filter((s) => s.id !== id);
    setSlots(novos);
    salvarSlots(novos);
  };

  const salvarSlots = async (lista) => {
    const r = await api(`/campaigns/${campanha.id}/disponibilidade`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slots: lista.map(({ diaSemana, horaInicio, horaFim }) => ({ diaSemana, horaInicio, horaFim })) }),
    });
    if (r?.ok) aviso("Disponibilidade salva");
    else aviso(r?.error || "Erro ao salvar");
    const d = await api(`/campaigns/${campanha.id}/disponibilidade`);
    if (d?.slots) setSlots(d.slots);
  };

  const atualizarReuniao = async (reuniaoId, dados) => {
    const r = await api(`/campaigns/${campanha.id}/reunioes/${reuniaoId}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(dados),
    });
    if (r?.ok) {
      aviso("Reunião atualizada");
      const res = await api(`/campaigns/${campanha.id}/reunioes`);
      if (res?.reunioes) setReunioes(res.reunioes);
    } else aviso(r?.error || "Erro");
  };

  if (loading) return <p className="vx-mut" style={{ textAlign: "center", padding: 20 }}>Carregando agenda...</p>;

  const STATUS_COR = { agendada: "#3b82f6", confirmada: "#8b5cf6", realizada: "#16a34a", venda: "#059669", cancelada: "#ef4444", nao_compareceu: "#f97316", reagendada: "#6b7280", negociacao: "#eab308", perdida: "#dc2626" };

  return (
    <div className="vx-fade">
      <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 12 }}>Minha disponibilidade</div>
      <div className="vx-card" style={{ padding: 16, marginBottom: 14 }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          <select value={novoSlot.diaSemana} onChange={(e) => setNovoSlot((s) => ({ ...s, diaSemana: e.target.value }))} className="vx-input" style={{ width: 80 }}>
            {DIAS_SEMANA.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
          </select>
          <input type="time" value={novoSlot.horaInicio} onChange={(e) => setNovoSlot((s) => ({ ...s, horaInicio: e.target.value }))} className="vx-input" style={{ width: 110 }} />
          <span style={{ alignSelf: "center" }}>até</span>
          <input type="time" value={novoSlot.horaFim} onChange={(e) => setNovoSlot((s) => ({ ...s, horaFim: e.target.value }))} className="vx-input" style={{ width: 110 }} />
          <button className="vx-btn vx-btn-sm vx-btn-primary" onClick={adicionarSlot}>Adicionar</button>
        </div>
        {slots.length === 0 ? (
          <p className="vx-mut" style={{ fontSize: 12.5 }}>Nenhum horário cadastrado. Adicione sua disponibilidade para receber agendamentos.</p>
        ) : (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {slots.map((s) => (
              <span key={s.id} className="vx-chip" style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 4 }}>
                {DIAS_SEMANA.find((d) => d.id === s.diaSemana)?.label} {s.horaInicio}–{s.horaFim}
                <button onClick={() => removerSlot(s.id)} style={{ background: "none", border: "none", cursor: "pointer", padding: 0, marginLeft: 2, color: "var(--danger)" }}><XCircle size={12} /></button>
              </span>
            ))}
          </div>
        )}
      </div>

      <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 12, marginTop: 20 }}>Minhas reuniões</div>
      {reunioes.length === 0 ? (
        <div className="vx-card" style={{ padding: 20, textAlign: "center" }}>
          <Calendar size={22} color="var(--muted)" />
          <p className="vx-mut" style={{ marginTop: 8 }}>Nenhuma reunião agendada.</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {reunioes.map((r) => (
            <div key={r.id} className="vx-card" style={{ padding: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                <span style={{ fontWeight: 600, fontSize: 13 }}>{r.titulo || "Reunião"}</span>
                <span className="vx-chip" style={{ fontSize: 11, background: STATUS_COR[r.status] || "var(--surface-2)", color: "#fff" }}>{r.status}</span>
              </div>
              <div style={{ fontSize: 12.5, color: "var(--ink-2)", display: "flex", gap: 12, flexWrap: "wrap" }}>
                <span>{new Date(r.data + "T12:00:00").toLocaleDateString("pt-BR")} {r.horaInicio}–{r.horaFim}</span>
                {r.closerNome && <span>Closer: {r.closerNome}</span>}
                {r.sdrNome && <span>SDR: {r.sdrNome}</span>}
              </div>
              {r.anotacoes && <p style={{ fontSize: 12, color: "var(--ink-2)", marginTop: 6 }}>{r.anotacoes}</p>}
              {(r.linkReuniao || (roteiro && r.leadId)) && ["agendada", "confirmada", "realizada", "negociacao"].includes(r.status) && (
                <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
                  {/^https?:\/\//i.test(r.linkReuniao || "") && (
                    <a className="vx-btn vx-btn-sm" style={{ minHeight: 44, textDecoration: "none" }} href={r.linkReuniao} target="_blank" rel="noopener noreferrer"><Video size={14} /> Abrir videochamada</a>
                  )}
                  {roteiro && r.leadId && (
                    <button className="vx-btn vx-btn-sm vx-btn-primary" style={{ minHeight: 44 }} onClick={() => setReuniaoGuiada(r)}><FileText size={14} /> Roteiro guiado</button>
                  )}
                </div>
              )}
              {r.status === "agendada" && (
                <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
                  <button className="vx-btn vx-btn-sm" onClick={() => atualizarReuniao(r.id, { status: "confirmada" })}>Confirmar</button>
                  <button className="vx-btn vx-btn-sm vx-btn-ghost" onClick={() => atualizarReuniao(r.id, { status: "cancelada" })}>Cancelar</button>
                </div>
              )}
              {r.status === "confirmada" && (
                <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
                  <button className="vx-btn vx-btn-sm" onClick={() => atualizarReuniao(r.id, { status: "realizada" })}>Realizada</button>
                  <button className="vx-btn vx-btn-sm vx-btn-ghost" onClick={() => atualizarReuniao(r.id, { status: "nao_compareceu" })}>Não compareceu</button>
                </div>
              )}
              {r.status === "realizada" && (
                <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
                  <button className="vx-btn vx-btn-sm" style={{ background: "#059669", color: "#fff" }} onClick={() => atualizarReuniao(r.id, { status: "venda" })}>Venda</button>
                  <button className="vx-btn vx-btn-sm" onClick={() => atualizarReuniao(r.id, { status: "negociacao" })}>Negociação</button>
                  <button className="vx-btn vx-btn-sm vx-btn-ghost" onClick={() => atualizarReuniao(r.id, { status: "perdida" })}>Perdida</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {reuniaoGuiada && roteiro && (
        <ModalRoteiroReuniao roteiro={roteiro} reuniao={reuniaoGuiada} aviso={aviso} onFechar={() => setReuniaoGuiada(null)} />
      )}
    </div>
  );
}

// Roteiro guiado durante a videochamada (a reunião acontece no link externo;
// aqui a IA acompanha pelo microfone e, se compartilhado, pelo áudio da aba).
function ModalRoteiroReuniao({ roteiro, reuniao, aviso, onFechar }) {
  const ref = useRef(null);
  useEffect(() => {
    const esc = (e) => { if (e.key === "Escape") onFechar(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onFechar]);
  const fechar = async () => { await ref.current?.salvar({ silencioso: true }); onFechar(); };
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="titulo-roteiro-reuniao"
      style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(15, 23, 42, .45)", display: "flex", justifyContent: "flex-end" }}
      onClick={(e) => { if (e.target === e.currentTarget) fechar(); }}>
      <div className="vx-card" style={{ width: "min(520px, 100%)", height: "100%", borderRadius: 0, padding: 18, overflow: "auto", display: "grid", gap: 12, alignContent: "start" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <div>
            <h3 id="titulo-roteiro-reuniao" style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{reuniao.titulo || "Reunião"}</h3>
            <div className="vx-mut" style={{ fontSize: 12.5 }}>{new Date(reuniao.data + "T12:00:00").toLocaleDateString("pt-BR")} {reuniao.horaInicio}–{reuniao.horaFim}</div>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            {/^https?:\/\//i.test(reuniao.linkReuniao || "") && (
              <a className="vx-btn vx-btn-sm" style={{ minHeight: 44, textDecoration: "none" }} href={reuniao.linkReuniao} target="_blank" rel="noopener noreferrer"><Video size={14} /> Abrir</a>
            )}
            <button className="vx-btn vx-btn-sm vx-btn-ghost" style={{ minHeight: 44, minWidth: 44 }} aria-label="Fechar roteiro" onClick={fechar}><X size={16} /></button>
          </div>
        </div>
        <RoteiroGuiado ref={ref} roteiro={roteiro} leadId={reuniao.leadId} reuniaoId={reuniao.id} contexto="videochamada" aviso={aviso} alturaLista={420} />
      </div>
    </div>
  );
}
