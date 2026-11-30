import { lazy, Suspense, useEffect, useId, useMemo, useState } from "react";
import { api } from "../../lib/api.js";
import ConvitesOnboarding from "./ConvitesOnboarding.jsx";

const RoteiroOnboarding = lazy(() => import("./RoteiroOnboarding.jsx"));
const ESPERA = <div className="vx-fade" style={{ padding: 40, textAlign: "center" }}><div className="vx-spinner" /></div>;

// Painel da equipe RYCS (papel "cs"): roteiro, links de onboarding e consulta
// de empresas. O servidor só libera essas rotas para este papel.
export default function AreaEquipe({ aba, aviso }) {
  if (aba === "onboarding") return <ConvitesOnboarding aviso={aviso} />;
  if (aba === "empresas-cs") return <EmpresasEquipe />;
  return <Suspense fallback={ESPERA}><RoteiroOnboarding acesso="equipe" /></Suspense>;
}

const data = (ts) => (ts ? new Date(ts).toLocaleDateString("pt-BR") : "—");
const PLANO_STATUS = { ativa: "ativo", ativo: "ativo", pendente: "pendente", inadimplente: "inadimplente", cancelada: "cancelado" };

function EmpresasEquipe() {
  const id = useId();
  const [lista, setLista] = useState(null);
  const [busca, setBusca] = useState("");
  useEffect(() => { api("/equipe/empresas").then((r) => setLista(r?.empresas || [])); }, []);
  const filtradas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    if (!lista) return [];
    return q ? lista.filter((e) => `${e.nome} ${e.email || ""}`.toLowerCase().includes(q)) : lista;
  }, [lista, busca]);

  return (
    <div className="vx-fade">
      <div className="vx-disp" style={{ fontSize: 22, marginBottom: 6 }}>Empresas</div>
      <p className="vx-mut" style={{ fontSize: 13, marginTop: 0, marginBottom: 16 }}>
        Consulta das empresas para a call de onboarding: contato, plano, onboarding e campanhas ativas.
      </p>
      <div style={{ maxWidth: 360, marginBottom: 14 }}>
        <label className="vx-label" htmlFor={`${id}-busca`}>Buscar por nome ou e-mail</label>
        <input id={`${id}-busca`} className="vx-input" type="search" value={busca} onChange={(e) => setBusca(e.target.value)} style={{ minHeight: 44 }} />
      </div>
      {!lista ? ESPERA : !filtradas.length ? (
        <div className="vx-card" style={{ padding: 20 }}>{lista.length ? "Nenhuma empresa encontrada." : "Nenhuma empresa cadastrada ainda."}</div>
      ) : (
        <div className="vx-card" style={{ padding: 0, overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 720 }}>
            <thead>
              <tr>{["Empresa", "E-mail do dono", "WhatsApp", "Plano", "Onboarding", "Campanhas ativas", "Cadastro"].map((h) => (
                <th key={h} style={{ textAlign: "left", padding: "10px 14px", fontSize: 11, letterSpacing: ".06em", textTransform: "uppercase", color: "var(--muted)", borderBottom: "1px solid var(--border)" }}>{h}</th>
              ))}</tr>
            </thead>
            <tbody>
              {filtradas.map((e) => (
                <tr key={e.id}>
                  <td style={celula}><b>{e.nome}</b></td>
                  <td style={celula}>{e.email || "—"}</td>
                  <td style={celula}>{e.whatsapp || "—"}</td>
                  <td style={celula}>{e.plano ? `${e.plano}${e.statusPlano ? ` · ${PLANO_STATUS[e.statusPlano] || e.statusPlano}` : ""}` : "—"}</td>
                  <td style={celula}>{e.onboardingConcluidoEm ? `concluído ${data(e.onboardingConcluidoEm)}` : e.temOnboarding ? "em andamento" : "—"}</td>
                  <td style={{ ...celula, fontVariantNumeric: "tabular-nums" }}>{e.campanhasAtivas}</td>
                  <td style={{ ...celula, whiteSpace: "nowrap" }}>{data(e.criadoEm)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
const celula = { padding: "10px 14px", borderBottom: "1px solid var(--border)", verticalAlign: "top" };
