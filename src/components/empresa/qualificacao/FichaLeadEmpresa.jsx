import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, FileText, Loader, MessageSquarePlus, ReceiptText, RefreshCw, ShieldCheck, X } from "lucide-react";
import { api, API_URL } from "../../../lib/api.js";
import { CATEGORIAS_QUALIFICACAO, STATUS_EVIDENCIA, STATUS_FICHA } from "../../../../shared/qualificacaoFicha.js";
import { BarraProgresso, ChipStatus } from "./ui.jsx";

const CATEGORIAS_ARQUIVO = new Set(["documentos", "fotos", "midias"]);
const COR_EVIDENCIA = { pendente: "var(--muted)", validado: "var(--green)", insuficiente: "var(--amber)", inconsistente: "var(--red)" };
const STATUS_REVISAO = [["qualificado", "Qualificado"], ["nao_qualificado", "Não qualificado"], ["pendente_analise", "Pendente de análise"]];
const EVENTOS = {
  qualificacao_revisao: "Revisão manual", qualificacao_complemento: "Complementação solicitada",
  qualificacao_analise: "Análise realizada", qualificacao_envio: "Ficha enviada",
};

const dataHora = (v) => (v ? new Date(v).toLocaleString("pt-BR") : "—");
const urlArquivo = (leadId, arquivoId) => `${API_URL}/api/leads/${leadId}/ficha/arquivos/${arquivoId}`;

function formatarValor(v) {
  if (v == null || v === "") return null;
  if (Array.isArray(v)) return v.length ? v.join(", ") : null;
  if (typeof v === "boolean") return v ? "Sim" : "Não";
  if (typeof v === "object") return Object.values(v).filter((x) => x != null && x !== "").join(" – ") || null;
  return String(v);
}

function Bloco({ titulo, children, acao }) {
  return (
    <section className="vx-card" style={{ padding: 14, marginBottom: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
        <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>{titulo}</h3>
        {acao}
      </div>
      {children}
    </section>
  );
}

function Arquivo({ leadId, arq, podeRevisar, validacao, onChange }) {
  const url = urlArquivo(leadId, arq.id);
  const imagem = String(arq.mimetype || "").startsWith("image/");
  const atual = validacao || { validacao: arq.validacao || "pendente", observacao: arq.observacao || "" };
  return (
    <div style={{ display: "flex", gap: 10, padding: 10, borderRadius: 8, background: "var(--surface-2)", flexWrap: "wrap", alignItems: "flex-start" }}>
      <a href={url} target="_blank" rel="noopener noreferrer" className="vx-btn vx-btn-ghost" style={{ padding: 0, width: 64, height: 64, overflow: "hidden", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}
        aria-label={`Abrir ${arq.nome} em nova aba`}>
        {imagem ? <img src={url} alt="" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <FileText size={22} aria-hidden="true" />}
      </a>
      <div style={{ flex: "1 1 160px", minWidth: 0 }}>
        <a href={url} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 600, fontSize: 12.5, wordBreak: "break-word", color: "var(--brand)", display: "inline-flex", alignItems: "center", gap: 4, minHeight: 24 }}>
          {arq.nome} <ExternalLink size={12} aria-hidden="true" />
        </a>
        <div className="vx-mut" style={{ fontSize: 11 }}>{arq.mimetype || "arquivo"} · {arq.tamanho ? `${Math.round(arq.tamanho / 1024)} KB` : ""} · {dataHora(arq.criadoEm)}</div>
        <div style={{ fontSize: 11.5, marginTop: 4 }}>
          Situação: <b style={{ color: COR_EVIDENCIA[arq.validacao || "pendente"] }}>{STATUS_EVIDENCIA[arq.validacao || "pendente"]?.nome}</b>
          {arq.observacao && <span className="vx-mut"> · {arq.observacao}</span>}
        </div>
      </div>
      {podeRevisar && (
        <div style={{ flex: "1 1 220px", display: "grid", gap: 6 }}>
          <label className="vx-label" htmlFor={`val-${arq.id}`} style={{ margin: 0 }}>Validação do arquivo</label>
          <select id={`val-${arq.id}`} className="vx-input" style={{ minHeight: 44 }} value={atual.validacao}
            onChange={(e) => onChange({ ...atual, validacao: e.target.value })}>
            {Object.values(STATUS_EVIDENCIA).map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
          </select>
          <label className="vx-label" htmlFor={`obs-${arq.id}`} style={{ margin: 0 }}>Observação</label>
          <input id={`obs-${arq.id}`} className="vx-input" style={{ minHeight: 44 }} maxLength={300} value={atual.observacao}
            onChange={(e) => onChange({ ...atual, observacao: e.target.value })} placeholder="Ex.: documento ilegível" />
        </div>
      )}
    </div>
  );
}

export default function FichaLeadEmpresa({ leadId, onClose, onAtualizado }) {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [validacoes, setValidacoes] = useState({});
  const [novoStatus, setNovoStatus] = useState("");
  const [justificativa, setJustificativa] = useState("");
  const [complemento, setComplemento] = useState("");
  const [ocupado, setOcupado] = useState("");
  const fecharRef = useRef(null);

  const carregar = async () => {
    const r = await api(`/leads/${leadId}/ficha`);
    if (!r || r.error) { setErro(r?.error || "Não foi possível carregar a ficha."); return; }
    setErro(""); setDados(r); setValidacoes({});
  };

  useEffect(() => { carregar(); }, [leadId]);
  useEffect(() => {
    fecharRef.current?.focus();
    const esc = (e) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, []);

  const lead = dados?.lead || {};
  const ficha = dados?.ficha || {};
  const analise = dados?.analise || ficha.analise || null;
  const requisitos = dados?.requisitos || [];
  const porCategoria = useMemo(() => CATEGORIAS_QUALIFICACAO
    .map((c) => ({ ...c, itens: requisitos.filter((r) => r.categoria === c.id) }))
    .filter((c) => c.itens.length), [requisitos]);

  const revisar = async () => {
    const lista = Object.entries(validacoes).map(([id, v]) => ({ id, validacao: v.validacao, observacao: v.observacao }));
    if (!novoStatus && !lista.length) { setAviso("Altere a validação de um arquivo ou escolha um novo status."); return; }
    if (novoStatus && !justificativa.trim()) { setAviso("Informe a justificativa para alterar o status."); return; }
    setOcupado("revisao"); setAviso("");
    const r = await api(`/leads/${leadId}/ficha/revisao`, { status: novoStatus || undefined, justificativa: justificativa.trim(), validacoes: lista });
    setOcupado("");
    if (!r || r.error) { setAviso(r?.error || "Não foi possível salvar a revisão."); return; }
    setNovoStatus(""); setJustificativa("");
    setAviso("Revisão registrada.");
    await carregar(); onAtualizado?.();
  };

  const reanalisar = async () => {
    setOcupado("reanalise"); setAviso("");
    const r = await api(`/leads/${leadId}/ficha/reanalisar`, {});
    setOcupado("");
    if (!r || r.error) { setAviso(r?.error || "Não foi possível reanalisar a ficha."); return; }
    setAviso("Ficha reanalisada.");
    await carregar(); onAtualizado?.();
  };

  const pedirComplemento = async () => {
    if (!complemento.trim()) { setAviso("Descreva o que precisa ser complementado."); return; }
    setOcupado("complemento"); setAviso("");
    const r = await api(`/leads/${leadId}/ficha/complemento`, { mensagem: complemento.trim() });
    setOcupado("");
    if (!r || r.error) { setAviso(r?.error || "Não foi possível enviar a solicitação."); return; }
    setComplemento(""); setAviso("Solicitação de complementação enviada ao profissional.");
    await carregar(); onAtualizado?.();
  };

  const dadosLead = [
    ["Empresa", lead.empresa], ["Telefone", lead.telefone], ["E-mail", lead.email],
    ["Origem", lead.origemLead || lead.origem], ["Profissional", lead.sellerNome], ["Cidade", lead.cidade],
  ].filter(([, v]) => v);
  const podeRevisar = !!dados?.podeRevisar;
  const tituloId = `ficha-titulo-${leadId}`;

  return (
    <div className="vx-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="vx-sheet" role="dialog" aria-modal="true" aria-labelledby={tituloId} style={{ maxWidth: 820 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, marginBottom: 12 }}>
          <div style={{ minWidth: 0 }}>
            <div className="vx-eyebrow">Ficha de qualificação</div>
            <h2 id={tituloId} className="vx-disp" style={{ margin: "4px 0", wordBreak: "break-word" }}>{lead.nome || (dados ? "Lead sem nome" : "Carregando...")}</h2>
            {dados && <ChipStatus status={dados.status} />}
          </div>
          <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
            <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }}
              onClick={() => { window.dispatchEvent(new CustomEvent("rycs:gerar-pedido", { detail: { leadId, nome: lead.nome || "" } })); onClose(); }}>
              <ReceiptText size={14} aria-hidden="true" /> Gerar pedido
            </button>
            <button ref={fecharRef} type="button" className="vx-btn vx-btn-ghost" style={{ minWidth: 44, minHeight: 44 }} onClick={onClose} aria-label="Fechar ficha">
              <X size={18} />
            </button>
          </div>
        </div>

        {erro && <div className="vx-notice" role="alert">{erro}</div>}
        {!dados && !erro && <div className="vx-mut" style={{ display: "flex", gap: 6, alignItems: "center" }}><Loader size={14} /> Carregando ficha...</div>}
        {aviso && <div className="vx-notice" role="status" style={{ marginBottom: 10 }}>{aviso}</div>}

        {dados && <>
          <Bloco titulo="Dados do lead">
            {dadosLead.length ? (
              <dl style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 8, margin: 0, fontSize: 12.5 }}>
                {dadosLead.map(([k, v]) => <div key={k}><dt className="vx-mut" style={{ fontSize: 11 }}>{k}</dt><dd style={{ margin: 0, fontWeight: 600, wordBreak: "break-word" }}>{v}</dd></div>)}
              </dl>
            ) : <div className="vx-mut" style={{ fontSize: 12.5 }}>Sem dados adicionais.</div>}
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10, fontSize: 12 }}>
              <span className="vx-mut">Preenchimento</span>
              <BarraProgresso valor={dados.progresso?.percentual} rotulo="Progresso do preenchimento da ficha" />
              <b className="vx-mono">{dados.progresso?.preenchidos ?? 0}/{dados.progresso?.total ?? 0}</b>
            </div>
            {dados.progresso?.obrigatoriosFaltando?.length > 0 && (
              <div className="vx-mut" style={{ fontSize: 11.5, marginTop: 6 }}>Obrigatórios faltando: {dados.progresso.obrigatoriosFaltando.map((o) => o.nome).join(", ")}</div>
            )}
          </Bloco>

          <Bloco titulo="Análise da IA" acao={podeRevisar && (
            <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} onClick={reanalisar} disabled={!!ocupado}>
              <RefreshCw size={14} /> {ocupado === "reanalise" ? "Reanalisando..." : "Reanalisar"}
            </button>
          )}>
            {!analise ? <div className="vx-mut" style={{ fontSize: 12.5 }}>A ficha ainda não foi analisada.</div> : (
              <div style={{ display: "grid", gap: 10, fontSize: 12.5 }}>
                <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "center" }}>
                  <div><span className="vx-mut" style={{ fontSize: 11 }}>Aderência</span><div className="vx-mono" style={{ fontSize: 20, fontWeight: 800 }}>{analise.aderencia == null ? "—" : `${analise.aderencia}%`}</div></div>
                  <div><span className="vx-mut" style={{ fontSize: 11 }}>Mínimo</span><div className="vx-mono" style={{ fontSize: 20, fontWeight: 800 }}>{analise.percentualMinimo ?? dados.config?.percentualMinimo ?? "—"}%</div></div>
                  <ChipStatus status={analise.status} />
                  {analise.analisadoEm && <span className="vx-mut" style={{ fontSize: 11 }}>Analisado em {dataHora(analise.analisadoEm)}</span>}
                </div>
                {analise.criterios?.length > 0 && (
                  <div style={{ display: "grid", gap: 6 }}>
                    <b>Critérios</b>
                    {analise.criterios.map((c, i) => (
                      <div key={c.nome + i} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ flex: "0 1 45%", minWidth: 0, wordBreak: "break-word" }}>{c.nome}</span>
                        <BarraProgresso valor={c.percentual} rotulo={`Critério ${c.nome}`} />
                        <b className="vx-mono" style={{ width: 40, textAlign: "right" }}>{c.percentual}%</b>
                      </div>
                    ))}
                  </div>
                )}
                {analise.evidencias?.length > 0 && (
                  <div>
                    <b>Evidências</b>
                    <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
                      {analise.evidencias.map((e) => <li key={e.id}>{e.nome}{e.obrigatorio ? " (obrigatória)" : ""}: <b style={{ color: COR_EVIDENCIA[e.status] }}>{STATUS_EVIDENCIA[e.status]?.nome || e.status}</b></li>)}
                    </ul>
                  </div>
                )}
                {(analise.resumoIA || analise.resumo) && <div><b>Resumo</b><p style={{ margin: "4px 0 0" }}>{analise.resumoIA || analise.resumo}</p></div>}
                {analise.proximaAcaoTexto && <div><b>Próxima ação:</b> {analise.proximaAcaoTexto}</div>}
                {analise.motivos?.length > 0 && (
                  <div><b>Motivos</b><ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>{analise.motivos.map((m, i) => <li key={i}>{m}</li>)}</ul></div>
                )}
                {analise.revisaoManual && <div className="vx-mut" style={{ fontSize: 11.5 }}>Status definido por revisão manual em {dataHora(analise.revisaoManual.em)}.</div>}
              </div>
            )}
          </Bloco>

          {porCategoria.length === 0 && <Bloco titulo="Respostas"><div className="vx-mut" style={{ fontSize: 12.5 }}>Nenhum requisito configurado.</div></Bloco>}
          {porCategoria.map((cat) => (
            <Bloco key={cat.id} titulo={cat.titulo}>
              <div style={{ display: "grid", gap: 10 }}>
                {cat.itens.map((req) => {
                  const arquivos = ficha.arquivos?.[req.id] || [];
                  const valor = formatarValor(ficha.respostas?.[req.id]);
                  return (
                    <div key={req.id} style={{ fontSize: 12.5 }}>
                      <div style={{ fontWeight: 600 }}>{req.nome}{req.obrigatorio && <span className="vx-mut" style={{ fontWeight: 400 }}> · obrigatório</span>}</div>
                      {CATEGORIAS_ARQUIVO.has(req.categoria) ? (
                        arquivos.length === 0 ? <div className="vx-mut">Nenhum arquivo enviado{req.minimo > 1 ? ` (mínimo ${req.minimo})` : ""}.</div> : (
                          <div style={{ display: "grid", gap: 6, marginTop: 6 }}>
                            {arquivos.map((a) => (
                              <Arquivo key={a.id} leadId={leadId} arq={a} podeRevisar={podeRevisar} validacao={validacoes[a.id]}
                                onChange={(v) => setValidacoes((s) => ({ ...s, [a.id]: v }))} />
                            ))}
                          </div>
                        )
                      ) : (
                        <div style={{ marginTop: 2, wordBreak: "break-word" }}>
                          {valor == null ? <span className="vx-mut">Sem resposta</span>
                            : req.categoria === "links" && /^https?:\/\//i.test(valor) ? <a href={valor} target="_blank" rel="noopener noreferrer" style={{ color: "var(--brand)" }}>{valor}</a>
                            : valor}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </Bloco>
          ))}

          {podeRevisar && (
            <Bloco titulo="Revisão manual">
              <div className="vx-notice" style={{ marginBottom: 10, fontSize: 12 }}>
                <ShieldCheck size={14} aria-hidden="true" style={{ verticalAlign: "-2px", marginRight: 4 }} />
                Revisões não alteram pagamentos já aprovados. Valide as evidências acima e use "Reanalisar" para recalcular a aderência.
              </div>
              <div style={{ display: "grid", gap: 8 }}>
                <div>
                  <label className="vx-label" htmlFor={`rev-status-${leadId}`}>Alterar status</label>
                  <select id={`rev-status-${leadId}`} className="vx-input" style={{ minHeight: 44 }} value={novoStatus} onChange={(e) => setNovoStatus(e.target.value)}>
                    <option value="">Manter status atual ({STATUS_FICHA[dados.status]?.nome || "—"})</option>
                    {STATUS_REVISAO.map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
                  </select>
                </div>
                <div>
                  <label className="vx-label" htmlFor={`rev-just-${leadId}`}>Justificativa{novoStatus ? " (obrigatória)" : ""}</label>
                  <textarea id={`rev-just-${leadId}`} className="vx-input" rows={3} maxLength={1000} value={justificativa}
                    aria-invalid={novoStatus && !justificativa.trim() ? "true" : undefined}
                    onChange={(e) => setJustificativa(e.target.value)} placeholder="Explique o motivo da revisão" />
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button type="button" className="vx-btn vx-btn-primary" style={{ minHeight: 44 }} onClick={revisar} disabled={!!ocupado}>
                    {ocupado === "revisao" ? "Salvando..." : "Salvar revisão"}
                  </button>
                  {Object.keys(validacoes).length > 0 && <span className="vx-mut" style={{ fontSize: 12, alignSelf: "center" }}>{Object.keys(validacoes).length} arquivo(s) com validação alterada</span>}
                </div>
              </div>
            </Bloco>
          )}

          <Bloco titulo="Histórico de revisões">
            {!(ficha.historicoRevisoes?.length) ? <div className="vx-mut" style={{ fontSize: 12.5 }}>Nenhuma revisão manual.</div> : (
              <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 8 }}>
                {[...ficha.historicoRevisoes].reverse().map((r, i) => (
                  <li key={i} style={{ padding: 10, borderRadius: 8, background: "var(--surface-2)", fontSize: 12.5 }}>
                    <div><b>{STATUS_FICHA[r.statusAnterior]?.nome || "—"} → {STATUS_FICHA[r.status]?.nome || r.status}</b></div>
                    <div className="vx-mut" style={{ fontSize: 11 }}>Responsável: {r.porNome || (r.papel === "admin" ? "Administrador" : "Empresa")} · {dataHora(r.em)}</div>
                    {r.justificativa && <div style={{ marginTop: 4 }}>{r.justificativa}</div>}
                  </li>
                ))}
              </ul>
            )}
          </Bloco>

          {podeRevisar && (
            <Bloco titulo="Solicitar complementação">
              <label className="vx-label" htmlFor={`compl-${leadId}`}>O que o profissional precisa complementar?</label>
              <textarea id={`compl-${leadId}`} className="vx-input" rows={3} maxLength={1000} value={complemento} onChange={(e) => setComplemento(e.target.value)}
                placeholder="Ex.: envie a foto da fachada com o número visível" />
              <button type="button" className="vx-btn" style={{ minHeight: 44, marginTop: 8 }} onClick={pedirComplemento} disabled={!!ocupado}>
                <MessageSquarePlus size={14} /> {ocupado === "complemento" ? "Enviando..." : "Enviar solicitação"}
              </button>
              {ficha.complementos?.length > 0 && (
                <ul style={{ listStyle: "none", margin: "10px 0 0", padding: 0, display: "grid", gap: 6 }}>
                  {[...ficha.complementos].reverse().map((c, i) => (
                    <li key={i} style={{ padding: 10, borderRadius: 8, background: "var(--surface-2)", fontSize: 12.5 }}>
                      <div>{c.mensagem}</div>
                      <div className="vx-mut" style={{ fontSize: 11 }}>{dataHora(c.em)}{c.atendido ? " · atendido" : " · aguardando"}</div>
                    </li>
                  ))}
                </ul>
              )}
            </Bloco>
          )}

          <Bloco titulo="Histórico">
            {!(dados.historico?.length) ? <div className="vx-mut" style={{ fontSize: 12.5 }}>Sem eventos registrados.</div> : (
              <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 4, fontSize: 12.5 }}>
                {dados.historico.slice(0, 50).map((h, i) => (
                  <li key={i} style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                    <span>{EVENTOS[h.tipo] || String(h.tipo || "").replace(/_/g, " ")}{h.dados?.mensagem ? `: ${h.dados.mensagem}` : ""}</span>
                    <span className="vx-mut" style={{ fontSize: 11 }}>{dataHora(h.criadoEm)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Bloco>
        </>}
      </div>
    </div>
  );
}
