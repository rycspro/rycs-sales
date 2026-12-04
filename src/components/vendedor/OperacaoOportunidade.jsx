// Operação em equipe no lado do profissional: um card por operação (todas as
// funções juntas), seleção da função e página de candidatura à equipe.
// Cada função continua sendo a campanha dela; a candidatura vai para a
// campanha da função escolhida, dentro da mesma operação.
import { useState } from "react";
import { ArrowLeft, Bookmark, CheckCircle2, ChevronRight, Clock, Eye, Globe2, Laptop, Lock, Users, UsersRound } from "lucide-react";
import { money } from "../../lib/utils.js";
import { ACOES, ORDEM_ACOES } from "../../lib/constants.js";
import { FUNCOES } from "../../../shared/funcoes.js";
import { rotuloSegmentoEmpresa } from "../../../shared/segmentos.js";
import { MODELOS_TRABALHO, NIVEIS_EXPERIENCIA, rotuloMercado } from "../../../shared/campaignEngine.js";
import { RESPONSABILIDADE_FUNCAO, STATUS_EQUIPE, ehDaOperacao, tituloBaseOperacao } from "../../../shared/operacaoCampanha.js";
import EstruturaOperacao from "../ui/EstruturaOperacao.jsx";

const parseObj = (v) => { if (v && typeof v === "object") return v; try { return JSON.parse(v || "{}"); } catch { return {}; } };
const maxTarefa = (c) => { const vs = Object.values(parseObj(c.tarefas)).map(Number).filter((n) => n > 0); return vs.length ? Math.max(...vs) : 0; };
const nomeFuncao = (f) => FUNCOES[f]?.nome || String(f || "").toUpperCase();
const NIVEL = Object.fromEntries(NIVEIS_EXPERIENCIA.map((n) => [n.id, n.label]));

// Agrupa itens { c, emp, cls }: funções da mesma operação viram um item só.
export function agruparOportunidades(lista = []) {
  const grupos = new Map();
  const out = [];
  for (const x of lista) {
    if (!ehDaOperacao(x.c)) { out.push(x); continue; }
    let g = grupos.get(x.c.operacaoId);
    if (!g) { g = { op: true, operacaoId: x.c.operacaoId, membros: [], emp: x.emp, cls: x.cls }; grupos.set(x.c.operacaoId, g); out.push(g); }
    g.membros.push(x);
  }
  return out.map((g) => {
    if (!g.op) return g;
    if (g.membros.length < 2) return g.membros[0];
    g.membros.sort((a, b) => (Number(a.c.ordemOperacao) || 0) - (Number(b.c.ordemOperacao) || 0));
    return { ...g, c: g.membros[0].c, key: `op:${g.operacaoId}` };
  });
}

// Candidatura do profissional em alguma função da operação.
export const minhaNaOperacao = (g) => {
  for (const { c } of g.membros) {
    const a = (c.candidaturas || []).find((x) => ["pendente", "aprovado"].includes(x.status));
    if (a) return { c, status: a.status };
  }
  return null;
};

function vagaDaFuncao(c) {
  const e = c._equipe || {};
  const vagas = Number(e.vagas ?? c.vagas) || 0;
  if (e.soInterno || c.origemProfissionais === "interno") return { aberta: false, texto: "Equipe interna da empresa" };
  if (c.status !== "ativa") return { aberta: false, texto: "Função pausada" };
  if (c.candidaturasAbertas === false) return { aberta: false, texto: "Candidaturas encerradas" };
  const aprovados = Number(e.aprovados) || 0;
  const livres = e.vagasDisponiveis ?? Math.max(0, vagas - aprovados);
  if (vagas > 0 && livres <= 0) return { aberta: false, texto: "Vagas preenchidas" };
  return { aberta: true, texto: vagas > 0 ? `${livres} de ${vagas} vaga${vagas > 1 ? "s" : ""} disponíve${livres === 1 ? "l" : "is"}` : "Vagas abertas" };
}

const rotuloVagas = (c) => {
  const e = c._equipe || {};
  if (e.soInterno) return "Equipe interna";
  const vagas = Number(e.vagas ?? c.vagas) || 0;
  const ocupados = (Number(e.aprovados) || 0) + (Number(e.internos) || 0);
  return vagas > 0 ? `${Math.min(ocupados, vagas)}/${vagas} preenchida${vagas > 1 ? "s" : ""}` : `${ocupados} na equipe`;
};

function descricaoGeral(g) {
  const funcoes = g.membros.map((m) => nomeFuncao(m.c.funcao));
  const produto = g.c.produto || g.emp?.produto;
  return `Equipe comercial com ${funcoes.join(" e ")} trabalhando juntos${produto ? ` em ${produto}` : ""}. Cada função tem atividades e remuneração próprias.`;
}

function StatusEquipe({ status }) {
  if (!status) return null;
  const cor = status === "aguardando_substituicao" ? "var(--amber, #b45309)" : status === "em_formacao" ? "var(--brand)" : "#16a34a";
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, color: cor }}>
      <UsersRound size={13} /> {STATUS_EQUIPE[status] || status}
    </span>
  );
}

// Cards selecionáveis das funções ("Em qual função você deseja participar?").
export function SelecaoFuncao({ g, escolhida, onEscolher, moeda, bloqueada }) {
  return (
    <div>
      <div style={{ fontSize: 13, fontWeight: 700, color: "var(--ink)", marginBottom: 8 }} id={`sel-${g.operacaoId}`}>Em qual função você deseja participar?</div>
      <div role="radiogroup" aria-labelledby={`sel-${g.operacaoId}`} style={{ display: "grid", gap: 8 }}>
        {g.membros.map(({ c }) => {
          const vaga = vagaDaFuncao(c);
          const on = escolhida === c.id;
          const max = maxTarefa(c);
          const desabilitada = bloqueada || !vaga.aberta;
          return (
            <button key={c.id} type="button" role="radio" aria-checked={on} disabled={desabilitada}
              onClick={(e) => { e.stopPropagation(); onEscolher(c.id); }}
              style={{
                textAlign: "left", font: "inherit", cursor: desabilitada ? "not-allowed" : "pointer", minHeight: 44,
                padding: "10px 12px", borderRadius: 10, display: "grid", gap: 3,
                border: `${on ? 2 : 1}px solid ${on ? "var(--brand)" : "var(--border)"}`,
                background: on ? "var(--brand-50)" : "var(--surface)", opacity: desabilitada && !on ? 0.6 : 1,
              }}>
              <span style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline" }}>
                <b style={{ fontSize: 13.5, color: "var(--ink)" }}>{nomeFuncao(c.funcao)}</b>
                <span style={{ fontSize: 11.5, fontWeight: 600, color: vaga.aberta ? "var(--brand)" : "var(--muted)", display: "inline-flex", alignItems: "center", gap: 4 }}>
                  {!vaga.aberta && <Lock size={11} />}{vaga.texto}
                </span>
              </span>
              <span style={{ fontSize: 12, color: "var(--muted)" }}>{RESPONSABILIDADE_FUNCAO[c.funcao] || ""}{c.nivelExperiencia && c.nivelExperiencia !== "indiferente" ? ` · Nível ${NIVEL[c.nivelExperiencia] || c.nivelExperiencia}` : " · Qualquer nível"}</span>
              <span style={{ fontSize: 12.5, fontWeight: 700, color: "#2563EB" }}>{max > 0 ? `Até ${money(max, moeda)} por tarefa` : "Remuneração a combinar"}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function rotuloBotao(minha, escolhida, g) {
  if (minha?.status === "aprovado") return { texto: `Acessar campanha como ${nomeFuncao(minha.c.funcao)}`, Icon: CheckCircle2, ok: true };
  if (minha?.status === "pendente") return { texto: `Candidatura em análise como ${nomeFuncao(minha.c.funcao)}`, Icon: Clock, desab: true };
  const c = g.membros.find((m) => m.c.id === escolhida)?.c;
  if (!g.membros.some((m) => vagaDaFuncao(m.c).aberta)) return { texto: "Equipe sem vagas abertas", desab: true };
  if (!c) return { texto: "Escolha uma função", desab: true };
  return { texto: `Candidatar-se à equipe como ${nomeFuncao(c.funcao)}` };
}

const primeiraLivre = (g) => g.membros.find((m) => vagaDaFuncao(m.c).aberta)?.c.id || null;

export function OperacaoOportunidadeCard({ g, onAbrir, salva, onSalvar }) {
  const { c, emp } = g;
  const minha = minhaNaOperacao(g);
  const [escolhida, setEscolhida] = useState(() => minha?.c.id || primeiraLivre(g));
  const seg = rotuloSegmentoEmpresa(emp);
  const mercado = rotuloMercado(c.mercado, emp.pais);
  const status = c._operacao?.status;
  const btn = rotuloBotao(minha, escolhida, g);
  const vinculos = c._operacao?.vinculos || [];

  return (
    <div className="vx-card" style={{ padding: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
      <div style={{ padding: "16px 16px 0", display: "flex", gap: 12, alignItems: "flex-start" }}>
        {emp.logo
          ? <img src={emp.logo} alt="" style={{ width: 42, height: 42, borderRadius: 10, objectFit: "contain", flexShrink: 0, background: "var(--surface-2)" }} />
          : <div style={{ width: 42, height: 42, borderRadius: 10, flexShrink: 0, background: emp.cor || "var(--brand)", display: "grid", placeItems: "center", color: "#fff", fontSize: 13, fontWeight: 700 }}>{String(emp.nome || "?").slice(0, 2).toUpperCase()}</div>}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: "var(--ink)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{emp.nome}</div>
          <div style={{ fontSize: 12, color: "#318CE7", fontWeight: 600, marginTop: 2 }}>{seg || "Segmento não informado"}</div>
        </div>
        <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
          <button type="button" aria-label="Ver detalhes da operação" onClick={() => onAbrir(g, escolhida)}
            style={{ width: 36, height: 36, border: "none", background: "transparent", color: "var(--muted)", cursor: "pointer", display: "grid", placeItems: "center", borderRadius: 6 }}>
            <Eye size={16} />
          </button>
          <button type="button" aria-label={salva ? "Remover dos salvos" : "Salvar oportunidade"} onClick={() => onSalvar?.(c.id)}
            style={{ width: 36, height: 36, border: "none", background: "transparent", cursor: "pointer", display: "grid", placeItems: "center", borderRadius: 6, color: salva ? "#318CE7" : "var(--muted)" }}>
            <Bookmark size={16} fill={salva ? "#318CE7" : "none"} />
          </button>
        </div>
      </div>

      <div style={{ padding: "12px 16px 0" }}>
        <div style={{ fontSize: 15, fontWeight: 700, color: "var(--ink)", lineHeight: 1.35 }}>{tituloBaseOperacao(c.titulo) || "Operação"}</div>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5, fontWeight: 700, color: "var(--brand)", background: "var(--brand-50)", borderRadius: 999, padding: "2px 9px", marginTop: 6 }}>
          <Users size={12} /> Operação em equipe
        </div>
        <div style={{ fontSize: 13, color: "var(--ink-2, var(--muted))", lineHeight: 1.5, marginTop: 6 }}>{descricaoGeral(g)}</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
          {mercado && <span className="vx-chip" style={{ fontSize: 11 }}><Globe2 size={11} style={{ marginRight: 3, verticalAlign: -1 }} />{mercado}</span>}
          <span className="vx-chip" style={{ fontSize: 11 }}><Laptop size={11} style={{ marginRight: 3, verticalAlign: -1 }} />{MODELOS_TRABALHO[c.modeloTrabalho]?.nome || "Remoto"}</span>
        </div>
      </div>

      <div style={{ margin: "12px 16px 0", padding: 10, borderRadius: 12, border: "1px solid var(--border)" }}>
        <div className="vx-eyebrow" style={{ fontSize: 10, marginBottom: 8 }}>Estrutura da equipe</div>
        <EstruturaOperacao membros={g.membros.map((m) => m.c)} vinculos={vinculos} compacto rodape={rotuloVagas} />
        <div style={{ marginTop: 8 }}><StatusEquipe status={status} /></div>
      </div>

      <div style={{ padding: "12px 16px 0" }}>
        <SelecaoFuncao g={g} escolhida={minha?.c.id || escolhida} onEscolher={setEscolhida} moeda={emp.moeda} bloqueada={!!minha} />
      </div>

      <div style={{ flex: 1 }} />
      <div style={{ padding: "14px 16px 16px" }}>
        <button type="button" disabled={btn.desab} onClick={() => onAbrir(g, minha?.c.id || escolhida)}
          className={btn.ok || !btn.desab ? "vx-btn vx-btn-primary" : "vx-btn"}
          style={{ width: "100%", justifyContent: "center", minHeight: 44, fontSize: 13.5, fontWeight: 600, ...(btn.ok ? { background: "#22c55e", borderColor: "#22c55e" } : {}) }}>
          {btn.Icon && <btn.Icon size={14} />} {btn.texto} {btn.ok && <ChevronRight size={14} />}
        </button>
      </div>
    </div>
  );
}

// Página da operação: candidatura à equipe na função escolhida.
export function DetalheOperacao({ g, inicial, candidatar, candidatando, abrirCampanha, onVoltar }) {
  const { c, emp } = g;
  const minha = minhaNaOperacao(g);
  const [escolhida, setEscolhida] = useState(() => minha?.c.id || (inicial && vagaDaFuncao(g.membros.find((m) => m.c.id === inicial)?.c || {}).aberta ? inicial : primeiraLivre(g)));
  const [mensagem, setMensagem] = useState("");
  const sel = g.membros.find((m) => m.c.id === (minha?.c.id || escolhida))?.c;
  const btn = rotuloBotao(minha, escolhida, g);
  const tarefas = parseObj(sel?.tarefas);
  const acoes = ORDEM_ACOES.filter((k) => Number(tarefas[k]) > 0);
  const mercado = rotuloMercado(c.mercado, emp.pais);

  return (
    <div className="vx-fade" style={{ maxWidth: 720, margin: "0 auto" }}>
      <button type="button" className="vx-btn vx-btn-sm" onClick={onVoltar} style={{ marginBottom: 14 }}><ArrowLeft size={14} /> Voltar</button>
      <div className="vx-card" style={{ padding: 22, display: "grid", gap: 16 }}>
        <div>
          <div className="vx-mut" style={{ fontSize: 13 }}>{emp.nome}</div>
          <h1 className="vx-disp" style={{ fontSize: 21, margin: "2px 0 6px" }}>{tituloBaseOperacao(c.titulo)}</h1>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <span className="vx-chip"><Users size={11} style={{ marginRight: 3, verticalAlign: -1 }} />Operação em equipe</span>
            {mercado && <span className="vx-chip">{mercado}</span>}
            <span className="vx-chip">{MODELOS_TRABALHO[c.modeloTrabalho]?.nome || "Remoto"}</span>
          </div>
          <p style={{ fontSize: 13.5, color: "var(--ink-2)", lineHeight: 1.6, margin: "10px 0 0" }}>{descricaoGeral(g)}</p>
        </div>

        <div>
          <div className="vx-eyebrow" style={{ marginBottom: 8 }}>Estrutura da equipe</div>
          <EstruturaOperacao membros={g.membros.map((m) => m.c)} vinculos={c._operacao?.vinculos || []} rodape={rotuloVagas} />
          <div style={{ marginTop: 8 }}><StatusEquipe status={c._operacao?.status} /></div>
          <p className="vx-mut" style={{ fontSize: 12, margin: "8px 0 0", lineHeight: 1.5 }}>
            As funções dependem umas das outras: as oportunidades passam de uma etapa para a seguinte com o histórico do lead. Cada profissional recebe pelas próprias entregas comprovadas.
          </p>
        </div>

        <SelecaoFuncao g={g} escolhida={minha?.c.id || escolhida} onEscolher={setEscolhida} moeda={emp.moeda} bloqueada={!!minha} />

        {sel && (
          <div className="vx-notice">
            <div className="vx-eyebrow" style={{ fontSize: 10 }}>Atividades e remuneração de {nomeFuncao(sel.funcao)}</div>
            {sel.descricao && <p style={{ fontSize: 13, margin: "6px 0 0", lineHeight: 1.55 }}>{sel.descricao}</p>}
            {acoes.length > 0
              ? <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>{acoes.map((k) => <span key={k} className="vx-chip vx-mono" style={{ fontSize: 11.5 }}>{ACOES[k]?.nome || k} <b style={{ color: "var(--brand)" }}>{money(tarefas[k], emp.moeda)}</b></span>)}</div>
              : <div className="vx-mut" style={{ fontSize: 12.5, marginTop: 6 }}>Remuneração a combinar com a empresa.</div>}
            {sel.requisitos && <p className="vx-mut" style={{ fontSize: 12.5, margin: "8px 0 0" }}>Requisitos: {sel.requisitos}</p>}
          </div>
        )}

        <div style={{ paddingTop: 14, borderTop: "1px solid var(--border)" }}>
          {minha?.status === "aprovado" ? (
            <button className="vx-btn vx-btn-primary" style={{ width: "100%", justifyContent: "center", minHeight: 44 }} onClick={() => abrirCampanha?.(minha.c)}>
              {btn.texto} <ChevronRight size={14} />
            </button>
          ) : (
            <>
              {!minha && !btn.desab && (
                <label style={{ display: "block", marginBottom: 10 }}>
                  <span className="vx-label">Mensagem para a empresa (opcional)</span>
                  <textarea className="vx-input" rows={3} maxLength={1000} value={mensagem} onChange={(e) => setMensagem(e.target.value)}
                    placeholder="Conte por que você é ideal para esta função na equipe." style={{ resize: "vertical", fontSize: 13 }} />
                </label>
              )}
              <button className="vx-btn vx-btn-primary" style={{ width: "100%", justifyContent: "center", minHeight: 44 }}
                disabled={btn.desab || candidatando} onClick={() => sel && candidatar(sel, mensagem)}>
                {candidatando ? "Enviando…" : btn.texto}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
