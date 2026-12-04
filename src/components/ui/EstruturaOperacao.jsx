import { ArrowRight, Handshake, MapPin, PhoneCall, Search, Sprout, Users } from "lucide-react";
import { FUNCOES } from "../../../shared/funcoes.js";
import { RESPONSABILIDADE_FUNCAO } from "../../../shared/operacaoCampanha.js";

export const ICONE_FUNCAO = { sdr: PhoneCall, bdr: Search, closer: Handshake, pap: MapPin, "sem-exp": Sprout };

// Há transferência de oportunidades entre as duas funções? (vínculo real)
const ligadas = (vinculos = [], a, b) => vinculos.some((v) =>
  (v.campanhaOrigemId === a && v.campanhaDestinoId === b) || (v.campanhaOrigemId === b && v.campanhaDestinoId === a));

// Funções da operação em mini cards; seta só onde há vínculo de transferência.
// `rodape(m)` acrescenta uma linha por função (ex.: vagas preenchidas).
export default function EstruturaOperacao({ membros = [], vinculos = [], compacto = false, rodape }) {
  return (
    <div role="list" aria-label="Funções da operação" style={{ display: "flex", alignItems: "stretch", gap: 6, flexWrap: "wrap" }}>
      {membros.map((m, i) => {
        const Icone = ICONE_FUNCAO[m.funcao] || Users;
        const seta = i < membros.length - 1 && ligadas(vinculos, m.id, membros[i + 1].id);
        const extra = rodape?.(m);
        return (
          <div key={m.id} style={{ display: "flex", alignItems: "center", gap: 6, flex: compacto ? "1 1 110px" : "0 1 auto", minWidth: 0 }}>
            <div role="listitem" style={{ flex: 1, minWidth: 0, display: "flex", gap: 8, alignItems: "center", padding: "8px 10px", borderRadius: 10, background: "var(--surface-2)", border: "1px solid var(--border)" }}>
              <span aria-hidden="true" style={{ width: 28, height: 28, borderRadius: 8, background: "var(--brand-50)", color: "var(--brand)", display: "grid", placeItems: "center", flexShrink: 0 }}><Icone size={14} /></span>
              <span style={{ minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 12.5, fontWeight: 700, color: "var(--ink)" }}>{FUNCOES[m.funcao]?.nome || m.funcao}</span>
                <span style={{ display: "block", fontSize: 11, color: "var(--muted)", lineHeight: 1.3 }}>{RESPONSABILIDADE_FUNCAO[m.funcao] || FUNCOES[m.funcao]?.descricao || ""}</span>
                {extra && <span style={{ display: "block", fontSize: 10.5, color: "var(--ink-2, var(--muted))", fontWeight: 600, marginTop: 2 }}>{extra}</span>}
              </span>
            </div>
            {seta && <ArrowRight size={14} color="var(--muted)" aria-label="transfere oportunidades para" style={{ flexShrink: 0 }} />}
          </div>
        );
      })}
    </div>
  );
}
