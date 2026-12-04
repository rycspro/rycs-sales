import { useState, useEffect, useRef, useMemo } from "react";
import CidadeEstadoSelector from "./CidadeEstadoSelector.jsx";
import { Sparkles, ArrowRight, ArrowLeft, Check, Wallet, Loader, Target, CalendarCheck, CalendarClock, MapPin, BadgeDollarSign, Workflow, Plus, Trash2, ShieldCheck, TrendingUp, BookOpen, ChevronDown, ChevronUp, Send, RotateCcw, Search, Filter, HandCoins, Footprints, Settings, Laptop, Building2, MessageCircle, Phone, Mail, Linkedin, Instagram, Globe, Users, Eye, EyeOff, Lock, AlertCircle, CheckCircle2, FileText, Upload, Library, Database, UserPlus, Shuffle, Zap, SlidersHorizontal, Image, Link2, ClipboardCheck, UserCheck, Bot, X, File, CloudUpload, GripVertical, Download, Video, Music, FileSpreadsheet, Presentation, Cloud, CloudOff, LogOut, GraduationCap, Pencil, Info, Briefcase, Clock, Package, Wrench, BarChart3, Rocket } from "lucide-react";
import { api, apiPatch, apiPut, API_URL } from "../../lib/api.js";
import { paraJsonSeguro, desembrulharCampos } from "../../lib/jsonSeguro.js";
import { lerJson, gravarJson, remover as removerArmazenado } from "../../lib/armazenamento.js";
import ConversaJarvas from "./ConversaJarvas.jsx";
import ConfigQualificacao from "./qualificacao/ConfigQualificacao.jsx";
import { useI18n } from "../../lib/i18n.jsx";
import { nomeAssistente } from "../../../shared/jarvas.js";
import { mascaraWhatsapp, numeroWhatsappLink } from "../../../shared/onboarding.js";
import { money } from "../../lib/utils.js";
import { ACOES } from "../../lib/constants.js";
import { OBJETIVOS, ORDEM_OBJETIVOS, montarCampanha, custoEstimado } from "../../../shared/objetivosCampanha.js";
import { campanhaPodeSerPublicada, requisitosPublicacao, saldoDisponivel, isPosPago } from "../../../shared/empresa.js";
import { sugerirValores, sugerirValorVisita, sugerirValoresAtividades } from "../../../shared/valorTarefa.js";
import { takeRateDoPlano } from "../../../shared/planos.js";
import MultiSelect from "../ui/MultiSelect.jsx";
import RotaPaises from "../ui/RotaPaises.jsx";
import { rotaPaises } from "../../../shared/oportunidades.js";
import { PAISES, bandeiraPais } from "../../../shared/paises.js";
import { ModalSaldo } from "./PagamentosEmpresa.jsx";
import {
  MODELOS_TRABALHO, RESTRICOES_GEO, MERCADOS, rotuloMercado, ORIGENS_LEAD, CANAIS,
  NIVEIS_EXPERIENCIA, PROCESSOS_ADMISSAO, OBJETIVOS_UI, ORDEM_OBJETIVOS_UI,
  ACOES_DISPONIVEIS, SUGESTOES_ACOES, ORIGENS_PROFISSIONAIS, SELECAO_RAPIDA,
  regrasLocalizacao, camposVisiveis, diagnosticoCampanha, migrarCampanhaAntiga,
  precisaDeReuniao, precisaDePresencial,
} from "../../../shared/campaignEngine.js";
import { FUNCOES, ORDEM_FUNCOES } from "../../../shared/funcoes.js";
import { descricaoDaFuncao, tituloBaseOperacao, tituloFuncaoOperacao } from "../../../shared/operacaoCampanha.js";
import { perguntaMetaQuantitativa, calcularPlanejamentoReverso } from "../../../shared/planejamentoReverso.js";
import { calcularFunilProjecao, entradaDaCampanha, ticketDaCampanha, TAXAS_POR_ORIGEM } from "../../../shared/funilProjecao.js";
import { CLASSIFICACOES, calcularScore, criarCriterio, perguntasVisiveis } from "../../../shared/qualificacaoLeads.js";
import { CANAIS_CONFIRMACAO, configConfirmacaoPadrao } from "../../../shared/confirmacaoContato.js";
import { investimentoRecomendado, capacidadeOperacional } from "../../../shared/otimizacaoVerba.js";

const OPC_PAISES = PAISES.map((p) => ({ value: p.code, label: p.nome }));
const NOME_PAIS = Object.fromEntries(PAISES.map((p) => [p.code, p.nome]));
const nomePais = (code) => NOME_PAIS[String(code || "").toUpperCase()] || code || "seu país";

const PASSOS = ["Tipo de campanha", "O que você precisa?", "Como vai funcionar?", "Configurações", "Qualificação de leads", "Como comprovar o trabalho realizado", "Quem vai trabalhar?", "Gestão e validação", "Pagamentos", "Tudo certo?"];
// Onde cada pendência da revisão é resolvida: etapa e âncora (data-pendencia).
// Campos que o formulário marca como OPCIONAL.
const PENDENCIA_OPCIONAL = new Set(["descricao", "publico", "treinamento"]);
const DESTINO_PENDENCIA = {
  objetivo: { passo: 1 },
  titulo: { passo: 2 }, descricao: { passo: 2 }, publico: { passo: 2 }, treinamento: { passo: 2 },
  funcao: { passo: 6 },
  regiao: { passo: 6, alt: "modeloTrabalho" }, cidade: { passo: 6, alt: "modeloTrabalho" }, estado: { passo: 6, alt: "modeloTrabalho" },
  tarefas: { passo: 8 }, orcamento: { passo: 8 },
};
const destinoPendencia = (campo = "") => {
  const fn = campo.match(/^config_(\w+)\.tarefas$/);
  if (fn) return { passo: 8, ancora: "tarefas", aba: fn[1] };
  return DESTINO_PENDENCIA[campo] ? { ancora: campo, ...DESTINO_PENDENCIA[campo] } : null;
};
const CAMPO_FOCAVEL = "input:not([type=hidden]):not([disabled]), textarea:not([disabled]), select:not([disabled])";
const FOCAVEL = `${CAMPO_FOCAVEL}, button:not([disabled])`;

function focarPendencia(d) {
  const el = document.querySelector(`[data-pendencia~="${d.ancora}"]`) || (d.alt && document.querySelector(`[data-pendencia~="${d.alt}"]`));
  if (!el) { window.scrollTo({ top: 0, behavior: "smooth" }); return; }
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  // Campo de preencher primeiro (não o botão "Gerar com IA" ao lado); botão só se não houver campo.
  const blocos = [el];
  for (let irmao = el.nextElementSibling, i = 0; irmao && i < 4; irmao = irmao.nextElementSibling, i++) blocos.push(irmao);
  const achar = (sel) => { for (const b of blocos) { const a = b.matches(sel) ? b : b.querySelector(sel); if (a) return a; } return null; };
  const alvo = achar(CAMPO_FOCAVEL) || achar(FOCAVEL);
  alvo?.focus({ preventScroll: true });
  el.classList.add("vx-pendencia-alvo");
  setTimeout(() => el.classList.remove("vx-pendencia-alvo"), 2200);
}

const PASSOS_CURTOS = ["Tipo", "Objetivo", "Campanha", "Operação", "Qualificação", "Comprovação", "Profissionais", "Gestão", "Pagamentos", "Revisão"];

const ICONES_OBJETIVO_UI = {
  encontrar_clientes: Search, qualificar: Filter, agendar_reunioes: CalendarCheck,
  realizar_vendas: HandCoins, visitas_comerciais: Footprints,
  reativar_clientes: RotateCcw, personalizar: Settings,
};

const ICONES_MODELO = { remoto: Laptop, presencial: MapPin, hibrido: Building2 };
const ICONES_CANAL = { whatsapp: MessageCircle, ligacao: Phone, email: Mail, linkedin: Linkedin, instagram: Instagram, presencial: MapPin, outro: Globe };

const SUGESTOES_FUNCAO = {
  sdr: ["contato", "lead_qualificado", "agendamento", "follow", "ligacao"],
  bdr: ["lead_encontrado", "lead_cadastrado", "lead_validado", "contato", "lead_qualificado"],
  closer: ["realizada", "proposta", "venda"],
  pap: ["visita", "lead_encontrado", "lead_qualificado", "venda"],
};

const EVIDENCIAS_OPCOES = [
  { id: "registro_discadora", nome: "Registro na discadora" },
  { id: "registro_whatsapp", nome: "Registro no WhatsApp" },
  { id: "registro_crm", nome: "Registro no CRM" },
  { id: "registro_calendario", nome: "Registro no calendário" },
  { id: "registro_venda", nome: "Registro de venda" },
  { id: "confirmacao_comparecimento", nome: "Confirmação de comparecimento" },
  { id: "envio_imagem", nome: "Envio de imagem" },
  { id: "envio_documento", nome: "Envio de documento" },
  { id: "envio_link", nome: "Envio de link" },
  { id: "evidencia_personalizada", nome: "Envio de evidência personalizada" },
  { id: "confirmacao_manual", nome: "Confirmação manual da empresa" },
];

const METODOS_APROVACAO = [
  { id: "manual", nome: "Aprovação manual pela empresa", icon: UserCheck },
  { id: "automatica", nome: "Validação automática", icon: CheckCircle2 },
  { id: "ia", nome: "Validação assistida por IA", icon: Bot },
];

const ACOES_ICON_ROTINA = {
  ligacao: Phone, contato: MessageCircle, lead_encontrado: Search,
  lead_cadastrado: UserPlus, lead_validado: CheckCircle2, lead_qualificado: Filter,
  agendamento: CalendarCheck, bonus_comparecimento: UserCheck,
  realizada: Users, proposta: FileText, venda: HandCoins,
  visita: MapPin, follow: RotateCcw, abordagem: Zap,
};

const JORNADA_DESC = {
  ligacao: "Realizar cold call e registrar o contato.", contato: "Abordar o lead pelo canal selecionado.",
  lead_encontrado: "Prospectar e cadastrar novos contatos.", lead_cadastrado: "Registrar o lead na base de dados.",
  lead_validado: "Validar as informações do contato.", lead_qualificado: "Identificar necessidades e potencial de compra.",
  agendamento: "Agendar uma conversa com o responsável pela negociação.",
  bonus_comparecimento: "Acompanhar a participação do cliente na reunião.",
  realizada: "Conduzir a reunião e registrar os resultados.", proposta: "Apresentar a proposta comercial ao cliente.",
  venda: "Fechar o negócio e registrar a venda.", visita: "Realizar a visita comercial presencial.",
  follow: "Retomar o contato e registrar a resposta.", abordagem: "Realizar abordagem inicial com o lead.",
};

function formatarBRL(valor) {
  if (!valor && valor !== 0) return "";
  return Number(valor).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function parseBRL(str) {
  if (!str) return 0;
  return Number(String(str).replace(/\./g, "").replace(",", ".")) || 0;
}

function CampoOrcamento({ value, onChange }) {
  const [display, setDisplay] = useState(value > 0 ? formatarBRL(value) : "");
  const handleChange = (e) => { const raw = e.target.value.replace(/[^\d,]/g, ""); setDisplay(raw); onChange(parseBRL(raw)); };
  const handleBlur = () => { const n = parseBRL(display); setDisplay(n > 0 ? formatarBRL(n) : ""); onChange(n); };
  return (
    <div style={{ position: "relative" }}>
      <span style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)", color: "var(--text-2)", fontSize: 13.5, pointerEvents: "none", userSelect: "none" }}>R$</span>
      <input className="vx-input vx-mono" style={{ paddingLeft: 30 }} inputMode="decimal" value={display} onChange={handleChange} onBlur={handleBlur} placeholder="0,00" />
    </div>
  );
}

const SEL = { bg: "var(--brand-50, #E4F0FF)", border: "var(--brand, #318CE7)", bgOff: "var(--surface, #FFFFFF)", borderOff: "var(--border, #E2E2E2)" };

const KIT_CATS = [
  { key: "script", label: "Script de abordagem", desc: "Roteiro de conversa, argumentos de vendas e frases de abertura.", Icon: MessageCircle },
  { key: "apresentacao", label: "Apresentação comercial", desc: "Slides, PDFs ou vídeos que apresentam o produto ou serviço.", Icon: Presentation },
  { key: "contorno", label: "Contorno de objeções", desc: "Respostas prontas para as principais resistências dos clientes.", Icon: ShieldCheck },
  { key: "orientacoes", label: "Orientações de trabalho", desc: "Regras, boas práticas e orientações operacionais da campanha.", Icon: ClipboardCheck },
  { key: "complementares", label: "Materiais complementares", desc: "Outros conteúdos de apoio, como catálogos, tabelas e fotos.", Icon: FileText },
];

function Tag({ obrigatorio }) {
  return (
    <span style={{
      display: "inline-flex", alignItems: "center",
      fontSize: 10, fontWeight: 700, letterSpacing: ".04em",
      padding: "2px 7px", borderRadius: 20,
      marginLeft: 7, verticalAlign: "middle",
      background: obrigatorio ? "#FEF3C7" : "var(--brand-600,#1D4ED8)",
      color: obrigatorio ? "#92400E" : "#fff",
      border: `1px solid ${obrigatorio ? "#FCD34D" : "var(--brand-600,#1D4ED8)"}`,
    }}>
      {obrigatorio ? "OBRIGATÓRIO" : "OPCIONAL"}
    </span>
  );
}

function CardOptionLarge({ selected, onClick, icon: Icon, title, subtitle, badge }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        position: "relative", padding: "20px 18px 18px", cursor: "pointer", textAlign: "left", width: "100%",
        border: `1.5px solid ${selected ? "var(--brand)" : "var(--border)"}`,
        background: selected ? "var(--brand-50, #EFF6FF)" : "var(--surface)",
        borderRadius: 12, transition: "border-color .15s, background .15s",
      }}
    >
      {selected && (
        <div style={{ position: "absolute", top: 12, right: 12, width: 22, height: 22, borderRadius: "50%", background: "var(--brand)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Check size={13} color="#fff" />
        </div>
      )}
      {Icon && <Icon size={28} color="var(--brand)" style={{ marginBottom: 12 }} />}
      <div style={{ fontSize: 14, fontWeight: 700, color: "var(--ink, #171717)", marginBottom: 6 }}>{title}</div>
      {subtitle && <div className="vx-mut" style={{ fontSize: 12.5, lineHeight: 1.5 }}>{subtitle}</div>}
      {badge && <div style={{ marginTop: 10, fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", color: "var(--brand)", textTransform: "uppercase" }}>{badge}</div>}
    </button>
  );
}

function CardOption({ selected, onClick, icon: Icon, title, subtitle, disabled }) {
  return (
    <button
      className={`vx-card${selected ? " vx-card--sel" : ""}`}
      disabled={disabled}
      onClick={onClick}
      style={{
        padding: "14px 16px", cursor: disabled ? "not-allowed" : "pointer", textAlign: "left", width: "100%",
        border: `1px solid ${selected ? SEL.border : SEL.borderOff}`,
        background: selected ? SEL.bg : SEL.bgOff,
        opacity: disabled ? 0.5 : 1,
        transition: "border-color .15s, background .15s",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        {Icon && <Icon size={18} color={selected ? "var(--brand)" : "var(--muted)"} />}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13.5, fontWeight: selected ? 600 : 400, color: "var(--ink, #171717)" }}>{title}</div>
          {subtitle && <div className="vx-mut" style={{ fontSize: 12, marginTop: 2 }}>{subtitle}</div>}
        </div>
        {selected && <Check size={16} color="var(--brand)" />}
      </div>
    </button>
  );
}

function ChipToggle({ items, value, onChange, multi = false }) {
  const isActive = (id) => multi ? (value || []).includes(id) : value === id;
  const toggle = (id) => {
    if (multi) {
      const arr = value || [];
      onChange(arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);
    } else {
      onChange(id);
    }
  };
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
      {items.map((item) => (
        <button key={item.id} onClick={() => toggle(item.id)} style={{
          display: "inline-flex", alignItems: "center", gap: 5, padding: "6px 12px", borderRadius: 20,
          fontSize: 12.5, fontWeight: 500, cursor: "pointer",
          border: `1px solid ${isActive(item.id) ? SEL.border : SEL.borderOff}`,
          background: isActive(item.id) ? SEL.bg : SEL.bgOff,
          color: isActive(item.id) ? "var(--ink, #171717)" : "var(--text-2)",
          transition: "all .15s",
        }}>
          {item.icon && <item.icon size={13} />}
          {item.nome || item.label || item.id}
        </button>
      ))}
    </div>
  );
}

function PopoverVerificacao({ texto }) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setAberto(false); };
    document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h);
  }, []);
  return (
    <div ref={ref} style={{ position: "relative", display: "inline-block" }}>
      <button type="button" onClick={() => setAberto((v) => !v)} style={{ background: "none", border: "none", cursor: "pointer", display: "flex", alignItems: "center", gap: 4, padding: 0, marginTop: 2 }}>
        <ShieldCheck size={11} color="var(--brand)" />
        <span style={{ fontSize: 11.5, color: "var(--brand)", fontWeight: 500 }}>Como será verificada?</span>
      </button>
      {aberto && (
        <div style={{ position: "absolute", left: 0, top: "calc(100% + 4px)", zIndex: 100, width: 240, background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, padding: "10px 12px", boxShadow: "0 4px 16px rgba(0,0,0,.12)", fontSize: 12, lineHeight: 1.5 }}>
          <div style={{ fontWeight: 700, fontSize: 12.5, marginBottom: 6, color: "var(--ink)" }}>Critérios de verificação</div>
          <div className="vx-mut">{texto}</div>
        </div>
      )}
    </div>
  );
}

function SelectDropdown({ value, onChange, options }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const selected = options.find((o) => o.value === value) || options[0];
  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button type="button" onClick={() => setOpen((v) => !v)} style={{
        width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between",
        padding: "9px 12px", background: "var(--surface)", border: `1px solid ${open ? "var(--brand)" : "var(--border)"}`,
        borderRadius: 8, cursor: "pointer", fontSize: 13.5, fontWeight: 500, color: "var(--text)",
        boxShadow: open ? "0 0 0 3px var(--brand-100)" : "none", transition: "border-color .15s, box-shadow .15s",
      }}>
        <span>{selected?.label}</span>
        <ChevronDown size={15} color="var(--muted)" style={{ transition: "transform .15s", transform: open ? "rotate(180deg)" : "none", flexShrink: 0 }} />
      </button>
      {open && (
        <div style={{
          position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0, zIndex: 50,
          background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10,
          boxShadow: "0 8px 24px rgba(0,0,0,.12)", overflow: "hidden",
        }}>
          {options.map((o) => (
            <button key={o.value} type="button" onClick={() => { onChange(o.value); setOpen(false); }} style={{
              width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between",
              padding: "10px 14px", background: o.value === value ? "var(--brand-50)" : "transparent",
              border: "none", cursor: "pointer", fontSize: 13.5, fontWeight: o.value === value ? 600 : 400,
              color: o.value === value ? "var(--brand)" : "var(--text)", textAlign: "left",
            }}>
              <span>{o.label}</span>
              {o.value === value && <Check size={14} color="var(--brand)" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function FontesContatosSelector({ campanha, set }) {
  const fontesSelecionadas = campanha.fontesContatosSelecionadas || [];
  const leadsSelecionados = campanha.leadsSelecionados || [];
  const listasSelecionadas = campanha.listasSelecionadas || [];

  const [dadosFontes, setDadosFontes] = useState({});
  const [buscas, setBuscas] = useState({});
  const [pastasAbertas, setPastasAbertas] = useState({});

  const FONTES = [
    { id: "meus-contatos", Icon: Users, label: "Meus contatos", desc: "Sua base de contatos" },
    { id: "listas-leads", Icon: Library, label: "Listas de leads", desc: "Listas salvas na plataforma" },
    { id: "meta-ads", Icon: Target, label: "Meta Ads", desc: "Leads do Facebook/Instagram" },
    { id: "loja-leads", Icon: Database, label: "Loja de Leads", desc: "Leads adquiridos" },
    { id: "google-sheets", Icon: FileSpreadsheet, label: "Google Planilhas", desc: "Importar de planilha pública" },
    { id: "importar", Icon: Upload, label: "Importar contatos", desc: "CSV ou arquivo de contatos" },
  ];

  const carregarFonte = (id) => {
    if (id === "meus-contatos") {
      setDadosFontes((d) => ({ ...d, [id]: { items: [], loading: true } }));
      api("/leads").then((r) => {
        setDadosFontes((d) => ({ ...d, [id]: { items: Array.isArray(r) ? r : [], loading: false } }));
      }).catch(() => setDadosFontes((d) => ({ ...d, [id]: { items: [], loading: false } })));
    } else if (id === "meta-ads") {
      setDadosFontes((d) => ({ ...d, [id]: { items: [], loading: true } }));
      api("/meta/leads").then((r) => {
        const items = Array.isArray(r) ? r : (r?.leads || []);
        setDadosFontes((d) => ({ ...d, [id]: { items, loading: false } }));
      }).catch(() => setDadosFontes((d) => ({ ...d, [id]: { items: [], loading: false } })));
    } else if (id === "listas-leads" || id === "loja-leads") {
      setDadosFontes((d) => ({ ...d, [id]: { pastas: [], loading: true } }));
      api("/loja-leads/pastas").then(async (r) => {
        const pastas = r?.pastas || [];
        const pastasComListas = await Promise.all(
          pastas.map(async (p) => {
            const lr = await api(`/loja-leads/listas/${p.id}`).catch(() => ({ listas: [] }));
            return { ...p, listas: lr?.listas || [] };
          })
        );
        setDadosFontes((d) => ({ ...d, [id]: { pastas: pastasComListas, loading: false } }));
      }).catch(() => setDadosFontes((d) => ({ ...d, [id]: { pastas: [], loading: false } })));
    }
  };

  // Ao reabrir a campanha (ou atualizar a página), as fontes já marcadas
  // carregam suas listas e contatos para mostrar o que estava selecionado.
  useEffect(() => {
    fontesSelecionadas.forEach((id) => { if (!dadosFontes[id]) carregarFonte(id); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fontesSelecionadas.join(",")]);

  const toggleFonte = (id) => {
    const ativa = fontesSelecionadas.includes(id);
    const novas = ativa ? fontesSelecionadas.filter((f) => f !== id) : [...fontesSelecionadas, id];
    set("fontesContatosSelecionadas", novas);
    if (!ativa && !dadosFontes[id]) carregarFonte(id);
  };

  const toggleLead = (id) => {
    const novos = leadsSelecionados.includes(id)
      ? leadsSelecionados.filter((x) => x !== id)
      : [...leadsSelecionados, id];
    set("leadsSelecionados", novos);
  };

  const toggleLista = (id) => {
    const novos = listasSelecionadas.includes(id)
      ? listasSelecionadas.filter((x) => x !== id)
      : [...listasSelecionadas, id];
    set("listasSelecionadas", novos);
  };

  const totalSelecionados = leadsSelecionados.length + listasSelecionadas.length;

  return (
    <div style={{ marginTop: 14 }}>
      <div style={{ marginBottom: 10 }}>
        <b style={{ fontSize: 13 }}>Fontes de contatos</b>
        <div className="vx-mut" style={{ fontSize: 12, marginTop: 2 }}>Selecione de onde virão os contatos desta campanha.</div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        {FONTES.map(({ id, Icon, label, desc }) => {
          const ativo = fontesSelecionadas.includes(id);
          return (
            <button
              key={id}
              type="button"
              onClick={() => toggleFonte(id)}
              style={{
                display: "flex", alignItems: "center", gap: 12, padding: "14px 16px",
                background: ativo ? "var(--brand-50)" : "var(--surface)",
                border: `1px solid ${ativo ? "var(--brand)" : "var(--border)"}`,
                borderRadius: 10, cursor: "pointer", textAlign: "left",
              }}
            >
              <div style={{ width: 40, height: 40, borderRadius: 10, background: ativo ? "var(--brand)" : "var(--brand-50)", border: ativo ? "none" : "1px solid var(--brand-100)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <Icon size={19} color={ativo ? "#fff" : "var(--brand)"} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13.5, fontWeight: 600, color: ativo ? "var(--brand)" : "var(--text)" }}>{label}</div>
                <div className="vx-mut" style={{ fontSize: 12, marginTop: 2 }}>{desc}</div>
              </div>
              {ativo && <Check size={16} color="var(--brand)" style={{ flexShrink: 0 }} />}
            </button>
          );
        })}
      </div>

      {/* Painéis expandidos por fonte */}
      {fontesSelecionadas.map((id) => {
        const d = dadosFontes[id] || {};
        const busca = buscas[id] || "";

        if (id === "meus-contatos" || id === "meta-ads") {
          const items = d.items || [];
          const filtrados = items.filter((l) => {
            if (!busca.trim()) return true;
            const t = busca.toLowerCase();
            return (l.nome || "").toLowerCase().includes(t) || (l.empresa || "").toLowerCase().includes(t) || (l.telefone || "").includes(t) || (l.email || "").toLowerCase().includes(t);
          });
          const fonteLabel = id === "meus-contatos" ? "Meus contatos" : "Meta Ads";
          return (
            <div key={id} style={{ marginTop: 10, padding: "12px 14px", background: "var(--surface)", borderRadius: 8, border: "1px solid var(--border)" }}>
              <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 8, color: "var(--brand)" }}>{fonteLabel}</div>
              <div style={{ position: "relative", marginBottom: 8 }}>
                <Search size={13} style={{ position: "absolute", left: 8, top: "50%", transform: "translateY(-50%)", color: "var(--text-2)" }} />
                <input className="vx-input" placeholder="Buscar por nome, empresa, telefone…" value={busca} onChange={(e) => setBuscas((b) => ({ ...b, [id]: e.target.value }))} style={{ paddingLeft: 26, fontSize: 12 }} />
              </div>
              {d.loading ? (
                <div className="vx-mut" style={{ fontSize: 12 }}><Loader size={12} style={{ animation: "spin 1s linear infinite", marginRight: 4 }} />Carregando…</div>
              ) : items.length === 0 ? (
                <div className="vx-mut" style={{ fontSize: 12, padding: 8, textAlign: "center" }}>Nenhum contato encontrado</div>
              ) : (
                <>
                  <div style={{ maxHeight: 180, overflowY: "auto", border: "1px solid var(--border)", borderRadius: 6, background: "var(--bg)" }}>
                    {filtrados.map((l) => (
                      <label key={l.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 10px", cursor: "pointer", borderBottom: "1px solid var(--border)", fontSize: 12 }}>
                        <input type="checkbox" checked={leadsSelecionados.includes(l.id)} onChange={() => toggleLead(l.id)} style={{ accentColor: "var(--brand)" }} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontWeight: 500 }}>{l.nome || "Sem nome"}</div>
                          <div className="vx-mut" style={{ fontSize: 11 }}>{[l.empresa, l.telefone, l.email].filter(Boolean).join(" · ")}</div>
                        </div>
                      </label>
                    ))}
                  </div>
                  <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                    <button type="button" className="vx-btn vx-btn-sm" style={{ fontSize: 11 }} onClick={() => { const ids = items.map((l) => l.id); const novos = Array.from(new Set([...leadsSelecionados, ...ids])); set("leadsSelecionados", novos); }}>Selecionar todos</button>
                    <button type="button" className="vx-btn vx-btn-sm" style={{ fontSize: 11 }} onClick={() => { const ids = new Set(items.map((l) => l.id)); set("leadsSelecionados", leadsSelecionados.filter((x) => !ids.has(x))); }}>Remover todos</button>
                  </div>
                </>
              )}
            </div>
          );
        }

        if (id === "listas-leads" || id === "loja-leads") {
          const pastas = d.pastas || [];
          const fonteLabel = id === "listas-leads" ? "Listas de leads" : "Loja de Leads";
          const todasIds = pastas.flatMap((p) => (p.listas || []).map((l) => l.id));
          const todasSel = todasIds.length > 0 && todasIds.every((lid) => listasSelecionadas.includes(lid));
          const toggleTodasPasta = (p) => {
            const ids = (p.listas || []).map((l) => l.id);
            const sel = ids.every((lid) => listasSelecionadas.includes(lid));
            if (sel) {
              set("listasSelecionadas", listasSelecionadas.filter((lid) => !ids.includes(lid)));
            } else {
              set("listasSelecionadas", [...new Set([...listasSelecionadas, ...ids])]);
              setPastasAbertas((pa) => ({ ...pa, [`${id}-${p.id}`]: true }));
            }
          };
          const toggleTodas = () => {
            if (todasSel) {
              set("listasSelecionadas", listasSelecionadas.filter((lid) => !todasIds.includes(lid)));
            } else {
              set("listasSelecionadas", [...new Set([...listasSelecionadas, ...todasIds])]);
              const abertas = {};
              pastas.forEach((p) => { abertas[`${id}-${p.id}`] = true; });
              setPastasAbertas((pa) => ({ ...pa, ...abertas }));
            }
          };
          return (
            <div key={id} style={{ marginTop: 10, padding: "12px 14px", background: "var(--surface)", borderRadius: 8, border: "1px solid var(--border)" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--brand)" }}>{fonteLabel}</div>
                {!d.loading && todasIds.length > 0 && (
                  <button type="button" className="vx-btn vx-btn-ghost vx-btn-sm" style={{ fontSize: 11, padding: "2px 8px" }} onClick={toggleTodas}>
                    {todasSel ? "Desmarcar todas" : "Selecionar todas"}
                  </button>
                )}
              </div>
              {d.loading ? (
                <div className="vx-mut" style={{ fontSize: 12 }}><Loader size={12} style={{ animation: "spin 1s linear infinite", marginRight: 4 }} />Carregando…</div>
              ) : pastas.length === 0 ? (
                <div className="vx-mut" style={{ fontSize: 12, padding: 8, textAlign: "center" }}>Nenhuma lista encontrada</div>
              ) : (
                <div style={{ maxHeight: 220, overflowY: "auto", border: "1px solid var(--border)", borderRadius: 6, background: "var(--bg)" }}>
                  {pastas.map((p) => {
                    const idsPasta = (p.listas || []).map((l) => l.id);
                    const todosSel = idsPasta.length > 0 && idsPasta.every((lid) => listasSelecionadas.includes(lid));
                    const algumSel = idsPasta.some((lid) => listasSelecionadas.includes(lid));
                    return (
                      <div key={p.id}>
                        <div style={{ display: "flex", alignItems: "center", background: "var(--surface-raised, var(--surface))", borderBottom: "1px solid var(--border)" }}>
                          <label style={{ display: "flex", alignItems: "center", padding: "8px 6px 8px 10px", cursor: "pointer", flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
                            <input type="checkbox" checked={todosSel}
                              ref={(el) => { if (el) el.indeterminate = algumSel && !todosSel; }}
                              onChange={() => toggleTodasPasta(p)}
                              style={{ accentColor: "var(--brand)", width: 14, height: 14 }} />
                          </label>
                          <button
                            type="button"
                            onClick={() => setPastasAbertas((pa) => ({ ...pa, [`${id}-${p.id}`]: !pa[`${id}-${p.id}`] }))}
                            style={{ display: "flex", alignItems: "center", gap: 6, flex: 1, padding: "8px 10px 8px 2px", background: "transparent", border: "none", cursor: "pointer", fontSize: 12, fontWeight: 600 }}
                          >
                            {pastasAbertas[`${id}-${p.id}`] ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                            {p.nome || "Pasta"}
                            <span className="vx-mut" style={{ fontWeight: 400, marginLeft: "auto" }}>{(p.listas || []).length} lista(s)</span>
                          </button>
                        </div>
                        {pastasAbertas[`${id}-${p.id}`] && (p.listas || []).map((l) => (
                          <label key={l.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 14px", cursor: "pointer", borderBottom: "1px solid var(--border)", fontSize: 12, background: "var(--bg)" }}>
                            <input type="checkbox" checked={listasSelecionadas.includes(l.id)} onChange={() => toggleLista(l.id)} style={{ accentColor: "var(--brand)" }} />
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontWeight: 500 }}>{l.nome || "Lista"}</div>
                              {l.total != null && <div className="vx-mut" style={{ fontSize: 11 }}>{l.total} contatos</div>}
                            </div>
                          </label>
                        ))}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        }

        if (id === "google-sheets") {
          return (
            <div key={id} style={{ marginTop: 10, padding: "12px 14px", background: "var(--surface)", borderRadius: 8, border: "1px solid var(--border)" }}>
              <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 6, color: "var(--brand)" }}>Google Planilhas</div>
              <div className="vx-mut" style={{ fontSize: 12, marginBottom: 8 }}>Cole o link de uma planilha pública do Google Sheets com os contatos.</div>
              <input className="vx-input" placeholder="https://docs.google.com/spreadsheets/d/…" value={campanha.planilhaUrl || ""} onChange={(e) => set("planilhaUrl", e.target.value)} style={{ fontSize: 12 }} />
            </div>
          );
        }

        if (id === "importar") {
          return (
            <div key={id} style={{ marginTop: 10, padding: "12px 14px", background: "var(--surface)", borderRadius: 8, border: "1px solid var(--border)" }}>
              <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 6, color: "var(--brand)" }}>Importar contatos</div>
              <div className="vx-mut" style={{ fontSize: 12, marginBottom: 8 }}>Importe um arquivo CSV ou Excel com seus contatos.</div>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 8, cursor: "pointer", padding: "9px 16px", background: "var(--brand)", borderRadius: 8, fontSize: 13, fontWeight: 600, color: "#fff", userSelect: "none", transition: "opacity .15s" }} onMouseEnter={e => e.currentTarget.style.opacity=".85"} onMouseLeave={e => e.currentTarget.style.opacity="1"}>
                <Upload size={14} color="#fff" />
                <span>Selecionar arquivo (.csv, .xlsx)</span>
                <input type="file" accept=".csv,.xlsx,.xls" style={{ display: "none" }} onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const fd = new FormData();
                  fd.append("file", file);
                  try {
                    await fetch(`${API_URL}/api/leads/import`, { method: "POST", body: fd, credentials: "include" });
                    if (fontesSelecionadas.includes("meus-contatos")) carregarFonte("meus-contatos");
                    else { toggleFonte("meus-contatos"); carregarFonte("meus-contatos"); }
                  } catch (_) { /* ignore */ }
                }} />
              </label>
            </div>
          );
        }

        return null;
      })}

      {/* Resumo de contatos vinculados */}
      {totalSelecionados > 0 && (
        <div style={{ marginTop: 10, padding: "8px 12px", background: "var(--brand-50)", borderRadius: 8, border: "1px solid var(--brand-100)", display: "flex", alignItems: "center", gap: 8 }}>
          <Users size={14} color="var(--brand)" />
          <span style={{ fontSize: 13, color: "var(--brand)", fontWeight: 500 }}>
            {[
              leadsSelecionados.length > 0 && `${leadsSelecionados.length} contato(s) selecionado(s)`,
              listasSelecionadas.length > 0 && `${listasSelecionadas.length} lista(s) vinculada(s)`,
            ].filter(Boolean).join(" · ")}
          </span>
        </div>
      )}
    </div>
  );
}

function LeadsSelectorInline({ campanha, set, rascunhoId }) {
  const [leads, setLeads] = useState([]);
  const [carregando, setCarregando] = useState(false);
  const [busca, setBusca] = useState("");
  const selecionados = campanha.leadsSelecionados || [];

  useEffect(() => {
    let cancelado = false;
    setCarregando(true);
    api("/leads").then((r) => {
      if (!cancelado && Array.isArray(r)) setLeads(r);
      setCarregando(false);
    }).catch(() => setCarregando(false));
    return () => { cancelado = true; };
  }, []);

  const toggle = (id) => {
    const novos = selecionados.includes(id) ? selecionados.filter((x) => x !== id) : [...selecionados, id];
    set("leadsSelecionados", novos);
  };

  const filtrados = leads.filter((l) => {
    if (!busca.trim()) return true;
    const t = busca.toLowerCase();
    return (l.nome || "").toLowerCase().includes(t) || (l.empresa || "").toLowerCase().includes(t) || (l.telefone || "").includes(t) || (l.email || "").toLowerCase().includes(t);
  });

  if (!leads.length && !carregando) return null;

  return (
    <div style={{ marginTop: 12 }}>
      <div className="vx-label" style={{ marginBottom: 6 }}>Escolha os contatos da sua base</div>
      <div style={{ position: "relative", marginBottom: 8 }}>
        <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--text-2)" }} />
        <input className="vx-input" placeholder="Buscar por nome, empresa, telefone ou e-mail…" value={busca} onChange={(e) => setBusca(e.target.value)} style={{ paddingLeft: 30, fontSize: 13 }} />
      </div>
      {carregando ? (
        <div className="vx-mut" style={{ fontSize: 12, padding: 8 }}><Loader size={13} style={{ animation: "spin 1s linear infinite", marginRight: 6 }} />Carregando leads…</div>
      ) : (
        <>
          {selecionados.length > 0 && <div className="vx-mut" style={{ fontSize: 12, marginBottom: 6 }}>{selecionados.length} lead(s) selecionado(s)</div>}
          <div style={{ maxHeight: 220, overflowY: "auto", border: "1px solid var(--border)", borderRadius: 8, background: "var(--surface)" }}>
            {filtrados.length === 0 ? (
              <div className="vx-mut" style={{ fontSize: 12, padding: 12, textAlign: "center" }}>Nenhum lead encontrado</div>
            ) : filtrados.map((l) => (
              <label key={l.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", cursor: "pointer", borderBottom: "1px solid var(--border)", fontSize: 13 }}>
                <input type="checkbox" checked={selecionados.includes(l.id)} onChange={() => toggle(l.id)} style={{ accentColor: "var(--brand)" }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 500 }}>{l.nome || "Sem nome"}</div>
                  <div className="vx-mut" style={{ fontSize: 11.5 }}>{[l.empresa, l.telefone, l.email].filter(Boolean).join(" · ")}</div>
                </div>
              </label>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// Indicador discreto de salvamento automático, no cabeçalho da criação.
function IndicadorSalvamento({ estado, onRetry, detalhe }) {
  if (estado === "idle") return <span />;
  const mapa = {
    salvando: { Icon: Loader, cor: "var(--text-2)", texto: "Salvando alterações…", spin: true },
    salvo: { Icon: Cloud, cor: "var(--green, #16A34A)", texto: "Todas as alterações foram salvas", check: true },
    erro: { Icon: AlertCircle, cor: "var(--red, #DC2626)", texto: "Não foi possível salvar" },
    offline: { Icon: CloudOff, cor: "var(--amber, #F59E0B)", texto: "Sem conexão — alterações pendentes" },
  };
  const s = mapa[estado] || mapa.salvando;
  const Icon = s.Icon;
  return (
    <span aria-live="polite" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, color: s.cor, whiteSpace: "nowrap" }}>
      <Icon size={14} style={s.spin ? { animation: "spin 1s linear infinite" } : undefined} />
      {s.check && <Check size={12} />}
      {s.texto}
      {estado === "erro" && detalhe && <span style={{ color: "var(--text-2)", whiteSpace: "normal" }}>({detalhe})</span>}
      {estado === "erro" && <button className="vx-btn vx-btn-ghost vx-btn-sm" style={{ padding: "2px 8px", fontSize: 12, color: "var(--brand)" }} onClick={onRetry}>Tentar novamente</button>}
    </span>
  );
}

// ─── Passo 4: Validação das atividades ───────────────────────────────────────

const ATIVIDADES_POR_OBJETIVO = {
  encontrar_clientes: ["cadastro_lead", "autenticidade_lead"],
  qualificar: ["contato_efetivo", "lead_qualificado"],
  agendar_reunioes: ["contato_efetivo", "lead_qualificado", "reuniao_agendada"],
  realizar_vendas: ["contato_efetivo", "negociacao", "venda_realizada"],
  visitas_comerciais: ["visita_presencial", "atendimento"],
  reativar_clientes: ["contato_efetivo", "reativacao_cliente"],
  personalizar: ["atividades_personalizadas"],
};

const DEFINICAO_ATIVIDADES = {
  cadastro_lead: {
    icon: UserPlus,
    nome: "Cadastro de lead",
    descricaoBreve: "Dados cadastrais e autenticidade do lead",
    metodos: [
      { id: "validacao_dados", label: "Validação dos dados cadastrais" },
      { id: "verificacao_duplicidade", label: "Verificação de duplicidade" },
      { id: "evidencias_complementares", label: "Evidências complementares" },
    ],
    recomendados: ["validacao_dados", "verificacao_duplicidade"],
  },
  autenticidade_lead: {
    icon: ShieldCheck,
    nome: "Autenticidade do lead",
    descricaoBreve: "Confirmação de que o lead é real e qualificável",
    metodos: [
      { id: "validacao_dados", label: "Validação dos dados cadastrais" },
      { id: "verificacao_duplicidade", label: "Verificação de duplicidade" },
      { id: "evidencias_complementares", label: "Evidências complementares" },
    ],
    recomendados: ["validacao_dados"],
  },
  contato_efetivo: {
    icon: MessageCircle,
    nome: "Contato efetivo",
    descricaoBreve: "Comprovação de que houve contato real com o cliente",
    metodos: [
      { id: "historico_conversa", label: "Histórico de conversas ou ligações" },
      { id: "confirmacao_cliente", label: "Confirmação pelo cliente" },
      { id: "analise_ia", label: "Análise de evidências pela IA" },
    ],
    recomendados: ["historico_conversa", "confirmacao_cliente"],
  },
  lead_qualificado: {
    icon: Filter,
    nome: "Lead qualificado",
    descricaoBreve: "Validação da qualificação do potencial cliente",
    metodos: [
      { id: "ficha_qualificacao", label: "Ficha individual de qualificação" },
      { id: "analise_ia_qual", label: "Análise das respostas, documentos e evidências pela IA" },
      { id: "revisao_empresa", label: "Revisão pela empresa" },
    ],
    recomendados: ["ficha_qualificacao", "analise_ia_qual"],
  },
  reuniao_agendada: {
    icon: CalendarCheck,
    nome: "Reunião agendada",
    descricaoBreve: "Confirmação do agendamento da reunião",
    metodos: [
      { id: "registro_calendario", label: "Registro no calendário da RYCS" },
      { id: "confirmacao_cliente_ag", label: "Confirmação do agendamento pelo cliente" },
    ],
    recomendados: ["registro_calendario", "confirmacao_cliente_ag"],
  },
  reuniao_realizada: {
    icon: Users,
    nome: "Reunião realizada",
    descricaoBreve: "Comprovação de que a reunião aconteceu",
    metodos: [
      { id: "registro_participacao", label: "Registro de participação" },
      { id: "confirmacao_cliente_re", label: "Confirmação pelo cliente" },
      { id: "evidencias_reuniao", label: "Evidências da reunião" },
    ],
    recomendados: ["registro_participacao", "confirmacao_cliente_re"],
  },
  negociacao: {
    icon: TrendingUp,
    nome: "Negociação",
    descricaoBreve: "Evidências do processo de negociação",
    metodos: [
      { id: "historico_conversa", label: "Histórico de conversas ou ligações" },
      { id: "confirmacao_cliente", label: "Confirmação pelo cliente" },
      { id: "analise_ia", label: "Análise de evidências pela IA" },
    ],
    recomendados: ["historico_conversa"],
  },
  venda_realizada: {
    icon: HandCoins,
    nome: "Venda realizada",
    descricaoBreve: "Comprovação da conclusão da venda",
    metodos: [
      { id: "confirmacao_empresa_v", label: "Confirmação pela empresa" },
      { id: "confirmacao_comprador", label: "Confirmação pelo comprador" },
      { id: "integracao_comercial", label: "Integração comercial ou financeira, quando disponível" },
      { id: "documentacao_venda", label: "Documentação comprobatória" },
    ],
    recomendados: ["confirmacao_empresa_v", "confirmacao_comprador"],
  },
  visita_presencial: {
    icon: MapPin,
    nome: "Visita presencial",
    descricaoBreve: "Comprovação da presença física no local",
    metodos: [
      { id: "registro_localizacao", label: "Registro de localização" },
      { id: "confirmacao_cliente_vi", label: "Confirmação pelo cliente" },
      { id: "fotos_visita", label: "Fotos e evidências da visita" },
    ],
    recomendados: ["registro_localizacao", "confirmacao_cliente_vi"],
  },
  atendimento: {
    icon: ClipboardCheck,
    nome: "Atendimento",
    descricaoBreve: "Registro e validação do atendimento realizado",
    metodos: [
      { id: "confirmacao_cliente_at", label: "Confirmação pelo cliente" },
      { id: "fotos_visita", label: "Fotos e evidências da visita" },
      { id: "evidencias_complementares", label: "Evidências complementares" },
    ],
    recomendados: ["confirmacao_cliente_at"],
  },
  reativacao_cliente: {
    icon: RotateCcw,
    nome: "Reativação de cliente",
    descricaoBreve: "Evidências do resultado da reativação",
    metodos: [
      { id: "historico_comunicacao", label: "Histórico da comunicação" },
      { id: "confirmacao_cliente_rc", label: "Confirmação pelo cliente" },
      { id: "evidencia_resultado", label: "Evidência do resultado comercial esperado" },
    ],
    recomendados: ["historico_comunicacao", "confirmacao_cliente_rc"],
  },
  atividades_personalizadas: {
    icon: Settings,
    nome: "Atividades personalizadas",
    descricaoBreve: "Comprovação conforme a operação definida",
    metodos: [
      { id: "confirmacao_cliente_pe", label: "Confirmação pelo cliente" },
      { id: "documentos_pe", label: "Documentos" },
      { id: "imagens_pe", label: "Imagens" },
      { id: "registros_comerciais_pe", label: "Registros comerciais" },
      { id: "revisao_empresa_pe", label: "Revisão pela empresa" },
    ],
    recomendados: ["confirmacao_cliente_pe", "revisao_empresa_pe"],
  },
};

const METODOS_COM_CONFIRMACAO_WHATSAPP = new Set([
  "confirmacao_cliente", "confirmacao_cliente_ag", "confirmacao_cliente_re",
  "confirmacao_cliente_vi", "confirmacao_cliente_at", "confirmacao_cliente_rc",
  "confirmacao_comprador", "confirmacao_cliente_pe",
]);

function msgPreviewWhatsapp(atividade) {
  const nomes = {
    contato_efetivo: "contato realizado",
    reuniao_agendada: "reunião agendada",
    reuniao_realizada: "reunião realizada",
    visita_presencial: "visita presencial",
    venda_realizada: "venda realizada",
    reativacao_cliente: "reativação de cliente",
    atendimento: "atendimento presencial",
    atividades_personalizadas: "atividade realizada",
  };
  const assunto = nomes[atividade] || "atividade";
  return `Olá, [Nome do cliente]!\n[Nome do profissional] informou que realizou um(a) ${assunto} com você representando a empresa [Nome da empresa].\nPara confirmar, acesse o link abaixo:\n[link exclusivo]\nA confirmação é rápida e não exige cadastro.`;
}

function CardAtividade({ atividadeId, metodosSelecionados, onToggleMetodo }) {
  const [expandido, setExpandido] = useState(false);
  const def = DEFINICAO_ATIVIDADES[atividadeId];
  if (!def) return null;
  const { icon: Icon, nome, descricaoBreve, metodos } = def;
  const qtd = metodosSelecionados.length;

  return (
    <div style={{
      border: `1.5px solid ${expandido ? "var(--brand)" : "var(--border)"}`,
      borderRadius: 12, overflow: "hidden", background: "var(--surface)",
      transition: "border-color .15s",
    }}>
      <button
        type="button"
        onClick={() => setExpandido((v) => !v)}
        style={{
          width: "100%", display: "flex", alignItems: "center", gap: 12,
          padding: "13px 16px", background: "none", border: "none", cursor: "pointer",
          textAlign: "left",
        }}
      >
        <div style={{ width: 36, height: 36, borderRadius: 8, background: "var(--brand-50, #EFF6FF)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <Icon size={18} color="var(--brand)" />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--ink)" }}>{nome}</div>
          <div className="vx-mut" style={{ fontSize: 12, lineHeight: 1.4 }}>{descricaoBreve}</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
          {qtd > 0 && (
            <span style={{ fontSize: 11, fontWeight: 700, color: "var(--brand)", background: "var(--brand-50, #EFF6FF)", borderRadius: 20, padding: "2px 8px" }}>
              {qtd} método{qtd !== 1 ? "s" : ""}
            </span>
          )}
          {expandido ? <ChevronUp size={16} color="var(--muted)" /> : <ChevronDown size={16} color="var(--muted)" />}
        </div>
      </button>

      {expandido && (
        <div style={{ borderTop: "1px solid var(--border)", padding: "12px 14px" }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 7 }}>
            {metodos.map(({ id, label }) => {
              const sel = metodosSelecionados.includes(id);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onToggleMetodo(atividadeId, id)}
                  style={{
                    display: "flex", alignItems: "center", gap: 9,
                    padding: "10px 12px", borderRadius: 9, textAlign: "left",
                    border: `1.5px solid ${sel ? "var(--brand)" : "var(--border)"}`,
                    background: sel ? "var(--brand)" : "var(--surface-2, #F9FAFB)",
                    color: sel ? "#fff" : "var(--ink)",
                    cursor: "pointer", transition: "all .15s",
                    fontSize: 12.5, fontWeight: sel ? 600 : 400, lineHeight: 1.3,
                  }}
                >
                  <div style={{
                    width: 15, height: 15, borderRadius: 4, flexShrink: 0,
                    border: `1.5px solid ${sel ? "rgba(255,255,255,.7)" : "var(--border)"}`,
                    background: sel ? "rgba(255,255,255,.25)" : "transparent",
                    display: "flex", alignItems: "center", justifyContent: "center",
                  }}>
                    {sel && <Check size={9} color="#fff" />}
                  </div>
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function Passo4ValidacaoAtividades({ campanha, set, objUI, onVoltar, onAvancar }) {
  const objetivoId = campanha?.objetivoUI || "";
  const atividadesDoObjetivo = ATIVIDADES_POR_OBJETIVO[objetivoId] || ATIVIDADES_POR_OBJETIVO.personalizar;

  const validacaoAtividades = campanha?.validacaoAtividades || {};

  const metodosDaAtividade = (atividadeId) => {
    if (validacaoAtividades[atividadeId]) return validacaoAtividades[atividadeId];
    // Padrão: todos os métodos da atividade marcados.
    return (DEFINICAO_ATIVIDADES[atividadeId]?.metodos || []).map((m) => m.id);
  };

  // Grava o padrão (todos marcados) nas atividades ainda sem escolha, para a
  // campanha salva refletir o que a tela mostra.
  useEffect(() => {
    const faltando = atividadesDoObjetivo.filter((atId) => !validacaoAtividades[atId]);
    if (faltando.length) set("validacaoAtividades", { ...validacaoAtividades, ...Object.fromEntries(faltando.map((atId) => [atId, metodosDaAtividade(atId)])) });
  }, [objetivoId]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleMetodo = (atividadeId, metodoId) => {
    const atuais = metodosDaAtividade(atividadeId);
    const novos = atuais.includes(metodoId)
      ? atuais.filter((m) => m !== metodoId)
      : [...atuais, metodoId];
    set("validacaoAtividades", { ...validacaoAtividades, [atividadeId]: novos });
  };

  const temConfirmacaoClienteAlguma = atividadesDoObjetivo.some((atId) =>
    metodosDaAtividade(atId).some((m) => METODOS_COM_CONFIRMACAO_WHATSAPP.has(m))
  );

  const IconeObjetivo = objUI ? ({ encontrar_clientes: Search, qualificar: Filter, agendar_reunioes: CalendarCheck, realizar_vendas: HandCoins, visitas_comerciais: Footprints, reativar_clientes: RotateCcw, personalizar: Settings })[objetivoId] || Target : Target;

  return (
    <>
      <h2 className="vx-disp" style={{ fontSize: 22, margin: "0 0 4px" }}>Como comprovar o trabalho realizado</h2>
      <p className="vx-mut" style={{ marginTop: 0, marginBottom: 20, fontSize: 13 }}>Defina como os resultados da sua campanha serão comprovados.</p>

      {/* Card objetivo da campanha */}
      {objUI && (
        <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 16px", borderRadius: 12, border: "1.5px solid var(--border)", background: "var(--surface)", marginBottom: 20 }}>
          <div style={{ width: 36, height: 36, borderRadius: 8, background: "var(--brand-50, #EFF6FF)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
            <IconeObjetivo size={18} color="var(--brand)" />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.07em", color: "var(--muted)", textTransform: "uppercase", marginBottom: 2 }}>Objetivo da campanha</div>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--ink)" }}>{objUI.nome}</div>
            <div className="vx-mut" style={{ fontSize: 12 }}>Métodos de comprovação recomendados conforme esse objetivo.</div>
          </div>
        </div>
      )}

      {/* Métodos de comprovação */}
      <div style={{ fontSize: 15, fontWeight: 700, color: "var(--ink)", marginBottom: 4 }}>Métodos de comprovação</div>
      <p className="vx-mut" style={{ marginTop: 0, marginBottom: 12, fontSize: 13 }}>Configure como cada atividade será validada.</p>

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {atividadesDoObjetivo.map((atId) => (
          <CardAtividade
            key={atId}
            atividadeId={atId}
            metodosSelecionados={metodosDaAtividade(atId)}
            onToggleMetodo={toggleMetodo}
          />
        ))}
      </div>

      {/* Card WhatsApp global (quando há confirmações pelo cliente em qualquer atividade) */}
      {temConfirmacaoClienteAlguma && (
        <div style={{ marginTop: 16, padding: "12px 14px", borderRadius: 10, border: "1px solid #A7F3C0", background: "#F0FDF4", display: "flex", alignItems: "flex-start", gap: 10 }}>
          <MessageCircle size={16} color="#25D366" style={{ flexShrink: 0, marginTop: 1 }} />
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#166534", marginBottom: 2 }}>Confirmações pelo WhatsApp</div>
            <div style={{ fontSize: 12, lineHeight: 1.5, color: "#166534", opacity: 0.85 }}>
              Os profissionais poderão solicitar confirmações diretamente pela ficha de cada cliente, utilizando o número oficial da RYCS.
            </div>
          </div>
        </div>
      )}

      <div style={{ display: "flex", gap: 9, marginTop: 20 }}>
        <button className="vx-btn" onClick={onVoltar}><ArrowLeft size={14} /> Voltar</button>
        <button className="vx-btn vx-btn-primary" onClick={onAvancar}>Profissionais <ArrowRight size={14} /></button>
      </div>
    </>
  );
}

// Operação: a verba total da campanha (etapa Pagamentos) é dividida entre as
// funções pelo peso do que cada uma paga por resultado; as vagas seguem a
// mesma recomendação mostrada em "Equipe recomendada". Valor definido na
// própria função tem prioridade.
// Prazo de cada gravação do rascunho: sem resposta nesse tempo, desiste e
// mostra o erro com "tentar de novo" (e tenta sozinho em seguida).
const PRAZO_AUTOSAVE_MS = 25000;
// Campos que o servidor já devolveu como texto JSON (embrulhado) em rascunhos antigos.
const CAMPOS_JSON_TEXTO = ["validacaoAtividades", "modelosVerificacao"];

function distribuirOperacao(campanha = {}) {
  const funcoes = campanha.funcoesOperacao || [];
  const total = Number(campanha.orcamento) || 0;
  const custo = (k) => {
    const cfg = campanha[`config_${k}`] || {};
    return (cfg.acoesAtivas || []).reduce((s, a) => s + (a === "venda" && cfg.vendaTipoRemuneracao === "percentual" ? 0 : Number(cfg.tarefas?.[a]) || 0), 0);
  };
  const pesos = funcoes.map(custo);
  const somaPesos = pesos.reduce((s, v) => s + v, 0);
  const out = {};
  let restante = Math.round(total * 100);
  funcoes.forEach((k, i) => {
    const cfg = campanha[`config_${k}`] || {};
    const fatia = i === funcoes.length - 1 ? restante
      : Math.round(total * 100 * (somaPesos > 0 ? pesos[i] / somaPesos : 1 / funcoes.length));
    restante -= fatia;
    const orcamento = Number(cfg.orcamento) > 0 ? Number(cfg.orcamento) : fatia / 100;
    const vagas = Number(cfg.vagas) > 0 ? Number(cfg.vagas)
      : total > 0 && pesos[i] > 0 ? Math.max(1, Math.ceil(total / (pesos[i] * 50))) : 1;
    out[k] = { orcamento, vagas };
  });
  return out;
}

export default function NovaCampanha({ emp, db, up, irParaPlano, aoCriar, aoCancelar, aviso, iniciarComIA = false, rascunho = null, aoSair }) {
  const { locale } = useI18n();
  const nome = nomeAssistente(locale);
  const chaveRascunho = `rycs-wizard-${emp.id}`;
  // Ao continuar a edição de um rascunho existente (vindo do banco), ele é a
  // fonte de verdade — ignora qualquer resquício em localStorage.
  // Rascunho do banco: devolve as funções da operação guardadas em rascunhoOperacao.
  rascunho = useMemo(() => {
    if (!rascunho) return rascunho;
    const op = typeof rascunho.rascunhoOperacao === "string" ? (() => { try { return JSON.parse(rascunho.rascunhoOperacao); } catch { return {}; } })() : (rascunho.rascunhoOperacao || {});
    const { rascunhoOperacao, ...resto } = rascunho;
    return { ...op, ...resto, funcoesOperacao: (resto.funcoesOperacao && resto.funcoesOperacao.length ? resto.funcoesOperacao : op.funcoesOperacao) || [] };
  }, [rascunho?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const rascunhoSalvo = useRef(rascunho ? null : lerJson(chaveRascunho, null));
  if (!rascunho && rascunhoSalvo.current) { removerArmazenado(chaveRascunho); rascunhoSalvo.current = null; }
  const rascunhoCampanhaInicial = rascunho || rascunhoSalvo.current?.campanha || null;
  const [tipoCampanha, setTipoCampanha] = useState(rascunhoCampanhaInicial?.estruturaComercial || (iniciarComIA ? "independente" : ""));
  const [campanhasDisponiveis, setCampanhasDisponiveis] = useState([]);
  const [carregandoCampanhas, setCarregandoCampanhas] = useState(false);
  const _rawPasso = rascunho?.passoWizard ?? rascunhoSalvo.current?.passo ?? 0;
  // passoWizard já é a etapa em que o rascunho parou: retoma nela e
  // limita ao intervalo válido — rascunhos antigos podem ter etapa além do fim.
  const _passoSalvo = Math.min(Math.max(Number(_rawPasso) || 0, 0), PASSOS.length - 1);
  const [passo, _setPasso] = useState(rascunhoCampanhaInicial ? _passoSalvo : (iniciarComIA ? 1 : 0));
  const [etapaConfirmacao, setEtapaConfirmacao] = useState(false);
  // Maior etapa já alcançada (marcada como feita na trilha). Antes de a campanha existir, só dá para ir até ela.
  const [passoMax, setPassoMax] = useState(passo);
  useEffect(() => { setPassoMax((m) => Math.max(m, passo)); }, [passo]);
  const trilhaRef = useRef(null);
  useEffect(() => { // no celular a trilha rola: mantém a etapa atual visível
    const nav = trilhaRef.current, el = nav?.querySelector('[aria-current="step"]');
    if (nav && el && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = el.offsetLeft - nav.clientWidth / 2 + el.offsetWidth / 2;
  }, [passo]);
  const setPasso = (p) => { _setPasso(p); setEtapaConfirmacao(false); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const [campanha, setCampanha] = useState(() => desembrulharCampos(rascunho || rascunhoSalvo.current?.campanha || null, CAMPOS_JSON_TEXTO));
  // id do registro persistente no banco (DRAFT). Existe desde a primeira
  // interação significativa; é o mesmo id até a publicação (sem duplicar).
  const [rascunhoId, setRascunhoId] = useState(rascunho?.id || null);
  // idle | salvando | salvo | erro | offline
  const [estadoSalvamento, setEstadoSalvamento] = useState(rascunho ? "salvo" : "idle");
  // Motivo exato da última falha do salvamento (resposta, tempo, tamanho).
  const [detalheErroSalvar, setDetalheErroSalvar] = useState("");
  const [salvando, setSalvando] = useState(false);
  // Passo em andamento ao salvar/publicar: aparece no botão e no aviso de erro.
  const [etapaSalvando, setEtapaSalvando] = useState("");
  const etapaSalvandoRef = useRef("");
  const marcarEtapa = (txt) => { etapaSalvandoRef.current = txt; setEtapaSalvando(txt); };
  const [explicacao, setExplicacao] = useState("");
  const [gerandoTreinamento, setGerandoTreinamento] = useState(false);
  const [modeloTreinamento, setModeloTreinamento] = useState("rapido");
  const [ticketLocal, setTicketLocal] = useState("");
  const [sugestaoIA, setSugestaoIA] = useState(null);
  const [mostrarSugestao, setMostrarSugestao] = useState(false);
  const [uploadQueue, setUploadQueue] = useState([]);
  const [uploadProgresso, setUploadProgresso] = useState({});
  const [enviandoMateriais, setEnviandoMateriais] = useState(false);
  const [modalBiblioteca, setModalBiblioteca] = useState(false);
  const [modalTreinamentoIA, setModalTreinamentoIA] = useState(false);
  const [bibliotecaMateriais, setBibliotecaMateriais] = useState([]);
  const [bibliotecaBusca, setBibliotecaBusca] = useState("");
  const [bibliotecaFiltro, setBibliotecaFiltro] = useState("");
  const [bibliotecaSel, setBibliotecaSel] = useState([]);
  const [carregandoBiblioteca, setCarregandoBiblioteca] = useState(false);
  const [modalMeuTime, setModalMeuTime] = useState(false);
  const [timeColaboradores, setTimeColaboradores] = useState([]);
  const [carregandoTime, setCarregandoTime] = useState(false);
  const [timeFuncoes, setTimeFuncoes] = useState({});
  const [modalAcademyTreinamento, setModalAcademyTreinamento] = useState(false);
  const [academyTreinamentos, setAcademyTreinamentos] = useState([]);
  const [carregandoAcademy, setCarregandoAcademy] = useState(false);
  const [academyBusca, setAcademyBusca] = useState("");
  const [academySel, setAcademySel] = useState([]);
  const [modalPerguntas, setModalPerguntas] = useState(false);
  const [perguntasRascunho, setPerguntasRascunho] = useState([]);
  const [gerandoQuizIA, setGerandoQuizIA] = useState(false);
  const [kitCatAberta, setKitCatAberta] = useState(null);
  const [kitBibliotecaCat, setKitBibliotecaCat] = useState(null);
  const [kitUploadCat, setKitUploadCat] = useState(null);
  const [kitUploadEnviando, setKitUploadEnviando] = useState(false);
  const [gerandoICP, setGerandoICP] = useState(false);
  const [recomendandoAtividades, setRecomendandoAtividades] = useState(false);
  const [recomendandoEvidencias, setRecomendandoEvidencias] = useState(false);
  const [gerandoDescricao, setGerandoDescricao] = useState(false);
  const uploadInputRef = useRef(null);
  const kitUploadRef = useRef(null);
  const [catalogoProdutos, setCatalogoProdutos] = useState([]);
  const [mostrarFormProduto, setMostrarFormProduto] = useState(false);
  const [novoProduto, setNovoProduto] = useState({ tipoProduto: "produto", nome: "", tipoPreco: "fixo", preco: 0, descricao: "" });
  const [salvandoProduto, setSalvandoProduto] = useState(false);
  const [buscaProduto, setBuscaProduto] = useState("");
  const [popoverProjecao, setPopoverProjecao] = useState(null);
  const [modalSaldoAberto, setModalSaldoAberto] = useState(false);
  const [popoverFerr, setPopoverFerr] = useState(false);
  const popoverFerrRef = useRef(null);

  const disponivel = saldoDisponivel(emp);
  const set = (k, v) => setCampanha((c) => ({ ...c, [k]: v }));

  // ── Salvamento automático (fonte de verdade = banco) ────────────────────────
  // O localStorage é apenas auxiliar de recuperação (fechamento abrupto); o
  // registro DRAFT no banco é persistido a cada alteração relevante, para que a
  // campanha nunca se perca ao sair da página antes de publicar.
  const rascunhoIdRef = useRef(rascunhoId);
  const campanhaRef = useRef(campanha);
  const passoRef = useRef(passo);
  const criandoRef = useRef(false);     // trava para não criar rascunhos duplicados
  const publicandoRef = useRef(false);   // trava de salvar/publicar em andamento
  const pendenteRef = useRef(false);     // há alteração aguardando persistência
  const seqRef = useRef(0);              // controle de versão: nº da requisição
  const seqSalvoRef = useRef(0);         // última seq efetivamente confirmada
  const debounceRef = useRef(null);
  useEffect(() => {
    if (!popoverFerr) return;
    const h = (e) => { if (popoverFerrRef.current && !popoverFerrRef.current.contains(e.target)) setPopoverFerr(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [popoverFerr]);
  useEffect(() => { rascunhoIdRef.current = rascunhoId; }, [rascunhoId]);
  useEffect(() => { campanhaRef.current = campanha; }, [campanha]);
  useEffect(() => { passoRef.current = passo; }, [passo]);
  const mapEntradaProduto = (e) => ({
    id: e.id,
    nome: e.titulo || "",
    preco: Number(e.dados?.precoNumerico || 0) || (() => { const s = String(e.dados?.preco || "").replace(/[R$\s.]/g, "").replace(",", "."); return parseFloat(s) || 0; })(),
    tipoPreco: e.dados?.tipoPreco || "fixo",
    tipoProduto: e.dados?.tipoProduto || "produto",
  });

  const recarregarProdutos = () => {
    api("/company-info?secao=produtos").then((r) => {
      if (r?.entradas) setCatalogoProdutos(r.entradas.map(mapEntradaProduto));
    }).catch(() => {});
  };

  useEffect(() => {
    if (passo !== 6) return;
    api("/company-info?secao=produtos").then((r) => {
      if (r?.entradas) setCatalogoProdutos(r.entradas.map(mapEntradaProduto));
    }).catch(() => {});
  }, [passo]);

  // Monta o corpo enviado ao banco. Campos só-do-wizard (formas de ganho em
  // rascunho, nome de operação, estado de upload) são ignorados pelo backend,
  // então podem seguir sem risco; passoWizard carrega a etapa atual.
  const montarPayloadRascunho = (c) => {
    const campos = { ...(c || {}) };
    delete campos.formasGanhoRascunho;
    delete campos.nomeOperacao;
    delete campos.uploadQueue;
    // Gerados pelo servidor na leitura: não voltam no salvamento (só pesavam
    // e o texto bruto de dadosWizard ia junto com a cópia já aberta).
    delete campos.dadosWizard;
    delete campos.candidaturas;
    // Operação (várias funções): as funções escolhidas e a configuração de cada
    // uma não têm coluna própria; seguem juntas em rascunhoOperacao para o
    // rascunho reabrir como estava.
    const rascunhoOperacao = { funcoesOperacao: campos.funcoesOperacao || [], nomeOperacao: c?.nomeOperacao || "" };
    ORDEM_FUNCOES.forEach((k) => { if (campos[`config_${k}`]) rascunhoOperacao[`config_${k}`] = campos[`config_${k}`]; });
    delete campos.funcoesOperacao;
    delete campos.abaFuncaoAtiva;
    ORDEM_FUNCOES.forEach((k) => delete campos[`config_${k}`]);
    return paraJsonSeguro({ ...desembrulharCampos(campos, CAMPOS_JSON_TEXTO), rascunhoOperacao, titulo: (c?.titulo || "").trim() || "Campanha sem título", passoWizard: passoRef.current });
  };

  // Uma falha inesperada (exceção, rede que não responde) nunca pode deixar o
  // indicador preso em "Salvando alterações…": vira "erro" e tenta de novo.
  const retentativaRef = useRef(null);
  const persistirRascunho = async () => {
    if (retentativaRef.current) { clearTimeout(retentativaRef.current); retentativaRef.current = null; }
    try { await persistirRascunhoInterno(); }
    catch (e) {
      console.error("[nova campanha] autosave falhou", e);
      criandoRef.current = false;
      setEstadoSalvamento("erro");
    }
  };
  const agendarRetentativa = () => {
    if (retentativaRef.current) clearTimeout(retentativaRef.current);
    retentativaRef.current = setTimeout(() => { retentativaRef.current = null; persistirRascunho(); }, 8000);
  };
  useEffect(() => () => { if (retentativaRef.current) clearTimeout(retentativaRef.current); }, []);

  const persistirRascunhoInterno = async () => {
    const c = campanhaRef.current;
    if (!c) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      pendenteRef.current = true;
      setEstadoSalvamento("offline");
      return;
    }
    // 1) Ainda não existe registro → cria uma única vez.
    if (!rascunhoIdRef.current) {
      if (criandoRef.current) { pendenteRef.current = true; return; }
      criandoRef.current = true;
      setEstadoSalvamento("salvando");
      const r = await api("/campaigns", montarPayloadRascunho(campanhaRef.current), { prazoMs: PRAZO_AUTOSAVE_MS });
      criandoRef.current = false;
      if (!r || r.error) { setEstadoSalvamento("erro"); agendarRetentativa(); return; }
      rascunhoIdRef.current = r.id;
      setRascunhoId(r.id);
      seqSalvoRef.current = ++seqRef.current;
      setEstadoSalvamento("salvo");
      // Se algo mudou durante a criação, grava a versão mais recente.
      if (pendenteRef.current) { pendenteRef.current = false; persistirRascunho(); }
      return;
    }
    // 2) Atualização parcial — envia o estado atual completo; a última a sair
    //    vence. Respostas atrasadas não revertem o indicador.
    const seq = ++seqRef.current;
    setEstadoSalvamento("salvando");
    const corpo = montarPayloadRascunho(campanhaRef.current);
    const kb = Math.round(JSON.stringify(corpo).length / 1024);
    const inicio = Date.now();
    const r = await apiPatch(`/campaigns/${rascunhoIdRef.current}`, corpo, { prazoMs: PRAZO_AUTOSAVE_MS });
    if (!r || r.error) {
      const seg = Math.round((Date.now() - inicio) / 1000);
      const motivo = !r ? (seg * 1000 >= PRAZO_AUTOSAVE_MS - 500 ? "sem resposta do servidor" : "falha de conexão") : String(r.error).slice(0, 120);
      setDetalheErroSalvar(`${motivo} · ${seg}s · ${kb} KB enviados`);
      // Só a requisição mais recente decide o indicador; uma antiga que falhou
      // depois de outra já confirmada não muda nada.
      if (seq === seqRef.current) { setEstadoSalvamento("erro"); agendarRetentativa(); }
      return;
    }
    if (seq > seqSalvoRef.current) seqSalvoRef.current = seq;
    // "Salvo" só quando não há outra gravação mais nova em andamento.
    if (seq === seqRef.current) { setEstadoSalvamento("salvo"); setDetalheErroSalvar(""); }
  };

  // Debounce de ~900ms para texto; qualquer alteração de campanha/passo reagenda.
  // Abrir uma campanha para editar não é alteração: só grava depois que algo
  // muda de fato (antes, abrir já disparava "Salvando alterações…").
  const inicialRef = useRef({ campanha, passo });
  useEffect(() => {
    if (!campanha) return;
    if (rascunhoIdRef.current && campanha === inicialRef.current.campanha && passo === inicialRef.current.passo) return;
    gravarJson(chaveRascunho, { campanha, passo }); // auxiliar de recuperação
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => { debounceRef.current = null; persistirRascunho(); }, 900);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campanha, passo, chaveRascunho]);

  // Sair da campanha antes do autosave disparar não pode perder a última
  // alteração (ex.: materiais recém-ligados ao kit): grava na saída.
  useEffect(() => () => {
    if (debounceRef.current) { clearTimeout(debounceRef.current); debounceRef.current = null; persistirRascunho(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Recuperação ao voltar a conexão: regrava o que ficou pendente offline.
  useEffect(() => {
    const aoVoltarOnline = () => { pendenteRef.current = false; persistirRascunho(); };
    const aoCairOffline = () => setEstadoSalvamento("offline");
    window.addEventListener("online", aoVoltarOnline);
    window.addEventListener("offline", aoCairOffline);
    return () => { window.removeEventListener("online", aoVoltarOnline); window.removeEventListener("offline", aoCairOffline); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (passo !== 3 || tipoCampanha !== "vinculada") return;
    setCarregandoCampanhas(true);
    api("/campaigns").then((data) => {
      if (Array.isArray(data)) setCampanhasDisponiveis(data.filter((c) => c.status !== "cancelada" && c.id !== rascunhoId));
      setCarregandoCampanhas(false);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passo, tipoCampanha]);

  // "Materiais da campanha" no treinamento = todo o kit comercial, sem
  // escolher um a um; acompanha o kit quando materiais entram ou saem.
  useEffect(() => {
    if (!campanha || !(campanha.conteudosTreinamento || []).includes("kit")) return;
    const ids = Object.values(campanha.kitComercial || {}).flatMap((cat) => cat.materiais || []).map((m) => m.id);
    const atual = campanha.matsKitTreinamento || [];
    if (ids.length === atual.length && ids.every((i) => atual.includes(i))) return;
    setCampanha((c) => ({ ...c, matsKitTreinamento: ids }));
  }, [campanha?.kitComercial, campanha?.conteudosTreinamento]); // eslint-disable-line react-hooks/exhaustive-deps

  const setNested = (k, sub, v) => setCampanha((c) => ({ ...c, [k]: { ...(c[k] || {}), [sub]: v } }));

  const vis = useMemo(() => campanha ? camposVisiveis(campanha) : {}, [campanha]);
  const diag = useMemo(() => campanha ? diagnosticoCampanha(campanha, emp) : { pronta: false, bloqueios: [], recomendacoes: [] }, [campanha, emp]);

  // Guia de pendências: da revisão, leva campo a campo até não sobrar nenhuma.
  // Campos marcados como OPCIONAL no formulário não entram no guia de pendências:
  // aparecem na revisão como sugestão. O guia percorre só o que é obrigatório.
  const obrigatorias = useMemo(() => [...diag.bloqueios, ...diag.recomendacoes.filter((r) => !PENDENCIA_OPCIONAL.has(r.campo))], [diag]);
  const opcionais = useMemo(() => diag.recomendacoes.filter((r) => PENDENCIA_OPCIONAL.has(r.campo)), [diag]);
  const pendencias = useMemo(() => obrigatorias.filter((p) => destinoPendencia(p.campo)), [obrigatorias]);
  const [guiaPendencia, setGuiaPendencia] = useState(null);
  const ordemGuia = useRef([]);
  const irParaPendencia = (campo) => {
    const d = destinoPendencia(campo);
    if (!d) return;
    if (!guiaPendencia) ordemGuia.current = pendencias.map((p) => p.campo);
    if (d.aba) set("abaRemuneracaoAtiva", d.aba);
    setGuiaPendencia(campo);
    setPasso(d.passo);
    setTimeout(() => focarPendencia(d), 150);
  };
  // Segue a ordem da revisão, só para frente; acabou, volta à revisão.
  const seguinteNoGuia = () => {
    const abertas = new Set(pendencias.map((p) => p.campo));
    const ordem = ordemGuia.current;
    return ordem.slice(ordem.indexOf(guiaPendencia) + 1).find((c) => abertas.has(c)) || null;
  };
  const proximaPendencia = () => {
    const prox = seguinteNoGuia();
    if (prox) irParaPendencia(prox);
    else { setGuiaPendencia(null); setPasso(9); }
  };
  const voltarARevisao = () => { setGuiaPendencia(null); setPasso(9); };

  const secaoVisivel = useMemo(() => {
    if (!campanha) return {};
    return {
      dadosBasicos: true,
      modeloTrabalho: true,
      // A localização dos clientes não depende do modelo de trabalho, que só é
      // escolhido na etapa de profissionais.
      mercado: true,
      origemLeads: !!campanha.mercado,
      canais: !!campanha.origemLeads,
      materiais: !!(campanha.canais && campanha.canais.length > 0),
      estrutura: !!(campanha.canais && campanha.canais.length > 0),
    };
  }, [campanha]);

  const escolher = (chaveUI) => {
    const objUI = OBJETIVOS_UI[chaveUI];
    if (!objUI) return;
    const base = montarCampanha(objUI.objetivo, emp);
    if (!base) return;
    setCampanha({
      ...base,
      objetivoUI: chaveUI,
      estruturaComercial: tipoCampanha || "independente",
      modeloTrabalho: "",
      restricaoGeo: "nenhuma",
      origemLeads: "",
      mercado: "",
      distribuicaoLeads: "automatica",
      canais: [],
      nivelExperiencia: "indiferente",
      idiomasExigidos: [],
      disponibilidade: "flexivel",
      requisitosObrigatorios: [],
      requisitosDesejaveis: [],
      processoAdmissao: "manual",
      limiteProf: 0,
      visibilidade: "",
      temComissao: false,
      comissaoConfig: {},
      remuneracaoCumulativa: true,
      acoesAtivas: base.tarefas ? Object.keys(base.tarefas) : [],
      icpTipo: "",
      icpEstruturado: {},
      qualificacaoCriterios: [],
      reuniaoConfig: {},
      alcance: "nacional",
      paisesAceitos: [],
    });
    setExplicacao("");
    setPasso(2);
  };

  const adicionarTreinamento = () => set("treinamento", [...(campanha.treinamento || []), { id: `mod-${Date.now()}`, titulo: "", conteudo: "" }]);
  const atualizarTreinamento = (i, campo, valor) => set("treinamento", campanha.treinamento.map((item, idx) => idx === i ? { ...item, [campo]: valor } : item));
  const removerTreinamento = (i) => set("treinamento", campanha.treinamento.filter((_, idx) => idx !== i));

  const gerarTreinamentoComIA = async () => {
    if (!campanha) return;
    setGerandoTreinamento(true);
    const r = await api("/campaigns/treinamento", {
      modelo: modeloTreinamento,
      campanha: { titulo: campanha.titulo, objetivo: campanha.objetivo, descricao: campanha.descricao, publico: campanha.publico, regiao: campanha.regiao, funcao: campanha.funcao },
      empresa: { nome: emp.nome, produto: emp.produto, icp: emp.icp, ticket: emp.ticket },
    });
    setGerandoTreinamento(false);
    if (!r || r.error || !Array.isArray(r.modulos) || !r.modulos.length) { aviso(r?.error || "Não foi possível gerar o treinamento. Tente de novo."); return; }
    set("treinamento", r.modulos);
    aviso(`${r.modulos.length} módulo(s) de treinamento gerado(s).`);
  };

  const gerarICP = async () => {
    if (!campanha || gerandoICP) return;
    setGerandoICP(true);
    try {
      const r = await api("/campaigns/gerar-icp", {
        objetivo: campanha.objetivo, funcao: campanha.funcao,
        produto: campanha.produto || emp.produto || "", regiao: campanha.regiao || "",
        mercado: campanha.mercado || "", empresa: { nome: emp.nome, segmento: emp.segmento },
      });
      if (r && !r.error && r.icp) {
        set("publico", r.icp);
        if (r.icpEstruturado) set("icpEstruturado", r.icpEstruturado);
      }
    } catch (_) { /* silently fail */ }
    setGerandoICP(false);
  };

  const gerarDescricaoIA = async () => {
    if (!campanha || gerandoDescricao) return;
    setGerandoDescricao(true);
    try {
      const r = await api("/campaigns/gerar-descricao", {
        titulo: campanha.titulo, objetivo: campanha.objetivo, funcao: campanha.funcao,
      });
      if (r.descricao) set("descricao", r.descricao);
    } catch (e) { aviso("Não foi possível gerar a descrição."); }
    setGerandoDescricao(false);
  };

  // "Sugerir valores com IA" na remuneração: usa as atividades já escolhidas
  // na função aberta (ou sugere as da função, se não houver nenhuma) e
  // preenche os valores vazios a partir do ticket e das taxas do funil.
  const recomendarAtividades = async () => {
    if (!campanha || recomendandoAtividades) return;
    setRecomendandoAtividades(true);
    try {
      const isOp = campanha.estruturaComercial === "operacao";
      const funcoes = isOp ? (campanha.funcoesOperacao || []) : campanha.funcao ? [campanha.funcao] : [];
      const funcao = (isOp ? campanha.abaRemuneracaoAtiva : campanha.funcao) || funcoes[0] || "";
      const cfg = isOp ? (campanha[`config_${funcao}`] || {}) : campanha;
      let atividades = [...(cfg.acoesAtivas || [])];
      if (!atividades.length) {
        const r = await api("/campaigns/recomendar-atividades", {
          objetivo: campanha.objetivo, funcao, mercado: campanha.mercado || "", origemLeads: campanha.origemLeads || "",
          canais: campanha.canais || [], produto: campanha.produto || emp.produto || "",
        });
        atividades = (r && !r.error && Array.isArray(r.atividades) && r.atividades.map((a) => a.id)) || [];
        if (!atividades.length) atividades = [...(SUGESTOES_ACOES[funcao] || [])];
      }
      const ticket = (ticketLocal ? parseBRL(ticketLocal) : 0) || ticketDaCampanha(campanha, emp).valor;
      const taxas = TAXAS_POR_ORIGEM[campanha.origemLeads] || TAXAS_POR_ORIGEM.ambos;
      const sug = sugerirValoresAtividades({ ticket, atividades, pctFecha: taxas.pctFecha });
      const tarefas = { ...(cfg.tarefas || {}) };
      let preenchidos = 0;
      if (sug.disponivel) {
        for (const [id, v] of Object.entries(sug.valores)) { if (!(Number(tarefas[id]) > 0)) { tarefas[id] = v; preenchidos++; } }
      }
      if (isOp) set(`config_${funcao}`, { ...cfg, acoesAtivas: atividades, tarefas });
      else setCampanha((c) => ({ ...c, acoesAtivas: atividades, tarefas }));
      if (!sug.disponivel) aviso?.(sug.motivo);
      else if (preenchidos) aviso?.(`Valores sugeridos com base no ticket de ${money(sug.premissas.ticket)}, margem de 30% e fechamento de ${Math.round(sug.premissas.pctFecha * 100)}%. Confira e ajuste.`);
      else aviso?.("As atividades já têm valores. Zere um valor para receber a sugestão nele.");
    } catch (e) { aviso?.("Não foi possível sugerir os valores agora. Tente de novo."); }
    setRecomendandoAtividades(false);
  };

  const recomendarEvidencias = async (fgIndex) => {
    if (!campanha || recomendandoEvidencias) return;
    setRecomendandoEvidencias(true);
    try {
      const fg = (campanha.formasGanhoRascunho || [])[fgIndex];
      if (!fg) { setRecomendandoEvidencias(false); return; }
      const r = await api("/campaigns/recomendar-comprovacoes", {
        atividade: fg.nome, funcao: campanha.funcao || "",
        objetivo: campanha.objetivo || "", canais: campanha.canais || [],
      });
      if (r && !r.error && Array.isArray(r.evidencias)) {
        const ids = r.evidencias.map((e) => e.id).filter((id) => EVIDENCIAS_OPCOES.some((o) => o.id === id));
        if (ids.length) {
          const fgs = [...(campanha.formasGanhoRascunho || [])];
          fgs[fgIndex] = { ...fgs[fgIndex], evidencias: [...new Set([...(fgs[fgIndex].evidencias || []), ...ids])] };
          set("formasGanhoRascunho", fgs);
        }
        if (r.metodoAprovacao) {
          const fgs = [...(campanha.formasGanhoRascunho || [])];
          fgs[fgIndex] = { ...fgs[fgIndex], metodoAprovacao: r.metodoAprovacao };
          set("formasGanhoRascunho", fgs);
        }
      }
    } catch (_) { /* silently fail */ }
    setRecomendandoEvidencias(false);
  };

  const calcularSugestaoIA = () => {
    const plano = emp.assinatura || "free";
    const ticketBase = ticketLocal ? parseBRL(ticketLocal) : Number(String(emp.ticket || "").replace(/\D/g, "")) || 0;
    const ehVisita = precisaDePresencial(campanha);
    if (ehVisita) {
      const vpd = Number(campanha?.visitasPorDia) || 0;
      const resultado = sugerirValorVisita({ orcamento: Number(campanha?.orcamento) || 0, visitasPorDia: vpd, ticketMedio: ticketBase, plano });
      setSugestaoIA({ ...resultado, tipo: "visita" });
    } else {
      const resultado = sugerirValores({ ticketMedio: ticketBase, margem: 0.3, plano });
      setSugestaoIA({ ...resultado, tipo: "reuniao" });
    }
    setMostrarSugestao(true);
  };

  const aceitarSugestaoIA = () => {
    if (!sugestaoIA?.disponivel || !campanha) return;
    const novasTarefas = { ...campanha.tarefas };
    if (sugestaoIA.tipo === "visita") {
      if (novasTarefas.visita !== undefined) novasTarefas.visita = sugestaoIA.valorVisita.bruto;
      if (novasTarefas.venda !== undefined) novasTarefas.venda = sugestaoIA.comissaoVenda.bruto;
    } else {
      sugestaoIA.tarefas?.forEach((t) => { if (novasTarefas[t.tipo] !== undefined) novasTarefas[t.tipo] = t.bruto; });
    }
    set("tarefas", novasTarefas);
    setMostrarSugestao(false);
  };

  const toggleAcao = (id) => {
    const ativas = campanha.acoesAtivas || [];
    const novas = ativas.includes(id) ? ativas.filter((a) => a !== id) : [...ativas, id];
    set("acoesAtivas", novas);
    const tarefas = { ...(campanha.tarefas || {}) };
    if (!ativas.includes(id)) { tarefas[id] = tarefas[id] || 0; }
    else { delete tarefas[id]; }
    set("tarefas", tarefas);
  };

  // Persiste formas de ganho e materiais vinculados ao id do rascunho. Chamado
  // tanto ao finalizar quanto ao "Salvar e sair".
  // Materiais de apoio + kit comercial: todos chegam aos profissionais.
  // Os do kit que entram no treinamento obrigatório são obrigatórios.
  const vincularMateriais = async (id, c) => {
    const treinoObrigatorio = (c.modalidadeTreinamento || (c.exigeCertificacao ? "obrigatorio" : "")) === "obrigatorio";
    const noTreino = new Set(c.matsKitTreinamento || []);
    const vistos = new Set();
    const mats = [
      ...(c.materiaisVinculados || []),
      ...Object.entries(c.kitComercial || {}).flatMap(([cat, v]) => (v?.materiais || []).map((m) => ({
        ...m, categoria: m.categoria || cat,
        obrigatoriedade: treinoObrigatorio && noTreino.has(m.id) ? "obrigatorio" : "complementar",
      }))),
    ].filter((m) => m?.id && !vistos.has(m.id) && vistos.add(m.id));
    if (mats.length) {
      const payload2 = mats.map((m, i) => ({
        id: m.id, materialId: m.id, categoria: m.categoria || "outros",
        obrigatoriedade: m.obrigatoriedade || "complementar", ordem: i,
      }));
      await apiPut(`/campaigns/${id}/materiais`, { materiais: payload2 });
    }
  };

  const gravarRelacionamentos = async (id, c) => {
    const { formasGanhoRascunho } = c;
    if (formasGanhoRascunho?.length) {
      marcarEtapa("formas de ganho");
      for (const fg of formasGanhoRascunho) {
        if (fg.nome?.trim()) await api(`/campaigns/${id}/formas-ganho`, fg);
      }
    }
    marcarEtapa("materiais");
    await vincularMateriais(id, c);
    const leadIds = c.leadsSelecionados || [];
    if (leadIds.length) {
      marcarEtapa("leads");
      await apiPut(`/campaigns/${id}/leads`, { leadIds });
    }
    const listaIds = c.listasSelecionadas || [];
    if (listaIds.length) marcarEtapa("listas de contatos");
    for (const listaId of listaIds) {
      await api("/loja-leads/vincular", { listaId, campaignId: id, modo: "pontual" });
    }
  };

  // Garante que o registro DRAFT existe e está atualizado no banco. Reutiliza o
  // rascunho já criado pelo autosave — nunca cria uma campanha duplicada.
  const garantirRascunhoPersistido = async (c) => {
    const payload = montarPayloadRascunho(c);
    // Cria operação se necessário (apenas uma vez).
    if (c.estruturaComercial === "operacao" && c.nomeOperacao?.trim() && !c.operacaoId) {
      const opR = await api("/operacoes", { nome: c.nomeOperacao.trim() });
      if (opR?.id) payload.operacaoId = opR.id;
    }
    let id = rascunhoIdRef.current;
    if (id) {
      const r = await apiPatch(`/campaigns/${id}`, payload, { prazoMs: PRAZO_AUTOSAVE_MS });
      if (!r || r.error) return { error: r?.error || "Não foi possível salvar a campanha. Verifique a conexão e tente de novo." };
    } else {
      // Marca a criação em andamento para o autosave não criar um segundo registro.
      criandoRef.current = true;
      const r = await api("/campaigns", payload, { prazoMs: PRAZO_AUTOSAVE_MS });
      criandoRef.current = false;
      if (!r || r.error) return { error: r?.error || "Não foi possível criar a campanha. Verifique a conexão e tente de novo." };
      id = r.id;
      rascunhoIdRef.current = id;
      setRascunhoId(id);
    }
    return { id, operacaoId: payload.operacaoId };
  };

  // `alvo` permite salvar a campanha recém-montada pela Rico antes de o estado
  // do React refletir; `publicar` pede à lista que publique logo em seguida.
  // Publicar/salvar nunca pode ficar preso em "Publicando…": se uma requisição
  // falhar ou demorar demais, o botão volta e a empresa vê o motivo.
  const criar = async (alvo = campanha, opcoes = {}) => {
    // Clique duplo/nova tentativa enquanto a anterior roda não dispara outra.
    if (publicandoRef.current) return;
    publicandoRef.current = true;
    let limite;
    marcarEtapa("");
    try {
      await Promise.race([
        criarCampanha(alvo, opcoes),
        new Promise((_, rej) => { limite = setTimeout(() => rej(new Error("tempo")), 60000); }),
      ]);
    } catch (e) {
      console.error("[nova campanha] falha ao salvar/publicar", e);
      setSalvando(false);
      const onde = etapaSalvandoRef.current ? ` (parou em: ${etapaSalvandoRef.current})` : "";
      aviso(e?.message === "tempo"
        ? `O servidor demorou para responder${onde}. Sua campanha está salva como rascunho; tente publicar de novo.`
        : `Não foi possível concluir${onde}: ${e?.message || "erro inesperado"}. Tente de novo.`);
    } finally {
      clearTimeout(limite);
      marcarEtapa("");
      publicandoRef.current = false;
    }
  };
  const criarCampanha = async (alvo = campanha, { publicar = false } = {}) => {
    const campanha = alvo;
    if (!campanha?.titulo?.trim()) { if (publicar) setPasso(2); return aviso("Dê um título à campanha."); }
    setSalvando(true);
    if (debounceRef.current) clearTimeout(debounceRef.current);

    // Operação multi-função: cria uma campanha por função
    if (campanha.estruturaComercial === "operacao" && (campanha.funcoesOperacao || []).length >= 2) {
      const funcoes = campanha.funcoesOperacao;
      let operacaoId = campanha.operacaoId || campanha.operacaoExistente?.operacaoId;
      // Toda operação tem um operacaoId: é ele que junta as funções (card
      // único, reabrir a operação inteira) e impede criar a mesma função duas
      // vezes. Sem ele, publicar de novo criava outra campanha por função.
      if (!operacaoId) {
        const opR = await api("/operacoes", { nome: (campanha.nomeOperacao || "").trim() || tituloBaseOperacao(campanha.titulo) || "Operação" });
        if (opR?.id) operacaoId = opR.id;
        else { setSalvando(false); return aviso("Não foi possível criar a operação. Tente de novo."); }
      }
      // Operação já salva (edição): atualiza a campanha de cada função que já
      // existe e só cria as funções novas. O rascunho do autosave, se não for
      // de nenhuma função, vira a campanha da primeira função sem registro.
      const existentes = { ...(campanha.operacaoExistente?.porFuncao || {}) };
      for (const x of db?.campaigns || []) {
        if (x.operacaoId === operacaoId && x.funcao && !existentes[x.funcao] && !["cancelada", "encerrada"].includes(x.status)) existentes[x.funcao] = x.id;
      }
      if (rascunhoIdRef.current && !Object.values(existentes).includes(rascunhoIdRef.current)) {
        const livre = funcoes.find((f) => !existentes[f]);
        if (livre) existentes[livre] = rascunhoIdRef.current;
      }
      marcarEtapa("salvando as funções da operação");
      const idsCriados = [];
      const novos = new Set();
      const divisao = distribuirOperacao(campanha);
      for (let i = 0; i < funcoes.length; i++) {
        const fk = funcoes[i];
        const cfg = campanha[`config_${fk}`] || {};
        const fInfo = FUNCOES[fk];
        const payloadFunc = {
          ...montarPayloadRascunho(campanha),
          titulo: tituloFuncaoOperacao(campanha.titulo, fk),
          descricao: descricaoDaFuncao(campanha.descricao, fk),
          funcao: fk,
          operacaoId,
          vagas: divisao[fk]?.vagas || 1,
          nivelExperiencia: cfg.nivelExperiencia || campanha.nivelExperiencia,
          origemProfissionais: cfg.origemProfissionais || "rycs",
          processoAdmissao: cfg.processoAdmissao || campanha.processoAdmissao,
          acoesAtivas: cfg.acoesAtivas || [],
          tarefas: cfg.tarefas || {},
          remuneracaoCumulativa: cfg.remuneracaoCumulativa ?? true,
          prazoHoras: cfg.prazoHoras || 24,
          limitePorProfissional: cfg.limitePorProfissional || 10,
          orcamento: divisao[fk]?.orcamento || 0,
          ordemOperacao: i,
        };
        delete payloadFunc.operacaoExistente;
        marcarEtapa(`salvando a função ${fInfo?.nome || fk}`);
        const kb = Math.round(JSON.stringify(payloadFunc).length / 1024);
        const inicio = Date.now();
        let r = existentes[fk]
          ? await apiPatch(`/campaigns/${existentes[fk]}`, payloadFunc, { prazoMs: PRAZO_AUTOSAVE_MS })
          : await api("/campaigns", payloadFunc, { prazoMs: PRAZO_AUTOSAVE_MS });
        // O servidor já tem esta função na operação (nova tentativa): atualiza ela.
        if (r?.existenteId) {
          existentes[fk] = r.existenteId;
          r = await apiPatch(`/campaigns/${r.existenteId}`, payloadFunc, { prazoMs: PRAZO_AUTOSAVE_MS });
        }
        if (!r || r.error) {
          const seg = Math.round((Date.now() - inicio) / 1000);
          setSalvando(false);
          return aviso(`Não foi possível salvar a função ${fInfo?.nome || fk}: ${r?.error || (seg * 1000 >= PRAZO_AUTOSAVE_MS - 500 ? "sem resposta do servidor" : "falha de conexão")} (${seg}s, ${kb} KB). Tente de novo.`);
        }
        if (existentes[fk]) idsCriados.push(existentes[fk]);
        else { idsCriados.push(r.id); novos.add(r.id); }
      }
      // Vínculos entre campanhas consecutivas (só onde entrou campanha nova;
      // os que já existiam continuam valendo).
      for (let i = 0; i < idsCriados.length - 1; i++) {
        if (!novos.has(idsCriados[i]) && !novos.has(idsCriados[i + 1])) continue;
        await api("/vinculos-campanhas", {
          operacaoId,
          campanhaOrigemId: idsCriados[i],
          campanhaDestinoId: idsCriados[i + 1],
          eventoTransferencia: "tarefa_concluida",
          distribuicaoDestino: "equilibrada",
        });
      }
      // Materiais e kit valem para todas as funções da operação.
      marcarEtapa("materiais");
      for (const cid of idsCriados) await vincularMateriais(cid, campanha);
      // Vincula leads à primeira campanha
      const leadIds = campanha.leadsSelecionados || [];
      if (leadIds.length && idsCriados[0]) await apiPut(`/campaigns/${idsCriados[0]}/leads`, { leadIds });
      // Listas de leads (Loja/Listas) também entram na primeira função.
      if (idsCriados[0]) for (const listaId of campanha.listasSelecionadas || []) await api("/loja-leads/vincular", { listaId, campaignId: idsCriados[0], modo: "pontual" });
      if (!idsCriados.length) { aviso("Não foi possível salvar as funções da operação. Tente de novo."); return; }
      setSalvando(false);
      seqSalvoRef.current = ++seqRef.current;
      setEstadoSalvamento("salvo");
      removerArmazenado(chaveRascunho);
      aoCriar?.({ ...campanha, id: idsCriados[0], operacaoId, companyId: emp.id, status: "rascunho", criadoEm: campanha.criadoEm || Date.now(), campanhasOperacao: idsCriados }, { publicar });
      return;
    }

    marcarEtapa("salvando a campanha");
    const res = await garantirRascunhoPersistido(campanha);
    if (res.error) { setSalvando(false); if (publicar) setPasso(2); return aviso(res.error); }
    await gravarRelacionamentos(res.id, campanha);
    marcarEtapa("abrindo a publicação");
    setSalvando(false);
    seqSalvoRef.current = ++seqRef.current;
    setEstadoSalvamento("salvo");
    removerArmazenado(chaveRascunho);
    aoCriar?.({ ...campanha, id: res.id, companyId: emp.id, status: "rascunho", criadoEm: campanha.criadoEm || Date.now() }, { publicar });
  };

  // "Salvar e sair": conveniência. Persiste tudo e volta para a lista — mas sair
  // sem clicar aqui também preserva a campanha (o autosave já cuidou).
  const salvarESair = async () => {
    if (!campanha) { (aoSair || aoCancelar)?.(); return; }
    setSalvando(true);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    try {
      const res = await garantirRascunhoPersistido(campanha);
      if (res.error) { setSalvando(false); return aviso(res.error); }
      await gravarRelacionamentos(res.id, campanha);
    } catch (e) {
      console.error("[nova campanha] falha ao salvar", e);
      setSalvando(false);
      return aviso("Não foi possível salvar agora. Verifique a conexão e tente de novo.");
    }
    setSalvando(false);
    seqSalvoRef.current = ++seqRef.current;
    setEstadoSalvamento("salvo");
    removerArmazenado(chaveRascunho);
    aviso("Rascunho salvo.");
    (aoSair || aoCancelar)?.();
  };

  const objUI = campanha?.objetivoUI ? OBJETIVOS_UI[campanha.objetivoUI] : null;
  const objBase = campanha?.objetivoChave ? OBJETIVOS[campanha.objetivoChave] : null;
  const custo = campanha ? custoEstimado(campanha, campanha.limitePorProfissional || 10) : null;

  const MODELOS_TREINAMENTO = {
    rapido: { nome: "Treinamento rápido", descricao: "Visão geral + script + 3 objeções" },
    completo: { nome: "Treinamento completo", descricao: "Módulos detalhados: produto, ICP, objeções" },
    quiz: { nome: "Quiz + certificação", descricao: "Perguntas de múltipla escolha" },
    script: { nome: "Script operacional", descricao: "Roteiro passo a passo" },
  };

  return (
    <div className="vx-fade vx-campaign-wizard">
      {rascunhoSalvo.current && campanha && (
        <div className="vx-notice" style={{ marginBottom: 12, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span>Rascunho restaurado automaticamente{campanha.titulo ? `: "${campanha.titulo}"` : ""}.</span>
          <button className="vx-btn vx-btn-ghost vx-btn-sm" onClick={() => { removerArmazenado(chaveRascunho); rascunhoSalvo.current = null; setCampanha(null); setTipoCampanha(""); setPasso(0); }}>Descartar</button>
        </div>
      )}
      {/* Cabeçalho do rascunho: indicador de salvamento + salvar e sair */}
      {campanha && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 10, flexWrap: "wrap" }}>
          <IndicadorSalvamento estado={estadoSalvamento} onRetry={persistirRascunho} detalhe={detalheErroSalvar} />
          <button type="button" className="vx-btn vx-btn-ghost vx-btn-sm" disabled={salvando} onClick={salvarESair} style={{ whiteSpace: "nowrap" }}>
            <LogOut size={13} /> Salvar e sair
          </button>
        </div>
      )}
      {/* trilha dos passos (fora da conversa com o Rico) */}
      {!(iniciarComIA && passo === 1) && (
        <div className="vx-wizard-stepper">
          <div className="vx-ws-label">Etapa {passo + 1} de {PASSOS.length}</div>
          <nav ref={trilhaRef} className="vx-ws-steps vx-ws-nav" aria-label="Etapas da campanha">
            {PASSOS_CURTOS.map((nome, i) => {
              const estado = i === passo ? "active" : i <= passoMax ? "done" : "todo";
              const clicavel = i !== passo && (!!campanha || i <= passoMax); // com a campanha criada, pula para qualquer etapa
              return (
                <button key={nome} type="button" className="vx-ws-step" data-state={estado} disabled={!clicavel && i !== passo}
                  aria-current={i === passo ? "step" : undefined} title={PASSOS[i]}
                  onClick={() => { if (clicavel) setPasso(i); }}>
                  <span className="vx-ws-circle">{i < passoMax && i !== passo ? <Check size={14} /> : i + 1}</span>
                  <span className="vx-ws-title">{nome}</span>
                </button>
              );
            })}
          </nav>
        </div>
      )}

      {guiaPendencia && passo !== 9 && (() => {
        const atual = pendencias.find((p) => p.campo === guiaPendencia);
        const ordem = ordemGuia.current;
        const temProxima = !!seguinteNoGuia();
        return (
          <div role="region" aria-label="Pendências da campanha" className="vx-card"
            style={{ position: "sticky", top: 8, zIndex: 30, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "10px 14px", marginBottom: 16, borderColor: "var(--brand-100)", background: "var(--brand-50)" }}>
            {atual ? <AlertCircle size={16} color="var(--brand)" /> : <CheckCircle2 size={16} color="var(--brand)" />}
            <div style={{ flex: 1, minWidth: 180, fontSize: 13 }}>
              <b>{atual ? atual.msg : "Pendência resolvida"}</b>
              <div className="vx-mut" style={{ fontSize: 12 }}>Pendência {ordem.indexOf(guiaPendencia) + 1} de {ordem.length}{temProxima ? "" : " · última"}</div>
            </div>
            {temProxima && <button type="button" className="vx-btn vx-btn-ghost vx-btn-sm" style={{ minHeight: 44 }} onClick={voltarARevisao}>Voltar à revisão</button>}
            <button type="button" className="vx-btn vx-btn-primary vx-btn-sm" style={{ minHeight: 44 }} onClick={proximaPendencia}>
              {temProxima ? "Próxima pendência" : "Voltar à revisão"} <ArrowRight size={14} />
            </button>
          </div>
        );
      })()}

      {/* Gerar treinamento com IA — fora dos passos: o botão fica na etapa da campanha */}
      {modalTreinamentoIA && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.4)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
          onClick={(e) => { if (e.target === e.currentTarget) setModalTreinamentoIA(false); }}>
          <div style={{ background: "#fff", borderRadius: 12, width: "100%", maxWidth: 520, overflow: "hidden" }}>
            <div style={{ padding: "20px 24px 0" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                <h3 style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>Criar treinamento com IA</h3>
                <button className="vx-btn vx-btn-ghost vx-btn-sm" onClick={() => setModalTreinamentoIA(false)} style={{ padding: 3 }}><X size={18} /></button>
              </div>
              <p className="vx-mut" style={{ fontSize: 12.5, margin: "0 0 16px", lineHeight: 1.5 }}>Escolha o tipo de treinamento. A IA vai usar os dados da campanha e os materiais vinculados para gerar o conteúdo.</p>
            </div>
            <div style={{ padding: "0 24px 20px", display: "grid", gap: 8 }}>
              {Object.entries(MODELOS_TREINAMENTO).map(([k, m]) => (
                <button key={k} onClick={() => setModeloTreinamento(k)}
                  style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", border: `1px solid ${modeloTreinamento === k ? SEL.border : SEL.borderOff}`, borderRadius: 10, background: modeloTreinamento === k ? SEL.bg : SEL.bgOff, cursor: "pointer", textAlign: "left", width: "100%", transition: "border-color .15s, background .15s" }}>
                  <div style={{ width: 20, height: 20, borderRadius: "50%", border: `1.5px solid ${modeloTreinamento === k ? "var(--brand)" : "var(--border)"}`, background: modeloTreinamento === k ? "var(--brand)" : "transparent", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    {modeloTreinamento === k && <Check size={12} color="#fff" />}
                  </div>
                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 600 }}>{m.nome}</div>
                    <div className="vx-mut" style={{ fontSize: 12 }}>{m.descricao}</div>
                  </div>
                </button>
              ))}
            </div>
            <div style={{ padding: "14px 24px", borderTop: "1px solid var(--border)", display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button className="vx-btn vx-btn-sm" onClick={() => setModalTreinamentoIA(false)}>Cancelar</button>
              <button className="vx-btn vx-btn-sm vx-btn-primary" disabled={gerandoTreinamento} style={{ background: "var(--brand)", borderColor: "var(--brand)" }}
                onClick={async () => {
                  await gerarTreinamentoComIA();
                  setModalTreinamentoIA(false);
                }}>
                {gerandoTreinamento ? <><Loader size={13} /> Gerando...</> : <><Sparkles size={13} /> Gerar treinamento</>}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Biblioteca — fora dos blocos de passo para funcionar em qualquer etapa */}
      {modalBiblioteca && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.4)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
          onClick={(e) => { if (e.target === e.currentTarget) setModalBiblioteca(false); }}>
          <div style={{ background: "#fff", borderRadius: 12, width: "100%", maxWidth: 640, maxHeight: "85vh", display: "flex", flexDirection: "column", overflow: "hidden" }}>
            <div style={{ padding: "20px 24px 0", flexShrink: 0 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <h3 style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>Biblioteca de materiais</h3>
                <button className="vx-btn vx-btn-ghost vx-btn-sm" onClick={() => setModalBiblioteca(false)} style={{ padding: 3 }}><X size={18} /></button>
              </div>
              <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
                <div style={{ position: "relative", flex: 1 }}>
                  <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--muted)" }} />
                  <input className="vx-input" placeholder="Buscar por nome..." value={bibliotecaBusca} onChange={(e) => setBibliotecaBusca(e.target.value)} style={{ paddingLeft: 32, fontSize: 13, height: 36 }} />
                </div>
                <select className="vx-input" value={bibliotecaFiltro} onChange={(e) => setBibliotecaFiltro(e.target.value)} style={{ width: 140, fontSize: 12.5, height: 36 }}>
                  <option value="">Todos os tipos</option>
                  <option value="apresentacao">Apresentações</option>
                  <option value="documento">Documentos</option>
                  <option value="foto">Fotos</option>
                  <option value="video">Vídeos</option>
                  <option value="audio">Áudios</option>
                  <option value="link">Links</option>
                </select>
              </div>
            </div>
            <div style={{ flex: 1, overflowY: "auto", padding: "0 24px" }}>
              {carregandoBiblioteca ? (
                <div style={{ textAlign: "center", padding: 40, color: "var(--muted)" }}><Loader size={20} style={{ animation: "spin 1s linear infinite" }} /><div style={{ marginTop: 8, fontSize: 13 }}>Carregando materiais...</div></div>
              ) : (() => {
                const filtrados = bibliotecaMateriais.filter((m) => {
                  if (bibliotecaFiltro && m.categoria !== bibliotecaFiltro) return false;
                  if (bibliotecaBusca && !m.nome.toLowerCase().includes(bibliotecaBusca.toLowerCase())) return false;
                  return true;
                });
                return filtrados.length === 0 ? (
                  <div style={{ textAlign: "center", padding: 40, color: "var(--muted)", fontSize: 13 }}>Nenhum material encontrado na biblioteca.</div>
                ) : (
                  <div style={{ display: "grid", gap: 4 }}>
                    {filtrados.map((mat) => {
                      const sel = bibliotecaSel.includes(mat.id);
                      const IconeMat = mat.categoria === "video" ? Video : mat.categoria === "audio" ? Music : mat.categoria === "foto" ? Image : mat.categoria === "apresentacao" ? Presentation : mat.categoria === "link" ? Link2 : FileText;
                      return (
                        <button key={mat.id} onClick={() => setBibliotecaSel((prev) => sel ? prev.filter((x) => x !== mat.id) : [...prev, mat.id])}
                          style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", border: `1px solid ${sel ? SEL.border : SEL.borderOff}`, borderRadius: 8, background: sel ? SEL.bg : SEL.bgOff, cursor: "pointer", width: "100%", textAlign: "left", transition: "border-color .15s, background .15s" }}>
                          <div style={{ width: 20, height: 20, borderRadius: 4, border: `1.5px solid ${sel ? "var(--brand)" : "var(--border)"}`, background: sel ? "var(--brand)" : "transparent", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                            {sel && <Check size={12} color="#fff" />}
                          </div>
                          <div style={{ width: 32, height: 32, borderRadius: 6, background: "var(--surface-2)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                            <IconeMat size={16} color={sel ? "var(--brand)" : "var(--muted)"} />
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 13, fontWeight: sel ? 600 : 400, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{mat.nome}</div>
                            <div className="vx-mut" style={{ fontSize: 11 }}>{mat.categoria}{mat.tamanho ? ` · ${(mat.tamanho / 1024).toFixed(0)} KB` : ""}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
            <div style={{ padding: "14px 24px", borderTop: "1px solid var(--border)", display: "flex", justifyContent: "space-between", alignItems: "center", flexShrink: 0 }}>
              <span className="vx-mut" style={{ fontSize: 13 }}>{bibliotecaSel.length} material(is) selecionado(s)</span>
              <div style={{ display: "flex", gap: 8 }}>
                <button className="vx-btn vx-btn-sm" onClick={() => setModalBiblioteca(false)}>Cancelar</button>
                <button className="vx-btn vx-btn-sm vx-btn-primary" disabled={!bibliotecaSel.length} style={{ background: "var(--brand)", borderColor: "var(--brand)" }}
                  onClick={() => {
                    if (kitBibliotecaCat) {
                      const kit = campanha.kitComercial || {};
                      const catMats = (kit[kitBibliotecaCat]?.materiais || []);
                      const existentes = new Set(catMats.map((m) => m.id));
                      const novos = bibliotecaSel.filter((id) => !existentes.has(id)).map((id) => {
                        const mat = bibliotecaMateriais.find((m) => m.id === id);
                        return mat ? { id: mat.id, nome: mat.nome, categoria: mat.categoria, mimetype: mat.mimetype, tamanho: mat.tamanho, origem: "biblioteca" } : null;
                      }).filter(Boolean);
                      set("kitComercial", { ...kit, [kitBibliotecaCat]: { ...(kit[kitBibliotecaCat] || {}), materiais: [...catMats, ...novos] } });
                      setKitBibliotecaCat(null);
                    } else {
                      const existentes = new Set((campanha.materiaisVinculados || []).map((m) => m.id));
                      const novos = bibliotecaSel.filter((id) => !existentes.has(id)).map((id) => {
                        const mat = bibliotecaMateriais.find((m) => m.id === id);
                        return mat ? { id: mat.id, nome: mat.nome, categoria: mat.categoria, mimetype: mat.mimetype, tamanho: mat.tamanho, origem: "biblioteca", obrigatoriedade: "complementar" } : null;
                      }).filter(Boolean);
                      set("materiaisVinculados", [...(campanha.materiaisVinculados || []), ...novos]);
                    }
                    setModalBiblioteca(false);
                  }}>
                  <Check size={13} /> Vincular materiais selecionados
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════ PASSO 0: TIPO DE CAMPANHA ═══════════════════════ */}
      {passo === 0 && (
        <>
          <h2 className="vx-disp" style={{ fontSize: 22, margin: "0 0 8px" }}>Tipo de campanha</h2>
          <p className="vx-mut" style={{ marginTop: 0, marginBottom: 16, fontSize: 13 }}>Como você deseja organizar sua operação comercial?</p>

          <div className="vx-card" style={{ padding: 18, marginTop: 0 }}>
            <div style={{ marginBottom: 12 }}>
              <b style={{ color: "var(--brand)" }}>Selecione o tipo de campanha</b><Tag obrigatorio={true} />
            </div>
            <div style={{ display: "grid", gap: 8 }}>
              <CardOption selected={tipoCampanha === "independente"} onClick={() => { setTipoCampanha("independente"); setPasso(1); }} icon={Target} title="Campanha com uma única função" subtitle="Um ou vários profissionais exercendo a mesma função." />
              <CardOption selected={tipoCampanha === "operacao"} onClick={() => { setTipoCampanha("operacao"); setPasso(1); }} icon={Shuffle} title="Campanha com diferentes profissionais" subtitle="Profissionais com funções diferentes trabalhando juntos na mesma campanha." />
              <CardOption selected={tipoCampanha === "vinculada"} onClick={() => { setTipoCampanha("vinculada"); setPasso(1); }} icon={Workflow} title="Conectar com outra campanha" subtitle="Conecte esta campanha a uma operação comercial existente." />
            </div>
          </div>

          <div style={{ display: "flex", gap: 9, marginTop: 16 }}>
            <button className="vx-btn vx-btn-ghost vx-btn-sm" style={{ minHeight: 44 }} onClick={aoCancelar}>Cancelar</button>
          </div>
        </>
      )}

      {/* ═══════════════════════ PASSO 1: OBJETIVO ═══════════════════════ */}
      {passo === 1 && (
        <>
          <h2 className="vx-disp" style={{ fontSize: 22, margin: "0 0 8px" }}>O que você quer que aconteça?</h2>
          <p className="vx-mut" style={{ marginTop: 0, marginBottom: 16, fontSize: 13 }}>
            {iniciarComIA
              ? `Converse com a ${nome}: ela pergunta só o essencial, monta a campanha completa e publica quando você autorizar.`
              : "Escolha o resultado que você espera. A gente cuida do resto."}
          </p>

          {iniciarComIA && (
            <div className="vx-card" style={{ padding: 20, marginTop: 4, borderColor: "var(--brand-200, var(--brand-100))", background: "linear-gradient(135deg, var(--brand-50) 0%, var(--indigo-50, var(--brand-50)) 100%)", borderWidth: 1.5 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 14 }}>
                <b style={{ fontSize: 15 }}>{nome}</b>
                <span className="vx-badge vx-badge-brand" style={{ fontSize: 11 }}>IA · Recomendado</span>
              </div>
              <ConversaJarvas emp={emp} db={db} up={up} aviso={aviso} irParaPlano={irParaPlano}
                onAcompanhar={(c) => aoCriar?.(c, { publicada: true })} onRascunho={(c) => aoCriar?.(c)} />
            </div>
          )}

          {!iniciarComIA && (
            <div className="vx-objective-grid">
              {ORDEM_OBJETIVOS_UI.map((k) => {
                const o = OBJETIVOS_UI[k];
                const Icone = ICONES_OBJETIVO_UI[k] || Target;
                return (
                  <button key={k} className="vx-card vx-objective-card" onClick={() => escolher(k)}>
                    <span className="vx-objective-icon"><Icone size={19} /></span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <b style={{ fontSize: 15 }}>{o.nome}</b>
                      </div>
                      <div style={{ fontSize: 13, color: "var(--text-2)", marginTop: 4 }}>{o.descricao}</div>
                    </div>
                    <ArrowRight size={16} className="vx-objective-arrow" />
                  </button>
                );
              })}
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: 14 }}>
            <button className="vx-btn" onClick={() => setPasso(0)}><ArrowLeft size={14} /> Voltar</button>
            <button className="vx-btn vx-btn-ghost vx-btn-sm" style={{ minHeight: 44 }} onClick={aoCancelar}>Cancelar</button>
          </div>
        </>
      )}

      {/* ═══════════════════════ PASSO 2: ESTRUTURA ═══════════════════════ */}
      {passo === 2 && campanha && (
        <>
          {/* Dados básicos */}
          <>
          <h2 className="vx-disp" style={{ fontSize: 22, margin: "0 0 8px" }}>Sobre a campanha</h2>
          <p className="vx-mut" style={{ marginTop: 0, marginBottom: 16, fontSize: 13 }}>Defina as informações gerais da sua campanha.</p>
          <div className="vx-card" style={{ padding: 18, marginTop: 0 }}>
            <label data-pendencia="titulo"><div className="vx-label">Como você quer chamar esta campanha? <Tag obrigatorio={true} /></div>
              <input className="vx-input" value={campanha.titulo} onChange={(e) => set("titulo", e.target.value)} /></label>
            <div style={{ marginTop: 12 }} data-pendencia="descricao">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
                <div className="vx-label" style={{ margin: 0 }}>Descreva o que o profissional vai fazer <Tag obrigatorio={false} /></div>
                <button className="vx-btn vx-btn-sm" style={{ gap: 5, fontSize: 11.5 }} disabled={gerandoDescricao} onClick={gerarDescricaoIA}>
                  {gerandoDescricao ? <><Loader size={12} style={{ animation: "spin 1s linear infinite" }} /> Gerando…</> : <><Sparkles size={12} /> Gerar com IA</>}
                </button>
              </div>
              <textarea className="vx-input" style={{ minHeight: 62 }} value={campanha.descricao || ""}
                onChange={(e) => set("descricao", e.target.value)}
                placeholder="Ex.: Ligar para donos de restaurante e agendar uma demonstração do sistema." />
            </div>
            <div style={{ marginTop: 12 }} data-pendencia="publico">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
                <div className="vx-label" style={{ margin: 0 }}>Descreva o público que o profissional precisa abordar <Tag obrigatorio={false} /></div>
                <button className="vx-btn vx-btn-sm" style={{ gap: 5, fontSize: 11.5 }} disabled={gerandoICP} onClick={gerarICP}>
                  {gerandoICP ? <><Loader size={12} style={{ animation: "spin 1s linear infinite" }} /> Gerando…</> : <><Sparkles size={12} /> Gerar com IA</>}
                </button>
              </div>
              <textarea className="vx-input" style={{ minHeight: 62 }} value={campanha.publico || ""}
                onChange={(e) => set("publico", e.target.value)}
                placeholder="Ex.: Donos de restaurante com mais de 10 mesas no interior de SP." />
            </div>
          </div>
          </>
          {/* Kit comercial da campanha */}
          {(() => {
            const kit = campanha.kitComercial || {};
            const catPreenchidas = KIT_CATS.filter((c) => (kit[c.key]?.materiais || []).length > 0).length;
            const pct = Math.round(catPreenchidas / 5 * 100);
            const setKitMat = (catKey, mats) => set("kitComercial", { ...kit, [catKey]: { ...(kit[catKey] || {}), materiais: mats } });
            const removeKitMat = (catKey, idx) => setKitMat(catKey, (kit[catKey]?.materiais || []).filter((_, i) => i !== idx));
            return (
              <>
                <h2 style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)", margin: "28px 0 5px" }}>Kit comercial da campanha</h2>
                <p className="vx-mut" style={{ marginTop: 0, marginBottom: 12, fontSize: 13 }}>Forneça aos profissionais tudo o que eles precisam para vender.</p>
                <div style={{ height: 6, borderRadius: 3, background: "var(--border)", overflow: "hidden", marginBottom: 12 }}>
                  <div style={{ height: "100%", width: `${pct}%`, background: "var(--brand)", borderRadius: 3, transition: "width .3s" }} />
                </div>
                {KIT_CATS.map((cat) => {
                  const { Icon } = cat;
                  const mats = kit[cat.key]?.materiais || [];
                  const filled = mats.length > 0;
                  const aberta = kitCatAberta === cat.key;
                  return (
                    <div key={cat.key} className="vx-card" style={{ padding: 0, marginBottom: 8, overflow: "hidden" }}>
                      <button
                        style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", width: "100%", background: "none", border: "none", cursor: "pointer", textAlign: "left" }}
                        onClick={() => setKitCatAberta(aberta ? null : cat.key)}
                      >
                        <div style={{ width: 36, height: 36, borderRadius: 10, background: filled ? "var(--brand-50)" : "var(--surface-2)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                          <Icon size={18} color={filled ? "var(--brand)" : "var(--muted)"} />
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13.5, fontWeight: 600, color: "var(--ink)" }}>{cat.label}</div>
                          <div className="vx-mut" style={{ fontSize: 12, lineHeight: 1.4 }}>{cat.desc}</div>
                        </div>
                        <div style={{ flexShrink: 0, display: "flex", alignItems: "center", gap: 8 }}>
                          {filled ? (
                            <div style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, color: "#16A34A", fontWeight: 600 }}>
                              <CheckCircle2 size={15} color="#16A34A" /> {mats.length} arquivo{mats.length > 1 ? "s" : ""}
                            </div>
                          ) : (
                            <span className="vx-mut" style={{ fontSize: 11.5 }}>Vazio</span>
                          )}
                          {aberta ? <ChevronUp size={16} color="var(--muted)" /> : <ChevronDown size={16} color="var(--muted)" />}
                        </div>
                      </button>
                      {aberta && (
                        <div style={{ borderTop: "1px solid var(--border)", padding: "12px 16px" }}>
                          {mats.length > 0 && (
                            <div style={{ marginBottom: 10 }}>
                              {mats.map((mat, idx) => {
                                const IconeMat = mat.mimetype?.startsWith("video/") ? Video : mat.mimetype?.startsWith("audio/") ? Music : mat.mimetype?.includes("spreadsheet") || mat.mimetype?.includes("excel") ? FileSpreadsheet : mat.mimetype?.includes("presentation") || mat.mimetype?.includes("powerpoint") ? Presentation : mat.mimetype?.includes("image") ? Image : mat.categoria === "link" ? Link2 : FileText;
                                return (
                                  <div key={mat.id || idx} style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 10px", background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8, marginBottom: 5, fontSize: 12.5 }}>
                                    <IconeMat size={14} color="var(--muted)" />
                                    <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: 500 }}>{mat.nome}</span>
                                    <span className="vx-mut" style={{ fontSize: 11 }}>{mat.tamanho ? `${(mat.tamanho / 1024).toFixed(0)} KB` : mat.origem === "biblioteca" ? "Biblioteca" : ""}</span>
                                    <button className="vx-btn vx-btn-ghost vx-btn-sm" onClick={(e) => { e.stopPropagation(); removeKitMat(cat.key, idx); }} style={{ padding: 2 }}><X size={13} /></button>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                            <button className="vx-btn vx-btn-sm" style={{ gap: 5 }}
                              onClick={() => { setKitUploadCat(cat.key); kitUploadRef.current?.click(); }}>
                              <CloudUpload size={13} /> Enviar arquivo
                            </button>
                            <button className="vx-btn vx-btn-sm" style={{ gap: 5 }}
                              onClick={async () => {
                                setKitBibliotecaCat(cat.key);
                                setModalBiblioteca(true);
                                setCarregandoBiblioteca(true);
                                setBibliotecaSel([]);
                                const r = await api("/materiais");
                                if (r?.materiais) setBibliotecaMateriais(r.materiais);
                                setCarregandoBiblioteca(false);
                              }}>
                              <Library size={13} /> Buscar na biblioteca
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
                <input ref={kitUploadRef} type="file" multiple hidden
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.jpg,.jpeg,.png,.webp,.mp4,.mov,.mp3,.wav,.m4a,.txt,.key"
                  onChange={async (e) => {
                    const catKey = kitUploadCat;
                    if (!catKey) return;
                    const files = [...e.target.files];
                    e.target.value = "";
                    if (!files.length) return;
                    setKitUploadEnviando(true);
                    const catKit = campanha.kitComercial || {};
                    const mats = [...(catKit[catKey]?.materiais || [])];
                    for (const f of files) {
                      try {
                        const r = await new Promise((resolve, reject) => {
                          const xhr = new XMLHttpRequest();
                          xhr.open("POST", `${API_URL}/api/materiais/upload`);
                          xhr.withCredentials = true;
                          xhr.setRequestHeader("Content-Type", f.type || "application/octet-stream");
                          xhr.setRequestHeader("X-Arquivo-Nome", encodeURIComponent(f.name));
                          xhr.onload = () => { try { const res = JSON.parse(xhr.responseText); if (res.error) reject(new Error(res.error)); else resolve(res); } catch { reject(new Error("Erro no envio")); } };
                          xhr.onerror = () => reject(new Error("Falha na conexão"));
                          xhr.send(f);
                        });
                        mats.push({ id: r.id, nome: r.nome, categoria: r.categoria, mimetype: r.mimetype, tamanho: r.tamanho, origem: "upload" });
                      } catch {}
                    }
                    set("kitComercial", { ...catKit, [catKey]: { ...(catKit[catKey] || {}), materiais: mats } });
                    setKitUploadEnviando(false);
                  }}
                />
                {kitUploadEnviando && <p className="vx-mut" style={{ fontSize: 12, margin: "8px 0 0" }}><Loader size={12} style={{ animation: "spin 1s linear infinite", verticalAlign: "middle" }} /> Enviando arquivos…</p>}

              </>
            );
          })()}
          {/* ── Treinamento e capacitação ── */}
          {(() => {
            const mod = campanha.modalidadeTreinamento || "";
            const conts = campanha.conteudosTreinamento || [];
            const val = campanha.validacaoTreinamento || "conclusao";
            const matKit = campanha.kitComercial || {};
            const todosMatKit = Object.values(matKit).flatMap((cat) => cat.materiais || []);
            const toggleCont = (id) => {
              const novo = conts.includes(id) ? conts.filter((c) => c !== id) : [...conts, id];
              set("conteudosTreinamento", novo);
              if (id === "kit" && !novo.includes("kit")) set("matsKitTreinamento", []);
            };
            const MODS = [
              { id: "sem", Icon: Zap, label: "Sem treinamento", desc: "O profissional poderá iniciar as atividades após sua aprovação." },
              { id: "recomendado", Icon: BookOpen, label: "Treinamento recomendado", desc: "Disponibilize conteúdos para capacitação, sem bloquear as atividades." },
              { id: "obrigatorio", Icon: GraduationCap, label: "Treinamento obrigatório", desc: "O profissional deverá concluir o treinamento antes de começar a trabalhar." },
            ];
            const CONTS = [
              { id: "kit", Icon: Briefcase, label: "Materiais da campanha", desc: "Utilize os conteúdos do kit comercial." },
              { id: "academy", Icon: GraduationCap, label: "Treinamentos da Academy", desc: "Selecione treinamentos já cadastrados." },
              { id: "proprio", Icon: Video, label: "Treinamento próprio", desc: "Adicione vídeos, documentos e orientações." },
              { id: "ia", Icon: Sparkles, label: "Treinamento com IA", desc: "Crie uma capacitação personalizada." },
            ];
            const VALS = [
              { id: "conclusao", label: "Conclusão dos conteúdos", desc: "O profissional deverá concluir os materiais disponibilizados." },
              { id: "teste", label: "Teste de conhecimento", desc: "O profissional deverá responder a um questionário." },
              { id: "avaliacao", label: "Avaliação pela empresa", desc: "A empresa deverá validar a preparação do profissional." },
            ];
            return (
              <>
                <h2 data-pendencia="treinamento" style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)", margin: "28px 0 5px" }}>Treinamento e capacitação</h2>
                <p className="vx-mut" style={{ marginTop: 0, marginBottom: 12, fontSize: 13 }}>Defina como os profissionais serão preparados para atuar na sua campanha.</p>
                <div className="vx-card" style={{ padding: 18 }}>
                  {/* Modalidade */}
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {MODS.map(({ id, Icon, label, desc }) => {
                      const sel = mod === id;
                      return (
                        <button key={id} type="button"
                          onClick={() => { set("modalidadeTreinamento", id); set("exigeCertificacao", id === "obrigatorio"); if (id === "sem") { set("conteudosTreinamento", []); set("validacaoTreinamento", "conclusao"); } }}
                          style={{ display: "flex", alignItems: "center", gap: 14, padding: "14px 16px", borderRadius: 10, border: `1px solid ${sel ? "var(--brand)" : "var(--border)"}`, background: sel ? "var(--brand-50,#EFF6FF)" : "var(--surface)", cursor: "pointer", textAlign: "left", transition: "border-color .15s,background .15s" }}>
                          <div style={{ width: 36, height: 36, borderRadius: 9, background: sel ? "var(--brand)" : "var(--brand-50,#EFF6FF)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                            <Icon size={18} color={sel ? "#fff" : "var(--brand)"} />
                          </div>
                          <div style={{ flex: 1 }}>
                            <div style={{ fontSize: 14, fontWeight: 700, color: sel ? "var(--brand)" : "var(--text)", marginBottom: 2 }}>{label}</div>
                            <div className="vx-mut" style={{ fontSize: 12.5, lineHeight: 1.4 }}>{desc}</div>
                          </div>
                          <div style={{ width: 20, height: 20, borderRadius: "50%", border: `2px solid ${sel ? "var(--brand)" : "var(--border)"}`, background: sel ? "var(--brand)" : "transparent", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                            {sel && <Check size={12} color="#fff" />}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Configuração — só quando tem treinamento */}
                  {mod !== "sem" && (
                    <>
                      <div style={{ height: 1, background: "var(--border)", margin: "18px 0" }} />
                      <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>Como será o treinamento?</div>
                      <p className="vx-mut" style={{ fontSize: 12.5, margin: "0 0 12px", lineHeight: 1.5 }}>Selecione os conteúdos que deseja disponibilizar.</p>

                      {/* Grid 2×2 conteúdos */}
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                        {CONTS.map(({ id, Icon, label, desc }) => {
                          const sel = conts.includes(id);
                          return (
                            <button key={id} type="button" onClick={() => toggleCont(id)}
                              style={{ display: "flex", flexDirection: "column", padding: 14, borderRadius: 10, border: `1px solid ${sel ? "var(--brand)" : "var(--border)"}`, background: sel ? "var(--brand-50,#EFF6FF)" : "var(--surface)", cursor: "pointer", textAlign: "left", transition: "border-color .15s,background .15s" }}>
                              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
                                <div style={{ width: 32, height: 32, borderRadius: 8, background: sel ? "var(--brand)" : "var(--brand-50,#EFF6FF)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                                  <Icon size={15} color={sel ? "#fff" : "var(--brand)"} />
                                </div>
                                <div style={{ width: 18, height: 18, borderRadius: "50%", border: `2px solid ${sel ? "var(--brand)" : "var(--border)"}`, background: sel ? "var(--brand)" : "transparent", display: "flex", alignItems: "center", justifyContent: "center" }}>
                                  {sel && <Check size={10} color="#fff" />}
                                </div>
                              </div>
                              <div style={{ fontSize: 13, fontWeight: 700, color: sel ? "var(--brand)" : "var(--text)", marginBottom: 3 }}>{label}</div>
                              <div className="vx-mut" style={{ fontSize: 11.5, lineHeight: 1.4 }}>{desc}</div>
                            </button>
                          );
                        })}
                      </div>

                      {/* Materiais do kit */}
                      {conts.includes("kit") && (
                        <div style={{ marginTop: 14, padding: 14, background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
                            <Briefcase size={16} color="var(--brand)" />
                            <span style={{ fontSize: 13.5, fontWeight: 700 }}>Kit comercial vinculado</span>
                          </div>
                          {todosMatKit.length === 0 ? (
                            <p className="vx-mut" style={{ fontSize: 12.5, margin: 0 }}>Nenhum material no kit comercial ainda. Adicione materiais na seção acima.</p>
                          ) : (
                            <>
                              <p className="vx-mut" style={{ fontSize: 12.5, margin: "0 0 8px" }}>
                                {todosMatKit.length === 1 ? "O material do kit comercial entra no treinamento." : `Os ${todosMatKit.length} materiais do kit comercial entram no treinamento.`}
                              </p>
                              <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                                {todosMatKit.map((m) => (
                                  <div key={m.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "4px 8px" }}>
                                    <FileText size={13} color="var(--muted)" style={{ flexShrink: 0 }} />
                                    <span style={{ fontSize: 13, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.nome}</span>
                                  </div>
                                ))}
                              </div>
                            </>
                          )}
                        </div>
                      )}

                      {/* Academy */}
                      {conts.includes("academy") && (
                        <div style={{ marginTop: 14, padding: 14, background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
                            <GraduationCap size={16} color="var(--brand)" />
                            <span style={{ fontSize: 13.5, fontWeight: 700 }}>Treinamentos da Academy</span>
                          </div>
                          {(campanha.academySelecionados || []).length > 0 && (
                            <div style={{ display: "flex", flexDirection: "column", gap: 5, marginBottom: 10 }}>
                              {(campanha.academySelecionados || []).map((t) => (
                                <div key={t.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 10px", background: "var(--brand-50,#EFF6FF)", border: "1px solid var(--brand-100,#DBEAFE)", borderRadius: 7 }}>
                                  <BookOpen size={13} color="var(--brand)" />
                                  <span style={{ fontSize: 13, flex: 1 }}>{t.titulo || t.nome || "Treinamento"}</span>
                                  <button className="vx-btn vx-btn-ghost vx-btn-sm" style={{ padding: 2 }} onClick={() => set("academySelecionados", (campanha.academySelecionados || []).filter((x) => x.id !== t.id))}><X size={13} /></button>
                                </div>
                              ))}
                            </div>
                          )}
                          <button type="button" className="vx-btn vx-btn-sm" style={{ gap: 6 }}
                            onClick={async () => {
                              setModalAcademyTreinamento(true);
                              setAcademySel((campanha.academySelecionados || []).map((t) => t.id));
                              setAcademyBusca("");
                              if (academyTreinamentos.length === 0) {
                                setCarregandoAcademy(true);
                                const r = await api("/academy/cursos");
                                if (r?.cursos) setAcademyTreinamentos(r.cursos);
                                setCarregandoAcademy(false);
                              }
                            }}>
                            <GraduationCap size={13} /> Selecionar treinamentos
                          </button>
                        </div>
                      )}

                      {/* Treinamento próprio */}
                      {conts.includes("proprio") && (
                        <div style={{ marginTop: 14, padding: 14, background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
                            <Video size={16} color="var(--brand)" />
                            <span style={{ fontSize: 13.5, fontWeight: 700 }}>Treinamento próprio</span>
                          </div>
                          {(campanha.treinamento || []).length > 0 && (
                            <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 10 }}>
                              {(campanha.treinamento || []).map((m, idx) => (
                                <div key={m.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", background: "var(--surface-raised,var(--surface))", border: "1px solid var(--border)", borderRadius: 7 }}>
                                  <FileText size={13} color="var(--muted)" style={{ flexShrink: 0 }} />
                                  <input className="vx-input" placeholder="Título do módulo" value={m.titulo}
                                    onChange={(e) => atualizarTreinamento(idx, "titulo", e.target.value)}
                                    style={{ flex: 1, fontSize: 12.5, height: 28, padding: "0 8px" }} />
                                  <input className="vx-input" placeholder="Conteúdo ou URL" value={m.conteudo}
                                    onChange={(e) => atualizarTreinamento(idx, "conteudo", e.target.value)}
                                    style={{ flex: 2, fontSize: 12.5, height: 28, padding: "0 8px" }} />
                                  <button className="vx-btn vx-btn-ghost vx-btn-sm" style={{ padding: 2 }} onClick={() => removerTreinamento(idx)}><Trash2 size={13} /></button>
                                </div>
                              ))}
                            </div>
                          )}
                          <div style={{ border: "1.5px dashed var(--border)", borderRadius: 10, padding: "20px 14px", textAlign: "center", cursor: "pointer", background: "var(--surface)" }}
                            onClick={() => adicionarTreinamento()}>
                            <Upload size={20} color="var(--muted)" style={{ marginBottom: 6 }} />
                            <div style={{ fontSize: 13, fontWeight: 600 }}>Adicionar módulo de treinamento</div>
                            <div className="vx-mut" style={{ fontSize: 11.5, marginTop: 2 }}>Vídeos, documentos, links e orientações escritas</div>
                          </div>
                        </div>
                      )}

                      {/* Treinamento com IA */}
                      {conts.includes("ia") && (
                        <div style={{ marginTop: 14, padding: 14, background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 8 }}>
                            <div style={{ width: 36, height: 36, borderRadius: 9, background: "var(--brand-50,#EFF6FF)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                              <Sparkles size={18} color="var(--brand)" />
                            </div>
                            <div>
                              <div style={{ fontSize: 13.5, fontWeight: 700 }}>Gerar treinamento personalizado</div>
                              <div className="vx-mut" style={{ fontSize: 12, lineHeight: 1.4 }}>A IA usará as informações da empresa e os materiais da campanha para criar os módulos.</div>
                            </div>
                          </div>
                          <button type="button" className="vx-btn vx-btn-sm" style={{ gap: 6, background: "var(--brand)", borderColor: "var(--brand)", color: "#fff" }}
                            onClick={() => setModalTreinamentoIA(true)}>
                            <Sparkles size={13} /> Gerar treinamento com IA
                          </button>
                          {(campanha.treinamento || []).length > 0 && (
                            <div className="vx-mut" style={{ fontSize: 12, marginTop: 6 }}>{(campanha.treinamento || []).length} módulo(s) gerado(s) — edite em "Treinamento próprio"</div>
                          )}
                        </div>
                      )}

                      {/* Validação — só quando tem conteúdo */}
                      {conts.length > 0 && (
                        <>
                          <div style={{ height: 1, background: "var(--border)", margin: "18px 0" }} />
                          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>Como validar o aprendizado?</div>
                          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 10 }}>
                            {VALS.map(({ id, label, desc }) => {
                              const sel = val === id;
                              return (
                                <button key={id} type="button" onClick={() => set("validacaoTreinamento", id)}
                                  style={{ display: "flex", alignItems: "center", gap: 14, padding: "12px 14px", borderRadius: 10, border: `1px solid ${sel ? "var(--brand)" : "var(--border)"}`, background: sel ? "var(--brand-50,#EFF6FF)" : "var(--surface)", cursor: "pointer", textAlign: "left", transition: "border-color .15s,background .15s" }}>
                                  <div style={{ flex: 1 }}>
                                    <div style={{ fontSize: 13.5, fontWeight: 700, color: sel ? "var(--brand)" : "var(--text)", marginBottom: 2 }}>{label}</div>
                                    <div className="vx-mut" style={{ fontSize: 12.5 }}>{desc}</div>
                                  </div>
                                  <div style={{ width: 20, height: 20, borderRadius: "50%", border: `2px solid ${sel ? "var(--brand)" : "var(--border)"}`, background: sel ? "var(--brand)" : "transparent", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                                    {sel && <Check size={12} color="#fff" />}
                                  </div>
                                </button>
                              );
                            })}
                          </div>

                          {/* Config teste de conhecimento */}
                          {val === "teste" && (
                            <div style={{ marginTop: 14, padding: 14, background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10 }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
                                <ClipboardCheck size={15} color="var(--brand)" />
                                <span style={{ fontSize: 13.5, fontWeight: 700 }}>Configurar teste</span>
                              </div>
                              <label style={{ fontSize: 12.5, color: "var(--muted)", display: "block", marginBottom: 8 }}>Nota mínima para aprovação</label>
                              <div style={{ display: "flex", gap: 7, flexWrap: "wrap", marginBottom: 14 }}>
                                {["60","70","80","90","100"].map((n) => {
                                  const sel = (campanha.notaMinima || "70") === n;
                                  return (
                                    <button key={n} type="button" onClick={() => set("notaMinima", n)}
                                      style={{ padding: "6px 14px", borderRadius: 8, border: `1px solid ${sel ? "var(--brand)" : "var(--border)"}`, background: sel ? "var(--brand)" : "var(--surface)", color: sel ? "#fff" : "var(--text)", fontSize: 13.5, fontWeight: 700, cursor: "pointer" }}>
                                      {n}%
                                    </button>
                                  );
                                })}
                              </div>
                              {(campanha.perguntas || []).length > 0 && (
                                <div style={{ marginBottom: 12 }}>
                                  <div className="vx-eyebrow" style={{ marginBottom: 6 }}>{(campanha.perguntas || []).length} PERGUNTA(S)</div>
                                  {(campanha.perguntas || []).slice(0, 3).map((p, i) => (
                                    <div key={i} style={{ fontSize: 12.5, padding: "3px 0", color: "var(--muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{i + 1}. {p.pergunta}</div>
                                  ))}
                                  {(campanha.perguntas || []).length > 3 && <div className="vx-mut" style={{ fontSize: 11.5 }}>+{(campanha.perguntas || []).length - 3} mais...</div>}
                                </div>
                              )}
                              <div style={{ display: "flex", gap: 8 }}>
                                <button type="button" className="vx-btn vx-btn-sm" style={{ gap: 6 }}
                                  onClick={() => { setPerguntasRascunho((campanha.perguntas || []).map((p) => ({ ...p }))); setModalPerguntas(true); }}>
                                  <Plus size={13} /> Criar perguntas
                                </button>
                                <button type="button" className="vx-btn vx-btn-sm" style={{ gap: 6 }}
                                  onClick={async () => {
                                    if (gerandoQuizIA) return;
                                    setGerandoQuizIA(true);
                                    const r = await api("/campaigns/quiz-ia", {
                                      campanha: {
                                        titulo: campanha.titulo, objetivo: campanha.objetivo, publico: campanha.publico, produto: campanha.produto,
                                        funcao: campanha.funcao, modeloTrabalho: campanha.modeloTrabalho, regiao: campanha.regiao, tarefas: campanha.tarefas || {},
                                        treinamento: campanha.treinamento || [],
                                        materiais: todosMatKit.filter((m) => (campanha.matsKitTreinamento || []).includes(m.id)).map((m) => m.nome),
                                      },
                                    });
                                    setGerandoQuizIA(false);
                                    if (r?.perguntas?.length) { setPerguntasRascunho(r.perguntas); setModalPerguntas(true); }
                                    else aviso(r?.error || "Não foi possível gerar o teste. Tente de novo.");
                                  }}>
                                  {gerandoQuizIA ? <><Loader size={13} style={{ animation: "spin 1s linear infinite" }} /> Gerando…</> : <><Sparkles size={13} /> Gerar teste com IA</>}
                                </button>
                              </div>
                            </div>
                          )}

                          {val === "avaliacao" && (
                            <div style={{ marginTop: 10, padding: 12, background: "var(--amber-50,#FFFBEB)", border: "1px solid var(--amber-200,#FDE68A)", borderRadius: 8, fontSize: 12.5, color: "var(--amber-700,#92400E)" }}>
                              A aprovação do treinamento estará disponível no gerenciamento dos profissionais desta campanha.
                            </div>
                          )}
                        </>
                      )}

                      {/* Aviso bloqueio — treinamento obrigatório */}
                      {mod === "obrigatorio" && conts.length > 0 && (
                        <div style={{ display: "flex", alignItems: "flex-start", gap: 8, marginTop: 14, padding: 12, background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8 }}>
                          <Lock size={14} color="var(--muted)" style={{ marginTop: 1, flexShrink: 0 }} />
                          <span className="vx-mut" style={{ fontSize: 12.5, lineHeight: 1.5 }}>As atividades da campanha serão liberadas após a conclusão e aprovação do treinamento configurado.</span>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </>
            );
          })()}

          {/* Modal Academy — treinamento */}
          {modalAcademyTreinamento && (
            <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.4)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
              onClick={(e) => { if (e.target === e.currentTarget) setModalAcademyTreinamento(false); }}>
              <div style={{ background: "#fff", borderRadius: 12, width: "100%", maxWidth: 540, maxHeight: "85vh", display: "flex", flexDirection: "column", overflow: "hidden" }}>
                <div style={{ padding: "20px 24px 0", flexShrink: 0 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                    <h3 style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>Treinamentos da Academy</h3>
                    <button className="vx-btn vx-btn-ghost vx-btn-sm" onClick={() => setModalAcademyTreinamento(false)} style={{ padding: 3 }}><X size={18} /></button>
                  </div>
                  <input className="vx-input" placeholder="Buscar treinamento..." value={academyBusca} onChange={(e) => setAcademyBusca(e.target.value)} style={{ marginBottom: 12, fontSize: 13 }} />
                </div>
                <div style={{ flex: 1, overflowY: "auto", padding: "0 24px" }}>
                  {carregandoAcademy ? (
                    <div style={{ textAlign: "center", padding: 40 }}><Loader size={20} style={{ animation: "spin 1s linear infinite" }} /></div>
                  ) : academyTreinamentos.length === 0 ? (
                    <div style={{ textAlign: "center", padding: 40, color: "var(--muted)", fontSize: 13 }}>Nenhum treinamento cadastrado na Academy.</div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {academyTreinamentos.filter((t) => !academyBusca || (t.titulo || t.nome || "").toLowerCase().includes(academyBusca.toLowerCase())).map((t) => {
                        const sel = academySel.includes(t.id);
                        return (
                          <div key={t.id}
                            onClick={() => setAcademySel((prev) => sel ? prev.filter((x) => x !== t.id) : [...prev, t.id])}
                            style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", border: `1px solid ${sel ? "var(--brand)" : "var(--border)"}`, borderRadius: 10, background: sel ? "var(--brand-50,#EFF6FF)" : "var(--surface)", cursor: "pointer" }}>
                            <BookOpen size={16} color={sel ? "var(--brand)" : "var(--muted)"} style={{ flexShrink: 0 }} />
                            <div style={{ flex: 1 }}>
                              <div style={{ fontSize: 13.5, fontWeight: 600 }}>{t.titulo || t.nome || "Treinamento"}</div>
                              {t.descricao && <div className="vx-mut" style={{ fontSize: 11.5, marginTop: 2 }}>{t.descricao}</div>}
                              {t.duracao && <div className="vx-mut" style={{ fontSize: 11 }}>{t.duracao} min</div>}
                            </div>
                            <div style={{ width: 20, height: 20, borderRadius: "50%", border: `2px solid ${sel ? "var(--brand)" : "var(--border)"}`, background: sel ? "var(--brand)" : "transparent", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                              {sel && <Check size={12} color="#fff" />}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                <div style={{ padding: "14px 24px", borderTop: "1px solid var(--border)", display: "flex", justifyContent: "space-between", alignItems: "center", flexShrink: 0 }}>
                  <span className="vx-mut" style={{ fontSize: 13 }}>{academySel.length} selecionado(s)</span>
                  <button className="vx-btn vx-btn-sm" style={{ background: "var(--brand)", borderColor: "var(--brand)", color: "#fff", gap: 6 }}
                    onClick={() => { const sel = academyTreinamentos.filter((t) => academySel.includes(t.id)); set("academySelecionados", sel); setModalAcademyTreinamento(false); }}>
                    <Check size={13} /> Confirmar
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Modal Perguntas — teste de conhecimento */}
          {modalPerguntas && (
            <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.4)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
              onClick={(e) => { if (e.target === e.currentTarget) setModalPerguntas(false); }}>
              <div style={{ background: "#fff", borderRadius: 12, width: "100%", maxWidth: 600, maxHeight: "90vh", display: "flex", flexDirection: "column", overflow: "hidden" }}>
                <div style={{ padding: "20px 24px 0", flexShrink: 0 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                    <h3 style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>Perguntas do teste</h3>
                    <button className="vx-btn vx-btn-ghost vx-btn-sm" onClick={() => setModalPerguntas(false)} style={{ padding: 3 }}><X size={18} /></button>
                  </div>
                  <p className="vx-mut" style={{ fontSize: 12.5, margin: "0 0 12px", lineHeight: 1.5 }}>Crie perguntas de múltipla escolha. O rádio marca a resposta certa.</p>
                </div>
                <div style={{ flex: 1, overflowY: "auto", padding: "0 24px" }}>
                  {perguntasRascunho.map((p, i) => (
                    <div key={i} style={{ marginBottom: 16, padding: 14, border: "1px solid var(--border)", borderRadius: 10 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                        <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--brand)", letterSpacing: ".05em" }}>PERGUNTA {i + 1}</span>
                        <button className="vx-btn vx-btn-ghost vx-btn-sm" style={{ padding: 2 }} onClick={() => setPerguntasRascunho((prev) => prev.filter((_, idx) => idx !== i))}><X size={13} /></button>
                      </div>
                      <input className="vx-input" placeholder="Digite a pergunta..." value={p.pergunta || ""} style={{ marginBottom: 8, fontSize: 13 }}
                        onChange={(e) => setPerguntasRascunho((prev) => prev.map((x, idx) => idx === i ? { ...x, pergunta: e.target.value } : x))} />
                      {(p.opcoes || []).map((op, j) => (
                        <div key={j} style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 5 }}>
                          <input type="radio" name={`certa-${i}`} checked={p.correta === j}
                            onChange={() => setPerguntasRascunho((prev) => prev.map((x, idx) => idx === i ? { ...x, correta: j } : x))}
                            style={{ accentColor: "var(--brand)", flexShrink: 0 }} />
                          <input className="vx-input" placeholder={`Opção ${j + 1}`} value={op} style={{ flex: 1, fontSize: 12.5, height: 28 }}
                            onChange={(e) => setPerguntasRascunho((prev) => prev.map((x, idx) => idx === i ? { ...x, opcoes: x.opcoes.map((o, k) => k === j ? e.target.value : o) } : x))} />
                          {j >= 2 && <button className="vx-btn vx-btn-ghost vx-btn-sm" style={{ padding: 2 }} onClick={() => setPerguntasRascunho((prev) => prev.map((x, idx) => idx === i ? { ...x, opcoes: x.opcoes.filter((_, k) => k !== j) } : x))}><X size={12} /></button>}
                        </div>
                      ))}
                      {(p.opcoes || []).length < 5 && (
                        <button className="vx-btn vx-btn-ghost vx-btn-sm" style={{ fontSize: 11.5, marginTop: 2 }}
                          onClick={() => setPerguntasRascunho((prev) => prev.map((x, idx) => idx === i ? { ...x, opcoes: [...(x.opcoes || []), ""] } : x))}>
                          + Adicionar opção
                        </button>
                      )}
                    </div>
                  ))}
                  <button type="button" className="vx-btn vx-btn-sm" style={{ gap: 6, marginBottom: 10 }}
                    onClick={() => setPerguntasRascunho((prev) => [...prev, { pergunta: "", opcoes: ["", "", ""], correta: 0 }])}>
                    <Plus size={13} /> Nova pergunta
                  </button>
                </div>
                <div style={{ padding: "14px 24px", borderTop: "1px solid var(--border)", display: "flex", justifyContent: "space-between", alignItems: "center", flexShrink: 0 }}>
                  <span className="vx-mut" style={{ fontSize: 13 }}>{perguntasRascunho.length} pergunta(s)</span>
                  <button className="vx-btn vx-btn-sm" style={{ background: "var(--brand)", borderColor: "var(--brand)", color: "#fff", gap: 6 }}
                    onClick={() => { set("perguntas", perguntasRascunho); setModalPerguntas(false); }}>
                    <Check size={13} /> Salvar teste
                  </button>
                </div>
              </div>
            </div>
          )}

          <div style={{ display: "flex", gap: 9, marginTop: 16 }}>
            <button className="vx-btn" onClick={() => setPasso(1)}><ArrowLeft size={14} /> Voltar</button>
            <button className="vx-btn vx-btn-primary" onClick={() => setPasso(3)}>Continuar <ArrowRight size={14} /></button>
          </div>
        </>
      )}

      {/* ═══════════════════════ PASSO 3: CONFIGURAÇÕES DA OPERAÇÃO ═══════════════════════ */}
      {passo === 3 && campanha && (
        <>
          <h2 className="vx-disp" style={{ fontSize: 22, margin: "0 0 8px" }}>Sobre os leads</h2>
          <p className="vx-mut" style={{ marginTop: 0, marginBottom: 16, fontSize: 13 }}>Defina a origem, a localização e os critérios de qualificação dos seus potenciais clientes.</p>

          {/* Mercado de atuação do cliente */}
          {secaoVisivel.mercado && (<>
          <h2 style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)", margin: "28px 0 5px" }}>Localização dos clientes</h2>
          <p className="vx-mut" style={{ marginTop: 0, marginBottom: 12, fontSize: 13 }}>Para qual país o profissional vai vender? Onde estão os clientes que ele vai contatar?</p>
          <div className="vx-card" style={{ padding: 18, marginTop: 0 }}>
            <div style={{ display: "grid", gap: 8 }}>
              {[
                { id: "pais_todo", label: rotuloMercado("pais_todo", emp?.pais), icon: MapPin, subtitle: "O profissional pode atuar em qualquer estado ou cidade." },
                { id: "regioes_pais", label: "Em regiões específicas", icon: Filter, subtitle: "Defina estados ou cidades onde os clientes estão." },
                { id: "outros_paises", label: "Em outros países", icon: Globe, subtitle: "Clientes fora do seu país de origem." },
                { id: "global", label: "Em qualquer lugar do mundo", icon: Globe, subtitle: "Sem restrição geográfica nenhuma." },
              ].map(({ id, label, icon: Icon, subtitle }) => (
                <CardOption key={id} selected={campanha.mercado === id} onClick={() => set("mercado", id)} icon={Icon} title={label} subtitle={subtitle} />
              ))}
            </div>
            {(campanha.mercado === "outros_paises" || campanha.mercado === "global") && (
              <div style={{ marginTop: 12 }}>
                <div className="vx-label">Países do mercado</div>
                <MultiSelect opcoes={OPC_PAISES} valor={campanha.mercadoPaises || []} onChange={(v) => set("mercadoPaises", v)} placeholder="Selecione os países" />
              </div>
            )}
          </div>
          </>)}

          {/* Origem dos leads */}
          {secaoVisivel.origemLeads && (<>
          <h2 style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)", margin: "28px 0 5px" }}>De onde vêm os contatos?</h2>
          <p className="vx-mut" style={{ marginTop: 0, marginBottom: 12, fontSize: 13 }}>Você fornece a lista de contatos ou o profissional busca sozinho?</p>
          <div className="vx-card" style={{ padding: 18, marginTop: 0 }}>
            <div style={{ display: "grid", gap: 8 }}>
              <CardOption selected={campanha.origemLeads === "empresa"} onClick={() => { set("origemLeads", "empresa"); set("fonteLeads", "empresa"); }} icon={Database} title="Minha empresa fornecerá os leads" subtitle="Você envia a lista e o profissional trabalha só esses contatos." />
              <CardOption selected={campanha.origemLeads === "profissional"} onClick={() => { set("origemLeads", "profissional"); set("fonteLeads", "profissional"); }} icon={UserPlus} title="O profissional encontrará os leads" subtitle="Ele mesmo prospecta e cadastra novos contatos." />
              <CardOption selected={campanha.origemLeads === "ambos"} onClick={() => { set("origemLeads", "ambos"); set("fonteLeads", "ambos"); }} icon={Shuffle} title="Ambas as opções" subtitle="Você fornece contatos e o profissional também pode buscar mais." />
            </div>
          </div>
          </>)}

          {/* Fontes de contatos + Distribuição */}
          {secaoVisivel.origemLeads && (campanha.origemLeads === "empresa" || campanha.origemLeads === "ambos") && (<>
          <h2 style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)", margin: "28px 0 5px" }}>Contatos e distribuição</h2>
          {true && (
            <div className="vx-card" style={{ padding: 18, marginTop: 10 }}>
              <FontesContatosSelector campanha={campanha} set={set} />
              <div style={{ marginTop: 14, padding: "10px 12px", background: "var(--surface)", borderRadius: 8, border: "1px solid var(--border)" }}>
                <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                  <input type="checkbox" checked={!!campanha.incluirNovosAutomaticamente} onChange={(e) => set("incluirNovosAutomaticamente", e.target.checked)} style={{ accentColor: "var(--brand)" }} />
                  <span style={{ fontSize: 13, fontWeight: 500 }}>Incluir novos contatos automaticamente</span>
                </label>
                <div className="vx-mut" style={{ fontSize: 11.5, marginTop: 4, paddingLeft: 26 }}>
                  {campanha.incluirNovosAutomaticamente
                    ? "Novos leads recebidos pelas fontes selecionadas entrarão automaticamente na campanha enquanto ela estiver ativa."
                    : "Somente os contatos selecionados manualmente farão parte da campanha."}
                </div>
              </div>
              {!campanha.incluirNovosAutomaticamente && (campanha.leadsSelecionados || []).length === 0 && (campanha.listasSelecionadas || []).length === 0 && !campanha.planilhaUrl && (
                <div style={{ marginTop: 10, padding: "8px 12px", background: "var(--amber-50, #FFFBEB)", borderRadius: 8, border: "1px solid var(--amber-200, #FDE68A)", display: "flex", gap: 8, alignItems: "flex-start" }}>
                  <AlertCircle size={14} color="var(--amber, #F59E0B)" style={{ flexShrink: 0, marginTop: 1 }} />
                  <span style={{ fontSize: 12, color: "var(--amber-700, #92400E)" }}>Selecione ao menos uma fonte de contatos ou ative a inclusão automática para poder publicar esta campanha.</span>
                </div>
              )}
            </div>
          )}

          {/* Distribuição de contatos — card separado */}
          {secaoVisivel.origemLeads && (campanha.origemLeads === "empresa" || campanha.origemLeads === "ambos") && (
            <div className="vx-card" style={{ padding: 18, marginTop: 14 }}>
              <div style={{ marginBottom: 12 }}>
                <b style={{ color: "var(--brand)" }}>Como dividir os contatos entre os profissionais?</b><Tag obrigatorio={false} />
                <div className="vx-mut" style={{ fontSize: 11.5 }}>Defina como os contatos serão distribuídos para a equipe.</div>
              </div>
              <div style={{ display: "grid", gap: 8 }}>
                <CardOption
                  selected={!campanha.distribuicaoLeads || campanha.distribuicaoLeads === "automatica"}
                  onClick={() => { set("distribuicaoLeads", "automatica"); set("limiteLeadsSimultaneos", 0); set("limiteLeadsDia", 0); set("prazoContatoHoras", 0); set("prazoInatividadeHoras", 0); }}
                  icon={Zap}
                  title="Distribuição Automática"
                  subtitle="A RYCS organiza a fila e distribui os contatos conforme a capacidade da equipe."
                />
                <CardOption
                  selected={campanha.distribuicaoLeads === "manual"}
                  onClick={() => set("distribuicaoLeads", "manual")}
                  icon={SlidersHorizontal}
                  title="Distribuição personalizada"
                  subtitle="Você define os limites e prazos de atendimento."
                />
              </div>
              {(!campanha.distribuicaoLeads || campanha.distribuicaoLeads === "automatica") && (
                <div style={{ marginTop: 10, padding: "10px 12px", background: "var(--surface)", borderRadius: 8, border: "1px solid var(--border)", display: "flex", alignItems: "center", gap: 8 }}>
                  <Check size={14} color="var(--green, #16A34A)" style={{ flexShrink: 0 }} />
                  <span className="vx-mut" style={{ fontSize: 12, lineHeight: 1.4 }}>A RYCS distribui os contatos automaticamente de forma equilibrada: até 5 simultâneos, 10 por dia, com prazo de 4h para primeiro contato e 48h de inatividade.</span>
                </div>
              )}
              {campanha.distribuicaoLeads === "manual" && (
                <div className="vx-grid vx-g2" style={{ marginTop: 12 }}>
                  <label><div className="vx-label">Contatos ao mesmo tempo por profissional</div>
                    <input className="vx-input vx-mono" type="number" min="0" value={campanha.limiteLeadsSimultaneos || 0}
                      onChange={(e) => set("limiteLeadsSimultaneos", Number(e.target.value))} placeholder="0 = sem limite" /></label>
                  <label><div className="vx-label">Novos contatos por dia</div>
                    <input className="vx-input vx-mono" type="number" min="0" value={campanha.limiteLeadsDia || 0}
                      onChange={(e) => set("limiteLeadsDia", Number(e.target.value))} placeholder="0 = sem limite" /></label>
                  <label><div className="vx-label">Prazo primeiro contato (horas)</div>
                    <input className="vx-input vx-mono" type="number" min="0" value={campanha.prazoContatoHoras || 0}
                      onChange={(e) => set("prazoContatoHoras", Number(e.target.value))} placeholder="0 = sem prazo" /></label>
                  <label><div className="vx-label">Prazo inatividade (horas)</div>
                    <input className="vx-input vx-mono" type="number" min="0" value={campanha.prazoInatividadeHoras || 0}
                      onChange={(e) => set("prazoInatividadeHoras", Number(e.target.value))} placeholder="0 = sem prazo" /></label>
                </div>
              )}
            </div>
          )}
          </>)}

          {/* Canais */}
          {secaoVisivel.canais && (() => {
            const canaisSel = campanha.canais || [];
            const toggleCanal = (id) => {
              const novos = canaisSel.includes(id) ? canaisSel.filter((x) => x !== id) : [...canaisSel, id];
              set("canais", novos);
            };
            const isPresencialOuHibrido = campanha.modeloTrabalho === "presencial" || campanha.modeloTrabalho === "hibrido";
            const CARDS_CANAL = [
              { id: "whatsapp",  Icon: MessageCircle, color: "#25D366", titulo: "WhatsApp",           descricao: "Prospecção, atendimento e acompanhamento.",     ferramenta: "WhatsApp da RYCS" },
              { id: "ligacao",   Icon: Phone,         color: "#3B82F6", titulo: "Ligação telefônica", descricao: "Abordagens comerciais por telefone.",           ferramenta: "Discadora da RYCS" },
              { id: "email",     Icon: Mail,          color: "#6366F1", titulo: "E-mail",             descricao: "Apresentações, propostas e follow-ups.",        ferramenta: null },
              { id: "linkedin",  Icon: Linkedin,      color: "#0077B5", titulo: "LinkedIn",           descricao: "Prospecção e contato com decisores.",           ferramenta: null },
              { id: "instagram", Icon: Instagram,     color: "#E1306C", titulo: "Instagram",          descricao: "Abordagem pelas redes sociais.",                ferramenta: null },
              ...(isPresencialOuHibrido ? [{ id: "presencial", Icon: MapPin, color: "#F59E0B", titulo: "Visita presencial", descricao: "Prospecção diretamente no local.", ferramenta: null }] : []),
              { id: "outro",     Icon: Globe,         color: "#8B5CF6", titulo: "Outros canais",      descricao: "Telegram, SMS ou outro meio de comunicação.",   ferramenta: null },
            ];
            const totalSel = canaisSel.length;
            return (<>
              <h2 style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)", margin: "28px 0 5px" }}>Canais de comunicação</h2>
              <p className="vx-mut" style={{ marginTop: 0, marginBottom: 12, fontSize: 13 }}>Por onde o profissional entrará em contato com os clientes?</p>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 8 }}>
                {CARDS_CANAL.map(({ id, Icon, color, titulo, descricao, ferramenta }) => {
                  const sel = canaisSel.includes(id);
                  const bgIcon = color.startsWith("#") ? `${color}1a` : "var(--brand-50)";
                  return (
                    <button key={id} type="button" onClick={() => toggleCanal(id)} style={{
                      display: "flex", alignItems: "center", gap: 12, padding: "11px 13px",
                      border: `1.5px solid ${sel ? "var(--brand)" : "var(--border)"}`,
                      background: sel ? "var(--brand-50)" : "var(--surface)",
                      borderRadius: 11, cursor: "pointer", textAlign: "left",
                      transition: "border-color .15s, background .15s", width: "100%",
                    }}>
                      <div style={{ width: 36, height: 36, borderRadius: 9, background: bgIcon, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                        <Icon size={17} color={color} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: "var(--ink)", lineHeight: 1.3 }}>{titulo}</div>
                        <div className="vx-mut" style={{ fontSize: 11.5, lineHeight: 1.4, marginTop: 1 }}>{descricao}</div>
                        {ferramenta && (
                          <div style={{ display: "flex", alignItems: "center", gap: 3, fontSize: 10.5, fontWeight: 600, color: "var(--brand)", marginTop: 3 }}>
                            <Zap size={9} />{ferramenta}
                          </div>
                        )}
                      </div>
                      <div style={{ width: 18, height: 18, borderRadius: "50%", border: `1.5px solid ${sel ? "var(--brand)" : "var(--border)"}`, background: sel ? "var(--brand)" : "transparent", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, transition: "background .15s, border-color .15s" }}>
                        {sel && <Check size={10} color="#fff" />}
                      </div>
                    </button>
                  );
                })}
              </div>
              {canaisSel.includes("outro") && (
                <div style={{ marginTop: 8 }}>
                  <input className="vx-input" placeholder="Descreva os canais utilizados (ex.: Telegram, SMS, etc.)"
                    value={campanha.outrosCanaisDescricao || ""}
                    onChange={(e) => set("outrosCanaisDescricao", e.target.value)} />
                </div>
              )}
              {/* Rodapé: info + contador */}
              <div style={{ marginTop: 10, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <div ref={popoverFerrRef} style={{ position: "relative", display: "inline-block" }}>
                  <button type="button" onClick={() => setPopoverFerr((v) => !v)} style={{ background: "none", border: "none", cursor: "pointer", display: "flex", alignItems: "center", gap: 5, padding: "4px 0", color: "var(--muted)" }}>
                    <Info size={13} />
                    <span style={{ fontSize: 12 }}>Ferramentas de trabalho</span>
                  </button>
                  {popoverFerr && (
                    <div style={{ position: "absolute", left: 0, bottom: "calc(100% + 6px)", zIndex: 100, width: 280, background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, padding: "10px 13px", boxShadow: "0 4px 16px rgba(0,0,0,.12)", fontSize: 12, lineHeight: 1.5, color: "var(--muted)" }}>
                      Os canais selecionados orientam o ambiente de trabalho do profissional e os métodos de comprovação. As ferramentas integradas da RYCS são exibidas apenas quando há integração ativa na conta.
                    </div>
                  )}
                </div>
                {totalSel > 0 && (
                  <span style={{ fontSize: 12, fontWeight: 600, color: "var(--brand)" }}>
                    {totalSel} canal{totalSel > 1 ? "is" : ""} selecionado{totalSel > 1 ? "s" : ""}
                  </span>
                )}
              </div>
            </>);
          })()}



          {/* Modal Criar com IA — sempre montado para não perder estado */}

          <div style={{ display: "flex", gap: 9, marginTop: 16 }}>
            <button className="vx-btn" onClick={() => setPasso(2)}><ArrowLeft size={14} /> Voltar</button>
            <button className="vx-btn vx-btn-primary" onClick={() => setPasso(4)}>Qualificação <ArrowRight size={14} /></button>
          </div>
        </>
      )}

      {/* ═══════════════════════ PASSO 4: QUALIFICAÇÃO DE LEADS ═══════════════════════ */}
      {passo === 4 && campanha && (
        <>
          <h2 className="vx-disp" style={{ fontSize: 22, margin: "0 0 8px" }}>Qualificação de leads</h2>
          <p className="vx-mut" style={{ marginTop: 0, marginBottom: 16, fontSize: 13 }}>Defina o que o cliente deve ter/ser para ser qualificado/comprador.</p>
          <ConfigQualificacao campanha={campanha} set={set} rascunhoId={rascunhoId} ocultarInteligencia />

          {/* Validação de resultados */}
          <h2 style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)", margin: "28px 0 5px" }}>Validação de resultados</h2>
          <p className="vx-mut" style={{ marginTop: 0, marginBottom: 16, fontSize: 13 }}>Defina como você aprova um lead qualificado, uma reunião agendada ou outro resultado desta atividade.</p>
          <div className="vx-card" style={{ padding: 18, marginTop: 0 }}>
            <div style={{ display: "grid", gap: 8 }}>
              {METODOS_APROVACAO.map((m) => {
                const MIcon = m.icon;
                return (
                  <CardOption key={m.id} selected={(campanha.aprovacaoPagamentos || "manual") === m.id}
                    onClick={() => set("aprovacaoPagamentos", m.id)} icon={MIcon} title={m.nome}
                    subtitle={m.id === "automatica" ? "O resultado é validado automaticamente após comprovação obrigatória." : m.id === "ia" ? "A IA analisa as evidências e valida dentro dos critérios definidos." : "Você revisa e aprova manualmente cada resultado entregue."} />
                );
              })}
            </div>
            <div style={{ marginTop: 10, padding: "8px 12px", background: "var(--brand-50)", borderRadius: 8, border: "1px solid var(--brand-100)", display: "flex", alignItems: "flex-start", gap: 8 }}>
              <ShieldCheck size={14} color="var(--brand)" style={{ flexShrink: 0, marginTop: 1 }} />
              <span className="vx-mut" style={{ fontSize: 11.5 }}>Independente da modalidade, as comprovações obrigatórias definidas pela RYCS nunca podem ser ignoradas.</span>
            </div>
          </div>

          <div style={{ display: "flex", gap: 9, marginTop: 16 }}>
            <button className="vx-btn" onClick={() => setPasso(3)}><ArrowLeft size={14} /> Voltar</button>
            <button className="vx-btn vx-btn-primary" onClick={() => setPasso(5)}>Comprovação <ArrowRight size={14} /></button>
          </div>
        </>
      )}

      {/* ═══════════════════════ PASSO 5: VALIDAÇÃO DAS ATIVIDADES ═══════════════════════ */}
      {passo === 5 && campanha && (
        <Passo4ValidacaoAtividades
          campanha={campanha}
          set={set}
          objUI={objUI}
          onVoltar={() => setPasso(4)}
          onAvancar={() => setPasso(6)}
        />
      )}

      {/* ═══════════════════════ PASSO 6: PERFIL PROFISSIONAL ═══════════════════════ */}
      {passo === 6 && campanha && (
        <>
          <h2 className="vx-disp" style={{ fontSize: 22, margin: "0 0 8px" }}>Definições dos Profissionais que vão trabalhar nessa ação</h2>
          <p className="vx-mut" style={{ marginTop: 0, marginBottom: 16, fontSize: 13 }}>Defina o perfil, as responsabilidades e a rotina comercial de cada profissional.</p>

          {campanha.estruturaComercial === "operacao" ? (<>
            <h2 style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)", margin: "28px 0 5px" }}>Qual função/cargo você considera ideal para essa ação</h2>
            <p className="vx-mut" style={{ marginTop: 0, marginBottom: 16, fontSize: 13 }}>Selecione todas as funções que a equipe precisa. Cada uma vira uma campanha ligada às outras.</p>
            <div className="vx-card" style={{ padding: 18, marginTop: 0 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                {ORDEM_FUNCOES.filter((f) => f !== "sem-exp").map((k) => {
                  const f = FUNCOES[k];
                  const IconFuncao = { sdr: CalendarCheck, bdr: Target, closer: BadgeDollarSign, pap: Footprints }[k] || Users;
                  const nomeAmigavel = { sdr: "Qualificar e agendar reuniões", bdr: "Encontrar novos clientes", closer: "Negociar e fechar vendas", pap: "Visitar clientes presencialmente" }[k] || f.completo;
                  const funcoesOp = campanha.funcoesOperacao || [];
                  const ativa = funcoesOp.includes(k);
                  return (
                    <button key={k} type="button" onClick={() => {
                      const novas = ativa ? funcoesOp.filter((x) => x !== k) : [...funcoesOp, k];
                      set("funcoesOperacao", novas);
                      if (!ativa && !campanha[`config_${k}`]) {
                        set(`config_${k}`, { funcao: k, vagas: 0, nivelExperiencia: "", processoAdmissao: "manual", acoesAtivas: [], tarefas: {}, remuneracaoCumulativa: true, prazoHoras: 24, limitePorProfissional: 10, orcamento: 0 });
                      }
                    }} style={{
                      display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 8, padding: "14px 14px", width: "100%", textAlign: "left", cursor: "pointer",
                      border: `1px solid ${ativa ? SEL.border : SEL.borderOff}`,
                      background: ativa ? SEL.bg : SEL.bgOff,
                      borderRadius: 10, transition: "border-color .15s, background .15s", position: "relative",
                    }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <div style={{ width: 36, height: 36, borderRadius: 10, background: ativa ? "var(--brand)" : "var(--brand-50)", border: ativa ? "none" : "1px solid var(--brand-100)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                          <IconFuncao size={18} color={ativa ? "#fff" : "var(--brand)"} />
                        </div>
                        <div style={{ fontSize: 15, fontWeight: 700, color: ativa ? "var(--brand)" : "var(--text)", letterSpacing: 0.2 }}>{f.nome}</div>
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: ativa ? "var(--brand)" : "var(--text)" }}>{nomeAmigavel}</div>
                        <div className="vx-mut" style={{ fontSize: 11.5, marginTop: 3 }}>{f.descricao}</div>
                      </div>
                      {ativa && <div style={{ position: "absolute", top: 10, right: 10, width: 18, height: 18, borderRadius: "50%", background: "var(--brand)", display: "flex", alignItems: "center", justifyContent: "center" }}><Check size={11} color="#fff" /></div>}
                    </button>
                  );
                })}
              </div>
              {/* Card Meu time — fonte interna */}
              {(() => {
                const ati = campanha.usaTimeInterno || false;
                const colabs = campanha.colaboradoresVinculados || [];
                return (
                  <div style={{ marginTop: 10 }}>
                    <button type="button" onClick={() => set("usaTimeInterno", !ati)} style={{
                      display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", width: "100%", textAlign: "left", cursor: "pointer",
                      border: `1px solid ${ati ? SEL.border : SEL.borderOff}`,
                      background: ati ? SEL.bg : SEL.bgOff,
                      borderRadius: 10, transition: "border-color .15s, background .15s", position: "relative",
                    }}>
                      <div style={{ width: 36, height: 36, borderRadius: 10, background: ati ? "var(--brand)" : "var(--brand-50)", border: ati ? "none" : "1px solid var(--brand-100)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                        <Users size={18} color={ati ? "#fff" : "var(--brand)"} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 15, fontWeight: 700, color: ati ? "var(--brand)" : "var(--text)" }}>Meu time</div>
                        <div style={{ fontSize: 13, fontWeight: 400, color: ati ? "var(--brand)" : "var(--text)" }}>Utilize os profissionais que já fazem parte da sua empresa.</div>
                        {ati && colabs.length > 0 && (
                          <div className="vx-mut" style={{ fontSize: 11.5, marginTop: 2 }}>{colabs.length} colaborador(es) selecionado(s)</div>
                        )}
                      </div>
                      {ati && <div style={{ position: "absolute", top: 10, right: 10, width: 18, height: 18, borderRadius: "50%", background: "var(--brand)", display: "flex", alignItems: "center", justifyContent: "center" }}><Check size={11} color="#fff" /></div>}
                    </button>
                    {ati && (
                      <div style={{ marginTop: 8 }}>
                        <button type="button" className="vx-btn vx-btn-sm" style={{ gap: 6 }}
                          onClick={async () => {
                            setModalMeuTime(true);
                            setCarregandoTime(true);
                            setTimeFuncoes(Object.fromEntries((campanha.colaboradoresVinculados || []).map((c) => [c.id, c.funcaoCampanha || ""])));
                            const r = await api("/gestao/team");
                            if (r?.members) setTimeColaboradores(r.members.filter((m) => m.status === "active"));
                            setCarregandoTime(false);
                          }}>
                          <Users size={13} /> Selecionar profissionais do meu time
                        </button>
                        {colabs.length > 0 && (
                          <div style={{ display: "grid", gap: 4, marginTop: 8 }}>
                            {colabs.map((c) => (
                              <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8 }}>
                                <div style={{ width: 28, height: 28, borderRadius: "50%", background: "var(--brand-50)", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: 11, color: "var(--brand)", flexShrink: 0, overflow: "hidden" }}>
                                  {c.foto ? <img src={c.foto} alt={c.nome} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : (c.nome || "?").split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase()}
                                </div>
                                <div style={{ flex: 1, minWidth: 0 }}>
                                  <div style={{ fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.nome}</div>
                                  <div className="vx-mut" style={{ fontSize: 11.5 }}>{c.funcaoCampanha || c.jobTitle || "—"}</div>
                                </div>
                                <button className="vx-btn vx-btn-ghost vx-btn-sm" style={{ padding: 2 }} onClick={() => set("colaboradoresVinculados", (campanha.colaboradoresVinculados || []).filter((x) => x.id !== c.id))}><X size={13} /></button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}
              {(campanha.funcoesOperacao || []).length >= 2 && (
                <div style={{ marginTop: 16 }}>
                  <div className="vx-label" style={{ marginBottom: 8 }}>Ordem das funções na operação <Tag obrigatorio={false} /></div>
                  <div className="vx-mut" style={{ fontSize: 11.5, marginBottom: 10 }}>Os contatos seguem esta ordem: a primeira função trabalha o contato e passa para a seguinte.</div>
                  <div style={{ display: "grid", gap: 4 }}>
                    {(campanha.funcoesOperacao || []).map((k, i) => {
                      const f = FUNCOES[k];
                      return (
                        <div key={k} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8 }}>
                          <GripVertical size={14} color="var(--muted)" />
                          <span style={{ fontSize: 13, fontWeight: 600, flex: 1 }}>{i + 1}. {f?.nome || k}</span>
                          <div style={{ display: "flex", gap: 4 }}>
                            <button className="vx-btn vx-btn-ghost vx-btn-sm" disabled={i === 0} style={{ padding: 2 }} onClick={() => {
                              const arr = [...(campanha.funcoesOperacao || [])];
                              [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]];
                              set("funcoesOperacao", arr);
                            }}><ChevronUp size={14} /></button>
                            <button className="vx-btn vx-btn-ghost vx-btn-sm" disabled={i === (campanha.funcoesOperacao || []).length - 1} style={{ padding: 2 }} onClick={() => {
                              const arr = [...(campanha.funcoesOperacao || [])];
                              [arr[i], arr[i + 1]] = [arr[i + 1], arr[i]];
                              set("funcoesOperacao", arr);
                            }}><ChevronDown size={14} /></button>
                          </div>
                          {i < (campanha.funcoesOperacao || []).length - 1 && <ArrowRight size={12} color="var(--brand)" style={{ flexShrink: 0 }} />}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
              {(campanha.funcoesOperacao || []).length > 0 && (
                <div style={{ marginTop: 16, display: "grid", gap: 10 }}>
                  {(campanha.funcoesOperacao || []).map((k) => {
                    const f = FUNCOES[k];
                    const IconFuncao = { sdr: CalendarCheck, bdr: Target, closer: BadgeDollarSign, pap: Footprints }[k] || Users;
                    const nomeAmigavel = { sdr: "Qualificar e agendar reuniões", bdr: "Encontrar novos clientes", closer: "Negociar e fechar vendas", pap: "Visitar clientes presencialmente" }[k] || f?.completo;
                    const cfg = campanha[`config_${k}`] || {};
                    const setConfig = (campo, valor) => set(`config_${k}`, { ...(campanha[`config_${k}`] || {}), [campo]: valor });
                    const expandido = campanha.abaFuncaoAtiva === k;
                    const origemLabel = { rycs: "RYCS", interno: "Minha equipe", ambos: "Ambos" }[cfg.origemProfissionais] || "RYCS";
                    const expLabel = NIVEIS_EXPERIENCIA.find((n) => n.id === (cfg.nivelExperiencia || "indiferente"))?.label || "Indiferente";
                    const aprovLabel = PROCESSOS_ADMISSAO.find((p) => p.id === (cfg.processoAdmissao || "manual"))?.label || "Manual";
                    return (
                      <div key={k} style={{ border: `1px solid ${expandido ? "var(--brand)" : "var(--border)"}`, borderRadius: 12, overflow: "hidden", background: "var(--surface)", transition: "border-color .15s" }}>
                        {/* cabeçalho */}
                        <div style={{ padding: "14px 16px", display: "flex", alignItems: "center", gap: 12, background: "var(--brand-50)" }}>
                          <div style={{ width: 40, height: 40, borderRadius: 10, background: "var(--brand)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                            <IconFuncao size={20} color="#fff" />
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontWeight: 700, fontSize: 15, color: "var(--brand)" }}>{f?.nome || k}</div>
                            <div style={{ fontSize: 12, color: "var(--brand)", opacity: 0.75 }}>{nomeAmigavel}</div>
                          </div>
                          <button type="button" className="vx-btn vx-btn-ghost vx-btn-sm" style={{ padding: 6 }} onClick={() => set("abaFuncaoAtiva", expandido ? null : k)}>
                            <Pencil size={15} color="var(--brand)" />
                          </button>
                        </div>
                        {/* resumo (recolhido) */}
                        {!expandido && (<>
                          <div style={{ padding: "10px 16px", borderTop: "1px solid var(--border)", display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                            <div><div className="vx-mut" style={{ fontSize: 11 }}>Origem</div><div style={{ fontWeight: 600, fontSize: 13 }}>{origemLabel}</div></div>
                            <div><div className="vx-mut" style={{ fontSize: 11 }}>Experiência</div><div style={{ fontWeight: 600, fontSize: 13 }}>{expLabel}</div></div>
                            <div><div className="vx-mut" style={{ fontSize: 11 }}>Aprovação</div><div style={{ fontWeight: 600, fontSize: 13 }}>{aprovLabel}</div></div>
                          </div>
                          <div style={{ padding: "10px 16px", borderTop: "1px solid var(--border)" }}>
                            <button type="button" className="vx-btn vx-btn-ghost" style={{ width: "100%", justifyContent: "center" }} onClick={() => set("abaFuncaoAtiva", k)}>
                              Personalizar profissional
                            </button>
                          </div>
                        </>)}
                        {/* formulário expandido */}
                        {expandido && (
                          <div style={{ padding: 16, borderTop: "1px solid var(--border)", display: "grid", gap: 14 }}>
                            {/* Origem */}
                            <div>
                              <div className="vx-label" style={{ marginBottom: 6 }}>Origem dos profissionais <Tag obrigatorio={true} /></div>
                              <SelectDropdown
                                value={cfg.origemProfissionais || "rycs"}
                                onChange={(v) => setConfig("origemProfissionais", v)}
                                options={Object.values(ORIGENS_PROFISSIONAIS).map((o) => ({ value: o.id, label: o.label }))}
                              />
                              {(cfg.origemProfissionais === "interno" || cfg.origemProfissionais === "ambos") && (
                                <div className="vx-mut" style={{ fontSize: 11.5, marginTop: 8, padding: "8px 10px", background: "var(--brand-50)", borderRadius: 8, border: "1px solid var(--brand-100)" }}>
                                  Os colaboradores da sua empresa podem ser selecionados em <b>Gestão interna → Meu time</b> após a publicação.
                                </div>
                              )}
                            </div>
                            {/* Experiência */}
                            <div>
                              <div className="vx-label" style={{ marginBottom: 6 }}>Experiência <Tag obrigatorio={false} /></div>
                              <SelectDropdown
                                value={cfg.nivelExperiencia || "indiferente"}
                                onChange={(v) => setConfig("nivelExperiencia", v)}
                                options={NIVEIS_EXPERIENCIA.map((n) => ({ value: n.id, label: n.label }))}
                              />
                            </div>
                            {/* Aprovação — oculta se só equipe interna */}
                            {cfg.origemProfissionais !== "interno" && (
                              <div>
                                <div className="vx-label" style={{ marginBottom: 6 }}>Aprovação da candidatura <Tag obrigatorio={false} /></div>
                                <SelectDropdown
                                  value={cfg.processoAdmissao || "manual"}
                                  onChange={(v) => setConfig("processoAdmissao", v)}
                                  options={PROCESSOS_ADMISSAO.map((p) => ({ value: p.id, label: p.label }))}
                                />
                              </div>
                            )}
                            <button type="button" className="vx-btn vx-btn-brand" style={{ justifyContent: "center" }} onClick={() => set("abaFuncaoAtiva", null)}>
                              Concluir configuração
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              {(campanha.funcoesOperacao || []).length >= 2 && (
                <div style={{ marginTop: 14, padding: "12px 14px", background: "var(--brand-50)", borderRadius: 10, border: "1px solid var(--brand-100)" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
                    <Workflow size={14} color="var(--brand)" />
                    <b style={{ fontSize: 13, color: "var(--brand)" }}>Como funciona a equipe</b>
                  </div>
                  <ul className="vx-mut" style={{ fontSize: 12, margin: 0, paddingLeft: 18, lineHeight: 1.8 }}>
                    <li>Todos compartilham a mesma base de contatos.</li>
                    <li>Quando o primeiro profissional termina, o contato passa automaticamente para o próximo da fila.</li>
                    {(campanha.funcoesOperacao || []).includes("sdr") && (campanha.funcoesOperacao || []).includes("closer") && (<>
                      <li>O SDR qualifica contatos e agenda reuniões. O Closer recebe a reunião e conduz a negociação até o fechamento.</li>
                      <li>O SDR visualiza automaticamente os horários disponíveis dos Closers — sem necessidade de consultar individualmente cada um.</li>
                      <li>As reuniões são distribuídas entre os Closers elegíveis de forma equilibrada, priorizando quem tem menor carga.</li>
                    </>)}
                    <li>Cada profissional é pago individualmente pelo que fizer.</li>
                    <li>Ao publicar, serão criadas {(campanha.funcoesOperacao || []).length} campanhas conectadas dentro da operação.</li>
                  </ul>
                </div>
              )}
            </div>
          </>) : campanha.estruturaComercial === "vinculada" ? (
            <>
            <h2 style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)", margin: "28px 0 5px" }}>Campanha de origem <Tag obrigatorio={false} /></h2>
            <p className="vx-mut" style={{ marginTop: 0, marginBottom: 16, fontSize: 13 }}>Selecione a campanha da qual esta vai receber contatos.</p>
            <div className="vx-card" style={{ padding: 18, marginTop: 0 }}>
              {carregandoCampanhas ? (
                <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 0" }}><Loader size={14} style={{ animation: "spin 1s linear infinite" }} /><span className="vx-mut" style={{ fontSize: 13 }}>Carregando campanhas…</span></div>
              ) : campanhasDisponiveis.length === 0 ? (
                <div className="vx-mut" style={{ fontSize: 13, padding: "10px 0" }}>Nenhuma campanha disponível para vincular.</div>
              ) : (
                <div style={{ display: "grid", gap: 8 }}>
                  {campanhasDisponiveis.map((c) => (
                    <CardOption key={c.id} selected={campanha.campanhaVinculadaId === c.id} onClick={() => set("campanhaVinculadaId", c.id)}
                      title={c.titulo || "(sem título)"}
                      subtitle={`${c.funcao || c.objetivo || ""} · ${c.status || ""}`} />
                  ))}
                </div>
              )}
            </div>
            </>) : (<>
          {/* Função comercial */}
          <h2 data-pendencia="funcao" style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)", margin: "28px 0 5px" }}>Função comercial <Tag obrigatorio={true} /></h2>
          <div className="vx-card" style={{ padding: 18, marginTop: 0 }}>
            <div style={{ display: "grid", gap: 8 }}>
              {ORDEM_FUNCOES.filter((f) => f !== "sem-exp").map((k) => {
                const f = FUNCOES[k];
                const nomeAmigavel = { sdr: "Qualificar contatos e agendar reuniões", bdr: "Encontrar novos clientes", closer: "Negociar e fechar vendas", pap: "Visitar clientes presencialmente" }[k] || f.completo;
                return <CardOption key={k} selected={campanha.funcao === k} onClick={() => set("funcao", k)} title={`${nomeAmigavel} (${f.nome})`} subtitle={f.descricao} />;
              })}
            </div>
          </div>

          {/* Nível de experiência */}
          <h2 style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)", margin: "28px 0 5px" }}>Nível de experiência <Tag obrigatorio={false} /></h2>
          <div className="vx-card" style={{ padding: 18, marginTop: 0 }}>
            <div style={{ display: "grid", gap: 8 }}>
              {NIVEIS_EXPERIENCIA.map((n) => (
                <CardOption key={n.id} selected={campanha.nivelExperiencia === n.id} onClick={() => set("nivelExperiencia", n.id)} title={n.label} subtitle={n.descricao} />
              ))}
            </div>
          </div>

          {/* Aprovação da candidatura */}
          <h2 style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)", margin: "28px 0 5px" }}>Aprovação da candidatura <Tag obrigatorio={false} /></h2>
          <p className="vx-mut" style={{ marginTop: 0, marginBottom: 16, fontSize: 13 }}>Controla como os profissionais entram na campanha, não a aprovação das atividades.</p>
          <div className="vx-card" style={{ padding: 18, marginTop: 0 }}>
            <div style={{ display: "grid", gap: 8 }}>
              {PROCESSOS_ADMISSAO.map((p) => (
                <CardOption key={p.id} selected={campanha.processoAdmissao === p.id} onClick={() => set("processoAdmissao", p.id)} title={p.label} subtitle={p.descricao} />
              ))}
            </div>
          </div>

          </>)}

          {/* País dos profissionais (De) → país de venda (Para). "De" vira alcance +
              paisesAceitos (quem vê a campanha); "Para" vira mercado + mercadoPaises. */}
          {(() => {
            const casa = emp?.pais || "BR";
            const opcoes = PAISES.map((p) => ({ value: p.code, label: `${bandeiraPais(p.code)} ${p.nome}` }));
            const { de, para } = rotaPaises(campanha, casa);
            const mudarDe = (lista) => {
              const l = [...new Set(lista)];
              const temCasa = l.includes(casa);
              const alcance = !l.length || (temCasa && l.length === 1) ? "nacional" : temCasa ? "ambas" : "internacional";
              set("alcance", alcance);
              set("paisesAceitos", l.length ? l : [casa]);
            };
            const mudarPara = (lista) => {
              const l = [...new Set(lista)];
              if (!l.length || (l.length === 1 && l[0] === casa)) {
                if (!["pais_todo", "regioes_pais"].includes(campanha.mercado)) set("mercado", "pais_todo");
                set("mercadoPaises", []);
              } else { set("mercado", "outros_paises"); set("mercadoPaises", l); }
            };
            return (<>
              <h2 data-pendencia="paisesProfissionais" style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)", margin: "28px 0 5px" }}>Localização dos profissionais</h2>
              <p className="vx-mut" style={{ marginTop: 0, marginBottom: 12, fontSize: 13 }}>De qual país vêm os profissionais e para qual país eles vão vender. Só quem mora nos países de origem vê a campanha.</p>
              <div className="vx-card" style={{ padding: 18, marginTop: 0 }}>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 240px), 1fr))", gap: 12, alignItems: "end" }}>
                  <div>
                    <div className="vx-label">De: país dos profissionais</div>
                    <MultiSelect opcoes={opcoes} valor={de} onChange={mudarDe} placeholder="Selecione o país" />
                  </div>
                  <div>
                    <div className="vx-label">Para: país onde vão vender</div>
                    <MultiSelect opcoes={opcoes} valor={para.filter((c) => c !== "MUNDO")} onChange={mudarPara} placeholder={para.includes("MUNDO") ? "Qualquer país" : "Selecione o país"} />
                  </div>
                </div>
                <div style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 12.5 }}>
                  <span className="vx-mut">Como aparece no card:</span>
                  <RotaPaises campanha={campanha} paisEmpresa={casa} />
                </div>
              </div>
            </>);
          })()}

          {/* Modelo de trabalho + localização do profissional (unificado) */}
          <h2 data-pendencia="modeloTrabalho" style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)", margin: "28px 0 5px" }}>Modelo de trabalho <Tag obrigatorio={true} /></h2>
          <p className="vx-mut" style={{ marginTop: 0, marginBottom: 16, fontSize: 13 }}>Ele trabalha de casa, na rua ou mistura os dois?</p>
          <div className="vx-card" style={{ padding: 18, marginTop: 0 }}>
            <div style={{ display: "grid", gap: 8 }}>
              {Object.values(MODELOS_TRABALHO).map((m) => {
                const Ic = ICONES_MODELO[m.id] || Globe;
                return <CardOption key={m.id} selected={campanha.modeloTrabalho === m.id} onClick={() => set("modeloTrabalho", m.id)} icon={Ic} title={m.nome} subtitle={m.descricao} />;
              })}
            </div>

            {/* Remoto: opção de restringir localização */}
            {campanha.modeloTrabalho === "remoto" && (
              <div style={{ marginTop: 14, borderTop: "1px solid var(--border)", paddingTop: 14 }}>
                <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={!!campanha.restricaoGeo && campanha.restricaoGeo !== "nenhuma"}
                    onChange={(e) => set("restricaoGeo", e.target.checked ? "regioes" : "nenhuma")}
                    style={{ width: 16, height: 16, accentColor: "var(--brand)", flexShrink: 0 }}
                  />
                  <span style={{ fontWeight: 500, fontSize: 14 }}>Restringir a localização dos profissionais</span>
                </label>
                {(!campanha.restricaoGeo || campanha.restricaoGeo === "nenhuma") ? (
                  <div className="vx-mut" style={{ fontSize: 11.5, marginTop: 6, marginLeft: 26 }}>Profissionais de qualquer localização podem participar.</div>
                ) : (
                  <div style={{ marginTop: 10 }}>
                    <div style={{ display: "grid", gap: 8 }}>
                      {Object.values(RESTRICOES_GEO).filter((r) => r.id !== "nenhuma").map((r) => (
                        <CardOption key={r.id} selected={campanha.restricaoGeo === r.id} onClick={() => set("restricaoGeo", r.id)} title={r.label} />
                      ))}
                    </div>
                    {vis.paisesRestritos && (
                      <div style={{ marginTop: 12 }}>
                        <div className="vx-label">Países aceitos</div>
                        <MultiSelect opcoes={OPC_PAISES} valor={campanha.paisesRestritos || []} onChange={(v) => set("paisesRestritos", v)} placeholder="Selecione os países" />
                      </div>
                    )}
                    {vis.regioesRestritas && (
                      <div style={{ marginTop: 12 }}>
                        <div className="vx-label">Regiões aceitas</div>
                        <input className="vx-input" value={(campanha.regioesRestritas || []).join(", ")} onChange={(e) => set("regioesRestritas", e.target.value.split(",").map((s) => s.trim()).filter(Boolean))} placeholder="Ex.: Sudeste, Sul" />
                      </div>
                    )}
                    {vis.cidadesRestritas && (
                      <div style={{ marginTop: 12 }}>
                        <div className="vx-label">Cidades aceitas</div>
                        <input className="vx-input" value={(campanha.cidadesRestritas || []).join(", ")} onChange={(e) => set("cidadesRestritas", e.target.value.split(",").map((s) => s.trim()).filter(Boolean))} placeholder="Ex.: São Paulo, Rio de Janeiro" />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Presencial/Híbrido: território obrigatório */}
            {(campanha.modeloTrabalho === "presencial" || campanha.modeloTrabalho === "hibrido") && (
              <div data-pendencia="regiao cidade estado" style={{ marginTop: 14, borderTop: "1px solid var(--border)", paddingTop: 14 }}>
                <div style={{ marginBottom: 10 }}>
                  <b style={{ color: "var(--brand)", fontSize: 13 }}>Território de atuação</b><Tag obrigatorio={true} />
                  <div className="vx-mut" style={{ fontSize: 11.5 }}>Em qual cidade ou região o profissional vai trabalhar presencialmente?</div>
                </div>
                <div className="vx-grid vx-g2">
                  <label><div className="vx-label">Região</div>
                    <input className="vx-input" value={campanha.regiao} onChange={(e) => set("regiao", e.target.value)} placeholder="Ex.: interior de SP" /></label>
                </div>
                <CidadeEstadoSelector estado={campanha.estado || ""} cidade={campanha.cidade || ""} onEstado={(v) => set("estado", v)} onCidade={(v) => set("cidade", v)} />
              </div>
            )}
          </div>

          {/* Visibilidade */}
          <h2 style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)", margin: "28px 0 5px" }}>Visibilidade <Tag obrigatorio={false} /></h2>
          <p className="vx-mut" style={{ marginTop: 0, marginBottom: 16, fontSize: 13 }}>Quem pode se candidatar a esta campanha?</p>
          <div className="vx-card" style={{ padding: 18, marginTop: 0 }}>
            <div style={{ display: "grid", gap: 8 }}>
                <CardOption selected={campanha.visibilidade === "publica"} onClick={() => set("visibilidade", "publica")} icon={Eye} title="Qualquer profissional" subtitle="Qualquer profissional que se encaixe no perfil pode se candidatar." />
                <CardOption selected={campanha.visibilidade === "privada"} onClick={() => set("visibilidade", "privada")} icon={EyeOff} title="Só convidados" subtitle="Apenas profissionais que você convidar poderão se candidatar." />
                <CardOption selected={campanha.visibilidade === "oculta"} onClick={() => set("visibilidade", "oculta")} icon={Lock} title="Oculta" subtitle="Não aparece em buscas. Só entra quem tiver o link." />
                <CardOption selected={campanha.visibilidade === "time_interno"} onClick={() => set("visibilidade", "time_interno")} icon={Users} title="Exclusiva para meu time" subtitle="Campanha privada, disponível somente para os colaboradores internos selecionados." />
            </div>
            {campanha.visibilidade === "time_interno" && !(campanha.usaTimeInterno && (campanha.colaboradoresVinculados || []).length > 0) && (
              <div className="vx-notice" style={{ marginTop: 10, fontSize: 12.5, color: "var(--amber-700, #92400E)", background: "var(--amber-50, #FFFBEB)", border: "1px solid var(--amber-200, #FDE68A)" }}>
                Selecione colaboradores do seu time no bloco "Profissionais que vão trabalhar" para esta opção ter efeito.
              </div>
            )}
          </div>

          {/* ── Monte a rotina comercial ── */}
          {campanha.estruturaComercial !== "vinculada" && (() => {
            const funcoesParaRotina = campanha.estruturaComercial === "operacao"
              ? (campanha.funcoesOperacao || [])
              : campanha.funcao ? [campanha.funcao] : [];
            if (funcoesParaRotina.length === 0) return null;
            const funcaoAtiva = campanha.abaRotinaAtiva || funcoesParaRotina[0];
            const isOp = campanha.estruturaComercial === "operacao";
            const getMode = (k) => isOp ? (campanha[`config_${k}`]?.modoAtividades) : campanha.modoAcoesRemuneradas;
            const setMode = (k, v) => isOp ? set(`config_${k}`, { ...(campanha[`config_${k}`] || {}), modoAtividades: v }) : set("modoAcoesRemuneradas", v);
            const getAtivs = (k) => isOp ? (campanha[`config_${k}`]?.acoesAtivas || []) : (campanha.acoesAtivas || []);
            const setAtivs = (k, novas) => isOp ? set(`config_${k}`, { ...(campanha[`config_${k}`] || {}), acoesAtivas: novas }) : set("acoesAtivas", novas);
            const toggleAtiv = (k, id) => { const a = getAtivs(k); setAtivs(k, a.includes(id) ? a.filter(x => x !== id) : [...a, id]); };
            const getNomes = (k) => isOp ? (campanha[`config_${k}`]?.nomesPersonalizados || {}) : (campanha.nomesPersonalizados || {});
            const setNomes = (k, v) => isOp ? set(`config_${k}`, { ...(campanha[`config_${k}`] || {}), nomesPersonalizados: v }) : set("nomesPersonalizados", v);
            const mode = getMode(funcaoAtiva);
            const ativs = getAtivs(funcaoAtiva);
            const listaRapida = SELECAO_RAPIDA[funcaoAtiva] || [];
            return (
              <div className="vx-card" style={{ padding: 18, marginTop: 20 }}>
                <div style={{ marginBottom: 14 }}>
                  <b style={{ color: "var(--brand)" }}>Monte a rotina comercial</b><Tag obrigatorio={false} />
                  <div className="vx-mut" style={{ fontSize: 11.5, marginTop: 4 }}>Defina o que cada profissional fará na sua campanha.</div>
                </div>
                {/* Abas por função */}
                {funcoesParaRotina.length > 1 && (
                  <div style={{ display: "flex", gap: 0, borderBottom: "2px solid var(--border)", marginBottom: 14 }}>
                    {funcoesParaRotina.map((k) => {
                      const f = FUNCOES[k]; const ativa = funcaoAtiva === k;
                      return (
                        <button key={k} onClick={() => set("abaRotinaAtiva", k)} style={{
                          padding: "8px 16px", fontSize: 13, fontWeight: 600, cursor: "pointer",
                          color: ativa ? "#fff" : "var(--muted)", background: ativa ? "var(--brand)" : "transparent",
                          borderRadius: "8px 8px 0 0", border: "none",
                          marginBottom: -2, borderBottomWidth: 2, borderBottomStyle: "solid",
                          borderBottomColor: ativa ? "var(--brand)" : "transparent",
                        }}>{f?.nome || k}</button>
                      );
                    })}
                  </div>
                )}
                {/* Cards de modo */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: mode ? 16 : 0 }}>
                  {[
                    { id: "rapido", Icon: Zap, titulo: "Seleção rápida", desc: "Atividades recomendadas para esta função." },
                    { id: "personalizado", Icon: SlidersHorizontal, titulo: "Personalizado", desc: "Monte sua própria rotina comercial." },
                  ].map(({ id, Icon, titulo, desc }) => {
                    const sel = mode === id;
                    return (
                      <button key={id} type="button" onClick={() => setMode(funcaoAtiva, id)} style={{
                        display: "flex", flexDirection: "column", gap: 8, padding: 14, borderRadius: 10, cursor: "pointer", textAlign: "left", position: "relative",
                        border: `1.5px solid ${sel ? "var(--brand)" : "var(--border)"}`,
                        background: sel ? "var(--brand-50)" : "var(--surface)", transition: "border-color .15s, background .15s",
                      }}>
                        {sel && <div style={{ position: "absolute", top: 8, right: 8, width: 18, height: 18, borderRadius: "50%", background: "var(--brand)", display: "flex", alignItems: "center", justifyContent: "center" }}><Check size={10} color="#fff" /></div>}
                        <div style={{ width: 36, height: 36, borderRadius: 9, background: sel ? "var(--brand)" : "var(--brand-50)", border: sel ? "none" : "1px solid var(--brand-100)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                          <Icon size={18} color={sel ? "#fff" : "var(--brand)"} />
                        </div>
                        <div style={{ fontSize: 14, fontWeight: 700, color: sel ? "var(--brand)" : "var(--ink)" }}>{titulo}</div>
                        <div className="vx-mut" style={{ fontSize: 12, lineHeight: 1.5 }}>{desc}</div>
                      </button>
                    );
                  })}
                </div>
                {/* Seleção rápida — jornada vertical */}
                {mode === "rapido" && listaRapida.length > 0 && (
                  <div>
                    {listaRapida.map((a, idx) => {
                      const ativa = ativs.includes(a.id);
                      const AcIcon = ACOES_ICON_ROTINA[a.id] || ClipboardCheck;
                      const isLast = idx === listaRapida.length - 1;
                      return (
                        <div key={a.id} style={{ display: "flex", gap: 10, alignItems: "stretch" }}>
                          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 28, flexShrink: 0, paddingTop: 4 }}>
                            <div style={{ width: 26, height: 26, borderRadius: "50%", background: ativa ? "var(--brand)" : "var(--border)", color: ativa ? "#fff" : "var(--muted)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, fontWeight: 700, zIndex: 1, flexShrink: 0 }}>
                              {String(idx + 1).padStart(2, "0")}
                            </div>
                            {!isLast && <div style={{ width: 2, flex: 1, background: "var(--border)", margin: "3px 0" }} />}
                          </div>
                          <button type="button" onClick={() => toggleAtiv(funcaoAtiva, a.id)} style={{
                            flex: 1, display: "flex", alignItems: "center", gap: 12, padding: "12px 14px",
                            marginBottom: isLast ? 0 : 8,
                            border: `1.5px solid ${ativa ? "var(--brand)" : "var(--border)"}`,
                            background: ativa ? "var(--brand-50)" : "var(--surface)",
                            borderRadius: 10, cursor: "pointer", textAlign: "left", transition: "border-color .15s, background .15s",
                          }}>
                            <div style={{ width: 36, height: 36, borderRadius: 9, background: ativa ? "var(--brand)" : "var(--brand-50)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                              <AcIcon size={17} color={ativa ? "#fff" : "var(--brand)"} />
                            </div>
                            <div style={{ flex: 1 }}>
                              <div style={{ fontSize: 13.5, fontWeight: 600, color: ativa ? "var(--brand)" : "var(--ink)" }}>{a.nome}</div>
                              <div className="vx-mut" style={{ fontSize: 12, marginTop: 2 }}>{JORNADA_DESC[a.id] || ""}</div>
                            </div>
                            <div style={{ width: 20, height: 20, borderRadius: 5, border: `1.5px solid ${ativa ? "var(--brand)" : "var(--border)"}`, background: ativa ? "var(--brand)" : "transparent", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                              {ativa && <Check size={12} color="#fff" />}
                            </div>
                          </button>
                        </div>
                      );
                    })}
                    <button type="button" onClick={() => { setMode(funcaoAtiva, "personalizado"); const nId = `custom_${Date.now()}`; setAtivs(funcaoAtiva, [...ativs, nId]); }} style={{ marginTop: 10, width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "10px 14px", borderRadius: 10, border: "1.5px dashed var(--border)", background: "transparent", cursor: "pointer", fontSize: 13, color: "var(--brand)", fontWeight: 600 }}>
                      <Plus size={15} /> Adicionar atividade personalizada
                    </button>
                  </div>
                )}
                {/* Personalizado */}
                {mode === "personalizado" && (
                  <div>
                    <div className="vx-mut" style={{ fontSize: 12, marginBottom: 8 }}>Selecione atividades para esta função:</div>
                    <div style={{ display: "grid", gap: 6, marginBottom: 10 }}>
                      {listaRapida.map((a) => {
                        const ativa = ativs.includes(a.id);
                        const AcIcon = ACOES_ICON_ROTINA[a.id] || ClipboardCheck;
                        return (
                          <button key={a.id} type="button" onClick={() => toggleAtiv(funcaoAtiva, a.id)} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", border: `1.5px solid ${ativa ? "var(--brand)" : "var(--border)"}`, background: ativa ? "var(--brand-50)" : "var(--surface)", borderRadius: 8, cursor: "pointer", textAlign: "left" }}>
                            <AcIcon size={15} color={ativa ? "var(--brand)" : "var(--muted)"} />
                            <span style={{ flex: 1, fontSize: 13, fontWeight: ativa ? 600 : 400, color: ativa ? "var(--brand)" : "var(--text)" }}>{a.nome}</span>
                            <div style={{ width: 18, height: 18, borderRadius: 4, border: `1.5px solid ${ativa ? "var(--brand)" : "var(--border)"}`, background: ativa ? "var(--brand)" : "transparent", display: "flex", alignItems: "center", justifyContent: "center" }}>
                              {ativa && <Check size={11} color="#fff" />}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    {ativs.filter((id) => id.startsWith("custom_")).map((id) => {
                      const nomes = getNomes(funcaoAtiva);
                      return (
                        <div key={id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", border: "1px solid var(--brand)", background: "var(--brand-50)", borderRadius: 8, marginBottom: 6 }}>
                          <input className="vx-input" placeholder="Nome da atividade" style={{ flex: 1, padding: "4px 8px", fontSize: 13 }}
                            value={nomes[id] || ""} onChange={(e) => setNomes(funcaoAtiva, { ...nomes, [id]: e.target.value })} />
                          <button type="button" onClick={() => setAtivs(funcaoAtiva, ativs.filter((x) => x !== id))} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted)", padding: 2 }}><Trash2 size={14} /></button>
                        </div>
                      );
                    })}
                    <button type="button" onClick={() => { const nId = `custom_${Date.now()}`; setAtivs(funcaoAtiva, [...ativs, nId]); }} style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "10px 14px", borderRadius: 10, border: "1.5px dashed var(--border)", background: "transparent", cursor: "pointer", fontSize: 13, color: "var(--brand)", fontWeight: 600 }}>
                      <Plus size={15} /> Adicionar atividade personalizada
                    </button>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Modal Meu time */}
          {modalMeuTime && (
            <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.4)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
              onClick={(e) => { if (e.target === e.currentTarget) setModalMeuTime(false); }}>
              <div style={{ background: "#fff", borderRadius: 12, width: "100%", maxWidth: 540, maxHeight: "85vh", display: "flex", flexDirection: "column", overflow: "hidden" }}>
                <div style={{ padding: "20px 24px 0", flexShrink: 0 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                    <h3 style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>Selecionar do meu time</h3>
                    <button className="vx-btn vx-btn-ghost vx-btn-sm" onClick={() => setModalMeuTime(false)} style={{ padding: 3 }}><X size={18} /></button>
                  </div>
                  <p className="vx-mut" style={{ fontSize: 12.5, margin: "0 0 16px", lineHeight: 1.5 }}>Escolha os colaboradores que trabalharão nesta campanha e defina a função de cada um.</p>
                </div>
                <div style={{ flex: 1, overflowY: "auto", padding: "0 24px" }}>
                  {carregandoTime ? (
                    <div style={{ textAlign: "center", padding: 40, color: "var(--muted)" }}><Loader size={20} style={{ animation: "spin 1s linear infinite" }} /><div style={{ marginTop: 8, fontSize: 13 }}>Carregando colaboradores…</div></div>
                  ) : timeColaboradores.length === 0 ? (
                    <div style={{ textAlign: "center", padding: 40, color: "var(--muted)", fontSize: 13 }}>Nenhum colaborador ativo em Gestão interna → Meu time.</div>
                  ) : (
                    <div style={{ display: "grid", gap: 8 }}>
                      {timeColaboradores.map((m) => {
                        const selecionado = (campanha.colaboradoresVinculados || []).some((c) => c.id === m.id);
                        const initials = (m.name || "?").split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();
                        const funcao = timeFuncoes[m.id] || "";
                        return (
                          <div key={m.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", border: `1px solid ${selecionado ? "var(--brand)" : "var(--border)"}`, borderRadius: 10, background: selecionado ? "var(--brand-50)" : "var(--surface)", cursor: "pointer", transition: "border-color .15s, background .15s" }}
                            onClick={() => {
                              const atuais = campanha.colaboradoresVinculados || [];
                              if (selecionado) {
                                set("colaboradoresVinculados", atuais.filter((c) => c.id !== m.id));
                              } else {
                                set("colaboradoresVinculados", [...atuais, { id: m.id, nome: m.name, foto: m.photo || "", jobTitle: m.jobTitle || "", funcaoCampanha: timeFuncoes[m.id] || "" }]);
                              }
                            }}>
                            <div style={{ width: 36, height: 36, borderRadius: "50%", background: "var(--brand-50)", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: 13, color: "var(--brand)", flexShrink: 0, overflow: "hidden" }}>
                              {m.photo ? <img src={m.photo} alt={m.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : initials}
                            </div>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontSize: 13.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.name}</div>
                              <div className="vx-mut" style={{ fontSize: 12 }}>{m.jobTitle || "—"}</div>
                            </div>
                            {selecionado && (
                              <select className="vx-input" style={{ width: 140, fontSize: 11.5, height: 30, padding: "0 8px", flexShrink: 0 }}
                                value={funcao}
                                onClick={(e) => e.stopPropagation()}
                                onChange={(e) => {
                                  e.stopPropagation();
                                  const f = e.target.value;
                                  setTimeFuncoes((prev) => ({ ...prev, [m.id]: f }));
                                  set("colaboradoresVinculados", (campanha.colaboradoresVinculados || []).map((c) => c.id === m.id ? { ...c, funcaoCampanha: f } : c));
                                }}>
                                <option value="">Função na campanha</option>
                                <option value="SDR">SDR</option>
                                <option value="BDR">BDR</option>
                                <option value="Closer">Closer</option>
                                <option value="PAP">PAP</option>
                                <option value="Gestor">Gestor</option>
                                <option value="Suporte">Suporte</option>
                              </select>
                            )}
                            <div style={{ width: 20, height: 20, borderRadius: "50%", border: `2px solid ${selecionado ? "var(--brand)" : "var(--border)"}`, background: selecionado ? "var(--brand)" : "transparent", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                              {selecionado && <Check size={12} color="#fff" />}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                <div style={{ padding: "14px 24px", borderTop: "1px solid var(--border)", display: "flex", justifyContent: "space-between", alignItems: "center", flexShrink: 0 }}>
                  <span className="vx-mut" style={{ fontSize: 13 }}>{(campanha.colaboradoresVinculados || []).length} selecionado(s)</span>
                  <button className="vx-btn vx-btn-sm vx-btn-primary" style={{ background: "var(--brand)", borderColor: "var(--brand)" }} onClick={() => setModalMeuTime(false)}>
                    <Check size={13} /> Confirmar seleção
                  </button>
                </div>
              </div>
            </div>
          )}
          {/* Suporte aos profissionais */}
          {(() => {
            const sup = campanha.suporte || {};
            const canais = sup.canais || [];
            const setSup = (k, v) => set("suporte", { ...sup, [k]: v });
            const toggleCanal = (c) => setSup("canais", canais.includes(c) ? canais.filter((x) => x !== c) : [...canais, c]);
            const CANAIS_CONFIG = [
              { key: "chat", Icon: MessageCircle, label: "Chat da RYCS", desc: "Converse com os profissionais diretamente pela plataforma." },
              { key: "whatsapp", Icon: Phone, label: "WhatsApp", desc: "Disponibilize um número para dúvidas e orientações." },
              { key: "email", Icon: Mail, label: "E-mail", desc: "Receba dúvidas e solicitações por e-mail." },
            ];
            const DISP_OPTS = [
              { key: "comercial", label: "Horário comercial", desc: "Seg–Sex, 09h–18h" },
              { key: "sempre", label: "Todos os dias, a qualquer horário", desc: "24 horas por dia, 7 dias por semana" },
              { key: "personalizado", label: "Horário personalizado", desc: "Defina os dias e horários de atendimento" },
            ];
            const DIAS_SEMANA_SUP = [
              { id: "seg", label: "Seg" }, { id: "ter", label: "Ter" }, { id: "qua", label: "Qua" },
              { id: "qui", label: "Qui" }, { id: "sex", label: "Sex" }, { id: "sab", label: "Sáb" }, { id: "dom", label: "Dom" },
            ];
            const disp = sup.disponibilidade || "";
            const hor = sup.horariosPersonalizados || { dias: ["seg", "ter", "qua", "qui", "sex"], inicio: "09:00", fim: "18:00", fuso: "America/Sao_Paulo" };
            const setHor = (k, v) => setSup("horariosPersonalizados", { ...hor, [k]: v });
            return (
              <>
                <h2 style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)", margin: "28px 0 5px" }}>Suporte aos profissionais</h2>
                <p className="vx-mut" style={{ marginTop: 0, marginBottom: 12, fontSize: 13 }}>Defina como os profissionais poderão entrar em contato com sua empresa durante a campanha.</p>
                {CANAIS_CONFIG.map(({ key, Icon: Ic, label, desc }) => {
                  const sel = canais.includes(key);
                  const temInput = sel && (key === "whatsapp" || key === "email");
                  return (
                    <div key={key} style={{ marginBottom: temInput ? 0 : 8 }}>
                      <button type="button" onClick={() => toggleCanal(key)} style={{
                        display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", width: "100%", textAlign: "left",
                        border: `1px solid ${sel ? "var(--brand)" : "var(--border)"}`,
                        borderRadius: temInput ? "10px 10px 0 0" : 10,
                        background: sel ? "var(--brand-50)" : "var(--surface)", cursor: "pointer",
                        transition: "border-color .15s, background .15s",
                      }}>
                        <div style={{ width: 36, height: 36, borderRadius: 10, background: sel ? "var(--brand)" : "var(--surface-2)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                          <Ic size={18} color={sel ? "#fff" : "var(--muted)"} />
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13.5, fontWeight: 600, color: "var(--ink)" }}>{label}</div>
                          <div className="vx-mut" style={{ fontSize: 12, lineHeight: 1.4 }}>{desc}</div>
                        </div>
                        <div style={{ width: 20, height: 20, borderRadius: "50%", border: `2px solid ${sel ? "var(--brand)" : "var(--border)"}`, background: sel ? "var(--brand)" : "transparent", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                          {sel && <Check size={12} color="#fff" />}
                        </div>
                      </button>
                      {sel && key === "whatsapp" && (
                        <div style={{ padding: "12px 16px", border: "1px solid var(--brand)", borderTop: "none", borderRadius: "0 0 10px 10px", background: "var(--brand-50)", marginBottom: 8 }}>
                          <div className="vx-label" style={{ marginBottom: 6 }}>Número de WhatsApp para suporte</div>
                          {(() => {
                            const valorZap = mascaraWhatsapp(sup.whatsappSuporte !== undefined ? sup.whatsappSuporte : (emp.telefoneEmpresa || ""));
                            const incompleto = valorZap && !numeroWhatsappLink(valorZap);
                            return (<>
                              <input className="vx-input" type="tel" inputMode="tel" autoComplete="tel" placeholder="+55 (11) 90000-0000"
                                aria-label="Número de WhatsApp para suporte" aria-invalid={incompleto || undefined}
                                value={valorZap}
                                onChange={(e) => setSup("whatsappSuporte", mascaraWhatsapp(e.target.value))} />
                              {incompleto && <div style={{ fontSize: 12, color: "var(--red)", marginTop: 6 }}>Informe DDD e número completos, por exemplo +55 (15) 99272-6799.</div>}
                            </>);
                          })()}
                        </div>
                      )}
                      {sel && key === "email" && (
                        <div style={{ padding: "12px 16px", border: "1px solid var(--brand)", borderTop: "none", borderRadius: "0 0 10px 10px", background: "var(--brand-50)", marginBottom: 8 }}>
                          <div className="vx-label" style={{ marginBottom: 6 }}>E-mail para suporte</div>
                          <input className="vx-input" type="email" placeholder="suporte@empresa.com.br"
                            value={sup.emailSuporte !== undefined ? sup.emailSuporte : (emp.emailEmpresa || "")}
                            onChange={(e) => setSup("emailSuporte", e.target.value)} />
                        </div>
                      )}
                    </div>
                  );
                })}
                <div style={{ borderTop: "1px solid var(--border)", margin: "16px 0 12px" }} />
                <div style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 4 }}>Disponibilidade do suporte</div>
                <p className="vx-mut" style={{ fontSize: 12.5, margin: "0 0 12px" }}>Quando os profissionais poderão receber atendimento?</p>
                {DISP_OPTS.map(({ key, label, desc }) => (
                  <button key={key} type="button" onClick={() => setSup("disponibilidade", key)} style={{
                    display: "flex", alignItems: "center", gap: 12, padding: "12px 16px", width: "100%", textAlign: "left",
                    border: `1px solid ${disp === key ? "var(--brand)" : "var(--border)"}`, borderRadius: 10,
                    background: disp === key ? "var(--brand-50)" : "var(--surface)", cursor: "pointer", marginBottom: 6,
                    transition: "border-color .15s, background .15s",
                  }}>
                    <div style={{ width: 20, height: 20, borderRadius: "50%", border: `2px solid ${disp === key ? "var(--brand)" : "var(--border)"}`, background: disp === key ? "var(--brand)" : "transparent", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      {disp === key && <Check size={12} color="#fff" />}
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 13, fontWeight: 600 }}>{label}</div>
                      <div className="vx-mut" style={{ fontSize: 12 }}>{desc}</div>
                    </div>
                  </button>
                ))}
                {disp === "personalizado" && (
                  <div className="vx-card" style={{ padding: 14, marginTop: 4 }}>
                    <div className="vx-label" style={{ marginBottom: 8 }}>Dias de atendimento</div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 }}>
                      {DIAS_SEMANA_SUP.map((d) => {
                        const on = (hor.dias || []).includes(d.id);
                        return (
                          <button key={d.id} type="button"
                            onClick={() => setHor("dias", on ? (hor.dias || []).filter((x) => x !== d.id) : [...(hor.dias || []), d.id])}
                            style={{ padding: "6px 12px", borderRadius: 20, border: `1px solid ${on ? "var(--brand)" : "var(--border)"}`, background: on ? "var(--brand)" : "var(--surface)", color: on ? "#fff" : "var(--ink)", fontSize: 12.5, cursor: "pointer", fontWeight: on ? 600 : 400 }}>
                            {d.label}
                          </button>
                        );
                      })}
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
                      <label><div className="vx-label">Horário de início</div><input type="time" className="vx-input" value={hor.inicio || "09:00"} onChange={(e) => setHor("inicio", e.target.value)} /></label>
                      <label><div className="vx-label">Horário de fim</div><input type="time" className="vx-input" value={hor.fim || "18:00"} onChange={(e) => setHor("fim", e.target.value)} /></label>
                    </div>
                    <label><div className="vx-label">Fuso horário</div>
                      <select className="vx-input" value={hor.fuso || "America/Sao_Paulo"} onChange={(e) => setHor("fuso", e.target.value)}>
                        <option value="America/Sao_Paulo">Brasília (GMT-3)</option>
                        <option value="America/Manaus">Manaus (GMT-4)</option>
                        <option value="America/Belem">Belém (GMT-3)</option>
                        <option value="America/Recife">Recife (GMT-3)</option>
                        <option value="America/Fortaleza">Fortaleza (GMT-3)</option>
                        <option value="America/Cuiaba">Cuiabá (GMT-4)</option>
                        <option value="America/Porto_Velho">Porto Velho (GMT-4)</option>
                        <option value="America/Rio_Branco">Rio Branco (GMT-5)</option>
                        <option value="America/Noronha">Fernando de Noronha (GMT-2)</option>
                      </select>
                    </label>
                  </div>
                )}
              </>
            );
          })()}

          <div style={{ display: "flex", gap: 9, marginTop: 16 }}>
            <button className="vx-btn" onClick={() => setPasso(5)}><ArrowLeft size={14} /> Voltar</button>
            <button className="vx-btn vx-btn-primary" onClick={() => setPasso(7)}>Gestão e validação <ArrowRight size={14} /></button>
          </div>
        </>
      )}

      {/* ═══════════════════════ PASSO 7: GESTÃO E VALIDAÇÃO ═══════════════════════ */}
      {passo === 7 && campanha && (() => {
        const produtosSelecionados = campanha.produtosCampanha || [];
        const inicioCampanha = campanha.inicioCampanha || "imediato";
        const definirEncerramento = !!campanha.definirEncerramento;
        return (
          <>
            <h2 className="vx-disp" style={{ fontSize: 22, margin: "0 0 8px" }}>Gestão e validação</h2>
            <p className="vx-mut" style={{ marginTop: 0, marginBottom: 16, fontSize: 13 }}>Configure como a campanha será gerenciada e como os resultados serão aprovados.</p>

            {/* Duração da campanha */}
            <h2 style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)", margin: "28px 0 5px" }}>Quando sua campanha deve funcionar?</h2>
            <p className="vx-mut" style={{ marginTop: 0, marginBottom: 16, fontSize: 13 }}>Defina quando os profissionais poderão iniciar as atividades e por quanto tempo a campanha ficará ativa.</p>
            <div className="vx-card" style={{ padding: 22, marginTop: 0 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                {[
                  { id: "imediato", Icon: Zap, titulo: "Assim que for publicada", desc: "A campanha ficará disponível imediatamente após a publicação." },
                  { id: "programado", Icon: CalendarClock, titulo: "Programar início", desc: "Escolha uma data para iniciar sua campanha." },
                ].map(({ id, Icon, titulo, desc }) => {
                  const sel = inicioCampanha === id;
                  return (
                    <div key={id} onClick={() => set("inicioCampanha", id)} style={{ display: "flex", alignItems: "flex-start", gap: 12, padding: "14px 16px", borderRadius: 12, border: `1.5px solid ${sel ? "var(--brand)" : "var(--border)"}`, background: sel ? "var(--brand-50)" : "var(--surface)", cursor: "pointer", transition: "all .15s" }}>
                      <div style={{ width: 36, height: 36, borderRadius: 8, background: sel ? "var(--brand)" : "var(--border)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, marginTop: 1 }}>
                        <Icon size={17} color={sel ? "#fff" : "var(--muted)"} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 700, color: sel ? "var(--brand)" : "var(--ink)", marginBottom: 3 }}>{titulo}</div>
                        <div className="vx-mut" style={{ fontSize: 12, lineHeight: 1.4 }}>{desc}</div>
                      </div>
                      <CheckCircle2 size={18} color={sel ? "var(--brand)" : "var(--border)"} style={{ flexShrink: 0, marginTop: 2 }} />
                    </div>
                  );
                })}
              </div>
              {inicioCampanha === "programado" && (
                <div style={{ marginTop: 14 }}>
                  <label>
                    <div className="vx-label">Data de início</div>
                    <input className="vx-input" type="date" value={campanha.dataInicioCampanha || ""} onChange={(e) => set("dataInicioCampanha", e.target.value)} style={{ maxWidth: 220 }} />
                  </label>
                </div>
              )}
              <hr style={{ margin: "16px 0 14px", border: "none", borderTop: "1px solid var(--border)" }} />
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                <span style={{ fontSize: 13.5, fontWeight: 600, color: "var(--ink)" }}>Definir uma data de encerramento</span>
                <button type="button" onClick={() => set("definirEncerramento", !definirEncerramento)}
                  style={{ width: 44, height: 24, borderRadius: 12, border: "none", cursor: "pointer", position: "relative", background: definirEncerramento ? "var(--brand)" : "var(--border)", transition: "background .2s", flexShrink: 0 }}>
                  <span style={{ position: "absolute", top: 3, left: definirEncerramento ? 23 : 3, width: 18, height: 18, borderRadius: 9, background: "#fff", transition: "left .2s", display: "block", boxShadow: "0 1px 3px rgba(0,0,0,.2)" }} />
                </button>
              </div>
              {definirEncerramento ? (
                <div style={{ marginTop: 12 }}>
                  <label>
                    <div className="vx-label">Data de encerramento</div>
                    <input className="vx-input" type="date" value={campanha.dataEncerramentoCampanha || ""} onChange={(e) => set("dataEncerramentoCampanha", e.target.value)} style={{ maxWidth: 220 }} />
                  </label>
                </div>
              ) : (
                <p className="vx-mut" style={{ marginTop: 10, marginBottom: 0, fontSize: 12.5, lineHeight: 1.5 }}>A campanha permanecerá ativa até ser pausada, encerrada ou atingir o limite financeiro disponível para novas atividades.</p>
              )}
            </div>

            {/* Produtos e serviços */}
            <h2 style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)", margin: "28px 0 5px" }}>O que será comercializado?</h2>
            <p className="vx-mut" style={{ marginTop: 0, marginBottom: 16, fontSize: 13 }}>Selecione ou cadastre os produtos e serviços que serão oferecidos nesta campanha.</p>
            {(() => {
              const selecionados = campanha.produtosCampanha || [];
              const isSel = (p) => selecionados.some((s) => s.id ? s.id === p.id : s.nome === p.nome);
              const toggleProd = (p) => {
                if (isSel(p)) set("produtosCampanha", selecionados.filter((s) => s.id ? s.id !== p.id : s.nome !== p.nome));
                else set("produtosCampanha", [...selecionados, p]);
              };
              const abrirForm = () => { setMostrarFormProduto(true); setNovoProduto({ tipoProduto: "produto", nome: "", tipoPreco: "fixo", preco: 0, descricao: "" }); };
              const fecharForm = () => { setMostrarFormProduto(false); setBuscaProduto(""); };
              const cadastrarESel = async () => {
                if (!novoProduto.nome.trim()) return;
                setSalvandoProduto(true);
                try {
                  const r = await api("/company-info", {
                    secao: "produtos", tipo: "produto",
                    titulo: novoProduto.nome.trim(),
                    descricao: novoProduto.descricao.trim(),
                    dados: { tipoProduto: novoProduto.tipoProduto, tipoPreco: novoProduto.tipoPreco, preco: novoProduto.preco > 0 ? money(novoProduto.preco) : "", precoNumerico: novoProduto.preco },
                  });
                  if (r?.id) {
                    const item = { id: r.id, nome: r.titulo, preco: novoProduto.preco, tipoPreco: novoProduto.tipoPreco, tipoProduto: novoProduto.tipoProduto };
                    setCatalogoProdutos((prev) => [...prev, item]);
                    set("produtosCampanha", [...selecionados, item]);
                    fecharForm();
                  }
                } finally { setSalvandoProduto(false); }
              };
              const filtrados = buscaProduto.trim()
                ? catalogoProdutos.filter((p) => p.nome.toLowerCase().includes(buscaProduto.toLowerCase()))
                : catalogoProdutos;
              const IconTipo = (tp) => tp === "servico" ? Wrench : Package;
              const labelTipo = (tp) => tp === "servico" ? "Serviço" : "Produto";
              return (
                <div className="vx-card" style={{ padding: 0, overflow: "hidden" }}>
                  {/* Cabeçalho */}
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 18px", borderBottom: "1px solid var(--border)" }}>
                    <div>
                      <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--ink)" }}>Produtos e serviços</div>
                      <div className="vx-mut" style={{ fontSize: 12 }}>{selecionados.length} selecionado(s)</div>
                    </div>
                    <button type="button" onClick={abrirForm} style={{ display: "flex", alignItems: "center", gap: 6, padding: "7px 14px", borderRadius: 20, border: "1.5px solid var(--border)", background: "var(--surface)", fontSize: 13, fontWeight: 600, color: "var(--ink)", cursor: "pointer" }}>
                      <Plus size={14} /> Cadastrar novo
                    </button>
                  </div>

                  {/* Formulário de novo produto */}
                  {mostrarFormProduto && (
                    <div style={{ padding: "18px 18px 14px", borderBottom: "1px solid var(--border)", background: "var(--surface-2, #F9FAFB)" }}>
                      <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--ink)", marginBottom: 12 }}>Novo produto ou serviço</div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 12 }}>
                        {[{ id: "produto", label: "Produto", Icon: Package }, { id: "servico", label: "Serviço", Icon: Wrench }].map(({ id, label, Icon }) => {
                          const sel = novoProduto.tipoProduto === id;
                          return (
                            <div key={id} onClick={() => setNovoProduto((p) => ({ ...p, tipoProduto: id }))}
                              style={{ display: "flex", alignItems: "center", gap: 10, padding: "11px 14px", borderRadius: 10, border: `1.5px solid ${sel ? "var(--brand)" : "var(--border)"}`, background: sel ? "var(--brand-50)" : "var(--surface)", cursor: "pointer", transition: "all .15s" }}>
                              <Icon size={16} color={sel ? "var(--brand)" : "var(--muted)"} />
                              <span style={{ fontSize: 13.5, fontWeight: 600, color: sel ? "var(--brand)" : "var(--ink)" }}>{label}</span>
                              {sel && <Check size={14} color="var(--brand)" style={{ marginLeft: "auto" }} />}
                            </div>
                          );
                        })}
                      </div>
                      <div style={{ marginBottom: 10 }}>
                        <div className="vx-label">Nome</div>
                        <input className="vx-input" placeholder="Ex.: Plano Pro" value={novoProduto.nome} onChange={(e) => setNovoProduto((p) => ({ ...p, nome: e.target.value }))} />
                      </div>
                      <div style={{ marginBottom: 10 }}>
                        <div className="vx-label">Tipo de preço</div>
                        <div style={{ display: "flex", gap: 8 }}>
                          {[{ id: "fixo", label: "Valor fixo" }, { id: "ticket_medio", label: "Ticket médio estimado" }].map(({ id, label }) => {
                            const sel = novoProduto.tipoPreco === id;
                            return (
                              <button key={id} type="button" onClick={() => setNovoProduto((p) => ({ ...p, tipoPreco: id }))}
                                style={{ flex: 1, padding: "8px 12px", borderRadius: 8, border: `1.5px solid ${sel ? "var(--brand)" : "var(--border)"}`, background: sel ? "var(--brand-50)" : "var(--surface)", fontSize: 12.5, fontWeight: sel ? 700 : 400, color: sel ? "var(--brand)" : "var(--ink)", cursor: "pointer", transition: "all .15s" }}>
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <div style={{ marginBottom: 10 }}>
                        <div className="vx-label">{novoProduto.tipoPreco === "ticket_medio" ? "Ticket médio estimado" : "Valor de venda"}</div>
                        <CampoOrcamento value={novoProduto.preco} onChange={(v) => setNovoProduto((p) => ({ ...p, preco: v }))} />
                      </div>
                      <div style={{ marginBottom: 12 }}>
                        <div className="vx-label">Descrição <span className="vx-mut" style={{ fontWeight: 400 }}>(opcional)</span></div>
                        <textarea className="vx-input" rows={2} placeholder="Breve descrição do produto ou serviço" value={novoProduto.descricao} onChange={(e) => setNovoProduto((p) => ({ ...p, descricao: e.target.value }))} style={{ resize: "vertical" }} />
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 7, padding: "8px 10px", background: "var(--brand-50)", borderRadius: 8, marginBottom: 14, border: "1px solid var(--brand-100)" }}>
                        <Info size={13} color="var(--brand)" style={{ flexShrink: 0 }} />
                        <span className="vx-mut" style={{ fontSize: 11.5 }}>Este cadastro também ficará disponível no catálogo de produtos e serviços da sua empresa para futuras campanhas.</span>
                      </div>
                      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                        <button type="button" onClick={fecharForm} className="vx-btn" style={{ fontSize: 13 }}>Cancelar</button>
                        <button type="button" onClick={cadastrarESel} disabled={!novoProduto.nome.trim() || salvandoProduto} className="vx-btn vx-btn-primary" style={{ fontSize: 13 }}>
                          {salvandoProduto ? <><Loader size={13} /> Salvando…</> : "Cadastrar e selecionar"}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Lista de produtos */}
                  {catalogoProdutos.length === 0 && !mostrarFormProduto ? (
                    <div style={{ padding: "36px 24px", display: "flex", flexDirection: "column", alignItems: "center", gap: 12, border: "1.5px dashed var(--border)", borderRadius: 12, margin: 16 }}>
                      <div style={{ width: 56, height: 56, borderRadius: 14, background: "var(--brand-50)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                        <Package size={26} color="var(--brand)" />
                      </div>
                      <div style={{ textAlign: "center" }}>
                        <div style={{ fontSize: 15, fontWeight: 700, color: "var(--ink)", marginBottom: 4 }}>Nenhum produto ou serviço cadastrado</div>
                        <div className="vx-mut" style={{ fontSize: 13 }}>Adicione seu primeiro produto ou serviço sem sair desta página.</div>
                      </div>
                      <button type="button" onClick={abrirForm} style={{ display: "flex", alignItems: "center", gap: 7, padding: "11px 24px", borderRadius: 24, background: "var(--ink)", color: "#fff", border: "none", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>
                        <Plus size={15} /> Adicionar produto ou serviço
                      </button>
                    </div>
                  ) : catalogoProdutos.length > 0 ? (
                    <div style={{ padding: "12px 16px 0" }}>
                      {catalogoProdutos.length >= 5 && (
                        <div style={{ position: "relative", marginBottom: 10 }}>
                          <Search size={14} color="var(--muted)" style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)" }} />
                          <input className="vx-input" placeholder="Buscar produto ou serviço…" value={buscaProduto} onChange={(e) => setBuscaProduto(e.target.value)} style={{ paddingLeft: 32, fontSize: 13 }} />
                        </div>
                      )}
                      <div style={{ display: "flex", flexDirection: "column", gap: 6, paddingBottom: 12 }}>
                        {filtrados.map((p) => {
                          const sel = isSel(p);
                          const IcP = IconTipo(p.tipoProduto);
                          return (
                            <div key={p.id || p.nome} onClick={() => toggleProd(p)} style={{ display: "flex", alignItems: "center", gap: 12, padding: "11px 14px", borderRadius: 10, border: `1.5px solid ${sel ? "var(--brand)" : "var(--border)"}`, background: sel ? "var(--brand-50)" : "var(--surface)", cursor: "pointer", transition: "all .15s" }}>
                              <div style={{ width: 34, height: 34, borderRadius: 8, background: sel ? "var(--brand)" : "var(--border)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                                <IcP size={16} color={sel ? "#fff" : "var(--muted)"} />
                              </div>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ fontSize: 13.5, fontWeight: 600, color: sel ? "var(--brand)" : "var(--ink)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.nome}</div>
                                <div className="vx-mut" style={{ fontSize: 11.5 }}>{labelTipo(p.tipoProduto)}{p.tipoPreco === "ticket_medio" ? " · ticket médio" : ""}</div>
                              </div>
                              {p.preco > 0 && <span className="vx-mono" style={{ fontSize: 13, fontWeight: 600, color: sel ? "var(--brand)" : "var(--ink)", flexShrink: 0 }}>{money(p.preco)}</span>}
                              <div style={{ width: 20, height: 20, borderRadius: 10, border: `2px solid ${sel ? "var(--brand)" : "var(--border)"}`, background: sel ? "var(--brand)" : "transparent", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, transition: "all .15s" }}>
                                {sel && <Check size={11} color="#fff" />}
                              </div>
                            </div>
                          );
                        })}
                        {filtrados.length === 0 && buscaProduto && (
                          <div className="vx-mut" style={{ textAlign: "center", padding: "16px 0", fontSize: 13 }}>Nenhum produto encontrado para "{buscaProduto}"</div>
                        )}
                      </div>
                    </div>
                  ) : null}

                  {/* Rodapé */}
                  <div style={{ display: "flex", alignItems: "center", gap: 7, padding: "10px 18px", borderTop: "1px solid var(--border)", background: "var(--surface-2, #F9FAFB)" }}>
                    <BarChart3 size={13} color="var(--brand)" style={{ flexShrink: 0 }} />
                    <span className="vx-mut" style={{ fontSize: 11.5 }}>Os valores cadastrados serão utilizados pela IA na projeção de faturamento da campanha.</span>
                  </div>
                </div>
              );
            })()}

            <div style={{ display: "flex", gap: 9, marginTop: 16 }}>
              <button className="vx-btn" onClick={() => setPasso(6)}><ArrowLeft size={14} /> Voltar</button>
              <button className="vx-btn vx-btn-primary" onClick={() => setPasso(8)}>Pagamentos <ArrowRight size={14} /></button>
            </div>
          </>
        );
      })()}

      {/* ═══════════════════════ PASSO 8: PAGAMENTOS ═══════════════════════ */}
      {passo === 8 && campanha && (() => {
        const orcamentoAtual = Number(campanha.orcamento) || 0;
        const precisaAdicionar = orcamentoAtual > disponivel ? orcamentoAtual - disponivel : 0;
        const entradasProj = entradaDaCampanha(campanha, emp);
        const projecao = calcularFunilProjecao(entradasProj);
        const ticketMedioEstimado = entradasProj.ticketMensal;
        const funcoesList = campanha.estruturaComercial === "operacao"
          ? (campanha.funcoesOperacao || [])
          : campanha.funcao ? [campanha.funcao] : [];
        const gestaoModo = campanha.gestaoOperacionalModo || "automatico";
        const ICONE_FUNCAO = { sdr: Footprints, bdr: Globe, closer: Target, pap: MapPin };

        return (
        <>
          <h2 className="vx-disp" style={{ fontSize: 22, margin: "0 0 8px" }}>Pagamentos</h2>
          <p className="vx-mut" style={{ marginTop: 0, marginBottom: 16, fontSize: 13 }}>
            Defina seu investimento e descubra o potencial da sua campanha.
          </p>

          {/* ── Remuneração da jornada ── */}
          {funcoesList.length > 0 && (() => {
            const funcaoRemAtiva = campanha.abaRemuneracaoAtiva || funcoesList[0];
            const isOp = campanha.estruturaComercial === "operacao";
            const getAtivsRem = (k) => isOp ? (campanha[`config_${k}`]?.acoesAtivas || []) : (campanha.acoesAtivas || []);
            const getTarefa = (k, id) => isOp ? Number(campanha[`config_${k}`]?.tarefas?.[id] || 0) : Number(campanha.tarefas?.[id] || 0);
            const setTarefa = (k, id, v) => {
              if (isOp) { const cfg = campanha[`config_${k}`] || {}; set(`config_${k}`, { ...cfg, tarefas: { ...(cfg.tarefas || {}), [id]: v } }); }
              else { set("tarefas", { ...campanha.tarefas, [id]: v }); }
            };
            const getLiberacao = (k) => isOp ? (campanha[`config_${k}`]?.aprovacaoPagamentos || "manual") : (campanha.aprovacaoPagamentos || "manual");
            const setLiberacao = (k, v) => {
              if (isOp) { const cfg = campanha[`config_${k}`] || {}; set(`config_${k}`, { ...cfg, aprovacaoPagamentos: v }); }
              else { set("aprovacaoPagamentos", v); }
            };
            // A rotina comercial é opcional: as atividades remuneradas também
            // podem ser escolhidas aqui, direto na remuneração.
            const addAtivRem = (k, id) => {
              if (isOp) { const cfg = campanha[`config_${k}`] || {}; set(`config_${k}`, { ...cfg, acoesAtivas: [...(cfg.acoesAtivas || []), id] }); }
              else set("acoesAtivas", [...(campanha.acoesAtivas || []), id]);
            };
            const removerAtivRem = (k, id) => {
              if (isOp) { const cfg = campanha[`config_${k}`] || {}; const t = { ...(cfg.tarefas || {}) }; delete t[id]; set(`config_${k}`, { ...cfg, acoesAtivas: (cfg.acoesAtivas || []).filter((x) => x !== id), tarefas: t }); }
              else { const t = { ...(campanha.tarefas || {}) }; delete t[id]; setCampanha((c) => ({ ...c, acoesAtivas: (c.acoesAtivas || []).filter((x) => x !== id), tarefas: t })); }
            };
            const acoesRem = getAtivsRem(funcaoRemAtiva);
            const sugeridasRem = SUGESTOES_ACOES[funcaoRemAtiva] || [];
            const paraAdicionar = [...ACOES_DISPONIVEIS]
              .filter((a) => !acoesRem.includes(a.id))
              .sort((a, b) => (sugeridasRem.includes(b.id) ? 1 : 0) - (sugeridasRem.includes(a.id) ? 1 : 0));
            const liberacao = getLiberacao(funcaoRemAtiva);
            const nomeAcao = (id) => ACOES_DISPONIVEIS.find((a) => a.id === id)?.nome || ACOES[id]?.nome || id;
            const regraAcao = (id) => ACOES[id]?.regra || "Critérios definidos pela RYCS de acordo com as evidências exigidas.";
            return (
              <>
                <h2 data-pendencia="tarefas" className="vx-disp" style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)", margin: "28px 0 6px" }}>Remuneração da jornada</h2>
                <p className="vx-mut" style={{ marginTop: 0, marginBottom: 16, fontSize: 13 }}>Defina quanto cada profissional receberá pelas atividades da campanha.</p>

                {/* Banner IA */}
                <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "14px 16px", background: "var(--brand-50)", border: "1px solid var(--brand-100)", borderRadius: 12, marginTop: 10 }}>
                  <div style={{ width: 40, height: 40, borderRadius: 10, background: "var(--brand)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <Bot size={20} color="#fff" />
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--brand)" }}>Remuneração inteligente</div>
                    <div className="vx-mut" style={{ fontSize: 12 }}>Receba sugestões de valores de acordo com as atividades, complexidade e perfil da sua operação.</div>
                  </div>
                  <button className="vx-btn vx-btn-sm vx-btn-primary" style={{ whiteSpace: "nowrap", flexShrink: 0 }} disabled={recomendandoAtividades} onClick={recomendarAtividades}>
                    {recomendandoAtividades ? <><Loader size={12} style={{ animation: "spin 1s linear infinite" }} /> Sugerindo…</> : <><Sparkles size={12} /> Sugerir valores com IA</>}
                  </button>
                </div>

                {/* Cards de função */}
                {funcoesList.length > 1 && (
                  <div style={{ display: "grid", gridTemplateColumns: `repeat(${funcoesList.length}, 1fr)`, gap: 8, marginTop: 10 }}>
                    {funcoesList.map((k) => {
                      const f = FUNCOES[k];
                      const FuncIc = { sdr: CalendarCheck, bdr: Target, closer: BadgeDollarSign, pap: Footprints }[k] || Users;
                      const ativa = funcaoRemAtiva === k;
                      const qtd = getAtivsRem(k).length;
                      return (
                        <button key={k} type="button" onClick={() => set("abaRemuneracaoAtiva", k)} style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 14px", border: `1.5px solid ${ativa ? "var(--brand)" : "var(--border)"}`, background: ativa ? "var(--brand-50)" : "var(--surface)", borderRadius: 10, cursor: "pointer", textAlign: "left", transition: "border-color .15s, background .15s", position: "relative" }}>
                          <div style={{ width: 36, height: 36, borderRadius: 9, background: ativa ? "var(--brand)" : "var(--brand-50)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                            <FuncIc size={17} color={ativa ? "#fff" : "var(--brand)"} />
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 13, fontWeight: 700, color: ativa ? "var(--brand)" : "var(--ink)" }}>{f?.nome || k}</div>
                            <div className="vx-mut" style={{ fontSize: 11.5 }}>{qtd} {qtd === 1 ? "atividade" : "atividades"}</div>
                          </div>
                          {ativa && <div style={{ width: 16, height: 16, borderRadius: "50%", background: "var(--brand)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Check size={9} color="#fff" /></div>}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Painel de remuneração */}
                {acoesRem.length > 0 ? (
                  <div style={{ marginTop: 10, border: "1px solid var(--border)", borderRadius: 12, overflow: "hidden", background: "var(--surface)" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 16px", background: "var(--brand-50)", borderBottom: "1px solid var(--border)" }}>
                      <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)" }}>Atividades remuneradas</span>
                      <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)" }}>Valor por resultado</span>
                    </div>
                    {acoesRem.map((id, idx) => {
                      const AcIcon = ACOES_ICON_ROTINA[id] || ClipboardCheck;
                      const val = getTarefa(funcaoRemAtiva, id);
                      const isVenda = id === "venda";
                      const tipoRem = isOp ? (campanha[`config_${funcaoRemAtiva}`]?.vendaTipoRemuneracao || "fixo") : (campanha.vendaTipoRemuneracao || "fixo");
                      const isComissao = isVenda && tipoRem === "percentual";
                      return (
                        <div key={id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 16px", borderTop: idx > 0 ? "1px solid var(--border)" : "none" }}>
                          <div style={{ width: 32, height: 32, borderRadius: 8, background: "var(--brand-50)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                            <AcIcon size={15} color="var(--brand)" />
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 13.5, fontWeight: 600, color: "var(--ink)" }}>{nomeAcao(id)}</div>
                            <PopoverVerificacao texto={regraAcao(id)} />
                          </div>
                          <div style={{ textAlign: "right", flexShrink: 0 }}>
                            <div style={{ width: 110 }}>
                              <div style={{ position: "relative" }}>
                                <input className="vx-input vx-mono" type="number" min="0" step="0.5" value={val || ""} placeholder="0"
                                  onChange={(e) => setTarefa(funcaoRemAtiva, id, Number(e.target.value))}
                                  style={{ paddingRight: 32, textAlign: "right" }} />
                                <span style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", color: "var(--muted)", fontSize: 11, pointerEvents: "none" }}>{isComissao ? "%" : "R$"}</span>
                              </div>
                            </div>
                            <div className="vx-mut" style={{ fontSize: 10.5, marginTop: 2 }}>{isComissao ? "Comissão (%)" : "Valor em R$"}</div>
                          </div>
                          <button type="button" className="vx-btn vx-btn-ghost vx-btn-sm" style={{ minWidth: 44, minHeight: 44, padding: 0, flexShrink: 0 }}
                            aria-label={`Remover ${nomeAcao(id)}`} title="Remover atividade" onClick={() => removerAtivRem(funcaoRemAtiva, id)}>
                            <X size={14} aria-hidden="true" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : null}

                {paraAdicionar.length > 0 && (
                  <div style={{ marginTop: 10, padding: 14, background: "var(--brand-50)", borderRadius: 10, border: "1px solid var(--brand-100)" }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: "var(--ink)", marginBottom: 4 }}>
                      {acoesRem.length ? "Adicionar outra atividade remunerada" : "Quais atividades você quer remunerar?"}
                    </div>
                    {!acoesRem.length && <div className="vx-mut" style={{ fontSize: 12.5, marginBottom: 8 }}>Escolha aqui mesmo; a rotina comercial é opcional.</div>}
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 6 }}>
                      {paraAdicionar.map((a) => (
                        <button key={a.id} type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44, gap: 6 }}
                          onClick={() => addAtivRem(funcaoRemAtiva, a.id)}>
                          <Plus size={13} aria-hidden="true" /> {a.nome}{sugeridasRem.includes(a.id) ? <span className="vx-mut" style={{ fontSize: 11 }}> · sugerida</span> : null}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Liberação de pagamentos */}
                <div style={{ marginTop: 12, display: "grid", gap: 8 }}>
                  {[
                    { id: "automatica", Icon: Zap, titulo: "Liberação automática", desc: "O pagamento é liberado após a comprovação e validação da atividade." },
                    { id: "manual", Icon: UserCheck, titulo: "Liberação manual", desc: "Você revisa os resultados comprovados e autoriza cada pagamento." },
                  ].map(({ id, Icon, titulo, desc }) => {
                    const sel = liberacao === id;
                    return (
                      <button key={id} type="button" onClick={() => setLiberacao(funcaoRemAtiva, id)} style={{ display: "flex", alignItems: "center", gap: 14, padding: "14px 16px", border: `1.5px solid ${sel ? "var(--brand)" : "var(--border)"}`, background: sel ? "var(--brand-50)" : "var(--surface)", borderRadius: 10, cursor: "pointer", textAlign: "left", transition: "border-color .15s, background .15s" }}>
                        <div style={{ width: 36, height: 36, borderRadius: 9, background: sel ? "var(--brand)" : "var(--brand-50)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                          <Icon size={17} color={sel ? "#fff" : "var(--brand)"} />
                        </div>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: 14, fontWeight: 700, color: sel ? "var(--brand)" : "var(--ink)" }}>{titulo}</div>
                          <div className="vx-mut" style={{ fontSize: 12, marginTop: 2 }}>{desc}</div>
                        </div>
                        {sel && <div style={{ width: 20, height: 20, borderRadius: "50%", background: "var(--brand)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Check size={11} color="#fff" /></div>}
                      </button>
                    );
                  })}
                </div>
                <div style={{ marginTop: 10, padding: "10px 12px", background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8, display: "flex", alignItems: "flex-start", gap: 8 }}>
                  <ShieldCheck size={14} color="var(--muted)" style={{ flexShrink: 0, marginTop: 1 }} />
                  <span className="vx-mut" style={{ fontSize: 11.5 }}>Independentemente da modalidade escolhida, todas as atividades precisam respeitar as regras de comprovação da RYCS.</span>
                </div>
              </>
            );
          })()}

          {/* 1. Saldo disponível */}
          <div className="vx-card" style={{ padding: 18, marginTop: 20, background: "linear-gradient(135deg, var(--brand-50) 0%, var(--surface) 100%)", border: "1.5px solid var(--brand-100)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Wallet size={20} color="var(--brand)" />
              <div>
                <div className="vx-mut" style={{ fontSize: 11.5 }}>Saldo disponível na conta</div>
                <div className="vx-disp vx-mono" style={{ fontSize: 22, fontWeight: 700, color: "var(--brand)" }}>{money(disponivel)}</div>
              </div>
            </div>
          </div>

          {/* 2. Quanto investir */}
          <div className="vx-card" style={{ padding: 22, marginTop: 14 }} data-pendencia="orcamento">
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)", marginBottom: 4 }}>Quanto você deseja investir? <Tag obrigatorio={true} /></div>
              <div className="vx-mut" style={{ fontSize: 12.5 }}>Esse é o limite total que a empresa autoriza para esta campanha.</div>
            </div>
            <CampoOrcamento value={orcamentoAtual} onChange={(v) => set("orcamento", v)} />
            {precisaAdicionar > 0 && (
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginTop: 12, padding: "10px 14px", background: "rgba(245,158,11,0.06)", border: "1px solid rgba(245,158,11,0.3)", borderRadius: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <AlertCircle size={15} color="var(--amber, #F59E0B)" style={{ flexShrink: 0 }} />
                  <div className="vx-mut" style={{ fontSize: 12.5 }}>
                    Saldo insuficiente. Faltam <b className="vx-mono">{money(precisaAdicionar)}</b> para cobrir essa verba.
                  </div>
                </div>
                <button className="vx-btn vx-btn-sm vx-btn-primary" style={{ whiteSpace: "nowrap", flexShrink: 0 }} onClick={() => setModalSaldoAberto(true)}>
                  <Plus size={13} /> Adicionar saldo
                </button>
              </div>
            )}
            {modalSaldoAberto && (
              <ModalSaldo emp={emp} aviso={aviso} aoConfirmar={() => { setModalSaldoAberto(false); window.location.reload(); }} onFechar={() => setModalSaldoAberto(false)} />
            )}
          </div>

          {/* 4. Projeção de resultados com IA */}
          <div className="vx-card" style={{ padding: 22, marginTop: 14 }}>
            <div style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: "var(--ink)", marginBottom: 4 }}>
                <Sparkles size={15} style={{ marginRight: 6, verticalAlign: -2, color: "var(--brand)" }} />Projeção de resultados com IA
              </div>
              <div className="vx-mut" style={{ fontSize: 12.5 }}>
                {orcamentoAtual > 0 ? "Baseado no investimento e benchmarks comerciais." : "Defina o investimento para ver a projeção."}
              </div>
            </div>
            {(() => {
              const f = projecao.funil;
              const fin = projecao.financeiro;
              const ep = entradasProj;
              const pctTxt = (v) => `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
              const num = (v) => v.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
              const origemTaxas = `Planilha RYCS — canal ${ep.canal}`;
              const origemDados = ep.ticketOrigem === "produtos" ? "Preço informado nos produtos da campanha"
                : "Sem preço — informe o preço dos produtos da campanha";
              const semCusto = orcamentoAtual > 0 && !f.baseVerba;
              const temTicket = ticketMedioEstimado > 0;
              const kpiTooltips = {
                "Contatos trabalhados": {
                  formula: `${money(orcamentoAtual)} ÷ ${money(f.custoPorContatoUsado)} = ${num(f.contatos)}`,
                  explicacao: `A verba dividida pelo custo esperado de cada contato, somando tudo o que a campanha paga por ação: por contato ${money(ep.ganhoSdrContato + ep.ganhoExtraContato)}, agendamento ${money(ep.ganhoSdrAgendamento)} × ${pctTxt(ep.pctAgenda)}, reunião realizada ${money(ep.ganhoCloserReuniao)} × ${pctTxt(ep.pctAgenda * ep.pctComparece)} e venda ${money(ep.ganhoCloserVenda)} × ${pctTxt(ep.pctAgenda * ep.pctComparece * ep.pctFecha)}.`,
                  taxa: `Custo por contato: ${money(f.custoPorContatoUsado)}`,
                  origem: "Valores das tarefas da campanha",
                },
                "Reuniões agendadas": {
                  formula: `${num(f.contatos)} contatos × ${pctTxt(ep.pctAgenda)} = ${num(f.agendamentos)}`,
                  explicacao: `De cada contato trabalhado, ${pctTxt(ep.pctAgenda)} marcam reunião.`,
                  taxa: `% que agenda: ${pctTxt(ep.pctAgenda)}`,
                  origem: origemTaxas,
                },
                "Reuniões realizadas": {
                  formula: `${num(f.agendamentos)} agendadas × ${pctTxt(ep.pctComparece)} = ${num(f.reunioesRealizadas)}`,
                  explicacao: `Dos agendamentos, ${pctTxt(ep.pctComparece)} comparecem à reunião.`,
                  taxa: `% que comparece: ${pctTxt(ep.pctComparece)}`,
                  origem: origemTaxas,
                },
                "Vendas estimadas": {
                  formula: `${num(f.reunioesRealizadas)} reuniões × ${pctTxt(ep.pctFecha)} = ${num(f.vendas)}`,
                  explicacao: `Das reuniões realizadas, ${pctTxt(ep.pctFecha)} viram venda.`,
                  taxa: `% que fecha: ${pctTxt(ep.pctFecha)}`,
                  origem: origemTaxas,
                },
                "Custo por venda": {
                  formula: `${money(fin.custoTotal)} ÷ ${num(f.vendas)} vendas = ${money(fin.cac)}`,
                  explicacao: `Custo total dividido pelas vendas: contatos e SDRs ${money(fin.custoMidia + fin.custoSdrs)}, closers ${money(fin.custoClosers)}, taxas e impostos ${money(fin.taxasImpostos)}.`,
                  taxa: `Taxas e impostos: ${pctTxt(ep.taxasImpostos)} do faturamento`,
                  origem: "Planilha RYCS — CAC (custo por venda)",
                },
                "ROI": {
                  formula: `${money(fin.lucro)} ÷ ${money(fin.custoTotal)} = ${num(fin.roi)}%`,
                  explicacao: `Lucro (faturamento ${money(fin.faturamento)} menos custo total ${money(fin.custoTotal)}) dividido pelo custo total. Cada R$ 1 investido retorna ${money(fin.retornoPorReal)}.`,
                  taxa: `Margem: ${num(fin.margem)}%`,
                  origem: origemDados,
                },
              };
              const faturamentoTooltip = {
                formula: `${num(f.vendas)} vendas × ${money(ticketMedioEstimado)} (ticket médio) = ${money(fin.faturamento)}`,
                explicacao: `Com ${num(f.vendas)} vendas estimadas e ticket médio de ${money(ticketMedioEstimado)}, o faturamento bruto projetado é ${money(fin.faturamento)}.`,
                taxa: `Ticket médio utilizado: ${money(ticketMedioEstimado)}`,
                origem: origemDados,
              };
              const PopoverConteudo = ({ tip }) => (
                <div onClick={(e) => e.stopPropagation()} style={{ position: "absolute", top: "calc(100% + 6px)", right: 0, zIndex: 200, width: 240, background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, padding: "12px 14px", boxShadow: "0 4px 20px rgba(0,0,0,0.13)", fontSize: 12, lineHeight: 1.5 }}>
                  <div style={{ fontWeight: 700, fontSize: 12.5, marginBottom: 8, color: "var(--ink)" }}>Como foi calculado</div>
                  <div style={{ marginBottom: 6 }}>{tip.explicacao}</div>
                  <div style={{ padding: "6px 8px", background: "var(--brand-50)", borderRadius: 7, fontFamily: "monospace", fontSize: 11.5, color: "var(--brand)", fontWeight: 600, marginBottom: 8 }}>{tip.formula}</div>
                  <div className="vx-mut" style={{ fontSize: 11, marginBottom: 4 }}><b>Taxa aplicada:</b> {tip.taxa}</div>
                  <div className="vx-mut" style={{ fontSize: 11 }}><b>Origem:</b> {tip.origem}</div>
                </div>
              );
              return (<>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, marginBottom: 10 }}>
                  {[
                    { label: "Contatos trabalhados", texto: num(f.contatos), Ic: Phone },
                    { label: "Reuniões agendadas", texto: num(f.agendamentos), Ic: CalendarCheck },
                    { label: "Reuniões realizadas", texto: num(f.reunioesRealizadas), Ic: Users },
                    { label: "Vendas estimadas", texto: num(f.vendas), Ic: Target },
                    { label: "Custo por venda", texto: f.vendas > 0 ? money(fin.cac) : "—", Ic: BadgeDollarSign },
                    { label: "ROI", texto: temTicket ? `${num(fin.roi)}%` : "—", Ic: TrendingUp },
                  ].map(({ label, texto, Ic }) => (
                    <div key={label} style={{ position: "relative", padding: "14px 10px", background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, textAlign: "center" }}>
                      <button onClick={() => setPopoverProjecao(popoverProjecao === label ? null : label)}
                        style={{ position: "absolute", top: 6, right: 6, background: "none", border: "1px solid var(--border)", borderRadius: "50%", width: 18, height: 18, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", padding: 0, color: "var(--muted)", fontSize: 10, fontWeight: 700, lineHeight: 1 }}>?</button>
                      {popoverProjecao === label && orcamentoAtual > 0 && !semCusto && (label !== "ROI" || temTicket) && <PopoverConteudo tip={kpiTooltips[label]} />}
                      <Ic size={16} color="var(--brand)" style={{ marginBottom: 4 }} />
                      <div className="vx-mono" style={{ fontSize: 20, fontWeight: 800, color: "var(--brand)" }}>
                        {orcamentoAtual <= 0 || semCusto ? "—" : texto}
                      </div>
                      <div style={{ fontSize: 10.5, fontWeight: 500, color: "var(--ink-2)", marginTop: 3, lineHeight: 1.3 }}>{label}</div>
                    </div>
                  ))}
                </div>
                <div style={{ position: "relative", padding: "16px 20px", background: "var(--brand)", borderRadius: 10, textAlign: "center" }}>
                  <button onClick={() => setPopoverProjecao(popoverProjecao === "faturamento" ? null : "faturamento")}
                    style={{ position: "absolute", top: 8, right: 8, background: "rgba(255,255,255,0.2)", border: "1px solid rgba(255,255,255,0.4)", borderRadius: "50%", width: 20, height: 20, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", padding: 0, color: "#fff", fontSize: 11, fontWeight: 700, lineHeight: 1 }}>?</button>
                  {popoverProjecao === "faturamento" && orcamentoAtual > 0 && ticketMedioEstimado > 0 && (
                    <div onClick={(e) => e.stopPropagation()} style={{ position: "absolute", top: "calc(100% + 6px)", right: 0, zIndex: 200, width: 260, background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, padding: "12px 14px", boxShadow: "0 4px 20px rgba(0,0,0,0.13)", fontSize: 12, lineHeight: 1.5, textAlign: "left" }}>
                      <div style={{ fontWeight: 700, fontSize: 12.5, marginBottom: 8, color: "var(--ink)" }}>Como foi calculado</div>
                      <div style={{ marginBottom: 6 }}>{faturamentoTooltip.explicacao}</div>
                      <div style={{ padding: "6px 8px", background: "var(--brand-50)", borderRadius: 7, fontFamily: "monospace", fontSize: 11.5, color: "var(--brand)", fontWeight: 600, marginBottom: 8 }}>{faturamentoTooltip.formula}</div>
                      <div className="vx-mut" style={{ fontSize: 11, marginBottom: 4 }}><b>Ticket médio:</b> {faturamentoTooltip.taxa}</div>
                      <div className="vx-mut" style={{ fontSize: 11 }}><b>Origem:</b> {faturamentoTooltip.origem}</div>
                    </div>
                  )}
                  <div style={{ fontSize: 11, fontWeight: 600, color: "rgba(255,255,255,.8)", marginBottom: 4 }}>FATURAMENTO BRUTO ESTIMADO</div>
                  <div className="vx-mono" style={{ fontSize: 26, fontWeight: 900, color: "#fff" }}>
                    {orcamentoAtual <= 0 || !temTicket || semCusto ? "—" : money(fin.faturamento)}
                  </div>
                  {!temTicket && orcamentoAtual > 0 && (
                    <div style={{ fontSize: 11, color: "rgba(255,255,255,.7)", marginTop: 4 }}>Faturamento e ROI aparecem quando os produtos da campanha tiverem preço cadastrado</div>
                  )}
                  {temTicket && orcamentoAtual > 0 && !semCusto && (
                    <div style={{ fontSize: 11.5, color: "rgba(255,255,255,.85)", marginTop: 4 }}>
                      Lucro estimado {money(fin.lucro)} · Margem {num(fin.margem)}% · Cada R$ 1 retorna {money(fin.retornoPorReal)}
                    </div>
                  )}
                </div>
                {semCusto && (
                  <div className="vx-mut" style={{ fontSize: 12, marginTop: 8 }}>Defina o valor pago nas ações da campanha para projetar os resultados.</div>
                )}
              </>);
            })()}
          </div>

          {/* 5. Equipe recomendada */}
          {funcoesList.length > 0 && (
            <div className="vx-card" style={{ padding: 22, marginTop: 14 }}>
              <div style={{ marginBottom: 14 }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: "var(--ink)", marginBottom: 4 }}>Equipe recomendada</div>
                <div className="vx-mut" style={{ fontSize: 12.5 }}>Profissionais sugeridos pela IA com base na verba e nos valores definidos em Remuneração da jornada.</div>
              </div>
              <div style={{ display: "grid", gap: 12 }}>
                {funcoesList.map((fk) => {
                  const f = FUNCOES[fk];
                  // Mesma fonte da "Remuneração da jornada" acima: aqui só se mostra, sem editar de novo.
                  const isOp = campanha.estruturaComercial === "operacao";
                  const cfg = campanha[`config_${fk}`] || {};
                  const acoesAtivasFunc = (isOp ? cfg.acoesAtivas : campanha.acoesAtivas) || [];
                  const valorDe = (a) => Number((isOp ? cfg.tarefas : campanha.tarefas)?.[a] || 0);
                  const custoUnitario = acoesAtivasFunc.reduce((s, a) => s + valorDe(a), 0);
                  const recProf = orcamentoAtual > 0 && custoUnitario > 0
                    ? Math.max(1, Math.ceil(orcamentoAtual / (custoUnitario * 50)))
                    : 1;
                  const FuncIc = ICONE_FUNCAO[fk] || UserPlus;
                  return (
                    <div key={fk} style={{ padding: 16, background: "var(--brand-50)", border: "1px solid var(--brand-100)", borderRadius: 12 }}>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <div style={{ width: 36, height: 36, borderRadius: 10, background: "var(--brand)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                            <FuncIc size={18} color="#fff" />
                          </div>
                          <div>
                            <div style={{ fontSize: 15, fontWeight: 700, color: "var(--brand)" }}>{f?.nome || fk}</div>
                            <div className="vx-mut" style={{ fontSize: 11.5 }}>{f?.descricao || ""}</div>
                          </div>
                        </div>
                        <div style={{ textAlign: "right" }}>
                          <div className="vx-mono" style={{ fontSize: 20, fontWeight: 800, color: "var(--brand)" }}>{recProf}</div>
                          <div className="vx-mut" style={{ fontSize: 10.5 }}>recomendados</div>
                        </div>
                      </div>
                      {acoesAtivasFunc.length > 0 && (
                        <div style={{ display: "grid", gap: 6 }}>
                          {acoesAtivasFunc.map((aId) => {
                            const nomeAcao = ACOES_DISPONIVEIS.find((a) => a.id === aId)?.nome || aId;
                            const valorAtual = valorDe(aId);
                            return (
                              <div key={aId} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", background: "var(--surface)", borderRadius: 8, border: "1px solid var(--border)" }}>
                                <div style={{ flex: 1, fontSize: 12.5, fontWeight: 500 }}>{nomeAcao}</div>
                                <div className="vx-mono" style={{ fontSize: 13, fontWeight: 700, color: valorAtual > 0 ? "var(--ink)" : "var(--muted)" }}>
                                  {valorAtual > 0 ? valorAtual.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "Sem valor"}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Info: separação verba x saldo */}
          <div className="vx-card" style={{ padding: 14, marginTop: 14, background: "var(--surface)" }}>
            <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
              <ShieldCheck size={16} color="var(--brand)" style={{ flexShrink: 0, marginTop: 2 }} />
              <div className="vx-mut" style={{ fontSize: 12, lineHeight: 1.6 }}>
                A verba é o limite que você autoriza para esta campanha. Novas obrigações não ultrapassam esse valor.
                Você pode salvar o rascunho sem saldo e adicionar quando quiser — atividades remuneradas só iniciam quando houver cobertura.
                A verba é compartilhada entre os profissionais participantes.
              </div>
            </div>
          </div>

          <div style={{ display: "flex", gap: 9, marginTop: 16 }}>
            <button className="vx-btn" onClick={() => setPasso(7)}><ArrowLeft size={14} /> Voltar</button>
            <button className="vx-btn vx-btn-primary" onClick={() => setPasso(9)}>Revisar tudo <ArrowRight size={14} /></button>
          </div>
        </>
        );
      })()}

      {/* ═══════════════════════ PASSO 9: REVISÃO ═══════════════════════ */}
      {passo === 9 && campanha && (
        <>
          <h2 className="vx-disp" style={{ fontSize: 22, margin: "0 0 8px" }}>Tudo certo?</h2>
          <p className="vx-mut" style={{ marginTop: 0, marginBottom: 16, fontSize: 13 }}>
            Confira o resumo e publique, ou salve como rascunho para publicar depois.
          </p>

          <div className="vx-card" style={{ padding: 18, marginTop: 0 }}>
            {/* Resumo */}
            <div className="vx-grid vx-g2" style={{ fontSize: 13 }}>
              <div><span className="vx-mut" style={{ fontSize: 11.5 }}>Nome</span><div style={{ fontWeight: 600 }}>{campanha.titulo}</div></div>
              <div><span className="vx-mut" style={{ fontSize: 11.5 }}>Objetivo</span><div style={{ fontWeight: 600 }}>{objUI?.nome || objBase?.nome || "—"}</div></div>
              <div><span className="vx-mut" style={{ fontSize: 11.5 }}>Onde trabalha</span><div style={{ fontWeight: 600 }}>{MODELOS_TRABALHO[campanha.modeloTrabalho]?.nome || "Remoto"}</div></div>
              {campanha.estruturaComercial === "operacao"
                ? <div><span className="vx-mut" style={{ fontSize: 11.5 }}>Equipe</span><div style={{ fontWeight: 600 }}>{(campanha.funcoesOperacao || []).map((k) => FUNCOES[k]?.nome || k).join(" → ")}</div></div>
                : <div><span className="vx-mut" style={{ fontSize: 11.5 }}>O que faz</span><div style={{ fontWeight: 600 }}>{FUNCOES[campanha.funcao]?.nome || campanha.funcao}</div></div>
              }
              <div><span className="vx-mut" style={{ fontSize: 11.5 }}>Cliente ideal</span><div style={{ fontWeight: 600 }}>{campanha.publico || "—"}</div></div>
              <div><span className="vx-mut" style={{ fontSize: 11.5 }}>Mercado</span><div style={{ fontWeight: 600 }}>{rotuloMercado(campanha.mercado, emp?.pais) || "—"}</div></div>
              <div><span className="vx-mut" style={{ fontSize: 11.5 }}>Origem dos contatos</span><div style={{ fontWeight: 600 }}>{ORIGENS_LEAD[campanha.origemLeads]?.label || "—"}</div></div>
              <div><span className="vx-mut" style={{ fontSize: 11.5 }}>Meios de contato</span><div style={{ fontWeight: 600 }}>{(campanha.canais || []).map((c) => CANAIS.find((x) => x.id === c)?.nome || c).join(", ") || "—"}</div></div>
              {campanha.estruturaComercial !== "operacao" && (<>
              <div><span className="vx-mut" style={{ fontSize: 11.5 }}>Como entra</span><div style={{ fontWeight: 600 }}>{PROCESSOS_ADMISSAO.find((p) => p.id === campanha.processoAdmissao)?.label || "Manual"}</div></div>
              <div><span className="vx-mut" style={{ fontSize: 11.5 }}>Candidaturas</span><div style={{ fontWeight: 600 }}>{campanha.visibilidade === "publica" ? "Qualquer profissional" : campanha.visibilidade === "privada" ? "Só convidados" : campanha.visibilidade === "time_interno" ? "Exclusiva para meu time" : "Oculta"}</div></div>
              </>)}
              <div><span className="vx-mut" style={{ fontSize: 11.5 }}>Profissionais → país de venda</span><div style={{ marginTop: 2 }}><RotaPaises campanha={campanha} paisEmpresa={emp?.pais} /></div></div>
              <div><span className="vx-mut" style={{ fontSize: 11.5 }}>Treinamento obrigatório</span><div style={{ fontWeight: 600 }}>{(campanha.modalidadeTreinamento || (campanha.exigeCertificacao ? "obrigatorio" : "")) === "obrigatorio" ? "Sim" : "Não"}</div></div>
              {(() => {
                // Treinamento: módulos próprios/IA + materiais do kit + Academy.
                const modulos = (campanha.treinamento || []).length;
                const kitTreino = (campanha.matsKitTreinamento || []).length;
                const academy = (campanha.academySelecionados || []).length;
                const partes = [modulos && `${modulos} módulo(s)`, kitTreino && `${kitTreino} material(is) do kit`, academy && `${academy} da Academy`].filter(Boolean);
                return <div><span className="vx-mut" style={{ fontSize: 11.5 }}>Treinamento</span><div style={{ fontWeight: 600 }}>{partes.join(" · ") || "Nenhum conteúdo"}</div></div>;
              })()}
              <div><span className="vx-mut" style={{ fontSize: 11.5 }}>Materiais de apoio</span><div style={{ fontWeight: 600 }}>{new Set([
                ...Object.values(campanha.kitComercial || {}).flatMap((c) => c?.materiais || []).map((m) => m.id || m.nome),
                ...(campanha.materiaisVinculados || []).map((m) => m.id || m.materialId || m.nome),
              ]).size} arquivo(s){(campanha.materiaisVinculados || []).some((m) => m.obrigatoriedade === "obrigatorio") ? ` (${(campanha.materiaisVinculados || []).filter((m) => m.obrigatoriedade === "obrigatorio").length} obrigatório(s))` : ""}</div></div>
              {campanha.estruturaComercial !== "operacao" && (<>
              <div><span className="vx-mut" style={{ fontSize: 11.5 }}>Verba da campanha</span><div style={{ fontWeight: 600 }} className="vx-mono">{money(campanha.orcamento)}</div></div>
              <div><span className="vx-mut" style={{ fontSize: 11.5 }}>Pagamento</span><div style={{ fontWeight: 600 }}>{campanha.remuneracaoCumulativa ? "Por etapa" : "Só no resultado final"}</div></div>
              </>)}
            </div>

            {campanha.estruturaComercial === "operacao" && (campanha.funcoesOperacao || []).length > 0 ? (<>
              <hr className="vx-sep" />
              <div className="vx-eyebrow" style={{ marginBottom: 10 }}>DETALHES POR FUNÇÃO</div>
              <div style={{ display: "grid", gap: 10 }}>
                {(campanha.funcoesOperacao || []).map((k) => {
                  const f = FUNCOES[k];
                  const cfg = campanha[`config_${k}`] || {};
                  const div = distribuirOperacao(campanha)[k] || {};
                  return (
                    <div key={k} style={{ padding: "14px 16px", background: "var(--brand-50)", borderRadius: 10, border: "1px solid var(--brand-100)" }}>
                      <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>{f?.nome || k}</div>
                      <div className="vx-grid vx-g2" style={{ fontSize: 12.5 }}>
                        <div><span className="vx-mut">Vagas</span><div style={{ fontWeight: 600 }}>{div.vagas || 0}</div></div>
                        <div><span className="vx-mut">Experiência</span><div style={{ fontWeight: 600 }}>{NIVEIS_EXPERIENCIA.find((n) => n.id === cfg.nivelExperiencia)?.label || "Qualquer"}</div></div>
                        <div><span className="vx-mut">Admissão</span><div style={{ fontWeight: 600 }}>{PROCESSOS_ADMISSAO.find((p) => p.id === cfg.processoAdmissao)?.label || "Manual"}</div></div>
                        <div><span className="vx-mut">Orçamento</span><div style={{ fontWeight: 600 }} className="vx-mono">{money(div.orcamento || 0)}</div></div>
                      </div>
                      {(cfg.acoesAtivas || []).length > 0 && (
                        <div style={{ marginTop: 8, display: "grid", gap: 4, fontSize: 12.5 }}>
                          {(cfg.acoesAtivas || []).map((a) => (
                            <div key={a} className="vx-row">
                              <span style={{ color: "var(--text-2)" }}>{ACOES_DISPONIVEIS.find((x) => x.id === a)?.nome || ACOES[a]?.nome || a}</span>
                              <b className="vx-mono">{a === "venda" && cfg.vendaTipoRemuneracao === "percentual"
                                ? `${Number(cfg.tarefas?.[a] || 0)}%`
                                : money(Number(cfg.tarefas?.[a] ?? cfg[`valor_${a}`] ?? 0))}</b>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>) : (<>
            <hr className="vx-sep" />
            <div className="vx-eyebrow" style={{ marginBottom: 8 }}>Valores por resultado</div>
            <div style={{ display: "grid", gap: 6, fontSize: 13 }}>
              {(campanha.acoesAtivas || []).map((k) => (
                <div key={k} className="vx-row">
                  <span style={{ color: "var(--text-2)" }}>{ACOES_DISPONIVEIS.find((a) => a.id === k)?.nome || ACOES[k]?.nome || k}</span>
                  <b className="vx-mono">{k === "venda" && campanha.vendaTipoRemuneracao === "percentual"
                    ? `${campanha.tarefas?.[k] || 0}%`
                    : money(Number(campanha.tarefas?.[k] || 0))}</b>
                </div>
              ))}
              {campanha.temComissao && campanha.percentualComissao > 0 && (
                <div className="vx-row">
                  <span style={{ color: "var(--text-2)" }}>Porcentagem extra por venda</span>
                  <b className="vx-mono">{campanha.percentualComissao}%</b>
                </div>
              )}
            </div>

            {custo?.estimativaPorProfissional > 0 && (
              <div className="vx-mut" style={{ fontSize: 12, marginTop: 10, lineHeight: 1.6 }}>
                Estimativa por profissional (meta {campanha.limitePorProfissional || 10}): <b className="vx-mono">{money(custo.estimativaPorProfissional)}</b>
              </div>
            )}
            </>)}

            <hr className="vx-sep" />
            <div className="vx-eyebrow" style={{ marginBottom: 8 }}>Verificação</div>
            {pendencias.length > 0 && (
              <button type="button" className="vx-btn vx-btn-primary vx-btn-sm" style={{ minHeight: 44, marginBottom: 8 }} onClick={() => irParaPendencia(pendencias[0].campo)}>
                Resolver pendências uma a uma <ArrowRight size={14} />
              </button>
            )}
            {obrigatorias.length > 0 ? (
              <div>
                {obrigatorias.map((b) => destinoPendencia(b.campo) ? (
                  <button key={b.campo} type="button" className="vx-pendencia-btn" onClick={() => irParaPendencia(b.campo)}
                    style={{ fontSize: 13, color: "var(--danger, #dc2626)" }}>
                    <AlertCircle size={14} /> <span style={{ flex: 1 }}>{b.msg}</span> <ArrowRight size={14} aria-hidden="true" />
                  </button>
                ) : (
                  <div key={b.campo} style={{ display: "flex", gap: 8, alignItems: "center", padding: "6px 0", fontSize: 13, color: "var(--danger, #dc2626)" }}>
                    <AlertCircle size={14} /> {b.msg}
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, color: "var(--brand)" }}>
                <CheckCircle2 size={14} /> Tudo certo! Pode publicar.
              </div>
            )}
            {opcionais.length > 0 && (
              <div style={{ marginTop: 8 }}>
                <div className="vx-mut" style={{ fontSize: 12, margin: "4px 0" }}>Opcional (não impede salvar)</div>
                {opcionais.map((r) => destinoPendencia(r.campo) ? (
                  <button key={r.campo} type="button" className="vx-pendencia-btn" onClick={() => { setGuiaPendencia(null); const d = destinoPendencia(r.campo); setPasso(d.passo); setTimeout(() => focarPendencia(d), 150); }}
                    style={{ fontSize: 12.5, color: "var(--muted)" }}>
                    <AlertCircle size={12} /> <span style={{ flex: 1 }}>{r.msg}</span> <ArrowRight size={13} aria-hidden="true" />
                  </button>
                ) : (
                  <div key={r.campo} style={{ display: "flex", gap: 8, alignItems: "center", padding: "4px 0", fontSize: 12, color: "var(--muted)" }}>
                    <AlertCircle size={12} /> {r.msg}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Resumo dos novos recursos configurados */}
          {(Number(campanha.metaQuantitativa) > 0 || (campanha.perguntasQualificacao || []).length > 0 || (campanha.confirmacaoContato || {}).habilitada || (campanha.remuneracaoPorOrigem || {}).diferenciarPorOrigem) && (
            <div className="vx-card" style={{ padding: 18, marginTop: 14 }}>
              <div className="vx-eyebrow" style={{ marginBottom: 10 }}>RECURSOS AVANÇADOS</div>
              <div style={{ display: "grid", gap: 8, fontSize: 13 }}>
                {Number(campanha.metaQuantitativa) > 0 && (
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <Target size={14} color="var(--brand)" />
                    <span>Meta: <b>{campanha.metaQuantitativa} {perguntaMetaQuantitativa(campanha.objetivo).unidade}</b></span>
                  </div>
                )}
                {(campanha.perguntasQualificacao || []).length > 0 && (
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <ClipboardCheck size={14} color="var(--brand)" />
                    <span><b>{(campanha.perguntasQualificacao || []).length}</b> pergunta(s) de qualificação</span>
                  </div>
                )}
                {(campanha.confirmacaoContato || {}).habilitada && (
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <ShieldCheck size={14} color="var(--brand)" />
                    <span>Confirmação de contato via {((campanha.confirmacaoContato || {}).canais || []).join(", ")}</span>
                  </div>
                )}
                {(campanha.remuneracaoPorOrigem || {}).diferenciarPorOrigem && (
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <HandCoins size={14} color="var(--brand)" />
                    <span>Remuneração diferenciada por origem ({(campanha.remuneracaoPorOrigem || {}).fatorEmpresa || 1}x empresa / {(campanha.remuneracaoPorOrigem || {}).fatorProfissional || 1.5}x profissional)</span>
                  </div>
                )}
              </div>
            </div>
          )}

          <div style={{ display: "flex", gap: 9, marginTop: 16, flexWrap: "wrap", alignItems: "center" }}>
            <button className="vx-btn" style={{ minHeight: 44 }} onClick={() => setPasso(8)}><ArrowLeft size={14} /> Voltar</button>
            <button className="vx-btn" style={{ minHeight: 44 }} disabled={salvando} onClick={() => criar()}>
              {salvando ? "Salvando…" : <>Salvar rascunho <Check size={14} /></>}
            </button>
            {/* Publicar: salva e segue para a publicação (plano e verba são conferidos na lista). */}
            <button className="vx-btn vx-btn-primary" style={{ minHeight: 44 }} disabled={salvando || obrigatorias.length > 0}
              title={obrigatorias.length > 0 ? "Resolva as pendências para publicar" : undefined}
              onClick={() => criar(campanha, { publicar: true })}>
              {salvando ? `Publicando…${etapaSalvando ? ` ${etapaSalvando}` : ""}` : <>Publicar campanha <Rocket size={14} /></>}
            </button>
            {obrigatorias.length > 0 && <span className="vx-mut" style={{ fontSize: 12.5 }}>Resolva as pendências acima para publicar.</span>}
          </div>
        </>
      )}
    </div>
  );
}
