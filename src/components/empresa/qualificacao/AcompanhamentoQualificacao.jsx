import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Clock3, Percent, RefreshCw, UsersRound, XCircle } from "lucide-react";
import { api } from "../../../lib/api.js";
import FichaLeadEmpresa from "./FichaLeadEmpresa.jsx";
import { BarraProgresso, ChipStatus } from "./ui.jsx";

const POR_PAGINA = 50;
const FILTROS_STATUS = [
  ["todos", "Todos"],
  ["qualificado", "Qualificados"],
  ["nao_qualificado", "Não qualificados"],
  ["pendente_analise", "Pendentes de análise"],
  ["em_preenchimento", "Em preenchimento"],
  ["nao_iniciado", "Não iniciados"],
];

export default function AcompanhamentoQualificacao({ campanha }) {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [status, setStatus] = useState("todos");
  const [profissional, setProfissional] = useState("");
  const [origem, setOrigem] = useState("");
  const [limite, setLimite] = useState(POR_PAGINA);
  const [aberto, setAberto] = useState(null);

  const carregar = async () => {
    setCarregando(true);
    const r = await api(`/campaigns/${campanha.id}/qualificacao/leads`);
    if (!r || r.error) setErro(r?.error || "Não foi possível carregar a qualificação dos leads.");
    else { setErro(""); setDados(r); }
    setCarregando(false);
  };

  useEffect(() => { carregar(); }, [campanha.id]);
  useEffect(() => { setLimite(POR_PAGINA); }, [status, profissional, origem]);

  const leads = dados?.leads || [];
  const ind = dados?.indicadores || {};

  const profissionais = useMemo(() => {
    const m = new Map();
    for (const l of leads) if (l.sellerId) m.set(l.sellerId, l.sellerNome || "Profissional");
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
  }, [leads]);
  const origens = useMemo(() => [...new Set(leads.map((l) => l.origem).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR")), [leads]);

  const filtrados = useMemo(() => leads.filter((l) =>
    (status === "todos" || l.qualificacaoStatus === status)
    && (!profissional || (profissional === "_sem" ? !l.sellerId : l.sellerId === profissional))
    && (!origem || l.origem === origem)), [leads, status, profissional, origem]);

  const visiveis = filtrados.slice(0, limite);

  const indicadores = [
    ["Leads trabalhados", ind.trabalhados ?? 0, UsersRound, "var(--brand)"],
    ["Qualificados", ind.qualificados ?? 0, CheckCircle2, "var(--green)"],
    ["Não qualificados", ind.naoQualificados ?? 0, XCircle, "var(--red)"],
    ["Pendentes de análise", ind.pendentes ?? 0, Clock3, "var(--amber)"],
    ["Taxa de qualificação", `${ind.taxaQualificacao ?? 0}%`, Percent, "var(--brand)"],
  ];

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
        <span className="vx-mut" style={{ fontSize: 12.5 }}>Ficha de qualificação ativa · mínimo de {dados?.config?.percentualMinimo ?? "—"}% de aderência</span>
        <button type="button" className="vx-btn vx-btn-ghost vx-btn-sm" style={{ minHeight: 44 }} onClick={carregar} disabled={carregando}>
          <RefreshCw size={14} /> Atualizar
        </button>
      </div>

      {erro && <div className="vx-notice" role="alert" style={{ marginBottom: 10 }}>{erro}</div>}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8, marginBottom: 12 }}>
        {indicadores.map(([label, valor, Icon, cor]) => (
          <div key={label} className="vx-card" style={{ padding: 14 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}><Icon size={14} color={cor} aria-hidden="true" /><span className="vx-mut" style={{ fontSize: 12 }}>{label}</span></div>
            <b className="vx-mono" style={{ fontSize: 19 }}>{valor}</b>
          </div>
        ))}
      </div>

      <div role="group" aria-label="Filtrar por status da qualificação" style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
        {FILTROS_STATUS.map(([id, label]) => (
          <button key={id} type="button" className={status === id ? "vx-btn vx-btn-primary vx-btn-sm" : "vx-btn vx-btn-sm"} style={{ minHeight: 44 }}
            aria-pressed={status === id} onClick={() => setStatus(id)}>
            {label}
          </button>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 8, marginBottom: 12 }}>
        <div>
          <label className="vx-label" htmlFor={`qf-prof-${campanha.id}`}>Profissional responsável</label>
          <select id={`qf-prof-${campanha.id}`} className="vx-input" style={{ minHeight: 44 }} value={profissional} onChange={(e) => setProfissional(e.target.value)}>
            <option value="">Todos</option>
            <option value="_sem">Sem responsável</option>
            {profissionais.map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
          </select>
        </div>
        <div>
          <label className="vx-label" htmlFor={`qf-orig-${campanha.id}`}>Origem</label>
          <select id={`qf-orig-${campanha.id}`} className="vx-input" style={{ minHeight: 44 }} value={origem} onChange={(e) => setOrigem(e.target.value)}>
            <option value="">Todas</option>
            {origens.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        </div>
      </div>

      {carregando && !dados ? <div className="vx-mut" style={{ fontSize: 12.5 }}>Carregando leads...</div>
        : filtrados.length === 0 ? <div className="vx-campaign-inline-empty">Nenhum lead encontrado com estes filtros.</div>
        : (
          <>
            <div className="vx-mut" style={{ fontSize: 12, marginBottom: 6 }} aria-live="polite">Mostrando {visiveis.length} de {filtrados.length} lead(s)</div>
            <div className="vx-table-wrap">
              <table className="vx-table">
                <thead><tr><th scope="col">Lead</th><th scope="col">Origem</th><th scope="col">Profissional</th><th scope="col">Qualificação</th><th scope="col">Status</th><th scope="col">Preenchimento</th><th scope="col">Ações</th></tr></thead>
                <tbody>
                  {visiveis.map((l) => (
                    <tr key={l.id}>
                      <td><b>{l.nome || "Lead sem nome"}</b>{l.empresa && <div className="vx-mut" style={{ fontSize: 11 }}>{l.empresa}</div>}</td>
                      <td>{l.origem || "—"}</td>
                      <td>{l.sellerNome || <span className="vx-mut">Sem responsável</span>}</td>
                      <td className="vx-mono">{l.qualificacaoAderencia == null ? "—" : `${l.qualificacaoAderencia}%`}</td>
                      <td><ChipStatus status={l.qualificacaoStatus} /></td>
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <BarraProgresso valor={l.qualificacaoPreenchimento} rotulo={`Preenchimento da ficha de ${l.nome || "lead"}`} />
                          <span className="vx-mono" style={{ fontSize: 11 }}>{Number(l.qualificacaoPreenchimento) || 0}%</span>
                        </div>
                      </td>
                      <td>
                        <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} onClick={() => setAberto(l.id)} aria-label={`Abrir ficha de ${l.nome || "lead"}`}>
                          Abrir ficha
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {filtrados.length > visiveis.length && (
              <div style={{ textAlign: "center", marginTop: 10 }}>
                <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} onClick={() => setLimite((n) => n + POR_PAGINA)}>
                  Carregar mais ({filtrados.length - visiveis.length} restantes)
                </button>
              </div>
            )}
          </>
        )}

      {aberto && <FichaLeadEmpresa leadId={aberto} onClose={() => setAberto(null)} onAtualizado={carregar} />}
    </div>
  );
}
