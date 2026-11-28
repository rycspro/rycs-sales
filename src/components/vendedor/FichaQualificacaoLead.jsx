import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  ClipboardCheck, FileText, Camera, Mic, Video, Upload, Trash2, ExternalLink,
  CheckCircle, AlertCircle, Clock, Sparkles, ArrowRight, Square, Save, Send, UserCheck, History, Info,
} from "lucide-react";
import { api, apiPatch, apiDelete, API_URL } from "../../lib/api.js";
import { money } from "../../lib/utils.js";
import {
  CATEGORIAS_QUALIFICACAO, STATUS_FICHA, STATUS_EVIDENCIA, FORMATOS_ARQUIVO,
  requisitoVisivel, progressoFicha, validarValor, formatosAceitos,
} from "../../../shared/qualificacaoFicha.js";

// Cores sempre a partir das variáveis do design system.
const COR_STATUS = {
  nao_iniciado: "var(--muted)",
  em_preenchimento: "var(--brand)",
  pendente_analise: "var(--amber)",
  qualificado: "var(--green-700)",
  nao_qualificado: "var(--red)",
};
const FUNDO_STATUS = {
  nao_iniciado: "var(--surface-2)",
  em_preenchimento: "var(--brand-50)",
  pendente_analise: "var(--amber-50)",
  qualificado: "var(--green-50)",
  nao_qualificado: "var(--red-50)",
};
const COR_EVIDENCIA = { validado: "var(--green-700)", pendente: "var(--muted)", insuficiente: "var(--amber)", inconsistente: "var(--red)" };
const FUNDO_EVIDENCIA = { validado: "var(--green-50)", pendente: "var(--surface-2)", insuficiente: "var(--amber-50)", inconsistente: "var(--red-50)" };

const ORIGENS = {
  empresa: "Lista da empresa", lista_empresa: "Lista da empresa", profissional: "Prospecção própria", prospeccao: "Prospecção própria",
  loja: "Loja de Leads", loja_leads: "Loja de Leads", lojaLeads: "Loja de Leads", meta: "Meta Ads", meta_ads: "Meta Ads",
  planilha: "Planilha", google_sheets: "Planilha", importacao: "Importação", csv: "Importação",
};
const nomeOrigem = (o) => (o ? ORIGENS[o] || o : "");
const dataHora = (d) => { try { return new Date(d).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }); } catch { return ""; } };
const tamanhoLegivel = (b) => (!b ? "" : b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const MAX_ARQUIVO = 25 * 1024 * 1024;
const ALVO = { minHeight: 44 };

export function StatusFichaChip({ status, aderencia, compacto }) {
  const st = STATUS_FICHA[status] || STATUS_FICHA.nao_iniciado;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: compacto ? "2px 8px" : "3px 10px", borderRadius: 99, fontSize: compacto ? 10.5 : 11.5, fontWeight: 700, color: COR_STATUS[st.id], background: FUNDO_STATUS[st.id], whiteSpace: "nowrap" }}>
      {st.nome}{aderencia != null && aderencia !== "" ? ` · ${aderencia}%` : ""}
    </span>
  );
}

function descricaoEvento(ev) {
  const d = ev.dados || {};
  const st = STATUS_FICHA[d.status]?.nome;
  switch (ev.tipo) {
    case "qualificacao_analise":
      return `Análise da ficha: ${st || "concluída"}${d.aderencia != null ? ` · ${d.aderencia}% de aderência` : ""}${d.preenchimento != null ? ` · ${d.preenchimento}% preenchido` : ""}.`;
    case "qualificacao_revisao":
      return `Revisão manual pela empresa: ${STATUS_FICHA[d.revisao?.status || d.status]?.nome || "status atualizado"}${d.revisao?.justificativa ? ` — ${d.revisao.justificativa}` : ""}.`;
    case "qualificacao_complemento":
      return `A empresa solicitou complemento: ${d.mensagem || ""}`;
    case "handoff":
      return `Lead transferido para fechamento${d.motivo ? `: ${d.motivo}` : "."}`;
    case "qualificacao":
      return "Questionário de qualificação registrado.";
    case "classificacao":
      return "Classificação do lead atualizada.";
    case "nota":
      return d.texto || d.nota || "Nota registrada.";
    default:
      return d.descricao || d.mensagem || ev.tipo;
  }
}

// ── Indicador circular de percentual ────────────────────────────────────
function Anel({ valor, cor }) {
  const r = 34, c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, Number(valor) || 0));
  return (
    <svg width="88" height="88" viewBox="0 0 88 88" role="img" aria-label={valor == null ? "Sem percentual" : `${v}% de aderência`} style={{ flexShrink: 0 }}>
      <circle cx="44" cy="44" r={r} fill="none" stroke="var(--surface-3)" strokeWidth="8" />
      <circle cx="44" cy="44" r={r} fill="none" stroke={cor} strokeWidth="8" strokeLinecap="round"
        strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} transform="rotate(-90 44 44)" />
      <text x="44" y="49" textAnchor="middle" fontSize="18" fontWeight="700" fill="var(--ink)">{valor == null ? "—" : `${v}%`}</text>
    </svg>
  );
}

function Barra({ pct, cor = "var(--brand)", rotulo }) {
  const v = Math.max(0, Math.min(100, Number(pct) || 0));
  return (
    <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={v} aria-label={rotulo}
      style={{ background: "var(--surface-3)", height: 8, borderRadius: 99, overflow: "hidden" }}>
      <div style={{ height: "100%", width: `${v}%`, background: cor, borderRadius: 99, transition: "width .3s" }} />
    </div>
  );
}

// ── Card de análise ─────────────────────────────────────────────────────
function AnaliseCard({ analise, status, podeRemunerar, valorRemuneracao, remunerando, remunerado, onRegistrar }) {
  const st = STATUS_FICHA[analise.status || status] || STATUS_FICHA.pendente_analise;
  const cor = COR_STATUS[st.id];
  const faltando = analise.obrigatoriosFaltando || [];
  const rev = analise.revisaoManual;
  return (
    <div className="vx-card" style={{ padding: 16, marginBottom: 14 }}>
      <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 12, display: "flex", alignItems: "center", gap: 6 }}>
        <ClipboardCheck size={15} color="var(--brand)" /> Análise de qualificação
      </div>
      <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
        <Anel valor={analise.aderencia} cor={cor} />
        <div style={{ flex: "1 1 200px", minWidth: 0 }}>
          <StatusFichaChip status={st.id} />
          {analise.resumo && <p style={{ fontSize: 12.5, margin: "8px 0 6px", lineHeight: 1.5 }}>{analise.resumo}</p>}
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: analise.obrigatoriosCompletos ? "var(--green-700)" : "var(--amber)", fontWeight: 600 }}>
            {analise.obrigatoriosCompletos ? <CheckCircle size={13} /> : <AlertCircle size={13} />}
            {analise.obrigatoriosCompletos ? "Itens obrigatórios completos" : `${faltando.length || "Há"} ${faltando.length === 1 ? "item obrigatório pendente" : "itens obrigatórios pendentes"}`}
          </div>
          {analise.percentualMinimo != null && <div className="vx-mut" style={{ fontSize: 11.5, marginTop: 4 }}>Mínimo para qualificar: {analise.percentualMinimo}%</div>}
        </div>
      </div>

      {!analise.obrigatoriosCompletos && faltando.length > 0 && (
        <ul style={{ margin: "10px 0 0", paddingLeft: 18, fontSize: 12 }} className="vx-mut">
          {faltando.map((f) => <li key={f.id}>{f.nome}</li>)}
        </ul>
      )}

      {analise.criterios?.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <div style={{ fontWeight: 600, fontSize: 12.5, marginBottom: 8 }}>Critérios</div>
          <div style={{ display: "grid", gap: 10 }}>
            {analise.criterios.map((c, i) => (
              <div key={c.nome + i}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 12, marginBottom: 4 }}>
                  <span>{c.nome}</span><b>{c.percentual ?? 0}%</b>
                </div>
                <Barra pct={c.percentual} rotulo={c.nome} />
              </div>
            ))}
          </div>
        </div>
      )}

      {analise.evidencias?.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <div style={{ fontWeight: 600, fontSize: 12.5, marginBottom: 8 }}>Evidências</div>
          <div style={{ display: "grid", gap: 6 }}>
            {analise.evidencias.map((e) => (
              <div key={e.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 12, padding: "6px 0", borderBottom: "1px solid var(--border)" }}>
                <span style={{ minWidth: 0 }}>{e.nome}{e.obrigatorio && <span className="vx-mut"> (obrigatório)</span>}</span>
                <span style={{ fontWeight: 700, fontSize: 11, padding: "2px 8px", borderRadius: 99, color: COR_EVIDENCIA[e.status] || "var(--muted)", background: FUNDO_EVIDENCIA[e.status] || "var(--surface-2)", whiteSpace: "nowrap" }}>
                  {STATUS_EVIDENCIA[e.status]?.nome || e.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {analise.motivos?.length > 0 && (
        <ul style={{ margin: "14px 0 0", paddingLeft: 18, fontSize: 12, lineHeight: 1.5 }}>
          {analise.motivos.map((m, i) => <li key={i}>{m}</li>)}
        </ul>
      )}

      {(analise.resumoIA || analise.resumo) && (
        <div style={{ marginTop: 16, background: "var(--surface-2)", borderRadius: 10, padding: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600, fontSize: 12.5, marginBottom: 6 }}>
            <Sparkles size={13} color="var(--brand)" /> Resumo da IA
          </div>
          <p style={{ fontSize: 12.5, margin: 0, lineHeight: 1.55 }}>{analise.resumoIA || analise.resumo}</p>
        </div>
      )}

      {analise.proximaAcaoTexto && (
        <div style={{ marginTop: 10, border: "1px solid var(--brand-100)", background: "var(--brand-50)", borderRadius: 10, padding: "10px 12px", display: "flex", alignItems: "center", gap: 8 }}>
          <ArrowRight size={14} color="var(--brand)" />
          <div>
            <div style={{ fontSize: 11, fontWeight: 600 }} className="vx-mut">Próxima ação recomendada</div>
            <div style={{ fontSize: 13, fontWeight: 700, color: "var(--brand)" }}>{analise.proximaAcaoTexto}</div>
          </div>
        </div>
      )}

      {rev && (
        <div className="vx-notice" style={{ marginTop: 10, fontSize: 12 }}>
          <b>Revisão manual</b> por {rev.porNome || (rev.papel === "admin" ? "administração da plataforma" : "empresa")}{rev.em ? ` em ${dataHora(rev.em)}` : ""}.
          {rev.justificativa && <div style={{ marginTop: 4 }}>Justificativa: {rev.justificativa}</div>}
        </div>
      )}

      {analise.analisadoEm && <div className="vx-mut" style={{ fontSize: 11, marginTop: 10 }}>Analisado em {dataHora(analise.analisadoEm)}. O resultado é definido pelos critérios da empresa e não pode ser alterado pelo profissional.</div>}

      {podeRemunerar && (
        <div style={{ marginTop: 14, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
          <button type="button" className="vx-btn vx-btn-primary" style={ALVO} disabled={remunerando || remunerado} onClick={onRegistrar}>
            <UserCheck size={15} /> {remunerado ? "Lead qualificado registrado" : remunerando ? "Registrando…" : "Registrar lead qualificado"}
          </button>
          <span style={{ fontWeight: 700, color: "var(--brand)", fontSize: 13 }}>{money(valorRemuneracao)}</span>
        </div>
      )}
    </div>
  );
}

// ── Arquivos (documentos, fotos, áudios/vídeos) ────────────────────────
function CampoArquivos({ req, lead, arquivos, desabilitado, aviso, onAdicionado, onRemovido }) {
  const [envios, setEnvios] = useState([]); // [{tmp, nome, pct}]
  const [gravando, setGravando] = useState(null); // "audio" | "video"
  const gravadorRef = useRef(null);
  const pedacosRef = useRef([]);
  const inputArquivo = useRef(null);
  const inputCamera = useRef(null);
  const aceitos = formatosAceitos(req);
  const accept = aceitos.join(",");
  const minimo = Number(req.minimo) || 1;
  const podeGravar = typeof window !== "undefined" && !!window.MediaRecorder && !!navigator.mediaDevices?.getUserMedia;
  const tiposMidia = req.formato === "audio" ? ["audio"] : req.formato === "video" ? ["video"] : ["audio", "video"];
  const nomesFormatos = req.categoria === "fotos" ? "Imagem (JPG, PNG, WEBP, HEIC)"
    : req.categoria === "midias" ? tiposMidia.map((t) => FORMATOS_ARQUIVO[t].nome).join(" ou ")
    : (req.formatos || []).map((f) => FORMATOS_ARQUIVO[f]?.nome).filter(Boolean).join(", ") || "PDF";

  useEffect(() => () => { try { gravadorRef.current?.stop(); } catch { /* nada */ } }, []);

  const enviar = (file) => {
    if (!file) return;
    const tipo = String(file.type || "").split(";")[0];
    if (aceitos.length && !aceitos.includes(tipo)) return aviso?.(`Formato não aceito. Envie: ${nomesFormatos}.`);
    if (file.size > MAX_ARQUIVO) return aviso?.("Arquivo maior que 25 MB.");
    const tmp = `${Date.now()}-${Math.random()}`;
    setEnvios((p) => [...p, { tmp, nome: file.name, pct: 0 }]);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_URL}/api/leads/${lead.id}/ficha/arquivos/${encodeURIComponent(req.id)}`);
    xhr.withCredentials = true;
    xhr.setRequestHeader("Content-Type", tipo || "application/octet-stream");
    xhr.setRequestHeader("X-Arquivo-Nome", encodeURIComponent(file.name));
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) setEnvios((p) => p.map((x) => x.tmp === tmp ? { ...x, pct: Math.round((e.loaded / e.total) * 100) } : x)); };
    const fim = () => setEnvios((p) => p.filter((x) => x.tmp !== tmp));
    xhr.onload = () => {
      fim();
      try {
        const r = JSON.parse(xhr.responseText);
        if (r.error) return aviso?.(r.error);
        onAdicionado(r);
      } catch { aviso?.("Não foi possível enviar o arquivo."); }
    };
    xhr.onerror = () => { fim(); aviso?.("Falha na conexão ao enviar o arquivo."); };
    xhr.send(file);
  };

  const aoEscolher = (e) => { Array.from(e.target.files || []).forEach(enviar); e.target.value = ""; };

  const gravar = async (tipo) => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia(tipo === "video" ? { audio: true, video: true } : { audio: true });
      const rec = new MediaRecorder(stream);
      pedacosRef.current = [];
      rec.ondataavailable = (e) => { if (e.data?.size) pedacosRef.current.push(e.data); };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const mime = String(rec.mimeType || (tipo === "video" ? "video/webm" : "audio/webm")).split(";")[0];
        const blob = new Blob(pedacosRef.current, { type: mime });
        const ext = mime.split("/")[1] || "webm";
        setGravando(null);
        if (blob.size) enviar(new File([blob], `gravacao-${tipo}-${Date.now()}.${ext}`, { type: mime }));
      };
      gravadorRef.current = rec;
      rec.start();
      setGravando(tipo);
    } catch { aviso?.("Não foi possível acessar o microfone ou a câmera."); }
  };
  const parar = () => { try { gravadorRef.current?.stop(); } catch { setGravando(null); } };

  const Icone = req.categoria === "fotos" ? Camera : req.categoria === "midias" ? (tiposMidia[0] === "video" ? Video : Mic) : FileText;
  const titulo = req.categoria === "fotos" ? "Adicionar foto" : req.categoria === "midias" ? "Anexar áudio ou vídeo" : "Anexar documento";
  const idBase = `arq-${req.id}`;

  return (
    <div>
      {!desabilitado && (
        <div style={{ border: "1.5px dashed var(--border-strong)", borderRadius: 12, padding: 14, background: "var(--surface-2)", display: "flex", flexDirection: "column", alignItems: "center", gap: 8, textAlign: "center" }}>
          <Icone size={22} color="var(--brand)" aria-hidden="true" />
          <div style={{ fontWeight: 600, fontSize: 13 }}>{titulo}</div>
          <div className="vx-mut" style={{ fontSize: 11.5 }}>Formatos aceitos: {nomesFormatos} · até 25 MB</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
            {req.categoria === "fotos" && (
              <>
                <input ref={inputCamera} id={`${idBase}-cam`} type="file" accept="image/*" capture="environment" onChange={aoEscolher} style={{ display: "none" }} />
                <button type="button" className="vx-btn vx-btn-sm" style={ALVO} onClick={() => inputCamera.current?.click()}>
                  <Camera size={14} /> Tirar foto
                </button>
              </>
            )}
            <input ref={inputArquivo} id={`${idBase}-file`} type="file" multiple accept={accept} onChange={aoEscolher} style={{ display: "none" }} aria-label={`${titulo}: ${req.nome}`} />
            <button type="button" className="vx-btn vx-btn-sm" style={ALVO} onClick={() => inputArquivo.current?.click()}>
              <Upload size={14} /> {req.categoria === "fotos" ? "Selecionar arquivo" : "Anexar arquivo"}
            </button>
            {req.categoria === "midias" && podeGravar && tiposMidia.map((t) => (
              gravando === t ? (
                <button key={t} type="button" className="vx-btn vx-btn-sm vx-btn-danger" style={ALVO} onClick={parar}>
                  <Square size={13} /> Parar gravação
                </button>
              ) : (
                <button key={t} type="button" className="vx-btn vx-btn-sm" style={ALVO} disabled={!!gravando} onClick={() => gravar(t)}>
                  {t === "video" ? <Video size={14} /> : <Mic size={14} />} Gravar {t === "video" ? "vídeo" : "áudio"}
                </button>
              )
            ))}
          </div>
          {gravando && <div role="status" style={{ fontSize: 12, color: "var(--red)", fontWeight: 600 }}>Gravando {gravando === "video" ? "vídeo" : "áudio"}…</div>}
        </div>
      )}

      {envios.map((e) => (
        <div key={e.tmp} style={{ marginTop: 8, fontSize: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}><span>{e.nome}</span><span className="vx-mut">{e.pct}%</span></div>
          <Barra pct={e.pct} rotulo={`Enviando ${e.nome}`} />
        </div>
      ))}

      {arquivos.length > 0 && (
        <ul style={{ listStyle: "none", padding: 0, margin: "10px 0 0", display: "grid", gap: 6 }}>
          {arquivos.map((a) => {
            const v = a.validacao || "pendente";
            return (
              <li key={a.id} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "8px 10px", border: "1px solid var(--border)", borderRadius: 10, background: "var(--surface)" }}>
                <FileText size={14} color="var(--ink-2)" aria-hidden="true" />
                <div style={{ flex: "1 1 140px", minWidth: 0 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.nome}</div>
                  <div className="vx-mut" style={{ fontSize: 11 }}>{tamanhoLegivel(a.tamanho)}{a.observacao ? ` · ${a.observacao}` : ""}</div>
                </div>
                <span style={{ fontWeight: 700, fontSize: 10.5, padding: "2px 8px", borderRadius: 99, color: COR_EVIDENCIA[v], background: FUNDO_EVIDENCIA[v] }}>
                  {STATUS_EVIDENCIA[v]?.nome || v}
                </span>
                <a className="vx-btn vx-btn-ghost vx-btn-sm" style={{ ...ALVO, minWidth: 44 }} href={`${API_URL}/api/leads/${lead.id}/ficha/arquivos/${a.id}`} target="_blank" rel="noopener noreferrer" aria-label={`Abrir ${a.nome}`}>
                  <ExternalLink size={14} />
                </a>
                {!desabilitado && (
                  <button type="button" className="vx-btn vx-btn-ghost vx-btn-sm" style={{ ...ALVO, minWidth: 44 }} aria-label={`Remover ${a.nome}`} onClick={() => onRemovido(a)}>
                    <Trash2 size={14} />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <div className="vx-mut" style={{ fontSize: 11, marginTop: 6 }}>
        {arquivos.length} de {minimo} {minimo === 1 ? "arquivo mínimo" : "arquivos mínimos"}
      </div>
    </div>
  );
}

// ── Campo de resposta (perguntas, dados, links) ─────────────────────────
function CampoResposta({ req, valor, desabilitado, onChange }) {
  const id = `req-${req.id}`;
  const v = valor ?? "";
  const erro = ["dados", "links"].includes(req.categoria) ? validarValor(req, valor) : "";
  const botaoOpcao = (ativo) => ({
    ...ALVO, minWidth: 44,
    background: ativo ? "var(--brand-50)" : "var(--surface)",
    border: `1px solid ${ativo ? "var(--brand)" : "var(--border)"}`,
    color: ativo ? "var(--brand)" : "var(--ink)",
  });
  const tipo = req.categoria === "perguntas" ? req.tipo : req.categoria === "links" ? "link" : `dado_${req.formato || "texto"}`;

  const rotulo = (
    <>
      {req.nome}
      {req.obrigatorio && <span style={{ color: "var(--red)" }} aria-hidden="true"> *</span>}
      {req.obrigatorio && <span className="vx-sr-only" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}> (obrigatório)</span>}
    </>
  );
  const descricao = req.descricao ? <div className="vx-mut" style={{ fontSize: 11.5, marginBottom: 6 }}>{req.descricao}</div> : null;

  if (tipo === "sim_nao" || tipo === "escolha_unica" || tipo === "multipla_escolha" || tipo === "escala") {
    const opcoes = tipo === "sim_nao" ? ["Sim", "Não"] : tipo === "escala" ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] : (req.opcoes || []);
    const multi = tipo === "multipla_escolha";
    const arr = Array.isArray(valor) ? valor : valor ? [valor] : [];
    return (
      <fieldset style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }} disabled={desabilitado}>
        <legend style={{ fontSize: 13, fontWeight: 500, marginBottom: 6, padding: 0 }}>{rotulo}</legend>
        {descricao}
        {tipo === "sim_nao" || tipo === "escala" ? (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }} role="radiogroup" aria-label={req.nome}>
            {opcoes.map((o) => {
              const ativo = String(v) === String(o);
              return (
                <button key={o} type="button" role="radio" aria-checked={ativo} className="vx-btn vx-btn-sm" style={botaoOpcao(ativo)}
                  onClick={() => onChange(ativo ? "" : o)}>{o}</button>
              );
            })}
          </div>
        ) : (
          <div style={{ display: "grid", gap: 4 }}>
            {opcoes.map((o, i) => {
              const marcado = multi ? arr.includes(o) : String(v) === String(o);
              const oid = `${id}-${i}`;
              return (
                <label key={o} htmlFor={oid} style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 44, fontSize: 13, cursor: desabilitado ? "default" : "pointer" }}>
                  <input id={oid} type={multi ? "checkbox" : "radio"} name={id} checked={marcado} style={{ width: 18, height: 18, accentColor: "var(--brand)" }}
                    onChange={() => onChange(multi ? (marcado ? arr.filter((x) => x !== o) : [...arr, o]) : o)} />
                  {o}
                </label>
              );
            })}
          </div>
        )}
      </fieldset>
    );
  }

  let campo;
  const comum = { id, className: "vx-input", disabled: desabilitado, style: { fontSize: 13, ...ALVO }, "aria-invalid": erro ? true : undefined, "aria-describedby": erro ? `${id}-erro` : undefined };
  if (tipo === "texto_longo") campo = <textarea {...comum} style={{ ...comum.style, minHeight: 80, resize: "vertical" }} value={v} onChange={(e) => onChange(e.target.value)} placeholder="Responda aqui..." />;
  else if (tipo === "menu_suspenso") campo = (
    <select {...comum} value={v} onChange={(e) => onChange(e.target.value)}>
      <option value="">Selecione...</option>
      {(req.opcoes || []).map((o) => <option key={o} value={o}>{o}</option>)}
    </select>
  );
  else if (tipo === "numero") campo = <input {...comum} type="number" inputMode="decimal" value={v} onChange={(e) => onChange(e.target.value)} placeholder="0" />;
  else if (tipo === "valor_monetario") campo = <input {...comum} type="number" inputMode="decimal" step="0.01" min="0" value={v} onChange={(e) => onChange(e.target.value)} placeholder="R$ 0,00" />;
  else if (tipo === "data" || tipo === "dado_data") campo = <input {...comum} type="date" value={v} onChange={(e) => onChange(e.target.value)} />;
  else if (tipo === "link") campo = <input {...comum} type="url" inputMode="url" value={v} onChange={(e) => onChange(e.target.value)} placeholder="https://" />;
  else if (tipo === "dado_email") campo = <input {...comum} type="email" inputMode="email" value={v} onChange={(e) => onChange(e.target.value)} placeholder="nome@empresa.com" />;
  else if (tipo === "dado_telefone") campo = <input {...comum} type="tel" inputMode="tel" value={v} onChange={(e) => onChange(e.target.value)} placeholder="(00) 00000-0000" />;
  else if (tipo === "dado_numero" || tipo === "dado_moeda") campo = <input {...comum} inputMode="decimal" value={v} onChange={(e) => onChange(e.target.value)} placeholder={tipo === "dado_moeda" ? "R$ 0,00" : "0"} />;
  else campo = <input {...comum} value={v} onChange={(e) => onChange(e.target.value)} placeholder="Responda aqui..." />;

  return (
    <div>
      <label htmlFor={id} style={{ display: "block", fontSize: 13, fontWeight: 500, marginBottom: 6 }}>{rotulo}</label>
      {descricao}
      {campo}
      {erro && <div id={`${id}-erro`} role="alert" style={{ fontSize: 11.5, color: "var(--red)", marginTop: 4 }}>{erro}</div>}
    </div>
  );
}

// ── Ficha completa ──────────────────────────────────────────────────────
// `dados`: conteúdo atual do detalhe do lead (vira a aba "Dados").
// `legado`: comportamento antigo, usado quando a campanha não tem a nova ficha.
export default function FichaQualificacaoLead({ lead, campanha, eu, empresa, aviso, dados, legado, onAtualizado, recarregar }) {
  const [resp, setResp] = useState(null); // resposta do GET
  const [carregando, setCarregando] = useState(true);
  const [aba, setAba] = useState("dados");
  const [respostas, setRespostas] = useState({});
  const [arquivos, setArquivos] = useState({});
  const [estadoSalvo, setEstadoSalvo] = useState(""); // "" | salvando | salvo | erro
  const [enviando, setEnviando] = useState(false);
  const [remunerando, setRemunerando] = useState(false);
  const [remunerado, setRemunerado] = useState(false);
  const pendentesRef = useRef({});
  const timerRef = useRef(null);
  const leadIdRef = useRef(lead?.id);
  const onAtualizadoRef = useRef(onAtualizado);
  onAtualizadoRef.current = onAtualizado;

  const aplicar = useCallback((r) => {
    setResp(r);
    setRespostas(r.ficha?.respostas || {});
    setArquivos(r.ficha?.arquivos || {});
  }, []);

  useEffect(() => {
    leadIdRef.current = lead?.id;
    setCarregando(true); setResp(null); setAba("dados"); setEstadoSalvo(""); setRemunerado(false);
    pendentesRef.current = {};
    if (!lead?.id) return;
    let vivo = true;
    api(`/leads/${lead.id}/ficha`).then((r) => {
      if (!vivo) return;
      if (r && !r.error) aplicar(r);
      setCarregando(false);
    });
    return () => { vivo = false; };
  }, [lead?.id, aplicar]);

  const salvarAgora = useCallback(async () => {
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
    const corpo = pendentesRef.current;
    const id = leadIdRef.current;
    if (!id || !Object.keys(corpo).length) return true;
    pendentesRef.current = {};
    setEstadoSalvo("salvando");
    const r = await apiPatch(`/leads/${id}/ficha`, { respostas: corpo });
    if (id !== leadIdRef.current) return true;
    if (!r || r.error) {
      pendentesRef.current = { ...corpo, ...pendentesRef.current };
      setEstadoSalvo("erro");
      return false;
    }
    setEstadoSalvo("salvo");
    setResp((p) => (p ? { ...p, status: r.status || p.status } : p));
    onAtualizadoRef.current?.({ qualificacaoStatus: r.status, qualificacaoPreenchimento: r.preenchimento });
    return true;
  }, []);

  // Ao sair do lead, grava o que ficou pendente.
  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    const corpo = pendentesRef.current;
    if (lead?.id && Object.keys(corpo).length) apiPatch(`/leads/${lead.id}/ficha`, { respostas: corpo });
    pendentesRef.current = {};
  }, [lead?.id]);

  const mudar = (reqId, valor) => {
    setRespostas((p) => ({ ...p, [reqId]: valor }));
    pendentesRef.current = { ...pendentesRef.current, [reqId]: valor };
    setEstadoSalvo("");
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(salvarAgora, 1000);
  };

  const fichaLocal = useMemo(() => ({ ...(resp?.ficha || {}), respostas, arquivos }), [resp, respostas, arquivos]);
  const requisitos = resp?.requisitos || [];
  const progresso = useMemo(() => progressoFicha(requisitos, fichaLocal), [requisitos, fichaLocal]);
  const visiveis = requisitos.filter((r) => requisitoVisivel(r, fichaLocal));
  const grupos = CATEGORIAS_QUALIFICACAO.map((c) => ({ ...c, itens: visiveis.filter((r) => r.categoria === c.id) })).filter((g) => g.itens.length);

  if (carregando) {
    return (
      <>
        {dados}
        <div className="vx-card vx-mut" style={{ padding: 16, fontSize: 12.5 }} role="status">Carregando ficha de qualificação…</div>
      </>
    );
  }
  if (!resp?.ativa) return <>{dados}{legado}</>;

  const podeEditar = !!resp.podeEditar;
  const status = resp.status || "nao_iniciado";
  const analise = resp.analise;
  const complementos = (resp.ficha?.complementos || []).filter((c) => !c.atendido);
  const historico = resp.historico || [];
  const valorRemuneracao = Number(campanha?.tarefas?.lead_qualificado) || 0;
  const podeRemunerar = status === "qualificado" && valorRemuneracao > 0 && !!eu?.id && !!empresa?.id;
  const L = resp.lead || lead;

  const enviarAnalise = async () => {
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
    pendentesRef.current = {};
    setEnviando(true);
    const r = await api(`/leads/${lead.id}/ficha/enviar`, { respostas });
    setEnviando(false);
    if (!r || r.error) return aviso?.(r?.error || "Não foi possível enviar a ficha para análise.");
    aplicar({ ...r, historico: resp.historico });
    api(`/leads/${lead.id}/ficha`).then((g) => { if (g && !g.error && leadIdRef.current === lead.id) setResp((p) => ({ ...p, historico: g.historico })); });
    const a = r.analise || {};
    onAtualizadoRef.current?.({ qualificacaoStatus: a.status || r.status, qualificacaoAderencia: a.aderencia ?? null, qualificacaoPreenchimento: a.preenchimento ?? r.progresso?.percentual });
    aviso?.(`Ficha analisada: ${STATUS_FICHA[a.status || r.status]?.nome || "concluída"}.`);
  };

  const registrarQualificado = async () => {
    if (!analise || status !== "qualificado") return;
    setRemunerando(true);
    let st = 0, corpo = null;
    try {
      const res = await fetch(`${API_URL}/api/submissions`, {
        method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include",
        body: JSON.stringify({
          sellerId: eu.id, companyId: empresa.id, campaignId: campanha.id, leadId: lead.id, tipo: "lead_qualificado",
          idempotencyKey: `lead_qualificado-${campanha.id}-${lead.id}`,
          prova: {
            cliente: L.nome || L.empresa || "", telefone: L.telefone || "",
            interesse: analise.resumo || "", necessidade: analise.resumoIA || analise.resumo || "",
            proximo_passo: analise.proximaAcaoTexto || "",
            qualificacao: { status: analise.status, aderencia: analise.aderencia, preenchimento: analise.preenchimento, analisadoEm: analise.analisadoEm },
            evidencias: [],
          },
        }),
      });
      st = res.status;
      corpo = await res.json().catch(() => null);
    } catch { corpo = null; }
    setRemunerando(false);
    if (st === 409 || (corpo?.duplicado)) { setRemunerado(true); return aviso?.(corpo?.duplicado ? "Esta atividade já foi registrada." : "Este lead qualificado já gerou uma remuneração nesta campanha."); }
    if (st === 422) return aviso?.(corpo?.error || "A remuneração só é liberada para leads com a qualificação aprovada.");
    if (!corpo || corpo.error) return aviso?.(corpo?.error || "Não foi possível registrar a atividade.");
    setRemunerado(true);
    recarregar?.();
    aviso?.({ ia_aprovado: "Lead qualificado registrado e aprovado pela análise automática.", revisao: "Lead qualificado registrado. Enviado para conferência da empresa." }[corpo.status] || "Lead qualificado registrado.");
  };

  const removerArquivo = async (req, a) => {
    if (!window.confirm(`Remover o arquivo "${a.nome}"?`)) return;
    const r = await apiDelete(`/leads/${lead.id}/ficha/arquivos/${a.id}`);
    if (r?.error) return aviso?.(r.error);
    setArquivos((p) => ({ ...p, [req.id]: (p[req.id] || []).filter((x) => x.id !== a.id) }));
  };

  const ABAS_FICHA = [
    { id: "dados", label: "Dados", Icon: Info },
    { id: "qualificacao", label: "Qualificação", Icon: ClipboardCheck },
    { id: "historico", label: "Histórico", Icon: History },
  ];

  return (
    <div>
      {/* Cabeçalho do lead */}
      <div className="vx-card" style={{ padding: 16, marginBottom: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 16 }}>{L.nome || L.empresa || "Lead sem nome"}</div>
            {L.nome && L.empresa && <div className="vx-mut" style={{ fontSize: 12 }}>{L.empresa}</div>}
            {nomeOrigem(L.origem || lead.origemLead) && <div className="vx-mut" style={{ fontSize: 11.5, marginTop: 4 }}>Origem: {nomeOrigem(L.origem || lead.origemLead)}</div>}
          </div>
          <StatusFichaChip status={status} aderencia={analise?.aderencia ?? null} />
        </div>
      </div>

      <div className="vx-tabs" role="tablist" aria-label="Detalhe do lead" style={{ margin: "0 0 14px", overflowX: "auto" }}>
        {ABAS_FICHA.map(({ id, label, Icon }) => (
          <button key={id} type="button" role="tab" id={`ficha-tab-${id}`} aria-selected={aba === id} aria-controls={`ficha-painel-${id}`}
            className="vx-tab" data-on={aba === id ? "1" : "0"} style={ALVO} onClick={() => setAba(id)}>
            <Icon size={13} style={{ marginRight: 4 }} aria-hidden="true" />{label}
          </button>
        ))}
      </div>

      {aba === "dados" && <div role="tabpanel" id="ficha-painel-dados" aria-labelledby="ficha-tab-dados">{dados}</div>}

      {aba === "historico" && (
        <div role="tabpanel" id="ficha-painel-historico" aria-labelledby="ficha-tab-historico" className="vx-card" style={{ padding: 16 }}>
          {historico.length === 0 ? (
            <p className="vx-mut" style={{ fontSize: 12.5, margin: 0 }}>Nenhum evento registrado para este lead.</p>
          ) : (
            <ol style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 0 }}>
              {historico.map((ev, i) => (
                <li key={i} style={{ display: "flex", gap: 10, padding: "10px 0", borderBottom: i < historico.length - 1 ? "1px solid var(--border)" : 0 }}>
                  <Clock size={14} color="var(--ink-2)" style={{ marginTop: 2, flexShrink: 0 }} aria-hidden="true" />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12.5, lineHeight: 1.5 }}>{descricaoEvento(ev)}</div>
                    <div className="vx-mut" style={{ fontSize: 11 }}>{dataHora(ev.criadoEm)}</div>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      {aba === "qualificacao" && (
        <div role="tabpanel" id="ficha-painel-qualificacao" aria-labelledby="ficha-tab-qualificacao">
          {complementos.length > 0 && (
            <div className="vx-card" role="alert" style={{ padding: 14, marginBottom: 14, border: "1px solid var(--amber-100)", background: "var(--amber-50)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 13, color: "var(--amber)", marginBottom: 6 }}>
                <AlertCircle size={14} /> Complemento solicitado pela empresa
              </div>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, lineHeight: 1.5 }}>
                {complementos.map((c, i) => <li key={i}>{c.mensagem}{c.em && <span className="vx-mut"> · {dataHora(c.em)}</span>}</li>)}
              </ul>
            </div>
          )}

          {analise && (
            <AnaliseCard analise={analise} status={status} podeRemunerar={podeRemunerar} valorRemuneracao={valorRemuneracao}
              remunerando={remunerando} remunerado={remunerado} onRegistrar={registrarQualificado} />
          )}

          <div className="vx-card" style={{ padding: 16, marginBottom: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
              <div style={{ fontWeight: 700, fontSize: 14, display: "flex", alignItems: "center", gap: 6 }}>
                <ClipboardCheck size={15} color="var(--brand)" /> Ficha de qualificação
              </div>
              <span role="status" aria-live="polite" style={{ fontSize: 11.5, fontWeight: 600, color: estadoSalvo === "erro" ? "var(--red)" : "var(--ink-2)", display: "inline-flex", alignItems: "center", gap: 4 }}>
                {estadoSalvo === "salvando" && "Salvando…"}
                {estadoSalvo === "salvo" && <><CheckCircle size={12} color="var(--green-700)" /> Salvo</>}
                {estadoSalvo === "erro" && "Não foi possível salvar. Tente de novo."}
              </span>
            </div>
            <div style={{ fontSize: 12.5, marginBottom: 6 }}><b>{progresso.preenchidos}</b> de <b>{progresso.total}</b> itens preenchidos</div>
            <Barra pct={progresso.percentual} rotulo="Progresso da ficha" />
            {progresso.obrigatoriosFaltando.length > 0 && (
              <div className="vx-mut" style={{ fontSize: 11.5, marginTop: 6 }}>
                {progresso.obrigatoriosFaltando.length} {progresso.obrigatoriosFaltando.length === 1 ? "item obrigatório pendente" : "itens obrigatórios pendentes"}
              </div>
            )}
            {!podeEditar && (
              <div className="vx-notice" style={{ marginTop: 10, fontSize: 12 }}>Você pode visualizar esta ficha, mas não editá-la.</div>
            )}
          </div>

          {grupos.length === 0 && (
            <div className="vx-card vx-mut" style={{ padding: 16, fontSize: 12.5, marginBottom: 14 }}>A empresa ainda não definiu itens para esta ficha.</div>
          )}

          {grupos.map((g) => (
            <section key={g.id} className="vx-card" style={{ padding: 16, marginBottom: 14 }} aria-labelledby={`grupo-${g.id}`}>
              <h3 id={`grupo-${g.id}`} style={{ fontWeight: 700, fontSize: 13.5, margin: 0 }}>{g.titulo}</h3>
              <div className="vx-mut" style={{ fontSize: 11.5, marginBottom: 12 }}>{g.descricao}</div>
              <div style={{ display: "grid", gap: 18 }}>
                {g.itens.map((req) => {
                  if (["documentos", "fotos", "midias"].includes(req.categoria)) {
                    const lista = arquivos[req.id] || [];
                    const minimo = Number(req.minimo) || 1;
                    return (
                      <div key={req.id}>
                        <div style={{ fontSize: 13, fontWeight: 500, marginBottom: 2 }}>
                          {req.nome}{req.obrigatorio && <span style={{ color: "var(--red)" }}> *</span>}
                        </div>
                        <div className="vx-mut" style={{ fontSize: 11.5, marginBottom: 8 }}>
                          {req.obrigatorio ? "Obrigatório" : "Opcional"} · mínimo de {minimo} {minimo === 1 ? "arquivo" : "arquivos"}
                          {req.descricao ? ` · ${req.descricao}` : ""}
                        </div>
                        <CampoArquivos req={req} lead={lead} arquivos={lista} desabilitado={!podeEditar} aviso={aviso}
                          onAdicionado={(a) => setArquivos((p) => ({ ...p, [req.id]: [...(p[req.id] || []), a] }))}
                          onRemovido={(a) => removerArquivo(req, a)} />
                      </div>
                    );
                  }
                  return <CampoResposta key={req.id} req={req} valor={respostas[req.id]} desabilitado={!podeEditar} onChange={(v) => mudar(req.id, v)} />;
                })}
              </div>
            </section>
          ))}

          {podeEditar && grupos.length > 0 && (
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "flex-end", marginBottom: 14 }}>
              <button type="button" className="vx-btn" style={ALVO} disabled={estadoSalvo === "salvando"} onClick={async () => {
                const ok = await salvarAgora();
                if (ok) { setEstadoSalvo("salvo"); aviso?.("Progresso salvo."); } else aviso?.("Não foi possível salvar o progresso.");
              }}>
                <Save size={15} /> Salvar progresso
              </button>
              <button type="button" className="vx-btn vx-btn-primary" style={ALVO} disabled={enviando} onClick={enviarAnalise}>
                <Send size={15} /> {enviando ? "Enviando…" : "Enviar para análise"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
