import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  ArrowLeft, MessageCircle, Phone, Calendar, Building2, User, MapPin, Globe,
  Instagram, Linkedin, Mail, Edit3, Check, X, Plus, ChevronDown, ChevronUp,
  Clock, Tag, Users, ClipboardList, ShieldCheck, History, Zap, AlertCircle,
  FileText, ExternalLink, Star, Briefcase, DollarSign, Eye, EyeOff,
  BarChart2, TrendingUp, ArrowRight, Info, Hash, Facebook
} from "lucide-react";
import { api, apiPatch } from "../../lib/api.js";
import { money, dataCurta } from "../../lib/utils.js";
import { ETAPAS } from "../../../shared/pipeline.js";
import { DEFINICAO_ATIVIDADES, ATIVIDADES_POR_OBJETIVO, STATUS_COMPROVACAO, METODOS_WHATSAPP } from "../../../shared/comprovacaoAtividades.js";
import { STATUS_CONFIRMACAO } from "../../../shared/confirmacaoContato.js";
import FichaQualificacaoLead from "./FichaQualificacaoLead.jsx";

// ── Utilitários ──────────────────────────────────────────────────────────────

const jsonSafe = (v, def) => {
  if (typeof v === "object" && v !== null) return v;
  try { return JSON.parse(v || JSON.stringify(def)); } catch { return def; }
};

const fmtData = (ts) => {
  if (!ts) return "";
  try { return new Date(ts).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }); } catch { return ""; }
};

const fmtDia = (ts) => {
  if (!ts) return "";
  try { return new Date(ts).toLocaleDateString("pt-BR"); } catch { return ""; }
};

const ORIGENS = {
  empresa: "Lista da empresa", lista_empresa: "Lista da empresa",
  profissional: "Prospecção própria", prospeccao: "Prospecção própria",
  loja: "Loja de Leads", loja_leads: "Loja de Leads", lojaLeads: "Loja de Leads",
  meta: "Meta Ads", meta_ads: "Meta Ads",
  planilha: "Planilha", google_sheets: "Planilha",
  importacao: "Importação", csv: "Importação",
};
const nomeOrigem = (o) => (o ? ORIGENS[o] || o : "Não informada");

const TIPOS_EVENTO = {
  ligacao: { label: "Ligação", cor: "#3B82F6" },
  whatsapp: { label: "WhatsApp", cor: "#16A34A" },
  email: { label: "E-mail", cor: "#6366F1" },
  reuniao: { label: "Reunião", cor: "#F59E0B" },
  visita: { label: "Visita", cor: "#8B5CF6" },
  proposta: { label: "Proposta", cor: "#EC4899" },
  etapa: { label: "Mudança de etapa", cor: "#64748B" },
  qualificacao: { label: "Qualificação", cor: "#0EA5E9" },
  qualificacao_analise: { label: "Análise de qualificação", cor: "#0EA5E9" },
  qualificacao_revisao: { label: "Revisão da qualificação", cor: "#0EA5E9" },
  qualificacao_complemento: { label: "Complemento solicitado", cor: "#F59E0B" },
  handoff: { label: "Transferência", cor: "#64748B" },
  classificacao: { label: "Classificação", cor: "#64748B" },
  nota: { label: "Observação", cor: "#64748B" },
  comprovacao_enviada: { label: "Confirmação enviada", cor: "#6366F1" },
  comprovacao_recebida: { label: "Confirmação recebida", cor: "#16A34A" },
};

const descricaoEvento = (ev) => {
  const d = jsonSafe(ev.dados, {});
  switch (ev.tipo) {
    case "etapa": return `Etapa alterada: ${ev.etapaAntes || "—"} → ${ev.etapaDepois || "—"}${ev.observacao ? ` · ${ev.observacao}` : ""}`;
    case "ligacao": return `Ligação ${ev.resultado === "atendeu" ? "atendida" : ev.resultado === "nao_atendeu" ? "não atendida" : ev.resultado || ""}${ev.duracao ? ` · ${ev.duracao}s` : ""}${ev.observacao ? ` · ${ev.observacao}` : ""}`;
    case "whatsapp": return ev.observacao || "Mensagem enviada pelo WhatsApp";
    case "email": return ev.observacao || "E-mail enviado";
    case "reuniao": return ev.observacao || "Reunião registrada";
    case "visita": return ev.observacao || "Visita registrada";
    case "proposta": return ev.observacao || `Proposta registrada${ev.valor > 0 ? ` · ${money(ev.valor)}` : ""}`;
    case "qualificacao": return "Questionário de qualificação respondido.";
    case "qualificacao_analise": return `Análise da ficha${d.aderencia != null ? ` · ${d.aderencia}% de aderência` : ""}.`;
    case "qualificacao_revisao": return `Revisão manual${d.revisao?.justificativa ? `: ${d.revisao.justificativa}` : "."}`;
    case "qualificacao_complemento": return `Complemento solicitado${d.mensagem ? `: ${d.mensagem}` : "."}`;
    case "handoff": return `Lead transferido${d.motivo ? `: ${d.motivo}` : "."}`;
    case "nota": return d.texto || d.nota || ev.observacao || "Nota registrada.";
    default: return d.descricao || d.mensagem || ev.observacao || ev.tipo;
  }
};

// ── Chip de etapa ────────────────────────────────────────────────────────────

function EtapaChip({ etapa }) {
  const e = ETAPAS[etapa] || { nome: etapa, cor: "var(--muted)" };
  return (
    <span style={{ background: e.cor + "20", color: e.cor, borderRadius: 99, padding: "2px 10px", fontSize: 11, fontWeight: 700, whiteSpace: "nowrap" }}>
      {e.nome}
    </span>
  );
}

// ── Campo editável inline ────────────────────────────────────────────────────

function CampoEditavel({ label, valor, onSalvar, tipo = "text", opcoes, placeholder }) {
  const [editando, setEditando] = useState(false);
  const [draft, setDraft] = useState(valor || "");
  const ref = useRef(null);

  const iniciar = () => { setDraft(valor || ""); setEditando(true); setTimeout(() => ref.current?.focus(), 50); };
  const cancelar = () => { setDraft(valor || ""); setEditando(false); };
  const salvar = () => { onSalvar(draft); setEditando(false); };

  if (!editando) {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 6, minHeight: 28 }}>
        <div style={{ flex: 1, fontSize: 13, color: valor ? "var(--ink)" : "var(--muted)", fontStyle: valor ? "normal" : "italic" }}>
          {valor || placeholder || "Não informado"}
        </div>
        <button type="button" onClick={iniciar} style={{ background: "none", border: "none", cursor: "pointer", padding: 2, color: "var(--muted)", borderRadius: 4, minHeight: 24 }}>
          <Edit3 size={12} />
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
      {opcoes ? (
        <select ref={ref} className="vx-input" style={{ flex: 1, padding: "4px 8px", fontSize: 12 }} value={draft} onChange={(e) => setDraft(e.target.value)}>
          {opcoes.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
        </select>
      ) : tipo === "textarea" ? (
        <textarea ref={ref} className="vx-input" style={{ flex: 1, padding: "4px 8px", fontSize: 12, minHeight: 60, resize: "vertical" }} value={draft} onChange={(e) => setDraft(e.target.value)} />
      ) : (
        <input ref={ref} type={tipo} className="vx-input" style={{ flex: 1, padding: "4px 8px", fontSize: 12 }} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") salvar(); if (e.key === "Escape") cancelar(); }} />
      )}
      <button type="button" onClick={salvar} style={{ background: "none", border: "none", cursor: "pointer", padding: 3, color: "var(--brand)", borderRadius: 4, minHeight: 28 }}><Check size={13} /></button>
      <button type="button" onClick={cancelar} style={{ background: "none", border: "none", cursor: "pointer", padding: 3, color: "var(--muted)", borderRadius: 4, minHeight: 28 }}><X size={13} /></button>
    </div>
  );
}

// ── Linha de campo ──────────────────────────────────────────────────────────

function LinhaInfo({ icon: Icon, label, valor, onSalvar, tipo, opcoes, placeholder }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "120px 1fr", gap: 8, alignItems: "start", padding: "7px 0", borderBottom: "1px solid var(--border)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 5, paddingTop: 2 }}>
        {Icon && <Icon size={12} color="var(--muted)" />}
        <span style={{ fontSize: 11.5, color: "var(--muted)", fontWeight: 600 }}>{label}</span>
      </div>
      {onSalvar ? (
        <CampoEditavel valor={valor} onSalvar={onSalvar} tipo={tipo} opcoes={opcoes} placeholder={placeholder} />
      ) : (
        <span style={{ fontSize: 13, color: valor ? "var(--ink)" : "var(--muted)", fontStyle: valor ? "normal" : "italic" }}>{valor || "Não informado"}</span>
      )}
    </div>
  );
}

// ── Seletor de contato para ações rápidas ────────────────────────────────────

function SeletorContato({ lead, pessoas, onSelect, onFechar }) {
  const todos = [
    ...(lead.telefone || lead.whatsapp ? [{ id: "__lead__", nome: lead.nome, cargo: lead.cargo || "Contato principal", telefone: lead.telefone || lead.whatsapp, whatsapp: lead.whatsapp || lead.telefone }] : []),
    ...pessoas,
  ];

  return (
    <div style={{ position: "absolute", top: "100%", left: 0, zIndex: 100, background: "var(--surface)", border: "1.5px solid var(--border)", borderRadius: 10, boxShadow: "0 8px 24px rgba(0,0,0,.12)", minWidth: 220, padding: 8 }}>
      {todos.map((p) => (
        <button key={p.id} type="button" onClick={() => { onSelect(p); onFechar(); }} style={{ width: "100%", textAlign: "left", padding: "8px 10px", borderRadius: 7, border: "none", background: "none", cursor: "pointer", display: "flex", flexDirection: "column", gap: 2 }}
          onMouseOver={(e) => e.currentTarget.style.background = "var(--surface-2)"}
          onMouseOut={(e) => e.currentTarget.style.background = "none"}>
          <span style={{ fontSize: 12.5, fontWeight: 600, color: "var(--ink)" }}>{p.nome}</span>
          <span style={{ fontSize: 11, color: "var(--muted)" }}>{p.cargo || ""}  {p.telefone || p.whatsapp || ""}</span>
        </button>
      ))}
      {!todos.length && <div style={{ padding: "8px 10px", fontSize: 12, color: "var(--muted)" }}>Nenhum contato cadastrado</div>}
    </div>
  );
}

// ── Cabeçalho da ficha ───────────────────────────────────────────────────────

function CabecalhoFicha({ lead, campanha, eu, db, pessoas, onVoltar, aviso }) {
  const [selectorAberto, setSelectorAberto] = useState(null); // "wpp" | "ligar" | "agendar"
  const ref = useRef(null);

  const seller = db?.sellers?.find((s) => s.id === lead.sellerId);
  const camp = campanha || db?.campaigns?.find((c) => c.id === lead.campaignId);

  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setSelectorAberto(null); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const abrirWpp = (pessoa) => {
    const tel = pessoa?.whatsapp || pessoa?.telefone || "";
    if (!tel) return aviso?.("Nenhum número disponível para este contato.");
    const limpo = tel.replace(/\D/g, "");
    const num = limpo.startsWith("55") ? limpo : `55${limpo}`;
    window.open(`https://wa.me/${num}`, "_blank");
  };

  const ligar = (pessoa) => {
    const tel = pessoa?.telefone || pessoa?.whatsapp || "";
    if (!tel) return aviso?.("Nenhum número disponível para este contato.");
    window.location.href = `tel:${tel.replace(/\D/g, "")}`;
  };

  const todos = [
    ...(lead.telefone || lead.whatsapp ? [{ id: "__lead__", nome: lead.nome, cargo: lead.cargo || "Contato principal", telefone: lead.telefone || lead.whatsapp, whatsapp: lead.whatsapp || lead.telefone }] : []),
    ...pessoas,
  ];

  const acao = (tipo, fn) => {
    if (todos.length <= 1) { fn(todos[0]); return; }
    setSelectorAberto(tipo);
  };

  return (
    <div className="vx-card" style={{ padding: "14px 16px", marginBottom: 10, borderLeft: `3px solid ${ETAPAS[lead.etapa]?.cor || "var(--brand)"}` }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
        <button type="button" className="vx-btn vx-btn-ghost vx-btn-sm" style={{ flexShrink: 0, marginRight: 4 }} onClick={onVoltar}>
          <ArrowLeft size={14} /> Voltar
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 800, fontSize: 17, color: "var(--ink)", lineHeight: 1.2 }}>{lead.nome || "Lead sem nome"}</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "3px 10px", marginTop: 4, fontSize: 12, color: "var(--muted)" }}>
            {lead.empresa && <span style={{ display: "flex", alignItems: "center", gap: 3 }}><Building2 size={11} />{lead.empresa}</span>}
            {lead.segmento && <span style={{ display: "flex", alignItems: "center", gap: 3 }}><Tag size={11} />{lead.segmento}</span>}
            {(lead.cidade || lead.estado) && <span style={{ display: "flex", alignItems: "center", gap: 3 }}><MapPin size={11} />{[lead.cidade, lead.estado].filter(Boolean).join(" · ")}</span>}
            {camp && <span style={{ display: "flex", alignItems: "center", gap: 3 }}><Zap size={11} />{camp.titulo || "Campanha"}</span>}
            {lead.origemLead && <span style={{ display: "flex", alignItems: "center", gap: 3 }}><Info size={11} />{nomeOrigem(lead.origemLead)}</span>}
            {seller && <span style={{ display: "flex", alignItems: "center", gap: 3 }}><User size={11} />{seller.nome}</span>}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
            {lead.etapa && <EtapaChip etapa={lead.etapa} />}
          </div>
        </div>
      </div>

      <div ref={ref} style={{ display: "flex", gap: 6, marginTop: 12, flexWrap: "wrap", position: "relative" }}>
        <button type="button" className="vx-btn vx-btn-sm" style={{ gap: 5 }} onClick={() => acao("wpp", abrirWpp)}>
          <MessageCircle size={13} style={{ color: "#16A34A" }} /> WhatsApp
        </button>
        <button type="button" className="vx-btn vx-btn-sm" style={{ gap: 5 }} onClick={() => acao("ligar", ligar)}>
          <Phone size={13} style={{ color: "var(--brand)" }} /> Ligar
        </button>
        <button type="button" className="vx-btn vx-btn-sm" style={{ gap: 5 }} onClick={() => aviso?.("Integração com agenda em breve.")}>
          <Calendar size={13} style={{ color: "var(--amber, #F59E0B)" }} /> Agendar
        </button>

        {selectorAberto === "wpp" && (
          <SeletorContato lead={lead} pessoas={pessoas} onSelect={abrirWpp} onFechar={() => setSelectorAberto(null)} />
        )}
        {selectorAberto === "ligar" && (
          <SeletorContato lead={lead} pessoas={pessoas} onSelect={ligar} onFechar={() => setSelectorAberto(null)} />
        )}
      </div>
    </div>
  );
}

// ── Aba 1: Visão Geral ───────────────────────────────────────────────────────

function AbaVisaoGeral({ lead, campanha, pessoas, onAtualizar, aviso }) {
  const infos = jsonSafe(lead.infosComerciais, {});
  const redes = jsonSafe(lead.redesSociais, {});

  const patch = (campo, valor) => {
    if (typeof valor === "object") valor = JSON.stringify(valor);
    onAtualizar({ [campo]: valor });
    apiPatch(`/leads/${lead.id}`, { [campo]: valor });
  };

  const patchInfos = (campo, valor) => {
    const novo = { ...infos, [campo]: valor };
    onAtualizar({ infosComerciais: novo });
    apiPatch(`/leads/${lead.id}`, { infosComerciais: JSON.stringify(novo) });
  };

  const patchRedes = (campo, valor) => {
    const novo = { ...redes, [campo]: valor };
    onAtualizar({ redesSociais: novo });
    apiPatch(`/leads/${lead.id}`, { redesSociais: JSON.stringify(novo) });
  };

  return (
    <div>
      {/* Dados cadastrais */}
      <div className="vx-card" style={{ padding: 16, marginBottom: 10 }}>
        <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 10, display: "flex", gap: 6, alignItems: "center" }}>
          <Building2 size={14} color="var(--brand)" /> Dados cadastrais
          <span className="vx-chip" style={{ marginLeft: "auto", fontSize: 10 }}>{lead.tipoPessoa === "pessoa" ? "Pessoa física" : "Empresa"}</span>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "0 24px" }}>
          <div>
            <LinhaInfo icon={User} label="Nome" valor={lead.nome} onSalvar={(v) => patch("nome", v)} />
            {lead.tipoPessoa !== "pessoa" && <LinhaInfo icon={Building2} label="Razão social" valor={lead.razaoSocial} onSalvar={(v) => patch("razaoSocial", v)} placeholder="Razão social" />}
            {lead.tipoPessoa !== "pessoa" && <LinhaInfo icon={Hash} label="CNPJ" valor={lead.cnpj} onSalvar={(v) => patch("cnpj", v)} placeholder="00.000.000/0001-00" />}
            <LinhaInfo icon={Briefcase} label="Segmento" valor={lead.segmento} onSalvar={(v) => patch("segmento", v)} placeholder="Ex: Saúde, Tecnologia" />
            <LinhaInfo icon={Briefcase} label="Cargo" valor={lead.cargo} onSalvar={(v) => patch("cargo", v)} />
            <LinhaInfo icon={Phone} label="Telefone" valor={lead.telefone} onSalvar={(v) => patch("telefone", v)} />
            <LinhaInfo icon={MessageCircle} label="WhatsApp" valor={lead.whatsapp} onSalvar={(v) => patch("whatsapp", v)} />
            <LinhaInfo icon={Mail} label="E-mail" valor={lead.email} onSalvar={(v) => patch("email", v)} tipo="email" />
          </div>
          <div>
            <LinhaInfo icon={MapPin} label="Cidade" valor={lead.cidade} onSalvar={(v) => patch("cidade", v)} />
            <LinhaInfo icon={MapPin} label="Estado" valor={lead.estado} onSalvar={(v) => patch("estado", v)} />
            <LinhaInfo icon={MapPin} label="Endereço" valor={lead.endereco} onSalvar={(v) => patch("endereco", v)} />
            <LinhaInfo icon={Globe} label="Site" valor={lead.site} onSalvar={(v) => patch("site", v)} />
            <LinhaInfo icon={Instagram} label="Instagram" valor={redes.instagram} onSalvar={(v) => patchRedes("instagram", v)} placeholder="@usuario" />
            <LinhaInfo icon={Linkedin} label="LinkedIn" valor={redes.linkedin} onSalvar={(v) => patchRedes("linkedin", v)} />
            <LinhaInfo icon={Facebook} label="Facebook" valor={redes.facebook} onSalvar={(v) => patchRedes("facebook", v)} />
          </div>
        </div>
      </div>

      {/* Pessoas de contato (resumo) */}
      {pessoas.length > 0 && (
        <div className="vx-card" style={{ padding: 16, marginBottom: 10 }}>
          <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8, display: "flex", gap: 6, alignItems: "center" }}>
            <Users size={14} color="var(--brand)" /> Contatos cadastrados
            <span className="vx-chip" style={{ marginLeft: "auto", fontSize: 10 }}>{pessoas.length}</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {pessoas.map((p) => (
              <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 10px", borderRadius: 8, background: "var(--surface-2)" }}>
                <div style={{ width: 28, height: 28, borderRadius: "50%", background: "var(--brand-100, #DBEAFE)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  <User size={13} color="var(--brand)" />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 600 }}>{p.nome}{p.principal ? <Star size={10} color="#F59E0B" style={{ marginLeft: 4 }} /> : null}</div>
                  {p.cargo && <div style={{ fontSize: 11, color: "var(--muted)" }}>{p.cargo}</div>}
                </div>
                {p.telefone && <span style={{ fontSize: 11.5, color: "var(--muted)" }}>{p.telefone}</span>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Informações comerciais */}
      <div className="vx-card" style={{ padding: 16, marginBottom: 10 }}>
        <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 10, display: "flex", gap: 6, alignItems: "center" }}>
          <TrendingUp size={14} color="var(--brand)" /> Informações comerciais
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "0 24px" }}>
          <div>
            <LinhaInfo icon={DollarSign} label="Valor estimado" valor={lead.valorEstimado > 0 ? money(lead.valorEstimado) : ""} onSalvar={(v) => patch("valorEstimado", v.replace(/\D/g, ""))} placeholder="0,00" />
            <LinhaInfo icon={DollarSign} label="Orçamento" valor={infos.orcamento} onSalvar={(v) => patchInfos("orcamento", v)} placeholder="Orçamento informado" />
            <LinhaInfo icon={BarChart2} label="Interesse" valor={infos.produtosInteresse} onSalvar={(v) => patchInfos("produtosInteresse", v)} placeholder="Produtos ou serviços de interesse" />
            <LinhaInfo icon={Info} label="Necessidades" valor={infos.necessidades} onSalvar={(v) => patchInfos("necessidades", v)} placeholder="Necessidades identificadas" tipo="textarea" />
          </div>
          <div>
            <LinhaInfo icon={Tag} label="Etapa" valor={ETAPAS[lead.etapa]?.nome || lead.etapa} />
            <LinhaInfo icon={ArrowRight} label="Próxima ação" valor={lead.proximaAcao} onSalvar={(v) => patch("proximaAcao", v)} placeholder="Descreva a próxima ação" />
            <LinhaInfo icon={Clock} label="Data de retorno" valor={lead.dataRetorno ? fmtDia(lead.dataRetorno) : ""} onSalvar={(v) => patch("dataRetorno", v ? new Date(v).getTime() : null)} tipo="date" />
            <LinhaInfo icon={FileText} label="Observações" valor={infos.observacoes} onSalvar={(v) => patchInfos("observacoes", v)} placeholder="Observações comerciais" tipo="textarea" />
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Aba 2: Contatos ──────────────────────────────────────────────────────────

function FormContato({ onSalvar, onCancelar, salvando }) {
  const [form, setForm] = useState({ nome: "", cargo: "", telefone: "", whatsapp: "", email: "", linkedin: "", observacoes: "", principal: false, decisor: false });
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <div style={{ padding: 14, border: "1.5px solid var(--border)", borderRadius: 10, background: "var(--surface-2)", marginBottom: 10 }}>
      <div style={{ fontWeight: 700, fontSize: 12.5, marginBottom: 10 }}>Novo contato</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 8 }}>
        <label><span className="vx-label">Nome completo *</span><input className="vx-input" value={form.nome} onChange={(e) => set("nome", e.target.value)} style={{ minHeight: 44 }} /></label>
        <label><span className="vx-label">Cargo / Função</span><input className="vx-input" value={form.cargo} onChange={(e) => set("cargo", e.target.value)} style={{ minHeight: 44 }} /></label>
        <label><span className="vx-label">Telefone</span><input className="vx-input" value={form.telefone} onChange={(e) => set("telefone", e.target.value)} style={{ minHeight: 44 }} /></label>
        <label><span className="vx-label">WhatsApp</span><input className="vx-input" placeholder="+55 11 9xxxx-xxxx" value={form.whatsapp} onChange={(e) => set("whatsapp", e.target.value)} style={{ minHeight: 44 }} /></label>
        <label><span className="vx-label">E-mail</span><input className="vx-input" type="email" value={form.email} onChange={(e) => set("email", e.target.value)} style={{ minHeight: 44 }} /></label>
        <label><span className="vx-label">LinkedIn</span><input className="vx-input" value={form.linkedin} onChange={(e) => set("linkedin", e.target.value)} style={{ minHeight: 44 }} /></label>
      </div>
      <label style={{ display: "block", marginTop: 8 }}><span className="vx-label">Observações</span><textarea className="vx-input" rows={2} value={form.observacoes} onChange={(e) => set("observacoes", e.target.value)} /></label>
      <div style={{ display: "flex", gap: 12, marginTop: 8, fontSize: 12.5 }}>
        <label style={{ display: "flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
          <input type="checkbox" checked={form.principal} onChange={(e) => set("principal", e.target.checked)} style={{ minHeight: 44 }} />
          Contato principal
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
          <input type="checkbox" checked={form.decisor} onChange={(e) => set("decisor", e.target.checked)} />
          Decisor
        </label>
      </div>
      <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
        <button className="vx-btn vx-btn-primary vx-btn-sm" onClick={() => onSalvar(form)} disabled={salvando || !form.nome.trim()} style={{ minHeight: 44 }}>
          {salvando ? "Salvando..." : "Salvar"}
        </button>
        <button className="vx-btn vx-btn-ghost vx-btn-sm" onClick={onCancelar} style={{ minHeight: 44 }}>Cancelar</button>
      </div>
    </div>
  );
}

function AbaContatos({ lead, campanha, pessoas, setPessoas, aviso }) {
  const [addAberto, setAddAberto] = useState(false);
  const [salvando, setSalvando] = useState(false);

  const salvar = async (form) => {
    if (!form.nome.trim()) return;
    setSalvando(true);
    const r = await api(`/campaigns/${campanha.id}/leads/${lead.id}/pessoas`, { nome: form.nome.trim(), cargo: form.cargo, telefone: form.telefone || form.whatsapp, email: form.email, principal: form.principal });
    setSalvando(false);
    if (!r || r.error) return aviso?.(r?.error || "Não foi possível salvar.");
    setPessoas((prev) => [...prev, r]);
    setAddAberto(false);
    aviso?.("Contato adicionado.");
  };

  const contatos = [
    { id: "__lead__", nome: lead.nome, cargo: lead.cargo || "Contato inicial", telefone: lead.telefone, whatsapp: lead.whatsapp || lead.telefone, email: lead.email, principal: true, _origem: "lead" },
    ...pessoas,
  ];

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: 13 }}>Pessoas de contato</div>
          <div className="vx-mut" style={{ fontSize: 11.5 }}>Proprietário, gerente, decisores e demais responsáveis.</div>
        </div>
        <button className="vx-btn vx-btn-sm" style={{ gap: 5, minHeight: 44 }} onClick={() => setAddAberto(true)}>
          <Plus size={13} /> Novo contato
        </button>
      </div>

      {addAberto && <FormContato onSalvar={salvar} onCancelar={() => setAddAberto(false)} salvando={salvando} />}

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {contatos.map((p) => (
          <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", borderRadius: 10, border: `1.5px solid ${p.principal ? "var(--brand-100, #DBEAFE)" : "var(--border)"}`, background: p.principal ? "var(--brand-50, #EFF6FF)" : "var(--surface)" }}>
            <div style={{ width: 36, height: 36, borderRadius: "50%", background: "var(--brand-100, #DBEAFE)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <User size={16} color="var(--brand)" />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <span style={{ fontWeight: 700, fontSize: 13 }}>{p.nome}</span>
                {p.principal && <span style={{ fontSize: 10, fontWeight: 700, background: "var(--brand)", color: "#fff", borderRadius: 99, padding: "1px 7px" }}>Principal</span>}
                {p._origem === "lead" && <span style={{ fontSize: 10, color: "var(--muted)", fontStyle: "italic" }}>cadastro original</span>}
              </div>
              {p.cargo && <div style={{ fontSize: 11.5, color: "var(--muted)" }}>{p.cargo}</div>}
              <div style={{ display: "flex", flexWrap: "wrap", gap: "2px 10px", marginTop: 3, fontSize: 11.5, color: "var(--muted)" }}>
                {p.telefone && <span><Phone size={10} style={{ marginRight: 3 }} />{p.telefone}</span>}
                {p.email && <span><Mail size={10} style={{ marginRight: 3 }} />{p.email}</span>}
              </div>
            </div>
            <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
              {(p.whatsapp || p.telefone) && (
                <a href={`https://wa.me/55${(p.whatsapp || p.telefone).replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer" className="vx-btn vx-btn-sm vx-btn-ghost" style={{ minHeight: 44 }}>
                  <MessageCircle size={13} style={{ color: "#16A34A" }} />
                </a>
              )}
              {p.telefone && (
                <a href={`tel:${p.telefone.replace(/\D/g, "")}`} className="vx-btn vx-btn-sm vx-btn-ghost" style={{ minHeight: 44 }}>
                  <Phone size={13} style={{ color: "var(--brand)" }} />
                </a>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Aba 3: Qualificação ──────────────────────────────────────────────────────

function AbaQualificacao({ lead, campanha, eu, empresa, aviso, recarregar, onAtualizar }) {
  return (
    <div>
      <FichaQualificacaoLead
        lead={lead}
        campanha={campanha}
        eu={eu}
        empresa={empresa}
        aviso={aviso}
        recarregar={recarregar}
        onAtualizado={onAtualizar}
        dados={null}
        legado={null}
      />
    </div>
  );
}

// ── Aba 4: Atividades ────────────────────────────────────────────────────────

const ICONES_ATIVIDADE = {
  cadastro_lead: UserPlus => null,
  contato_efetivo: MessageCircle,
  reuniao_agendada: Calendar,
  reuniao_realizada: Users,
  negociacao: TrendingUp,
  venda_realizada: DollarSign,
  visita_presencial: MapPin,
  atendimento: ClipboardList,
  reativacao_cliente: ArrowLeft,
};

const COR_STATUS_COMPR = {
  nao_solicitada: "var(--muted)",
  aguardando_resposta: "#6366F1",
  confirmada: "#16A34A",
  nao_reconhecida: "#EF4444",
  expirada: "#F59E0B",
  falha_envio: "#DC2626",
  em_analise: "#8B5CF6",
};
const NOME_STATUS_COMPR = {
  nao_solicitada: "Não solicitada",
  aguardando_resposta: "Aguardando resposta",
  confirmada: "Confirmada",
  nao_reconhecida: "Não reconhecida",
  expirada: "Expirada",
  falha_envio: "Falha no envio",
  em_analise: "Em análise",
};

function AbaAtividades({ lead, campanha, eu, aviso }) {
  const [dados, setDados] = useState(null);
  const [loading, setLoading] = useState(false);
  const [modal, setModal] = useState(null);

  const carregar = useCallback(async () => {
    if (!lead?.id || !campanha?.id) return;
    setLoading(true);
    const r = await api(`/campaigns/${campanha.id}/leads/${lead.id}/comprovacoes`, null, "GET");
    setLoading(false);
    if (r && !r.error) setDados(r);
  }, [lead?.id, campanha?.id]);

  useEffect(() => { carregar(); }, [carregar]);

  if (loading) return <div className="vx-mut" style={{ fontSize: 12.5, padding: "16px 0" }}>Carregando atividades...</div>;
  if (!dados) return null;

  const { comprovacoes = [], pessoas = [], objetivoUI = "personalizar", validacaoAtividades = {} } = dados;
  const atividades = ATIVIDADES_POR_OBJETIVO[objetivoUI] || ATIVIDADES_POR_OBJETIVO.personalizar;

  const metodosDaAtividade = (atId) =>
    validacaoAtividades[atId] || DEFINICAO_ATIVIDADES[atId]?.recomendados || [];

  return (
    <div>
      <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 4 }}>Atividades da campanha</div>
      <p className="vx-mut" style={{ fontSize: 12, marginBottom: 12 }}>Requisitos de comprovação definidos para esta operação.</p>

      {atividades.map((atId) => {
        const def = DEFINICAO_ATIVIDADES[atId];
        if (!def) return null;
        const metodos = metodosDaAtividade(atId);
        if (!metodos.length) return null;
        const minhasComprov = comprovacoes.filter((c) => c.atividadeId === atId);
        const confirmados = minhasComprov.filter((c) => c.status === "confirmada").length;
        const statusGeral = confirmados === metodos.length && metodos.length > 0 ? "confirmada"
          : minhasComprov.some((c) => c.status === "aguardando_resposta") ? "aguardando_resposta"
          : "nao_solicitada";

        return (
          <AtividadeCard
            key={atId}
            atId={atId}
            def={def}
            metodos={metodos}
            comprovacoes={minhasComprov}
            statusGeral={statusGeral}
            confirmados={confirmados}
            onSolicitar={(metodoId) => setModal({ atividadeId: atId, metodoId, pessoas })}
          />
        );
      })}

      {modal && (
        <ModalConfirmacaoWpp
          campanha={campanha}
          lead={lead}
          atividadeId={modal.atividadeId}
          metodoId={modal.metodoId}
          pessoas={modal.pessoas}
          eu={eu}
          aviso={aviso}
          onEnviado={() => { carregar(); setModal(null); }}
          onFechar={() => setModal(null)}
        />
      )}
    </div>
  );
}

function AtividadeCard({ atId, def, metodos, comprovacoes, statusGeral, confirmados, onSolicitar }) {
  const [expandido, setExpandido] = useState(false);
  const getC = (mId) => comprovacoes.find((c) => c.metodoId === mId);

  return (
    <div style={{ border: "1.5px solid var(--border)", borderRadius: 12, overflow: "hidden", marginBottom: 8 }}>
      <button type="button" onClick={() => setExpandido((v) => !v)} style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "13px 16px", background: "none", border: "none", cursor: "pointer", textAlign: "left" }}>
        <div style={{ width: 36, height: 36, borderRadius: 8, background: statusGeral === "confirmada" ? "#DCFCE7" : "var(--brand-50, #EFF6FF)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <ClipboardList size={18} color={statusGeral === "confirmada" ? "#16A34A" : "var(--brand)"} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--ink)" }}>{def.nome}</div>
          <div style={{ fontSize: 11.5, color: "var(--muted)" }}>{def.descricaoBreve}</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
          <span style={{ fontSize: 11, color: confirmados === metodos.length && metodos.length > 0 ? "#16A34A" : "var(--muted)", fontWeight: 600 }}>{confirmados}/{metodos.length}</span>
          {expandido ? <ChevronUp size={16} color="var(--muted)" /> : <ChevronDown size={16} color="var(--muted)" />}
        </div>
      </button>
      {expandido && (
        <div style={{ borderTop: "1px solid var(--border)", padding: "12px 16px" }}>
          {metodos.map((mId) => {
            const metDef = def.metodos.find((m) => m.id === mId);
            if (!metDef) return null;
            const c = getC(mId);
            const status = c?.status || "nao_solicitada";
            const cor = COR_STATUS_COMPR[status] || "var(--muted)";
            const podeWpp = metDef.exigeWhatsapp && !["confirmada", "nao_reconhecida", "aguardando_resposta"].includes(status);
            return (
              <div key={mId} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 0", borderBottom: "1px solid var(--border)" }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 12.5, color: "var(--ink)" }}>{metDef.label}</div>
                  <div style={{ fontSize: 11, fontWeight: 600, color: cor }}>{NOME_STATUS_COMPR[status] || status}</div>
                </div>
                {podeWpp && (
                  <button className="vx-btn vx-btn-sm" style={{ gap: 5, flexShrink: 0, marginLeft: 10, minHeight: 44 }} onClick={() => onSolicitar(mId)}>
                    <MessageCircle size={12} /> Solicitar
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

// ── Modal confirmação WhatsApp (simplificado, usa endpoint existente) ─────────

function ModalConfirmacaoWpp({ campanha, lead, atividadeId, metodoId, pessoas, eu, aviso, onEnviado, onFechar }) {
  const def = DEFINICAO_ATIVIDADES[atividadeId];
  const contatos = [
    ...(lead.telefone || lead.whatsapp ? [{ id: "__lead__", nome: lead.nome, cargo: lead.cargo || "Contato principal", telefone: lead.telefone || lead.whatsapp }] : []),
    ...pessoas,
  ];
  const [sel, setSel] = useState(contatos[0]);
  const [enviando, setEnviando] = useState(false);

  const enviar = async () => {
    if (!sel) return aviso?.("Selecione um contato.");
    setEnviando(true);
    const r = await api(`/campaigns/${campanha.id}/leads/${lead.id}/solicitar-comprovacao`, {
      atividadeId, metodoId, pessoaContato: sel,
    });
    setEnviando(false);
    if (!r || r.error) return aviso?.(r?.error || "Falha ao enviar.");
    if (!r.enviado) return aviso?.(r.motivo || "Não foi possível enviar.");
    aviso?.("Solicitação enviada!");
    onEnviado();
  };

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(0,0,0,.45)", display: "flex", alignItems: "flex-end", justifyContent: "center" }} onClick={onFechar}>
      <div style={{ background: "var(--surface)", borderRadius: "16px 16px 0 0", padding: "20px 20px 24px", width: "100%", maxWidth: 480, maxHeight: "75vh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>Solicitar confirmação</div>
        <div className="vx-mut" style={{ fontSize: 12, marginBottom: 12 }}>{def?.nome} · via WhatsApp oficial</div>
        <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>Destinatário</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 5, marginBottom: 12 }}>
          {contatos.map((p) => (
            <button key={p.id} type="button" onClick={() => setSel(p)} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", borderRadius: 8, border: `1.5px solid ${sel?.id === p.id ? "var(--brand)" : "var(--border)"}`, background: sel?.id === p.id ? "var(--brand-50, #EFF6FF)" : "var(--surface)", cursor: "pointer" }}>
              <div style={{ flex: 1, textAlign: "left" }}>
                <div style={{ fontSize: 12.5, fontWeight: 600 }}>{p.nome}</div>
                <div style={{ fontSize: 11, color: "var(--muted)" }}>{p.telefone}</div>
              </div>
              {sel?.id === p.id && <Check size={13} color="var(--brand)" />}
            </button>
          ))}
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          <button className="vx-btn vx-btn-primary" style={{ flex: 1, justifyContent: "center", minHeight: 44 }} onClick={enviar} disabled={enviando || !sel?.telefone}>
            <MessageCircle size={14} /> {enviando ? "Enviando..." : "Enviar solicitação"}
          </button>
          <button className="vx-btn vx-btn-ghost" style={{ minHeight: 44 }} onClick={onFechar}><X size={14} /></button>
        </div>
      </div>
    </div>
  );
}

// ── Aba 5: Confirmações ──────────────────────────────────────────────────────

function AbaConfirmacoes({ lead, campanha, eu, aviso }) {
  const [dados, setDados] = useState(null);
  const [loading, setLoading] = useState(false);
  const [modal, setModal] = useState(null);

  const carregar = useCallback(async () => {
    if (!lead?.id || !campanha?.id) return;
    setLoading(true);
    const r = await api(`/campaigns/${campanha.id}/leads/${lead.id}/comprovacoes`, null, "GET");
    setLoading(false);
    if (r && !r.error) setDados(r);
  }, [lead?.id, campanha?.id]);

  useEffect(() => { carregar(); }, [carregar]);

  if (loading) return <div className="vx-mut" style={{ fontSize: 12.5, padding: "16px 0" }}>Carregando confirmações...</div>;
  if (!dados) return null;

  const { comprovacoes = [], pessoas = [], objetivoUI = "personalizar", validacaoAtividades = {} } = dados;
  const comWpp = comprovacoes.filter((c) => METODOS_WHATSAPP.has(c.metodoId));
  const atividades = ATIVIDADES_POR_OBJETIVO[objetivoUI] || ATIVIDADES_POR_OBJETIVO.personalizar;
  const metodosDaAtividade = (atId) => validacaoAtividades[atId] || DEFINICAO_ATIVIDADES[atId]?.recomendados || [];

  const pedirConfirmacao = () => {
    const primAtv = atividades.find((atId) => {
      const metodos = metodosDaAtividade(atId);
      return metodos.some((mId) => METODOS_WHATSAPP.has(mId));
    });
    if (!primAtv) return aviso?.("Nenhuma atividade com confirmação disponível.");
    const metodos = metodosDaAtividade(primAtv);
    const mId = metodos.find((m) => METODOS_WHATSAPP.has(m));
    setModal({ atividadeId: primAtv, metodoId: mId, pessoas });
  };

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: 13 }}>Confirmações</div>
          <div className="vx-mut" style={{ fontSize: 11.5 }}>Solicitações enviadas para validação pelo cliente.</div>
        </div>
        <button className="vx-btn vx-btn-sm" style={{ gap: 5, minHeight: 44 }} onClick={pedirConfirmacao}>
          <ShieldCheck size={13} /> Solicitar confirmação
        </button>
      </div>

      {comWpp.length === 0 ? (
        <div className="vx-card" style={{ padding: 20, textAlign: "center" }}>
          <ShieldCheck size={22} color="var(--muted)" />
          <div className="vx-mut" style={{ marginTop: 8, fontSize: 12.5 }}>Nenhuma solicitação enviada ainda.</div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {comWpp.map((c) => {
            const def = DEFINICAO_ATIVIDADES[c.atividadeId];
            const metDef = def?.metodos?.find((m) => m.id === c.metodoId);
            const st = STATUS_COMPROVACAO[c.status] || { nome: c.status, cor: "var(--muted)" };
            const pessoa = jsonSafe(c.pessoaContato, {});
            return (
              <div key={c.id} style={{ padding: "12px 14px", borderRadius: 10, border: "1px solid var(--border)", background: "var(--surface)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, flexWrap: "wrap" }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 700 }}>{def?.nome || c.atividadeId}</div>
                    <div className="vx-mut" style={{ fontSize: 11.5 }}>{metDef?.label || c.metodoId}</div>
                  </div>
                  <span style={{ background: st.cor + "20", color: st.cor, borderRadius: 99, padding: "2px 10px", fontSize: 11, fontWeight: 700, whiteSpace: "nowrap" }}>{st.nome}</span>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "3px 12px", marginTop: 6, fontSize: 11.5, color: "var(--muted)" }}>
                  {pessoa.nome && <span><User size={10} style={{ marginRight: 3 }} />{pessoa.nome}</span>}
                  <span><MessageCircle size={10} style={{ marginRight: 3 }} />WhatsApp</span>
                  {c.criadoEm && <span><Clock size={10} style={{ marginRight: 3 }} />{fmtData(c.criadoEm)}</span>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modal && (
        <ModalConfirmacaoWpp
          campanha={campanha}
          lead={lead}
          atividadeId={modal.atividadeId}
          metodoId={modal.metodoId}
          pessoas={modal.pessoas}
          eu={eu}
          aviso={aviso}
          onEnviado={() => { carregar(); setModal(null); }}
          onFechar={() => setModal(null)}
        />
      )}
    </div>
  );
}

// ── Aba 6: Histórico ─────────────────────────────────────────────────────────

function AbaHistorico({ lead }) {
  const [eventos, setEventos] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!lead?.id) return;
    setLoading(true);
    api(`/leads/${lead.id}`, null, "GET").then((r) => {
      setLoading(false);
      if (r && Array.isArray(r.eventos)) setEventos(r.eventos);
    });
  }, [lead?.id]);

  if (loading) return <div className="vx-mut" style={{ fontSize: 12.5, padding: "16px 0" }}>Carregando histórico...</div>;

  if (!eventos.length) {
    return (
      <div className="vx-card" style={{ padding: 20, textAlign: "center" }}>
        <History size={22} color="var(--muted)" />
        <div className="vx-mut" style={{ marginTop: 8, fontSize: 12.5 }}>Nenhum evento registrado ainda.</div>
      </div>
    );
  }

  const criacao = {
    id: "__criacao__",
    tipo: "criacao",
    criadoEm: lead.criadoEm,
    _label: "Lead cadastrado",
    _sub: `Origem: ${nomeOrigem(lead.origemLead)}`,
    _cor: "var(--brand)",
  };
  const todos = [...eventos, criacao].sort((a, b) => (b.criadoEm || 0) - (a.criadoEm || 0));

  return (
    <div>
      <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 12 }}>Linha do tempo</div>
      <div style={{ position: "relative", paddingLeft: 20 }}>
        <div style={{ position: "absolute", left: 6, top: 0, bottom: 0, width: 2, background: "var(--border)" }} />
        {todos.map((ev, i) => {
          const def = TIPOS_EVENTO[ev.tipo] || { label: ev.tipo, cor: "var(--muted)" };
          const label = ev._label || def.label;
          const sub = ev._sub || descricaoEvento(ev);
          const cor = ev._cor || def.cor;
          return (
            <div key={ev.id || i} style={{ position: "relative", paddingLeft: 20, paddingBottom: 16 }}>
              <div style={{ position: "absolute", left: -4, top: 3, width: 10, height: 10, borderRadius: "50%", background: cor, border: "2px solid var(--surface)", boxSizing: "content-box" }} />
              <div style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)" }}>{label}</div>
              {sub && <div className="vx-mut" style={{ fontSize: 11.5, marginTop: 2, lineHeight: 1.4 }}>{sub}</div>}
              <div style={{ fontSize: 10.5, color: "var(--muted)", marginTop: 3 }}>{fmtData(ev.criadoEm)}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Componente principal ─────────────────────────────────────────────────────

const ABAS_FICHA = [
  { id: "visao", label: "Visão geral", Icon: Eye },
  { id: "contatos", label: "Contatos", Icon: Users },
  { id: "qualificacao", label: "Qualificação", Icon: ClipboardList },
  { id: "atividades", label: "Atividades", Icon: Zap },
  { id: "confirmacoes", label: "Confirmações", Icon: ShieldCheck },
  { id: "historico", label: "Histórico", Icon: History },
];

export default function FichaLeadCompleta({ lead: leadInicial, campanha, eu, empresa, db, aviso, recarregar, onVoltar, onLeadAtualizado }) {
  const [aba, setAba] = useState("visao");
  const [lead, setLead] = useState(leadInicial);
  const [pessoas, setPessoas] = useState([]);

  useEffect(() => { setLead(leadInicial); }, [leadInicial]);

  useEffect(() => {
    if (!lead?.id || !campanha?.id) return;
    api(`/campaigns/${campanha.id}/leads/${lead.id}/comprovacoes`, null, "GET").then((r) => {
      if (r && !r.error && Array.isArray(r.pessoas)) setPessoas(r.pessoas);
    });
  }, [lead?.id, campanha?.id]);

  const atualizar = useCallback((patch) => {
    setLead((prev) => ({ ...prev, ...patch }));
    onLeadAtualizado?.(patch);
  }, [onLeadAtualizado]);

  return (
    <div className="vx-fade">
      <CabecalhoFicha lead={lead} campanha={campanha} eu={eu} db={db} pessoas={pessoas} onVoltar={onVoltar} aviso={aviso} />

      {/* Tabs */}
      <div style={{ display: "flex", gap: 2, overflowX: "auto", borderBottom: "1.5px solid var(--border)", marginBottom: 14, paddingBottom: 0, WebkitOverflowScrolling: "touch", scrollbarWidth: "none" }}>
        {ABAS_FICHA.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={aba === id}
            onClick={() => setAba(id)}
            style={{
              display: "flex", alignItems: "center", gap: 5, padding: "9px 12px", fontSize: 12.5, fontWeight: aba === id ? 700 : 500,
              border: "none", background: "none", cursor: "pointer", whiteSpace: "nowrap", flexShrink: 0,
              color: aba === id ? "var(--brand)" : "var(--muted)",
              borderBottom: `2px solid ${aba === id ? "var(--brand)" : "transparent"}`,
              marginBottom: -1.5,
              borderRadius: "4px 4px 0 0",
            }}
          >
            <Icon size={13} />
            {label}
          </button>
        ))}
      </div>

      {/* Conteúdo */}
      <div>
        {aba === "visao" && <AbaVisaoGeral lead={lead} campanha={campanha} pessoas={pessoas} onAtualizar={atualizar} aviso={aviso} />}
        {aba === "contatos" && <AbaContatos lead={lead} campanha={campanha} pessoas={pessoas} setPessoas={setPessoas} aviso={aviso} />}
        {aba === "qualificacao" && (
          <AbaQualificacao
            lead={lead}
            campanha={campanha}
            eu={eu}
            empresa={empresa}
            aviso={aviso}
            recarregar={recarregar}
            onAtualizar={atualizar}
          />
        )}
        {aba === "atividades" && <AbaAtividades lead={lead} campanha={campanha} eu={eu} aviso={aviso} />}
        {aba === "confirmacoes" && <AbaConfirmacoes lead={lead} campanha={campanha} eu={eu} aviso={aviso} />}
        {aba === "historico" && <AbaHistorico lead={lead} />}
      </div>
    </div>
  );
}
