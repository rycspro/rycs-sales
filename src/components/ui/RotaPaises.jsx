import { ArrowRight } from "lucide-react";
import { bandeiraPais, paisPorCode } from "../../../shared/paises.js";
import { rotaPaises } from "../../../shared/oportunidades.js";

// Selo da campanha: bandeira(s) do país dos profissionais → bandeira(s) do país
// para onde eles vendem. Mostra até 3 de cada lado e "+N" no resto.
const nome = (c) => (c === "MUNDO" ? "Qualquer país" : paisPorCode(c)?.nome || c);
const bandeira = (c) => (c === "MUNDO" ? "🌐" : bandeiraPais(c));

function Bandeiras({ codigos }) {
  const vis = codigos.slice(0, 3);
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
      {vis.map((c) => <span key={c} title={nome(c)} style={{ fontSize: 15, lineHeight: 1 }}>{bandeira(c)}</span>)}
      {codigos.length > 3 && <span style={{ fontSize: 11, fontWeight: 600, color: "var(--muted)", marginLeft: 2 }}>+{codigos.length - 3}</span>}
    </span>
  );
}

export default function RotaPaises({ campanha, paisEmpresa, style }) {
  const { de, para } = rotaPaises(campanha, paisEmpresa);
  const rotulo = `Profissionais de ${de.map(nome).join(", ")}, vendendo para ${para.map(nome).join(", ")}`;
  return (
    <span className="vx-chip" role="img" aria-label={rotulo} title={rotulo}
      style={{ fontSize: 11, display: "inline-flex", alignItems: "center", gap: 6, ...style }}>
      <Bandeiras codigos={de} />
      <ArrowRight size={12} aria-hidden="true" style={{ color: "var(--muted)" }} />
      <Bandeiras codigos={para} />
    </span>
  );
}
