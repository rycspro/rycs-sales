// Leads › Pipeline de vendas. Oportunidades da empresa em quadro (Kanban) ou
// lista, com ficha lateral, etapas configuráveis e leitura do assistente.
// Os dados vêm de /api/pipeline-vendas; leads, conversas, ligações, reuniões,
// tarefas e vendas são lidos das áreas de origem, sem cópia.
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import {
  Plus, Settings2, Search, LayoutGrid, List, X, Briefcase, CircleDollarSign, Trophy, Wallet, Percent, CalendarClock,
  Sparkles, ArrowUp, ArrowDown, Trash2, Pencil, Phone, MessageCircle, Instagram, CalendarPlus, ListChecks, StickyNote,
  Clock, User, Megaphone, Download, AlertTriangle, ChevronRight, Receipt, History,
} from "lucide-react";
import { api } from "../../lib/api.js";
import { indicadores, ACOES_AUTOMATICAS, DIA } from "../../../shared/pipelineVendas.js";

const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const brlCurto = (v) => (Math.abs(Number(v) || 0) >= 1000 ? (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL", notation: "compact", maximumFractionDigits: 1 }) : brl(v));
const dataCurta = (ts) => (ts ? new Date(ts).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" }) : "—");
const dataHora = (ts) => (ts ? new Date(ts).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");
const paraInput = (ts) => (ts ? new Date(ts - new Date(ts).getTimezoneOffset() * 60000).toISOString().slice(0, 10) : "");
const deInput = (s) => (s ? new Date(`${s}T12:00:00`).getTime() : null);
const num = (v) => { const n = Number(String(v ?? "").replace(/\./g, "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };
const tempo = (ts) => {
  if (!ts) return "—";
  const d = Math.floor((Date.now() - ts) / DIA);
  if (d < 1) { const h = Math.max(0, Math.floor((Date.now() - ts) / 3600000)); return h < 1 ? "menos de 1h" : `${h}h`; }
  return `${d} dia${d === 1 ? "" : "s"}`;
};
const lerPref = (k, p) => { try { return localStorage.getItem(k) || p; } catch { return p; } };
const gravarPref = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sem armazenamento */ } };
const toque = { minHeight: 44 };

const PERIODOS = [{ v: "", l: "Todo o período" }, { v: "7", l: "Últimos 7 dias" }, { v: "30", l: "Últimos 30 dias" }, { v: "90", l: "Últimos 90 dias" }, { v: "365", l: "Últimos 12 meses" }];
const STATUS = { aberta: { l: "Em andamento", tom: "info" }, ganha: { l: "Venda realizada", tom: "success" }, perdida: { l: "Perdida", tom: "danger" } };
const ICONE_ATIVIDADE = { nota: StickyNote, ligacao: Phone, whatsapp: MessageCircle, instagram: Instagram, email: MessageCircle, reuniao: CalendarPlus, proposta: Receipt, tarefa: ListChecks, followup: Clock, etapa: ChevronRight, criada: Plus, edicao: Pencil };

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

function Modal({ titulo, subtitulo, largura = 600, onFechar, children, rodape }) {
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

// Seletor de produtos: escolhe do catálogo da empresa ou digita um novo.
function Produtos({ valor, opcoes, onChange }) {
  const [novo, setNovo] = useState("");
  const id = useId();
  const add = (p) => { const t = String(p || "").trim(); if (t && !valor.includes(t)) onChange([...valor, t]); setNovo(""); };
  return (
    <div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: valor.length ? 6 : 0 }}>
        {valor.map((p) => (
          <button key={p} type="button" className="vx-badge vx-badge-info" style={{ border: 0, cursor: "pointer", minHeight: 32, display: "inline-flex", alignItems: "center", gap: 4 }} onClick={() => onChange(valor.filter((x) => x !== p))} aria-label={`Remover ${p}`}>
            {p} <X size={12} aria-hidden="true" />
          </button>
        ))}
      </div>
      <div style={{ display: "flex", gap: 6 }}>
        <input className="vx-input" list={id} value={novo} placeholder="Produto ou serviço" aria-label="Adicionar produto ou serviço" style={{ ...toque, flex: 1 }}
          onChange={(e) => setNovo(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(novo); } }} />
        <datalist id={id}>{opcoes.filter((o) => !valor.includes(o)).map((o) => <option key={o} value={o} />)}</datalist>
        <button type="button" className="vx-btn" style={toque} onClick={() => add(novo)} disabled={!novo.trim()}>Adicionar</button>
      </div>
    </div>
  );
}

function SelectResponsavel({ id, valor, opcoes, onChange, vazio = "Sem responsável" }) {
  const time = opcoes.filter((r) => r.tipo === "time");
  const prof = opcoes.filter((r) => r.tipo === "profissional");
  return (
    <select id={id} className="vx-input" style={toque} value={valor || ""} onChange={(e) => onChange(e.target.value)}>
      <option value="">{vazio}</option>
      {time.length > 0 && <optgroup label="Meu time">{time.map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}</optgroup>}
      {prof.length > 0 && <optgroup label="Profissionais das campanhas">{prof.map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}</optgroup>}
    </select>
  );
}

// ── Nova oportunidade ───────────────────────────────────────────────────────
function NovaOportunidade({ pipeline, opcoes, etapaInicial, onFechar, onCriada, aviso }) {
  const abertas = pipeline.etapas.filter((e) => e.tipo === "aberta");
  const [f, setF] = useState({ clienteNome: "", clienteEmpresa: "", telefone: "", email: "", valor: "", produtos: [], origem: "manual", campaignId: "", responsavelId: "", stageId: etapaInicial || abertas[0]?.id || "", proximaAcao: "", proximaAcaoEm: "", previsaoFechamento: "" });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const salvar = async () => {
    if (f.clienteNome.trim().length < 2) { setErro("Informe o nome do cliente."); return; }
    setSalvando(true); setErro("");
    try {
      const r = await api.post("/pipeline-vendas/oportunidades", { ...f, pipelineId: pipeline.id, valor: num(f.valor), proximaAcaoEm: deInput(f.proximaAcaoEm), previsaoFechamento: deInput(f.previsaoFechamento) });
      aviso?.(r.leadVinculado ? `Oportunidade criada e ligada ao lead ${r.leadVinculado.nome}.` : "Oportunidade criada.");
      onCriada(r.id);
    } catch (e) { setErro(e.message); } finally { setSalvando(false); }
  };
  const grade = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10 };
  return (
    <Modal titulo="Nova oportunidade" subtitulo={`Pipeline: ${pipeline.name}`} onFechar={onFechar} largura={680}
      rodape={<>
        <button type="button" className="vx-btn" style={toque} onClick={onFechar}>Cancelar</button>
        <button type="button" className="vx-btn vx-btn-primary" style={toque} disabled={salvando} onClick={salvar}>{salvando ? "Salvando…" : "Criar oportunidade"}</button>
      </>}>
      <div className="vx-mut" style={{ fontSize: 12.5 }}>Se o telefone ou e-mail já for de um lead da empresa, a oportunidade é ligada a ele, sem criar outro cadastro.</div>
      <div style={grade}>
        <Campo label="Cliente *">{(id) => <input id={id} className="vx-input" style={toque} value={f.clienteNome} onChange={(e) => set("clienteNome", e.target.value)} autoFocus />}</Campo>
        <Campo label="Empresa do cliente">{(id) => <input id={id} className="vx-input" style={toque} value={f.clienteEmpresa} onChange={(e) => set("clienteEmpresa", e.target.value)} />}</Campo>
        <Campo label="Telefone">{(id) => <input id={id} className="vx-input" style={toque} inputMode="tel" value={f.telefone} onChange={(e) => set("telefone", e.target.value)} />}</Campo>
        <Campo label="E-mail">{(id) => <input id={id} className="vx-input" style={toque} type="email" value={f.email} onChange={(e) => set("email", e.target.value)} />}</Campo>
        <Campo label="Valor estimado (R$)">{(id) => <input id={id} className="vx-input" style={toque} inputMode="decimal" value={f.valor} placeholder="0,00" onChange={(e) => set("valor", e.target.value)} />}</Campo>
        <Campo label="Etapa">{(id) => <select id={id} className="vx-input" style={toque} value={f.stageId} onChange={(e) => set("stageId", e.target.value)}>{abertas.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select>}</Campo>
        <Campo label="Responsável">{(id) => <SelectResponsavel id={id} valor={f.responsavelId} opcoes={opcoes.responsaveis} onChange={(v) => set("responsavelId", v)} />}</Campo>
        <Campo label="Origem">{(id) => <select id={id} className="vx-input" style={toque} value={f.origem} onChange={(e) => set("origem", e.target.value)}>{Object.entries(opcoes.origens).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}</Campo>
        <Campo label="Campanha vinculada">{(id) => <select id={id} className="vx-input" style={toque} value={f.campaignId} onChange={(e) => set("campaignId", e.target.value)}><option value="">Nenhuma</option>{opcoes.campanhas.map((c) => <option key={c.id} value={c.id}>{c.titulo}</option>)}</select>}</Campo>
        <Campo label="Previsão de fechamento">{(id) => <input id={id} type="date" className="vx-input" style={toque} value={f.previsaoFechamento} onChange={(e) => set("previsaoFechamento", e.target.value)} />}</Campo>
        <Campo label="Próxima ação">{(id) => <input id={id} className="vx-input" style={toque} value={f.proximaAcao} placeholder="Ex.: Ligar para apresentar a proposta" onChange={(e) => set("proximaAcao", e.target.value)} />}</Campo>
        <Campo label="Data da próxima ação">{(id) => <input id={id} type="date" className="vx-input" style={toque} value={f.proximaAcaoEm} onChange={(e) => set("proximaAcaoEm", e.target.value)} />}</Campo>
      </div>
      <Campo label="Produtos e serviços de interesse"><Produtos valor={f.produtos} opcoes={opcoes.produtos} onChange={(v) => set("produtos", v)} /></Campo>
      {erro && <div role="alert" className="vx-badge vx-badge-danger" style={{ padding: "8px 12px" }}>{erro}</div>}
    </Modal>
  );
}

// ── Mover para etapa que pede dados (venda realizada ou perdido) ────────────
function ConfirmarMovimento({ op, etapa, onFechar, onConfirmar }) {
  const [valor, setValor] = useState(op.valor ? String(op.valor).replace(".", ",") : "");
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const ganho = etapa.tipo === "ganho";
  const ok = async () => {
    try { await onConfirmar(ganho ? { valor: num(valor) } : { motivoPerda: motivo }); }
    catch (e) { setErro(e.message); }
  };
  return (
    <Modal titulo={ganho ? "Venda realizada" : "Marcar como perdida"} subtitulo={op.clienteNome} largura={460} onFechar={onFechar}
      rodape={<>
        <button type="button" className="vx-btn" style={toque} onClick={onFechar}>Cancelar</button>
        <button type="button" className="vx-btn vx-btn-primary" style={toque} onClick={ok}>Confirmar</button>
      </>}>
      {ganho ? (
        <>
          <Campo label="Valor da venda (R$)">{(id) => <input id={id} className="vx-input" style={toque} inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} autoFocus />}</Campo>
          <div className="vx-mut" style={{ fontSize: 12 }}>Mover a oportunidade não gera pagamento de campanha. Para registrar a venda em Fechamentos, use "Registrar venda" na ficha.</div>
        </>
      ) : (
        <Campo label="Motivo da perda">{(id) => <input id={id} className="vx-input" style={toque} value={motivo} placeholder="Ex.: preço, sem orçamento, escolheu concorrente" onChange={(e) => setMotivo(e.target.value)} autoFocus />}</Campo>
      )}
      {erro && <div role="alert" className="vx-badge vx-badge-danger" style={{ padding: "8px 12px" }}>{erro}</div>}
    </Modal>
  );
}

// ── Configurar etapas e pipelines ───────────────────────────────────────────
function FormEtapa({ v, onChange, opcoes, acoesLivres }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}>
      <Campo label="Nome">{(id) => <input id={id} className="vx-input" style={toque} value={v.name} onChange={(e) => onChange({ ...v, name: e.target.value })} />}</Campo>
      <Campo label="Tipo">{(id) => <select id={id} className="vx-input" style={toque} value={v.tipo} onChange={(e) => onChange({ ...v, tipo: e.target.value })}>{Object.entries(opcoes.tiposEtapa).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}</Campo>
      <Campo label="Ação que move para cá">{(id) => <select id={id} className="vx-input" style={toque} value={v.acaoAuto} onChange={(e) => onChange({ ...v, acaoAuto: e.target.value })}><option value="">Nenhuma (só manual)</option>{acoesLivres(v.acaoAuto).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}</Campo>
      <Campo label="Cor">{(id) => <input id={id} type="color" className="vx-input" style={{ ...toque, padding: 4 }} value={v.color} onChange={(e) => onChange({ ...v, color: e.target.value })} />}</Campo>
    </div>
  );
}

function ConfigurarEtapas({ pipeline, pipelines, opcoes, onFechar, onMudou, aviso }) {
  const [nome, setNome] = useState(pipeline.name);
  const [modo, setModo] = useState(pipeline.moveMode);
  const [nova, setNova] = useState({ name: "", color: "#318CE7", tipo: "aberta", acaoAuto: "" });
  const [editando, setEditando] = useState(null);
  const [excluindo, setExcluindo] = useState(null);
  const [destino, setDestino] = useState("");
  const [erro, setErro] = useState("");
  const etapas = pipeline.etapas;
  const exec = async (fn, msg) => { setErro(""); try { await fn(); if (msg) aviso?.(msg); await onMudou(); return true; } catch (e) { setErro(e.message); return false; } };
  const mover = (i, d) => { const ids = etapas.map((e) => e.id); const j = i + d; if (j < 0 || j >= ids.length) return; [ids[i], ids[j]] = [ids[j], ids[i]]; exec(() => api.post(`/pipeline-vendas/pipelines/${pipeline.id}/etapas/ordem`, { ids })); };
  const acoesLivres = (atual) => Object.entries(ACOES_AUTOMATICAS).filter(([k]) => k === atual || !etapas.some((e) => e.acaoAuto === k));

  const linhaEtapa = (e) => ({ name: e.name, color: e.color, tipo: e.tipo, acaoAuto: e.acaoAuto || "" });

  return (
    <Modal titulo="Configurar etapas" subtitulo="Pipelines, etapas e movimentação automática" largura={760} onFechar={onFechar}>
      <section className="vx-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
          <Campo label="Nome do pipeline">{(id) => <input id={id} className="vx-input" style={toque} value={nome} onChange={(e) => setNome(e.target.value)} />}</Campo>
          <Campo label="Movimentação" dica={opcoes.modos[modo]}>{(id) => (
            <select id={id} className="vx-input" style={toque} value={modo} onChange={(e) => setModo(e.target.value)}>
              <option value="manual">Manual</option><option value="automatico">Automática</option><option value="hibrido">Híbrida</option>
            </select>
          )}</Campo>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "space-between" }}>
          <button type="button" className="vx-btn vx-btn-primary" style={toque} disabled={nome === pipeline.name && modo === pipeline.moveMode}
            onClick={() => exec(() => api.patch(`/pipeline-vendas/pipelines/${pipeline.id}`, { name: nome, moveMode: modo }), "Pipeline atualizado.")}>Salvar pipeline</button>
          {pipelines.length > 1 && (
            <button type="button" className="vx-btn vx-btn-ghost" style={{ ...toque, color: "var(--danger, #E5534B)" }} onClick={() => { setExcluindo({ tipo: "pipeline" }); setDestino(""); }}>
              <Trash2 size={14} aria-hidden="true" /> Excluir pipeline
            </button>
          )}
        </div>
      </section>

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {etapas.map((e, i) => (
          <div key={e.id} className="vx-card" style={{ padding: 10 }}>
            {editando?.id === e.id ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <FormEtapa v={editando.v} onChange={(v) => setEditando({ id: e.id, v })} opcoes={opcoes} acoesLivres={acoesLivres} />
                <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                  <button type="button" className="vx-btn" style={toque} onClick={() => setEditando(null)}>Cancelar</button>
                  <button type="button" className="vx-btn vx-btn-primary" style={toque} onClick={async () => { if (await exec(() => api.patch(`/pipeline-vendas/etapas/${e.id}`, editando.v), "Etapa atualizada.")) setEditando(null); }}>Salvar</button>
                </div>
              </div>
            ) : (
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 99, background: e.color, flexShrink: 0 }} />
                <b style={{ fontSize: 13.5, flex: 1, minWidth: 120 }}>{e.name}</b>
                {e.tipo !== "aberta" && <Badge tom={e.tipo === "ganho" ? "success" : "danger"}>{opcoes.tiposEtapa[e.tipo]}</Badge>}
                {e.acaoAuto && <Badge tom="info">Auto: {ACOES_AUTOMATICAS[e.acaoAuto]}</Badge>}
                <button type="button" className="vx-btn vx-btn-ghost" style={{ minWidth: 44, minHeight: 44 }} aria-label={`Subir ${e.name}`} disabled={i === 0} onClick={() => mover(i, -1)}><ArrowUp size={15} /></button>
                <button type="button" className="vx-btn vx-btn-ghost" style={{ minWidth: 44, minHeight: 44 }} aria-label={`Descer ${e.name}`} disabled={i === etapas.length - 1} onClick={() => mover(i, 1)}><ArrowDown size={15} /></button>
                <button type="button" className="vx-btn vx-btn-ghost" style={{ minWidth: 44, minHeight: 44 }} aria-label={`Editar ${e.name}`} onClick={() => setEditando({ id: e.id, v: linhaEtapa(e) })}><Pencil size={15} /></button>
                <button type="button" className="vx-btn vx-btn-ghost" style={{ minWidth: 44, minHeight: 44 }} aria-label={`Excluir ${e.name}`} disabled={etapas.length <= 1} onClick={() => { setExcluindo({ tipo: "etapa", etapa: e }); setDestino(""); }}><Trash2 size={15} /></button>
              </div>
            )}
          </div>
        ))}
      </div>

      <section className="vx-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
        <b style={{ fontSize: 13.5 }}>Adicionar etapa</b>
        <FormEtapa v={nova} onChange={setNova} opcoes={opcoes} acoesLivres={acoesLivres} />
        <div><button type="button" className="vx-btn" style={toque} disabled={!nova.name.trim()} onClick={async () => { if (await exec(() => api.post(`/pipeline-vendas/pipelines/${pipeline.id}/etapas`, nova), "Etapa adicionada.")) setNova({ name: "", color: "#318CE7", tipo: "aberta", acaoAuto: "" }); }}><Plus size={14} aria-hidden="true" /> Adicionar etapa</button></div>
      </section>

      {excluindo && (
        <div className="vx-card" role="alertdialog" aria-label="Confirmar exclusão" style={{ padding: 14, borderColor: "var(--danger, #E5534B)", display: "flex", flexDirection: "column", gap: 8 }}>
          <b style={{ fontSize: 13.5 }}>{excluindo.tipo === "etapa" ? `Excluir a etapa "${excluindo.etapa.name}"?` : `Excluir o pipeline "${pipeline.name}"?`}</b>
          <div className="vx-mut" style={{ fontSize: 12.5 }}>Se houver oportunidades, escolha para onde elas vão. O histórico é mantido.</div>
          <Campo label={excluindo.tipo === "etapa" ? "Transferir oportunidades para a etapa" : "Transferir oportunidades para o pipeline"}>{(id) => (
            <select id={id} className="vx-input" style={toque} value={destino} onChange={(e) => setDestino(e.target.value)}>
              <option value="">Escolha…</option>
              {(excluindo.tipo === "etapa" ? etapas.filter((x) => x.id !== excluindo.etapa.id) : pipelines.filter((p) => p.id !== pipeline.id)).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          )}</Campo>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
            <button type="button" className="vx-btn" style={toque} onClick={() => setExcluindo(null)}>Cancelar</button>
            <button type="button" className="vx-btn vx-btn-primary" style={toque} onClick={async () => {
              const ok = excluindo.tipo === "etapa"
                ? await exec(() => api.post(`/pipeline-vendas/etapas/${excluindo.etapa.id}/excluir`, { transferTo: destino || undefined }), "Etapa excluída.")
                : await exec(() => api.post(`/pipeline-vendas/pipelines/${pipeline.id}/excluir`, { transferTo: destino || undefined }), "Pipeline excluído.");
              if (ok) { setExcluindo(null); if (excluindo.tipo === "pipeline") onFechar(); }
            }}>Excluir</button>
          </div>
        </div>
      )}
      {erro && <div role="alert" className="vx-badge vx-badge-danger" style={{ padding: "8px 12px" }}>{erro}</div>}
    </Modal>
  );
}

// ── Ficha lateral ───────────────────────────────────────────────────────────
function Secao({ Icon, titulo, vazio, children, qtd }) {
  return (
    <section style={{ borderTop: "1px solid var(--border)", paddingTop: 12 }}>
      <h3 style={{ margin: "0 0 8px", fontSize: 13.5, display: "flex", alignItems: "center", gap: 6 }}><Icon size={14} aria-hidden="true" /> {titulo}{qtd ? <span className="vx-mut" style={{ fontWeight: 400 }}>· {qtd}</span> : null}</h3>
      {qtd === 0 ? <div className="vx-mut" style={{ fontSize: 12.5 }}>{vazio}</div> : children}
    </section>
  );
}

function Ficha({ id, pipeline, opcoes, onFechar, onMudou, aviso, setAba }) {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState("");
  const [acao, setAcao] = useState(null);
  const [form, setForm] = useState({});
  const [edit, setEdit] = useState(null);
  const [mov, setMov] = useState(null);
  const tid = useId();
  const carregar = useCallback(async () => {
    try { setD(await api.get(`/pipeline-vendas/oportunidades/${id}`)); } catch (e) { setErro(e.message); }
  }, [id]);
  useEffect(() => { carregar(); }, [carregar]);
  useEffect(() => { const esc = (e) => { if (e.key === "Escape" && !mov) onFechar(); }; window.addEventListener("keydown", esc); return () => window.removeEventListener("keydown", esc); }, [onFechar, mov]);
  const depois = async (msg) => { if (msg) aviso?.(msg); setAcao(null); setForm({}); await carregar(); onMudou(); };
  const exec = async (fn, msg) => { try { await fn(); await depois(msg); } catch (e) { aviso?.(e.message); } };
  const o = d?.oportunidade;
  const etapa = o && pipeline.etapas.find((e) => e.id === o.stageId);

  const mover = (stageId) => {
    const dest = pipeline.etapas.find((e) => e.id === stageId);
    if (!dest || dest.id === o.stageId) return;
    if (dest.tipo !== "aberta") { setMov(dest); return; }
    exec(() => api.post(`/pipeline-vendas/oportunidades/${o.id}/mover`, { stageId }), `Movida para ${dest.name}.`);
  };

  const registrarVenda = async () => {
    const valor = num(form.valor ?? o.valor);
    if (!(valor > 0)) { aviso?.("Informe o valor da venda."); return; }
    try {
      const r = await api.post("/gestao/closings", { clientName: o.clienteNome, clientPhone: o.telefone, clientEmail: o.email, totalValue: valor, dealId: o.id, leadId: o.leadId, campaignId: o.campaignId, productOrService: o.produtos.join(", "), requestKey: `pipeline-${o.id}` });
      await api.post(`/pipeline-vendas/oportunidades/${o.id}/venda`, { closingId: r.id });
      const ganho = pipeline.etapas.find((e) => e.tipo === "ganho");
      if (ganho && ganho.id !== o.stageId) { try { await api.post(`/pipeline-vendas/oportunidades/${o.id}/mover`, { stageId: ganho.id, valor }); } catch { /* etapa automática: move quando a venda for aprovada */ } }
      await depois("Venda registrada em Fechamentos. Ela aguarda aprovação lá.");
    } catch (e) { aviso?.(e.message); }
  };

  const agendarReuniao = async () => {
    if (!form.data || !form.hora) { aviso?.("Informe data e hora."); return; }
    const ini = new Date(`${form.data}T${form.hora}:00`).getTime();
    const titulo = form.titulo || `Reunião com ${o.clienteNome}`;
    try {
      await api.post("/calendario", { title: titulo, startAt: ini, endAt: ini + (Number(form.duracao) || 30) * 60000, leadId: o.leadId || undefined, campaignId: o.campaignId || undefined, meetingLink: form.link || undefined, participants: o.email || o.telefone ? [{ name: o.clienteNome, email: o.email || null, phone: o.telefone || null, role: "guest" }] : [] });
      await api.post(`/pipeline-vendas/oportunidades/${o.id}/atividades`, { tipo: "reuniao", texto: `${titulo} em ${new Date(ini).toLocaleString("pt-BR")}` });
      await depois("Reunião agendada no Calendário.");
    } catch (e) { aviso?.(e.message); }
  };

  const salvarEdicao = () => exec(() => api.patch(`/pipeline-vendas/oportunidades/${o.id}`, {
    ...edit, valor: num(edit.valor), proximaAcaoEm: deInput(edit.proximaAcaoEm), previsaoFechamento: deInput(edit.previsaoFechamento),
  }).then(() => setEdit(null)), "Oportunidade atualizada.");

  const botoes = [
    ["nota", StickyNote, "Anotação"], ["ligacao", Phone, "Registrar ligação"], ["whatsapp", MessageCircle, "Registrar WhatsApp"],
    ["reuniao", CalendarPlus, "Agendar reunião"], ["followup", Clock, "Follow-up"], ["tarefa", ListChecks, "Criar tarefa"], ["venda", Receipt, "Registrar venda"],
  ];

  return (
    <div className="vx-overlay" style={{ justifyContent: "flex-end", alignItems: "stretch", padding: 0 }} onClick={(e) => { if (e.target === e.currentTarget) onFechar(); }}>
      <aside role="dialog" aria-modal="true" aria-labelledby={tid} style={{ width: "min(560px, 100vw)", height: "100%", background: "var(--surface)", borderLeft: "1px solid var(--border)", overflowY: "auto", padding: "18px 18px 40px", display: "flex", flexDirection: "column", gap: 12, boxShadow: "-8px 0 30px rgba(0,0,0,.12)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "flex-start" }}>
          <div style={{ minWidth: 0 }}>
            <h2 id={tid} className="vx-disp" style={{ margin: 0, fontSize: 19, wordBreak: "break-word" }}>{o?.clienteNome || "Oportunidade"}</h2>
            {o && <div className="vx-mut" style={{ fontSize: 12.5, marginTop: 3 }}>{[o.clienteEmpresa, o.telefone, o.email].filter(Boolean).join(" · ") || "Sem contato informado"}</div>}
          </div>
          <button type="button" className="vx-btn vx-btn-ghost" style={{ minWidth: 44, minHeight: 44 }} onClick={onFechar} aria-label="Fechar"><X size={18} /></button>
        </div>
        {erro && <div role="alert" className="vx-badge vx-badge-danger" style={{ padding: "8px 12px" }}>{erro}</div>}
        {!d && !erro && <div className="vx-mut" style={{ fontSize: 13 }}>Carregando…</div>}
        {o && (
          <>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
              <Badge tom={STATUS[o.status]?.tom}>{STATUS[o.status]?.l}</Badge>
              <span className="vx-mut" style={{ fontSize: 12 }}>Há {tempo(o.etapaDesde)} em "{etapa?.name}"</span>
            </div>
            <Campo label="Etapa">{(fid) => (
              <select id={fid} className="vx-input" style={toque} value={o.stageId} onChange={(e) => mover(e.target.value)}>
                {pipeline.etapas.map((e) => <option key={e.id} value={e.id} disabled={pipeline.moveMode === "automatico" && !!e.acaoAuto && e.id !== o.stageId}>{e.name}{pipeline.moveMode === "automatico" && e.acaoAuto ? " (automática)" : ""}</option>)}
              </select>
            )}</Campo>

            {/* Ações comerciais sem sair do pipeline */}
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {botoes.map(([k, Ic, l]) => (
                <button key={k} type="button" className={`vx-btn vx-btn-sm${acao === k ? " vx-btn-primary" : ""}`} style={{ minHeight: 44 }} aria-pressed={acao === k} onClick={() => { setAcao(acao === k ? null : k); setForm({}); }}>
                  <Ic size={14} aria-hidden="true" /> {l}
                </button>
              ))}
            </div>
            {acao && (
              <div className="vx-card" style={{ padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
                {["nota", "ligacao", "whatsapp"].includes(acao) && (
                  <>
                    {acao === "ligacao" && <Campo label="Resultado">{(fid) => <select id={fid} className="vx-input" style={toque} value={form.resultado || ""} onChange={(e) => setForm({ ...form, resultado: e.target.value })}><option value="">—</option><option value="atendeu">Atendeu</option><option value="nao_atendeu">Não atendeu</option><option value="caixa_postal">Caixa postal</option><option value="reagendou">Reagendou</option><option value="recusou">Recusou</option></select>}</Campo>}
                    <Campo label={acao === "nota" ? "Anotação" : "Resumo"}>{(fid) => <textarea id={fid} className="vx-input" rows={3} value={form.texto || ""} onChange={(e) => setForm({ ...form, texto: e.target.value })} />}</Campo>
                    <div><button type="button" className="vx-btn vx-btn-primary" style={toque} onClick={() => exec(() => api.post(`/pipeline-vendas/oportunidades/${o.id}/atividades`, { tipo: acao, texto: form.texto || "", resultado: form.resultado }), "Registrado no histórico.")}>Salvar</button></div>
                  </>
                )}
                {acao === "followup" && (
                  <>
                    <Campo label="O que fazer">{(fid) => <input id={fid} className="vx-input" style={toque} value={form.acao || ""} placeholder="Ex.: Retornar sobre a proposta" onChange={(e) => setForm({ ...form, acao: e.target.value })} />}</Campo>
                    <Campo label="Quando">{(fid) => <input id={fid} type="date" className="vx-input" style={toque} value={form.quando || ""} onChange={(e) => setForm({ ...form, quando: e.target.value })} />}</Campo>
                    <div><button type="button" className="vx-btn vx-btn-primary" style={toque} onClick={() => exec(() => api.post(`/pipeline-vendas/oportunidades/${o.id}/followup`, { acao: form.acao, quando: deInput(form.quando) }), "Follow-up agendado.")}>Agendar</button></div>
                  </>
                )}
                {acao === "tarefa" && (
                  <>
                    <Campo label="Título">{(fid) => <input id={fid} className="vx-input" style={toque} value={form.titulo || ""} onChange={(e) => setForm({ ...form, titulo: e.target.value })} />}</Campo>
                    <Campo label="Responsável (Meu time)">{(fid) => <select id={fid} className="vx-input" style={toque} value={form.resp || ""} onChange={(e) => setForm({ ...form, resp: e.target.value })}><option value="">Sem responsável</option>{opcoes.responsaveis.filter((r) => r.tipo === "time").map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}</select>}</Campo>
                    <Campo label="Prazo">{(fid) => <input id={fid} type="date" className="vx-input" style={toque} value={form.prazo || ""} onChange={(e) => setForm({ ...form, prazo: e.target.value })} />}</Campo>
                    <div><button type="button" className="vx-btn vx-btn-primary" style={toque} onClick={() => exec(() => api.post(`/pipeline-vendas/oportunidades/${o.id}/tarefas`, { titulo: form.titulo, prazo: deInput(form.prazo), responsaveis: form.resp ? [Number(form.resp.slice(5))] : [] }), "Tarefa criada em Gestão de tarefas.")}>Criar tarefa</button></div>
                  </>
                )}
                {acao === "reuniao" && (
                  <>
                    <Campo label="Título">{(fid) => <input id={fid} className="vx-input" style={toque} value={form.titulo || ""} placeholder={`Reunião com ${o.clienteNome}`} onChange={(e) => setForm({ ...form, titulo: e.target.value })} />}</Campo>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 8 }}>
                      <Campo label="Data">{(fid) => <input id={fid} type="date" className="vx-input" style={toque} value={form.data || ""} onChange={(e) => setForm({ ...form, data: e.target.value })} />}</Campo>
                      <Campo label="Hora">{(fid) => <input id={fid} type="time" className="vx-input" style={toque} value={form.hora || ""} onChange={(e) => setForm({ ...form, hora: e.target.value })} />}</Campo>
                      <Campo label="Duração (min)">{(fid) => <input id={fid} className="vx-input" style={toque} inputMode="numeric" value={form.duracao || "30"} onChange={(e) => setForm({ ...form, duracao: e.target.value })} />}</Campo>
                    </div>
                    <Campo label="Link da reunião (opcional)">{(fid) => <input id={fid} className="vx-input" style={toque} value={form.link || ""} onChange={(e) => setForm({ ...form, link: e.target.value })} />}</Campo>
                    <div><button type="button" className="vx-btn vx-btn-primary" style={toque} onClick={agendarReuniao}>Agendar no Calendário</button></div>
                  </>
                )}
                {acao === "venda" && (
                  <>
                    {o.closingId ? <div className="vx-mut" style={{ fontSize: 12.5 }}>Esta oportunidade já tem a venda nº {o.closingId} em Fechamentos.</div> : (
                      <>
                        <Campo label="Valor da venda (R$)" dica="A venda entra em Fechamentos para aprovação. Nenhum pagamento de campanha é gerado por aqui.">{(fid) => <input id={fid} className="vx-input" style={toque} inputMode="decimal" value={form.valor ?? (o.valor ? String(o.valor).replace(".", ",") : "")} onChange={(e) => setForm({ ...form, valor: e.target.value })} />}</Campo>
                        <div><button type="button" className="vx-btn vx-btn-primary" style={toque} onClick={registrarVenda}>Registrar em Fechamentos</button></div>
                      </>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Dados da negociação */}
            <section style={{ borderTop: "1px solid var(--border)", paddingTop: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <h3 style={{ margin: 0, fontSize: 13.5, display: "flex", alignItems: "center", gap: 6 }}><Briefcase size={14} aria-hidden="true" /> Negociação</h3>
                {!edit && <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 40 }} onClick={() => setEdit({ clienteNome: o.clienteNome, clienteEmpresa: o.clienteEmpresa, telefone: o.telefone, email: o.email, valor: String(o.valor || "").replace(".", ","), produtos: o.produtos, origem: o.origem, campaignId: o.campaignId || "", responsavelId: o.responsavelId || "", proximaAcao: o.proximaAcao, proximaAcaoEm: paraInput(o.proximaAcaoEm), previsaoFechamento: paraInput(o.previsaoFechamento) })}><Pencil size={13} aria-hidden="true" /> Editar</button>}
              </div>
              {edit ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 8 }}>
                    <Campo label="Cliente">{(fid) => <input id={fid} className="vx-input" style={toque} value={edit.clienteNome} onChange={(e) => setEdit({ ...edit, clienteNome: e.target.value })} />}</Campo>
                    <Campo label="Empresa">{(fid) => <input id={fid} className="vx-input" style={toque} value={edit.clienteEmpresa} onChange={(e) => setEdit({ ...edit, clienteEmpresa: e.target.value })} />}</Campo>
                    <Campo label="Telefone">{(fid) => <input id={fid} className="vx-input" style={toque} value={edit.telefone} onChange={(e) => setEdit({ ...edit, telefone: e.target.value })} />}</Campo>
                    <Campo label="E-mail">{(fid) => <input id={fid} className="vx-input" style={toque} value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} />}</Campo>
                    <Campo label="Valor estimado (R$)">{(fid) => <input id={fid} className="vx-input" style={toque} inputMode="decimal" value={edit.valor} onChange={(e) => setEdit({ ...edit, valor: e.target.value })} />}</Campo>
                    <Campo label="Responsável">{(fid) => <SelectResponsavel id={fid} valor={edit.responsavelId} opcoes={opcoes.responsaveis} onChange={(v) => setEdit({ ...edit, responsavelId: v })} />}</Campo>
                    <Campo label="Origem">{(fid) => <select id={fid} className="vx-input" style={toque} value={edit.origem} onChange={(e) => setEdit({ ...edit, origem: e.target.value })}>{Object.entries(opcoes.origens).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}</Campo>
                    <Campo label="Campanha">{(fid) => <select id={fid} className="vx-input" style={toque} value={edit.campaignId} onChange={(e) => setEdit({ ...edit, campaignId: e.target.value })}><option value="">Nenhuma</option>{opcoes.campanhas.map((c) => <option key={c.id} value={c.id}>{c.titulo}</option>)}</select>}</Campo>
                    <Campo label="Previsão de fechamento">{(fid) => <input id={fid} type="date" className="vx-input" style={toque} value={edit.previsaoFechamento} onChange={(e) => setEdit({ ...edit, previsaoFechamento: e.target.value })} />}</Campo>
                    <Campo label="Próximo follow-up">{(fid) => <input id={fid} type="date" className="vx-input" style={toque} value={edit.proximaAcaoEm} onChange={(e) => setEdit({ ...edit, proximaAcaoEm: e.target.value })} />}</Campo>
                  </div>
                  <Campo label="Próxima ação">{(fid) => <input id={fid} className="vx-input" style={toque} value={edit.proximaAcao} onChange={(e) => setEdit({ ...edit, proximaAcao: e.target.value })} />}</Campo>
                  <Campo label="Produtos e serviços de interesse"><Produtos valor={edit.produtos} opcoes={opcoes.produtos} onChange={(v) => setEdit({ ...edit, produtos: v })} /></Campo>
                  <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                    <button type="button" className="vx-btn" style={toque} onClick={() => setEdit(null)}>Cancelar</button>
                    <button type="button" className="vx-btn vx-btn-primary" style={toque} onClick={salvarEdicao}>Salvar</button>
                  </div>
                </div>
              ) : (
                <dl style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "8px 14px", margin: 0, fontSize: 13 }}>
                  {[
                    ["Valor estimado", brl(o.valor)],
                    ["Responsável", o.responsavelNome || "Sem responsável"],
                    ["Origem", opcoes.origens[o.origem] || o.origem],
                    ["Campanha", opcoes.campanhas.find((c) => c.id === o.campaignId)?.titulo || "—"],
                    ["Previsão de fechamento", dataCurta(o.previsaoFechamento)],
                    ["Próximo follow-up", o.proximaAcao ? `${o.proximaAcao}${o.proximaAcaoEm ? ` · ${dataCurta(o.proximaAcaoEm)}` : ""}` : "—"],
                    ["Produtos e serviços", o.produtos.length ? o.produtos.join(", ") : "—"],
                    ...(o.status === "perdida" && o.motivoPerda ? [["Motivo da perda", o.motivoPerda]] : []),
                  ].map(([k, v]) => <div key={k} style={{ minWidth: 0 }}><dt className="vx-mut" style={{ fontSize: 11.5 }}>{k}</dt><dd style={{ margin: 0, overflowWrap: "anywhere" }}>{v}</dd></div>)}
                </dl>
              )}
            </section>

            <Secao Icon={User} titulo="Lead e cliente" qtd={d.lead ? undefined : 0} vazio="Oportunidade sem lead vinculado. Ela foi cadastrada direto no pipeline.">
              {d.lead && <div style={{ fontSize: 13 }}>
                <b>{d.lead.nome}</b>{d.lead.empresa ? ` · ${d.lead.empresa}` : ""}{d.lead.cargo ? ` · ${d.lead.cargo}` : ""}
                <div className="vx-mut" style={{ fontSize: 12 }}>{[d.lead.telefone, d.lead.email].filter(Boolean).join(" · ")}{d.lead.profissional ? ` · Profissional: ${d.lead.profissional}` : ""} · cadastrado em {dataCurta(d.lead.criadoEm)}</div>
              </div>}
              {d.outras.length > 0 && <div className="vx-mut" style={{ fontSize: 12, marginTop: 6 }}>Outras oportunidades deste cliente: {d.outras.map((x) => `${x.etapa || "—"} (${brl(x.valor)})`).join(", ")}</div>}
            </Secao>

            <Secao Icon={MessageCircle} titulo="Conversas do WhatsApp e Instagram" qtd={d.conversas.length} vazio="Nenhuma conversa encontrada para este telefone ou lead.">
              {d.conversas.map((c) => (
                <div key={c.id} style={{ fontSize: 12.5, padding: "6px 0", display: "flex", gap: 8, alignItems: "flex-start" }}>
                  {c.canal === "instagram" ? <Instagram size={14} aria-hidden="true" /> : <MessageCircle size={14} aria-hidden="true" />}
                  <div style={{ minWidth: 0, flex: 1 }}><b>{c.nome || c.usuario || c.telefone}</b> <span className="vx-mut">· {dataHora(c.ultimaEm)}</span><div className="vx-mut" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.ultimaDirecao === "saida" ? "Você: " : ""}{c.ultimaTexto}</div></div>
                </div>
              ))}
              {d.conversas.length > 0 && setAba && <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 40, marginTop: 4 }} onClick={() => setAba("conversas")}>Abrir Atendimentos</button>}
            </Secao>

            <Secao Icon={Phone} titulo="Ligações" qtd={d.ligacoes.length} vazio="Nenhuma ligação da Discadora para este contato.">
              {d.ligacoes.map((l) => <div key={l.id} style={{ fontSize: 12.5, padding: "4px 0" }}>{dataHora(l.iniciadaEm || l.criadoEm)} · {l.resultado || l.status}{l.duracaoTotal ? ` · ${Math.round(l.duracaoTotal / 60)} min` : ""}{l.observacao ? <div className="vx-mut">{l.observacao}</div> : null}</div>)}
            </Secao>

            <Secao Icon={CalendarPlus} titulo="Reuniões" qtd={d.reunioes.length} vazio="Nenhuma reunião no Calendário para este lead.">
              {d.reunioes.map((r) => <div key={r.id} style={{ fontSize: 12.5, padding: "4px 0" }}><b>{r.title}</b> · {dataHora(Number(r.startAt) || Date.parse(r.startAt))} · {r.status === "completed" ? "Realizada" : r.status === "cancelled" ? "Cancelada" : "Agendada"}</div>)}
            </Secao>

            <Secao Icon={ListChecks} titulo="Tarefas" qtd={d.tarefas.length} vazio="Nenhuma tarefa interna ligada a esta oportunidade.">
              {d.tarefas.map((t) => <div key={t.id} style={{ fontSize: 12.5, padding: "4px 0" }}><b>{t.title}</b> · {t.status === "completed" ? "Concluída" : "Em aberto"}{t.dueDate ? ` · até ${dataCurta(t.dueDate)}` : ""}</div>)}
            </Secao>

            <Secao Icon={Receipt} titulo="Propostas e pedidos" qtd={d.pedidos.length + d.vendas.length} vazio="Nenhum pedido ou venda registrado para este cliente.">
              {d.pedidos.map((p) => <div key={`p${p.id}`} style={{ fontSize: 12.5, padding: "4px 0" }}>Pedido nº {p.numero} · {brl(p.total)} · {p.status}</div>)}
              {d.vendas.map((v) => <div key={`v${v.id}`} style={{ fontSize: 12.5, padding: "4px 0" }}>Venda nº {v.numero || v.id} · {brl(v.totalValue)} · {v.validationStatus === "confirmed" ? "Aprovada" : v.validationStatus === "cancelled" ? "Cancelada" : "Aguardando aprovação"}</div>)}
            </Secao>

            <Secao Icon={History} titulo="Histórico comercial" qtd={d.historico.length} vazio="Sem registros.">
              <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
                {d.historico.map((h) => {
                  const Ic = ICONE_ATIVIDADE[h.tipo] || StickyNote;
                  return (
                    <li key={h.id} style={{ display: "flex", gap: 8, fontSize: 12.5 }}>
                      <span aria-hidden="true" style={{ width: 26, height: 26, borderRadius: 99, background: "var(--brand-50)", color: "var(--brand)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Ic size={13} /></span>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ overflowWrap: "anywhere" }}>{opcoes.tiposAtividade[h.tipo] && !["etapa", "criada", "edicao"].includes(h.tipo) ? <b>{opcoes.tiposAtividade[h.tipo]}: </b> : null}{h.texto}</div>
                        <div className="vx-mut" style={{ fontSize: 11.5 }}>{dataHora(h.criadoEm)}{h.porNome ? ` · ${h.porNome}` : ""}{h.automatico ? " · automático" : ""}</div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </Secao>
          </>
        )}
      </aside>
      {mov && o && (
        <ConfirmarMovimento op={o} etapa={mov} onFechar={() => setMov(null)} onConfirmar={async (extra) => {
          await api.post(`/pipeline-vendas/oportunidades/${o.id}/mover`, { stageId: mov.id, ...extra });
          setMov(null); await depois(`Movida para ${mov.name}.`);
        }} />
      )}
    </div>
  );
}

// ── Assistente ──────────────────────────────────────────────────────────────
function Assistente({ pipeline, dados, opcoes, onAplicado, aviso, setAba, onFiltrarIds }) {
  const [conf, setConf] = useState(null);
  const [resp, setResp] = useState([]);
  if (!dados) return null;
  const { alertas, sugeridos } = dados;
  const aplicar = async () => {
    try {
      const r = await api.post(`/pipeline-vendas/pipelines/${pipeline.id}/recomendacoes`, { acao: conf.recomendacao.acao, ids: conf.ids, responsaveis: resp, texto: conf.recomendacao.acao === "followup" ? "Follow-up" : "" });
      aviso?.(`Recomendação aplicada em ${r.aplicadas} oportunidade(s).`);
      setConf(null); onAplicado();
    } catch (e) { aviso?.(e.message); }
  };
  return (
    <section className="vx-card" style={{ padding: 14, marginBottom: 14 }} aria-label="Assistente do pipeline">
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: alertas.length ? 10 : 0 }}>
        <Sparkles size={16} color="var(--brand)" aria-hidden="true" />
        <b style={{ fontSize: 14 }}>Leitura do pipeline</b>
        <span className="vx-mut" style={{ fontSize: 12 }}>{alertas.length ? "Recomendações só são aplicadas quando você confirmar." : "Nenhum ponto de atenção agora."}</span>
      </div>
      {alertas.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 8 }}>
          {alertas.map((a) => (
            <div key={a.tipo} style={{ border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", padding: 10, display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}><AlertTriangle size={14} color="var(--warning, #E8913A)" aria-hidden="true" /><b style={{ fontSize: 13 }}>{a.titulo}</b><Badge tom="warning">{a.quantidade}</Badge></div>
              <div className="vx-mut" style={{ fontSize: 12 }}>{a.texto}</div>
              <div style={{ fontSize: 12 }}>Recomendação: {a.recomendacao.texto}</div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 40 }} onClick={() => onFiltrarIds(a.ids, a.titulo)}>Ver oportunidades</button>
                {a.recomendacao.acao === "campanha"
                  ? <button type="button" className="vx-btn vx-btn-sm vx-btn-primary" style={{ minHeight: 40 }} onClick={() => setAba?.("campanhas")}><Megaphone size={13} aria-hidden="true" /> Criar campanha</button>
                  : <button type="button" className="vx-btn vx-btn-sm vx-btn-primary" style={{ minHeight: 40 }} onClick={() => { setConf(a); setResp(sugeridos.slice(0, 2).map((s) => s.id)); }}>Aplicar recomendação</button>}
              </div>
            </div>
          ))}
        </div>
      )}
      {conf && (
        <Modal titulo="Confirmar recomendação" subtitulo={`${conf.titulo} · ${conf.quantidade} oportunidade(s)`} largura={520} onFechar={() => setConf(null)}
          rodape={<><button type="button" className="vx-btn" style={toque} onClick={() => setConf(null)}>Cancelar</button><button type="button" className="vx-btn vx-btn-primary" style={toque} onClick={aplicar}>Confirmar</button></>}>
          <div style={{ fontSize: 13 }}>{conf.recomendacao.texto}</div>
          {conf.recomendacao.acao === "redistribuir" && (
            <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="vx-label">Distribuir entre (sugeridos pelo menor número de oportunidades abertas)</legend>
              {opcoes.responsaveis.map((r) => (
                <label key={r.id} style={{ display: "flex", gap: 8, alignItems: "center", minHeight: 44, fontSize: 13 }}>
                  <input type="checkbox" checked={resp.includes(r.id)} onChange={(e) => setResp(e.target.checked ? [...resp, r.id] : resp.filter((x) => x !== r.id))} style={{ width: 18, height: 18 }} />
                  {r.nome} <span className="vx-mut">· {r.detalhe}{sugeridos.find((s) => s.id === r.id) ? ` · ${sugeridos.find((s) => s.id === r.id).abertas} aberta(s)` : ""}</span>
                </label>
              ))}
              {!opcoes.responsaveis.length && <div className="vx-mut" style={{ fontSize: 12.5 }}>Cadastre pessoas em Meu time ou aprove profissionais nas campanhas.</div>}
            </fieldset>
          )}
          <div className="vx-mut" style={{ fontSize: 12 }}>Nenhuma contratação ou despesa é feita automaticamente.</div>
        </Modal>
      )}
    </section>
  );
}

function CardOportunidade({ o, op, pipeline, arrastando, onArrastar, onAbrir, onMover }) {
  const atrasada = o.proximaAcaoEm && o.proximaAcaoEm < Date.now() - DIA && o.status === "aberta";
  return (
    <article className="vx-card" draggable onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", o.id); onArrastar(o.id); }} onDragEnd={() => onArrastar(null)}
      tabIndex={0} aria-label={`${o.clienteNome}, ${brl(o.valor)}`} onClick={() => onAbrir(o.id)} onKeyDown={(e) => { if (e.key === "Enter") onAbrir(o.id); }}
      style={{ position: "relative", padding: 10, marginBottom: 6, cursor: "grab", background: "var(--surface)", opacity: arrastando === o.id ? 0.5 : 1, display: "flex", flexDirection: "column", gap: 4 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 6, alignItems: "baseline" }}>
        <b style={{ fontSize: 13, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{o.clienteNome}</b>
        <span className="vx-mono" style={{ fontWeight: 600, fontSize: 12.5, whiteSpace: "nowrap" }}>{brl(o.valor)}</span>
      </div>
      {o.clienteEmpresa && <div className="vx-mut" style={{ fontSize: 11.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{o.clienteEmpresa}</div>}
      <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
        <Badge tom="muted">{op.origens[o.origem] || o.origem}</Badge>
        {o.campanhaTitulo && <Badge tom="info">{o.campanhaTitulo.length > 22 ? `${o.campanhaTitulo.slice(0, 22)}…` : o.campanhaTitulo}</Badge>}
      </div>
      <div className="vx-mut" style={{ fontSize: 11.5, display: "flex", alignItems: "center", gap: 4 }}><User size={11} aria-hidden="true" /> {o.responsavelNome || "Sem responsável"}</div>
      <div className="vx-mut" style={{ fontSize: 11.5 }}>Última atividade: {o.ultimaAtividadeEm ? `${tempo(o.ultimaAtividadeEm)} atrás` : "nenhuma"}</div>
      <div style={{ fontSize: 11.5, color: atrasada ? "var(--danger, #E5534B)" : "var(--muted)" }}>Próxima ação: {o.proximaAcao ? `${o.proximaAcao}${o.proximaAcaoEm ? ` · ${dataCurta(o.proximaAcaoEm)}` : ""}` : "—"}</div>
      <div className="vx-mut" style={{ fontSize: 11, display: "flex", alignItems: "center", gap: 4 }}><Clock size={11} aria-hidden="true" /> {tempo(o.etapaDesde)} nesta etapa</div>
      <label className="vx-sr" htmlFor={`mv-${o.id}`}>Mover {o.clienteNome} para</label>
      <select id={`mv-${o.id}`} className="vx-input" value={o.stageId} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => onMover(o, e.target.value)} style={{ marginTop: 4, minHeight: 44, fontSize: 12 }}>
        {pipeline.etapas.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
      </select>
    </article>
  );
}

// ── Página ──────────────────────────────────────────────────────────────────
export default function PipelineVendas({ aviso, setAba }) {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [pipelineId, setPipelineId] = useState(() => lerPref("rycs.pipeline.atual", ""));
  const [ops, setOps] = useState([]);
  const [carregando, setCarregando] = useState(false);
  const [insights, setInsights] = useState(null);
  const [view, setView] = useState(() => lerPref("rycs.pipeline.view", "quadro"));
  const [filtros, setFiltros] = useState({ busca: "", periodo: "", responsavel: "", campanha: "", origem: "", produto: "", etapa: "" });
  const [buscaAtrasada, setBuscaAtrasada] = useState("");
  const [somenteIds, setSomenteIds] = useState(null);
  const [nova, setNova] = useState(null);
  const [config, setConfig] = useState(false);
  const [ficha, setFicha] = useState(null);
  const [arrastando, setArrastando] = useState(null);
  const [sobre, setSobre] = useState(null);
  const [mov, setMov] = useState(null);
  const [novoPipe, setNovoPipe] = useState(null);

  const carregarBase = useCallback(async () => {
    try { setDados(await api.get("/pipeline-vendas")); setErro(""); } catch (e) { setErro(e.message); }
  }, []);
  useEffect(() => { carregarBase(); }, [carregarBase]);

  const pipeline = useMemo(() => dados?.pipelines.find((p) => p.id === pipelineId) || dados?.pipelines[0] || null, [dados, pipelineId]);
  useEffect(() => { if (pipeline && pipeline.id !== pipelineId) setPipelineId(pipeline.id); }, [pipeline, pipelineId]);
  useEffect(() => { if (pipelineId) gravarPref("rycs.pipeline.atual", pipelineId); }, [pipelineId]);
  useEffect(() => { gravarPref("rycs.pipeline.view", view); }, [view]);
  useEffect(() => { const t = setTimeout(() => setBuscaAtrasada(filtros.busca), 300); return () => clearTimeout(t); }, [filtros.busca]);

  const carregarOps = useCallback(async () => {
    if (!pipeline) return;
    setCarregando(true);
    try {
      const q = { ...filtros, busca: buscaAtrasada };
      const [lista, ins] = await Promise.all([api.get(`/pipeline-vendas/pipelines/${pipeline.id}/oportunidades`, q), api.get(`/pipeline-vendas/pipelines/${pipeline.id}/insights`)]);
      setOps(lista); setInsights(ins);
    } catch (e) { aviso?.(e.message); } finally { setCarregando(false); }
  }, [pipeline, filtros.periodo, filtros.responsavel, filtros.campanha, filtros.origem, filtros.produto, filtros.etapa, buscaAtrasada]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { carregarOps(); }, [carregarOps]);

  const recarregar = useCallback(async () => { await carregarBase(); await carregarOps(); }, [carregarBase, carregarOps]);

  const visiveis = useMemo(() => (somenteIds ? ops.filter((o) => somenteIds.ids.includes(o.id)) : ops), [ops, somenteIds]);
  const k = useMemo(() => indicadores(visiveis), [visiveis]);
  const porEtapa = useMemo(() => { const m = new Map(); for (const o of visiveis) { if (!m.has(o.stageId)) m.set(o.stageId, []); m.get(o.stageId).push(o); } return m; }, [visiveis]);

  const mover = async (op, stageId, extra = {}) => {
    const dest = pipeline.etapas.find((e) => e.id === stageId);
    if (!dest || dest.id === op.stageId) return;
    if (dest.tipo !== "aberta" && !extra.confirmado) { setMov({ op, etapa: dest }); return; }
    const { confirmado, ...corpo } = extra;
    setOps((l) => l.map((o) => (o.id === op.id ? { ...o, stageId, etapaDesde: Date.now() } : o)));
    try { await api.post(`/pipeline-vendas/oportunidades/${op.id}/mover`, { stageId, ...corpo }); aviso?.(`Movida para ${dest.name}.`); }
    catch (e) { aviso?.(e.message); }
    carregarOps();
  };

  const importar = async () => {
    try { const r = await api.post(`/pipeline-vendas/pipelines/${pipeline.id}/importar-leads`); aviso?.(r.importadas ? `${r.importadas} lead(s) trazido(s) para o pipeline.` : "Todos os leads da empresa já estão neste pipeline."); carregarOps(); }
    catch (e) { aviso?.(e.message); }
  };

  const setF = (kk, v) => setFiltros((f) => ({ ...f, [kk]: v }));
  const temFiltro = Object.values(filtros).some(Boolean) || somenteIds;

  if (erro) return <div className="vx-fade"><div role="alert" className="vx-card" style={{ padding: 16 }}>{erro}</div></div>;
  if (!dados || !pipeline) return <div className="vx-fade vx-mut" style={{ padding: 16 }}>Carregando pipeline…</div>;
  const op = dados.opcoes;

  return (
    <div className="vx-fade" style={{ minWidth: 0, maxWidth: "100%" }}>
      <header className="vx-page-head">
        <div>
          <h1>Pipeline de vendas</h1>
          <div className="vx-mut" style={{ fontSize: 13 }}>Acompanhe todas as oportunidades comerciais da empresa, do time interno e dos profissionais das campanhas.</div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="vx-btn" style={toque} onClick={() => setConfig(true)}><Settings2 size={15} aria-hidden="true" /> Configurar etapas</button>
          <button type="button" className="vx-btn vx-btn-primary" style={toque} onClick={() => setNova({})}><Plus size={15} aria-hidden="true" /> Nova oportunidade</button>
        </div>
      </header>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10, marginBottom: 14 }}>
        <Indicador Icon={Briefcase} label="Oportunidades abertas" valor={k.abertas} />
        <Indicador Icon={CircleDollarSign} label="Valor em negociação" valor={brlCurto(k.valorNegociacao)} sub={brlCurto(k.valorNegociacao) !== brl(k.valorNegociacao) ? brl(k.valorNegociacao) : null} />
        <Indicador Icon={Trophy} label="Vendas realizadas" valor={k.vendas} />
        <Indicador Icon={Wallet} label="Valor em vendas" valor={brlCurto(k.valorVendas)} sub={brlCurto(k.valorVendas) !== brl(k.valorVendas) ? brl(k.valorVendas) : null} />
        <Indicador Icon={Percent} label="Taxa de conversão" valor={`${k.conversao.toLocaleString("pt-BR")}%`} sub="Vendas sobre oportunidades decididas" />
        <Indicador Icon={CalendarClock} label="Previsão de fechamento" valor={brlCurto(k.previsao)} sub={`${brlCurto(k.previsao) !== brl(k.previsao) ? `${brl(k.previsao)} · ` : ""}${k.previsaoQtd} oportunidade(s) até o fim do mês`} />
      </div>

      <Assistente pipeline={pipeline} dados={insights} opcoes={op} aviso={aviso} setAba={setAba} onAplicado={carregarOps} onFiltrarIds={(ids, titulo) => setSomenteIds({ ids, titulo })} />

      {/* Pipeline, busca e filtros */}
      <section className="vx-card" style={{ padding: 12, marginBottom: 12, display: "flex", flexDirection: "column", gap: 10 }} aria-label="Filtros">
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
          <div style={{ minWidth: 200, flex: "0 1 260px" }}>
            <label className="vx-label" htmlFor="pv-pipe">Pipeline</label>
            <select id="pv-pipe" className="vx-input" style={toque} value={pipeline.id} onChange={(e) => { if (e.target.value === "__novo") setNovoPipe(""); else { setPipelineId(e.target.value); setSomenteIds(null); setFiltros((f) => ({ ...f, etapa: "" })); } }}>
              {dados.pipelines.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              <option value="__novo">+ Criar pipeline</option>
            </select>
          </div>
          <div style={{ flex: "1 1 220px", position: "relative" }}>
            <label className="vx-label" htmlFor="pv-busca">Buscar</label>
            <Search size={15} aria-hidden="true" style={{ position: "absolute", left: 11, bottom: 14, color: "var(--muted)" }} />
            <input id="pv-busca" className="vx-input" style={{ ...toque, paddingLeft: 32 }} placeholder="Cliente, empresa, telefone ou e-mail" value={filtros.busca} onChange={(e) => setF("busca", e.target.value)} />
          </div>
          <div className="vx-seg" role="group" aria-label="Visualização" style={{ height: 44 }}>
            <button type="button" data-on={view === "quadro" ? "1" : "0"} aria-pressed={view === "quadro"} onClick={() => setView("quadro")} style={{ minHeight: 36 }}><LayoutGrid size={14} aria-hidden="true" /> Quadro</button>
            <button type="button" data-on={view === "lista" ? "1" : "0"} aria-pressed={view === "lista"} onClick={() => setView("lista")} style={{ minHeight: 36 }}><List size={14} aria-hidden="true" /> Lista</button>
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}>
          <Campo label="Período">{(id) => <select id={id} className="vx-input" style={toque} value={filtros.periodo} onChange={(e) => setF("periodo", e.target.value)}>{PERIODOS.map((p) => <option key={p.v} value={p.v}>{p.l}</option>)}</select>}</Campo>
          <Campo label="Responsável">{(id) => (
            <select id={id} className="vx-input" style={toque} value={filtros.responsavel} onChange={(e) => setF("responsavel", e.target.value)}>
              <option value="">Todos</option><option value="sem">Sem responsável</option>
              {op.responsaveis.map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}
            </select>
          )}</Campo>
          <Campo label="Campanha">{(id) => <select id={id} className="vx-input" style={toque} value={filtros.campanha} onChange={(e) => setF("campanha", e.target.value)}><option value="">Todas</option>{op.campanhas.map((c) => <option key={c.id} value={c.id}>{c.titulo}</option>)}</select>}</Campo>
          <Campo label="Origem">{(id) => <select id={id} className="vx-input" style={toque} value={filtros.origem} onChange={(e) => setF("origem", e.target.value)}><option value="">Todas</option>{Object.entries(op.origens).map(([kk, l]) => <option key={kk} value={kk}>{l}</option>)}</select>}</Campo>
          <Campo label="Produto ou serviço">{(id) => <select id={id} className="vx-input" style={toque} value={filtros.produto} onChange={(e) => setF("produto", e.target.value)}><option value="">Todos</option>{op.produtos.map((p) => <option key={p} value={p}>{p}</option>)}</select>}</Campo>
          <Campo label="Etapa">{(id) => <select id={id} className="vx-input" style={toque} value={filtros.etapa} onChange={(e) => setF("etapa", e.target.value)}><option value="">Todas</option>{pipeline.etapas.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select>}</Campo>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
          <div className="vx-mut" style={{ fontSize: 12 }} aria-live="polite">
            {carregando ? "Atualizando…" : `${visiveis.length} oportunidade(s)`} · Movimentação {pipeline.moveMode === "manual" ? "manual" : pipeline.moveMode === "automatico" ? "automática" : "híbrida"}
            {somenteIds && <> · mostrando: <b>{somenteIds.titulo}</b></>}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {temFiltro && <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 40 }} onClick={() => { setFiltros({ busca: "", periodo: "", responsavel: "", campanha: "", origem: "", produto: "", etapa: "" }); setSomenteIds(null); }}>Limpar filtros</button>}
            <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 40 }} onClick={importar} title="Traz para este pipeline os leads da empresa que ainda não estão nele"><Download size={13} aria-hidden="true" /> Trazer leads existentes</button>
          </div>
        </div>
      </section>

      {view === "quadro" ? (
        <div style={{ position: "relative", display: "flex", gap: 10, overflowX: "auto", paddingBottom: 8, alignItems: "flex-start", width: "100%", minWidth: 0 }}>
          {pipeline.etapas.map((st) => {
            const lista = porEtapa.get(st.id) || [];
            const soma = lista.reduce((a, o) => a + (Number(o.valor) || 0), 0);
            return (
              <section key={st.id} aria-label={`Etapa ${st.name}`} onDragOver={(e) => { e.preventDefault(); setSobre(st.id); }} onDragLeave={() => setSobre((s) => (s === st.id ? null : s))}
                onDrop={() => { const o = ops.find((x) => x.id === arrastando); if (o) mover(o, st.id); setArrastando(null); setSobre(null); }}
                style={{ flex: "0 0 264px", background: "var(--surface-2)", borderRadius: "var(--radius-md)", padding: 10, minHeight: 220, outline: sobre === st.id ? "2px dashed var(--brand)" : "none" }}>
                <div style={{ borderTop: `3px solid ${st.color}`, paddingTop: 8, marginBottom: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <b style={{ fontSize: 13, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{st.name}</b>
                    <span className="vx-badge vx-badge-muted">{lista.length}</span>
                  </div>
                  <div className="vx-mut" style={{ fontSize: 11.5, marginTop: 2 }}>{brl(soma)}{st.acaoAuto ? ` · auto: ${ACOES_AUTOMATICAS[st.acaoAuto]}` : ""}</div>
                </div>
                {lista.map((o) => <CardOportunidade key={o.id} o={o} op={op} pipeline={pipeline} arrastando={arrastando} onArrastar={(id) => { setArrastando(id); if (!id) setSobre(null); }} onAbrir={setFicha} onMover={mover} />)}
                {!lista.length && <div className="vx-mut" style={{ fontSize: 12, textAlign: "center", padding: "18px 8px", border: "1px dashed var(--border)", borderRadius: "var(--radius-sm)" }}>Nenhuma oportunidade</div>}
                {st.tipo === "aberta" && (
                  <button type="button" className="vx-btn vx-btn-ghost vx-btn-sm" style={{ width: "100%", minHeight: 40, marginTop: 6 }} onClick={() => setNova({ etapa: st.id })}><Plus size={13} aria-hidden="true" /> Adicionar</button>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="vx-card" style={{ padding: 0, overflowX: "auto", minWidth: 0 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 900 }}>
            <thead>
              <tr style={{ textAlign: "left", borderBottom: "1px solid var(--border)" }}>
                {["Cliente", "Etapa", "Valor", "Responsável", "Origem", "Campanha", "Última atividade", "Próxima ação", "Na etapa"].map((h) => <th key={h} scope="col" style={{ padding: "10px 12px", fontSize: 11.5, color: "var(--muted)", fontWeight: 600 }}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {visiveis.map((o) => {
                const st = pipeline.etapas.find((e) => e.id === o.stageId);
                return (
                  <tr key={o.id} tabIndex={0} onClick={() => setFicha(o.id)} onKeyDown={(e) => { if (e.key === "Enter") setFicha(o.id); }} style={{ borderBottom: "1px solid var(--border)", cursor: "pointer" }}>
                    <td style={{ padding: "10px 12px" }}><b>{o.clienteNome}</b>{o.clienteEmpresa && <div className="vx-mut" style={{ fontSize: 11.5 }}>{o.clienteEmpresa}</div>}</td>
                    <td style={{ padding: "10px 12px" }}><span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 99, background: st?.color }} />{st?.name}</span></td>
                    <td style={{ padding: "10px 12px" }} className="vx-mono">{brl(o.valor)}</td>
                    <td style={{ padding: "10px 12px" }}>{o.responsavelNome || "—"}</td>
                    <td style={{ padding: "10px 12px" }}>{op.origens[o.origem] || o.origem}</td>
                    <td style={{ padding: "10px 12px" }}>{o.campanhaTitulo || "—"}</td>
                    <td style={{ padding: "10px 12px" }}>{o.ultimaAtividadeEm ? dataCurta(o.ultimaAtividadeEm) : "—"}</td>
                    <td style={{ padding: "10px 12px" }}>{o.proximaAcao || "—"}{o.proximaAcaoEm ? <div className="vx-mut" style={{ fontSize: 11.5 }}>{dataCurta(o.proximaAcaoEm)}</div> : null}</td>
                    <td style={{ padding: "10px 12px" }}>{tempo(o.etapaDesde)}</td>
                  </tr>
                );
              })}
              {!visiveis.length && <tr><td colSpan={9} className="vx-mut" style={{ padding: 24, textAlign: "center" }}>{temFiltro ? "Nenhuma oportunidade com estes filtros." : "Nenhuma oportunidade cadastrada. Crie uma ou traga os leads existentes."}</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {nova && <NovaOportunidade pipeline={pipeline} opcoes={op} etapaInicial={nova.etapa} aviso={aviso} onFechar={() => setNova(null)} onCriada={(id) => { setNova(null); carregarBase(); carregarOps(); setFicha(id); }} />}
      {config && <ConfigurarEtapas pipeline={pipeline} pipelines={dados.pipelines} opcoes={op} aviso={aviso} onFechar={() => setConfig(false)} onMudou={recarregar} />}
      {ficha && <Ficha id={ficha} pipeline={pipeline} opcoes={op} aviso={aviso} setAba={setAba} onFechar={() => setFicha(null)} onMudou={carregarOps} />}
      {mov && <ConfirmarMovimento op={mov.op} etapa={mov.etapa} onFechar={() => setMov(null)} onConfirmar={async (extra) => { const m = mov; setMov(null); await mover(m.op, m.etapa.id, { ...extra, confirmado: true }); }} />}
      {novoPipe !== null && (
        <Modal titulo="Criar pipeline" subtitulo="Começa com as etapas padrão; você pode mudar depois." largura={460} onFechar={() => setNovoPipe(null)}
          rodape={<><button type="button" className="vx-btn" style={toque} onClick={() => setNovoPipe(null)}>Cancelar</button>
            <button type="button" className="vx-btn vx-btn-primary" style={toque} disabled={!novoPipe.trim()} onClick={async () => {
              try { const r = await api.post("/pipeline-vendas/pipelines", { name: novoPipe }); setNovoPipe(null); await carregarBase(); setPipelineId(r.id); aviso?.("Pipeline criado."); } catch (e) { aviso?.(e.message); }
            }}>Criar</button></>}>
          <Campo label="Nome do pipeline">{(id) => <input id={id} className="vx-input" style={toque} value={novoPipe} onChange={(e) => setNovoPipe(e.target.value)} autoFocus placeholder="Ex.: Revendas, Grandes contas" />}</Campo>
        </Modal>
      )}
    </div>
  );
}
