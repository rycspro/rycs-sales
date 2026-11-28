import { useState, useRef } from "react";
import {
  Info, ToggleLeft, ToggleRight, HelpCircle, FileText, Image, Video, Database, Link2,
  Plus, Trash2, GripVertical, Copy, Pencil, ChevronDown, ChevronUp, Sparkles,
  ClipboardList, Settings, Check, X, Layers, AlertCircle,
} from "lucide-react";
import { api } from "../../lib/api.js";
import {
  CATEGORIAS_QUALIFICACAO, TIPOS_RESPOSTA_COMPLETO, TIPOS_DADO,
  criarPergunta, criarDocumento, criarFoto, criarAudio, criarDado, criarLink, criarConfigQualificacao,
} from "../../../shared/qualificacaoLeads.js";

const ICONE_CATEGORIA = {
  perguntas: HelpCircle, documentos: FileText, fotos: Image,
  audios: Video, dados: Database, links: Link2,
};

function ToggleRow({ ativo, onChange, titulo, descricao }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "14px 16px", background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 11 }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 600, fontSize: 13.5, color: "var(--ink)" }}>{titulo}</div>
        {descricao && <div className="vx-mut" style={{ fontSize: 12, marginTop: 2 }}>{descricao}</div>}
      </div>
      <button type="button" onClick={() => onChange(!ativo)} style={{ background: "none", border: "none", cursor: "pointer", padding: 0, color: ativo ? "var(--brand)" : "var(--muted-2)", flexShrink: 0 }} aria-pressed={ativo}>
        {ativo ? <ToggleRight size={28} /> : <ToggleLeft size={28} />}
      </button>
    </div>
  );
}

function CardCategoria({ cat, selecionada, onToggle }) {
  const Icone = ICONE_CATEGORIA[cat.id] || HelpCircle;
  return (
    <button type="button" onClick={onToggle} style={{
      display: "flex", flexDirection: "column", gap: 8, padding: "13px 14px",
      border: `1.5px solid ${selecionada ? "var(--brand)" : "var(--border)"}`,
      background: selecionada ? "var(--brand-50)" : "var(--surface)",
      borderRadius: 11, cursor: "pointer", textAlign: "left", position: "relative",
      transition: "border-color .15s, background .15s",
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div style={{ width: 32, height: 32, borderRadius: 8, background: selecionada ? "var(--brand-100)" : "var(--surface-2)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Icone size={16} color={selecionada ? "var(--brand)" : "var(--muted)"} />
        </div>
        <div style={{ width: 18, height: 18, borderRadius: "50%", border: `1.5px solid ${selecionada ? "var(--brand)" : "var(--border)"}`, background: selecionada ? "var(--brand)" : "transparent", display: "flex", alignItems: "center", justifyContent: "center" }}>
          {selecionada && <Check size={10} color="#fff" />}
        </div>
      </div>
      <div>
        <div style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)", lineHeight: 1.3 }}>{cat.nome}</div>
        <div className="vx-mut" style={{ fontSize: 11, lineHeight: 1.4, marginTop: 2 }}>{cat.desc}</div>
      </div>
    </button>
  );
}

// ── Questionário ────────────────────────────────────────────────────────
function ConfigPerguntas({ perguntas, onChange }) {
  const [modo, setModo] = useState(null); // null | "individual" | "massa"
  const [massa, setMassa] = useState("");
  const [formatoMassa, setFormatoMassa] = useState("texto_curto");
  const [todasObrig, setTodasObrig] = useState(false);
  const [editandoIdx, setEditandoIdx] = useState(null);

  const contarLinhas = (txt) => txt.split("\n").map((l) => l.trim()).filter(Boolean).length;

  const adicionarEmMassa = () => {
    const linhas = massa.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!linhas.length) return;
    const novas = linhas.map((linha, i) => {
      const textoLimpo = linha.replace(/^[\d]+[.)]\s*/, "").replace(/^[-•]\s*/, "").trim();
      return criarPergunta({ texto: textoLimpo, tipo: formatoMassa, obrigatoria: todasObrig, ordem: perguntas.length + i + 1 });
    });
    onChange([...perguntas, ...novas]);
    setMassa(""); setModo(null);
  };

  const adicionarIndividual = () => {
    onChange([...perguntas, criarPergunta({ ordem: perguntas.length + 1 })]);
    setEditandoIdx(perguntas.length);
    setModo(null);
  };

  const atualizar = (idx, campo, valor) => {
    const novas = perguntas.map((p, i) => i === idx ? { ...p, [campo]: valor } : p);
    onChange(novas);
  };
  const remover = (idx) => { onChange(perguntas.filter((_, i) => i !== idx)); if (editandoIdx === idx) setEditandoIdx(null); };
  const duplicar = (idx) => {
    const copia = { ...perguntas[idx], id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, ordem: perguntas.length + 1 };
    const novas = [...perguntas]; novas.splice(idx + 1, 0, copia); onChange(novas);
  };

  const precisaOpcoes = (tipo) => ["escolha_unica", "multipla_escolha", "menu_suspenso"].includes(tipo);

  return (
    <div className="vx-card" style={{ padding: 18, marginTop: 10 }}>
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontWeight: 700, fontSize: 14, color: "var(--ink)" }}>Questionário de qualificação</div>
        <div className="vx-mut" style={{ fontSize: 12, marginTop: 2 }}>Perguntas que deverão ser respondidas para cada lead.</div>
      </div>

      {/* Ações rápidas */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 14 }}>
        {[
          { id: "massa", Icon: Layers, label: "Adicionar em massa" },
          { id: "individual", Icon: Plus, label: "Adicionar pergunta" },
          { id: "ia", Icon: Sparkles, label: "Gerar com IA" },
        ].map(({ id, Icon, label }) => (
          <button key={id} type="button" className="vx-btn vx-btn-sm" style={{ display: "flex", alignItems: "center", gap: 6, justifyContent: "center", minHeight: 38, fontSize: 12, background: modo === id ? "var(--brand-50)" : undefined, borderColor: modo === id ? "var(--brand)" : undefined, color: modo === id ? "var(--brand)" : undefined }}
            onClick={() => { if (id === "individual") { adicionarIndividual(); } else { setModo(modo === id ? null : id); } }}>
            <Icon size={13} />{label}
          </button>
        ))}
      </div>

      {/* Adicionar em massa */}
      {modo === "massa" && (
        <div style={{ padding: 14, background: "var(--surface-2)", borderRadius: 10, marginBottom: 14, border: "1px solid var(--border)" }}>
          <div className="vx-mut" style={{ fontSize: 11.5, marginBottom: 8 }}>Insira uma pergunta por linha. A IA detectará o formato automaticamente.</div>
          <textarea className="vx-input" style={{ minHeight: 110, fontFamily: "inherit", fontSize: 13, resize: "vertical" }}
            value={massa} onChange={(e) => setMassa(e.target.value)} placeholder={"Exemplo:\nO cliente tem interesse no produto?\nQual o orçamento disponível?\nQual o prazo para decisão?"} />
          {massa.trim() && <div className="vx-mut" style={{ fontSize: 11, marginTop: 4 }}>{contarLinhas(massa)} pergunta(s) identificada(s)</div>}
          <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10, flexWrap: "wrap" }}>
            <select className="vx-input" style={{ flex: 1, minWidth: 150, fontSize: 12 }} value={formatoMassa} onChange={(e) => setFormatoMassa(e.target.value)}>
              {TIPOS_RESPOSTA_COMPLETO.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </select>
            <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, cursor: "pointer", whiteSpace: "nowrap" }}>
              <input type="checkbox" checked={todasObrig} onChange={(e) => setTodasObrig(e.target.checked)} /> Todas obrigatórias
            </label>
            <button type="button" className="vx-btn vx-btn-sm" onClick={() => setMassa("")} style={{ color: "var(--muted)" }}>Limpar</button>
            <button type="button" className="vx-btn vx-btn-sm vx-btn-primary" disabled={!massa.trim()} onClick={adicionarEmMassa}>
              Adicionar {contarLinhas(massa) > 0 ? `${contarLinhas(massa)} perguntas` : ""}
            </button>
          </div>
        </div>
      )}

      {/* Lista de perguntas */}
      {perguntas.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {perguntas.map((p, idx) => (
            <div key={p.id} style={{ border: `1px solid ${editandoIdx === idx ? "var(--brand)" : "var(--border)"}`, borderRadius: 9, background: "var(--surface)", overflow: "hidden" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "9px 12px" }}>
                <GripVertical size={14} color="var(--muted-2)" style={{ cursor: "grab", flexShrink: 0 }} />
                <span className="vx-mut" style={{ fontSize: 11, minWidth: 18, flexShrink: 0 }}>{idx + 1}.</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 500, color: "var(--ink)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.texto || <span className="vx-mut">Sem texto</span>}</div>
                  <div className="vx-mut" style={{ fontSize: 11, marginTop: 1 }}>
                    {TIPOS_RESPOSTA_COMPLETO.find((t) => t.id === p.tipo)?.nome || p.tipo}
                    {p.obrigatoria && <span style={{ marginLeft: 6, color: "#dc2626" }}>• Obrigatória</span>}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                  <button type="button" className="vx-btn vx-btn-ghost vx-btn-sm" style={{ padding: "4px 6px" }} title="Editar" onClick={() => setEditandoIdx(editandoIdx === idx ? null : idx)}><Pencil size={13} /></button>
                  <button type="button" className="vx-btn vx-btn-ghost vx-btn-sm" style={{ padding: "4px 6px" }} title="Duplicar" onClick={() => duplicar(idx)}><Copy size={13} /></button>
                  <button type="button" className="vx-btn vx-btn-ghost vx-btn-sm" style={{ padding: "4px 6px", color: "var(--red, #dc2626)" }} title="Remover" onClick={() => remover(idx)}><Trash2 size={13} /></button>
                </div>
              </div>
              {editandoIdx === idx && (
                <div style={{ padding: "10px 14px 14px", borderTop: "1px solid var(--border)", background: "var(--surface-2)" }}>
                  <div className="vx-label">Texto da pergunta</div>
                  <input className="vx-input" style={{ marginBottom: 8, fontSize: 13 }} value={p.texto} placeholder="Texto da pergunta..."
                    onChange={(e) => atualizar(idx, "texto", e.target.value)} />
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <label style={{ flex: 1, minWidth: 160 }}>
                      <div className="vx-label">Formato da resposta</div>
                      <select className="vx-input" style={{ fontSize: 12 }} value={p.tipo} onChange={(e) => atualizar(idx, "tipo", e.target.value)}>
                        {TIPOS_RESPOSTA_COMPLETO.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
                      </select>
                    </label>
                    <label style={{ display: "flex", alignItems: "flex-end", gap: 5, fontSize: 12, cursor: "pointer", paddingBottom: 2 }}>
                      <input type="checkbox" checked={!!p.obrigatoria} onChange={(e) => atualizar(idx, "obrigatoria", e.target.checked)} /> Obrigatória
                    </label>
                  </div>
                  {precisaOpcoes(p.tipo) && (
                    <label style={{ display: "block", marginTop: 8 }}>
                      <div className="vx-label">Alternativas (separadas por vírgula)</div>
                      <input className="vx-input" style={{ fontSize: 12 }} value={(p.opcoes || []).join(", ")} placeholder="Opção 1, Opção 2, Opção 3"
                        onChange={(e) => atualizar(idx, "opcoes", e.target.value.split(",").map((s) => s.trim()).filter(Boolean))} />
                    </label>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {!perguntas.length && (
        <div className="vx-mut" style={{ fontSize: 12, textAlign: "center", padding: "16px 0" }}>
          Nenhuma pergunta adicionada. Use as opções acima para começar.
        </div>
      )}
    </div>
  );
}

// ── Documentos ──────────────────────────────────────────────────────────
function ConfigDocumentos({ documentos, onChange }) {
  const [editandoId, setEditandoId] = useState(null);
  const adicionar = () => {
    const novo = criarDocumento();
    onChange([...documentos, novo]);
    setEditandoId(novo.id);
  };
  const atualizar = (id, campo, valor) => onChange(documentos.map((d) => d.id === id ? { ...d, [campo]: valor } : d));
  const remover = (id) => { onChange(documentos.filter((d) => d.id !== id)); if (editandoId === id) setEditandoId(null); };

  return (
    <div className="vx-card" style={{ padding: 18, marginTop: 10 }}>
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontWeight: 700, fontSize: 14, color: "var(--ink)" }}>Documentos solicitados</div>
        <div className="vx-mut" style={{ fontSize: 12, marginTop: 2 }}>Defina quais arquivos deverão ser coletados de cada cliente.</div>
      </div>
      {documentos.map((d) => (
        <div key={d.id} style={{ border: `1px solid ${editandoId === d.id ? "var(--brand)" : "var(--border)"}`, borderRadius: 9, marginBottom: 8, background: "var(--surface)", overflow: "hidden" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "9px 12px" }}>
            <FileText size={14} color="var(--muted)" style={{ flexShrink: 0 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 500, color: "var(--ink)" }}>{d.nome || <span className="vx-mut">Novo documento</span>}</div>
              <div className="vx-mut" style={{ fontSize: 11 }}>{d.obrigatorio ? "Obrigatório" : "Opcional"} · Mín. {d.quantidadeMinima || 1} arquivo(s)</div>
            </div>
            <div style={{ display: "flex", gap: 4 }}>
              <button type="button" className="vx-btn vx-btn-ghost vx-btn-sm" style={{ padding: "4px 6px" }} onClick={() => setEditandoId(editandoId === d.id ? null : d.id)}><Pencil size={13} /></button>
              <button type="button" className="vx-btn vx-btn-ghost vx-btn-sm" style={{ padding: "4px 6px", color: "var(--red, #dc2626)" }} onClick={() => remover(d.id)}><Trash2 size={13} /></button>
            </div>
          </div>
          {editandoId === d.id && (
            <div style={{ padding: "10px 14px 14px", borderTop: "1px solid var(--border)", background: "var(--surface-2)", display: "grid", gap: 8 }}>
              <label><div className="vx-label">Nome do documento</div>
                <input className="vx-input" style={{ fontSize: 13 }} value={d.nome} placeholder="Ex.: Conta de energia" onChange={(e) => atualizar(d.id, "nome", e.target.value)} /></label>
              <label><div className="vx-label">Descrição e orientações</div>
                <textarea className="vx-input" style={{ fontSize: 12, minHeight: 60, resize: "vertical" }} value={d.descricao} placeholder="Como o profissional deve coletar este documento..." onChange={(e) => atualizar(d.id, "descricao", e.target.value)} /></label>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <label style={{ flex: 1, minWidth: 140 }}><div className="vx-label">Qtd. mínima de arquivos</div>
                  <input className="vx-input vx-mono" type="number" min="1" max="20" style={{ fontSize: 12 }} value={d.quantidadeMinima || 1} onChange={(e) => atualizar(d.id, "quantidadeMinima", Math.max(1, Number(e.target.value)))} /></label>
                <label style={{ display: "flex", alignItems: "flex-end", gap: 5, fontSize: 12, cursor: "pointer", paddingBottom: 2 }}>
                  <input type="checkbox" checked={!!d.obrigatorio} onChange={(e) => atualizar(d.id, "obrigatorio", e.target.checked)} /> Obrigatório</label>
              </div>
              <label><div className="vx-label">Critério de validação (opcional)</div>
                <input className="vx-input" style={{ fontSize: 12 }} value={d.criterioValidacao || ""} placeholder="Ex.: Deve estar no nome do responsável" onChange={(e) => atualizar(d.id, "criterioValidacao", e.target.value)} /></label>
            </div>
          )}
        </div>
      ))}
      <button type="button" className="vx-btn vx-btn-sm" style={{ marginTop: 4, width: "100%" }} onClick={adicionar}>
        <Plus size={13} /> Adicionar documento solicitado
      </button>
    </div>
  );
}

// ── Fotos ───────────────────────────────────────────────────────────────
function ConfigFotos({ fotos, onChange }) {
  const [editandoId, setEditandoId] = useState(null);
  const adicionar = () => { const novo = criarFoto(); onChange([...fotos, novo]); setEditandoId(novo.id); };
  const atualizar = (id, campo, valor) => onChange(fotos.map((f) => f.id === id ? { ...f, [campo]: valor } : f));
  const remover = (id) => { onChange(fotos.filter((f) => f.id !== id)); if (editandoId === id) setEditandoId(null); };

  return (
    <div className="vx-card" style={{ padding: 18, marginTop: 10 }}>
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontWeight: 700, fontSize: 14, color: "var(--ink)" }}>Fotos e evidências visuais</div>
        <div className="vx-mut" style={{ fontSize: 12, marginTop: 2 }}>Solicite registros visuais necessários para avaliar o cliente.</div>
      </div>
      {fotos.map((f) => (
        <div key={f.id} style={{ border: `1px solid ${editandoId === f.id ? "var(--brand)" : "var(--border)"}`, borderRadius: 9, marginBottom: 8, background: "var(--surface)", overflow: "hidden" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "9px 12px" }}>
            <Image size={14} color="var(--muted)" style={{ flexShrink: 0 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 500, color: "var(--ink)" }}>{f.nome || <span className="vx-mut">Nova evidência</span>}</div>
              <div className="vx-mut" style={{ fontSize: 11 }}>{f.obrigatorio ? "Obrigatório" : "Opcional"} · Mín. {f.quantidadeMinima || 1} foto(s)</div>
            </div>
            <div style={{ display: "flex", gap: 4 }}>
              <button type="button" className="vx-btn vx-btn-ghost vx-btn-sm" style={{ padding: "4px 6px" }} onClick={() => setEditandoId(editandoId === f.id ? null : f.id)}><Pencil size={13} /></button>
              <button type="button" className="vx-btn vx-btn-ghost vx-btn-sm" style={{ padding: "4px 6px", color: "var(--red, #dc2626)" }} onClick={() => remover(f.id)}><Trash2 size={13} /></button>
            </div>
          </div>
          {editandoId === f.id && (
            <div style={{ padding: "10px 14px 14px", borderTop: "1px solid var(--border)", background: "var(--surface-2)", display: "grid", gap: 8 }}>
              <label><div className="vx-label">O que precisa ser fotografado?</div>
                <input className="vx-input" style={{ fontSize: 13 }} value={f.nome} placeholder="Ex.: Fachada do estabelecimento" onChange={(e) => atualizar(f.id, "nome", e.target.value)} /></label>
              <label><div className="vx-label">Instruções</div>
                <textarea className="vx-input" style={{ fontSize: 12, minHeight: 60, resize: "vertical" }} value={f.instrucoes} placeholder="O que deve aparecer na imagem..." onChange={(e) => atualizar(f.id, "instrucoes", e.target.value)} /></label>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <label style={{ flex: 1, minWidth: 140 }}><div className="vx-label">Qtd. mínima de fotos</div>
                  <input className="vx-input vx-mono" type="number" min="1" style={{ fontSize: 12 }} value={f.quantidadeMinima || 1} onChange={(e) => atualizar(f.id, "quantidadeMinima", Math.max(1, Number(e.target.value)))} /></label>
                <label style={{ display: "flex", alignItems: "flex-end", gap: 5, fontSize: 12, cursor: "pointer", paddingBottom: 2 }}>
                  <input type="checkbox" checked={!!f.obrigatorio} onChange={(e) => atualizar(f.id, "obrigatorio", e.target.checked)} /> Obrigatório</label>
              </div>
            </div>
          )}
        </div>
      ))}
      <button type="button" className="vx-btn vx-btn-sm" style={{ marginTop: 4, width: "100%" }} onClick={adicionar}>
        <Plus size={13} /> Adicionar evidência solicitada
      </button>
    </div>
  );
}

// ── Áudios ──────────────────────────────────────────────────────────────
function ConfigAudios({ audios, onChange }) {
  const [editandoId, setEditandoId] = useState(null);
  const adicionar = () => { const novo = criarAudio(); onChange([...audios, novo]); setEditandoId(novo.id); };
  const atualizar = (id, campo, valor) => onChange(audios.map((a) => a.id === id ? { ...a, [campo]: valor } : a));
  const remover = (id) => { onChange(audios.filter((a) => a.id !== id)); if (editandoId === id) setEditandoId(null); };

  return (
    <div className="vx-card" style={{ padding: 18, marginTop: 10 }}>
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontWeight: 700, fontSize: 14, color: "var(--ink)" }}>Áudios e vídeos</div>
        <div className="vx-mut" style={{ fontSize: 12, marginTop: 2 }}>Registros de demonstrações, visitas técnicas e outros conteúdos relevantes.</div>
      </div>
      {audios.map((a) => (
        <div key={a.id} style={{ border: `1px solid ${editandoId === a.id ? "var(--brand)" : "var(--border)"}`, borderRadius: 9, marginBottom: 8, background: "var(--surface)", overflow: "hidden" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "9px 12px" }}>
            <Video size={14} color="var(--muted)" style={{ flexShrink: 0 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 500, color: "var(--ink)" }}>{a.nome || <span className="vx-mut">Novo registro</span>}</div>
              <div className="vx-mut" style={{ fontSize: 11 }}>{a.obrigatorio ? "Obrigatório" : "Opcional"} · {a.formato === "audio" ? "Áudio" : a.formato === "video" ? "Vídeo" : "Áudio ou vídeo"}</div>
            </div>
            <div style={{ display: "flex", gap: 4 }}>
              <button type="button" className="vx-btn vx-btn-ghost vx-btn-sm" style={{ padding: "4px 6px" }} onClick={() => setEditandoId(editandoId === a.id ? null : a.id)}><Pencil size={13} /></button>
              <button type="button" className="vx-btn vx-btn-ghost vx-btn-sm" style={{ padding: "4px 6px", color: "var(--red, #dc2626)" }} onClick={() => remover(a.id)}><Trash2 size={13} /></button>
            </div>
          </div>
          {editandoId === a.id && (
            <div style={{ padding: "10px 14px 14px", borderTop: "1px solid var(--border)", background: "var(--surface-2)", display: "grid", gap: 8 }}>
              <label><div className="vx-label">Nome do registro</div>
                <input className="vx-input" style={{ fontSize: 13 }} value={a.nome} placeholder="Ex.: Demonstração do equipamento" onChange={(e) => atualizar(a.id, "nome", e.target.value)} /></label>
              <label><div className="vx-label">Orientações para gravação ou coleta</div>
                <textarea className="vx-input" style={{ fontSize: 12, minHeight: 60, resize: "vertical" }} value={a.instrucoes} onChange={(e) => atualizar(a.id, "instrucoes", e.target.value)} /></label>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <label style={{ flex: 1, minWidth: 140 }}>
                  <div className="vx-label">Formato aceito</div>
                  <select className="vx-input" style={{ fontSize: 12 }} value={a.formato} onChange={(e) => atualizar(a.id, "formato", e.target.value)}>
                    <option value="ambos">Áudio ou vídeo</option>
                    <option value="audio">Apenas áudio</option>
                    <option value="video">Apenas vídeo</option>
                  </select>
                </label>
                <label style={{ display: "flex", alignItems: "flex-end", gap: 5, fontSize: 12, cursor: "pointer", paddingBottom: 2 }}>
                  <input type="checkbox" checked={!!a.obrigatorio} onChange={(e) => atualizar(a.id, "obrigatorio", e.target.checked)} /> Obrigatório</label>
              </div>
            </div>
          )}
        </div>
      ))}
      <button type="button" className="vx-btn vx-btn-sm" style={{ marginTop: 4, width: "100%" }} onClick={adicionar}>
        <Plus size={13} /> Adicionar registro solicitado
      </button>
    </div>
  );
}

// ── Dados complementares ────────────────────────────────────────────────
function ConfigDados({ dados, onChange }) {
  const [editandoId, setEditandoId] = useState(null);
  const adicionar = () => { const novo = criarDado(); onChange([...dados, novo]); setEditandoId(novo.id); };
  const atualizar = (id, campo, valor) => onChange(dados.map((d) => d.id === id ? { ...d, [campo]: valor } : d));
  const remover = (id) => { onChange(dados.filter((d) => d.id !== id)); if (editandoId === id) setEditandoId(null); };

  return (
    <div className="vx-card" style={{ padding: 18, marginTop: 10 }}>
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontWeight: 700, fontSize: 14, color: "var(--ink)" }}>Dados complementares</div>
        <div className="vx-mut" style={{ fontSize: 12, marginTop: 2 }}>Campos personalizados de coleta de dados do cliente.</div>
      </div>
      {dados.map((d) => (
        <div key={d.id} style={{ border: `1px solid ${editandoId === d.id ? "var(--brand)" : "var(--border)"}`, borderRadius: 9, marginBottom: 8, background: "var(--surface)", overflow: "hidden" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "9px 12px" }}>
            <Database size={14} color="var(--muted)" style={{ flexShrink: 0 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 500, color: "var(--ink)" }}>{d.nome || <span className="vx-mut">Nova informação</span>}</div>
              <div className="vx-mut" style={{ fontSize: 11 }}>{TIPOS_DADO.find((t) => t.id === d.formato)?.nome || "Texto"} · {d.obrigatorio ? "Obrigatório" : "Opcional"}</div>
            </div>
            <div style={{ display: "flex", gap: 4 }}>
              <button type="button" className="vx-btn vx-btn-ghost vx-btn-sm" style={{ padding: "4px 6px" }} onClick={() => setEditandoId(editandoId === d.id ? null : d.id)}><Pencil size={13} /></button>
              <button type="button" className="vx-btn vx-btn-ghost vx-btn-sm" style={{ padding: "4px 6px", color: "var(--red, #dc2626)" }} onClick={() => remover(d.id)}><Trash2 size={13} /></button>
            </div>
          </div>
          {editandoId === d.id && (
            <div style={{ padding: "10px 14px 14px", borderTop: "1px solid var(--border)", background: "var(--surface-2)", display: "grid", gap: 8 }}>
              <label><div className="vx-label">Nome da informação</div>
                <input className="vx-input" style={{ fontSize: 13 }} value={d.nome} placeholder="Ex.: Faturamento mensal" onChange={(e) => atualizar(d.id, "nome", e.target.value)} /></label>
              <label><div className="vx-label">Descrição</div>
                <input className="vx-input" style={{ fontSize: 12 }} value={d.descricao} placeholder="Instrução para o profissional..." onChange={(e) => atualizar(d.id, "descricao", e.target.value)} /></label>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <label style={{ flex: 1, minWidth: 140 }}><div className="vx-label">Formato</div>
                  <select className="vx-input" style={{ fontSize: 12 }} value={d.formato} onChange={(e) => atualizar(d.id, "formato", e.target.value)}>
                    {TIPOS_DADO.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
                  </select>
                </label>
                <label style={{ display: "flex", alignItems: "flex-end", gap: 5, fontSize: 12, cursor: "pointer", paddingBottom: 2 }}>
                  <input type="checkbox" checked={!!d.obrigatorio} onChange={(e) => atualizar(d.id, "obrigatorio", e.target.checked)} /> Obrigatório</label>
              </div>
              {d.formato === "selecao" && (
                <label><div className="vx-label">Opções (separadas por vírgula)</div>
                  <input className="vx-input" style={{ fontSize: 12 }} value={(d.opcoes || []).join(", ")} placeholder="Opção 1, Opção 2..."
                    onChange={(e) => atualizar(d.id, "opcoes", e.target.value.split(",").map((s) => s.trim()).filter(Boolean))} /></label>
              )}
            </div>
          )}
        </div>
      ))}
      <button type="button" className="vx-btn vx-btn-sm" style={{ marginTop: 4, width: "100%" }} onClick={adicionar}>
        <Plus size={13} /> Adicionar informação
      </button>
    </div>
  );
}

// ── Links ───────────────────────────────────────────────────────────────
function ConfigLinks({ links, onChange }) {
  const [editandoId, setEditandoId] = useState(null);
  const adicionar = () => { const novo = criarLink(); onChange([...links, novo]); setEditandoId(novo.id); };
  const atualizar = (id, campo, valor) => onChange(links.map((l) => l.id === id ? { ...l, [campo]: valor } : l));
  const remover = (id) => { onChange(links.filter((l) => l.id !== id)); if (editandoId === id) setEditandoId(null); };

  return (
    <div className="vx-card" style={{ padding: 18, marginTop: 10 }}>
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontWeight: 700, fontSize: 14, color: "var(--ink)" }}>Links e referências</div>
        <div className="vx-mut" style={{ fontSize: 12, marginTop: 2 }}>Sites, redes sociais e outros links do cliente.</div>
      </div>
      {links.map((l) => (
        <div key={l.id} style={{ border: `1px solid ${editandoId === l.id ? "var(--brand)" : "var(--border)"}`, borderRadius: 9, marginBottom: 8, background: "var(--surface)", overflow: "hidden" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "9px 12px" }}>
            <Link2 size={14} color="var(--muted)" style={{ flexShrink: 0 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 500, color: "var(--ink)" }}>{l.nome || <span className="vx-mut">Novo link</span>}</div>
              <div className="vx-mut" style={{ fontSize: 11 }}>{l.obrigatorio ? "Obrigatório" : "Opcional"}</div>
            </div>
            <div style={{ display: "flex", gap: 4 }}>
              <button type="button" className="vx-btn vx-btn-ghost vx-btn-sm" style={{ padding: "4px 6px" }} onClick={() => setEditandoId(editandoId === l.id ? null : l.id)}><Pencil size={13} /></button>
              <button type="button" className="vx-btn vx-btn-ghost vx-btn-sm" style={{ padding: "4px 6px", color: "var(--red, #dc2626)" }} onClick={() => remover(l.id)}><Trash2 size={13} /></button>
            </div>
          </div>
          {editandoId === l.id && (
            <div style={{ padding: "10px 14px 14px", borderTop: "1px solid var(--border)", background: "var(--surface-2)", display: "grid", gap: 8 }}>
              <label><div className="vx-label">Nome</div>
                <input className="vx-input" style={{ fontSize: 13 }} value={l.nome} placeholder="Ex.: Site da empresa" onChange={(e) => atualizar(l.id, "nome", e.target.value)} /></label>
              <label><div className="vx-label">Descrição</div>
                <input className="vx-input" style={{ fontSize: 12 }} value={l.descricao} placeholder="Instrução adicional..." onChange={(e) => atualizar(l.id, "descricao", e.target.value)} /></label>
              <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, cursor: "pointer" }}>
                <input type="checkbox" checked={!!l.obrigatorio} onChange={(e) => atualizar(l.id, "obrigatorio", e.target.checked)} /> Obrigatório</label>
            </div>
          )}
        </div>
      ))}
      <button type="button" className="vx-btn vx-btn-sm" style={{ marginTop: 4, width: "100%" }} onClick={adicionar}>
        <Plus size={13} /> Adicionar referência
      </button>
    </div>
  );
}

// ── Inteligência de qualificação ────────────────────────────────────────
function InteligenciaQualificacao({ config, onChange, rascunhoId }) {
  const [gerandoCriterios, setGerandoCriterios] = useState(false);
  const [configAvancadaAberta, setConfigAvancadaAberta] = useState(false);

  const percentualMinimo = config.percentualMinimo ?? 70;
  const descStatus = (pct) => ({
    qualificado: `Aderência igual ou superior a ${pct}% e cumprimento dos requisitos obrigatórios.`,
    nao_qualificado: `Aderência inferior a ${pct}% ou descumprimento comprovado de um critério eliminatório.`,
    pendente: "Informações, documentos ou evidências insuficientes para concluir a avaliação.",
  });
  const desc = descStatus(percentualMinimo);

  const sugerirCriterios = async () => {
    if (!rascunhoId) return;
    setGerandoCriterios(true);
    const r = await api(`/campaigns/${rascunhoId}/gerar-criterios-qualificacao`, {});
    setGerandoCriterios(false);
    if (r && !r.error) onChange({ ...config, criteriosIA: r.criterios || [], percentualMinimo: r.percentualRecomendado || percentualMinimo });
  };

  return (
    <div className="vx-card" style={{ padding: 18, marginTop: 16 }}>
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontWeight: 700, fontSize: 14, color: "var(--ink)" }}>Inteligência de qualificação</div>
        <div className="vx-mut" style={{ fontSize: 12, marginTop: 2 }}>Identifique os clientes com maior aderência ao perfil desejado.</div>
      </div>

      {/* Card IA critérios */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", background: "var(--brand-50)", border: "1px solid var(--brand-100)", borderRadius: 10, marginBottom: 14 }}>
        <Sparkles size={18} color="var(--brand)" style={{ flexShrink: 0 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: "var(--ink)" }}>Critérios de qualificação</div>
          <div className="vx-mut" style={{ fontSize: 11.5 }}>A IA sugere critérios com base no seu segmento, produto e público.</div>
        </div>
        <button type="button" className="vx-btn vx-btn-sm vx-btn-primary" disabled={gerandoCriterios} onClick={sugerirCriterios}>
          {gerandoCriterios ? "Sugerindo…" : "Sugerir critérios"}
        </button>
      </div>

      {/* Critérios IA */}
      {(config.criteriosIA || []).length > 0 && (
        <div style={{ marginBottom: 14 }}>
          {(config.criteriosIA || []).map((c, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 0", borderBottom: "1px solid var(--border)" }}>
              <Check size={13} color="var(--brand)" style={{ flexShrink: 0 }} />
              <span style={{ fontSize: 12.5, flex: 1 }}>{c.nome || c.criterio || c}</span>
              {c.peso && <span className="vx-chip vx-mono" style={{ fontSize: 10 }}>peso {c.peso}</span>}
            </div>
          ))}
        </div>
      )}

      {/* Percentual mínimo */}
      <div style={{ marginBottom: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
          <div>
            <div style={{ fontSize: 13, fontWeight: 600, color: "var(--ink)" }}>Percentual mínimo de qualificação</div>
            <div className="vx-mut" style={{ fontSize: 11.5 }}>Aderência necessária para considerar um lead qualificado.</div>
          </div>
          <span style={{ fontSize: 22, fontWeight: 800, color: "var(--brand)", minWidth: 50, textAlign: "right" }}>{percentualMinimo}%</span>
        </div>
        <input type="range" min={10} max={100} step={5} value={percentualMinimo}
          onChange={(e) => onChange({ ...config, percentualMinimo: Number(e.target.value) })}
          style={{ width: "100%", accentColor: "var(--brand)" }} />
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <span className="vx-mut" style={{ fontSize: 10 }}>10%</span>
          <span className="vx-mut" style={{ fontSize: 10 }}>100%</span>
        </div>
      </div>

      {/* Status indicadores */}
      <div style={{ display: "grid", gap: 8, marginBottom: 14 }}>
        {[
          { cor: "#16A34A", titulo: "Qualificado", texto: desc.qualificado },
          { cor: "#DC2626", titulo: "Não qualificado", texto: desc.nao_qualificado },
          { cor: "#F59E0B", titulo: "Pendente de análise", texto: desc.pendente },
        ].map(({ cor, titulo, texto }) => (
          <div key={titulo} style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "8px 10px", borderRadius: 8, background: "var(--surface-2)" }}>
            <div style={{ width: 10, height: 10, borderRadius: "50%", background: cor, flexShrink: 0, marginTop: 3 }} />
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--ink)" }}>{titulo}</div>
              <div className="vx-mut" style={{ fontSize: 11.5, lineHeight: 1.4 }}>{texto}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Configurações avançadas */}
      <button type="button" onClick={() => setConfigAvancadaAberta((v) => !v)} style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "10px 14px", background: "var(--surface-2)", border: "1px solid var(--border)", borderRadius: 9, cursor: "pointer", fontSize: 13 }}>
        <Settings size={15} color="var(--muted)" />
        <span style={{ flex: 1, textAlign: "left", fontWeight: 500, color: "var(--ink)" }}>Configurações avançadas</span>
        {configAvancadaAberta ? <ChevronUp size={15} color="var(--muted)" /> : <ChevronDown size={15} color="var(--muted)" />}
      </button>
      {configAvancadaAberta && (
        <div style={{ padding: "12px 14px", background: "var(--surface-2)", borderRadius: "0 0 9px 9px", border: "1px solid var(--border)", borderTop: "none" }}>
          <div className="vx-mut" style={{ fontSize: 12 }}>
            Pesos dos critérios, respostas positivas/negativas, critérios eliminatórios, perguntas condicionais e requisitos condicionais de documentos são configurados automaticamente quando você usa a IA ou pode ser editado em cada pergunta individualmente.
          </div>
        </div>
      )}
    </div>
  );
}

// ── Componente principal ────────────────────────────────────────────────
export default function QualificacaoLeadsConfig({ config, onChange, rascunhoId }) {
  const cfg = config || criarConfigQualificacao();
  const [gerandoIA, setGerandoIA] = useState(false);

  const setAtiva = (v) => onChange({ ...cfg, ativa: v });
  const setCategorias = (cats) => onChange({ ...cfg, categorias: cats });
  const setPerguntas = (p) => onChange({ ...cfg, perguntas: p });
  const setDocumentos = (d) => onChange({ ...cfg, documentos: d });
  const setFotos = (f) => onChange({ ...cfg, fotos: f });
  const setAudios = (a) => onChange({ ...cfg, audios: a });
  const setDados = (d) => onChange({ ...cfg, dados: d });
  const setLinks = (l) => onChange({ ...cfg, links: l });

  const toggleCategoria = (id) => {
    const atuais = cfg.categorias || [];
    const novas = atuais.includes(id) ? atuais.filter((c) => c !== id) : [...atuais, id];
    setCategorias(novas);
  };

  const gerarComIA = async () => {
    if (!rascunhoId) return;
    setGerandoIA(true);
    const r = await api(`/campaigns/${rascunhoId}/gerar-qualificacao-comercial`, {});
    setGerandoIA(false);
    if (r && !r.error) {
      const novoConfig = {
        ...cfg,
        ativa: true,
        categorias: r.categorias || (r.perguntas?.length ? ["perguntas"] : []),
        perguntas: r.perguntas || cfg.perguntas || [],
        documentos: r.documentos || cfg.documentos || [],
        criteriosIA: r.criteriosIA || [],
        percentualMinimo: r.percentualMinimo || cfg.percentualMinimo || 70,
      };
      onChange(novoConfig);
    }
  };

  const categoriasSelecionadas = cfg.categorias || [];

  return (
    <div>
      {/* Container informativo */}
      <div style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "11px 14px", background: "var(--surface-2)", border: "1px solid var(--border)", borderRadius: 10, marginBottom: 14 }}>
        <Info size={15} color="var(--brand)" style={{ flexShrink: 0, marginTop: 1 }} />
        <div>
          <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--ink)", marginBottom: 3 }}>Como funciona a qualificação?</div>
          <div className="vx-mut" style={{ fontSize: 12, lineHeight: 1.5 }}>
            Cada lead terá uma ficha individual. O profissional deverá preencher as informações solicitadas durante a abordagem comercial. A IA analisará as respostas e evidências para identificar o quanto aquele cliente corresponde ao perfil desejado pela empresa.
          </div>
        </div>
      </div>

      {/* Toggle de ativação */}
      <ToggleRow
        ativo={cfg.ativa}
        onChange={setAtiva}
        titulo="Ativar qualificação de leads"
        descricao="Solicitar informações individuais de cada contato trabalhado."
      />

      {cfg.ativa && (
        <>
          {/* Tipos de informações */}
          <div style={{ marginTop: 20 }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, color: "var(--ink)", margin: "0 0 4px" }}>O que o profissional precisa coletar?</h3>
            <p className="vx-mut" style={{ fontSize: 12.5, margin: "0 0 12px" }}>Selecione os tipos de informações necessárias para qualificar seus clientes.</p>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              {CATEGORIAS_QUALIFICACAO.map((cat) => (
                <CardCategoria key={cat.id} cat={cat} selecionada={categoriasSelecionadas.includes(cat.id)} onToggle={() => toggleCategoria(cat.id)} />
              ))}
            </div>
          </div>

          {/* Card IA geração completa */}
          <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", background: "linear-gradient(135deg, var(--indigo-50, rgba(99,102,241,.06)), var(--brand-50))", border: "1px solid var(--brand-100)", borderRadius: 10, marginTop: 16 }}>
            <Sparkles size={18} color="var(--brand)" style={{ flexShrink: 0 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: "var(--ink)" }}>Configuração inteligente</div>
              <div className="vx-mut" style={{ fontSize: 11.5, lineHeight: 1.4 }}>A IA recomenda perguntas, documentos e critérios conforme seu segmento e objetivo comercial.</div>
            </div>
            <button type="button" className="vx-btn vx-btn-sm vx-btn-primary" disabled={gerandoIA} onClick={gerarComIA}>
              <Sparkles size={12} style={{ marginRight: 4 }} />{gerandoIA ? "Gerando…" : "Gerar com IA"}
            </button>
          </div>

          {/* Containers por categoria selecionada */}
          {categoriasSelecionadas.includes("perguntas") && (
            <ConfigPerguntas perguntas={cfg.perguntas || []} onChange={setPerguntas} rascunhoId={rascunhoId} />
          )}
          {categoriasSelecionadas.includes("documentos") && (
            <ConfigDocumentos documentos={cfg.documentos || []} onChange={setDocumentos} />
          )}
          {categoriasSelecionadas.includes("fotos") && (
            <ConfigFotos fotos={cfg.fotos || []} onChange={setFotos} />
          )}
          {categoriasSelecionadas.includes("audios") && (
            <ConfigAudios audios={cfg.audios || []} onChange={setAudios} />
          )}
          {categoriasSelecionadas.includes("dados") && (
            <ConfigDados dados={cfg.dados || []} onChange={setDados} />
          )}
          {categoriasSelecionadas.includes("links") && (
            <ConfigLinks links={cfg.links || []} onChange={setLinks} />
          )}

          {/* Inteligência de qualificação */}
          {categoriasSelecionadas.length > 0 && (
            <InteligenciaQualificacao config={cfg} onChange={onChange} rascunhoId={rascunhoId} />
          )}
        </>
      )}
    </div>
  );
}
