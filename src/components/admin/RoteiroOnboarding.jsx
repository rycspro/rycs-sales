import { useEffect, useId, useMemo, useState } from "react";
import { Copy, Check, ExternalLink, RotateCcw } from "lucide-react";
import { api } from "../../lib/api.js";
import { PLANOS, ORDEM_PLANOS, CICLOS, valorCobradoNoCiclo, mesesDoCiclo, descontoDoCiclo } from "../../../shared/planos.js";
import { SECOES, PERGUNTAS } from "./roteiroOnboardingConteudo.jsx";

// Admin › Roteiro de onboarding: o passo a passo que a CS segue na call com a
// empresa cliente. O checklist fica salvo neste navegador (é o caderno da CS,
// não um dado do cliente); "Novo cliente" limpa tudo para a próxima call.

const CHAVE = "rycs-roteiro-cs-v1";
const CICLO_ROTULO = { MENSAL: "Mensal", SEMESTRAL: "Semestral", ANUAL: "Anual" };
const brl = (n) => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const numero = (v) => {
  let t = String(v ?? "").replace(/[^\d,.-]/g, "");
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  const n = parseFloat(t);
  return Number.isFinite(n) ? n : 0;
};
const ler = () => { try { return JSON.parse(localStorage.getItem(CHAVE) || "{}") || {}; } catch { return {}; } };

const CSS = `
.rcs{display:grid;grid-template-columns:220px minmax(0,1fr);gap:28px;align-items:start}
@media (max-width:900px){.rcs{grid-template-columns:minmax(0,1fr)}}
.rcs-trilho{position:sticky;top:12px;display:flex;flex-direction:column;gap:12px}
@media (max-width:900px){.rcs-trilho{position:static}}
.rcs-passos{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:2px}
.rcs-passos button{width:100%;display:grid;grid-template-columns:62px 1fr auto;gap:6px;align-items:center;text-align:left;background:none;border:0;border-radius:var(--radius-sm);padding:8px;min-height:44px;cursor:pointer;color:var(--ink-2);font:inherit;font-size:13px}
.rcs-passos button:hover{background:var(--surface-2)}
.rcs-passos .q{font-size:11.5px;color:var(--muted)}
.rcs-passos .n{font-size:11.5px;color:var(--muted);font-variant-numeric:tabular-nums}
.rcs-passos .ok .n{color:var(--green-700);font-weight:600}
@media (max-width:900px){.rcs-passos{flex-direction:row;overflow-x:auto}.rcs-passos button{grid-template-columns:auto;white-space:nowrap;border:1px solid var(--border)}.rcs-passos .q,.rcs-passos .n{display:none}}
.rcs-barra{height:6px;border-radius:99px;background:var(--surface-2);overflow:hidden}
.rcs-barra i{display:block;height:100%;background:var(--brand);transition:width .25s}
.rcs-conteudo{display:flex;flex-direction:column;gap:40px;min-width:0}
.rcs-secao{display:flex;flex-direction:column;gap:14px;scroll-margin-top:16px}
.rcs-eyebrow{font-size:11.5px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--brand)}
.rcs-grade{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
@media (max-width:1100px){.rcs-grade{grid-template-columns:minmax(0,1fr)}}
.rcs-mod{padding:16px;display:flex;flex-direction:column;gap:9px;min-width:0}
.rcs-mod.largo{grid-column:1/-1}
.rcs-checks{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:1px}
.rcs-checks label{display:grid;grid-template-columns:20px 1fr;gap:9px;align-items:start;padding:6px 8px;margin:0 -8px;border-radius:var(--radius-sm);cursor:pointer;font-size:13.5px;line-height:1.5;min-height:44px}
.rcs-checks label:hover{background:var(--surface-2)}
.rcs-checks input{width:17px;height:17px;margin-top:2px;accent-color:var(--brand)}
.rcs-checks input:checked+span{color:var(--muted);text-decoration:line-through}
.rcs-fala{border-left:3px solid var(--brand);background:var(--brand-50);padding:10px 14px;border-radius:0 var(--radius-sm) var(--radius-sm) 0;font-size:13.5px;line-height:1.55}
.rcs-dica{background:var(--green-50);border:1px solid var(--green-100);border-radius:var(--radius-sm);padding:9px 12px;font-size:12.5px;line-height:1.5}
.rcs-tabela{width:100%;border-collapse:collapse;font-size:13px;min-width:560px}
.rcs-tabela th,.rcs-tabela td{text-align:left;padding:9px 12px;border-bottom:1px solid var(--border)}
.rcs-tabela th{font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);font-weight:600}
.rcs-tabela td.n{font-variant-numeric:tabular-nums;white-space:nowrap}
`;

// telasAdmin: null = abre todas as telas do admin; lista = só essas.
function LinkTela({ link, telasAdmin }) {
  const [copiado, setCopiado] = useState(false);
  const caminho = link.caminhoUrl || `/?aba=${link.aba}`;
  // Sem acesso àquela tela do admin: fica com quem tem.
  if (link.alvo === "admin" && telasAdmin && !telasAdmin.includes(link.aba)) {
    return <span className="vx-chip" title="Tela do admin: peça a quem tem acesso de admin">{link.rotulo} (admin)</span>;
  }
  if (link.alvo === "admin") {
    return (
      <a className="vx-btn vx-btn-sm vx-btn-primary" href={caminho} target="_blank" rel="noopener noreferrer" style={{ minHeight: 40, gap: 6 }}>
        {link.rotulo} <ExternalLink size={13} aria-hidden="true" />
      </a>
    );
  }
  // Link da tela do cliente: a CS manda para ele abrir na conta da empresa.
  const url = `${window.location.origin}${caminho}`;
  const copiar = async () => {
    try { await navigator.clipboard.writeText(url); setCopiado(true); setTimeout(() => setCopiado(false), 1500); } catch { /* sem permissão de cópia */ }
  };
  return (
    <button type="button" className="vx-btn vx-btn-sm" onClick={copiar} style={{ minHeight: 40, gap: 6 }}
      title={`Copiar link para o cliente: ${url}`} aria-label={`Copiar link da tela ${link.rotulo} para o cliente`}>
      {copiado ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />} {copiado ? "Link copiado" : link.rotulo}
    </button>
  );
}

function Modulo({ m, marcados, marcar, telasAdmin }) {
  return (
    <div className={`vx-card rcs-mod${m.largo ? " largo" : ""}`}>
      <div>
        <div style={{ fontWeight: 650, fontSize: 15 }}>{m.titulo}</div>
        {m.caminho && <div className="vx-mut" style={{ fontSize: 12 }}>{m.caminho}</div>}
      </div>
      {m.links?.length > 0 && <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{m.links.map((l) => <LinkTela key={l.rotulo + l.alvo} link={l} telasAdmin={telasAdmin} />)}</div>}
      {m.texto && <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55, color: "var(--ink-2)" }}>{m.texto}</p>}
      {m.lista && <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, lineHeight: 1.55, color: "var(--ink-2)", display: "flex", flexDirection: "column", gap: 3 }}>{m.lista.map((t) => <li key={t}>{t}</li>)}</ul>}
      {m.checks?.length > 0 && (
        <ul className="rcs-checks">
          {m.checks.map(([id, texto]) => (
            <li key={id}><label htmlFor={`rcs-${id}`}>
              <input id={`rcs-${id}`} type="checkbox" checked={!!marcados[id]} onChange={(e) => marcar(id, e.target.checked)} />
              <span>{texto}</span>
            </label></li>
          ))}
        </ul>
      )}
      {m.dica && <div className="rcs-dica">{m.dica}</div>}
      {m.aviso && <div className="vx-notice vx-notice-amber">{m.aviso}</div>}
    </div>
  );
}

function Pagamento({ estado, mudar }) {
  const id = useId();
  const planosVenda = ORDEM_PLANOS.filter((k) => PLANOS[k]?.preco > 0);
  const plano = planosVenda.includes(estado.plano) ? estado.plano : "starter";
  const ciclo = CICLOS[estado.ciclo] ? estado.ciclo : CICLOS.SEMESTRAL;
  const tabela = valorCobradoNoCiclo(plano, ciclo);
  const total = estado.total != null && estado.total !== "" ? numero(estado.total) : tabela;
  const restante = Math.max(0, Math.round((total - numero(estado.pago)) * 100) / 100);
  return (
    <div className="vx-card rcs-mod largo">
      <div style={{ fontWeight: 650, fontSize: 15 }}>Calculadora do restante</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 12, alignItems: "end" }}>
        <div>
          <label className="vx-label" htmlFor={`${id}-plano`}>Plano</label>
          <select id={`${id}-plano`} className="vx-input" value={plano} onChange={(e) => mudar({ plano: e.target.value, total: "" })} style={{ minHeight: 44 }}>
            {planosVenda.map((k) => <option key={k} value={k}>{PLANOS[k].nome}</option>)}
          </select>
        </div>
        <div>
          <label className="vx-label" htmlFor={`${id}-ciclo`}>Ciclo</label>
          <select id={`${id}-ciclo`} className="vx-input" value={ciclo} onChange={(e) => mudar({ ciclo: e.target.value, total: "" })} style={{ minHeight: 44 }}>
            {Object.values(CICLOS).map((c) => <option key={c} value={c}>{CICLO_ROTULO[c]}</option>)}
          </select>
        </div>
        <div>
          <label className="vx-label" htmlFor={`${id}-total`}>Total combinado (R$)</label>
          <input id={`${id}-total`} className="vx-input" inputMode="decimal" value={estado.total ?? ""} placeholder={String(tabela).replace(".", ",")}
            onChange={(e) => mudar({ total: e.target.value })} style={{ minHeight: 44 }} />
        </div>
        <div>
          <label className="vx-label" htmlFor={`${id}-pago`}>Já pago (R$)</label>
          <input id={`${id}-pago`} className="vx-input" inputMode="decimal" value={estado.pago ?? ""} placeholder="0,00"
            onChange={(e) => mudar({ pago: e.target.value })} style={{ minHeight: 44 }} />
        </div>
        <div aria-live="polite" style={{ background: "var(--brand-50)", borderRadius: "var(--radius-sm)", padding: "8px 12px", minHeight: 44 }}>
          <div className="vx-mut" style={{ fontSize: 11.5 }}>Restante a pagar</div>
          <div className="vx-disp" style={{ fontSize: 20, fontVariantNumeric: "tabular-nums" }}>{brl(restante)}</div>
        </div>
      </div>
      <p className="vx-mut" style={{ margin: 0, fontSize: 12.5 }}>
        Tabela: {PLANOS[plano].nome} {brl(PLANOS[plano].preco)}/mês
        {descontoDoCiclo(ciclo) ? ` com ${Math.round(descontoDoCiclo(ciclo) * 100)}% de desconto no ${CICLO_ROTULO[ciclo].toLowerCase()}` : ""}
        {mesesDoCiclo(ciclo) > 1 ? ` × ${mesesDoCiclo(ciclo)} meses` : ""} = {brl(tabela)}. Se foi combinado outro valor, preencha o total.
      </p>
      <div style={{ overflowX: "auto" }}>
        <table className="rcs-tabela">
          <thead><tr><th>Plano</th><th>Mensal</th><th>Campanhas ativas</th><th>Profissionais</th><th>Taxa por movimentação</th></tr></thead>
          <tbody>
            {planosVenda.map((k) => {
              const p = PLANOS[k];
              const lim = (v) => (v === Infinity ? "Sem limite" : v);
              return (
                <tr key={k}>
                  <td>{p.nome}</td><td className="n">{brl(p.preco)}</td>
                  <td className="n">{lim(p.limites?.campanhasAtivas)}</td><td className="n">{lim(p.limites?.vendedores)}</td>
                  <td className="n">{Math.round((p.takeRate || 0) * 100)}%</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// Quem vê: admin (tudo), equipe RYCS no admin (papel "cs": abre também os
// Links de onboarding) e colaboradora interna no painel de profissional.
// No painel do profissional, só colaboradora ativa em Admin › Colaboradores vê.
const TELAS_ADMIN_DA_EQUIPE = ["onboarding"];

export default function RoteiroOnboarding({ db, admin, acesso }) {
  const nivel = acesso || (admin === false ? "colaborador" : "admin");
  const [liberado, setLiberado] = useState(nivel === "colaborador" ? null : true);
  useEffect(() => {
    if (nivel !== "colaborador") return;
    api("/colaborador/eu").then((r) => setLiberado(!!r?.colaborador));
  }, [nivel]);
  if (liberado === null) return <div className="vx-fade" style={{ padding: 40, textAlign: "center" }}><div className="vx-spinner" /></div>;
  if (!liberado) return <div className="vx-card" style={{ padding: 20 }}>O roteiro de onboarding é só para a equipe da RYCS.</div>;
  const telasAdmin = nivel === "admin" ? null : nivel === "equipe" ? TELAS_ADMIN_DA_EQUIPE : [];
  return <Roteiro db={db} admin={nivel === "admin"} telasAdmin={telasAdmin} />;
}

function Roteiro({ db, admin, telasAdmin }) {
  const id = useId();
  const [estado, setEstado] = useState(ler);
  const [limpar, setLimpar] = useState(false);
  useEffect(() => { try { localStorage.setItem(CHAVE, JSON.stringify(estado)); } catch { /* armazenamento bloqueado */ } }, [estado]);
  useEffect(() => { if (!limpar) return undefined; const t = setTimeout(() => setLimpar(false), 4000); return () => clearTimeout(t); }, [limpar]);

  const marcados = estado.c || {};
  const mudar = (parcial) => setEstado((e) => ({ ...e, ...parcial }));
  const marcar = (chave, v) => setEstado((e) => ({ ...e, c: { ...(e.c || {}), [chave]: v } }));
  const idsDe = (s) => s.modulos.flatMap((m) => (m.checks || []).map(([k]) => k));
  const todos = useMemo(() => SECOES.flatMap(idsDe), []);
  const feitos = todos.filter((k) => marcados[k]).length;
  const pct = todos.length ? Math.round((feitos / todos.length) * 100) : 0;
  const empresas = (db?.companies || []).map((c) => c.nome).filter(Boolean);

  const novoCliente = () => {
    if (!limpar) { setLimpar(true); return; }
    setEstado({}); setLimpar(false);
  };
  const ir = (secao) => document.getElementById(`rcs-${secao}`)?.scrollIntoView({ behavior: "smooth", block: "start" });

  return (
    <div className="vx-fade">
      <style>{CSS}</style>
      <div className="vx-disp" style={{ fontSize: 22, marginBottom: 6 }}>Roteiro de onboarding</div>
      <p className="vx-mut" style={{ fontSize: 13, marginTop: 0, marginBottom: 18, lineHeight: 1.6, maxWidth: 760 }}>
        Passo a passo da call com a empresa cliente, de cerca de 85 minutos. {telasAdmin === null || telasAdmin.length ? "Botão azul abre a tela no painel; os outros" : "Os"} botões de tela copiam o link
        para o cliente abrir na conta dele. O checklist fica salvo neste navegador.
      </p>

      <div className="rcs">
        <nav className="rcs-trilho" aria-label="Etapas da call">
          <div className="vx-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <span className="vx-mut" style={{ fontSize: 12 }}>Progresso</span>
              <span className="vx-disp" style={{ fontSize: 20, fontVariantNumeric: "tabular-nums" }}>{pct}%</span>
            </div>
            <div className="rcs-barra"><i style={{ width: `${pct}%` }} /></div>
            <div>
              <label className="vx-label" htmlFor={`${id}-cliente`}>Cliente desta call</label>
              <input id={`${id}-cliente`} className="vx-input" list={`${id}-empresas`} value={estado.cliente || ""} placeholder="Nome da empresa"
                onChange={(e) => mudar({ cliente: e.target.value })} style={{ minHeight: 44 }} />
              <datalist id={`${id}-empresas`}>{empresas.map((n) => <option key={n} value={n} />)}</datalist>
            </div>
            <button type="button" className={`vx-btn vx-btn-sm${limpar ? " vx-btn-danger" : ""}`} onClick={novoCliente} style={{ minHeight: 44, gap: 6 }}>
              <RotateCcw size={13} aria-hidden="true" /> {limpar ? "Clique de novo para limpar" : "Novo cliente"}
            </button>
          </div>
          <ol className="rcs-passos">
            {SECOES.map((s) => {
              const ids = idsDe(s);
              const d = ids.filter((k) => marcados[k]).length;
              return (
                <li key={s.id} className={ids.length && d === ids.length ? "ok" : ""}>
                  <button type="button" onClick={() => ir(s.id)}>
                    <span className="q">{s.quando}</span><span>{s.titulo}</span><span className="n">{ids.length ? `${d}/${ids.length}` : ""}</span>
                  </button>
                </li>
              );
            })}
            <li><button type="button" onClick={() => ir("perguntas")}><span className="q">apoio</span><span>Perguntas comuns</span><span className="n" /></button></li>
          </ol>
        </nav>

        <div className="rcs-conteudo">
          {SECOES.map((s) => (
            <section key={s.id} id={`rcs-${s.id}`} className="rcs-secao" aria-labelledby={`rcs-t-${s.id}`}>
              <div>
                <div className="rcs-eyebrow">{s.quando}</div>
                <h2 id={`rcs-t-${s.id}`} className="vx-disp" style={{ fontSize: 20, margin: "2px 0 0" }}>{s.titulo}</h2>
                {s.apoio && <p className="vx-mut" style={{ margin: "4px 0 0", fontSize: 13, maxWidth: 720 }}>{s.apoio}</p>}
              </div>
              {s.fala && <div className="rcs-fala"><b style={{ display: "block", fontSize: 11, letterSpacing: ".08em", textTransform: "uppercase", color: "var(--brand)" }}>Fale assim</b>{s.fala}</div>}
              {s.especial === "pagamento" && <Pagamento estado={estado} mudar={mudar} />}
              <div className="rcs-grade">
                {s.modulos.map((m) => <Modulo key={m.titulo} m={m} marcados={marcados} marcar={marcar} telasAdmin={telasAdmin} />)}
              </div>
            </section>
          ))}

          <section id="rcs-perguntas" className="rcs-secao" aria-labelledby="rcs-t-perguntas">
            <div>
              <div className="rcs-eyebrow">apoio</div>
              <h2 id="rcs-t-perguntas" className="vx-disp" style={{ fontSize: 20, margin: "2px 0 0" }}>Perguntas comuns do cliente</h2>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {PERGUNTAS.map(([p, r]) => (
                <details key={p} className="vx-card" style={{ padding: "0 16px" }}>
                  <summary style={{ cursor: "pointer", padding: "13px 0", fontWeight: 600, fontSize: 14, minHeight: 44 }}>{p}</summary>
                  <p style={{ margin: "0 0 13px", fontSize: 13.5, lineHeight: 1.55, color: "var(--ink-2)" }}>{r}</p>
                </details>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
