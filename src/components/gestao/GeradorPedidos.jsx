import { useEffect, useState, useCallback, useId } from "react";
import {
  Plus, ReceiptText, Search, Sparkles, Database, Users, Instagram,
  MessageCircle, ChevronRight, Check, X, AlertTriangle, Plug,
  Copy, Send, Trash2, Settings, Filter, Calendar, ChevronDown,
  RefreshCw, FileDown, ExternalLink, Eye, Pencil, Ban, Layers,
} from "lucide-react";
import { api, apiPatch, apiDelete } from "../../lib/api.js";
import { money, dataCurta } from "../../lib/utils.js";
import { STATUS_PEDIDO, ORIGENS, editavel, errosDoPedido, normalizarPedido, totais, textoPedido } from "../../../shared/pedidos.js";

const AZUL = "#2563eb";
const BORDA = "#e5e7eb";
const VERDE = "#16a34a";
const AMARELO = "#d97706";
const VERMELHO = "#dc2626";
const ROXO = "#7c3aed";

const FONTES = [
  { key: "erp", label: "ERP", desc: "Clientes, produtos, preços e estoque", Icon: Database, color: AZUL, bg: "#eff6ff", placeholder: "Buscar cliente no ERP..." },
  { key: "rycs", label: "RYCS", desc: "Leads, campanhas e negociações", Icon: Users, color: VERDE, bg: "#dcfce7", placeholder: "Buscar lead..." },
  { key: "instagram", label: "Instagram", desc: "Conversas do Direct", Icon: Instagram, color: ROXO, bg: "#f5f3ff", placeholder: "Buscar conversa do Direct..." },
  { key: "whatsapp", label: "WhatsApp", desc: "Histórico de conversas", Icon: MessageCircle, color: "#16a34a", bg: "#dcfce7", placeholder: "Buscar conversa do WhatsApp..." },
];

const STATUS_TABS = [
  { key: "", label: "Todos" },
  { key: "rascunho", label: "Rascunho" },
  { key: "aprovado", label: "Aprovado" },
  { key: "enviado", label: "No ERP" },
  { key: "erro", label: "Recusado" },
  { key: "conferir", label: "Conferir" },
  { key: "cancelado", label: "Cancelado" },
];

function Selo({ status }) {
  const s = STATUS_PEDIDO[status] || STATUS_PEDIDO.rascunho;
  const cores = {
    muted: { bg: "#f3f4f6", color: "#6b7280" },
    indigo: { bg: "#eff6ff", color: AZUL },
    amber: { bg: "#fef3c7", color: AMARELO },
    brand: { bg: "#dcfce7", color: VERDE },
    red: { bg: "#fee2e2", color: VERMELHO },
  };
  const c = cores[s.tom] || cores.muted;
  return <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, fontWeight: 600, padding: "2px 8px", borderRadius: 20, background: c.bg, color: c.color }}>{s.nome}</span>;
}

export default function GeradorPedidos({ aviso }) {
  const [view, setView] = useState("list"); // "list" | "editor" | "settings"
  const [editorId, setEditorId] = useState(null);
  const [stats, setStats] = useState({ total: 0, valorTotal: 0, aguardandoAprovacao: 0, aprovados: 0 });
  const [dados, setDados] = useState(null);
  const [erp, setErp] = useState(null);
  const [statusTab, setStatusTab] = useState("");
  const [origem, setOrigem] = useState("");
  const [fontesSel, setFontesSel] = useState({});
  const [buscaFonte, setBuscaFonte] = useState({});
  const [gerandoIA, setGerandoIA] = useState(false);
  const [buscaOrdem, setBuscaOrdem] = useState("");

  const carregar = useCallback(async () => {
    const [listRes, statsRes] = await Promise.all([
      api(`/pedidos?status=${statusTab}&origem=${origem}`),
      api("/pedidos/stats"),
    ]);
    if (listRes && !listRes.error) { setDados(listRes.pedidos || []); setErp(listRes.erp); }
    if (statsRes && !statsRes.error) setStats(statsRes);
  }, [statusTab, origem]);

  useEffect(() => { carregar(); }, [carregar]);

  const abrirEditor = (id) => { setEditorId(id); setView("editor"); };

  const novoManual = async () => {
    const r = await api("/pedidos", { itens: [] });
    if (!r || r.error) return aviso?.(r?.error || "Erro ao criar pedido.");
    abrirEditor(r.id);
  };

  const gerarComIA = async () => {
    const conversaId = fontesSel.whatsapp?.id || fontesSel.instagram?.id || "";
    const leadId = fontesSel.rycs?.id || "";
    if (!conversaId && !leadId) return aviso?.("Selecione uma conversa ou lead para gerar o pedido.");
    setGerandoIA(true);
    const r = await api("/pedidos/gerar", { conversaId, leadId });
    setGerandoIA(false);
    if (!r || r.error) return aviso?.(r?.error || "Não foi possível gerar o pedido.");
    carregar();
    abrirEditor(r.id);
  };

  const pedidosFiltrados = (dados || []).filter((p) => {
    if (!buscaOrdem) return true;
    const s = buscaOrdem.toLowerCase();
    return String(p.numero).includes(s) || (p.cliente || "").toLowerCase().includes(s);
  });

  if (view === "editor") return <Editor id={editorId} erp={erp} aviso={aviso} onVoltar={() => { setEditorId(null); setView("list"); carregar(); }} irParaIntegracoes={() => {}} />;
  if (view === "settings") return <Configuracoes aviso={aviso} onVoltar={() => setView("list")} />;

  return (
    <div className="vx-fade">
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 20, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 600, color: "#6b7280", textTransform: "uppercase", letterSpacing: ".6px", marginBottom: 4 }}>Gestão interna</div>
          <h1 className="vx-disp" style={{ fontSize: 22, margin: 0 }}>Gerador de pedidos</h1>
          <p style={{ color: "#737373", margin: "4px 0 0", fontSize: 14 }}>Transforme suas negociações em pedidos de forma rápida e inteligente.</p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="vx-btn vx-btn-ghost vx-btn-sm" onClick={() => setView("settings")} style={{ gap: 5 }}>
            <Settings size={15} /> Configurações
          </button>
          <button className="vx-btn vx-btn-primary vx-btn-sm" onClick={novoManual} style={{ gap: 6, background: AZUL, borderColor: AZUL }}>
            <Plus size={16} /> Novo pedido
          </button>
        </div>
      </div>

      {/* Stats */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(190px,1fr))", gap: 12, marginBottom: 24 }}>
        {[
          { label: "Pedidos gerados", value: stats.total, color: AZUL, bg: "#eff6ff", Icon: ReceiptText },
          { label: "Valor total em pedidos", value: money(stats.valorTotal), color: VERDE, bg: "#dcfce7", Icon: Layers, isText: true },
          { label: "Aguardando aprovação", value: stats.aguardandoAprovacao, color: AMARELO, bg: "#fef3c7", Icon: AlertTriangle },
          { label: "Aprovados", value: stats.aprovados, color: VERDE, bg: "#dcfce7", Icon: Check },
        ].map((s, i) => (
          <div key={i} style={{ background: "#fff", border: `1px solid ${BORDA}`, borderRadius: 12, padding: "14px 16px", display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ width: 40, height: 40, borderRadius: 10, background: s.bg, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <s.Icon size={18} style={{ color: s.color }} />
            </span>
            <div>
              <div style={{ fontSize: s.isText ? 15 : 22, fontWeight: 700, color: "#171717", lineHeight: 1 }}>{s.value}</div>
              <div style={{ fontSize: 12, color: "#737373", marginTop: 2 }}>{s.label}</div>
            </div>
          </div>
        ))}
      </div>

      {/* ERP notice */}
      {erp && !erp.conectado && (
        <div style={{ display: "flex", gap: 12, alignItems: "center", padding: "12px 16px", border: `1px solid ${BORDA}`, borderRadius: 12, marginBottom: 20, background: "#fafafa", flexWrap: "wrap" }}>
          <Plug size={18} style={{ color: AZUL, flexShrink: 0 }} />
          <div style={{ flex: "1 1 240px", fontSize: 13 }}>
            <strong>Nenhum ERP conectado.</strong> Você já pode montar pedidos com os serviços cadastrados na RYCS. Com o ERP, entram o catálogo e os clientes.
          </div>
          <button className="vx-btn vx-btn-sm" style={{ minHeight: 36 }} onClick={() => {}}>Conectar ERP</button>
        </div>
      )}

      {/* AI Generator */}
      <div style={{ background: "linear-gradient(135deg,#eff6ff,#f5f3ff)", border: `1px solid #c7d2fe`, borderRadius: 16, padding: "20px 20px 16px", marginBottom: 24 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
          <Sparkles size={18} style={{ color: AZUL }} />
          <span style={{ fontSize: 15, fontWeight: 700, color: "#111" }}>Gerar pedido com IA</span>
        </div>
        <p style={{ fontSize: 13, color: "#6b7280", margin: "0 0 16px" }}>
          Selecione uma ou mais origens. A IA cruza as informações disponíveis e preenche o pedido automaticamente.
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(min(100%,220px),1fr))", gap: 10, marginBottom: 16 }}>
          {FONTES.map((f) => {
            const sel = !!fontesSel[f.key];
            return (
              <div key={f.key}>
                <button onClick={() => setFontesSel((prev) => { const n = { ...prev }; if (n[f.key]) delete n[f.key]; else n[f.key] = {}; return n; })}
                  style={{ width: "100%", textAlign: "left", padding: "12px 14px", borderRadius: 12, border: `2px solid ${sel ? f.color : BORDA}`, background: sel ? f.bg : "#fff", cursor: "pointer", transition: "all .15s", display: "flex", gap: 10, alignItems: "center" }}>
                  <span style={{ width: 32, height: 32, borderRadius: 8, background: f.bg, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <f.Icon size={16} style={{ color: f.color }} />
                  </span>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: "#111" }}>{f.label}</div>
                    <div style={{ fontSize: 11, color: "#9ca3af" }}>{f.desc}</div>
                  </div>
                  {sel && <Check size={14} style={{ color: f.color, marginLeft: "auto", flexShrink: 0 }} />}
                </button>
                {sel && (
                  <BuscaFonte
                    fonte={f} busca={buscaFonte[f.key] || ""} selecionado={fontesSel[f.key]}
                    onBusca={(v) => setBuscaFonte((p) => ({ ...p, [f.key]: v }))}
                    onSelecionar={(item) => setFontesSel((p) => ({ ...p, [f.key]: item }))}
                  />
                )}
              </div>
            );
          })}
        </div>

        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <button className="vx-btn vx-btn-primary" onClick={gerarComIA}
            disabled={gerandoIA || Object.keys(fontesSel).length === 0 || !Object.values(fontesSel).some((v) => v?.id)}
            style={{ background: AZUL, borderColor: AZUL, gap: 6, minHeight: 40 }}>
            {gerandoIA ? <><div className="vx-spinner" style={{ width: 14, height: 14 }} /> Gerando…</> : <><Sparkles size={15} /> Gerar pedido com IA</>}
          </button>
          <button className="vx-btn vx-btn-ghost" onClick={novoManual} style={{ minHeight: 40, fontSize: 13 }}>
            Criar pedido manualmente
          </button>
          {Object.keys(fontesSel).length > 0 && (
            <button className="vx-btn vx-btn-ghost vx-btn-sm" onClick={() => { setFontesSel({}); setBuscaFonte({}); }} style={{ marginLeft: "auto", color: "#9ca3af" }}>
              <X size={13} /> Limpar
            </button>
          )}
        </div>
      </div>

      {/* Filters + List */}
      <div style={{ display: "flex", gap: 10, marginBottom: 14, flexWrap: "wrap", alignItems: "center" }}>
        <div style={{ position: "relative", flex: "1 1 200px", maxWidth: 280 }}>
          <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "#9ca3af" }} />
          <input className="vx-input" placeholder="Buscar pedido ou cliente..." value={buscaOrdem}
            onChange={(e) => setBuscaOrdem(e.target.value)} style={{ paddingLeft: 32, height: 36 }} />
        </div>
        <select className="vx-input" value={origem} onChange={(e) => setOrigem(e.target.value)} style={{ height: 36, width: "auto", minWidth: 110 }}>
          <option value="">Origem</option>
          <option value="whatsapp">WhatsApp</option>
          <option value="instagram">Instagram</option>
          <option value="erp">ERP</option>
          <option value="rycs">RYCS</option>
        </select>
        <button className="vx-btn vx-btn-ghost vx-btn-sm" onClick={carregar} style={{ height: 36 }} title="Atualizar">
          <RefreshCw size={14} />
        </button>
      </div>

      {/* Status tabs */}
      <div style={{ display: "flex", gap: 0, borderBottom: `1px solid ${BORDA}`, marginBottom: 16, overflowX: "auto" }}>
        {STATUS_TABS.map((t) => (
          <button key={t.key} onClick={() => setStatusTab(t.key)} style={{ padding: "8px 14px", fontSize: 13, fontWeight: statusTab === t.key ? 700 : 400, whiteSpace: "nowrap", color: statusTab === t.key ? AZUL : "#6b7280", background: "none", border: "none", borderBottom: statusTab === t.key ? `2px solid ${AZUL}` : "2px solid transparent", cursor: "pointer" }}>
            {t.label}
          </button>
        ))}
      </div>

      {/* Order list */}
      {!dados ? (
        <div style={{ padding: 40, textAlign: "center" }}><div className="vx-spinner" /></div>
      ) : pedidosFiltrados.length === 0 ? (
        <div style={{ textAlign: "center", padding: "48px 20px", border: `1px dashed ${BORDA}`, borderRadius: 12 }}>
          <ReceiptText size={32} strokeWidth={1.3} style={{ color: "#d1d5db", marginBottom: 10 }} />
          <p style={{ fontSize: 14, color: "#737373", margin: 0 }}>
            {statusTab ? "Nenhum pedido neste status." : "Nenhum pedido ainda. Use o gerador acima para começar."}
          </p>
        </div>
      ) : (
        <div className="vx-table-wrap">
          <table className="vx-table" style={{ fontSize: 13 }}>
            <thead>
              <tr>
                <th>Pedido</th>
                <th>Cliente</th>
                <th>Status</th>
                <th>Origem</th>
                <th style={{ textAlign: "right" }}>Valor</th>
                <th>Data</th>
                <th style={{ width: 80 }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {pedidosFiltrados.map((p) => (
                <tr key={p.id} onClick={() => abrirEditor(p.id)} style={{ cursor: "pointer" }}>
                  <td style={{ fontWeight: 600 }}>#{p.numero}</td>
                  <td>{p.cliente || <span style={{ color: "#9ca3af" }}>Sem nome</span>}</td>
                  <td><Selo status={p.status} /></td>
                  <td style={{ color: "#6b7280" }}>{ORIGENS[p.canal] || "RYCS"}</td>
                  <td style={{ textAlign: "right", fontFamily: "monospace", fontWeight: 600 }}>{money(p.total)}</td>
                  <td style={{ color: "#9ca3af" }}>{dataCurta(p.criadoEm)}</td>
                  <td>
                    <div style={{ display: "flex", gap: 4 }} onClick={(e) => e.stopPropagation()}>
                      <button title="Abrir" className="vx-btn vx-btn-ghost vx-btn-sm" onClick={() => abrirEditor(p.id)} style={{ padding: "4px 6px" }}>
                        <Eye size={13} />
                      </button>
                      {erp?.conectado && p.status === "aprovado" && (
                        <button title="Enviar ao ERP" className="vx-btn vx-btn-ghost vx-btn-sm" style={{ padding: "4px 6px", color: AZUL }}
                          onClick={async () => { const r = await api(`/pedidos/${p.id}/enviar`, { reenviar: false }); if (r?.error) aviso?.(r.error); else { aviso?.("Enviado ao ERP."); carregar(); } }}>
                          <Send size={13} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── Busca de conversa/lead por fonte ─────────────────────────────────────
function BuscaFonte({ fonte, busca, selecionado, onBusca, onSelecionar }) {
  const [lista, setLista] = useState([]);
  const [buscando, setBuscando] = useState(false);

  useEffect(() => {
    if (busca.trim().length < 2) { setLista([]); return; }
    let vivo = true;
    setBuscando(true);
    const endpoint =
      fonte.key === "erp" ? `/pedidos/clientes?busca=${encodeURIComponent(busca)}` :
      fonte.key === "rycs" ? `/leads?busca=${encodeURIComponent(busca)}&limit=20` :
      `/canais/conversas?canal=${fonte.key}&busca=${encodeURIComponent(busca)}`;
    const t = setTimeout(() => api(endpoint).then((r) => {
      if (!vivo) return;
      setBuscando(false);
      if (fonte.key === "erp") setLista(r?.clientes || []);
      else if (fonte.key === "rycs") setLista(r?.leads || []);
      else setLista(r?.conversas || []);
    }), 300);
    return () => { vivo = false; clearTimeout(t); };
  }, [busca, fonte.key]);

  const getNome = (item) => {
    if (fonte.key === "erp") return item.nome || item.name;
    if (fonte.key === "rycs") return item.nome || item.name;
    return item.nome || item.usuario || item.id;
  };

  return (
    <div style={{ marginTop: 6 }}>
      {selecionado?.id ? (
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", borderRadius: 8, background: "#f0fdf4", border: `1px solid #bbf7d0`, fontSize: 12 }}>
          <Check size={12} style={{ color: VERDE }} />
          <span style={{ flex: 1, fontWeight: 500 }}>{selecionado.nome || selecionado.name || selecionado.id}</span>
          <button onClick={() => onSelecionar({})} style={{ background: "none", border: "none", cursor: "pointer", color: "#9ca3af", padding: 0 }}><X size={12} /></button>
        </div>
      ) : (
        <>
          <div style={{ position: "relative" }}>
            <Search size={12} style={{ position: "absolute", left: 9, top: "50%", transform: "translateY(-50%)", color: "#9ca3af" }} />
            <input className="vx-input" value={busca} onChange={(e) => onBusca(e.target.value)} placeholder={fonte.placeholder}
              style={{ paddingLeft: 28, height: 34, fontSize: 12 }} />
            {buscando && <div className="vx-spinner" style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", width: 12, height: 12 }} />}
          </div>
          {lista.length > 0 && (
            <div style={{ border: `1px solid ${BORDA}`, borderRadius: 8, background: "#fff", maxHeight: 160, overflowY: "auto", marginTop: 2 }}>
              {lista.map((item, i) => (
                <button key={item.id || item.externoId || i}
                  onClick={() => { onSelecionar({ id: item.id || item.externoId, nome: getNome(item) }); onBusca(""); }}
                  style={{ width: "100%", textAlign: "left", padding: "8px 10px", fontSize: 12, background: "none", border: "none", borderBottom: i < lista.length - 1 ? `1px solid ${BORDA}` : "none", cursor: "pointer", color: "#171717" }}
                  onMouseEnter={(e) => e.currentTarget.style.background = "#f9fafb"}
                  onMouseLeave={(e) => e.currentTarget.style.background = "none"}>
                  {getNome(item)}
                  {item.telefone && <span style={{ color: "#9ca3af", marginLeft: 6 }}>{item.telefone}</span>}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ── Editor de pedido (reutiliza lógica do Pedidos.jsx) ───────────────────
function Editor({ id, erp, aviso, onVoltar, irParaIntegracoes }) {
  const uid = useId();
  const [p, setP] = useState(null);
  const [f, setF] = useState(null);
  const [ocupado, setOcupado] = useState(false);

  const aplicar = (r) => { setP(r); setF({ cliente: r.cliente, itens: r.itens, desconto: r.desconto || "", frete: r.frete || "", observacoes: r.observacoes }); };
  useEffect(() => { api(`/pedidos/${id}`).then((r) => { if (r && !r.error) aplicar(r); else { aviso?.(r?.error || "Pedido não encontrado."); onVoltar(); } }); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!p || !f) return <div style={{ padding: 40, textAlign: "center" }}><div className="vx-spinner" /></div>;
  const pode = editavel(p.status);
  const limpo = normalizarPedido(f);
  const erros = pode ? errosDoPedido(limpo) : [];
  const t = totais(limpo);
  const cli = (k) => (e) => setF({ ...f, cliente: { ...f.cliente, [k]: e.target.value } });
  const item = (i, k, v) => setF({ ...f, itens: f.itens.map((x, n) => (n === i ? { ...x, [k]: v } : x)) });

  const agir = async (fn, ok) => {
    setOcupado(true);
    try {
      const r = await fn();
      if (!r || r.error) { aviso?.(r?.error || "Não foi possível concluir."); const atual = await api(`/pedidos/${id}`); if (atual && !atual.error) aplicar(atual); return null; }
      aplicar(r); if (ok) aviso?.(ok); return r;
    } finally { setOcupado(false); }
  };
  const salvar = () => agir(() => apiPatch(`/pedidos/${id}`, limpo), "Rascunho salvo.");
  const aprovar = async () => { const s = await agir(() => apiPatch(`/pedidos/${id}`, limpo)); if (!s) return; await agir(() => api(`/pedidos/${id}/aprovar`, {}), "Pedido aprovado."); };
  const enviar = (reenviar) => {
    if (reenviar ? !confirm(`Confirme que o pedido ${p.numero} NÃO está no ${erp?.nome || "ERP"}. Reenviar vai criar um novo pedido lá.`) : !confirm(`Enviar o pedido ${p.numero}, de ${money(p.total)}, para o ${erp?.nome || "ERP"}?`)) return;
    agir(() => api(`/pedidos/${id}/enviar`, { reenviar }), "Pedido enviado ao ERP.");
  };
  const cancelar = () => { if (confirm(`Cancelar o pedido ${p.numero}?`)) agir(() => api(`/pedidos/${id}/cancelar`, {}), "Pedido cancelado."); };
  const copiar = async () => { try { await navigator.clipboard.writeText(textoPedido({ ...limpo, numero: p.numero }, money)); aviso?.("Resumo copiado."); } catch { aviso?.("Não foi possível copiar."); } };
  const add = (x) => setF({ ...f, itens: [...f.itens, { erpId: x.erpId || "", codigo: x.codigo || "", nome: x.nome, unidade: x.unidade || "UN", quantidade: 1, valor: x.preco || "", origem: x.origem || "manual" }] });

  return (
    <div className="vx-fade">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 20, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 600, color: "#6b7280", textTransform: "uppercase", letterSpacing: ".6px", marginBottom: 4 }}>
            Gerador de pedidos
          </div>
          <h1 className="vx-disp" style={{ fontSize: 20, margin: 0, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            Pedido #{p.numero} <Selo status={p.status} />
          </h1>
          <p style={{ color: "#737373", margin: "4px 0 0", fontSize: 13 }}>
            {p.motor === "manual" ? "Pedido criado manualmente." : "Rascunho gerado pela IA. Confira cada campo antes de aprovar."}
            {p.erpNumero ? ` · Nº ${p.erpNumero} no ERP.` : ""}
          </p>
        </div>
        <button className="vx-btn vx-btn-ghost vx-btn-sm" onClick={onVoltar}><ChevronRight size={14} style={{ transform: "rotate(180deg)" }} /> Voltar</button>
      </div>

      {p.motor === "claude" && (
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 14px", borderRadius: 10, background: "#eff6ff", border: `1px solid #bfdbfe`, marginBottom: 16, fontSize: 13 }}>
          <Sparkles size={14} style={{ color: AZUL }} />
          <span>Os campos marcados com <strong style={{ color: AZUL }}>IA</strong> foram preenchidos automaticamente. Confira antes de aprovar.</span>
        </div>
      )}

      {p.erro && <div role="alert" style={{ display: "flex", gap: 8, padding: "10px 14px", borderRadius: 10, background: "#fef3c7", border: `1px solid #fde68a`, marginBottom: 16, fontSize: 13, color: AMARELO }}>
        <AlertTriangle size={14} style={{ marginTop: 1, flexShrink: 0 }} /> {p.erro}
      </div>}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,320px),1fr))", gap: 16, alignItems: "start" }}>
        {/* Cliente */}
        <section style={{ background: "#fff", border: `1px solid ${BORDA}`, borderRadius: 14, padding: 18 }}>
          <h2 style={{ fontSize: 15, fontWeight: 700, margin: "0 0 14px", display: "flex", alignItems: "center", gap: 6 }}>
            <Users size={15} style={{ color: AZUL }} /> Cliente
          </h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,180px),1fr))", gap: 10 }}>
            {[["nome", "Nome ou razão social", "text"], ["documento", "CPF ou CNPJ", "text"], ["telefone", "Telefone", "tel"], ["email", "E-mail", "email"], ["endereco", "Endereço de entrega", "text"]].map(([k, l, tipo]) => {
              const aiFilled = p.fontes?.some((x) => x.campo === k && x.origem !== "manual");
              return (
                <div key={k}>
                  <label className="vx-label" style={{ fontSize: 12 }} htmlFor={`${uid}-${k}`}>
                    {l} {aiFilled && <span style={{ fontSize: 10, color: AZUL, fontWeight: 700 }}>IA</span>}
                  </label>
                  <input id={`${uid}-${k}`} className="vx-input" type={tipo} value={f.cliente[k] || ""} disabled={!pode} onChange={cli(k)}
                    style={{ minHeight: 40, borderColor: aiFilled && pode ? "#bfdbfe" : undefined }} />
                </div>
              );
            })}
          </div>
        </section>

        {/* Itens */}
        <section style={{ background: "#fff", border: `1px solid ${BORDA}`, borderRadius: 14, padding: 18, gridColumn: "1 / -1" }}>
          <h2 style={{ fontSize: 15, fontWeight: 700, margin: "0 0 14px" }}>Produtos e serviços</h2>
          {f.itens.length === 0 && <p style={{ fontSize: 13, color: "#9ca3af", margin: "0 0 10px" }}>Nenhum item adicionado. Busque abaixo.</p>}
          {f.itens.map((it, n) => (
            <div key={n} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,110px),1fr))", gap: 8, alignItems: "end", padding: "10px 0", borderTop: n ? `1px solid ${BORDA}` : 0 }}>
              <div style={{ gridColumn: "span 2", minWidth: 0 }}>
                <label className="vx-label" style={{ fontSize: 12 }} htmlFor={`${uid}-i${n}`}>
                  Produto · <span style={{ color: "#9ca3af", fontWeight: 400 }}>{ORIGENS[it.origem] || "Digitado"}{it.codigo ? ` · ${it.codigo}` : ""}</span>
                </label>
                <input id={`${uid}-i${n}`} className="vx-input" value={it.nome} disabled={!pode || it.origem !== "manual"} onChange={(e) => item(n, "nome", e.target.value)} style={{ minHeight: 40 }} />
              </div>
              <div>
                <label className="vx-label" style={{ fontSize: 12 }} htmlFor={`${uid}-q${n}`}>Quantidade</label>
                <input id={`${uid}-q${n}`} className="vx-input" inputMode="decimal" value={it.quantidade} disabled={!pode} onChange={(e) => item(n, "quantidade", e.target.value)} style={{ minHeight: 40 }} />
              </div>
              <div>
                <label className="vx-label" style={{ fontSize: 12 }} htmlFor={`${uid}-v${n}`}>Valor unit.</label>
                <input id={`${uid}-v${n}`} className="vx-input" inputMode="decimal" value={it.valor} disabled={!pode} onChange={(e) => item(n, "valor", e.target.value)} style={{ minHeight: 40 }} />
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, minHeight: 40 }}>
                <span style={{ fontFamily: "monospace", fontSize: 13, fontWeight: 600 }}>{money((limpo.itens[n]?.quantidade || 0) * (limpo.itens[n]?.valor || 0))}</span>
                {pode && <button type="button" className="vx-btn vx-btn-ghost vx-btn-sm" aria-label="Remover" style={{ minHeight: 36, padding: "4px 6px", color: VERMELHO }} onClick={() => setF({ ...f, itens: f.itens.filter((_, k) => k !== n) })}><Trash2 size={13} /></button>}
              </div>
            </div>
          ))}
          {pode && <BuscaProdutoLocal uid={uid} onAdicionar={add} />}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,130px),1fr))", gap: 10, marginTop: 14, alignItems: "end" }}>
            <div>
              <label className="vx-label" style={{ fontSize: 12 }} htmlFor={`${uid}-d`}>Desconto (R$)</label>
              <input id={`${uid}-d`} className="vx-input" inputMode="decimal" value={f.desconto} disabled={!pode} onChange={(e) => setF({ ...f, desconto: e.target.value })} style={{ minHeight: 40 }} />
            </div>
            <div>
              <label className="vx-label" style={{ fontSize: 12 }} htmlFor={`${uid}-fr`}>Frete (R$)</label>
              <input id={`${uid}-fr`} className="vx-input" inputMode="decimal" value={f.frete} disabled={!pode} onChange={(e) => setF({ ...f, frete: e.target.value })} style={{ minHeight: 40 }} />
            </div>
            <div style={{ textAlign: "right", gridColumn: "span 2" }}>
              <div style={{ fontSize: 12, color: "#9ca3af" }}>Subtotal {money(t.subtotal)}</div>
              <div style={{ fontSize: 22, fontWeight: 700 }}>{money(t.total)}</div>
            </div>
          </div>
          <div style={{ marginTop: 12 }}>
            <label className="vx-label" style={{ fontSize: 12 }} htmlFor={`${uid}-o`}>Observações da negociação</label>
            <textarea id={`${uid}-o`} className="vx-input" rows={2} maxLength={1000} value={f.observacoes} disabled={!pode} onChange={(e) => setF({ ...f, observacoes: e.target.value })} style={{ resize: "vertical" }} />
          </div>
        </section>

        {/* Fontes IA */}
        {p.fontes?.length > 0 && (
          <section style={{ background: "#fff", border: `1px solid ${BORDA}`, borderRadius: 14, padding: 18, gridColumn: "1 / -1" }}>
            <h2 style={{ fontSize: 15, fontWeight: 700, margin: "0 0 10px", display: "flex", alignItems: "center", gap: 6 }}>
              <Sparkles size={15} style={{ color: AZUL }} /> Origem dos dados
            </h2>
            <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 5, fontSize: 13 }}>
              {p.fontes.map((x, n) => (
                <li key={n} style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
                  <span style={{ display: "inline-block", fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 20, background: "#eff6ff", color: AZUL, flexShrink: 0, marginTop: 1 }}>
                    {ORIGENS[x.origem] || x.origem}
                  </span>
                  <span style={{ color: "#6b7280" }}>{x.detalhe}{x.aviso && <span style={{ color: AMARELO }}> · {x.aviso}</span>}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {pode && erros.length > 0 && (
        <div style={{ display: "flex", gap: 8, padding: "10px 14px", borderRadius: 10, background: "#fef3c7", border: `1px solid #fde68a`, marginTop: 14, fontSize: 13, color: AMARELO }}>
          <AlertTriangle size={14} style={{ marginTop: 1, flexShrink: 0 }} /> {erros.join(" ")}
        </div>
      )}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 16 }}>
        {pode && <button className="vx-btn" style={{ minHeight: 40 }} disabled={ocupado} onClick={salvar}>Salvar rascunho</button>}
        {pode && <button className="vx-btn vx-btn-primary" style={{ minHeight: 40, background: AZUL, borderColor: AZUL }} disabled={ocupado || erros.length > 0} onClick={aprovar}><Check size={14} /> Aprovar pedido</button>}
        {p.status === "aprovado" && (erp?.conectado
          ? <button className="vx-btn vx-btn-primary" style={{ minHeight: 40, background: AZUL, borderColor: AZUL }} disabled={ocupado} onClick={() => enviar(false)}><Send size={14} /> {ocupado ? "Enviando…" : `Enviar ao ${erp.nome}`}</button>
          : <button className="vx-btn vx-btn-sm" style={{ minHeight: 40 }} onClick={irParaIntegracoes}>Conectar ERP</button>)}
        {p.status === "conferir" && <button className="vx-btn" style={{ minHeight: 40 }} disabled={ocupado} onClick={() => enviar(true)}>Reenviar ao ERP</button>}
        <button className="vx-btn vx-btn-ghost" style={{ minHeight: 40 }} onClick={copiar}><Copy size={13} /> Copiar resumo</button>
        {["rascunho", "erro", "aprovado"].includes(p.status) && <button className="vx-btn" style={{ minHeight: 40, color: VERMELHO, borderColor: VERMELHO }} disabled={ocupado} onClick={cancelar}><X size={13} /> Cancelar</button>}
      </div>
    </div>
  );
}

function BuscaProdutoLocal({ uid, onAdicionar }) {
  const [busca, setBusca] = useState("");
  const [lista, setLista] = useState([]);
  useEffect(() => {
    if (busca.trim().length < 2) { setLista([]); return; }
    let vivo = true;
    const t = setTimeout(() => api(`/pedidos/catalogo?busca=${encodeURIComponent(busca)}`).then((r) => { if (vivo) setLista(r?.produtos || []); }), 250);
    return () => { vivo = false; clearTimeout(t); };
  }, [busca]);
  return (
    <div style={{ marginTop: 12 }}>
      <label className="vx-label" style={{ fontSize: 12 }} htmlFor={`${uid}-bp`}><Search size={11} /> Adicionar produto ou serviço</label>
      <input id={`${uid}-bp`} className="vx-input" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome ou código" style={{ minHeight: 40 }} />
      {busca.trim().length >= 2 && (
        <div style={{ border: `1px solid ${BORDA}`, borderRadius: 10, maxHeight: 220, overflowY: "auto", background: "#fff", marginTop: 4 }}>
          {lista.map((x) => (
            <button key={x.externoId} type="button" style={{ width: "100%", textAlign: "left", padding: "9px 12px", fontSize: 12, background: "none", border: "none", borderBottom: `1px solid ${BORDA}`, cursor: "pointer", color: "#171717" }}
              onMouseEnter={(e) => e.currentTarget.style.background = "#f9fafb"} onMouseLeave={(e) => e.currentTarget.style.background = "none"}
              onClick={() => { onAdicionar(x); setBusca(""); }}>
              {x.nome}{x.codigo ? ` (${x.codigo})` : ""} <span style={{ color: "#9ca3af" }}>· {x.preco ? money(x.preco) : "sem preço"} · {ORIGENS[x.origem]}</span>
            </button>
          ))}
          <button type="button" style={{ width: "100%", textAlign: "left", padding: "9px 12px", fontSize: 12, background: "none", border: "none", cursor: "pointer", color: AZUL, fontWeight: 600 }}
            onMouseEnter={(e) => e.currentTarget.style.background = "#f9fafb"} onMouseLeave={(e) => e.currentTarget.style.background = "none"}
            onClick={() => { onAdicionar({ nome: busca.trim(), origem: "manual" }); setBusca(""); }}>
            + Adicionar "{busca.trim()}" como item avulso
          </button>
        </div>
      )}
    </div>
  );
}

// ── Configurações ─────────────────────────────────────────────────────────
function Configuracoes({ aviso, onVoltar }) {
  const [config, setConfig] = useState({ aprovacaoAutomatica: false, limitedesconto: "", camposObrigatorios: ["nome", "itens"] });

  return (
    <div className="vx-fade">
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20 }}>
        <button className="vx-btn vx-btn-ghost vx-btn-sm" onClick={onVoltar}><ChevronRight size={14} style={{ transform: "rotate(180deg)" }} /> Voltar</button>
        <div>
          <div style={{ fontSize: 11, fontWeight: 600, color: "#6b7280", textTransform: "uppercase", letterSpacing: ".6px" }}>Gerador de pedidos</div>
          <h1 className="vx-disp" style={{ fontSize: 20, margin: 0 }}>Configurações</h1>
        </div>
      </div>

      <div style={{ display: "grid", gap: 16, maxWidth: 560 }}>
        <div style={{ background: "#fff", border: `1px solid ${BORDA}`, borderRadius: 14, padding: 20 }}>
          <h2 style={{ fontSize: 15, fontWeight: 700, margin: "0 0 16px" }}>Aprovação</h2>
          <label style={{ display: "flex", alignItems: "flex-start", gap: 10, cursor: "pointer", padding: "10px 12px", borderRadius: 10, border: `1px solid ${config.aprovacaoAutomatica ? AZUL : BORDA}`, background: config.aprovacaoAutomatica ? "#eff6ff" : "#fff", marginBottom: 10 }}>
            <input type="checkbox" checked={config.aprovacaoAutomatica} onChange={(e) => setConfig((p) => ({ ...p, aprovacaoAutomatica: e.target.checked }))} style={{ marginTop: 2 }} />
            <div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>Aprovação automática</div>
              <div style={{ fontSize: 12, color: "#9ca3af" }}>Aprova o pedido automaticamente após a confirmação do profissional, dentro das regras da empresa.</div>
            </div>
          </label>
          <div>
            <label className="vx-label" style={{ fontSize: 12 }}>Limite máximo de desconto (%)</label>
            <input className="vx-input" type="number" value={config.limitedesconto} onChange={(e) => setConfig((p) => ({ ...p, limitedesconto: e.target.value }))} placeholder="Ex: 10" min="0" max="100" style={{ maxWidth: 160 }} />
          </div>
        </div>

        <div style={{ background: "#fff", border: `1px solid ${BORDA}`, borderRadius: 14, padding: 20 }}>
          <h2 style={{ fontSize: 15, fontWeight: 700, margin: "0 0 12px" }}>Integração com ERP</h2>
          <p style={{ fontSize: 13, color: "#6b7280", margin: "0 0 12px" }}>Configure a conexão com Bling, Tiny ou Omie em <strong>Leads → Integrações</strong>. Os pedidos aprovados serão sincronizados automaticamente.</p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {["Bling", "Tiny", "Omie"].map((erp) => (
              <div key={erp} style={{ padding: "6px 14px", borderRadius: 20, border: `1px solid ${BORDA}`, fontSize: 12, color: "#9ca3af" }}>{erp}</div>
            ))}
          </div>
        </div>

        <div style={{ background: "#fff", border: `1px solid ${BORDA}`, borderRadius: 14, padding: 20 }}>
          <h2 style={{ fontSize: 15, fontWeight: 700, margin: "0 0 12px" }}>Acesso e permissões</h2>
          <p style={{ fontSize: 13, color: "#6b7280", margin: 0 }}>Controle quem pode gerar, editar, aprovar e conceder descontos nos pedidos. Configuração disponível em breve.</p>
        </div>

        <button className="vx-btn vx-btn-primary" style={{ background: AZUL, borderColor: AZUL, alignSelf: "flex-start" }}
          onClick={() => aviso?.("Configurações salvas.")}>
          Salvar configurações
        </button>
      </div>
    </div>
  );
}
