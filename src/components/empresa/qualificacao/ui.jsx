import { STATUS_FICHA } from "../../../../shared/qualificacaoFicha.js";

export function BarraProgresso({ valor, cor = "var(--brand)", rotulo }) {
  const v = Math.max(0, Math.min(100, Number(valor) || 0));
  return (
    <div role="progressbar" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100} aria-label={rotulo}
      style={{ height: 8, borderRadius: 4, background: "var(--surface-3)", flex: 1, minWidth: 60 }}>
      <div style={{ height: 8, borderRadius: 4, width: `${v}%`, background: cor, transition: "width 0.3s" }} />
    </div>
  );
}

export function ChipStatus({ status }) {
  const s = STATUS_FICHA[status] || STATUS_FICHA.nao_iniciado;
  return (
    <span className="vx-chip" style={{ gap: 6, whiteSpace: "nowrap" }}>
      <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 4, background: s.cor, flexShrink: 0 }} />
      {s.nome}
    </span>
  );
}
