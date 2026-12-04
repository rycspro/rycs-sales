import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, CirclePause, Handshake, MapPin, Pencil, PhoneCall, Play, Search, Sprout, Users } from "lucide-react";
import { api } from "../../lib/api.js";
import { money } from "../../lib/utils.js";
import { FUNCOES } from "../../../shared/funcoes.js";
import { RESPONSABILIDADE_FUNCAO, statusDaOperacao, tituloBaseOperacao } from "../../../shared/operacaoCampanha.js";
import { MODELOS_TRABALHO, rotuloMercado } from "../../../shared/campaignEngine.js";
import CampaignDetail from "./CampaignDetail.jsx";

const ICONE_FUNCAO = { sdr: PhoneCall, bdr: Search, closer: Handshake, pap: MapPin, "sem-exp": Sprout };
const STATUS_UI = { ativa: "Publicada", pausada: "Pausada", rascunho: "Rascunho", encerrada: "Encerrada", cancelada: "Cancelada" };

// Há transferência de oportunidades entre as duas funções? (vínculo real)
const ligadas = (vinculos = [], a, b) => vinculos.some((v) =>
  (v.campanhaOrigemId === a && v.campanhaDestinoId === b) || (v.campanhaOrigemId === b && v.campanhaDestinoId === a));

// Funções da operação em mini cards; seta só onde há vínculo de transferência.
export function EstruturaOperacao({ membros = [], vinculos = [], compacto = false }) {
  return (
    <div role="list" aria-label="Funções da operação" style={{ display: "flex", alignItems: "stretch", gap: 6, flexWrap: "wrap" }}>
      {membros.map((m, i) => {
        const Icone = ICONE_FUNCAO[m.funcao] || Users;
        const seta = i < membros.length - 1 && ligadas(vinculos, m.id, membros[i + 1].id);
        return (
          <div key={m.id} style={{ display: "flex", alignItems: "center", gap: 6, flex: compacto ? "1 1 110px" : "0 1 auto", minWidth: 0 }}>
            <div role="listitem" style={{ flex: 1, minWidth: 0, display: "flex", gap: 8, alignItems: "center", padding: "8px 10px", borderRadius: 10, background: "var(--surface-2)", border: "1px solid var(--border)" }}>
              <span aria-hidden="true" style={{ width: 28, height: 28, borderRadius: 8, background: "var(--brand-50)", color: "var(--brand)", display: "grid", placeItems: "center", flexShrink: 0 }}><Icone size={14} /></span>
              <span style={{ minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 12.5, fontWeight: 700, color: "var(--ink)" }}>{FUNCOES[m.funcao]?.nome || m.funcao}</span>
                <span style={{ display: "block", fontSize: 11, color: "var(--muted)", lineHeight: 1.3 }}>{RESPONSABILIDADE_FUNCAO[m.funcao] || FUNCOES[m.funcao]?.descricao || ""}</span>
              </span>
            </div>
            {seta && <ArrowRight size={14} color="var(--muted)" aria-label="transfere oportunidades para" style={{ flexShrink: 0 }} />}
          </div>
        );
      })}
    </div>
  );
}

const somaMetricas = (lista) => {
  const chaves = ["investimento", "tarefas", "leads", "reunioes", "vendas"];
  return Object.fromEntries(chaves.map((k) => [k, lista.reduce((s, d) => s + (Number(d?.metricas?.[k]?.valor) || 0), 0)]));
};

// Página única da operação: Visão geral + uma aba por função, reaproveitando o
// gerenciamento existente de cada campanha (CampaignDetail) dentro da aba.
export default function GerenciarOperacao({ membros, vinculos, db, pais, onVoltar, onEditar, onStatusOperacao, onStatusMembro, abaInicial = "geral", abaDetalheInicial }) {
  const [aba, setAba] = useState(abaInicial);
  const [dados, setDados] = useState({});
  const titulo = tituloBaseOperacao(membros[0]?.titulo) || "Operação";
  const status = statusDaOperacao(membros);
  const ids = membros.map((m) => m.id).join(",");

  useEffect(() => { window.scrollTo({ top: 0, behavior: "auto" }); }, []);
  useEffect(() => {
    let ativo = true;
    Promise.all(membros.map((m) => api(`/campaigns/${m.id}/operations?periodo=30d`).then((r) => [m.id, r && !r.error ? r : null])))
      .then((pares) => { if (ativo) setDados(Object.fromEntries(pares)); });
    return () => { ativo = false; };
  }, [ids]); // eslint-disable-line react-hooks/exhaustive-deps

  const subs = db.submissions || [];
  const porFuncao = useMemo(() => membros.map((m) => {
    const cands = m.candidaturas || [];
    return {
      m,
      ativos: cands.filter((a) => a.status === "aprovado").length,
      pendentes: cands.filter((a) => a.status === "pendente").length,
      candidaturas: cands.length,
      leads: (db.leads || []).filter((l) => l.campaignId === m.id).length,
      concluidas: subs.filter((s) => s.campaignId === m.id && s.status === "liberado").length,
      verba: Number(m.orcamento) || 0,
    };
  }), [membros, db.leads, subs]);
  const profissionais = new Set(membros.flatMap((m) => (m.candidaturas || []).filter((a) => a.status === "aprovado").map((a) => a.sellerId))).size;
  const total = (k) => porFuncao.reduce((s, x) => s + x[k], 0);
  const metricas = somaMetricas(Object.values(dados));
  const carregando = Object.keys(dados).length < membros.length;
  const base = membros[0] || {};

  const membroDaAba = membros.find((m) => m.id === aba);

  return (
    <div className="vx-fade">
      <button className="vx-btn vx-btn-ghost vx-btn-sm" style={{ paddingLeft: 0, marginBottom: 10 }} onClick={onVoltar}><ArrowLeft size={14} /> Campanhas</button>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <h1 className="vx-disp" style={{ fontSize: 24, margin: 0 }}>{titulo}</h1>
            <span className={`vx-campaign-status is-${status}`}>{STATUS_UI[status] || status}</span>
          </div>
          <p className="vx-mut" style={{ margin: "4px 0 0", fontSize: 13 }}>Operação com múltiplos profissionais · {membros.length} funções</p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {status === "ativa" && <button className="vx-btn" style={{ minHeight: 44 }} onClick={() => onStatusOperacao("pausada")}><CirclePause size={14} /> Pausar operação</button>}
          {status === "pausada" && <button className="vx-btn" style={{ minHeight: 44 }} onClick={() => onStatusOperacao("ativa")}><Play size={14} /> Retomar operação</button>}
          <button className="vx-btn" style={{ minHeight: 44 }} onClick={() => onEditar(membros[0])}><Pencil size={14} /> Editar</button>
        </div>
      </div>

      <div className="vx-campaign-inner-tabs" role="tablist" aria-label="Operação">
        <button role="tab" aria-selected={aba === "geral"} data-on={aba === "geral" ? "1" : "0"} onClick={() => setAba("geral")}>Visão geral</button>
        {membros.map((m) => (
          <button key={m.id} role="tab" aria-selected={aba === m.id} data-on={aba === m.id ? "1" : "0"} onClick={() => setAba(m.id)}>{FUNCOES[m.funcao]?.nome || m.funcao}</button>
        ))}
      </div>

      {aba === "geral" && <>
        <section className="vx-card" style={{ padding: 18, marginTop: 14 }}>
          <div className="vx-eyebrow" style={{ marginBottom: 10 }}>Jornada comercial</div>
          <EstruturaOperacao membros={membros} vinculos={vinculos} />
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 12, fontSize: 12.5, color: "var(--muted)" }}>
            <span>Modelo: <b style={{ color: "var(--ink)" }}>{MODELOS_TRABALHO[base.modeloTrabalho]?.nome || "Remoto"}</b></span>
            {rotuloMercado(base.mercado, pais) && <span>Mercado: <b style={{ color: "var(--ink)" }}>{rotuloMercado(base.mercado, pais)}</b></span>}
          </div>
        </section>

        <section style={{ marginTop: 14 }}>
          <div className="vx-eyebrow" style={{ marginBottom: 8 }}>Desempenho comercial · últimos 30 dias</div>
          <div className="vx-campaign-overview-stats">
            {[["Investimento", money(metricas.investimento)], ["Tarefas", metricas.tarefas], ["Leads", metricas.leads], ["Reuniões", metricas.reunioes], ["Vendas", metricas.vendas]].map(([label, val]) => (
              <article className="vx-stat" key={label}>
                <div className="vx-campaign-stat-top"><span>{label}</span></div>
                <strong className="vx-stat-val vx-mono">{carregando ? "…" : typeof val === "number" ? val.toLocaleString("pt-BR") : val}</strong>
              </article>
            ))}
          </div>
        </section>

        <section className="vx-card" style={{ padding: 18, marginTop: 14 }}>
          <div className="vx-eyebrow" style={{ marginBottom: 10 }}>Por função</div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ textAlign: "left", color: "var(--muted)", fontSize: 11.5 }}>
                  {["Função", "Status", "Profissionais", "Candidaturas", "Leads", "Atividades concluídas", "Verba"].map((h) => <th key={h} style={{ padding: "6px 8px", fontWeight: 600 }}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {porFuncao.map(({ m, ativos, pendentes, candidaturas, leads, concluidas, verba }) => (
                  <tr key={m.id} style={{ borderTop: "1px solid var(--border)", cursor: "pointer" }} onClick={() => setAba(m.id)}>
                    <td style={{ padding: "9px 8px", fontWeight: 600 }}>{FUNCOES[m.funcao]?.nome || m.funcao}</td>
                    <td style={{ padding: "9px 8px" }}>{STATUS_UI[m.status] || m.status}</td>
                    <td style={{ padding: "9px 8px" }}>{ativos}</td>
                    <td style={{ padding: "9px 8px" }}>{candidaturas}{pendentes > 0 && <span className="vx-mut"> ({pendentes} pendente{pendentes > 1 ? "s" : ""})</span>}</td>
                    <td style={{ padding: "9px 8px" }}>{leads}</td>
                    <td style={{ padding: "9px 8px" }}>{concluidas}</td>
                    <td style={{ padding: "9px 8px" }} className="vx-mono">{money(verba)}</td>
                  </tr>
                ))}
                <tr style={{ borderTop: "2px solid var(--border)", fontWeight: 700 }}>
                  <td style={{ padding: "9px 8px" }}>Total</td><td />
                  <td style={{ padding: "9px 8px" }}>{profissionais}</td>
                  <td style={{ padding: "9px 8px" }}>{total("candidaturas")}</td>
                  <td style={{ padding: "9px 8px" }}>{total("leads")}</td>
                  <td style={{ padding: "9px 8px" }}>{total("concluidas")}</td>
                  <td style={{ padding: "9px 8px" }} className="vx-mono">{money(total("verba"))}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="vx-mut" style={{ fontSize: 12, margin: "10px 0 0" }}>Investimento e pagamentos: verba total da operação {money(total("verba"))}; investido nos últimos 30 dias {carregando ? "…" : money(metricas.investimento)}. Abra a aba de cada função para profissionais, candidaturas, atividades, leads e configurações.</p>
        </section>
      </>}

      {membroDaAba && (
        <div style={{ marginTop: 14 }}>
          <CampaignDetail key={membroDaAba.id} campanha={membroDaAba} db={db} pais={pais} embutido
            abaInicial={abaDetalheInicial?.[membroDaAba.id]?.aba} filtroInicial={abaDetalheInicial?.[membroDaAba.id]?.filtro}
            onVoltar={onVoltar} onEditar={() => onEditar(membroDaAba)} onStatus={(s) => onStatusMembro(membroDaAba, s)} />
        </div>
      )}
    </div>
  );
}
