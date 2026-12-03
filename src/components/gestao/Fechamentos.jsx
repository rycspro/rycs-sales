// Fechamentos: central de vendas e pedidos da empresa (com o gerador de pedidos por IA).
import { useCallback, useEffect, useMemo, useRef, useState, useId } from "react";
import {
  Plus, Settings2, Search, LayoutList, SquareKanban, X, Sparkles, Database, MessageCircle, Instagram, Users,
  ChevronDown, ChevronUp, Check, TriangleAlert, Clock, FileText, Download, Trash2, Copy, Ban, Share2, Printer,
  Pencil, Upload, ArrowUp, ArrowDown, ReceiptText, Wallet, TrendingUp, Receipt, CircleDollarSign, Hourglass,
  BadgeDollarSign, RotateCcw, Send, ListChecks, History, Plug, Loader2, Zap,
} from "lucide-react";
import { api, apiPatch, apiDelete, apiPut, API_URL } from "../../lib/api.js";

// ── Formatação ──────────────────────────────────────────────────────────────
const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataCurta = (ts) => (ts ? new Date(ts).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" }) : "—");
const dataHora = (ts) => (ts ? new Date(ts).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");
const paraInputData = (ts) => (ts ? new Date(ts - new Date(ts).getTimezoneOffset() * 60000).toISOString().slice(0, 10) : "");
const deInputData = (s) => (s ? new Date(`${s}T12:00:00`).getTime() : null);
const num = (v) => { const n = Number(String(v ?? "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };
const novaChave = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
const lerPref = (k, padrao) => { try { return localStorage.getItem(k) || padrao; } catch { return padrao; } };
const gravarPref = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sem armazenamento */ } };

// ── Domínio ─────────────────────────────────────────────────────────────────
const PERIODOS = [
  { key: "hoje", label: "Hoje" },
  { key: "7d", label: "7 dias" },
  { key: "mes", label: "Este mês" },
  { key: "mes-anterior", label: "Mês anterior" },
  { key: "ano", label: "Este ano" },
  { key: "tudo", label: "Tudo" },
];
function intervalo(key) {
  const d = new Date();
  const hoje = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  if (key === "hoje") return { startDate: hoje };
  if (key === "7d") return { startDate: hoje - 6 * 86400000 };
  if (key === "mes") return { startDate: new Date(d.getFullYear(), d.getMonth(), 1).getTime() };
  if (key === "mes-anterior") return { startDate: new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime(), endDate: new Date(d.getFullYear(), d.getMonth(), 1).getTime() - 1 };
  if (key === "ano") return { startDate: new Date(d.getFullYear(), 0, 1).getTime() };
  return {};
}

const ORIGENS = {
  manual: "Registro manual", internal: "Interno", rycs: "RYCS", erp: "ERP", whatsapp: "WhatsApp", instagram: "Instagram",
};
const SITUACAO = {
  pending: { label: "Venda registrada", tom: "muted" },
  confirmed: { label: "Pedido aprovado", tom: "indigo" },
  cancelled: { label: "Cancelada", tom: "red" },
  rejected: { label: "Recusada", tom: "red" },
};
const PAGAMENTO = {
  pago: { label: "Pago", tom: "brand" },
  parcial: { label: "Parcial", tom: "amber" },
  pendente: { label: "A receber", tom: "muted" },
  atrasado: { label: "Atrasado", tom: "red" },
  cancelado: { label: "—", tom: "muted" },
};
const FORMAS = ["Pix", "Boleto", "Cartão de crédito", "Cartão de débito", "Transferência", "Dinheiro", "Outro"];
const CORES_ETAPA = ["var(--brand)", "var(--indigo)", "var(--amber)", "var(--sky-700)", "var(--orange)", "var(--green)"];
const corEtapa = (stages, id) => {
  const i = stages.findIndex((s) => s.id === id);
  if (i < 0) return "var(--muted)";
  return stages[i].isCompletion ? "var(--green)" : CORES_ETAPA[i % CORES_ETAPA.length];
};

const FONTES = [
  { key: "erp", label: "ERP", Icon: Database, desc: "Clientes, produtos, preços e estoque", busca: "Buscar cliente no ERP" },
  { key: "rycs", label: "RYCS", Icon: Users, desc: "Leads, campanhas e serviços", busca: "Buscar lead" },
  { key: "instagram", label: "Instagram", Icon: Instagram, desc: "Conversas do Direct", busca: "Buscar conversa do Instagram" },
  { key: "whatsapp", label: "WhatsApp", Icon: MessageCircle, desc: "Histórico de conversas", busca: "Buscar conversa do WhatsApp" },
];

const MODELOS = [
  { key: "servicos", label: "Prestação de serviços", etapas: ["Venda realizada", "Contrato", "Pagamento", "Onboarding", "Em execução", "Concluído"] },
  { key: "produtos", label: "Venda de produtos", etapas: ["Pedido aprovado", "Separação", "Envio", "Entrega", "Concluído"] },
  { key: "personalizado", label: "Personalizado", etapas: null },
];

const AUTOMACOES = [
  { key: "tarefaAposFechamento", label: "Criar uma tarefa após o fechamento", desc: "Tarefa de acompanhamento para o responsável, em Gestão de tarefas." },
  { key: "notificarResponsavelEtapa", label: "Notificar o responsável pela próxima etapa", desc: "Avisa o responsável configurado na etapa quando a venda chega nela." },
  { key: "alertarPagamentos", label: "Alertar sobre pagamentos pendentes", desc: "Aviso quando a previsão de pagamento vence sem o valor recebido." },
  { key: "alertarEntregas", label: "Notificar sobre atrasos na entrega", desc: "Aviso quando o prazo de entrega ou execução passa." },
  { key: "aprovarDescontos", label: "Solicitar aprovação de descontos", desc: "Descontos acima do limite ficam pendentes e travam a aprovação do pedido." },
  { key: "registrarMetas", label: "Registrar resultados nas metas", desc: "Atualiza as metas de vendas e valor em vendas com os pedidos aprovados." },
  { key: "sincronizarErp", label: "Sincronizar pedidos aprovados com o ERP", desc: "Envia ao ERP conectado assim que o pedido é aprovado." },
];

const ACOES_HISTORICO = {
  created: "Venda registrada", edited: "Venda editada", validation: "Situação alterada", cancelled: "Venda cancelada",
  stage_change: "Mudou de etapa", payment: "Pagamento registrado", payment_removed: "Pagamento removido",
  document: "Documento anexado", document_removed: "Documento removido", discount_requested: "Desconto aguardando aprovação",
  discount_approved: "Desconto aprovado", discount_rejected: "Desconto recusado", commission: "Comissão atualizada",
  erp_sync: "Enviado ao ERP", erp_error: "Falha no envio ao ERP",
};

// ── Pequenos componentes ────────────────────────────────────────────────────
function Badge({ tom = "muted", children }) {
  return <span className={`vx-badge vx-badge-${tom}`} style={{ whiteSpace: "nowrap" }}>{children}</span>;
}

function Indicador({ Icon, label, valor, sub }) {
  return (
    <div className="vx-stat vx-stat-compacto" style={{ padding: "14px 16px", minWidth: 0 }}>
      <div className="vx-tile-top"><span>{label}</span><Icon size={15} aria-hidden="true" /></div>
      <span className={`vx-stat-val${String(valor).length >= 15 ? " vx-stat-mlongo" : String(valor).length >= 11 ? " vx-stat-longo" : ""}`} style={{ display: "block", margin: "6px 0 2px" }}>{String(valor).replace(/\u00a0/g, " ")}</span>
      {sub && <div className="vx-tile-sub">{sub}</div>}
    </div>
  );
}

function Campo({ label, children, dica }) {
  const id = useId();
  return (
    <div style={{ minWidth: 0 }}>
      <label className="vx-label" htmlFor={id}>{label}</label>
      {typeof children === "function" ? children(id) : children}
      {dica && <div className="vx-mut" style={{ fontSize: 11, marginTop: 3 }}>{dica}</div>}
    </div>
  );
}

function Modal({ titulo, subtitulo, largura = 640, onFechar, children, rodape }) {
  const tituloId = useId();
  useEffect(() => {
    const esc = (e) => { if (e.key === "Escape") onFechar(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onFechar]);
  return (
    <div className="vx-overlay" onClick={(e) => { if (e.target === e.currentTarget) onFechar(); }}>
      <div className="vx-sheet" role="dialog" aria-modal="true" aria-labelledby={tituloId} style={{ maxWidth: largura, display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
          <div style={{ minWidth: 0 }}>
            <h2 id={tituloId} className="vx-disp" style={{ margin: 0, fontSize: 19, wordBreak: "break-word" }}>{titulo}</h2>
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

// Busca com debounce em uma das fontes (ERP, leads, conversas).
function BuscaFonte({ fonte, placeholder, onEscolher, autoFocus }) {
  const [q, setQ] = useState("");
  const [lista, setLista] = useState([]);
  const [buscando, setBuscando] = useState(false);
  const id = useId();
  useEffect(() => {
    let vivo = true;
    setBuscando(true);
    const t = setTimeout(() => api(`/gestao/closings/busca?fonte=${fonte}&q=${encodeURIComponent(q.trim())}`).then((r) => {
      if (!vivo) return;
      setBuscando(false);
      setLista(Array.isArray(r?.itens) ? r.itens : []);
    }), 250);
    return () => { vivo = false; clearTimeout(t); };
  }, [q, fonte]);
  return (
    <div>
      <label className="vx-sr" htmlFor={id}>{placeholder}</label>
      <div style={{ position: "relative" }}>
        <Search size={14} aria-hidden="true" style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--muted)" }} />
        <input id={id} className="vx-input" autoFocus={autoFocus} value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} style={{ paddingLeft: 30, minHeight: 44 }} />
        {buscando && <Loader2 size={14} aria-hidden="true" style={{ position: "absolute", right: 10, top: "50%", marginTop: -7, color: "var(--muted)", animation: "vxGiro 1s linear infinite" }} />}
      </div>
      <div style={{ maxHeight: 190, overflowY: "auto", marginTop: 4 }}>
        {!buscando && !lista.length && <div className="vx-mut" style={{ fontSize: 12, padding: "8px 2px" }}>{q.trim() ? "Nada encontrado." : "Nenhum registro ainda."}</div>}
        {lista.map((it) => (
          <button key={it.id} type="button" onClick={() => onEscolher(it)} className="vx-btn vx-btn-ghost"
            style={{ width: "100%", justifyContent: "flex-start", textAlign: "left", minHeight: 44, padding: "6px 10px", display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 1 }}>
            <span style={{ fontWeight: 600, fontSize: 13 }}>{it.nome}</span>
            {it.sub && <span className="vx-mut" style={{ fontSize: 11.5 }}>{it.sub}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

// ── Gerador inteligente de pedidos ──────────────────────────────────────────
function Gerador({ aberto, onAlternar, disponiveis, inicial, onGerado, onManual, onIrIntegracoes, aviso, refAncora }) {
  const [selecao, setSelecao] = useState({});
  const [buscando, setBuscando] = useState("");
  const [gerando, setGerando] = useState(false);
  const [rascunhos, setRascunhos] = useState([]);

  useEffect(() => {
    if (!aberto) return;
    api("/gestao/closings/pedidos-pendentes").then((r) => setRascunhos(Array.isArray(r) ? r : []));
  }, [aberto]);

  // Chegou de uma conversa ou da ficha do lead: fontes já marcadas, gera na hora.
  useEffect(() => {
    if (!inicial) return;
    const s = {};
    if (inicial.leadId) s.rycs = [{ id: inicial.leadId, nome: inicial.nome || "Lead" }];
    if (inicial.conversaIds?.length) s[inicial.canal || "whatsapp"] = inicial.conversaIds.map((id) => ({ id, nome: inicial.nome || "Conversa" }));
    setSelecao(s);
    gerar(s);
  }, [inicial?.k]);

  const escolher = (fonte, it) => {
    setSelecao((s) => {
      const lista = s[fonte] || [];
      if (lista.some((x) => x.id === it.id)) return s;
      // Um cliente do ERP e um lead por pedido; conversas podem ser várias.
      return { ...s, [fonte]: fonte === "erp" || fonte === "rycs" ? [it] : [...lista, it].slice(0, 5) };
    });
    setBuscando("");
  };
  const remover = (fonte, id) => setSelecao((s) => ({ ...s, [fonte]: (s[fonte] || []).filter((x) => x.id !== id) }));
  const alternarFonte = (key) => {
    if (key === "erp" && !disponiveis.erp) return;
    setBuscando((b) => (b === key ? "" : key));
  };

  async function gerar(s = selecao) {
    const corpo = {
      erpClienteId: s.erp?.[0]?.id || "",
      leadId: s.rycs?.[0]?.id || "",
      conversaIds: [...(s.whatsapp || []), ...(s.instagram || [])].map((x) => x.id),
    };
    if (!corpo.erpClienteId && !corpo.leadId && !corpo.conversaIds.length) { aviso?.("Escolha ao menos uma fonte."); return; }
    setGerando(true);
    const r = await api("/gestao/closings/gerar", corpo);
    setGerando(false);
    if (!r || r.error) { aviso?.(r?.error || "Não foi possível gerar o pedido."); return; }
    onGerado(r);
  }

  const escolhidos = Object.entries(selecao).flatMap(([f, l]) => l.map((x) => ({ ...x, fonte: f })));

  return (
    <section ref={refAncora} className="vx-card" style={{ padding: 0, marginBottom: 16, overflow: "hidden" }} aria-labelledby="gerador-titulo">
      <button type="button" onClick={onAlternar} aria-expanded={aberto}
        style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", background: "none", border: 0, cursor: "pointer", textAlign: "left", color: "var(--ink)", minHeight: 44 }}>
        <span className="vx-icon-box vx-icon-box-brand vx-icon-box-sm" aria-hidden="true"><Sparkles size={16} /></span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span id="gerador-titulo" style={{ display: "block", fontWeight: 600, fontSize: 14 }}>Gerador inteligente de pedidos</span>
          <span className="vx-mut" style={{ fontSize: 12 }}>A IA cruza ERP, RYCS, Instagram e WhatsApp e preenche o pedido para você conferir.</span>
        </span>
        {aberto ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
      </button>

      {aberto && (
        <div style={{ padding: "0 16px 16px", display: "flex", flexDirection: "column", gap: 12 }}>
          <div role="group" aria-label="Fontes do pedido" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 8 }}>
            {FONTES.map((f) => {
              const qtd = (selecao[f.key] || []).length;
              const indisponivel = f.key === "erp" && !disponiveis.erp;
              const ativo = buscando === f.key || qtd > 0;
              return (
                <button key={f.key} type="button" onClick={() => alternarFonte(f.key)} aria-pressed={ativo} disabled={indisponivel}
                  className={`vx-card${ativo ? " vx-card--sel" : ""}`}
                  style={{ padding: 12, textAlign: "left", cursor: indisponivel ? "not-allowed" : "pointer", opacity: indisponivel ? 0.6 : 1, minHeight: 44, display: "flex", gap: 10, alignItems: "flex-start" }}>
                  <f.Icon size={18} aria-hidden="true" style={{ color: ativo ? "var(--brand)" : "var(--icon-secondary)", flex: "none", marginTop: 1 }} />
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600, fontSize: 13 }}>{f.label}{qtd > 0 && <Badge tom="brand">{qtd}</Badge>}</span>
                    <span className="vx-mut" style={{ fontSize: 11.5 }}>{indisponivel ? "ERP não conectado" : f.desc}</span>
                  </span>
                </button>
              );
            })}
          </div>
          {!disponiveis.erp && (
            <div className="vx-mut" style={{ fontSize: 12 }}>
              Sem ERP conectado, o pedido usa o catálogo e os leads da RYCS.{" "}
              <button type="button" className="vx-btn vx-btn-ghost vx-btn-sm" style={{ minHeight: 32, padding: "0 6px" }} onClick={onIrIntegracoes}><Plug size={13} aria-hidden="true" /> Conectar ERP</button>
            </div>
          )}

          {buscando && (
            <div className="vx-card" style={{ padding: 12 }}>
              <BuscaFonte key={buscando} fonte={buscando} autoFocus placeholder={FONTES.find((f) => f.key === buscando).busca} onEscolher={(it) => escolher(buscando, it)} />
            </div>
          )}

          {escolhidos.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }} aria-label="Fontes escolhidas">
              {escolhidos.map((x) => (
                <span key={`${x.fonte}-${x.id}`} className="vx-badge vx-badge-brand" style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "4px 4px 4px 10px" }}>
                  {FONTES.find((f) => f.key === x.fonte).label}: {x.nome}
                  <button type="button" onClick={() => remover(x.fonte, x.id)} aria-label={`Remover ${x.nome}`}
                    style={{ background: "none", border: 0, cursor: "pointer", color: "inherit", minWidth: 28, minHeight: 28, display: "inline-flex", alignItems: "center", justifyContent: "center" }}><X size={12} /></button>
                </span>
              ))}
            </div>
          )}

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="vx-btn vx-btn-primary" style={{ minHeight: 44 }} onClick={() => gerar()} disabled={gerando || !escolhidos.length}>
              {gerando ? <Loader2 size={15} aria-hidden="true" style={{ animation: "vxGiro 1s linear infinite" }} /> : <Sparkles size={15} aria-hidden="true" />}
              {gerando ? "Lendo as fontes…" : "Gerar pedido com IA"}
            </button>
            <button type="button" className="vx-btn" style={{ minHeight: 44 }} onClick={onManual}><Pencil size={14} aria-hidden="true" /> Registrar manualmente</button>
          </div>
          <div className="vx-mut" style={{ fontSize: 11.5 }}>Nada é confirmado automaticamente: o pedido abre para conferência e edição antes de salvar.</div>

          {rascunhos.length > 0 && (
            <div>
              <div className="vx-label">Pedidos gerados nas conversas aguardando conferência</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {rascunhos.map((p) => (
                  <div key={p.id} className="vx-row" style={{ justifyContent: "space-between", gap: 8, padding: "8px 10px", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)" }}>
                    <span style={{ minWidth: 0, fontSize: 13 }}><b>Pedido {p.numero}</b> · {p.cliente || "Cliente não identificado"} · <span className="vx-mono">{brl(p.total)}</span></span>
                    <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} onClick={async () => {
                      const ped = await api(`/pedidos/${p.id}`);
                      if (!ped || ped.error) { aviso?.(ped?.error || "Pedido não encontrado."); return; }
                      const c = ped.cliente || {};
                      onGerado({
                        pedidoId: ped.id, clientName: c.nome || "", clientPhone: c.telefone || "", clientEmail: c.email || "", clientDocument: c.documento || "",
                        clientAddress: c.endereco || "", erpClientId: c.erpId || "", leadId: ped.leadId || "", conversaId: ped.conversaId || "",
                        itens: (ped.itens || []).map((i) => ({ ...i, tipo: i.origem === "rycs" ? "servico" : "produto" })),
                        discountValue: ped.desconto || 0, notes: ped.observacoes || "", fontes: ped.fontes || [], origin: "manual",
                      });
                    }}>Converter em venda</button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

// ── Formulário de venda (nova, gerada pela IA ou edição) ─────────────────────
const VAZIO = {
  clientName: "", clientPhone: "", clientEmail: "", clientDocument: "", clientAddress: "", erpClientId: "", leadId: "",
  itens: [], discountValue: "", paymentMethod: "", paymentTerms: "", receivedValue: "", paymentDueDate: null,
  sellerId: "", professionals: [], campaignId: "", deliveryDate: null, closingDate: Date.now(), notes: "", origin: "manual",
};

function FormVenda({ inicial, editando, team, time, campanhas, config, onFechar, onSalvo, aviso }) {
  const [f, setF] = useState(() => {
    const base = { ...VAZIO, ...(inicial || {}) };
    return {
      ...base,
      sellerId: base.sellerId ? String(base.sellerId) : "",
      professionals: (base.professionals || []).filter((p) => !(p.tipo === "interno" && String(p.id) === String(base.sellerId))),
      itens: (base.itens || []).map((i) => ({ ...i, _k: novaChave() })),
    };
  });
  const [chave] = useState(novaChave);
  const [salvando, setSalvando] = useState(false);
  const [maisCliente, setMaisCliente] = useState(!!(f.clientEmail || f.clientDocument || f.clientAddress));
  const [buscaCliente, setBuscaCliente] = useState("");
  const [buscaItem, setBuscaItem] = useState(false);
  const [arquivos, setArquivos] = useState([]);
  const ia = !editando && (inicial?.fontes?.length > 0);
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));
  const veioDaIa = (campo) => (editando ? null : (inicial?.fontes || []).find((x) => x.campo === campo));
  const ativos = team.filter((m) => m.status !== "deactivated");

  const subtotal = f.itens.reduce((s, i) => s + num(i.quantidade) * num(i.valor), 0);
  const desconto = Math.min(num(f.discountValue), subtotal);
  const total = Math.max(0, subtotal - desconto);
  const pctDesconto = subtotal > 0 ? (desconto / subtotal) * 100 : 0;
  const descontoPrecisaAprovar = config?.automacoes?.aprovarDescontos && pctDesconto > (config?.limiteDesconto ?? 100);
  const comissaoPrevista = [f.sellerId, ...f.professionals.filter((p) => p.tipo === "interno").map((p) => p.id)]
    .filter(Boolean).reduce((s, id) => {
      const m = team.find((x) => String(x.id) === String(id));
      const pct = m && ["fixo_comissao", "comissionado", "personalizado"].includes(m.compensationModel) ? Number(m.commissionPercent) || 0 : 0;
      return s + total * pct / 100;
    }, 0);

  const addItem = (it) => setF((p) => ({ ...p, itens: [...p.itens, { _k: novaChave(), quantidade: 1, tipo: "produto", ...it }] }));
  const setItem = (k, campo, v) => setF((p) => ({ ...p, itens: p.itens.map((i) => (i._k === k ? { ...i, [campo]: v } : i)) }));
  const remItem = (k) => setF((p) => ({ ...p, itens: p.itens.filter((i) => i._k !== k) }));

  const addProf = (tipo, id) => {
    if (!id) return;
    const fonte = tipo === "interno" ? ativos.find((m) => String(m.id) === id) : time.find((s) => s.id === id);
    if (!fonte) return;
    if (f.professionals.some((p) => p.tipo === tipo && String(p.id) === id) || (tipo === "interno" && id === f.sellerId)) return;
    set("professionals", [...f.professionals, { tipo, id: tipo === "interno" ? Number(id) : id, nome: fonte.name || fonte.nome, papel: tipo === "interno" ? "Apoio" : "Profissional RYCS" }]);
  };

  async function enviarArquivos(closingId) {
    const falhas = [];
    for (const a of arquivos) {
      try { await enviarDocumento(closingId, a.file, a.tipo); } catch (e) { falhas.push(`${a.file.name}: ${e.message}`); }
    }
    if (falhas.length) aviso?.(`Venda salva, mas alguns arquivos não foram enviados. ${falhas[0]}`);
  }

  async function salvar() {
    if (f.clientName.trim().length < 2) { aviso?.("Informe o cliente."); return; }
    if (!f.itens.length) { aviso?.("Inclua ao menos um produto ou serviço."); return; }
    if (f.itens.some((i) => !String(i.nome || "").trim() || !(num(i.quantidade) > 0) || !(num(i.valor) > 0))) { aviso?.("Confira nome, quantidade e valor de cada item."); return; }
    setSalvando(true);
    const CAMPOS = ["clientName", "clientPhone", "clientEmail", "clientDocument", "clientAddress", "erpClientId", "leadId", "conversaId", "pedidoId",
      "paymentMethod", "paymentTerms", "paymentDueDate", "deliveryDate", "closingDate", "notes", "origin", "fontes"];
    const corpo = {
      ...Object.fromEntries(CAMPOS.filter((k) => f[k] !== undefined).map((k) => [k, f[k]])),
      itens: f.itens.map(({ _k, ...i }) => ({ ...i, quantidade: num(i.quantidade), valor: num(i.valor) })),
      discountValue: desconto, receivedValue: num(f.receivedValue),
      sellerId: f.sellerId ? Number(f.sellerId) : null,
      professionals: f.professionals.map(({ tipo, id, papel }) => ({ tipo, id, papel })),
      campaignId: f.campaignId || null,
      requestKey: editando ? undefined : chave,
    };
    const r = editando ? await apiPatch(`/gestao/closings/${editando}`, corpo) : await api("/gestao/closings", corpo);
    if (!r || r.error) { setSalvando(false); aviso?.(r?.error || "Não foi possível salvar."); return; }
    if (!editando && arquivos.length) await enviarArquivos(r.id);
    setSalvando(false);
    aviso?.(editando ? "Venda atualizada." : `Venda #${r.numero} registrada.`);
    onSalvo(editando || r.id);
  }

  const MarcaIa = ({ campo }) => {
    const x = veioDaIa(campo);
    if (!x) return null;
    return <span className="vx-badge vx-badge-indigo" title={x.detalhe} style={{ marginLeft: 6, fontSize: 10 }}>IA · {ORIGENS[x.origem] || x.origem}</span>;
  };

  return (
    <Modal titulo={editando ? "Editar venda" : ia ? "Conferir pedido gerado pela IA" : "Nova venda"}
      subtitulo={ia ? "Os campos marcados com IA vieram das fontes escolhidas. Confira e ajuste antes de salvar." : "Preencha o essencial; os demais campos aparecem quando você precisar."}
      largura={760} onFechar={onFechar}
      rodape={<>
        <button type="button" className="vx-btn" style={{ minHeight: 44 }} onClick={onFechar}>Cancelar</button>
        <button type="button" className="vx-btn vx-btn-primary" style={{ minHeight: 44 }} onClick={salvar} disabled={salvando}>
          {salvando ? "Salvando…" : editando ? "Salvar alterações" : "Registrar venda"}
        </button>
      </>}>

      {/* Cliente */}
      <fieldset style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 10 }}>
        <legend className="vx-ph-title" style={{ marginBottom: 8 }}>Cliente</legend>
        <div className="vx-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10 }}>
          <Campo label={<>Nome do cliente *<MarcaIa campo="nome" /></>}>{(id) => (
            <input id={id} className="vx-input" style={{ minHeight: 44 }} value={f.clientName} onChange={(e) => set("clientName", e.target.value)} placeholder="Nome ou razão social" />
          )}</Campo>
          <Campo label={<>Telefone<MarcaIa campo="telefone" /></>}>{(id) => (
            <input id={id} className="vx-input" style={{ minHeight: 44 }} value={f.clientPhone} onChange={(e) => set("clientPhone", e.target.value)} inputMode="tel" />
          )}</Campo>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button type="button" className="vx-btn vx-btn-sm vx-btn-ghost" style={{ minHeight: 44 }} onClick={() => setBuscaCliente((b) => (b === "rycs" ? "" : "rycs"))}><Users size={13} aria-hidden="true" /> Selecionar lead</button>
          {config?.erpConectado && <button type="button" className="vx-btn vx-btn-sm vx-btn-ghost" style={{ minHeight: 44 }} onClick={() => setBuscaCliente((b) => (b === "erp" ? "" : "erp"))}><Database size={13} aria-hidden="true" /> Cliente do ERP</button>}
          <button type="button" className="vx-btn vx-btn-sm vx-btn-ghost" style={{ minHeight: 44 }} onClick={() => setMaisCliente((v) => !v)} aria-expanded={maisCliente}>{maisCliente ? "Menos dados" : "Mais dados do cliente"}</button>
        </div>
        {buscaCliente && (
          <div className="vx-card" style={{ padding: 10 }}>
            <BuscaFonte key={buscaCliente} fonte={buscaCliente} autoFocus placeholder={buscaCliente === "erp" ? "Buscar cliente no ERP" : "Buscar lead"}
              onEscolher={(it) => {
                if (buscaCliente === "erp") setF((p) => ({ ...p, clientName: it.nome, erpClientId: it.id }));
                else setF((p) => ({ ...p, clientName: it.nome, leadId: it.id, clientPhone: p.clientPhone || (it.sub || "").split(" · ").find((x) => /\d{6,}/.test(x)) || "" }));
                setBuscaCliente("");
              }} />
          </div>
        )}
        {(f.leadId || f.erpClientId) && (
          <div className="vx-mut" style={{ fontSize: 11.5 }}>
            {f.leadId && <span>Vinculado ao lead da RYCS. </span>}
            {f.erpClientId && <span>Cliente cadastrado no ERP.</span>}
          </div>
        )}
        {maisCliente && (
          <div className="vx-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10 }}>
            <Campo label={<>E-mail<MarcaIa campo="email" /></>}>{(id) => <input id={id} className="vx-input" style={{ minHeight: 44 }} type="email" value={f.clientEmail} onChange={(e) => set("clientEmail", e.target.value)} />}</Campo>
            <Campo label={<>CPF ou CNPJ<MarcaIa campo="documento" /></>}>{(id) => <input id={id} className="vx-input" style={{ minHeight: 44 }} inputMode="numeric" value={f.clientDocument} onChange={(e) => set("clientDocument", e.target.value)} />}</Campo>
            <Campo label={<>Endereço<MarcaIa campo="endereco" /></>}>{(id) => <input id={id} className="vx-input" style={{ minHeight: 44 }} value={f.clientAddress} onChange={(e) => set("clientAddress", e.target.value)} />}</Campo>
          </div>
        )}
      </fieldset>

      {/* Itens */}
      <fieldset style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 8 }}>
        <legend className="vx-ph-title" style={{ marginBottom: 8 }}>Produtos e serviços</legend>
        {f.itens.map((i) => {
          const aviso_ = (inicial?.fontes || []).find((x) => x.campo === "item" && x.aviso && x.detalhe?.startsWith(i.nome));
          return (
            <div key={i._k} className="vx-card" style={{ padding: 10, display: "flex", flexWrap: "wrap", gap: 8, alignItems: "flex-end" }}>
              <div style={{ flex: "2 1 220px", minWidth: 0 }}><Campo label={<>Item{i.origem && i.origem !== "manual" && <span className="vx-mut" style={{ fontWeight: 400 }}> · {ORIGENS[i.origem]}</span>}</>}>{(id) => (
                <input id={id} className="vx-input" style={{ minHeight: 44 }} value={i.nome || ""} onChange={(e) => setItem(i._k, "nome", e.target.value)} readOnly={i.origem === "erp"} />
              )}</Campo></div>
              <div style={{ flex: "1 1 110px", minWidth: 0 }}><Campo label="Tipo">{(id) => (
                <select id={id} className="vx-input" style={{ minHeight: 44 }} value={i.tipo || "produto"} onChange={(e) => setItem(i._k, "tipo", e.target.value)}>
                  <option value="produto">Produto</option><option value="servico">Serviço</option>
                </select>
              )}</Campo></div>
              <div style={{ flex: "0 1 80px", minWidth: 64 }}><Campo label="Qtd.">{(id) => <input id={id} className="vx-input" style={{ minHeight: 44 }} inputMode="decimal" value={i.quantidade ?? ""} onChange={(e) => setItem(i._k, "quantidade", e.target.value)} />}</Campo></div>
              <div style={{ flex: "1 1 100px", minWidth: 0 }}><Campo label="Valor unit.">{(id) => <input id={id} className="vx-input" style={{ minHeight: 44 }} inputMode="decimal" value={i.valor ?? ""} onChange={(e) => setItem(i._k, "valor", e.target.value)} />}</Campo></div>
              <button type="button" className="vx-btn vx-btn-ghost" style={{ minWidth: 44, minHeight: 44, flex: "none" }} onClick={() => remItem(i._k)} aria-label={`Remover ${i.nome || "item"}`}><Trash2 size={15} /></button>
              <div style={{ flexBasis: "100%", display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center", fontSize: 12 }}>
                <span className="vx-mut">Subtotal <b className="vx-mono" style={{ color: "var(--ink)" }}>{brl(num(i.quantidade) * num(i.valor))}</b></span>
                {i.estoque != null && <span className="vx-mut">Estoque: {i.estoque}</span>}
                {!i.origem || i.origem === "manual" ? (
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 6, minHeight: 32, cursor: "pointer" }}>
                    <input type="checkbox" checked={!!i.salvarNoCatalogo} onChange={(e) => setItem(i._k, "salvarNoCatalogo", e.target.checked)} /> Salvar no catálogo da empresa
                  </label>
                ) : null}
                {aviso_ && <span style={{ color: "var(--amber)", display: "inline-flex", gap: 4, alignItems: "center" }}><TriangleAlert size={12} aria-hidden="true" /> {aviso_.aviso}</span>}
              </div>
            </div>
          );
        })}
        {buscaItem ? (
          <BuscaCatalogo onEscolher={(p) => { addItem({ nome: p.nome, valor: p.preco, unidade: p.unidade, codigo: p.codigo, erpId: p.erpId, origem: p.origem, estoque: p.estoque, tipo: p.origem === "rycs" ? "servico" : "produto" }); setBuscaItem(false); }}
            onNovo={(nome) => { addItem({ nome, valor: "", origem: "manual", salvarNoCatalogo: true }); setBuscaItem(false); }} onFechar={() => setBuscaItem(false)} />
        ) : (
          <div><button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} onClick={() => setBuscaItem(true)}><Plus size={14} aria-hidden="true" /> Adicionar produto ou serviço</button></div>
        )}
        <div className="vx-card" style={{ padding: 12, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10, alignItems: "end" }}>
          <div><div className="vx-label">Subtotal</div><div className="vx-mono" style={{ fontWeight: 600 }}>{brl(subtotal)}</div></div>
          <Campo label="Desconto (R$)" dica={descontoPrecisaAprovar ? `Acima de ${config.limiteDesconto}%: vai precisar de aprovação.` : pctDesconto > 0 ? `${pctDesconto.toFixed(1)}% do subtotal` : null}>{(id) => (
            <input id={id} className="vx-input" style={{ minHeight: 44 }} inputMode="decimal" value={f.discountValue} onChange={(e) => set("discountValue", e.target.value)} placeholder="0,00" />
          )}</Campo>
          <div><div className="vx-label">Total</div><div className="vx-mono" style={{ fontWeight: 700, fontSize: 18 }}>{brl(total)}</div></div>
        </div>
      </fieldset>

      {/* Pagamento */}
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="vx-ph-title" style={{ marginBottom: 8 }}>Pagamento</legend>
        <div className="vx-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 }}>
          <Campo label="Forma de pagamento">{(id) => (
            <select id={id} className="vx-input" style={{ minHeight: 44 }} value={f.paymentMethod || ""} onChange={(e) => set("paymentMethod", e.target.value)}>
              <option value="">Selecione</option>{FORMAS.map((x) => <option key={x}>{x}</option>)}
            </select>
          )}</Campo>
          <Campo label="Condições">{(id) => <input id={id} className="vx-input" style={{ minHeight: 44 }} value={f.paymentTerms || ""} onChange={(e) => set("paymentTerms", e.target.value)} placeholder="Ex.: 3x sem juros" />}</Campo>
          {!editando && (
            <Campo label="Já recebido (R$)" dica={total > 0 ? `A receber: ${brl(Math.max(0, total - num(f.receivedValue)))}` : null}>{(id) => (
              <input id={id} className="vx-input" style={{ minHeight: 44 }} inputMode="decimal" value={f.receivedValue} onChange={(e) => set("receivedValue", e.target.value)} placeholder="0,00" />
            )}</Campo>
          )}
          <Campo label="Previsão de pagamento">{(id) => <input id={id} type="date" className="vx-input" style={{ minHeight: 44 }} value={paraInputData(f.paymentDueDate)} onChange={(e) => set("paymentDueDate", deInputData(e.target.value))} />}</Campo>
        </div>
        {editando && <div className="vx-mut" style={{ fontSize: 11.5, marginTop: 6 }}>Recebimentos são registrados na aba Pagamentos da venda.</div>}
      </fieldset>

      {/* Responsáveis */}
      <fieldset style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 10 }}>
        <legend className="vx-ph-title" style={{ marginBottom: 8 }}>Responsáveis e comissões</legend>
        <div className="vx-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10 }}>
          <Campo label="Responsável (Meu time)">{(id) => (
            <select id={id} className="vx-input" style={{ minHeight: 44 }} value={f.sellerId} onChange={(e) => setF((p) => ({ ...p, sellerId: e.target.value, professionals: p.professionals.filter((x) => !(x.tipo === "interno" && String(x.id) === e.target.value)) }))}>
              <option value="">Sem responsável</option>{ativos.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          )}</Campo>
          <Campo label="Campanha">{(id) => (
            <select id={id} className="vx-input" style={{ minHeight: 44 }} value={f.campaignId || ""} onChange={(e) => set("campaignId", e.target.value)}>
              <option value="">Sem campanha</option>{campanhas.map((c) => <option key={c.id} value={c.id}>{c.titulo}</option>)}
            </select>
          )}</Campo>
          <Campo label="Adicionar profissional">{(id) => (
            <select id={id} className="vx-input" style={{ minHeight: 44 }} value="" onChange={(e) => { const [t, v] = e.target.value.split(":"); addProf(t, v); }}>
              <option value="">Selecione</option>
              {ativos.length > 0 && <optgroup label="Meu time">{ativos.map((m) => <option key={m.id} value={`interno:${m.id}`}>{m.name}</option>)}</optgroup>}
              {time.length > 0 && <optgroup label="Profissionais RYCS">{time.map((s) => <option key={s.id} value={`externo:${s.id}`}>{s.nome}</option>)}</optgroup>}
            </select>
          )}</Campo>
        </div>
        {f.professionals.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {f.professionals.map((p) => (
              <span key={`${p.tipo}-${p.id}`} className="vx-badge vx-badge-muted" style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "4px 4px 4px 10px" }}>
                {p.nome} · {p.tipo === "interno" ? "Meu time" : "RYCS"}
                <button type="button" aria-label={`Remover ${p.nome}`} onClick={() => set("professionals", f.professionals.filter((x) => x !== p))}
                  style={{ background: "none", border: 0, cursor: "pointer", color: "inherit", minWidth: 28, minHeight: 28, display: "inline-flex", alignItems: "center", justifyContent: "center" }}><X size={12} /></button>
              </span>
            ))}
          </div>
        )}
        <div className="vx-mut" style={{ fontSize: 11.5 }}>
          Comissão prevista do time: <b className="vx-mono" style={{ color: "var(--ink)" }}>{brl(comissaoPrevista)}</b>, pelas regras do Meu time.
          {f.professionals.some((p) => p.tipo === "externo") && " Profissionais RYCS recebem a comissão de venda da campanha, após a validação na campanha."}
        </div>
      </fieldset>

      {/* Prazos e observações */}
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="vx-ph-title" style={{ marginBottom: 8 }}>Prazos e observações</legend>
        <div className="vx-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 }}>
          <Campo label="Data da venda">{(id) => <input id={id} type="date" className="vx-input" style={{ minHeight: 44 }} value={paraInputData(f.closingDate)} onChange={(e) => set("closingDate", deInputData(e.target.value))} />}</Campo>
          <Campo label="Entrega ou execução até">{(id) => <input id={id} type="date" className="vx-input" style={{ minHeight: 44 }} value={paraInputData(f.deliveryDate)} onChange={(e) => set("deliveryDate", deInputData(e.target.value))} />}</Campo>
        </div>
        <div style={{ marginTop: 10 }}>
          <Campo label={<>Observações<MarcaIa campo="observacoes" /></>}>{(id) => (
            <textarea id={id} className="vx-input" rows={3} value={f.notes || ""} onChange={(e) => set("notes", e.target.value)} placeholder="Condições combinadas, detalhes da entrega…" />
          )}</Campo>
        </div>
      </fieldset>

      {!editando && (
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="vx-ph-title" style={{ marginBottom: 8 }}>Anexos</legend>
          <SeletorArquivos arquivos={arquivos} setArquivos={setArquivos} />
        </fieldset>
      )}
    </Modal>
  );
}

function BuscaCatalogo({ onEscolher, onNovo, onFechar }) {
  const [q, setQ] = useState("");
  const [lista, setLista] = useState([]);
  const id = useId();
  useEffect(() => {
    let vivo = true;
    const t = setTimeout(() => api(`/pedidos/catalogo?busca=${encodeURIComponent(q.trim())}`).then((r) => { if (vivo) setLista(Array.isArray(r?.produtos) ? r.produtos : []); }), 250);
    return () => { vivo = false; clearTimeout(t); };
  }, [q]);
  return (
    <div className="vx-card" style={{ padding: 10 }}>
      <div style={{ display: "flex", gap: 6 }}>
        <label className="vx-sr" htmlFor={id}>Buscar no catálogo</label>
        <input id={id} className="vx-input" autoFocus style={{ minHeight: 44 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar no catálogo (Materiais e ERP)" />
        <button type="button" className="vx-btn vx-btn-ghost" style={{ minWidth: 44, minHeight: 44 }} onClick={onFechar} aria-label="Fechar busca"><X size={15} /></button>
      </div>
      <div style={{ maxHeight: 200, overflowY: "auto", marginTop: 6 }}>
        {lista.map((p) => (
          <button key={`${p.origem}-${p.externoId}`} type="button" className="vx-btn vx-btn-ghost" onClick={() => onEscolher(p)}
            style={{ width: "100%", justifyContent: "space-between", minHeight: 44, padding: "6px 10px", gap: 10 }}>
            <span style={{ textAlign: "left", minWidth: 0 }}>{p.nome} <span className="vx-mut" style={{ fontSize: 11 }}>· {p.origem === "erp" ? "ERP" : "Catálogo RYCS"}{p.estoque != null ? ` · estoque ${p.estoque}` : ""}</span></span>
            <span className="vx-mono">{brl(p.preco)}</span>
          </button>
        ))}
        {!lista.length && <div className="vx-mut" style={{ fontSize: 12, padding: 6 }}>{q.trim() ? "Nada no catálogo com esse nome." : "Seu catálogo ainda está vazio."}</div>}
      </div>
      {q.trim() && (
        <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44, marginTop: 6 }} onClick={() => onNovo(q.trim())}>
          <Plus size={13} aria-hidden="true" /> Cadastrar “{q.trim()}” como novo item
        </button>
      )}
    </div>
  );
}

const TIPOS_DOC = { contrato: "Contrato", proposta: "Proposta", comprovante: "Comprovante", outro: "Outro" };

function SeletorArquivos({ arquivos, setArquivos }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="vx-btn vx-btn-sm" style={{ minHeight: 44, cursor: "pointer", display: "inline-flex" }}><Upload size={14} aria-hidden="true" /> Anexar contrato, proposta ou comprovante</label>
      <input id={id} type="file" multiple accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp" className="vx-sr"
        onChange={(e) => { const novos = [...e.target.files].map((file) => ({ file, tipo: /contrat/i.test(file.name) ? "contrato" : /propost/i.test(file.name) ? "proposta" : "comprovante", k: novaChave() })); setArquivos((a) => [...a, ...novos]); e.target.value = ""; }} />
      {arquivos.map((a) => (
        <div key={a.k} className="vx-row" style={{ gap: 8, marginTop: 6, flexWrap: "wrap" }}>
          <FileText size={14} aria-hidden="true" /><span style={{ fontSize: 12.5, flex: 1, minWidth: 120, wordBreak: "break-all" }}>{a.file.name}</span>
          <label className="vx-sr" htmlFor={`${a.k}-t`}>Tipo do arquivo {a.file.name}</label>
          <select id={`${a.k}-t`} className="vx-input" style={{ width: 150, minHeight: 44 }} value={a.tipo} onChange={(e) => setArquivos((l) => l.map((x) => (x.k === a.k ? { ...x, tipo: e.target.value } : x)))}>
            {Object.entries(TIPOS_DOC).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <button type="button" className="vx-btn vx-btn-ghost" style={{ minWidth: 44, minHeight: 44 }} aria-label={`Remover ${a.file.name}`} onClick={() => setArquivos((l) => l.filter((x) => x.k !== a.k))}><X size={14} /></button>
        </div>
      ))}
    </div>
  );
}

function enviarDocumento(closingId, file, tipo) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_URL}/api/gestao/closings/${closingId}/documentos`);
    xhr.withCredentials = true;
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.setRequestHeader("X-Arquivo-Nome", encodeURIComponent(file.name));
    xhr.setRequestHeader("X-Tipo", tipo);
    xhr.onload = () => { try { const r = JSON.parse(xhr.responseText); if (r.error) reject(new Error(r.error)); else resolve(r); } catch { reject(new Error("Erro no envio")); } };
    xhr.onerror = () => reject(new Error("Falha na conexão"));
    xhr.send(file);
  });
}

// ── Exportar (impressão → PDF) e compartilhar ───────────────────────────────
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function exportarPdf(v) {
  const w = window.open("", "_blank");
  if (!w) return false;
  const linhas = (v.itens || []).map((i) => `<tr><td>${esc(i.nome)}</td><td>${esc(i.tipo === "servico" ? "Serviço" : "Produto")}</td><td class="n">${esc(i.quantidade)}</td><td class="n">${esc(brl(i.valor))}</td><td class="n">${esc(brl(i.quantidade * i.valor))}</td></tr>`).join("");
  w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Pedido #${esc(v.numero)} — ${esc(v.clientName)}</title>
<style>body{font:13px/1.5 system-ui,sans-serif;color:#171B24;margin:32px}h1{font-size:20px;margin:0 0 4px}table{width:100%;border-collapse:collapse;margin:16px 0}th,td{border-bottom:1px solid #E5E7EB;padding:6px 8px;text-align:left}.n{text-align:right}.m{color:#667085}.t{font-size:16px;font-weight:700}</style></head><body>
<h1>Pedido #${esc(v.numero)}</h1><div class="m">${esc(dataCurta(v.closingDate))} · ${esc(SITUACAO[v.validationStatus]?.label || "")}</div>
<p><b>Cliente:</b> ${esc(v.clientName)}${v.clientDocument ? ` · ${esc(v.clientDocument)}` : ""}<br>${[v.clientPhone, v.clientEmail, v.clientAddress].filter(Boolean).map(esc).join(" · ")}</p>
<table><thead><tr><th>Item</th><th>Tipo</th><th class="n">Qtd.</th><th class="n">Valor unit.</th><th class="n">Subtotal</th></tr></thead><tbody>${linhas || `<tr><td colspan="5">${esc(v.productOrService || "")}</td></tr>`}</tbody></table>
<p class="n">Subtotal: ${esc(brl(v.subtotal ?? v.totalValue))}${v.discountValue ? `<br>Desconto: −${esc(brl(v.discountValue))}` : ""}<br><span class="t">Total: ${esc(brl(v.totalValue))}</span></p>
<p><b>Pagamento:</b> ${esc([v.paymentMethod, v.paymentTerms].filter(Boolean).join(" · ") || "—")}${v.paymentDueDate ? ` · previsão ${esc(dataCurta(v.paymentDueDate))}` : ""}<br>Recebido: ${esc(brl(v.receivedValue))} · A receber: ${esc(brl(v.pendingValue))}</p>
${v.deliveryDate ? `<p><b>Entrega/execução até:</b> ${esc(dataCurta(v.deliveryDate))}</p>` : ""}${v.notes ? `<p><b>Observações:</b> ${esc(v.notes)}</p>` : ""}
<script>window.onload=()=>{window.print()}</script></body></html>`);
  w.document.close();
  return true;
}

function textoVenda(v) {
  const itens = (v.itens || []).map((i) => `• ${i.quantidade} × ${i.nome} — ${brl(i.quantidade * i.valor)}`).join("\n");
  return `Pedido #${v.numero} — ${v.clientName}\n${itens}${v.discountValue ? `\nDesconto: −${brl(v.discountValue)}` : ""}\nTotal: ${brl(v.totalValue)}${v.paymentTerms ? `\nPagamento: ${v.paymentTerms}` : ""}${v.deliveryDate ? `\nEntrega até ${dataCurta(v.deliveryDate)}` : ""}`;
}

// ── Detalhes da venda ───────────────────────────────────────────────────────
const ABAS = [
  { key: "resumo", label: "Resumo" }, { key: "itens", label: "Produtos e serviços" }, { key: "pagamentos", label: "Pagamentos" },
  { key: "documentos", label: "Documentos" }, { key: "profissionais", label: "Profissionais e comissões" },
  { key: "tarefas", label: "Tarefas vinculadas" }, { key: "historico", label: "Histórico" },
];

function DetalheVenda({ id, stages, config, team, onFechar, onEditar, onMudou, onAbrir, aviso }) {
  const [v, setV] = useState(null);
  const [aba, setAba] = useState("resumo");
  const [ocupado, setOcupado] = useState("");
  const [pag, setPag] = useState({ valor: "", data: "", metodo: "", obs: "" });
  const [arquivos, setArquivos] = useState([]);

  const carregar = useCallback(async () => {
    const r = await api(`/gestao/closings/${id}`);
    if (!r || r.error) { aviso?.(r?.error || "Venda não encontrada."); onFechar(); return; }
    setV(r);
  }, [id]);
  useEffect(() => { carregar(); }, [carregar]);

  const acao = async (nome, fn, ok) => {
    setOcupado(nome);
    const r = await fn();
    setOcupado("");
    if (!r || r.error) { aviso?.(r?.error || "Não foi possível concluir."); return false; }
    if (r.avisos?.length) aviso?.(r.avisos.join(" "));
    else if (ok) aviso?.(ok);
    await carregar(); onMudou();
    return r;
  };

  if (!v) return <Modal titulo="Carregando venda…" largura={820} onFechar={onFechar}><div className="vx-mut">Carregando…</div></Modal>;

  const cancelada = v.validationStatus === "cancelled";
  const membro = (mid) => team.find((m) => m.id === mid)?.name;

  const baixar = async (doc) => {
    const r = await fetch(`${API_URL}/api/gestao/closings/${v.id}/documentos/${doc.id}`, { credentials: "include" });
    if (!r.ok) { aviso?.("Não foi possível baixar o arquivo."); return; }
    const url = URL.createObjectURL(await r.blob());
    const a = document.createElement("a"); a.href = url; a.download = doc.nome; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const compartilhar = async () => {
    const texto = textoVenda(v);
    try {
      if (navigator.share) { await navigator.share({ title: `Pedido #${v.numero}`, text: texto }); return; }
      await navigator.clipboard.writeText(texto);
      aviso?.("Resumo do pedido copiado. Para enviar o PDF, use Exportar PDF.");
    } catch { /* compartilhamento cancelado */ }
  };

  return (
    <Modal titulo={`#${v.numero} · ${v.clientName}`} largura={860} onFechar={onFechar}
      subtitulo={<span style={{ display: "inline-flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        <Badge tom={SITUACAO[v.validationStatus]?.tom}>{SITUACAO[v.validationStatus]?.label}</Badge>
        {!cancelada && <Badge tom={PAGAMENTO[v.paymentStatus]?.tom}>{PAGAMENTO[v.paymentStatus]?.label}</Badge>}
        {v.discountStatus === "pending" && <Badge tom="amber">Desconto aguardando aprovação</Badge>}
        <span className="vx-mono" style={{ color: "var(--ink)", fontWeight: 600 }}>{brl(v.totalValue)}</span>
      </span>}>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {!cancelada && <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} onClick={() => onEditar(v)}><Pencil size={13} aria-hidden="true" /> Editar</button>}
        <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} disabled={!!ocupado}
          onClick={async () => { const r = await acao("duplicar", () => api(`/gestao/closings/${v.id}/duplicar`, {}), "Venda duplicada."); if (r?.id) onAbrir(r.id); }}><Copy size={13} aria-hidden="true" /> Duplicar</button>
        <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} onClick={() => { if (!exportarPdf(v)) aviso?.("Libere as janelas pop-up para exportar."); }}><Printer size={13} aria-hidden="true" /> Exportar PDF</button>
        <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} onClick={compartilhar}><Share2 size={13} aria-hidden="true" /> Compartilhar</button>
        {!cancelada && <button type="button" className="vx-btn vx-btn-sm vx-btn-danger" style={{ minHeight: 44 }} disabled={!!ocupado}
          onClick={() => { const m = window.prompt("Motivo do cancelamento (opcional):", ""); if (m !== null) acao("cancelar", () => api(`/gestao/closings/${v.id}/validate`, { validationStatus: "cancelled", notes: m }), "Venda cancelada."); }}><Ban size={13} aria-hidden="true" /> Cancelar venda</button>}
      </div>

      <div className="vx-tabs" role="tablist" aria-label="Seções da venda">
        {ABAS.map((a) => <button key={a.key} type="button" role="tab" aria-selected={aba === a.key} className="vx-tab" data-on={aba === a.key ? "1" : "0"} style={{ minHeight: 44 }} onClick={() => setAba(a.key)}>{a.label}</button>)}
      </div>

      <div role="tabpanel" style={{ minHeight: 200 }}>
        {aba === "resumo" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {v.discountStatus === "pending" && (
              <div className="vx-notice vx-notice-amber" role="status" style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <span style={{ flex: 1, minWidth: 180 }}>Desconto de <b>{brl(v.discountValue)}</b> ({((v.discountValue / (v.subtotal || 1)) * 100).toFixed(1)}%) acima do limite de {config?.limiteDesconto}%.</span>
                <button type="button" className="vx-btn vx-btn-sm vx-btn-primary" style={{ minHeight: 44 }} onClick={() => acao("desc", () => api(`/gestao/closings/${v.id}/desconto`, { aprovar: true }), "Desconto aprovado.")}>Aprovar desconto</button>
                <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} onClick={() => acao("desc", () => api(`/gestao/closings/${v.id}/desconto`, { aprovar: false }), "Desconto recusado.")}>Recusar</button>
              </div>
            )}
            <div className="vx-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 }}>
              <Info label="Etapa operacional">
                {cancelada ? (v.stageName || "—") : (
                  <>
                    <label className="vx-sr" htmlFor="etapa-venda">Etapa operacional</label>
                    <select id="etapa-venda" className="vx-input" style={{ minHeight: 44 }} value={v.stageId || ""} disabled={!!ocupado}
                      onChange={(e) => acao("mover", () => api(`/gestao/closings/${v.id}/move`, { stageId: Number(e.target.value) }), "Etapa atualizada.")}>
                      {stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </>
                )}
              </Info>
              <Info label="Data da venda">{dataCurta(v.closingDate)}</Info>
              <Info label="Origem">{ORIGENS[v.origin] || v.origin}</Info>
              <Info label="Responsável">{v.sellerName || "—"}</Info>
              <Info label="Previsão de pagamento">{dataCurta(v.paymentDueDate)}</Info>
              <Info label="Entrega ou execução">{dataCurta(v.deliveryDate)}</Info>
              <Info label="Recebido">{brl(v.receivedValue)}</Info>
              <Info label="A receber">{brl(v.pendingValue)}</Info>
            </div>
            <div className="vx-card" style={{ padding: 12, fontSize: 13 }}>
              <b>{v.clientName}</b>
              <div className="vx-mut">{[v.clientPhone, v.clientEmail, v.clientDocument, v.clientAddress].filter(Boolean).join(" · ") || "Sem contato informado"}</div>
              {v.lead && <div className="vx-mut" style={{ marginTop: 4 }}>Lead da RYCS: {v.lead.nome}{v.lead.etapa ? ` · etapa ${v.lead.etapa}` : ""}</div>}
              {v.campanha && <div className="vx-mut">Campanha: {v.campanha.titulo}</div>}
              {v.pedido?.numero && <div className="vx-mut">Pedido {v.pedido.numero}{v.pedido.erpNumero ? ` · ERP nº ${v.pedido.erpNumero}` : ""}{v.pedido.erro ? ` · ${v.pedido.erro}` : ""}</div>}
            </div>
            {v.notes && <div style={{ fontSize: 13 }}><div className="vx-label">Observações</div>{v.notes}</div>}
            {v.fontes?.length > 0 && (
              <details>
                <summary style={{ cursor: "pointer", fontSize: 12.5, minHeight: 32 }}>De onde a IA tirou os dados ({v.fontes.length})</summary>
                <ul style={{ margin: "6px 0 0", paddingLeft: 18, fontSize: 12 }}>{v.fontes.map((x, i) => <li key={i}><b>{ORIGENS[x.origem] || x.origem}</b>: {x.detalhe}</li>)}</ul>
              </details>
            )}
            {!cancelada && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {v.validationStatus === "pending" && (
                  <button type="button" className="vx-btn vx-btn-primary" style={{ minHeight: 44 }} disabled={!!ocupado || v.discountStatus === "pending"}
                    onClick={() => acao("aprovar", () => api(`/gestao/closings/${v.id}/validate`, { validationStatus: "confirmed" }), "Pedido aprovado.")}><Check size={14} aria-hidden="true" /> Aprovar pedido</button>
                )}
                {v.validationStatus === "confirmed" && (
                  <button type="button" className="vx-btn" style={{ minHeight: 44 }} disabled={!!ocupado}
                    onClick={() => acao("reabrir", () => api(`/gestao/closings/${v.id}/validate`, { validationStatus: "pending" }), "Pedido voltou para venda registrada.")}><RotateCcw size={14} aria-hidden="true" /> Voltar para venda registrada</button>
                )}
                {v.validationStatus === "confirmed" && config?.erpConectado && v.pedido?.status !== "enviado" && (
                  <button type="button" className="vx-btn" style={{ minHeight: 44 }} disabled={!!ocupado}
                    onClick={() => acao("erp", () => api(`/gestao/closings/${v.id}/erp`, {}), "Pedido enviado ao ERP.")}><Send size={14} aria-hidden="true" /> {ocupado === "erp" ? "Enviando…" : "Enviar ao ERP"}</button>
                )}
              </div>
            )}
          </div>
        )}

        {aba === "itens" && (
          <div className="vx-table-wrap">
            <table className="vx-table" style={{ minWidth: 520 }}>
              <thead><tr><th>Item</th><th>Tipo</th><th style={{ textAlign: "right" }}>Qtd.</th><th style={{ textAlign: "right" }}>Valor unit.</th><th style={{ textAlign: "right" }}>Subtotal</th></tr></thead>
              <tbody>
                {(v.itens || []).map((i, k) => (
                  <tr key={k}><td style={{ whiteSpace: "normal" }}>{i.nome}{i.origem && i.origem !== "manual" ? <span className="vx-mut"> · {ORIGENS[i.origem]}</span> : null}</td>
                    <td>{i.tipo === "servico" ? "Serviço" : "Produto"}</td><td style={{ textAlign: "right" }}>{i.quantidade}</td>
                    <td className="vx-mono" style={{ textAlign: "right" }}>{brl(i.valor)}</td><td className="vx-mono" style={{ textAlign: "right" }}>{brl(i.quantidade * i.valor)}</td></tr>
                ))}
                {!v.itens?.length && <tr><td colSpan={5} style={{ whiteSpace: "normal" }}>{v.productOrService || "Venda registrada sem itens detalhados."}</td></tr>}
              </tbody>
              <tfoot>
                <tr><td colSpan={4} style={{ textAlign: "right" }}>Subtotal</td><td className="vx-mono" style={{ textAlign: "right" }}>{brl(v.subtotal ?? v.totalValue)}</td></tr>
                {v.discountValue > 0 && <tr><td colSpan={4} style={{ textAlign: "right" }}>Desconto</td><td className="vx-mono" style={{ textAlign: "right" }}>−{brl(v.discountValue)}</td></tr>}
                <tr><td colSpan={4} style={{ textAlign: "right", fontWeight: 700 }}>Total</td><td className="vx-mono" style={{ textAlign: "right", fontWeight: 700 }}>{brl(v.totalValue)}</td></tr>
              </tfoot>
            </table>
          </div>
        )}

        {aba === "pagamentos" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div className="vx-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 10 }}>
              <Info label="Total">{brl(v.totalValue)}</Info><Info label="Recebido">{brl(v.receivedValue)}</Info>
              <Info label="A receber">{brl(v.pendingValue)}</Info><Info label="Situação">{cancelada ? "Cancelada" : PAGAMENTO[v.paymentStatus]?.label}</Info>
              <Info label="Condições">{[v.paymentMethod, v.paymentTerms].filter(Boolean).join(" · ") || "—"}</Info>
            </div>
            <div className="vx-mut" style={{ fontSize: 11.5 }}>A situação do pagamento é independente da etapa operacional.</div>
            {(v.payments || []).map((p) => (
              <div key={p.id} className="vx-row" style={{ justifyContent: "space-between", gap: 8, padding: "8px 10px", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)" }}>
                <span style={{ fontSize: 13 }}><b className="vx-mono">{brl(p.valor)}</b> · {dataCurta(p.data)}{p.metodo ? ` · ${p.metodo}` : ""}{p.obs ? <span className="vx-mut"> · {p.obs}</span> : null}</span>
                {!cancelada && <button type="button" className="vx-btn vx-btn-ghost" style={{ minWidth: 44, minHeight: 44 }} aria-label={`Remover pagamento de ${brl(p.valor)}`}
                  onClick={() => { if (window.confirm("Remover este recebimento?")) acao("pag", () => apiDelete(`/gestao/closings/${v.id}/pagamentos/${p.id}`), "Recebimento removido."); }}><Trash2 size={14} /></button>}
              </div>
            ))}
            {!v.payments?.length && <div className="vx-mut" style={{ fontSize: 12.5 }}>Nenhum recebimento registrado.</div>}
            {!cancelada && v.pendingValue > 0 && (
              <div className="vx-card" style={{ padding: 12, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8, alignItems: "end" }}>
                <Campo label="Valor recebido (R$)">{(fid) => <input id={fid} className="vx-input" style={{ minHeight: 44 }} inputMode="decimal" value={pag.valor} onChange={(e) => setPag({ ...pag, valor: e.target.value })} placeholder={String(v.pendingValue).replace(".", ",")} />}</Campo>
                <Campo label="Data">{(fid) => <input id={fid} type="date" className="vx-input" style={{ minHeight: 44 }} value={pag.data} onChange={(e) => setPag({ ...pag, data: e.target.value })} />}</Campo>
                <Campo label="Forma">{(fid) => (
                  <select id={fid} className="vx-input" style={{ minHeight: 44 }} value={pag.metodo} onChange={(e) => setPag({ ...pag, metodo: e.target.value })}>
                    <option value="">Selecione</option>{FORMAS.map((x) => <option key={x}>{x}</option>)}
                  </select>
                )}</Campo>
                <button type="button" className="vx-btn vx-btn-primary" style={{ minHeight: 44 }} disabled={!!ocupado}
                  onClick={async () => { const r = await acao("pag", () => api(`/gestao/closings/${v.id}/pagamentos`, { valor: num(pag.valor), data: deInputData(pag.data), metodo: pag.metodo }), "Recebimento registrado."); if (r) setPag({ valor: "", data: "", metodo: "", obs: "" }); }}>
                  <Wallet size={14} aria-hidden="true" /> Registrar recebimento</button>
              </div>
            )}
          </div>
        )}

        {aba === "documentos" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {(v.documents || []).map((d) => (
              <div key={d.id} className="vx-row" style={{ justifyContent: "space-between", gap: 8, padding: "8px 10px", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)" }}>
                <span style={{ fontSize: 13, minWidth: 0, wordBreak: "break-all" }}><FileText size={13} aria-hidden="true" /> {d.nome} <span className="vx-mut">· {TIPOS_DOC[d.tipo] || d.tipo} · {dataCurta(d.em)}</span></span>
                <span style={{ display: "flex", gap: 4 }}>
                  <button type="button" className="vx-btn vx-btn-ghost" style={{ minWidth: 44, minHeight: 44 }} onClick={() => baixar(d)} aria-label={`Baixar ${d.nome}`}><Download size={14} /></button>
                  <button type="button" className="vx-btn vx-btn-ghost" style={{ minWidth: 44, minHeight: 44 }} aria-label={`Remover ${d.nome}`}
                    onClick={() => { if (window.confirm(`Remover ${d.nome}?`)) acao("doc", () => apiDelete(`/gestao/closings/${v.id}/documentos/${d.id}`), "Documento removido."); }}><Trash2 size={14} /></button>
                </span>
              </div>
            ))}
            {!v.documents?.length && <div className="vx-mut" style={{ fontSize: 12.5 }}>Nenhum documento anexado.</div>}
            <SeletorArquivos arquivos={arquivos} setArquivos={setArquivos} />
            {arquivos.length > 0 && (
              <div><button type="button" className="vx-btn vx-btn-primary" style={{ minHeight: 44 }} disabled={!!ocupado} onClick={async () => {
                setOcupado("upload");
                const falhas = [];
                for (const a of arquivos) { try { await enviarDocumento(v.id, a.file, a.tipo); } catch (e) { falhas.push(`${a.file.name}: ${e.message}`); } }
                setOcupado(""); setArquivos([]);
                aviso?.(falhas.length ? falhas.join(" ") : "Documentos anexados.");
                carregar();
              }}><Upload size={14} aria-hidden="true" /> {ocupado === "upload" ? "Enviando…" : `Enviar ${arquivos.length} arquivo(s)`}</button></div>
            )}
          </div>
        )}

        {aba === "profissionais" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {(v.professionals || []).map((p) => (
              <div key={`${p.tipo}-${p.id}`} className="vx-row" style={{ justifyContent: "space-between", gap: 8, padding: "10px 12px", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", flexWrap: "wrap" }}>
                <span style={{ minWidth: 0, fontSize: 13 }}>
                  <b>{p.nome}</b> <span className="vx-mut">· {p.papel} · {p.tipo === "interno" ? "Meu time" : "Profissional RYCS"}</span>
                  <div className="vx-mut" style={{ fontSize: 11.5 }}>{p.regra}</div>
                </span>
                <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <b className="vx-mono">{brl(p.comissaoValor)}</b>
                  {p.tipo === "interno" && p.comissaoValor > 0 && (
                    p.comissaoStatus === "aprovada"
                      ? <Badge tom="brand">Aprovada</Badge>
                      : v.validationStatus === "confirmed"
                        ? <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} onClick={() => acao("com", () => api(`/gestao/closings/${v.id}/comissoes`, { memberId: p.id, status: "aprovada" }), "Comissão aprovada.")}>Aprovar comissão</button>
                        : <Badge tom="muted">Prevista</Badge>
                  )}
                  {p.tipo === "externo" && <Badge tom="indigo">Via campanha</Badge>}
                </span>
              </div>
            ))}
            {!v.professionals?.length && <div className="vx-mut" style={{ fontSize: 12.5 }}>Nenhum profissional vinculado. Use Editar para adicionar.</div>}
            <div className="vx-mut" style={{ fontSize: 11.5 }}>Aprovar a comissão registra a aprovação; o pagamento segue o seu processo de remuneração. Nada é pago automaticamente.</div>
          </div>
        )}

        {aba === "tarefas" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {(v.tarefas || []).map((t) => (
              <div key={t.id} className="vx-row" style={{ justifyContent: "space-between", gap: 8, padding: "8px 10px", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", flexWrap: "wrap" }}>
                <span style={{ fontSize: 13, minWidth: 0 }}><ListChecks size={13} aria-hidden="true" /> {t.title}<span className="vx-mut"> · {t.responsaveis.map(membro).filter(Boolean).join(", ") || "sem responsável"}{t.dueDate ? ` · até ${dataCurta(t.dueDate)}` : ""}</span></span>
                <Badge tom={t.status === "done" ? "brand" : t.status === "in_progress" ? "indigo" : "muted"}>{{ pending: "Aguardando", in_progress: "Em andamento", awaiting_approval: "Aguard. aprovação", done: "Concluída", cancelled: "Cancelada" }[t.status] || t.status}</Badge>
              </div>
            ))}
            {!v.tarefas?.length && <div className="vx-mut" style={{ fontSize: 12.5 }}>Nenhuma tarefa vinculada. Configure tarefas automáticas nas etapas ou ative “Criar uma tarefa após o fechamento”.</div>}
            <div className="vx-mut" style={{ fontSize: 11.5 }}>As tarefas ficam em Gestão interna → Gestão de tarefas.</div>
          </div>
        )}

        {aba === "historico" && (
          <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
            {(v.history || []).map((h) => (
              <li key={h.id} style={{ display: "flex", gap: 10, fontSize: 13 }}>
                <History size={14} aria-hidden="true" style={{ color: "var(--muted)", flex: "none", marginTop: 3 }} />
                <span>
                  <b>{ACOES_HISTORICO[h.action] || h.action}</b>
                  {h.action === "stage_change" && <span> {h.fromStageName ? `${h.fromStageName} → ` : ""}{h.toStageName}</span>}
                  {h.action === "validation" && <span> → {SITUACAO[h.toStatus]?.label || h.toStatus}</span>}
                  {h.notes && <span className="vx-mut"> · {h.notes}</span>}
                  <div className="vx-mut" style={{ fontSize: 11.5 }}>{dataHora(h.createdAt)} · {h.performedByName}</div>
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </Modal>
  );
}

function Info({ label, children }) {
  return (
    <div style={{ padding: "8px 10px", background: "var(--surface-2)", borderRadius: "var(--radius-sm)", minWidth: 0 }}>
      <div className="vx-mut" style={{ fontSize: 11, fontWeight: 600 }}>{label}</div>
      <div style={{ fontSize: 13, fontWeight: 600, wordBreak: "break-word" }}>{children}</div>
    </div>
  );
}

// ── Configurar etapas e automações ──────────────────────────────────────────
function ConfigEtapas({ stages, team, config, onFechar, onMudou, aviso }) {
  const [aba, setAba] = useState("etapas");
  const [lista, setLista] = useState(stages);
  const [aberta, setAberta] = useState(null);
  const [nova, setNova] = useState("");
  const [excluir, setExcluir] = useState(null);
  const [destino, setDestino] = useState("");
  const [cfg, setCfg] = useState(config);
  const [ocupado, setOcupado] = useState(false);
  const ativos = team.filter((m) => m.status !== "deactivated");
  const totalVendas = lista.reduce((s, x) => s + (x.vendas || 0), 0);

  useEffect(() => { setLista(stages); }, [stages]);

  const rodar = async (fn, ok) => {
    setOcupado(true);
    const r = await fn();
    setOcupado(false);
    if (!r || r.error) { aviso?.(r?.error || "Não foi possível salvar."); return r; }
    if (ok) aviso?.(ok);
    await onMudou();
    return r;
  };

  const mover = async (i, d) => {
    const j = i + d;
    if (j < 0 || j >= lista.length) return;
    const nova = [...lista]; [nova[i], nova[j]] = [nova[j], nova[i]];
    setLista(nova);
    await rodar(() => api("/gestao/pipeline-stages/reorder", { stages: nova.map((s, k) => ({ id: s.id, position: k })) }));
  };

  const aplicarModelo = async (m) => {
    if (m.key !== "personalizado") {
      const msg = `Aplicar o modelo "${m.label}"? As etapas atuais serão substituídas${totalVendas ? ` e ${totalVendas} venda(s) irão para "${m.etapas[0]}"` : ""}.`;
      if (!window.confirm(msg)) return;
    }
    await rodar(() => api("/gestao/pipeline-stages/modelo", { modelo: m.key }), m.key === "personalizado" ? "Modelo personalizado: edite as etapas abaixo." : "Modelo aplicado.");
  };

  const salvarAuto = async (patch) => {
    const novo = { ...cfg, ...patch, automacoes: { ...cfg.automacoes, ...(patch.automacoes || {}) } };
    setCfg(novo);
    const r = await apiPut("/gestao/closings-config", { automacoes: novo.automacoes, limiteDesconto: novo.limiteDesconto });
    if (!r || r.error) aviso?.(r?.error || "Não foi possível salvar.");
    else onMudou();
  };

  return (
    <Modal titulo="Configurar etapas" subtitulo="Defina o processo da empresa depois que a venda é fechada." largura={760} onFechar={onFechar}>
      <div className="vx-seg" role="tablist" aria-label="Configurações">
        <button type="button" role="tab" aria-selected={aba === "etapas"} data-on={aba === "etapas" ? "1" : "0"} style={{ minHeight: 40 }} onClick={() => setAba("etapas")}>Etapas</button>
        <button type="button" role="tab" aria-selected={aba === "automacoes"} data-on={aba === "automacoes" ? "1" : "0"} style={{ minHeight: 40 }} onClick={() => setAba("automacoes")}>Automações</button>
      </div>

      {aba === "etapas" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div>
            <div className="vx-label">Modelos iniciais</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 8 }}>
              {MODELOS.map((m) => (
                <button key={m.key} type="button" disabled={ocupado} onClick={() => aplicarModelo(m)}
                  className={`vx-card${cfg.template === m.key ? " vx-card--sel" : ""}`} style={{ padding: 12, textAlign: "left", cursor: "pointer", minHeight: 44 }}>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{m.label}</div>
                  <div className="vx-mut" style={{ fontSize: 11.5 }}>{m.etapas ? m.etapas.join(" → ") : "A empresa cria suas próprias etapas."}</div>
                </button>
              ))}
            </div>
          </div>

          <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 }}>
            {lista.map((s, i) => (
              <li key={s.id} className="vx-card" style={{ padding: 10 }}>
                <div className="vx-row" style={{ gap: 8, flexWrap: "wrap" }}>
                  <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 99, background: corEtapa(lista, s.id), flex: "none" }} />
                  <span style={{ flex: 1, minWidth: 120, fontWeight: 600, fontSize: 13 }}>{s.name}
                    <span className="vx-mut" style={{ fontWeight: 400 }}> · {s.vendas || 0} venda(s){s.isInitial ? " · inicial" : ""}{s.isCompletion ? " · conclusão" : ""}</span></span>
                  <button type="button" className="vx-btn vx-btn-ghost" style={{ minWidth: 44, minHeight: 44 }} disabled={i === 0 || ocupado} onClick={() => mover(i, -1)} aria-label={`Subir ${s.name}`}><ArrowUp size={14} /></button>
                  <button type="button" className="vx-btn vx-btn-ghost" style={{ minWidth: 44, minHeight: 44 }} disabled={i === lista.length - 1 || ocupado} onClick={() => mover(i, 1)} aria-label={`Descer ${s.name}`}><ArrowDown size={14} /></button>
                  <button type="button" className="vx-btn vx-btn-ghost" style={{ minWidth: 44, minHeight: 44 }} onClick={() => setAberta(aberta === s.id ? null : s.id)} aria-expanded={aberta === s.id} aria-label={`Editar ${s.name}`}><Pencil size={14} /></button>
                  <button type="button" className="vx-btn vx-btn-ghost" style={{ minWidth: 44, minHeight: 44 }} disabled={lista.length <= 1} onClick={() => { setExcluir(s); setDestino(""); }} aria-label={`Excluir ${s.name}`}><Trash2 size={14} /></button>
                </div>
                {aberta === s.id && <EditarEtapa etapa={s} ativos={ativos} ocupado={ocupado} onSalvar={(dados) => rodar(() => apiPatch(`/gestao/pipeline-stages/${s.id}`, dados), "Etapa salva.").then(() => setAberta(null))} />}
              </li>
            ))}
          </ol>

          <div style={{ display: "flex", gap: 6 }}>
            <label className="vx-sr" htmlFor="nova-etapa">Nome da nova etapa</label>
            <input id="nova-etapa" className="vx-input" style={{ minHeight: 44 }} value={nova} onChange={(e) => setNova(e.target.value)} placeholder="Nova etapa"
              onKeyDown={(e) => { if (e.key === "Enter" && nova.trim()) rodar(() => api("/gestao/pipeline-stages", { name: nova.trim() }), "Etapa criada.").then(() => setNova("")); }} />
            <button type="button" className="vx-btn" style={{ minHeight: 44 }} disabled={!nova.trim() || ocupado}
              onClick={() => rodar(() => api("/gestao/pipeline-stages", { name: nova.trim() }), "Etapa criada.").then(() => setNova(""))}><Plus size={14} aria-hidden="true" /> Adicionar</button>
          </div>

          {excluir && (
            <div className="vx-notice vx-notice-amber" role="alert" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <b>Excluir a etapa “{excluir.name}”?</b>
              {excluir.vendas > 0 ? (
                <>
                  <span>Ela tem {excluir.vendas} venda(s). Escolha para qual etapa transferir:</span>
                  <label className="vx-sr" htmlFor="destino-etapa">Etapa de destino</label>
                  <select id="destino-etapa" className="vx-input" style={{ minHeight: 44 }} value={destino} onChange={(e) => setDestino(e.target.value)}>
                    <option value="">Selecione</option>{lista.filter((x) => x.id !== excluir.id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                  </select>
                </>
              ) : <span>Nenhuma venda está nessa etapa.</span>}
              <div style={{ display: "flex", gap: 6 }}>
                <button type="button" className="vx-btn vx-btn-danger" style={{ minHeight: 44 }} disabled={ocupado || (excluir.vendas > 0 && !destino)}
                  onClick={() => rodar(() => api(`/gestao/pipeline-stages/${excluir.id}/excluir`, { transferTo: destino ? Number(destino) : undefined }), "Etapa excluída.").then((r) => { if (r && !r.error) setExcluir(null); })}>Excluir etapa</button>
                <button type="button" className="vx-btn" style={{ minHeight: 44 }} onClick={() => setExcluir(null)}>Manter</button>
              </div>
            </div>
          )}
        </div>
      )}

      {aba === "automacoes" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {AUTOMACOES.map((a) => {
            const bloqueada = a.key === "sincronizarErp" && !cfg.erpConectado;
            return (
              <div key={a.key} className="vx-card" style={{ padding: 12, opacity: bloqueada ? 0.65 : 1 }}>
                <label style={{ display: "flex", gap: 10, alignItems: "flex-start", cursor: bloqueada ? "not-allowed" : "pointer", minHeight: 44 }}>
                  <input type="checkbox" style={{ width: 20, height: 20, marginTop: 1, flex: "none" }} disabled={bloqueada}
                    checked={!!cfg.automacoes?.[a.key] && !bloqueada} onChange={(e) => salvarAuto({ automacoes: { [a.key]: e.target.checked } })} />
                  <span>
                    <span style={{ fontWeight: 600, fontSize: 13 }}>{a.label}</span>
                    <span className="vx-mut" style={{ display: "block", fontSize: 12 }}>{bloqueada ? "Conecte um ERP em Leads → Integrações para usar." : a.desc}</span>
                  </span>
                </label>
                {a.key === "aprovarDescontos" && cfg.automacoes?.aprovarDescontos && (
                  <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 6, marginLeft: 30, fontSize: 12 }}>
                    <label htmlFor="limite-desc">Pedir aprovação acima de</label>
                    <input id="limite-desc" type="number" min="0" max="100" className="vx-input" style={{ width: 80, minHeight: 44 }} defaultValue={cfg.limiteDesconto}
                      onBlur={(e) => salvarAuto({ limiteDesconto: Number(e.target.value) || 0 })} />%
                  </div>
                )}
              </div>
            );
          })}
          <div className="vx-mut" style={{ fontSize: 11.5 }}>Nenhuma automação confirma vendas, gera pagamentos ou paga comissões sozinha.</div>
        </div>
      )}
    </Modal>
  );
}

function EditarEtapa({ etapa, ativos, ocupado, onSalvar }) {
  const [d, setD] = useState({
    name: etapa.name, responsibleId: etapa.responsibleId ? String(etapa.responsibleId) : "", slaDays: etapa.slaDays || "",
    isCompletion: !!etapa.isCompletion, isInitial: !!etapa.isInitial, autoTasks: etapa.autoTasks || [],
  });
  const [tarefa, setTarefa] = useState("");
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 10, borderTop: "1px solid var(--border)", paddingTop: 10 }}>
      <div className="vx-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 8 }}>
        <Campo label="Nome">{(id) => <input id={id} className="vx-input" style={{ minHeight: 44 }} value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />}</Campo>
        <Campo label="Responsável">{(id) => (
          <select id={id} className="vx-input" style={{ minHeight: 44 }} value={d.responsibleId} onChange={(e) => setD({ ...d, responsibleId: e.target.value })}>
            <option value="">Responsável da venda</option>{ativos.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        )}</Campo>
        <Campo label="Prazo da etapa (dias)">{(id) => <input id={id} type="number" min="0" className="vx-input" style={{ minHeight: 44 }} value={d.slaDays} onChange={(e) => setD({ ...d, slaDays: e.target.value })} />}</Campo>
      </div>
      <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 12.5 }}>
        <label style={{ display: "inline-flex", gap: 6, alignItems: "center", minHeight: 44 }}><input type="checkbox" checked={d.isInitial} onChange={(e) => setD({ ...d, isInitial: e.target.checked })} /> Etapa inicial das novas vendas</label>
        <label style={{ display: "inline-flex", gap: 6, alignItems: "center", minHeight: 44 }}><input type="checkbox" checked={d.isCompletion} onChange={(e) => setD({ ...d, isCompletion: e.target.checked })} /> Marca a venda como concluída</label>
      </div>
      <div>
        <div className="vx-label">Tarefas automáticas ao entrar nesta etapa</div>
        {d.autoTasks.map((t, i) => (
          <div key={i} className="vx-row" style={{ gap: 6, marginBottom: 4 }}>
            <Zap size={13} aria-hidden="true" style={{ color: "var(--brand)" }} /><span style={{ flex: 1, fontSize: 12.5 }}>{t.titulo}{t.prazoDias ? ` · ${t.prazoDias} dia(s)` : ""}</span>
            <button type="button" className="vx-btn vx-btn-ghost" style={{ minWidth: 44, minHeight: 44 }} aria-label={`Remover tarefa ${t.titulo}`} onClick={() => setD({ ...d, autoTasks: d.autoTasks.filter((_, k) => k !== i) })}><X size={13} /></button>
          </div>
        ))}
        <div style={{ display: "flex", gap: 6 }}>
          <label className="vx-sr" htmlFor={`tarefa-${etapa.id}`}>Nova tarefa automática</label>
          <input id={`tarefa-${etapa.id}`} className="vx-input" style={{ minHeight: 44 }} value={tarefa} onChange={(e) => setTarefa(e.target.value)} placeholder="Ex.: Enviar contrato para assinatura" />
          <button type="button" className="vx-btn" style={{ minHeight: 44 }} disabled={!tarefa.trim()} onClick={() => { setD({ ...d, autoTasks: [...d.autoTasks, { titulo: tarefa.trim(), prazoDias: Number(d.slaDays) || 0 }] }); setTarefa(""); }}><Plus size={14} aria-hidden="true" /> Incluir</button>
        </div>
      </div>
      <div><button type="button" className="vx-btn vx-btn-primary" style={{ minHeight: 44 }} disabled={ocupado || !d.name.trim()}
        onClick={() => onSalvar({ ...d, responsibleId: d.responsibleId ? Number(d.responsibleId) : null, slaDays: d.slaDays ? Number(d.slaDays) : null })}>Salvar etapa</button></div>
    </div>
  );
}

// ── Página ──────────────────────────────────────────────────────────────────
export default function Fechamentos({ aviso, time = [], campanhas = [], inicial = null, onInicialUsado, onIrIntegracoes }) {
  const [vendas, setVendas] = useState([]);
  const [stats, setStats] = useState(null);
  const [stages, setStages] = useState([]);
  const [team, setTeam] = useState([]);
  const [config, setConfig] = useState({ automacoes: {}, limiteDesconto: 10, erpConectado: false, template: "personalizado" });
  const [fontes, setFontes] = useState({ erp: false, rycs: true, whatsapp: false, instagram: false });
  const [carregando, setCarregando] = useState(true);
  const [view, setView] = useState(() => lerPref("rycs:fechamentos:view", "lista"));
  const [periodo, setPeriodo] = useState(() => lerPref("rycs:fechamentos:periodo", "mes"));
  const [filtros, setFiltros] = useState({ search: "", sellerId: "", professionalId: "", campaignId: "", product: "", origin: "", stageId: "", paymentStatus: "", validationStatus: "" });
  const [mostrarFiltros, setMostrarFiltros] = useState(false);
  const [geradorAberto, setGeradorAberto] = useState(false);
  const [escolha, setEscolha] = useState(false);
  const [form, setForm] = useState(null);
  const [detalhe, setDetalhe] = useState(null);
  const [config_, setConfig_] = useState(false);
  const [arrastando, setArrastando] = useState(null);
  const refGerador = useRef(null);
  const [buscaAtrasada, setBuscaAtrasada] = useState("");

  useEffect(() => { const t = setTimeout(() => setBuscaAtrasada(filtros.search), 300); return () => clearTimeout(t); }, [filtros.search]);
  useEffect(() => { gravarPref("rycs:fechamentos:view", view); }, [view]);
  useEffect(() => { gravarPref("rycs:fechamentos:periodo", periodo); }, [periodo]);

  const query = useMemo(() => {
    const p = new URLSearchParams();
    const r = intervalo(periodo);
    if (r.startDate) p.set("startDate", r.startDate);
    if (r.endDate) p.set("endDate", r.endDate);
    for (const [k, v] of Object.entries({ ...filtros, search: buscaAtrasada })) if (v) p.set(k, v);
    return p.toString();
  }, [periodo, filtros, buscaAtrasada]);

  const statsQuery = useMemo(() => {
    const p = new URLSearchParams(); const r = intervalo(periodo);
    if (r.startDate) p.set("startDate", r.startDate);
    if (r.endDate) p.set("endDate", r.endDate);
    return p.toString();
  }, [periodo]);

  const carregarVendas = useCallback(async () => {
    const r = await api(`/gestao/closings?${query}`);
    setVendas(Array.isArray(r) ? r : []);
    setCarregando(false);
  }, [query]);
  const carregarStats = useCallback(async () => {
    const r = await api(`/gestao/closings-stats?${statsQuery}`);
    if (r && !r.error) setStats(r);
  }, [statsQuery]);
  const carregarBase = useCallback(async () => {
    const [stg, tm, cfg, fts] = await Promise.all([api("/gestao/pipeline-stages"), api("/gestao/team"), api("/gestao/closings-config"), api("/gestao/closings/fontes")]);
    if (Array.isArray(stg)) setStages(stg);
    if (Array.isArray(tm)) setTeam(tm);
    if (cfg && !cfg.error) setConfig(cfg);
    if (fts && !fts.error) setFontes(fts);
  }, []);

  useEffect(() => { carregarBase(); }, [carregarBase]);
  useEffect(() => { carregarVendas(); }, [carregarVendas]);
  useEffect(() => { carregarStats(); }, [carregarStats]);

  // Veio de "Gerar pedido" numa conversa ou na ficha do lead.
  useEffect(() => {
    if (!inicial) return;
    setGeradorAberto(true);
    setTimeout(() => refGerador.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }, [inicial?.k]);

  const atualizarTudo = useCallback(async () => { await Promise.all([carregarVendas(), carregarStats(), carregarBase()]); }, [carregarVendas, carregarStats, carregarBase]);

  const setFiltro = (k, v) => setFiltros((f) => ({ ...f, [k]: v }));
  const filtrosAtivos = Object.entries(filtros).filter(([k, v]) => v && k !== "search").length;
  const limparFiltros = () => setFiltros({ search: "", sellerId: "", professionalId: "", campaignId: "", product: "", origin: "", stageId: "", paymentStatus: "", validationStatus: "" });

  const moverVenda = async (vendaId, stageId) => {
    const v = vendas.find((x) => x.id === vendaId);
    if (!v || v.stageId === stageId) return;
    setVendas((l) => l.map((x) => (x.id === vendaId ? { ...x, stageId } : x)));
    const r = await api(`/gestao/closings/${vendaId}/move`, { stageId });
    if (!r || r.error) aviso?.(r?.error || "Não foi possível mover.");
    atualizarTudo();
  };

  const s = stats || {};
  const al = s.alertas || {};
  const alertas = [
    al.pagamentosAtrasados?.n ? { tom: "red", Icon: TriangleAlert, txt: `${al.pagamentosAtrasados.n} pagamento(s) atrasado(s) · ${brl(al.pagamentosAtrasados.valor)}`, acao: () => { setFiltro("paymentStatus", "atrasado"); setPeriodo("tudo"); } } : null,
    al.entregasAtrasadas?.n ? { tom: "amber", Icon: Clock, txt: `${al.entregasAtrasadas.n} entrega(s) ou execução(ões) atrasada(s)` } : null,
    al.descontosPendentes ? { tom: "amber", Icon: BadgeDollarSign, txt: `${al.descontosPendentes} desconto(s) aguardando aprovação` } : null,
    al.proximos7dias ? { tom: "muted", Icon: Hourglass, txt: `${al.proximos7dias} vencimento(s) ou entrega(s) nos próximos 7 dias` } : null,
  ].filter(Boolean);

  const nomeEtapa = (id) => stages.find((x) => x.id === id)?.name || "—";
  const vendasPorEtapa = useMemo(() => {
    const m = new Map(stages.map((x) => [x.id, []]));
    for (const v of vendas) {
      if (v.validationStatus === "cancelled") continue;
      const alvo = m.has(v.stageId) ? v.stageId : (stages.find((x) => x.isInitial) || stages[0])?.id;
      if (m.has(alvo)) m.get(alvo).push(v);
    }
    return m;
  }, [vendas, stages]);

  const abrirNovaVenda = (dados = null) => { setEscolha(false); setForm({ dados, editando: null }); };

  return (
    <div className="vx-fade">
      <style>{"@keyframes vxGiro{to{transform:rotate(360deg)}}"}</style>

      <header className="vx-page-head">
        <div>
          <h1>Fechamentos</h1>
          <div className="vx-mut" style={{ fontSize: 13 }}>Gerencie suas vendas, acompanhe seus pedidos e monitore seus resultados comerciais.</div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="vx-btn" style={{ minHeight: 44 }} onClick={() => setConfig_(true)}><Settings2 size={15} aria-hidden="true" /> Configurar etapas</button>
          <button type="button" className="vx-btn vx-btn-primary" style={{ minHeight: 44 }} onClick={() => setEscolha(true)}><Plus size={15} aria-hidden="true" /> Nova venda</button>
        </div>
      </header>

      <div className="vx-seg" role="group" aria-label="Período" style={{ marginBottom: 12, maxWidth: "100%" }}>
        {PERIODOS.map((p) => <button key={p.key} type="button" data-on={periodo === p.key ? "1" : "0"} aria-pressed={periodo === p.key} style={{ minHeight: 40 }} onClick={() => setPeriodo(p.key)}>{p.label}</button>)}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10, marginBottom: 14 }}>
        <Indicador Icon={CircleDollarSign} label="Valor total em vendas" valor={brl(s.totalValue)} sub={s.approvedValue ? `${brl(s.approvedValue)} em pedidos aprovados` : "Vendas registradas no período"} />
        <Indicador Icon={Receipt} label="Vendas realizadas" valor={s.count ?? 0} sub={`${s.approvedCount ?? 0} aprovada(s) · ${s.registeredCount ?? 0} a aprovar`} />
        <Indicador Icon={TrendingUp} label="Ticket médio" valor={brl(s.avgTicket)} />
        <Indicador Icon={Wallet} label="Valor recebido" valor={brl(s.receivedValue)} />
        <Indicador Icon={Hourglass} label="Aguardando pagamento" valor={brl(s.pendingValue)} />
        <Indicador Icon={BadgeDollarSign} label="Comissões geradas" valor={brl(s.commissions)} sub="Previstas e aprovadas" />
      </div>

      {alertas.length > 0 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }} role="status">
          {alertas.map((a, i) => (
            <button key={i} type="button" onClick={a.acao} disabled={!a.acao} className={`vx-badge vx-badge-${a.tom}`}
              style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 12px", border: 0, cursor: a.acao ? "pointer" : "default", minHeight: 36, fontSize: 12 }}>
              <a.Icon size={13} aria-hidden="true" /> {a.txt}
            </button>
          ))}
        </div>
      )}

      <Gerador refAncora={refGerador} aberto={geradorAberto} onAlternar={() => setGeradorAberto((v) => !v)} disponiveis={fontes} inicial={inicial}
        aviso={aviso} onIrIntegracoes={onIrIntegracoes} onManual={() => abrirNovaVenda()}
        onGerado={(dados) => { onInicialUsado?.(); abrirNovaVenda(dados); }} />

      {/* Busca, filtros e visualização */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
        <div style={{ position: "relative", flex: "1 1 220px" }}>
          <label className="vx-sr" htmlFor="busca-vendas">Buscar vendas</label>
          <Search size={14} aria-hidden="true" style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--muted)" }} />
          <input id="busca-vendas" className="vx-input" style={{ paddingLeft: 30, minHeight: 44 }} value={filtros.search} onChange={(e) => setFiltro("search", e.target.value)} placeholder="Cliente, telefone ou nº do pedido" />
        </div>
        <button type="button" className="vx-btn" style={{ minHeight: 44 }} onClick={() => setMostrarFiltros((v) => !v)} aria-expanded={mostrarFiltros}>
          Filtros{filtrosAtivos ? ` (${filtrosAtivos})` : ""} {mostrarFiltros ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
        </button>
        <div className="vx-seg" role="group" aria-label="Visualização">
          <button type="button" data-on={view === "lista" ? "1" : "0"} aria-pressed={view === "lista"} style={{ minHeight: 40 }} onClick={() => setView("lista")}><LayoutList size={14} aria-hidden="true" /> Lista</button>
          <button type="button" data-on={view === "quadro" ? "1" : "0"} aria-pressed={view === "quadro"} style={{ minHeight: 40 }} onClick={() => setView("quadro")}><SquareKanban size={14} aria-hidden="true" /> Quadro</button>
        </div>
      </div>

      {mostrarFiltros && (
        <div className="vx-card" style={{ padding: 12, marginBottom: 12, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 8 }}>
          <Campo label="Responsável">{(id) => <select id={id} className="vx-input" style={{ minHeight: 44 }} value={filtros.sellerId} onChange={(e) => setFiltro("sellerId", e.target.value)}><option value="">Todos</option>{team.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>}</Campo>
          {time.length > 0 && <Campo label="Profissional RYCS">{(id) => <select id={id} className="vx-input" style={{ minHeight: 44 }} value={filtros.professionalId} onChange={(e) => setFiltro("professionalId", e.target.value)}><option value="">Todos</option>{time.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select>}</Campo>}
          <Campo label="Campanha">{(id) => <select id={id} className="vx-input" style={{ minHeight: 44 }} value={filtros.campaignId} onChange={(e) => setFiltro("campaignId", e.target.value)}><option value="">Todas</option>{campanhas.map((c) => <option key={c.id} value={c.id}>{c.titulo}</option>)}</select>}</Campo>
          <Campo label="Produto ou serviço">{(id) => <input id={id} className="vx-input" style={{ minHeight: 44 }} value={filtros.product} onChange={(e) => setFiltro("product", e.target.value)} placeholder="Nome do item" />}</Campo>
          <Campo label="Origem">{(id) => <select id={id} className="vx-input" style={{ minHeight: 44 }} value={filtros.origin} onChange={(e) => setFiltro("origin", e.target.value)}><option value="">Todas</option>{Object.entries(ORIGENS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}</Campo>
          <Campo label="Etapa operacional">{(id) => <select id={id} className="vx-input" style={{ minHeight: 44 }} value={filtros.stageId} onChange={(e) => setFiltro("stageId", e.target.value)}><option value="">Todas</option>{stages.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}</Campo>
          <Campo label="Situação do pagamento">{(id) => <select id={id} className="vx-input" style={{ minHeight: 44 }} value={filtros.paymentStatus} onChange={(e) => setFiltro("paymentStatus", e.target.value)}><option value="">Todas</option>{["pago", "parcial", "pendente", "atrasado"].map((k) => <option key={k} value={k}>{PAGAMENTO[k].label}</option>)}</select>}</Campo>
          <Campo label="Situação da venda">{(id) => <select id={id} className="vx-input" style={{ minHeight: 44 }} value={filtros.validationStatus} onChange={(e) => setFiltro("validationStatus", e.target.value)}><option value="">Todas</option>{Object.entries(SITUACAO).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>}</Campo>
          {filtrosAtivos > 0 && <div style={{ display: "flex", alignItems: "flex-end" }}><button type="button" className="vx-btn vx-btn-ghost" style={{ minHeight: 44 }} onClick={limparFiltros}><RotateCcw size={13} aria-hidden="true" /> Limpar filtros</button></div>}
        </div>
      )}

      {/* Lista */}
      {view === "lista" && (
        <div className="vx-table-wrap">
          <table className="vx-table">
            <thead><tr><th>Cliente</th><th>Pedido</th><th style={{ textAlign: "right" }}>Valor</th><th>Responsável</th><th>Data</th><th>Origem</th><th>Etapa</th><th>Pagamento</th></tr></thead>
            <tbody>
              {vendas.map((v) => (
                <tr key={v.id} tabIndex={0} style={{ cursor: "pointer", opacity: v.validationStatus === "cancelled" ? 0.6 : 1 }}
                  onClick={() => setDetalhe(v.id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setDetalhe(v.id); } }}>
                  <td style={{ maxWidth: 240, overflow: "hidden", textOverflow: "ellipsis" }}><b>{v.clientName}</b>{v.validationStatus !== "pending" && <div><Badge tom={SITUACAO[v.validationStatus].tom}>{SITUACAO[v.validationStatus].label}</Badge></div>}</td>
                  <td className="vx-mono">#{v.numero}</td>
                  <td className="vx-mono" style={{ textAlign: "right" }}>{brl(v.totalValue)}</td>
                  <td>{v.sellerName || "—"}</td>
                  <td>{dataCurta(v.closingDate)}</td>
                  <td>{ORIGENS[v.origin] || v.origin}</td>
                  <td><span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 99, background: corEtapa(stages, v.stageId) }} />{v.stageName || nomeEtapa(v.stageId)}</span></td>
                  <td>{v.validationStatus === "cancelled" ? "—" : <Badge tom={PAGAMENTO[v.paymentStatus]?.tom}>{PAGAMENTO[v.paymentStatus]?.label}</Badge>}</td>
                </tr>
              ))}
              {!vendas.length && (
                <tr><td colSpan={8} style={{ whiteSpace: "normal", textAlign: "center", padding: 28 }}>
                  {carregando ? "Carregando…" : (
                    <span className="vx-mut">
                      {filtrosAtivos || filtros.search ? "Nenhuma venda com esses filtros." : "Nenhuma venda neste período."}{" "}
                      <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44, marginLeft: 6 }} onClick={() => setEscolha(true)}><Plus size={13} aria-hidden="true" /> Nova venda</button>
                    </span>
                  )}
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Quadro */}
      {view === "quadro" && (
        <div style={{ display: "flex", gap: 10, overflowX: "auto", paddingBottom: 8 }}>
          {stages.map((st) => {
            const lista = vendasPorEtapa.get(st.id) || [];
            const soma = lista.reduce((a, v) => a + (v.totalValue || 0), 0);
            return (
              <section key={st.id} aria-label={`Etapa ${st.name}`} onDragOver={(e) => e.preventDefault()}
                onDrop={() => { if (arrastando) moverVenda(arrastando, st.id); setArrastando(null); }}
                style={{ flex: "0 0 260px", background: "var(--surface-2)", borderRadius: "var(--radius-md)", padding: 10, minHeight: 160 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
                  <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 99, background: corEtapa(stages, st.id) }} />
                  <b style={{ fontSize: 13, flex: 1 }}>{st.name}</b>
                  <span className="vx-mut" style={{ fontSize: 11 }}>{lista.length} · {brl(soma)}</span>
                </div>
                {lista.map((v) => (
                  <div key={v.id} className="vx-card" draggable onDragStart={() => setArrastando(v.id)} onDragEnd={() => setArrastando(null)}
                    tabIndex={0} onClick={() => setDetalhe(v.id)} onKeyDown={(e) => { if (e.key === "Enter") setDetalhe(v.id); }}
                    style={{ padding: 10, marginBottom: 6, cursor: "grab", opacity: arrastando === v.id ? 0.5 : 1 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
                      <b style={{ fontSize: 13, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{v.clientName}</b>
                      <span className="vx-mono vx-mut" style={{ fontSize: 11 }}>#{v.numero}</span>
                    </div>
                    <div className="vx-mono" style={{ fontWeight: 600, fontSize: 13, margin: "2px 0 6px" }}>{brl(v.totalValue)}</div>
                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                      <Badge tom={PAGAMENTO[v.paymentStatus]?.tom}>{PAGAMENTO[v.paymentStatus]?.label}</Badge>
                      {v.validationStatus === "confirmed" && <Badge tom="indigo">Aprovado</Badge>}
                    </div>
                    {(v.sellerName || v.deliveryDate) && <div className="vx-mut" style={{ fontSize: 11, marginTop: 6 }}>{v.sellerName}{v.sellerName && v.deliveryDate ? " · " : ""}{v.deliveryDate ? `entrega ${dataCurta(v.deliveryDate)}` : ""}</div>}
                    {/* Alternativa ao arrastar para teclado e toque */}
                    <label className="vx-sr" htmlFor={`mover-${v.id}`}>Mover venda #{v.numero} para</label>
                    <select id={`mover-${v.id}`} className="vx-input" value={v.stageId || ""} onClick={(e) => e.stopPropagation()} onChange={(e) => moverVenda(v.id, Number(e.target.value))}
                      style={{ marginTop: 6, minHeight: 44, fontSize: 12 }}>
                      {stages.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                    </select>
                  </div>
                ))}
                {!lista.length && <div className="vx-mut" style={{ fontSize: 12, textAlign: "center", padding: 16 }}>Nenhuma venda</div>}
              </section>
            );
          })}
        </div>
      )}

      {escolha && (
        <Modal titulo="Nova venda" subtitulo="Como você quer registrar?" largura={560} onFechar={() => setEscolha(false)}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10 }}>
            <button type="button" className="vx-card" style={{ padding: 16, textAlign: "left", cursor: "pointer", minHeight: 44 }}
              onClick={() => { setEscolha(false); setGeradorAberto(true); setTimeout(() => refGerador.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50); }}>
              <Sparkles size={20} aria-hidden="true" style={{ color: "var(--brand)" }} />
              <div style={{ fontWeight: 600, marginTop: 8 }}>Gerar com IA</div>
              <div className="vx-mut" style={{ fontSize: 12 }}>Aproveite ERP, leads, Instagram e WhatsApp para preencher o pedido.</div>
            </button>
            <button type="button" className="vx-card" style={{ padding: 16, textAlign: "left", cursor: "pointer", minHeight: 44 }} onClick={() => abrirNovaVenda()}>
              <ReceiptText size={20} aria-hidden="true" style={{ color: "var(--icon-secondary)" }} />
              <div style={{ fontWeight: 600, marginTop: 8 }}>Registro manual</div>
              <div className="vx-mut" style={{ fontSize: 12 }}>Preencha os dados da venda você mesmo.</div>
            </button>
          </div>
        </Modal>
      )}

      {form && (
        <FormVenda inicial={form.dados} editando={form.editando} team={team} time={time} campanhas={campanhas} config={config} aviso={aviso}
          onFechar={() => setForm(null)}
          onSalvo={(id) => { setForm(null); atualizarTudo(); setDetalhe(id); }} />
      )}

      {detalhe && !form && (
        <DetalheVenda key={detalhe} id={detalhe} stages={stages} config={config} team={team} aviso={aviso}
          onFechar={() => setDetalhe(null)} onMudou={atualizarTudo} onAbrir={(id) => setDetalhe(id)}
          onEditar={(v) => setForm({ dados: v, editando: v.id })} />
      )}

      {config_ && <ConfigEtapas stages={stages} team={team} config={config} aviso={aviso} onFechar={() => setConfig_(false)} onMudou={atualizarTudo} />}
    </div>
  );
}
