import { useState, useEffect, useCallback } from "react";
import { api } from "../../lib/api.js";
import {
  Phone, Users, Clock, Target, Settings, BarChart3, List, History,
  TrendingUp, Zap, Plus, Trash2, CheckCircle2, Calendar, PhoneCall,
  AlertTriangle, Building2, User, XCircle, FileText, Play, Pause,
  Edit3, Save, ChevronDown, ChevronUp, Eye, PhoneOff, Upload
} from "lucide-react";
import ConfigurarDiscadora from "./ConfigurarDiscadora.jsx";
import RoteirosComerciais from "./RoteirosComerciais.jsx";
import EscolherListaLoja from "./EscolherListaLoja.jsx";

function Card({ children, style, ...p }) {
  return <div style={{ background: "var(--surface-solid)", borderRadius: "var(--radius-md)", border: "1px solid var(--border)", boxShadow: "var(--shadow-card)", ...style }} {...p}>{children}</div>;
}

// Seção que abre e fecha dentro de Ajustes.
function Secao({ titulo, descricao, Icon, children }) {
  return (
    <details className="vx-card" style={{ marginBottom: 10, padding: 0 }}>
      <summary style={{ minHeight: 56, padding: "12px 18px", display: "flex", alignItems: "center", gap: 10, cursor: "pointer", listStyle: "none" }}>
        <Icon size={18} aria-hidden="true" style={{ color: "var(--brand)", flexShrink: 0 }} />
        <span style={{ flex: 1 }}>
          <span style={{ display: "block", fontWeight: 600, fontSize: 15 }}>{titulo}</span>
          <span style={{ display: "block", fontSize: 12, color: "var(--muted)" }}>{descricao}</span>
        </span>
        <ChevronDown size={16} aria-hidden="true" style={{ color: "var(--muted)" }} />
      </summary>
      <div style={{ padding: "0 18px 18px" }}>{children}</div>
    </details>
  );
}

const ALVO = { minHeight: 44 };

// Tela única: números do dia, listas (com progresso e pausar) e agentes.
// Histórico e ajustes ficam atrás de um botão, fora do caminho do dia a dia.
export default function DiscadoraEmpresa({ emp, aviso, time = [] }) {
  const [vista, setVista] = useState("painel"); // painel | lista | historico | ajustes
  const [campanhaLista, setCampanhaLista] = useState("");
  const [stats, setStats] = useState(null);
  const [sellers, setSellers] = useState([]);
  const [filas, setFilas] = useState(null);
  const [settings, setSettings] = useState(null);
  const [calls, setCalls] = useState([]);
  const [uso, setUso] = useState(null);
  const [voiceStatus, setVoiceStatus] = useState(null);

  const carregar = useCallback(async () => {
    try {
      const [s, sl, f, st, c, u] = await Promise.all([
        api.get("/voice/stats"),
        api.get("/voice/stats/sellers"),
        api.get("/voice/queues"),
        api.get("/voice/settings"),
        api.get("/voice/calls", { limit: 50 }),
        api.get("/voice/usage"),
      ]);
      setStats(s);
      setSellers(sl);
      setFilas(f);
      setSettings(st);
      setCalls(c);
      setUso(u);
    } catch {}
  }, []);

  useEffect(() => {
    api.get("/voice/status").then((r) => { setVoiceStatus(r); if (r.habilitada) carregar(); }).catch(() => setVoiceStatus({ habilitada: false }));
  }, [carregar]);

  if (voiceStatus && !voiceStatus.habilitada) {
    return (
      <div style={{ padding: "60px 20px", textAlign: "center" }}>
        <Phone size={48} style={{ color: "var(--muted-2)", marginBottom: 16 }} />
        <h2 style={{ margin: "0 0 8px", fontSize: 20, fontWeight: 700 }}>Discadora não ativada</h2>
        <p style={{ color: "var(--muted)", fontSize: 14, maxWidth: 420, margin: "0 auto" }}>
          A discadora comercial ainda não está habilitada para a sua empresa.
          Entre em contato com a equipe RYCS para solicitar a ativação.
        </p>
      </div>
    );
  }

  if (!filas) return <div style={{ padding: 40, textAlign: "center" }}><div className="vx-spinner" /></div>;

  const temLista = filas.some((q) => (q.stats?.total || 0) > 0);
  // Sem nenhuma lista ainda, a tela já abre no passo a passo.
  const atual = !temLista && vista === "painel" ? "lista" : vista;
  const voltar = () => { setVista("painel"); setCampanhaLista(""); };
  const abrirLista = (campaignId = "") => { setCampanhaLista(campaignId); setVista("lista"); };

  const titulos = { lista: temLista ? "Subir lista" : "Vamos começar", historico: "Histórico", ajustes: "Ajustes" };

  return (
    <div style={{ padding: "0 4px", maxWidth: 1100 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 20, flexWrap: "wrap" }}>
        <div style={{ width: 36, height: 36, borderRadius: "var(--radius-sm)", background: "var(--brand-50)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Phone size={18} style={{ color: "var(--brand)" }} />
        </div>
        <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700, flex: 1 }}>
          Discadora{atual !== "painel" && <span style={{ color: "var(--muted)", fontWeight: 500 }}> · {titulos[atual]}</span>}
        </h2>
        {atual === "painel" ? (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="vx-btn" style={ALVO} onClick={() => setVista("historico")}><History size={15} aria-hidden="true" /> Histórico</button>
            <button type="button" className="vx-btn" style={ALVO} onClick={() => setVista("ajustes")}><Settings size={15} aria-hidden="true" /> Ajustes</button>
            <button type="button" className="vx-btn vx-btn-primary" style={ALVO} onClick={() => abrirLista()}><Plus size={15} aria-hidden="true" /> Subir lista</button>
          </div>
        ) : temLista && (
          <button type="button" className="vx-btn" style={ALVO} onClick={voltar}>Voltar</button>
        )}
      </div>

      {atual === "painel" && (
        <Painel stats={stats} sellers={sellers} filas={filas} aviso={aviso} onAtualizar={carregar} onSubirLista={abrirLista} />
      )}
      {atual === "lista" && (
        <ConfigurarDiscadora key={campanhaLista || "nova"} time={time} filas={filas} settings={settings} aviso={aviso}
          campaignIdInicial={campanhaLista} onAtualizar={carregar} onConcluir={voltar} />
      )}
      {atual === "historico" && (
        <>
          <HistoricoCalls calls={calls} />
          <div style={{ marginTop: 16 }}><DesempenhoSellers sellers={sellers} /></div>
        </>
      )}
      {atual === "ajustes" && (
        <div style={{ maxWidth: 960 }}>
          <Secao titulo="Roteiros comerciais" descricao="O que a IA sugere ao agente durante a ligação" Icon={FileText}>
            <RoteirosComerciais aviso={aviso} />
          </Secao>
          <Secao titulo="Horário e tentativas" descricao="Quando a discadora liga e quantas vezes tenta cada contato" Icon={Clock}>
            <Configuracoes settings={settings} aviso={aviso} onAtualizar={carregar} />
          </Secao>
          <Secao titulo="Telefonia e consumo" descricao="Minutos usados e custo das ligações" Icon={Phone}>
            <Consumo uso={uso} />
          </Secao>
          <Secao titulo="Gerenciar filas" descricao="Agentes e contatos de cada fila, um a um" Icon={List}>
            <GerenciarFilas filas={filas} time={time} aviso={aviso} onAtualizar={carregar} />
          </Secao>
        </div>
      )}
    </div>
  );
}

function Numero({ label, valor, cor }) {
  return (
    <div style={{ flex: "1 1 140px", padding: "14px 18px", background: "var(--surface-solid)", border: "1px solid var(--border)", borderRadius: "var(--radius-md)" }}>
      <div style={{ fontSize: 26, fontWeight: 700, color: cor || "var(--ink)", lineHeight: 1.1 }}>{valor}</div>
      <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>{label}</div>
    </div>
  );
}

const STATUS_AGENTE = {
  ativo: { txt: "Em ligação", bg: "var(--green-50)", cor: "var(--green)" },
  pausado: { txt: "Pausado", bg: "var(--amber-50)", cor: "var(--amber)" },
};

function Painel({ stats, sellers, filas, aviso, onAtualizar, onSubirLista }) {
  const [mudando, setMudando] = useState("");
  const listas = filas.filter((f) => (f.stats?.total || 0) > 0);
  const online = sellers.filter((s) => STATUS_AGENTE[s.statusOperacional]);

  const alternar = async (f) => {
    setMudando(f.id);
    try {
      await api.put(`/voice/queues/${f.id}`, { status: f.status === "ativa" ? "pausada" : "ativa" });
      await onAtualizar();
    } catch (e) { aviso?.("Erro: " + (e.message || "Falha")); }
    setMudando("");
  };

  const apagar = async (f) => {
    const nome = f.nome.replace(/^Discadora · /, "");
    if (!window.confirm(`Apagar a lista "${nome}"?\n\nOs ${f.stats?.pendentes || 0} contato(s) que ainda estão na fila deixam de ser ligados. Os leads continuam no seu pipeline e o histórico de ligações fica guardado.\n\nIsso não pode ser desfeito.`)) return;
    setMudando(f.id);
    try {
      await api.delete(`/voice/queues/${f.id}`);
      aviso?.("Lista apagada.");
      await onAtualizar();
    } catch (e) { aviso?.(e.message || "Não foi possível apagar."); }
    setMudando("");
  };

  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 20 }}>
        <Numero label="Agentes online" valor={online.length} cor="var(--green)" />
        <Numero label="Ligações hoje" valor={stats?.totalLigacoes || 0} />
        <Numero label={`Atendidas${stats?.taxaAtendimento ? ` · ${stats.taxaAtendimento}%` : ""}`} valor={stats?.atendidas || 0} />
        <Numero label="Reuniões" valor={stats?.reunioes || 0} cor="var(--indigo)" />
      </div>
      {stats?.simulados > 0 && (
        <p style={{ margin: "-10px 0 16px", fontSize: 12, color: "var(--indigo)" }}>Inclui {stats.simulados} ligação(ões) simulada(s).</p>
      )}

      <h3 style={{ margin: "0 0 10px", fontSize: 15, fontWeight: 700 }}>Listas</h3>
      <div style={{ display: "grid", gap: 10, marginBottom: 24 }}>
        {listas.map((f) => {
          const total = f.stats?.total || 0;
          const falta = f.stats?.pendentes || 0;
          const feito = Math.max(0, total - falta);
          const pct = total ? Math.round((feito / total) * 100) : 0;
          const ativa = f.status === "ativa";
          return (
            <section key={f.id} className="vx-card" style={{ padding: 16 }} aria-label={f.nome}>
              <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                <div style={{ flex: "1 1 240px", minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontWeight: 600, fontSize: 15, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.nome.replace(/^Discadora · /, "")}</span>
                    <span style={{ fontSize: 11, fontWeight: 600, padding: "2px 8px", borderRadius: "var(--radius-pill)", background: ativa ? "var(--green-50)" : "var(--amber-50)", color: ativa ? "var(--green)" : "var(--amber)" }}>{ativa ? "Rodando" : "Pausada"}</span>
                  </div>
                  <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 4 }}>{feito} de {total} contatos trabalhados · {falta} na fila</div>
                  <div role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progresso da lista" style={{ height: 6, background: "var(--surface-3)", borderRadius: "var(--radius-pill)", marginTop: 8, overflow: "hidden" }}>
                    <div style={{ width: `${pct}%`, height: "100%", background: ativa ? "var(--brand)" : "var(--muted-2)" }} />
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button type="button" className="vx-btn" style={ALVO} disabled={mudando === f.id} onClick={() => alternar(f)}>
                    {ativa ? <><Pause size={15} aria-hidden="true" /> Pausar</> : <><Play size={15} aria-hidden="true" /> Retomar</>}
                  </button>
                  <button type="button" className="vx-btn" style={ALVO} onClick={() => onSubirLista(f.campaignId || "")}>
                    <Plus size={15} aria-hidden="true" /> Contatos e agentes
                  </button>
                  <button type="button" className="vx-btn" style={{ ...ALVO, color: "var(--red)" }} disabled={mudando === f.id} onClick={() => apagar(f)} aria-label={`Apagar a lista ${f.nome}`}>
                    <Trash2 size={15} aria-hidden="true" /> Apagar
                  </button>
                </div>
              </div>
            </section>
          );
        })}
      </div>

      <h3 style={{ margin: "0 0 10px", fontSize: 15, fontWeight: 700 }}>Agentes</h3>
      <section className="vx-card" style={{ padding: 0, overflow: "hidden" }}>
        {sellers.length === 0 ? (
          <p style={{ margin: 0, padding: 16, color: "var(--muted)", fontSize: 13 }}>Nenhum agente nas listas ainda.</p>
        ) : (
          [...sellers].sort((a, b) => (STATUS_AGENTE[b.statusOperacional] ? 1 : 0) - (STATUS_AGENTE[a.statusOperacional] ? 1 : 0)).map((s, i) => {
            const st = STATUS_AGENTE[s.statusOperacional] || { txt: "Offline", bg: "var(--surface-3)", cor: "var(--muted)" };
            return (
              <div key={s.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 16px", borderTop: i ? "1px solid var(--border)" : "none", flexWrap: "wrap" }}>
                <span style={{ flex: "1 1 180px", fontWeight: 500, fontSize: 14 }}>{s.nome}</span>
                <span style={{ fontSize: 11, fontWeight: 600, padding: "2px 10px", borderRadius: "var(--radius-pill)", background: st.bg, color: st.cor, minWidth: 80, textAlign: "center" }}>{st.txt}</span>
                <span style={{ fontSize: 13, color: "var(--muted)", minWidth: 230, textAlign: "right" }}>
                  <strong style={{ color: "var(--ink)" }}>{s.ligacoes || 0}</strong> ligações · <strong style={{ color: "var(--ink)" }}>{s.atendidas || 0}</strong> atendidas · <strong style={{ color: "var(--ink)" }}>{s.reunioes || 0}</strong> reuniões
                </span>
              </div>
            );
          })
        )}
      </section>
    </>
  );
}

function GerenciarFilas({ filas, time, aviso, onAtualizar }) {
  const [criando, setCriando] = useState(false);
  const [nome, setNome] = useState("");
  const [campanhas, setCampanhas] = useState([]);
  const [campSel, setCampSel] = useState("");

  useEffect(() => {
    api.get("/campaigns").then(setCampanhas).catch(() => {});
  }, []);

  const criar = async () => {
    if (!nome.trim()) return aviso?.("Nome da fila é obrigatório.");
    try {
      await api.post("/voice/queues", { nome: nome.trim(), campaignId: campSel || undefined });
      setNome("");
      setCampSel("");
      setCriando(false);
      onAtualizar();
      aviso?.("Fila criada.");
    } catch (e) {
      aviso?.("Erro: " + (e.message || "Falha ao criar fila"));
    }
  };

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <div style={{ fontSize: 11, fontWeight: 600, textTransform: "uppercase", color: "var(--muted)" }}>FILAS DE DISCAGEM</div>
        <button onClick={() => setCriando(!criando)}
          style={{ padding: "6px 14px", borderRadius: "var(--radius-pill)", background: "var(--brand)", color: "#fff", border: "none", fontSize: 12, fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}>
          <Plus size={14} /> Nova fila
        </button>
      </div>

      {criando && (
        <Card style={{ padding: 16, marginBottom: 16 }}>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "end" }}>
            <div style={{ flex: 1, minWidth: 200 }}>
              <label style={{ fontSize: 12, color: "var(--muted)", display: "block", marginBottom: 4 }}>Nome da fila</label>
              <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex: Prospecção B2B"
                style={{ width: "100%", padding: "8px 12px", borderRadius: "var(--radius-sm)", border: "1px solid var(--border-strong)", fontSize: 13 }} />
            </div>
            <div style={{ minWidth: 180 }}>
              <label style={{ fontSize: 12, color: "var(--muted)", display: "block", marginBottom: 4 }}>Campanha (opcional)</label>
              <select value={campSel} onChange={(e) => setCampSel(e.target.value)}
                style={{ width: "100%", padding: "8px 12px", borderRadius: "var(--radius-sm)", border: "1px solid var(--border-strong)", fontSize: 13 }}>
                <option value="">Nenhuma</option>
                {campanhas.map((c) => <option key={c.id} value={c.id}>{c.titulo}</option>)}
              </select>
            </div>
            <button onClick={criar} style={{ padding: "8px 20px", borderRadius: "var(--radius-sm)", background: "var(--brand)", color: "#fff", border: "none", fontWeight: 600, fontSize: 13, cursor: "pointer" }}>Criar</button>
          </div>
        </Card>
      )}

      {filas.length === 0 && !criando && (
        <Card style={{ padding: 40, textAlign: "center" }}>
          <List size={40} style={{ color: "var(--muted-2)", marginBottom: 12 }} />
          <p style={{ margin: "0 0 8px", fontWeight: 600 }}>Nenhuma fila criada</p>
          <p style={{ color: "var(--muted)", fontSize: 13 }}>Crie uma fila para começar a distribuir leads para os profissionais.</p>
        </Card>
      )}

      {filas.map((f) => <FilaCard key={f.id} fila={f} time={time} aviso={aviso} onAtualizar={onAtualizar} />)}
    </div>
  );
}

function FilaCard({ fila, time = [], aviso, onAtualizar }) {
  const [aberto, setAberto] = useState(false);
  const [membros, setMembros] = useState([]);
  const [profDisponiveis, setProfDisponiveis] = useState([]);
  const [profSel, setProfSel] = useState("");
  const [leadsDisponiveis, setLeadsDisponiveis] = useState([]);
  const [adicionandoLeads, setAdicionandoLeads] = useState(false);
  const [campanhaFiltro, setCampanhaFiltro] = useState("");
  const [campanhas, setCampanhas] = useState([]);
  const [daLoja, setDaLoja] = useState(false);
  const [campLoja, setCampLoja] = useState(fila.campaignId || "");

  const carregarDetalhes = async () => {
    try {
      // O time aprovado vem do painel da empresa (não existe rota /profissionais).
      const [m, camps] = await Promise.all([
        api.get(`/voice/queues/${fila.id}/members`),
        api.get("/campaigns"),
      ]);
      setMembros(m);
      setProfDisponiveis(time.filter((p) => !m.some((mem) => mem.sellerId === p.id)));
      setCampanhas(camps);
      if (!camps.some((c) => c.id === fila.campaignId)) setCampLoja((atual) => (camps.some((c) => c.id === atual) ? atual : ""));
    } catch {}
  };

  useEffect(() => { if (aberto) carregarDetalhes(); }, [aberto]);

  const adicionarMembro = async () => {
    if (!profSel) return;
    try {
      await api.post(`/voice/queues/${fila.id}/members`, { sellerIds: [profSel] });
      setProfSel("");
      carregarDetalhes();
      aviso?.("Profissional adicionado à fila.");
    } catch (e) { aviso?.("Erro: " + (e.message || "Falha")); }
  };

  const removerMembro = async (sellerId) => {
    try {
      await api.delete(`/voice/queues/${fila.id}/members/${sellerId}`);
      carregarDetalhes();
      aviso?.("Profissional removido.");
    } catch (e) { aviso?.("Erro: " + (e.message || "Falha")); }
  };

  const carregarLeads = async () => {
    setAdicionandoLeads(true);
    try {
      const leads = await api.get("/leads", campanhaFiltro ? { campaignId: campanhaFiltro } : {});
      setLeadsDisponiveis(leads.filter((l) => l.telefone));
    } catch { setLeadsDisponiveis([]); }
  };

  const adicionarLeadsSelecionados = async () => {
    const ids = leadsDisponiveis.slice(0, 100).map((l) => l.id);
    if (!ids.length) return aviso?.("Nenhum lead com telefone disponível.");
    try {
      const r = await api.post(`/voice/queues/${fila.id}/leads`, { leadIds: ids });
      aviso?.(`${r.adicionados} leads adicionados à fila.`);
      setAdicionandoLeads(false);
      setLeadsDisponiveis([]);
      onAtualizar();
    } catch (e) { aviso?.("Erro: " + (e.message || "Falha")); }
  };

  // Contatos comprados na Loja de Leads: viram leads da campanha (sem duplicar)
  // e entram na fila, distribuídos entre os profissionais da fila.
  const campanhaDaFilaExiste = campanhas.some((c) => c.id === fila.campaignId);
  const adicionarDaLoja = async (contatos) => {
    if (!campLoja || !campanhas.some((c) => c.id === campLoja)) return aviso?.("Escolha a campanha desses contatos.");
    if (!membros.length) return aviso?.("Adicione pelo menos um profissional à fila antes.");
    const linhas = contatos.map((c) => ({ nome: c.nome, empresa: c.nome, telefone: c.telefone }));
    let naFila = 0;
    for (let i = 0; i < linhas.length; i += 1000) {
      const r = await api.post("/leads/import", { campaignId: campLoja, sellerIds: membros.map((m) => m.sellerId), linhas: linhas.slice(i, i + 1000) });
      const ids = [...(r.ids || []), ...(r.idsExistentes || [])];
      if (ids.length) naFila += (await api.post(`/voice/queues/${fila.id}/leads`, { leadIds: ids })).adicionados || 0;
    }
    aviso?.(`${naFila} contato(s) da Loja de Leads entraram na fila.`);
    setDaLoja(false);
    onAtualizar();
  };

  const apagarFila = async () => {
    if (!window.confirm(`Apagar a fila "${fila.nome}"?\n\nOs contatos dela deixam de ser ligados. Os leads continuam no seu pipeline e o histórico de ligações fica guardado.\n\nIsso não pode ser desfeito.`)) return;
    try {
      await api.delete(`/voice/queues/${fila.id}`);
      aviso?.("Fila apagada.");
      onAtualizar();
    } catch (e) { aviso?.(e.message || "Não foi possível apagar."); }
  };

  return (
    <Card style={{ padding: 16, marginBottom: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer" }} onClick={() => setAberto(!aberto)}>
        <div>
          <div style={{ fontWeight: 600, fontSize: 15 }}>{fila.nome}</div>
          <div style={{ fontSize: 12, color: "var(--muted)" }}>
            {fila.stats?.total || 0} leads · {fila.stats?.pendentes || 0} pendentes · {fila.stats?.reservasAtivas || 0} em atendimento
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: "var(--radius-pill)", background: fila.status === "ativa" ? "var(--green-50)" : "var(--surface-3)", color: fila.status === "ativa" ? "var(--green)" : "var(--muted)" }}>{fila.status}</span>
          {aberto ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </div>
      </div>
      {aberto && (
        <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--border)" }}>
          {/* Info */}
          <div style={{ marginBottom: 12, fontSize: 12, color: "var(--muted)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span>Estratégia: {fila.estrategia} · Max tentativas: {fila.maxTentativas} · Horário: {fila.horarioInicio}–{fila.horarioFim}</span>
            <button type="button" className="vx-btn" style={{ minHeight: 44, color: "var(--red)" }} onClick={apagarFila}>
              <Trash2 size={15} aria-hidden="true" /> Apagar fila
            </button>
          </div>

          {/* Membros */}
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 11, fontWeight: 600, textTransform: "uppercase", color: "var(--muted)", marginBottom: 6 }}>PROFISSIONAIS</div>
            {membros.length === 0 && <p style={{ fontSize: 12, color: "var(--muted)" }}>Nenhum profissional associado.</p>}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
              {membros.map((m) => (
                <span key={m.id} style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "4px 10px", borderRadius: "var(--radius-pill)", background: "var(--brand-50)", color: "var(--brand)", fontSize: 12 }}>
                  <User size={12} /> {m.nome}
                  <button onClick={(e) => { e.stopPropagation(); removerMembro(m.sellerId); }}
                    style={{ background: "none", border: "none", cursor: "pointer", color: "var(--red)", padding: 0, marginLeft: 4, lineHeight: 1 }}>
                    <XCircle size={12} />
                  </button>
                </span>
              ))}
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <select value={profSel} onChange={(e) => setProfSel(e.target.value)}
                style={{ flex: 1, padding: "6px 10px", borderRadius: "var(--radius-sm)", border: "1px solid var(--border-strong)", fontSize: 12 }}>
                <option value="">Selecionar profissional...</option>
                {profDisponiveis.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select>
              <button onClick={adicionarMembro} disabled={!profSel}
                style={{ padding: "6px 12px", borderRadius: "var(--radius-sm)", background: profSel ? "var(--brand)" : "var(--muted-2)", color: "#fff", border: "none", fontSize: 12, fontWeight: 600, cursor: profSel ? "pointer" : "default" }}>
                Adicionar
              </button>
            </div>
          </div>

          {/* Leads */}
          <div>
            <div style={{ fontSize: 11, fontWeight: 600, textTransform: "uppercase", color: "var(--muted)", marginBottom: 6 }}>LEADS</div>
            {daLoja ? (
              <div style={{ padding: 10, background: "var(--surface-2)", borderRadius: "var(--radius-sm)" }}>
                {!campanhaDaFilaExiste && (
                  <label style={{ display: "block", maxWidth: 360 }}>
                    <span className="vx-label">Campanha desses contatos</span>
                    <select className="vx-input" style={{ minHeight: 44 }} value={campLoja} onChange={(e) => setCampLoja(e.target.value)}>
                      <option value="">Escolha…</option>
                      {campanhas.map((c) => <option key={c.id} value={c.id}>{c.titulo}</option>)}
                    </select>
                  </label>
                )}
                <EscolherListaLoja onContatos={async (c) => { try { await adicionarDaLoja(c); } catch (e) { aviso?.("Erro: " + (e.message || "Falha")); } }} onCancelar={() => setDaLoja(false)} />
              </div>
            ) : !adicionandoLeads ? (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button onClick={() => { carregarLeads(); }}
                  style={{ minHeight: 44, padding: "6px 14px", borderRadius: "var(--radius-sm)", background: "var(--brand-50)", color: "var(--brand)", border: "1px solid var(--brand-100)", fontSize: 13, fontWeight: 500, cursor: "pointer" }}>
                  + Adicionar leads do pipeline
                </button>
                <button onClick={() => setDaLoja(true)}
                  style={{ minHeight: 44, padding: "6px 14px", borderRadius: "var(--radius-sm)", background: "var(--brand-50)", color: "var(--brand)", border: "1px solid var(--brand-100)", fontSize: 13, fontWeight: 500, cursor: "pointer" }}>
                  + Adicionar da Loja de Leads
                </button>
              </div>
            ) : (
              <div style={{ padding: 10, background: "var(--surface-2)", borderRadius: "var(--radius-sm)" }}>
                <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
                  <select value={campanhaFiltro} onChange={(e) => { setCampanhaFiltro(e.target.value); }}
                    style={{ flex: 1, padding: "6px 10px", borderRadius: "var(--radius-sm)", border: "1px solid var(--border-strong)", fontSize: 12 }}>
                    <option value="">Todos os leads</option>
                    {campanhas.map((c) => <option key={c.id} value={c.id}>{c.titulo}</option>)}
                  </select>
                  <button onClick={carregarLeads} style={{ padding: "6px 12px", borderRadius: "var(--radius-sm)", background: "var(--brand-50)", color: "var(--brand)", border: "1px solid var(--brand-100)", fontSize: 12, cursor: "pointer" }}>Buscar</button>
                </div>
                {leadsDisponiveis.length > 0 ? (
                  <>
                    <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 6 }}>{leadsDisponiveis.length} leads com telefone encontrados (máx. 100)</div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button onClick={adicionarLeadsSelecionados}
                        style={{ padding: "6px 14px", borderRadius: "var(--radius-sm)", background: "var(--brand)", color: "#fff", border: "none", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                        Adicionar {Math.min(leadsDisponiveis.length, 100)} leads
                      </button>
                      <button onClick={() => { setAdicionandoLeads(false); setLeadsDisponiveis([]); }}
                        style={{ padding: "6px 14px", borderRadius: "var(--radius-sm)", background: "var(--surface-3)", color: "var(--muted)", border: "none", fontSize: 12, cursor: "pointer" }}>
                        Cancelar
                      </button>
                    </div>
                  </>
                ) : (
                  <div style={{ fontSize: 12, color: "var(--muted)" }}>Carregando leads ou nenhum disponível com telefone...</div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}

function HistoricoCalls({ calls }) {
  return (
    <Card style={{ padding: 16 }}>
      <div style={{ fontSize: 11, fontWeight: 600, textTransform: "uppercase", color: "var(--muted)", marginBottom: 10 }}>HISTÓRICO DE LIGAÇÕES</div>
      {calls.length === 0 && <p style={{ color: "var(--muted)" }}>Nenhuma ligação registrada.</p>}
      <div style={{ overflow: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead>
            <tr style={{ borderBottom: "1px solid var(--border)" }}>
              {["Profissional", "Lead", "Telefone", "Resultado", "Duração", "Origem", "Data"].map((h) => (
                <th key={h} style={{ textAlign: "left", padding: "6px 8px", fontWeight: 600, fontSize: 11, textTransform: "uppercase", color: "var(--muted)" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {calls.map((c) => (
              <tr key={c.id} style={{ borderBottom: "1px solid var(--border)" }}>
                <td style={{ padding: "6px 8px" }}>{c.sellerNome || "–"}</td>
                <td style={{ padding: "6px 8px" }}>{c.leadNome || "–"}</td>
                <td style={{ padding: "6px 8px", color: "var(--muted)" }}>{c.numeroDestino}</td>
                <td style={{ padding: "6px 8px" }}>
                  <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: "var(--radius-pill)", background: c.resultado === "reuniao_agendada" || c.resultado === "venda" ? "var(--green-50)" : c.resultado === "atendeu" ? "var(--brand-50)" : "var(--surface-3)", color: c.resultado === "reuniao_agendada" || c.resultado === "venda" ? "var(--green)" : c.resultado === "atendeu" ? "var(--brand)" : "var(--muted)" }}>{c.resultado || "–"}</span>
                </td>
                <td style={{ padding: "6px 8px", color: "var(--muted)" }}>{c.duracaoTotal ? `${Math.round(c.duracaoTotal / 60)}min` : "–"}</td>
                <td style={{ padding: "6px 8px" }}>
                  {c.origemDados === "declarado" && <span style={{ fontSize: 10, color: "var(--amber)", background: "var(--amber-50)", padding: "1px 6px", borderRadius: "var(--radius-pill)" }}>declarado</span>}
                  {c.origemDados === "verificado" && <span style={{ fontSize: 10, color: "var(--green)", background: "var(--green-50)", padding: "1px 6px", borderRadius: "var(--radius-pill)" }}>verificado</span>}
                  {c.origemDados === "simulado" && <span style={{ fontSize: 10, color: "var(--indigo)", background: "var(--indigo-50)", padding: "1px 6px", borderRadius: "var(--radius-pill)" }}>simulado</span>}
                </td>
                <td style={{ padding: "6px 8px", color: "var(--muted-2)", fontSize: 12 }}>{new Date(c.criadoEm).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function DesempenhoSellers({ sellers }) {
  return (
    <Card style={{ padding: 16 }}>
      <div style={{ fontSize: 11, fontWeight: 600, textTransform: "uppercase", color: "var(--muted)", marginBottom: 10 }}>DESEMPENHO POR AGENTE</div>
      {sellers.length === 0 && <p style={{ color: "var(--muted)" }}>Nenhum profissional com atividade.</p>}
      <div style={{ overflow: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead>
            <tr style={{ borderBottom: "1px solid var(--border)" }}>
              {["Profissional", "Campanha", "Status", "Ligações", "Atendidas", "Reuniões", "Vendas", "Conversão", "Tempo", "Última ativ."].map((h) => (
                <th key={h} style={{ textAlign: h === "Profissional" ? "left" : "center", padding: "6px 8px", fontWeight: 600, fontSize: 11, textTransform: "uppercase", color: "var(--muted)" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sellers.map((s) => (
              <tr key={s.id} style={{ borderBottom: "1px solid var(--border)" }}>
                <td style={{ padding: "8px", display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{ width: 28, height: 28, borderRadius: "50%", background: "var(--brand-50)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <User size={14} style={{ color: "var(--brand)" }} />
                  </div>
                  <span style={{ fontWeight: 500 }}>{s.nome}</span>
                </td>
                <td style={{ textAlign: "center", fontSize: 12, color: "var(--muted)" }}>{s.perfil}</td>
                <td style={{ textAlign: "center" }}>
                  <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: "var(--radius-pill)", fontWeight: 600, whiteSpace: "nowrap", background: s.statusOperacional === "ativo" ? "var(--green-50)" : s.statusOperacional === "pausado" ? "var(--amber-50)" : "var(--surface-3)", color: s.statusOperacional === "ativo" ? "var(--green)" : s.statusOperacional === "pausado" ? "var(--amber)" : "var(--muted)" }}>
                    {s.statusOperacional === "ativo" ? "Em operação" : s.statusOperacional === "pausado" ? "Pausado" : "Offline"}
                  </span>
                </td>
                <td style={{ textAlign: "center", fontWeight: 500 }}>{s.ligacoes || 0}</td>
                <td style={{ textAlign: "center", color: "var(--green)" }}>{s.atendidas || 0}</td>
                <td style={{ textAlign: "center", color: "var(--indigo)" }}>{s.reunioes || 0}</td>
                <td style={{ textAlign: "center", color: "var(--green)", fontWeight: 600 }}>{s.vendas || 0}</td>
                <td style={{ textAlign: "center" }}>{s.ligacoes ? `${Math.round(((s.reunioes || 0) / s.ligacoes) * 100)}%` : "–"}</td>
                <td style={{ textAlign: "center", color: "var(--muted)" }}>{s.tempoTotal ? `${Math.round(s.tempoTotal / 60)}min` : "–"}</td>
                <td style={{ textAlign: "center", fontSize: 12, color: "var(--muted-2)" }}>{s.ultimaAtividade ? new Date(s.ultimaAtividade).toLocaleString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sellers.some((s) => s.declarados > 0) && (
        <div style={{ marginTop: 10, fontSize: 11, color: "var(--amber)", display: "flex", alignItems: "center", gap: 4 }}>
          <AlertTriangle size={12} /> Alguns dados são declarados pelo profissional e não verificados pela infraestrutura.
        </div>
      )}
    </Card>
  );
}

function Consumo({ uso }) {
  return (
    <Card style={{ padding: 20 }}>
      <div style={{ fontSize: 11, fontWeight: 600, textTransform: "uppercase", color: "var(--muted)", marginBottom: 16 }}>TELEFONIA E CONSUMO</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 12 }}>
        <div style={{ padding: 16, background: "var(--surface-2)", borderRadius: "var(--radius-sm)" }}>
          <div style={{ fontSize: 24, fontWeight: 700 }}>{uso?.totalMinutos ? Math.round(uso.totalMinutos) : 0}</div>
          <div style={{ fontSize: 12, color: "var(--muted)" }}>Minutos consumidos</div>
        </div>
        <div style={{ padding: 16, background: "var(--surface-2)", borderRadius: "var(--radius-sm)" }}>
          <div style={{ fontSize: 24, fontWeight: 700 }}>R$ {uso?.totalCusto?.toFixed(2) || "0,00"}</div>
          <div style={{ fontSize: 12, color: "var(--muted)" }}>Custo total</div>
        </div>
        <div style={{ padding: 16, background: "var(--surface-2)", borderRadius: "var(--radius-sm)" }}>
          <div style={{ fontSize: 24, fontWeight: 700, color: "var(--green)" }}>{uso?.minutosVerificados ? Math.round(uso.minutosVerificados) : 0}</div>
          <div style={{ fontSize: 12, color: "var(--muted)" }}>Minutos pelo navegador · {uso?.ligacoesNavegador || 0} ligações</div>
        </div>
        <div style={{ padding: 16, background: "var(--surface-2)", borderRadius: "var(--radius-sm)" }}>
          <div style={{ fontSize: 24, fontWeight: 700, color: "var(--indigo)" }}>{uso?.minutosSimulados ? Math.round(uso.minutosSimulados) : 0}</div>
          <div style={{ fontSize: 12, color: "var(--muted)" }}>Minutos simulados</div>
        </div>
      </div>

      <Card style={{ marginTop: 20, padding: 16, background: "var(--surface-2)", border: "1px dashed var(--border-strong)" }}>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Como as ligações são contadas</div>
        <p style={{ fontSize: 13, color: "var(--muted)", margin: 0 }}>
          No modo Navegador, a ligação sai pela operadora da RYCS: atendimento, duração e minutos são medidos automaticamente.
          No modo Celular, o profissional usa a própria linha e informa o resultado; esses dados aparecem como declarados.
        </p>
      </Card>
    </Card>
  );
}

function Configuracoes({ settings, aviso, onAtualizar }) {
  const [form, setForm] = useState({
    ativo: settings?.ativo || false,
    horarioInicio: settings?.horarioInicio || "08:00",
    horarioFim: settings?.horarioFim || "20:00",
    metaDiaria: settings?.metaDiaria || 30,
    maxTentativas: settings?.maxTentativas || 3,
    intervaloRetentativa: settings?.intervaloRetentativa || 3600,
  });

  useEffect(() => {
    if (settings) setForm({
      ativo: !!settings.ativo,
      horarioInicio: settings.horarioInicio || "08:00",
      horarioFim: settings.horarioFim || "20:00",
      metaDiaria: settings.metaDiaria || 30,
      maxTentativas: settings.maxTentativas || 3,
      intervaloRetentativa: settings.intervaloRetentativa || 3600,
    });
  }, [settings]);

  const salvar = async () => {
    try {
      await api.put("/voice/settings", form);
      aviso?.("Configurações salvas.");
      onAtualizar();
    } catch (e) {
      aviso?.("Erro: " + (e.message || "Falha"));
    }
  };

  const campo = (label, key, tipo = "text", extra) => (
    <div style={{ minWidth: 180 }}>
      <label style={{ fontSize: 12, color: "var(--muted)", display: "block", marginBottom: 4 }}>{label}</label>
      <input type={tipo} value={form[key]} onChange={(e) => setForm((f) => ({ ...f, [key]: tipo === "number" ? parseInt(e.target.value) || 0 : e.target.value }))}
        style={{ width: "100%", padding: "8px 12px", borderRadius: "var(--radius-sm)", border: "1px solid var(--border-strong)", fontSize: 13 }} {...extra} />
    </div>
  );

  return (
    <Card style={{ padding: 20 }}>
      <div style={{ fontSize: 11, fontWeight: 600, textTransform: "uppercase", color: "var(--muted)", marginBottom: 16 }}>CONFIGURAÇÕES DA DISCADORA</div>

      <div style={{ marginBottom: 16 }}>
        <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
          <input type="checkbox" checked={form.ativo} onChange={(e) => setForm((f) => ({ ...f, ativo: e.target.checked }))} />
          <span style={{ fontWeight: 500, fontSize: 14 }}>Ativar discadora para esta empresa</span>
        </label>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 16, marginBottom: 20 }}>
        {campo("Horário início", "horarioInicio", "time")}
        {campo("Horário fim", "horarioFim", "time")}
        {campo("Meta diária (ligações)", "metaDiaria", "number")}
        {campo("Máx. tentativas por lead", "maxTentativas", "number")}
        {campo("Intervalo retentativa (seg)", "intervaloRetentativa", "number")}
      </div>

      <button onClick={salvar}
        style={{ padding: "10px 24px", borderRadius: "var(--radius-sm)", background: "var(--brand)", color: "#fff", border: "none", fontWeight: 600, fontSize: 14, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
        <Save size={16} /> Salvar configurações
      </button>
    </Card>
  );
}
