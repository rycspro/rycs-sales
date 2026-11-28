import { useState, useRef, useEffect } from "react";
import {
  HelpCircle, FileText, Image, Video, Database, Link2,
  Upload, Camera, Mic, CheckCircle2, Clock, XCircle,
  Sparkles, ChevronDown, ChevronUp, AlertCircle, Check,
} from "lucide-react";
import { api } from "../../lib/api.js";
import { TIPOS_RESPOSTA_COMPLETO, calcularPreenchimentoFicha, verificarObrigatorios } from "../../../shared/qualificacaoLeads.js";

const STATUS_COR = {
  qualificado: "#16A34A", nao_qualificado: "#DC2626",
  pendente_analise: "#F59E0B", em_preenchimento: "#3B82F6",
};

const STATUS_NOME = {
  qualificado: "Qualificado", nao_qualificado: "Não qualificado",
  pendente_analise: "Pendente de análise", em_preenchimento: "Em preenchimento",
};

function BarraProgresso({ percentual, cor }) {
  return (
    <div style={{ height: 6, background: "var(--surface-3)", borderRadius: 99, overflow: "hidden" }}>
      <div style={{ height: "100%", width: `${Math.min(100, percentual)}%`, background: cor || "var(--brand)", borderRadius: 99, transition: "width .3s" }} />
    </div>
  );
}

// ── Resposta por tipo ────────────────────────────────────────────────────
function CampoResposta({ pergunta, valor, onChange }) {
  if (pergunta.tipo === "sim_nao") {
    return (
      <div style={{ display: "flex", gap: 8 }}>
        {["Sim", "Não"].map((opt) => (
          <button key={opt} type="button" className="vx-btn vx-btn-sm" style={{
            background: valor === opt ? "var(--brand-50)" : "var(--surface)",
            borderColor: valor === opt ? "var(--brand)" : "var(--border)",
            color: valor === opt ? "var(--brand)" : "var(--ink)",
            fontWeight: valor === opt ? 700 : 400,
          }} onClick={() => onChange(opt)}>{opt}</button>
        ))}
      </div>
    );
  }
  if (pergunta.tipo === "escolha_unica" || pergunta.tipo === "menu_suspenso") {
    return (
      <select className="vx-input" style={{ fontSize: 13 }} value={valor || ""} onChange={(e) => onChange(e.target.value)}>
        <option value="">Selecione...</option>
        {(pergunta.opcoes || []).map((opt) => <option key={opt} value={opt}>{opt}</option>)}
      </select>
    );
  }
  if (pergunta.tipo === "multipla_escolha") {
    const vals = Array.isArray(valor) ? valor : [];
    return (
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {(pergunta.opcoes || []).map((opt) => {
          const sel = vals.includes(opt);
          return (
            <button key={opt} type="button" className="vx-btn vx-btn-sm" style={{
              background: sel ? "var(--brand-50)" : "var(--surface)",
              borderColor: sel ? "var(--brand)" : "var(--border)",
              color: sel ? "var(--brand)" : "var(--ink)",
            }} onClick={() => onChange(sel ? vals.filter((v) => v !== opt) : [...vals, opt])}>{opt}</button>
          );
        })}
      </div>
    );
  }
  if (pergunta.tipo === "escala") {
    return (
      <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
        {[1,2,3,4,5,6,7,8,9,10].map((n) => (
          <button key={n} type="button" style={{
            width: 32, height: 32, borderRadius: 7, fontSize: 12, fontWeight: 600, cursor: "pointer",
            border: `1px solid ${Number(valor) === n ? "var(--brand)" : "var(--border)"}`,
            background: Number(valor) === n ? "var(--brand)" : "var(--surface)",
            color: Number(valor) === n ? "#fff" : "var(--ink)",
          }} onClick={() => onChange(n)}>{n}</button>
        ))}
      </div>
    );
  }
  if (pergunta.tipo === "texto_longo") {
    return (
      <textarea className="vx-input" style={{ fontSize: 13, minHeight: 70, resize: "vertical" }}
        value={valor || ""} onChange={(e) => onChange(e.target.value)} placeholder="Responda aqui..." />
    );
  }
  if (pergunta.tipo === "numero") {
    return <input className="vx-input" type="number" style={{ fontSize: 13 }} value={valor || ""} onChange={(e) => onChange(e.target.value)} />;
  }
  if (pergunta.tipo === "valor_monetario") {
    return <input className="vx-input" type="number" step="0.01" style={{ fontSize: 13 }} value={valor || ""} onChange={(e) => onChange(e.target.value)} placeholder="0,00" />;
  }
  if (pergunta.tipo === "data") {
    return <input className="vx-input" type="date" style={{ fontSize: 13 }} value={valor || ""} onChange={(e) => onChange(e.target.value)} />;
  }
  return <input className="vx-input" style={{ fontSize: 13 }} value={valor || ""} onChange={(e) => onChange(e.target.value)} placeholder="Responda aqui..." />;
}

// ── Upload de arquivo ─────────────────────────────────────────────────────
function AreaUpload({ leadId, campoId, tipo, arquivos, onAdd, label, instrucoes, aceitar }) {
  const inputRef = useRef(null);
  const [enviando, setEnviando] = useState(false);

  const handleFiles = async (files) => {
    setEnviando(true);
    for (const file of Array.from(files)) {
      try {
        const presign = await api("/uploads/presign", { filename: file.name, mimetype: file.type, size: file.size });
        if (presign?.method === "s3" && presign?.presignedUrl) {
          await fetch(presign.presignedUrl, { method: "PUT", body: file, headers: { "Content-Type": file.type } });
          onAdd({ url: presign.publicUrl, nome: file.name, tipo: file.type, tamanho: file.size, enviadoEm: Date.now() });
        } else if (presign?.method === "local") {
          onAdd({ url: presign.id, nome: file.name, tipo: file.type, tamanho: file.size, enviadoEm: Date.now() });
        }
      } catch { /* ignore */ }
    }
    setEnviando(false);
  };

  const isImagem = tipo === "foto";
  const Icone = isImagem ? Camera : tipo === "audio" ? Mic : Upload;

  return (
    <div>
      {instrucoes && <div className="vx-mut" style={{ fontSize: 11.5, marginBottom: 8, lineHeight: 1.5 }}>{instrucoes}</div>}
      {arquivos.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
          {arquivos.map((a, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 6, padding: "5px 10px", background: "var(--surface-2)", borderRadius: 7, border: "1px solid var(--border)", fontSize: 11.5 }}>
              <Check size={12} color="#16a34a" />
              <span style={{ maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.nome || "Arquivo"}</span>
            </div>
          ))}
        </div>
      )}
      <button type="button" onClick={() => inputRef.current?.click()}
        style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, width: "100%", padding: "12px 0", border: "1.5px dashed var(--border)", borderRadius: 9, background: "var(--surface-2)", cursor: "pointer", fontSize: 12.5, color: "var(--muted)", transition: "border-color .15s" }}
        onMouseEnter={(e) => (e.currentTarget.style.borderColor = "var(--brand)")}
        onMouseLeave={(e) => (e.currentTarget.style.borderColor = "var(--border)")}
        disabled={enviando}>
        <Icone size={16} color="var(--muted)" />
        {enviando ? "Enviando…" : label}
      </button>
      <input ref={inputRef} type="file" multiple accept={aceitar || "*"} style={{ display: "none" }} onChange={(e) => handleFiles(e.target.files)} />
    </div>
  );
}

// ── Resultado da análise ──────────────────────────────────────────────────
function ResultadoAnalise({ ficha, config }) {
  const [expandido, setExpandido] = useState(true);
  const aderencia = ficha.aderencia || 0;
  const status = ficha.statusQualificacao || "pendente_analise";
  const cor = STATUS_COR[status] || "#F59E0B";
  const criteriosAnalisados = ficha.criteriosAnalisados || [];
  const obrigFaltando = ficha.obrigatoriosFaltando || [];

  if (!ficha.analisadoEm) return null;

  return (
    <div className="vx-card" style={{ padding: 16, marginTop: 16 }}>
      <button type="button" onClick={() => setExpandido((v) => !v)} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%", background: "none", border: "none", cursor: "pointer", padding: 0, marginBottom: expandido ? 14 : 0 }}>
        <span style={{ fontSize: 14, fontWeight: 700, color: "var(--ink)" }}>Análise de qualificação</span>
        {expandido ? <ChevronUp size={16} color="var(--muted)" /> : <ChevronDown size={16} color="var(--muted)" />}
      </button>
      {expandido && (
        <>
          {/* Cabeçalho com percentual */}
          <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 14, padding: "12px 14px", background: "var(--surface-2)", borderRadius: 10 }}>
            <div style={{ width: 54, height: 54, borderRadius: "50%", border: `3px solid ${cor}`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <span style={{ fontSize: 14, fontWeight: 800, color: cor }}>{aderencia}%</span>
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: cor }}>{STATUS_NOME[status] || "Pendente"}</div>
              {obrigFaltando.length > 0 && (
                <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 2 }}>
                  Faltam {obrigFaltando.length} requisito(s) obrigatório(s)
                </div>
              )}
            </div>
          </div>

          {/* Critérios analisados */}
          {criteriosAnalisados.length > 0 && (
            <div style={{ marginBottom: 14 }}>
              {criteriosAnalisados.map((c, i) => (
                <div key={i} style={{ marginBottom: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 4 }}>
                    <span style={{ color: "var(--ink)", fontWeight: 500 }}>{c.nome}</span>
                    <span style={{ fontWeight: 700, color: "var(--brand)" }}>{c.aderencia}%</span>
                  </div>
                  <BarraProgresso percentual={c.aderencia} cor="var(--brand)" />
                </div>
              ))}
            </div>
          )}

          {/* Resumo da IA */}
          {ficha.resumoIA && (
            <div style={{ padding: "10px 12px", background: "var(--brand-50)", borderRadius: 9, marginBottom: 12, fontSize: 12.5, lineHeight: 1.5 }}>
              <div style={{ fontWeight: 600, fontSize: 11.5, color: "var(--brand)", marginBottom: 4 }}>Resumo da IA</div>
              {ficha.resumoIA}
            </div>
          )}

          {/* Próxima ação */}
          {ficha.proximaAcao && (
            <div style={{ padding: "10px 12px", border: "1px solid var(--border)", borderRadius: 9, fontSize: 12.5 }}>
              <div style={{ fontWeight: 600, color: "var(--ink)", marginBottom: 2 }}>Próxima ação recomendada</div>
              <div className="vx-mut">{ficha.proximaAcao}</div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ── Componente principal ──────────────────────────────────────────────────
export default function FichaQualificacaoLead({ lead, campanha, onAtualizado, aviso }) {
  const configRaw = campanha?.configQualificacaoLeads;
  const config = (() => { try { return typeof configRaw === "string" ? JSON.parse(configRaw) : (configRaw || {}); } catch { return {}; } })();

  const fichaRaw = lead?.fichaQualificacao;
  const fichaInicial = (() => { try { return typeof fichaRaw === "string" ? JSON.parse(fichaRaw) : (fichaRaw || {}); } catch { return {}; } })();

  const [ficha, setFicha] = useState(fichaInicial);
  const [salvando, setSalvando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const autoSaveRef = useRef(null);
  const [autoSalvo, setAutoSalvo] = useState(false);

  if (!config?.ativa) {
    return (
      <div className="vx-mut" style={{ fontSize: 13, padding: "20px 0", textAlign: "center" }}>
        A qualificação de leads não está ativa para esta campanha.
      </div>
    );
  }

  const { percentual, totalRequisitos, preenchidos } = calcularPreenchimentoFicha(ficha, config);
  const obrigFaltando = verificarObrigatorios(ficha, config);

  const setResposta = (perguntaId, valor) => {
    const novasRespostas = (ficha.respostas || []).filter((r) => r.perguntaId !== perguntaId);
    if (valor !== null && valor !== undefined && String(valor).trim() !== "") {
      novasRespostas.push({ perguntaId, valor });
    }
    const novaFicha = { ...ficha, respostas: novasRespostas };
    setFicha(novaFicha);
    agendar(novaFicha);
  };

  const setArquivo = (grupo, campoId, arquivo) => {
    const atual = (ficha[grupo] || {})[campoId] || [];
    const novaFicha = { ...ficha, [grupo]: { ...(ficha[grupo] || {}), [campoId]: [...atual, arquivo] } };
    setFicha(novaFicha);
    agendar(novaFicha);
  };

  const setDado = (dadoId, valor) => {
    const novaFicha = { ...ficha, dados: { ...(ficha.dados || {}), [dadoId]: valor } };
    setFicha(novaFicha);
    agendar(novaFicha);
  };

  const setLink = (linkId, valor) => {
    const novaFicha = { ...ficha, links: { ...(ficha.links || {}), [linkId]: valor } };
    setFicha(novaFicha);
    agendar(novaFicha);
  };

  const agendar = (novaFicha) => {
    if (autoSaveRef.current) clearTimeout(autoSaveRef.current);
    autoSaveRef.current = setTimeout(() => salvarRascunho(novaFicha), 2000);
  };

  const salvarRascunho = async (fichaAtual) => {
    setSalvando(true);
    const r = await api(`/leads/${lead.id}/ficha`, { ficha: fichaAtual, rascunho: true }).catch(() => null);
    setSalvando(false);
    if (r && !r.error) { setAutoSalvo(true); setTimeout(() => setAutoSalvo(false), 2000); onAtualizado?.({ ...lead, fichaQualificacao: JSON.stringify(fichaAtual) }); }
  };

  const enviarParaAnalise = async () => {
    if (autoSaveRef.current) clearTimeout(autoSaveRef.current);
    setEnviando(true);
    const r = await api(`/leads/${lead.id}/ficha/enviar`, { ficha });
    setEnviando(false);
    if (r?.error) { aviso?.(r.error); return; }
    const fichaAtualizada = { ...ficha, statusQualificacao: r.status, aderencia: r.aderencia, analisadoEm: r.analisadoEm, resumoIA: r.resumoIA, criteriosAnalisados: r.criteriosAnalisados, proximaAcao: r.proximaAcao, obrigatoriosFaltando: r.obrigatoriosFaltando };
    setFicha(fichaAtualizada);
    onAtualizado?.({ ...lead, fichaQualificacao: JSON.stringify(fichaAtualizada), fichaStatus: r.status, fichaAderencia: r.aderencia });
    aviso?.("Ficha enviada para análise.");
  };

  const categoriasSelecionadas = config.categorias || [];

  return (
    <div>
      {/* Cabeçalho com progresso */}
      <div style={{ padding: "12px 0 14px", marginBottom: 2 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
          <span style={{ fontSize: 13, fontWeight: 600, color: "var(--ink)" }}>Ficha de qualificação</span>
          <span className="vx-mut" style={{ fontSize: 12 }}>{preenchidos}/{totalRequisitos} preenchidos</span>
        </div>
        <BarraProgresso percentual={percentual} />
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 4 }}>
          <span className="vx-mut" style={{ fontSize: 11 }}>{percentual}% preenchido</span>
          {autoSalvo && <span style={{ fontSize: 11, color: "var(--brand)" }}>Salvo automaticamente</span>}
          {salvando && <span className="vx-mut" style={{ fontSize: 11 }}>Salvando…</span>}
        </div>
      </div>

      {/* Status atual */}
      {ficha.statusQualificacao && (
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", borderRadius: 8, background: "var(--surface-2)", marginBottom: 12, border: "1px solid var(--border)" }}>
          <div style={{ width: 10, height: 10, borderRadius: "50%", background: STATUS_COR[ficha.statusQualificacao] || "var(--muted)", flexShrink: 0 }} />
          <span style={{ fontSize: 12.5, fontWeight: 600, color: STATUS_COR[ficha.statusQualificacao] }}>{STATUS_NOME[ficha.statusQualificacao]}</span>
          {ficha.aderencia != null && <span className="vx-mut" style={{ fontSize: 12, marginLeft: 4 }}>· {ficha.aderencia}% de aderência</span>}
        </div>
      )}

      {/* Resultado da análise */}
      <ResultadoAnalise ficha={ficha} config={config} />

      {/* Perguntas */}
      {categoriasSelecionadas.includes("perguntas") && (config.perguntas || []).length > 0 && (
        <div style={{ marginTop: 16 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: "var(--ink)", marginBottom: 10 }}>Perguntas de qualificação</div>
          <div style={{ display: "grid", gap: 12 }}>
            {(config.perguntas || []).map((p) => {
              const resp = (ficha.respostas || []).find((r) => r.perguntaId === p.id);
              return (
                <div key={p.id}>
                  <div style={{ fontSize: 13, fontWeight: 500, marginBottom: 6, color: "var(--ink)" }}>
                    {p.texto}{p.obrigatoria && <span style={{ color: "#dc2626" }}> *</span>}
                  </div>
                  <CampoResposta pergunta={p} valor={resp?.valor} onChange={(v) => setResposta(p.id, v)} />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Documentos */}
      {categoriasSelecionadas.includes("documentos") && (config.documentos || []).length > 0 && (
        <div style={{ marginTop: 16 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: "var(--ink)", marginBottom: 10 }}>Documentos</div>
          {(config.documentos || []).map((d) => {
            const arqs = (ficha.documentos || {})[d.id] || [];
            return (
              <div key={d.id} style={{ padding: "12px 0", borderBottom: "1px solid var(--border)" }}>
                <div style={{ fontSize: 13, fontWeight: 500, color: "var(--ink)", marginBottom: 2 }}>
                  {d.nome}{d.obrigatorio && <span style={{ color: "#dc2626" }}> *</span>}
                </div>
                <AreaUpload leadId={lead.id} campoId={d.id} tipo="documento" arquivos={arqs}
                  onAdd={(a) => setArquivo("documentos", d.id, a)}
                  label="Anexar documento" instrucoes={d.descricao}
                  aceitar={(d.formatosAceitos || []).map((f) => `.${f}`).join(",")} />
              </div>
            );
          })}
        </div>
      )}

      {/* Fotos */}
      {categoriasSelecionadas.includes("fotos") && (config.fotos || []).length > 0 && (
        <div style={{ marginTop: 16 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: "var(--ink)", marginBottom: 10 }}>Fotos e evidências</div>
          {(config.fotos || []).map((f) => {
            const arqs = (ficha.fotos || {})[f.id] || [];
            return (
              <div key={f.id} style={{ padding: "12px 0", borderBottom: "1px solid var(--border)" }}>
                <div style={{ fontSize: 13, fontWeight: 500, color: "var(--ink)", marginBottom: 2 }}>
                  {f.nome}{f.obrigatorio && <span style={{ color: "#dc2626" }}> *</span>}
                </div>
                <AreaUpload leadId={lead.id} campoId={f.id} tipo="foto" arquivos={arqs}
                  onAdd={(a) => setArquivo("fotos", f.id, a)}
                  label="Adicionar foto" instrucoes={f.instrucoes}
                  aceitar="image/*" />
              </div>
            );
          })}
        </div>
      )}

      {/* Áudios/vídeos */}
      {categoriasSelecionadas.includes("audios") && (config.audios || []).length > 0 && (
        <div style={{ marginTop: 16 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: "var(--ink)", marginBottom: 10 }}>Áudios e vídeos</div>
          {(config.audios || []).map((a) => {
            const arqs = (ficha.audios || {})[a.id] || [];
            const aceitar = a.formato === "audio" ? "audio/*" : a.formato === "video" ? "video/*" : "audio/*,video/*";
            return (
              <div key={a.id} style={{ padding: "12px 0", borderBottom: "1px solid var(--border)" }}>
                <div style={{ fontSize: 13, fontWeight: 500, color: "var(--ink)", marginBottom: 2 }}>
                  {a.nome}{a.obrigatorio && <span style={{ color: "#dc2626" }}> *</span>}
                </div>
                <AreaUpload leadId={lead.id} campoId={a.id} tipo="audio" arquivos={arqs}
                  onAdd={(arq) => setArquivo("audios", a.id, arq)}
                  label={a.formato === "audio" ? "Enviar áudio" : a.formato === "video" ? "Enviar vídeo" : "Enviar áudio ou vídeo"}
                  instrucoes={a.instrucoes} aceitar={aceitar} />
              </div>
            );
          })}
        </div>
      )}

      {/* Dados complementares */}
      {categoriasSelecionadas.includes("dados") && (config.dados || []).length > 0 && (
        <div style={{ marginTop: 16 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: "var(--ink)", marginBottom: 10 }}>Dados complementares</div>
          <div style={{ display: "grid", gap: 10 }}>
            {(config.dados || []).map((d) => {
              const val = (ficha.dados || {})[d.id] ?? "";
              return (
                <label key={d.id}>
                  <div style={{ fontSize: 12.5, fontWeight: 500, color: "var(--ink)", marginBottom: 4 }}>
                    {d.nome}{d.obrigatorio && <span style={{ color: "#dc2626" }}> *</span>}
                    {d.descricao && <div className="vx-mut" style={{ fontSize: 11, fontWeight: 400 }}>{d.descricao}</div>}
                  </div>
                  {d.formato === "sim_nao" ? (
                    <div style={{ display: "flex", gap: 8 }}>
                      {["Sim", "Não"].map((opt) => (
                        <button key={opt} type="button" className="vx-btn vx-btn-sm" style={{ background: val === opt ? "var(--brand-50)" : "var(--surface)", borderColor: val === opt ? "var(--brand)" : "var(--border)", color: val === opt ? "var(--brand)" : "var(--ink)" }} onClick={() => setDado(d.id, opt)}>{opt}</button>
                      ))}
                    </div>
                  ) : d.formato === "selecao" ? (
                    <select className="vx-input" style={{ fontSize: 13 }} value={val} onChange={(e) => setDado(d.id, e.target.value)}>
                      <option value="">Selecione...</option>
                      {(d.opcoes || []).map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                    </select>
                  ) : (
                    <input className="vx-input" type={d.formato === "numero" || d.formato === "valor" ? "number" : d.formato === "data" ? "date" : "text"} style={{ fontSize: 13 }} value={val} onChange={(e) => setDado(d.id, e.target.value)} />
                  )}
                </label>
              );
            })}
          </div>
        </div>
      )}

      {/* Links */}
      {categoriasSelecionadas.includes("links") && (config.links || []).length > 0 && (
        <div style={{ marginTop: 16 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: "var(--ink)", marginBottom: 10 }}>Links e referências</div>
          <div style={{ display: "grid", gap: 10 }}>
            {(config.links || []).map((l) => {
              const val = (ficha.links || {})[l.id] ?? "";
              return (
                <label key={l.id}>
                  <div style={{ fontSize: 12.5, fontWeight: 500, color: "var(--ink)", marginBottom: 4 }}>
                    {l.nome}{l.obrigatorio && <span style={{ color: "#dc2626" }}> *</span>}
                    {l.descricao && <div className="vx-mut" style={{ fontSize: 11, fontWeight: 400 }}>{l.descricao}</div>}
                  </div>
                  <input className="vx-input" type="url" style={{ fontSize: 13 }} value={val} placeholder="https://"
                    onChange={(e) => setLink(l.id, e.target.value)} />
                </label>
              );
            })}
          </div>
        </div>
      )}

      {/* Avisos de obrigatórios faltando */}
      {obrigFaltando.length > 0 && (
        <div style={{ display: "flex", gap: 8, alignItems: "flex-start", padding: "9px 12px", background: "var(--amber-50, #FFFBEB)", border: "1px solid var(--amber-100, #FDE68A)", borderRadius: 9, marginTop: 14, fontSize: 12 }}>
          <AlertCircle size={14} color="#D97706" style={{ flexShrink: 0, marginTop: 1 }} />
          <div>
            <div style={{ fontWeight: 600, color: "#92400E" }}>Faltam informações obrigatórias</div>
            <div style={{ color: "#78350F", marginTop: 2 }}>{obrigFaltando.map((x) => x.nome).join(", ")}</div>
          </div>
        </div>
      )}

      {/* Ações */}
      <div style={{ display: "flex", gap: 10, marginTop: 16, flexWrap: "wrap" }}>
        <button type="button" className="vx-btn" disabled={salvando} onClick={() => { if (autoSaveRef.current) clearTimeout(autoSaveRef.current); salvarRascunho(ficha); }}>
          {salvando ? "Salvando…" : "Salvar progresso"}
        </button>
        <button type="button" className="vx-btn vx-btn-primary" disabled={enviando} onClick={enviarParaAnalise}>
          {enviando ? "Enviando…" : "Enviar para análise"}
        </button>
      </div>
    </div>
  );
}
