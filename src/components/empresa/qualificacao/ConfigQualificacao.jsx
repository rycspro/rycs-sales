// Configuração da qualificação de leads no assistente de campanhas.
// Define o que o profissional coleta de cada lead (ficha individual) e os
// critérios de aderência. Grava em campanha.qualificacaoConfig e
// campanha.perguntasQualificacao (o salvamento automático do rascunho cuida
// do resto). Nada sugerido pela IA é aplicado sem a confirmação da empresa.
import { useState, useMemo } from "react";
import {
  ClipboardList, FileText, Image, Video, Database, Link, Info, Sparkles, Plus, Trash2, Pencil, Copy,
  ArrowUp, ArrowDown, GripVertical, ChevronDown, Settings, Check, X, Loader, ListPlus, Wand2, Library, AlertTriangle,
} from "lucide-react";
import { api } from "../../../lib/api.js";
import {
  CATEGORIAS_QUALIFICACAO, FORMATOS_PERGUNTA, FORMATOS_COM_OPCOES, FORMATOS_DADO, PERCENTUAL_PADRAO,
  percentualValido, descricoesStatus, criarRequisito, criarCriterioFicha, configPadrao, listarRequisitos,
  importarUmaPorLinha, interpretarQuestionario, mesclarPerguntas, chavePergunta,
} from "../../../../shared/qualificacaoFicha.js";
import { criarPergunta } from "../../../../shared/qualificacaoLeads.js";

const ICONES = { perguntas: ClipboardList, documentos: FileText, fotos: Image, midias: Video, dados: Database, links: Link };
const CATS_REQ = ["documentos", "fotos", "midias", "dados", "links"];

const CONDICOES = [
  { id: "nao_vazio", nome: "Foi preenchido" },
  { id: "igual", nome: "É igual a" },
  { id: "contem", nome: "Contém" },
  { id: "maior_que", nome: "Maior que" },
  { id: "menor_que", nome: "Menor que" },
  { id: "entre", nome: "Entre (mín-máx)" },
  { id: "sim", nome: "Resposta \"Sim\"" },
  { id: "nao", nome: "Resposta \"Não\"" },
];
const SEM_VALOR = ["nao_vazio", "sim", "nao"];

const TIPOS_LINK = [
  { id: "site", nome: "Site" }, { id: "instagram", nome: "Instagram" }, { id: "linkedin", nome: "LinkedIn" },
  { id: "mapa", nome: "Localização no mapa" }, { id: "catalogo", nome: "Catálogo" }, { id: "outro", nome: "Outro" },
];
const FORMATOS_MIDIA = [{ id: "audio", nome: "Áudio" }, { id: "video", nome: "Vídeo" }, { id: "ambos", nome: "Áudio ou vídeo" }];

const CONF_REQ = {
  documentos: {
    titulo: "Documentos solicitados", sub: "Defina quais arquivos deverão ser coletados de cada cliente.",
    add: "Adicionar documento solicitado", item: "Documento", nome: "Nome do documento", phNome: "Ex.: Conta de energia",
    desc: "Descrição e orientações", phDesc: "Ex.: Enviar a conta mais recente, com nome e endereço legíveis.",
    minimo: true, validacao: true, phVal: "Ex.: Emitida nos últimos 90 dias e no nome do cliente.",
    vazio: "Nenhum documento definido. Você decide quais arquivos o profissional deverá anexar na ficha de cada lead.",
  },
  fotos: {
    titulo: "Fotos e evidências visuais", sub: "Solicite registros visuais necessários para avaliar o cliente.",
    add: "Adicionar evidência solicitada", item: "Evidência", nome: "O que fotografar", phNome: "Ex.: Fachada do estabelecimento",
    desc: "Instruções", phDesc: "Ex.: Foto de frente, com a placa visível e boa iluminação.",
    minimo: true, validacao: true, phVal: "Ex.: Imagem nítida mostrando o local inteiro.",
    vazio: "Nenhuma evidência visual definida. Você decide quais fotos serão registradas em cada lead.",
  },
  midias: {
    titulo: "Áudios e vídeos", sub: "Solicite gravações ou demonstrações necessárias para avaliar o cliente.",
    add: "Adicionar registro solicitado", item: "Registro", nome: "Nome do registro", phNome: "Ex.: Vídeo do ambiente de trabalho",
    desc: "Orientações", phDesc: "Ex.: Vídeo curto mostrando os equipamentos em uso.",
    minimo: true, formatoMidia: true,
    aviso: "Gravações de conversas só podem ser feitas com autorização do cliente.",
    vazio: "Nenhum áudio ou vídeo definido.",
  },
  dados: {
    titulo: "Dados complementares", sub: "Informações específicas que deverão ser registradas para cada cliente.",
    add: "Adicionar informação", item: "Informação", nome: "Nome da informação", phNome: "Ex.: Faturamento mensal aproximado",
    desc: "Descrição", phDesc: "Ex.: Valor informado pelo cliente durante a conversa.",
    formatoDado: true,
    aviso: "Nome, telefone, e-mail, empresa e cargo já vêm do cadastro do lead e não precisam ser pedidos aqui.",
    vazio: "Nenhuma informação complementar definida.",
  },
  links: {
    titulo: "Links e referências", sub: "Endereços que ajudam a conhecer e avaliar o cliente.",
    add: "Adicionar referência", item: "Referência", nome: "Nome da referência", phNome: "Ex.: Perfil da empresa no Instagram",
    desc: "Descrição", phDesc: "Ex.: Perfil oficial usado para divulgar os produtos.",
    tipoLink: true,
    vazio: "Nenhum link ou referência definido.",
  },
};

const CSS = `
.qf .qf-grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.qf .qf-grid3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.qf .qf-campos{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.qf .qf-campos .qf-full{grid-column:1/-1}
@media (max-width:640px){.qf .qf-grid2,.qf .qf-grid3,.qf .qf-campos{grid-template-columns:1fr}}
.qf .vx-btn{min-height:44px}
.qf .vx-input{min-height:44px}
.qf textarea.vx-input{resize:vertical;line-height:1.5}
.qf input[type=checkbox]{width:18px;height:18px;accent-color:var(--brand);flex-shrink:0;cursor:pointer}
.qf input[type=checkbox]:focus-visible,.qf input[type=range]:focus-visible{outline:2px solid var(--brand);outline-offset:2px}
.qf input[type=range]{width:100%;accent-color:var(--brand);min-height:44px;cursor:pointer}
.qf .qf-foco:focus-visible{outline:none;box-shadow:var(--ring)}
.qf .qf-ico{min-width:44px;min-height:44px;display:inline-flex;align-items:center;justify-content:center;background:transparent;border:none;border-radius:8px;color:var(--icon-secondary);cursor:pointer;flex-shrink:0}
.qf .qf-ico:hover{background:var(--surface-2);color:var(--ink)}
.qf .qf-ico:focus-visible{outline:none;box-shadow:var(--ring)}
.qf .qf-ico:disabled{opacity:.35;cursor:not-allowed}
.qf .qf-ico-del:hover{color:var(--red);background:var(--red-50)}
.qf .qf-chk{display:inline-flex;align-items:center;gap:8px;min-height:44px;font-size:12.5px;color:var(--ink);cursor:pointer}
.qf .qf-tile{display:flex;flex-direction:column;align-items:flex-start;gap:4px;padding:14px;border-radius:10px;cursor:pointer;text-align:left;width:100%;font:inherit;color:var(--ink);transition:border-color .15s,background .15s;min-height:44px}
.qf .qf-item{background:var(--surface);border:1px solid var(--border);border-radius:10px}
.qf .qf-sub{font-size:12px;color:var(--muted);margin:2px 0 0;line-height:1.45}
.qf .qf-h3{font-size:14px;font-weight:700;color:var(--ink);margin:0}
`;

// ── Helpers de dados ────────────────────────────────────────────────────
const lista = (v) => (Array.isArray(v) ? v : []);
const renumerar = (ps) => ps.map((p, i) => ({ ...p, ordem: i + 1 }));
const nomeFormato = (id) => FORMATOS_PERGUNTA.find((f) => f.id === id)?.nome || id;
const chaveNome = (t) => chavePergunta(t || "");
const separar = (s) => String(s || "").split(",").map((x) => x.trim()).filter(Boolean);

function configDerivada(campanha) {
  const perguntas = lista(campanha.perguntasQualificacao);
  const bruta = campanha.qualificacaoConfig;
  if (bruta && typeof bruta === "object") {
    const base = configPadrao();
    const out = { ...base, ...bruta };
    for (const k of ["categorias", ...CATS_REQ, "criterios"]) out[k] = lista(bruta[k]);
    return out;
  }
  // Compatibilidade: campanhas antigas só tinham o questionário.
  const legados = lista(campanha.criteriosQualificacaoLeads).map(criarCriterioFicha);
  if (perguntas.length) return { ...configPadrao(), ativa: true, categorias: ["perguntas"], criterios: legados };
  return { ...configPadrao(), criterios: legados };
}

// Junta requisitos sem repetir pelo nome.
function mesclarRequisitos(existentes, novos) {
  const vistos = new Set(existentes.map((r) => chaveNome(r.nome)));
  const out = [...existentes];
  for (const r of novos) {
    const k = chaveNome(r.nome);
    if (!k || vistos.has(k)) continue;
    vistos.add(k);
    out.push(r);
  }
  return out;
}

function mesclarCriterios(existentes, novos) {
  const chave = (c) => `${chaveNome(c.nome)}|${c.requisitoId}`;
  const vistos = new Set(existentes.map(chave));
  const out = [...existentes];
  for (const c of novos) {
    if (vistos.has(chave(c))) continue;
    vistos.add(chave(c));
    out.push(c);
  }
  return out;
}

// Mescla perguntas sugeridas e devolve o mapa id sugerido → id final (para
// que critérios que apontam para uma pergunta repetida continuem válidos).
function mesclarComMapa(existentes, novas) {
  const porChave = new Map(existentes.map((p) => [chavePergunta(p.texto), p.id]));
  const mapa = {};
  for (const p of novas) {
    const k = chavePergunta(p.texto);
    if (porChave.has(k)) mapa[p.id] = porChave.get(k);
    else { porChave.set(k, p.id); mapa[p.id] = p.id; }
  }
  return { perguntas: mesclarPerguntas(existentes, novas), mapa };
}

const falhou = (r) => !r || r.error;
const msgErro = (r, padrao) => (r && r.error ? String(r.error).slice(0, 200) : padrao);

// ── Componentes pequenos ────────────────────────────────────────────────
function Interruptor({ id, checked, onChange, rotuloId }) {
  return (
    <button id={id} type="button" role="switch" aria-checked={!!checked} aria-labelledby={rotuloId} onClick={() => onChange(!checked)}
      className="qf-foco" style={{ minWidth: 52, minHeight: 44, display: "inline-flex", alignItems: "center", justifyContent: "center", background: "transparent", border: "none", borderRadius: 22, cursor: "pointer", flexShrink: 0 }}>
      <span aria-hidden="true" style={{ width: 44, height: 24, borderRadius: 12, background: checked ? "var(--brand)" : "var(--surface-3)", border: "1px solid var(--border-strong)", position: "relative", transition: "background .2s", display: "block" }}>
        <span style={{ width: 18, height: 18, borderRadius: "50%", background: "var(--surface-solid)", position: "absolute", top: 2, left: checked ? 22 : 2, transition: "left .2s", boxShadow: "var(--shadow-card)" }} />
      </span>
    </button>
  );
}

function Campo({ id, label, children, full, dica }) {
  return (
    <div className={full ? "qf-full" : undefined}>
      <label className="vx-label" htmlFor={id}>{label}</label>
      {children}
      {dica && <div className="qf-sub" style={{ fontSize: 11.5 }}>{dica}</div>}
    </div>
  );
}

function Check2({ id, checked, onChange, children }) {
  return (
    <label className="qf-chk" htmlFor={id}>
      <input id={id} type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

function Secao({ Icone, titulo, sub, children, acoes }) {
  return (
    <section className="vx-card" style={{ padding: 16, marginTop: 12 }} aria-label={titulo}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
        {Icone && <span aria-hidden="true" style={{ width: 32, height: 32, borderRadius: 8, background: "var(--brand-50)", color: "var(--brand)", display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Icone size={16} /></span>}
        <div style={{ flex: 1, minWidth: 180 }}>
          <h4 className="qf-h3">{titulo}</h4>
          {sub && <p className="qf-sub">{sub}</p>}
        </div>
        {acoes}
      </div>
      {children}
    </section>
  );
}

function Aviso({ children }) {
  return (
    <div role="note" style={{ display: "flex", gap: 8, alignItems: "flex-start", padding: "8px 10px", borderRadius: 8, background: "var(--amber-50)", border: "1px solid var(--amber-100)", color: "var(--ink)", fontSize: 12, lineHeight: 1.45, marginBottom: 10 }}>
      <AlertTriangle size={14} aria-hidden="true" style={{ color: "var(--amber)", flexShrink: 0, marginTop: 1 }} />
      <span>{children}</span>
    </div>
  );
}

function Erro({ texto }) {
  if (!texto) return null;
  return <div role="alert" style={{ fontSize: 12, color: "var(--red)", background: "var(--red-50)", border: "1px solid var(--red-100)", borderRadius: 8, padding: "8px 10px", marginTop: 8 }}>{texto}</div>;
}

// Editor de uma pergunta (mesmo editor usado antes no bloco, agora com todos os formatos).
function EditorPergunta({ p, onChange, prefixo }) {
  const id = `${prefixo}-${p.id}`;
  const comOpcoes = FORMATOS_COM_OPCOES.includes(p.tipo);
  return (
    <div className="qf-campos">
      <Campo id={`${id}-texto`} label="Texto da pergunta" full>
        <input id={`${id}-texto`} className="vx-input" style={{ fontSize: 13 }} value={p.texto} placeholder="Ex.: Qual o principal desafio da empresa hoje?"
          onChange={(e) => onChange({ ...p, texto: e.target.value })} />
      </Campo>
      <Campo id={`${id}-tipo`} label="Formato da resposta">
        <select id={`${id}-tipo`} className="vx-input" style={{ fontSize: 12.5 }} value={p.tipo}
          onChange={(e) => onChange({ ...p, tipo: e.target.value, opcoes: FORMATOS_COM_OPCOES.includes(e.target.value) ? lista(p.opcoes) : [] })}>
          {FORMATOS_PERGUNTA.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
        </select>
      </Campo>
      <div style={{ display: "flex", alignItems: "flex-end" }}>
        <Check2 id={`${id}-obr`} checked={p.obrigatoria} onChange={(v) => onChange({ ...p, obrigatoria: v })}>Obrigatória</Check2>
      </div>
      {comOpcoes && (
        <Campo id={`${id}-opcoes`} label="Alternativas (separadas por vírgula)" full>
          <input id={`${id}-opcoes`} className="vx-input" style={{ fontSize: 12.5 }} defaultValue={lista(p.opcoes).join(", ")} placeholder="Ex.: Até 10, De 11 a 50, Mais de 50"
            onBlur={(e) => onChange({ ...p, opcoes: separar(e.target.value) })} />
        </Campo>
      )}
    </div>
  );
}

// Prévia editável de perguntas antes de confirmar (importação e IA).
function PreviaPerguntas({ itens, onChange, prefixo }) {
  if (!itens.length) return <div className="qf-sub">Nenhuma pergunta nova identificada.</div>;
  return (
    <div style={{ display: "grid", gap: 8 }}>
      {itens.map((p, i) => (
        <div key={p.id} className="qf-item" style={{ padding: 10, display: "flex", gap: 6, alignItems: "flex-start" }}>
          <span className="qf-sub" style={{ minWidth: 20, paddingTop: 30, fontWeight: 600 }}>{i + 1}.</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <EditorPergunta p={p} prefixo={prefixo} onChange={(np) => onChange(itens.map((x) => (x.id === p.id ? np : x)))} />
          </div>
          <button type="button" className="qf-ico qf-ico-del" aria-label={`Remover pergunta ${i + 1} da prévia`} onClick={() => onChange(itens.filter((x) => x.id !== p.id))}><Trash2 size={15} /></button>
        </div>
      ))}
    </div>
  );
}

// ── Requisitos genéricos (documentos, fotos, mídias, dados, links) ─────
function ListaRequisitos({ categoria, itens, onChange }) {
  const c = CONF_REQ[categoria];
  const [aberto, setAberto] = useState(null);
  const atualizar = (r) => onChange(itens.map((x) => (x.id === r.id ? r : x)));
  const adicionar = () => { const novo = criarRequisito(categoria, {}); onChange([...itens, novo]); setAberto(novo.id); };
  const duplicar = (r) => {
    const copia = criarRequisito(categoria, { ...r, id: undefined, nome: r.nome ? `${r.nome} (cópia)` : "" });
    const i = itens.findIndex((x) => x.id === r.id);
    onChange([...itens.slice(0, i + 1), copia, ...itens.slice(i + 1)]);
    setAberto(copia.id);
  };
  const remover = (r) => { onChange(itens.filter((x) => x.id !== r.id)); if (aberto === r.id) setAberto(null); };
  const resumo = (r) => [
    r.obrigatorio ? "Obrigatório" : "Opcional",
    c.minimo && `mín. ${r.minimo || 1}`,
    categoria === "documentos" && lista(r.formatos).map((f) => (f === "pdf" ? "PDF" : "Imagem")).join(" ou "),
    c.formatoMidia && FORMATOS_MIDIA.find((f) => f.id === r.formato)?.nome,
    c.formatoDado && FORMATOS_DADO.find((f) => f.id === r.formato)?.nome,
    c.tipoLink && TIPOS_LINK.find((f) => f.id === r.tipo)?.nome,
  ].filter(Boolean).join(" · ");

  return (
    <Secao Icone={ICONES[categoria]} titulo={c.titulo} sub={c.sub}>
      {c.aviso && <Aviso>{c.aviso}</Aviso>}
      {!itens.length && <div className="qf-sub" style={{ padding: "4px 0 10px" }}>{c.vazio}</div>}
      <div style={{ display: "grid", gap: 8 }}>
        {itens.map((r, i) => {
          const id = `qf-${categoria}-${r.id}`;
          const editando = aberto === r.id;
          return (
            <div key={r.id} className="qf-item" style={{ padding: "6px 6px 6px 12px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span className="qf-sub" style={{ fontWeight: 600, minWidth: 18 }}>{i + 1}.</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: r.nome ? "var(--ink)" : "var(--muted-2)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.nome || `${c.item} sem nome`}</div>
                  <div className="qf-sub" style={{ fontSize: 11.5, margin: 0 }}>{resumo(r)}</div>
                </div>
                <button type="button" className="qf-ico" aria-expanded={editando} aria-controls={`${id}-ed`} aria-label={`Editar ${c.item.toLowerCase()} ${i + 1}`} onClick={() => setAberto(editando ? null : r.id)}><Pencil size={15} /></button>
                <button type="button" className="qf-ico" aria-label={`Duplicar ${c.item.toLowerCase()} ${i + 1}`} onClick={() => duplicar(r)}><Copy size={15} /></button>
                <button type="button" className="qf-ico qf-ico-del" aria-label={`Remover ${c.item.toLowerCase()} ${i + 1}`} onClick={() => remover(r)}><Trash2 size={15} /></button>
              </div>
              {editando && (
                <div id={`${id}-ed`} className="qf-campos" style={{ padding: "8px 6px 8px 0" }}>
                  <Campo id={`${id}-nome`} label={c.nome} full>
                    <input id={`${id}-nome`} className="vx-input" value={r.nome} placeholder={c.phNome} onChange={(e) => atualizar({ ...r, nome: e.target.value })} />
                  </Campo>
                  <Campo id={`${id}-desc`} label={c.desc} full>
                    <textarea id={`${id}-desc`} className="vx-input" rows={2} value={r.descricao} placeholder={c.phDesc} onChange={(e) => atualizar({ ...r, descricao: e.target.value })} />
                  </Campo>
                  {categoria === "documentos" && (
                    <fieldset style={{ border: "none", padding: 0, margin: 0 }}>
                      <legend className="vx-label">Formatos aceitos</legend>
                      <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
                        {[["pdf", "PDF"], ["imagem", "Imagem"]].map(([f, nome]) => {
                          const sel = lista(r.formatos).includes(f);
                          return (
                            <Check2 key={f} id={`${id}-fmt-${f}`} checked={sel} onChange={(v) => {
                              const fs = v ? [...new Set([...lista(r.formatos), f])] : lista(r.formatos).filter((x) => x !== f);
                              atualizar({ ...r, formatos: fs.length ? fs : [f === "pdf" ? "imagem" : "pdf"] });
                            }}>{nome}</Check2>
                          );
                        })}
                      </div>
                    </fieldset>
                  )}
                  {c.formatoMidia && (
                    <Campo id={`${id}-fmt`} label="Formato">
                      <select id={`${id}-fmt`} className="vx-input" value={r.formato || "ambos"} onChange={(e) => atualizar({ ...r, formato: e.target.value })}>
                        {FORMATOS_MIDIA.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
                      </select>
                    </Campo>
                  )}
                  {c.formatoDado && (
                    <Campo id={`${id}-fmt`} label="Formato">
                      <select id={`${id}-fmt`} className="vx-input" value={r.formato || "texto"} onChange={(e) => atualizar({ ...r, formato: e.target.value })}>
                        {FORMATOS_DADO.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
                      </select>
                    </Campo>
                  )}
                  {c.tipoLink && (
                    <Campo id={`${id}-tipo`} label="Tipo">
                      <select id={`${id}-tipo`} className="vx-input" value={r.tipo || "outro"} onChange={(e) => atualizar({ ...r, tipo: e.target.value })}>
                        {TIPOS_LINK.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
                      </select>
                    </Campo>
                  )}
                  {c.minimo && (
                    <Campo id={`${id}-min`} label="Quantidade mínima">
                      <input id={`${id}-min`} type="number" min={1} max={categoria === "midias" ? 10 : 20} className="vx-input" value={r.minimo || 1}
                        onChange={(e) => atualizar({ ...r, minimo: Math.max(1, Number(e.target.value) || 1) })} />
                    </Campo>
                  )}
                  <div style={{ display: "flex", alignItems: "flex-end" }}>
                    <Check2 id={`${id}-obr`} checked={r.obrigatorio} onChange={(v) => atualizar({ ...r, obrigatorio: v })}>Obrigatório</Check2>
                  </div>
                  {c.validacao && (
                    <Campo id={`${id}-val`} label="Critério de validação" full dica="Como a empresa (ou a IA) vai conferir se o arquivo atende ao pedido.">
                      <input id={`${id}-val`} className="vx-input" value={r.criterioValidacao || ""} placeholder={c.phVal} onChange={(e) => atualizar({ ...r, criterioValidacao: e.target.value })} />
                    </Campo>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <button type="button" className="vx-btn vx-btn-sm" style={{ marginTop: 10 }} onClick={adicionar}><Plus size={14} /> {c.add}</button>
    </Secao>
  );
}

// ── Componente principal ────────────────────────────────────────────────
export default function ConfigQualificacao({ campanha, set, rascunhoId, ocultarInteligencia = false }) {
  const perguntas = lista(campanha.perguntasQualificacao);
  const cfg = useMemo(() => configDerivada(campanha), [campanha.qualificacaoConfig, campanha.perguntasQualificacao, campanha.criteriosQualificacaoLeads]);
  const salvar = (patch) => set("qualificacaoConfig", { ...cfg, ...patch });
  const setPerguntas = (ps) => set("perguntasQualificacao", renumerar(ps));

  const [ocupado, setOcupado] = useState("");
  const [falha, setFalha] = useState({ onde: "", texto: "" });
  const [modo, setModo] = useState(""); // massa | individual | ia
  const [textoMassa, setTextoMassa] = useState("");
  const [formatoMassa, setFormatoMassa] = useState("texto_curto");
  const [obrigMassa, setObrigMassa] = useState(false);
  const [previaImport, setPreviaImport] = useState(null);
  const [rascunhoPergunta, setRascunhoPergunta] = useState(() => criarPergunta({}));
  const [previaIAPerg, setPreviaIAPerg] = useState(null);
  const [previaIA, setPreviaIA] = useState(null);
  const [previaCrit, setPreviaCrit] = useState(null);
  const [editando, setEditando] = useState(null);
  const [selecionadas, setSelecionadas] = useState([]);
  const [arrastando, setArrastando] = useState(null);
  const [reuso, setReuso] = useState(null); // lista de questionários
  const [reusoSel, setReusoSel] = useState("");
  const [avancado, setAvancado] = useState(false);

  const ativa = !!cfg.ativa;
  const cats = new Set(cfg.categorias);
  const requisitos = useMemo(() => listarRequisitos({ ...cfg, ativa: true }, perguntas), [cfg, perguntas]);
  const percentual = percentualValido(cfg.percentualMinimo ?? PERCENTUAL_PADRAO);
  const descricoes = descricoesStatus(percentual);
  const qtdMassa = useMemo(() => importarUmaPorLinha(textoMassa, { existentes: perguntas }).length, [textoMassa, perguntas]);
  const semId = !rascunhoId;
  const avisoSemId = "Disponível assim que o rascunho for salvo (preencha os dados da campanha e aguarde o salvamento automático).";

  const setErro = (texto, onde) => setFalha({ onde, texto });
  const erroEm = (...chaves) => (chaves.includes(falha.onde) ? falha.texto : "");
  const chamar = async (chave, fn) => {
    setFalha({ onde: "", texto: "" }); setOcupado(chave);
    try { await fn(); } finally { setOcupado(""); }
  };

  const alternarAtiva = (v) => salvar({ ativa: v });
  const alternarCategoria = (id) => {
    const nova = cats.has(id) ? cfg.categorias.filter((c) => c !== id) : [...cfg.categorias, id];
    salvar({ categorias: nova });
  };

  // ── IA: configuração completa ──
  const gerarIA = (soPerguntas) => chamar(soPerguntas ? "ia-perg" : "ia", async () => {
    const r = await api(`/campaigns/${rascunhoId}/qualificacao/gerar-ia`, {});
    if (falhou(r)) { setErro(msgErro(r, "Não foi possível gerar a sugestão agora. Tente novamente."), soPerguntas ? "ia-perg" : "ia"); return; }
    const existentes = new Set(perguntas.map((p) => chavePergunta(p.texto)));
    const novasPerg = lista(r.perguntas).map((p) => criarPergunta(p)).filter((p) => p.texto && !existentes.has(chavePergunta(p.texto)));
    if (soPerguntas) { setPreviaIAPerg(novasPerg); return; }
    setPreviaIA({
      categorias: lista(r.categorias),
      perguntas: lista(r.perguntas).map((p) => criarPergunta(p)).filter((p) => p.texto),
      ...Object.fromEntries(CATS_REQ.map((k) => [k, lista(r[k]).map((x) => criarRequisito(k, x))])),
      criterios: lista(r.criterios).map(criarCriterioFicha),
      percentualMinimo: percentualValido(r.percentualMinimo ?? percentual),
    });
  });

  const aplicarIA = () => {
    const s = previaIA;
    const { perguntas: ps, mapa } = mesclarComMapa(perguntas, s.perguntas);
    const patch = { ativa: true, percentualMinimo: s.percentualMinimo };
    const catsNovas = new Set(cfg.categorias);
    if (s.perguntas.length) catsNovas.add("perguntas");
    for (const k of CATS_REQ) {
      patch[k] = mesclarRequisitos(lista(cfg[k]), s[k]);
      if (s[k].length) catsNovas.add(k);
    }
    // Requisitos repetidos pelo nome: aponta os critérios para o que ficou.
    const idsValidos = new Set([...ps.map((p) => p.id), ...CATS_REQ.flatMap((k) => patch[k].map((r) => r.id))]);
    const porNome = Object.fromEntries(CATS_REQ.flatMap((k) => patch[k].map((r) => [`${k}|${chaveNome(r.nome)}`, r.id])));
    const remapReq = Object.fromEntries(CATS_REQ.flatMap((k) => s[k].map((r) => [r.id, porNome[`${k}|${chaveNome(r.nome)}`]])));
    const crits = s.criterios.map((c) => ({ ...c, requisitoId: mapa[c.requisitoId] || remapReq[c.requisitoId] || c.requisitoId })).filter((c) => idsValidos.has(c.requisitoId));
    patch.criterios = mesclarCriterios(cfg.criterios, crits);
    patch.categorias = [...catsNovas];
    set("perguntasQualificacao", ps);
    salvar(patch);
    setPreviaIA(null);
  };

  // ── Perguntas ──
  const adicionarEmMassa = () => {
    const novas = importarUmaPorLinha(textoMassa, { formato: formatoMassa, obrigatorias: obrigMassa, existentes: perguntas });
    if (!novas.length) return;
    set("perguntasQualificacao", mesclarPerguntas(perguntas, novas));
    setTextoMassa("");
  };
  const importacaoInteligente = () => chamar("interp", async () => {
    let novas = interpretarQuestionario(textoMassa, { obrigatorias: obrigMassa, existentes: perguntas });
    if (rascunhoId) {
      const r = await api(`/campaigns/${rascunhoId}/qualificacao/interpretar`, { texto: textoMassa, obrigatorias: obrigMassa });
      if (!falhou(r) && lista(r.perguntas).length) {
        const jaTem = new Set(perguntas.map((p) => chavePergunta(p.texto)));
        novas = lista(r.perguntas).map((p) => criarPergunta(p)).filter((p) => p.texto && !jaTem.has(chavePergunta(p.texto)));
      }
    }
    setPreviaImport(novas);
  });
  const confirmarPrevia = (itens, limpar) => {
    set("perguntasQualificacao", mesclarPerguntas(perguntas, itens.filter((p) => String(p.texto || "").trim())));
    limpar();
  };
  const adicionarIndividual = () => {
    if (!rascunhoPergunta.texto.trim()) { setErro("Escreva o texto da pergunta antes de adicionar.", "individual"); return; }
    const antes = perguntas.length;
    const ps = mesclarPerguntas(perguntas, [rascunhoPergunta]);
    if (ps.length === antes) { setErro("Essa pergunta já está no questionário.", "individual"); return; }
    setErro("", "");
    set("perguntasQualificacao", ps);
    setRascunhoPergunta(criarPergunta({}));
  };
  const atualizarPergunta = (np) => set("perguntasQualificacao", perguntas.map((p) => (p.id === np.id ? np : p)));
  const mover = (de, para) => {
    if (para < 0 || para >= perguntas.length || de === para) return;
    const ps = [...perguntas];
    const [item] = ps.splice(de, 1);
    ps.splice(para, 0, item);
    setPerguntas(ps);
  };
  const duplicarPergunta = (p) => {
    const i = perguntas.findIndex((x) => x.id === p.id);
    const copia = criarPergunta({ ...p, id: undefined, texto: `${p.texto} (cópia)` });
    setPerguntas([...perguntas.slice(0, i + 1), copia, ...perguntas.slice(i + 1)]);
    setEditando(copia.id);
  };
  const removerPerguntas = (ids) => {
    const alvo = new Set(ids);
    setPerguntas(perguntas.filter((p) => !alvo.has(p.id)).map((p) => (alvo.has(p.condicionalDe) ? { ...p, condicionalDe: null, condicionalValor: null } : p)));
    setSelecionadas((s) => s.filter((id) => !alvo.has(id)));
  };
  const marcarObrigatorias = (v) => {
    const alvo = new Set(selecionadas);
    set("perguntasQualificacao", perguntas.map((p) => (alvo.has(p.id) ? { ...p, obrigatoria: v } : p)));
  };
  const abrirReuso = () => chamar("reuso", async () => {
    const r = await api(`/campaigns/${rascunhoId}/qualificacao/questionarios`);
    if (falhou(r) || !Array.isArray(r)) { setErro(msgErro(r, "Não foi possível carregar os questionários."), "reuso"); return; }
    setReuso(r);
    setReusoSel(r[0]?.id || "");
  });
  const aplicarReuso = () => {
    const q = lista(reuso).find((x) => String(x.id) === String(reusoSel));
    if (!q) return;
    const novas = lista(q.perguntas).map((p) => criarPergunta({ ...p, id: undefined, condicionalDe: null, condicionalValor: null }));
    set("perguntasQualificacao", mesclarPerguntas(perguntas, novas));
    setReuso(null);
  };

  // ── Critérios ──
  const criterios = cfg.criterios;
  const setCriterios = (cs) => salvar({ criterios: cs });
  const atualizarCriterio = (c) => setCriterios(criterios.map((x) => (x.id === c.id ? c : x)));
  const sugerirCriterios = () => chamar("crit", async () => {
    const r = await api(`/campaigns/${rascunhoId}/qualificacao/sugerir-criterios`, { config: { ...cfg, ativa: true }, perguntas });
    if (falhou(r)) { setErro(msgErro(r, "Não foi possível sugerir critérios agora."), "crit"); return; }
    setPreviaCrit({ criterios: lista(r.criterios).map(criarCriterioFicha), percentualMinimo: percentualValido(r.percentualMinimo ?? percentual) });
  });
  const aplicarCriterios = () => {
    salvar({ criterios: mesclarCriterios(criterios, previaCrit.criterios), percentualMinimo: previaCrit.percentualMinimo });
    setPreviaCrit(null);
  };
  const nomeRequisito = (id) => requisitos.find((r) => r.id === id)?.nome || "Requisito removido";

  const selectRequisito = ({ id, value, onChange, vazio = "Selecione" }) => (
    <select id={id} className="vx-input" value={value || ""} onChange={(e) => onChange(e.target.value)}>
      <option value="">{vazio}</option>
      {CATEGORIAS_QUALIFICACAO.filter((c) => requisitos.some((r) => r.categoria === c.id)).map((c) => (
        <optgroup key={c.id} label={c.titulo}>
          {requisitos.filter((r) => r.categoria === c.id).map((r) => <option key={r.id} value={r.id}>{(r.nome || "Sem nome").slice(0, 80)}</option>)}
        </optgroup>
      ))}
    </select>
  );

  const perguntasSimNaoOuOpcao = perguntas.filter((p) => p.texto);

  const botaoIA = ({ chave, onClick, children, desabilitado }) => (
    <button type="button" className="vx-btn vx-btn-sm vx-btn-ai" disabled={semId || !!ocupado || desabilitado} onClick={onClick} title={semId ? avisoSemId : undefined}>
      {ocupado === chave ? <><Loader size={14} aria-hidden="true" /> Gerando...</> : children}
    </button>
  );

  return (
    <div className="qf">
      <style>{CSS}</style>
      {!ocultarInteligencia && <h2 style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)", margin: "28px 0 4px" }}>Qualificação de leads</h2>}
      {!ocultarInteligencia && <p className="vx-mut" style={{ fontSize: 12.5, margin: "0 0 12px", lineHeight: 1.45 }}>Defina quais informações e comprovações o profissional deverá coletar de cada potencial cliente.</p>}

      {/* Como funciona */}
      <div role="note" style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "10px 12px", borderRadius: 10, background: "var(--brand-50)", border: "1px solid var(--brand-100)" }}>
        <Info size={16} aria-hidden="true" style={{ color: "var(--brand)", flexShrink: 0, marginTop: 1 }} />
        <div>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)" }}>Como funciona a qualificação?</div>
          <div style={{ fontSize: 12, color: "var(--ink-2)", lineHeight: 1.5, marginTop: 2 }}>Cada lead terá uma ficha individual. O profissional deverá preencher as informações solicitadas durante a abordagem comercial. A IA analisará as respostas e evidências para identificar o quanto aquele cliente corresponde ao perfil desejado pela empresa.</div>
        </div>
      </div>

      {/* Ativar */}
      <div className="vx-card" style={{ padding: "8px 8px 8px 16px", marginTop: 12, display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ flex: 1 }}>
          <div id="qf-ativa-rot" className="qf-h3">Ativar qualificação de leads</div>
          <div className="qf-sub">Solicitar informações individuais de cada contato trabalhado.</div>
        </div>
        <Interruptor id="qf-ativa" checked={ativa} onChange={alternarAtiva} rotuloId="qf-ativa-rot" />
      </div>

      {ativa && (
        <>
          {/* Categorias */}
          <div style={{ marginTop: 18 }}>
            <h3 className="qf-h3" style={{ fontSize: 14.5 }}>O que o profissional precisa coletar?</h3>
            <p className="qf-sub" style={{ marginBottom: 10 }}>Selecione os tipos de informações necessárias para qualificar seus clientes.</p>
            <div className="qf-grid2" role="group" aria-label="Tipos de informação a coletar">
              {CATEGORIAS_QUALIFICACAO.map((c) => {
                const Ic = ICONES[c.id] || ClipboardList;
                const sel = cats.has(c.id);
                return (
                  <button key={c.id} type="button" aria-pressed={sel} onClick={() => alternarCategoria(c.id)} className="qf-tile qf-foco"
                    style={{ border: `1px solid ${sel ? "var(--brand)" : "var(--border)"}`, background: sel ? "var(--brand-50)" : "var(--surface)" }}>
                    <div style={{ display: "flex", width: "100%", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 4 }}>
                      <span aria-hidden="true" style={{ width: 32, height: 32, borderRadius: 8, background: sel ? "var(--brand-100)" : "var(--surface-2)", color: sel ? "var(--brand)" : "var(--icon-secondary)", display: "inline-flex", alignItems: "center", justifyContent: "center" }}><Ic size={16} /></span>
                      <span aria-hidden="true" style={{ width: 20, height: 20, borderRadius: 6, border: `1.5px solid ${sel ? "var(--brand)" : "var(--border-strong)"}`, background: sel ? "var(--brand)" : "transparent", display: "inline-flex", alignItems: "center", justifyContent: "center", color: "var(--surface-solid)" }}>{sel && <Check size={13} />}</span>
                    </div>
                    <span style={{ fontSize: 13, fontWeight: 600 }}>{c.titulo}</span>
                    <span className="qf-sub" style={{ margin: 0 }}>{c.descricao}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Configuração inteligente */}
          <div className="vx-card" style={{ padding: 14, marginTop: 12, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <span aria-hidden="true" style={{ width: 36, height: 36, borderRadius: 10, background: "var(--indigo-50)", color: "var(--indigo)", display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Sparkles size={18} /></span>
            <div style={{ flex: 1, minWidth: 200 }}>
              <div className="qf-h3">Configuração inteligente</div>
              <div className="qf-sub">A IA pode recomendar perguntas, documentos e critérios conforme seu segmento e objetivo comercial.</div>
              {semId && <div className="qf-sub" style={{ fontSize: 11.5 }}>{avisoSemId}</div>}
            </div>
            {botaoIA({ chave: "ia", onClick: () => gerarIA(false), children: <><Sparkles size={14} aria-hidden="true" /> Gerar qualificação com IA</> })}
          </div>
          <Erro texto={erroEm("ia")} />

          {previaIA && (
            <Secao Icone={Sparkles} titulo="Sugestão da IA" sub="Revise e ajuste antes de aplicar. Nada é ativado sem a sua confirmação."
              acoes={<div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button type="button" className="vx-btn vx-btn-sm" onClick={() => setPreviaIA(null)}><X size={14} /> Descartar</button>
                <button type="button" className="vx-btn vx-btn-sm vx-btn-primary" onClick={aplicarIA}><Check size={14} /> Aplicar sugestão</button>
              </div>}>
              <div style={{ display: "grid", gap: 14 }}>
                <div>
                  <div className="vx-label">Perguntas ({previaIA.perguntas.length})</div>
                  <PreviaPerguntas prefixo="qf-pia" itens={previaIA.perguntas} onChange={(ps) => setPreviaIA({ ...previaIA, perguntas: ps })} />
                </div>
                {CATS_REQ.filter((k) => previaIA[k].length).map((k) => (
                  <div key={k}>
                    <div className="vx-label">{CONF_REQ[k].titulo} ({previaIA[k].length})</div>
                    <div style={{ display: "grid", gap: 6 }}>
                      {previaIA[k].map((r, i) => (
                        <div key={r.id} style={{ display: "flex", gap: 6, alignItems: "center" }}>
                          <label htmlFor={`qf-pia-${r.id}`} className="qf-sub" style={{ minWidth: 20, margin: 0 }}>{i + 1}.</label>
                          <input id={`qf-pia-${r.id}`} aria-label={`${CONF_REQ[k].nome} ${i + 1}`} className="vx-input" value={r.nome}
                            onChange={(e) => setPreviaIA({ ...previaIA, [k]: previaIA[k].map((x) => (x.id === r.id ? { ...x, nome: e.target.value } : x)) })} />
                          <Check2 id={`qf-pia-obr-${r.id}`} checked={r.obrigatorio} onChange={(v) => setPreviaIA({ ...previaIA, [k]: previaIA[k].map((x) => (x.id === r.id ? { ...x, obrigatorio: v } : x)) })}>Obrigatório</Check2>
                          <button type="button" className="qf-ico qf-ico-del" aria-label={`Remover ${r.nome || "item"} da sugestão`} onClick={() => setPreviaIA({ ...previaIA, [k]: previaIA[k].filter((x) => x.id !== r.id) })}><Trash2 size={15} /></button>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
                {previaIA.criterios.length > 0 && (
                  <div>
                    <div className="vx-label">Critérios ({previaIA.criterios.length})</div>
                    <div style={{ display: "grid", gap: 6 }}>
                      {previaIA.criterios.map((c, i) => (
                        <div key={c.id} style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                          <input aria-label={`Nome do critério ${i + 1}`} className="vx-input" style={{ flex: 1, minWidth: 160 }} value={c.nome}
                            onChange={(e) => setPreviaIA({ ...previaIA, criterios: previaIA.criterios.map((x) => (x.id === c.id ? { ...x, nome: e.target.value } : x)) })} />
                          <label className="qf-sub" htmlFor={`qf-pia-peso-${c.id}`} style={{ margin: 0 }}>Peso</label>
                          <input id={`qf-pia-peso-${c.id}`} type="number" min={1} max={10} className="vx-input" style={{ width: 72 }} value={c.peso}
                            onChange={(e) => setPreviaIA({ ...previaIA, criterios: previaIA.criterios.map((x) => (x.id === c.id ? { ...x, peso: Math.min(10, Math.max(1, Number(e.target.value) || 1)) } : x)) })} />
                          <button type="button" className="qf-ico qf-ico-del" aria-label={`Remover critério ${i + 1} da sugestão`} onClick={() => setPreviaIA({ ...previaIA, criterios: previaIA.criterios.filter((x) => x.id !== c.id) })}><Trash2 size={15} /></button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <div>
                  <label className="vx-label" htmlFor="qf-pia-perc">Percentual mínimo sugerido: {previaIA.percentualMinimo}%</label>
                  <input id="qf-pia-perc" type="range" min={10} max={100} step={5} value={previaIA.percentualMinimo} onChange={(e) => setPreviaIA({ ...previaIA, percentualMinimo: Number(e.target.value) })} />
                </div>
              </div>
            </Secao>
          )}

          {/* Questionário */}
          {cats.has("perguntas") && (
            <Secao Icone={ClipboardList} titulo="Questionário de qualificação" sub="Perguntas que deverão ser respondidas para cada lead."
              acoes={<button type="button" className="vx-btn vx-btn-sm" disabled={semId || !!ocupado} title={semId ? avisoSemId : undefined} onClick={abrirReuso}>
                {ocupado === "reuso" ? <Loader size={14} /> : <Library size={14} />} Reutilizar questionário
              </button>}>
              {reuso && (
                <div className="qf-item" style={{ padding: 12, marginBottom: 12 }}>
                  {!reuso.length ? (
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span className="qf-sub" style={{ flex: 1, margin: 0 }}>Nenhuma outra campanha tem questionário para reutilizar.</span>
                      <button type="button" className="qf-ico" aria-label="Fechar" onClick={() => setReuso(null)}><X size={15} /></button>
                    </div>
                  ) : (
                    <div className="qf-campos">
                      <Campo id="qf-reuso" label="Questionário de outra campanha" full dica="As perguntas repetidas são ignoradas.">
                        <select id="qf-reuso" className="vx-input" value={reusoSel} onChange={(e) => setReusoSel(e.target.value)}>
                          {reuso.map((q) => <option key={q.id} value={q.id}>{q.titulo} ({lista(q.perguntas).length} perguntas)</option>)}
                        </select>
                      </Campo>
                      <div className="qf-full" style={{ display: "flex", gap: 6, justifyContent: "flex-end", flexWrap: "wrap" }}>
                        <button type="button" className="vx-btn vx-btn-sm" onClick={() => setReuso(null)}>Cancelar</button>
                        <button type="button" className="vx-btn vx-btn-sm vx-btn-primary" onClick={aplicarReuso}><Check size={14} /> Adicionar perguntas</button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="qf-grid3" role="group" aria-label="Formas de adicionar perguntas">
                {[
                  { id: "massa", titulo: "Adicionar em massa", desc: "Cole várias perguntas de uma vez.", Ic: ListPlus },
                  { id: "individual", titulo: "Adicionar pergunta", desc: "Crie uma pergunta e escolha o formato.", Ic: Plus },
                  { id: "ia", titulo: "Gerar com IA", desc: "Sugestões conforme a campanha.", Ic: Sparkles },
                ].map(({ id, titulo, desc, Ic }) => {
                  const sel = modo === id;
                  return (
                    <button key={id} type="button" aria-expanded={sel} aria-controls={`qf-modo-${id}`} className="qf-tile qf-foco" onClick={() => { setModo(sel ? "" : id); setFalha({ onde: "", texto: "" }); }}
                      style={{ padding: 12, border: `1px solid ${sel ? "var(--brand)" : "var(--border)"}`, background: sel ? "var(--brand-50)" : "var(--surface)" }}>
                      <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 600 }}><Ic size={15} aria-hidden="true" style={{ color: "var(--brand)" }} /> {titulo}</span>
                      <span className="qf-sub" style={{ margin: 0, fontSize: 11.5 }}>{desc}</span>
                    </button>
                  );
                })}
              </div>

              {modo === "massa" && (
                <div id="qf-modo-massa" className="qf-item" style={{ padding: 12, marginTop: 10 }}>
                  <label className="vx-label" htmlFor="qf-massa">Perguntas — uma pergunta por linha</label>
                  <textarea id="qf-massa" className="vx-input" rows={8} value={textoMassa} onChange={(e) => { setTextoMassa(e.target.value); setPreviaImport(null); }}
                    placeholder={"Ex.:\nQual o tamanho da equipe?\nJá utiliza algum fornecedor hoje?\nQual o orçamento disponível?"} />
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
                    <span className="qf-sub" aria-live="polite" style={{ margin: 0 }}><b>{qtdMassa}</b> {qtdMassa === 1 ? "pergunta identificada" : "perguntas identificadas"}</span>
                    <button type="button" className="vx-btn vx-btn-sm vx-btn-ghost" disabled={!textoMassa} onClick={() => { setTextoMassa(""); setPreviaImport(null); }}><X size={14} /> Limpar</button>
                  </div>
                  <div className="qf-campos" style={{ marginTop: 6 }}>
                    <Campo id="qf-massa-fmt" label="Formato das respostas">
                      <select id="qf-massa-fmt" className="vx-input" value={formatoMassa} onChange={(e) => setFormatoMassa(e.target.value)}>
                        {FORMATOS_PERGUNTA.filter((f) => !FORMATOS_COM_OPCOES.includes(f.id)).map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
                      </select>
                    </Campo>
                    <div style={{ display: "flex", alignItems: "flex-end" }}>
                      <Check2 id="qf-massa-obr" checked={obrigMassa} onChange={setObrigMassa}>Definir todas as perguntas como obrigatórias</Check2>
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                    <button type="button" className="vx-btn vx-btn-sm vx-btn-primary" disabled={!qtdMassa} onClick={adicionarEmMassa}><Plus size={14} /> Adicionar {qtdMassa} {qtdMassa === 1 ? "pergunta" : "perguntas"}</button>
                    <button type="button" className="vx-btn vx-btn-sm vx-btn-ai" disabled={!textoMassa.trim() || !!ocupado} onClick={importacaoInteligente}>
                      {ocupado === "interp" ? <Loader size={14} /> : <Wand2 size={14} />} Importação inteligente
                    </button>
                  </div>
                  <p className="qf-sub" style={{ fontSize: 11.5 }}>A importação inteligente reconhece numeração, alternativas e sugere o formato de cada resposta. Você revisa antes de confirmar.</p>
                  {previaImport && (
                    <div style={{ marginTop: 10 }}>
                      <div className="vx-label">Prévia da importação ({previaImport.length})</div>
                      <PreviaPerguntas prefixo="qf-pimp" itens={previaImport} onChange={setPreviaImport} />
                      <div style={{ display: "flex", gap: 6, justifyContent: "flex-end", flexWrap: "wrap", marginTop: 8 }}>
                        <button type="button" className="vx-btn vx-btn-sm" onClick={() => setPreviaImport(null)}>Descartar</button>
                        <button type="button" className="vx-btn vx-btn-sm vx-btn-primary" disabled={!previaImport.length} onClick={() => confirmarPrevia(previaImport, () => { setPreviaImport(null); setTextoMassa(""); })}><Check size={14} /> Confirmar {previaImport.length} perguntas</button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {modo === "individual" && (
                <div id="qf-modo-individual" className="qf-item" style={{ padding: 12, marginTop: 10 }}>
                  <EditorPergunta key={rascunhoPergunta.id} p={rascunhoPergunta} prefixo="qf-nova" onChange={setRascunhoPergunta} />
                  <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}>
                    <button type="button" className="vx-btn vx-btn-sm vx-btn-primary" onClick={adicionarIndividual}><Plus size={14} /> Adicionar pergunta</button>
                  </div>
                </div>
              )}

              {modo === "ia" && (
                <div id="qf-modo-ia" className="qf-item" style={{ padding: 12, marginTop: 10 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span className="qf-sub" style={{ flex: 1, margin: 0, minWidth: 180 }}>{semId ? avisoSemId : "A IA sugere perguntas com base no segmento e no objetivo da campanha. Você revisa antes de adicionar."}</span>
                    {botaoIA({ chave: "ia-perg", onClick: () => gerarIA(true), children: <><Sparkles size={14} aria-hidden="true" /> Gerar perguntas</> })}
                  </div>
                  {previaIAPerg && (
                    <div style={{ marginTop: 10 }}>
                      <PreviaPerguntas prefixo="qf-piap" itens={previaIAPerg} onChange={setPreviaIAPerg} />
                      <div style={{ display: "flex", gap: 6, justifyContent: "flex-end", flexWrap: "wrap", marginTop: 8 }}>
                        <button type="button" className="vx-btn vx-btn-sm" onClick={() => setPreviaIAPerg(null)}>Descartar</button>
                        <button type="button" className="vx-btn vx-btn-sm vx-btn-primary" disabled={!previaIAPerg.length} onClick={() => confirmarPrevia(previaIAPerg, () => setPreviaIAPerg(null))}><Check size={14} /> Adicionar {previaIAPerg.length} perguntas</button>
                      </div>
                    </div>
                  )}
                </div>
              )}
              <Erro texto={erroEm("ia-perg", "reuso", "interp", "individual")} />

              {/* Lista de perguntas */}
              <div style={{ marginTop: 14 }}>
                {perguntas.length > 0 && (
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
                    <Check2 id="qf-sel-todas" checked={selecionadas.length === perguntas.length} onChange={(v) => setSelecionadas(v ? perguntas.map((p) => p.id) : [])}>
                      {selecionadas.length ? `${selecionadas.length} selecionada(s)` : `Selecionar todas (${perguntas.length})`}
                    </Check2>
                    {selecionadas.length > 0 && (
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginLeft: "auto" }}>
                        <button type="button" className="vx-btn vx-btn-sm" onClick={() => marcarObrigatorias(true)}>Tornar obrigatórias</button>
                        <button type="button" className="vx-btn vx-btn-sm" onClick={() => marcarObrigatorias(false)}>Tornar opcionais</button>
                        <button type="button" className="vx-btn vx-btn-sm vx-btn-danger" onClick={() => { if (window.confirm(`Excluir ${selecionadas.length} pergunta(s)?`)) removerPerguntas(selecionadas); }}><Trash2 size={14} /> Excluir selecionadas</button>
                      </div>
                    )}
                  </div>
                )}
                <div style={{ display: "grid", gap: 6 }}>
                  {perguntas.map((p, idx) => {
                    const sel = selecionadas.includes(p.id);
                    const ed = editando === p.id;
                    return (
                      <div key={p.id} className="qf-item" draggable={!ed}
                        onDragStart={(e) => { setArrastando(idx); e.dataTransfer.effectAllowed = "move"; }}
                        onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; }}
                        onDrop={(e) => { e.preventDefault(); if (arrastando != null) mover(arrastando, idx); setArrastando(null); }}
                        onDragEnd={() => setArrastando(null)}
                        style={{ padding: "2px 4px", opacity: arrastando === idx ? 0.5 : 1, borderColor: sel ? "var(--brand)" : undefined }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 2 }}>
                          <span aria-hidden="true" title="Arraste para reordenar" style={{ cursor: "grab", color: "var(--icon-secondary)", display: "inline-flex", padding: "0 2px" }}><GripVertical size={16} /></span>
                          <input type="checkbox" aria-label={`Selecionar pergunta ${idx + 1}`} checked={sel} onChange={(e) => setSelecionadas((s) => (e.target.checked ? [...s, p.id] : s.filter((x) => x !== p.id)))} style={{ margin: "0 6px" }} />
                          <span className="qf-sub" style={{ fontWeight: 600, minWidth: 20, margin: 0 }}>{idx + 1}.</span>
                          <div style={{ flex: 1, minWidth: 0, padding: "6px 0" }}>
                            <div style={{ fontSize: 13, color: p.texto ? "var(--ink)" : "var(--muted-2)", overflowWrap: "anywhere" }}>{p.texto || "Pergunta sem texto"}</div>
                            <div className="qf-sub" style={{ fontSize: 11.5, margin: 0 }}>{nomeFormato(p.tipo)} · {p.obrigatoria ? "Obrigatória" : "Opcional"}{p.condicionalDe ? " · Condicional" : ""}</div>
                          </div>
                          <button type="button" className="qf-ico" aria-label={`Mover pergunta ${idx + 1} para cima`} disabled={idx === 0} onClick={() => mover(idx, idx - 1)}><ArrowUp size={15} /></button>
                          <button type="button" className="qf-ico" aria-label={`Mover pergunta ${idx + 1} para baixo`} disabled={idx === perguntas.length - 1} onClick={() => mover(idx, idx + 1)}><ArrowDown size={15} /></button>
                          <button type="button" className="qf-ico" aria-expanded={ed} aria-label={`Editar pergunta ${idx + 1}`} onClick={() => setEditando(ed ? null : p.id)}><Pencil size={15} /></button>
                          <button type="button" className="qf-ico" aria-label={`Duplicar pergunta ${idx + 1}`} onClick={() => duplicarPergunta(p)}><Copy size={15} /></button>
                          <button type="button" className="qf-ico qf-ico-del" aria-label={`Excluir pergunta ${idx + 1}`} onClick={() => removerPerguntas([p.id])}><Trash2 size={15} /></button>
                        </div>
                        {ed && (
                          <div style={{ padding: "4px 8px 10px 30px" }}>
                            <EditorPergunta p={p} prefixo="qf-ed" onChange={atualizarPergunta} />
                            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 6 }}>
                              <button type="button" className="vx-btn vx-btn-sm" onClick={() => setEditando(null)}><Check size={14} /> Concluir</button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                {!perguntas.length && <div className="qf-sub" style={{ textAlign: "center", padding: "12px 0" }}>Nenhuma pergunta adicionada. Use uma das opções acima para montar o questionário.</div>}
              </div>
            </Secao>
          )}

          {CATS_REQ.filter((k) => cats.has(k)).map((k) => (
            <ListaRequisitos key={k} categoria={k} itens={lista(cfg[k])} onChange={(itens) => salvar({ [k]: itens })} />
          ))}

          {/* Inteligência de qualificação — oculta no assistente de criação */}
          {!ocultarInteligencia && <div style={{ marginTop: 22 }}>
            <h3 className="qf-h3" style={{ fontSize: 14.5 }}>Inteligência de qualificação</h3>
            <p className="qf-sub">Identifique os clientes com maior aderência ao perfil desejado.</p>
          </div>}

          {!ocultarInteligencia && <div className="vx-card" style={{ padding: 16, marginTop: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <span aria-hidden="true" style={{ width: 36, height: 36, borderRadius: 10, background: "var(--indigo-50)", color: "var(--indigo)", display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Sparkles size={18} /></span>
              <div style={{ flex: 1, minWidth: 180 }}>
                <h4 className="qf-h3">Critérios de qualificação</h4>
                <p className="qf-sub">Regras que definem a aderência de cada lead ao perfil desejado.</p>
              </div>
              {botaoIA({ chave: "crit", desabilitado: !requisitos.length, onClick: sugerirCriterios, children: <><Sparkles size={14} aria-hidden="true" /> Sugerir critérios automaticamente</> })}
            </div>
            {!requisitos.length && <p className="qf-sub" style={{ fontSize: 11.5 }}>Adicione perguntas ou requisitos acima para criar critérios.</p>}

            {previaCrit && (
              <div className="qf-item" style={{ padding: 12, marginTop: 12 }}>
                <div className="vx-label">Critérios sugeridos ({previaCrit.criterios.length}) · percentual mínimo sugerido: {previaCrit.percentualMinimo}%</div>
                <div style={{ display: "grid", gap: 6 }}>
                  {previaCrit.criterios.map((c, i) => (
                    <div key={c.id} style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                      <input aria-label={`Nome do critério sugerido ${i + 1}`} className="vx-input" style={{ flex: 1, minWidth: 160 }} value={c.nome}
                        onChange={(e) => setPreviaCrit({ ...previaCrit, criterios: previaCrit.criterios.map((x) => (x.id === c.id ? { ...x, nome: e.target.value } : x)) })} />
                      <span className="qf-sub" style={{ margin: 0, maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{nomeRequisito(c.requisitoId)}</span>
                      <label className="qf-sub" htmlFor={`qf-pc-peso-${c.id}`} style={{ margin: 0 }}>Peso</label>
                      <input id={`qf-pc-peso-${c.id}`} type="number" min={1} max={10} className="vx-input" style={{ width: 72 }} value={c.peso}
                        onChange={(e) => setPreviaCrit({ ...previaCrit, criterios: previaCrit.criterios.map((x) => (x.id === c.id ? { ...x, peso: Math.min(10, Math.max(1, Number(e.target.value) || 1)) } : x)) })} />
                      <button type="button" className="qf-ico qf-ico-del" aria-label={`Remover critério sugerido ${i + 1}`} onClick={() => setPreviaCrit({ ...previaCrit, criterios: previaCrit.criterios.filter((x) => x.id !== c.id) })}><Trash2 size={15} /></button>
                    </div>
                  ))}
                </div>
                <div style={{ display: "flex", gap: 6, justifyContent: "flex-end", flexWrap: "wrap", marginTop: 8 }}>
                  <button type="button" className="vx-btn vx-btn-sm" onClick={() => setPreviaCrit(null)}>Descartar</button>
                  <button type="button" className="vx-btn vx-btn-sm vx-btn-primary" onClick={aplicarCriterios}><Check size={14} /> Aplicar critérios</button>
                </div>
              </div>
            )}

            <div style={{ display: "grid", gap: 8, marginTop: 12 }}>
              {criterios.map((c, i) => {
                const id = `qf-crit-${c.id}`;
                return (
                  <div key={c.id} className="qf-item" style={{ padding: 10 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
                      <span style={{ flex: 1, fontSize: 12.5, fontWeight: 600 }}>Critério {i + 1}{c.eliminatorio ? " · Eliminatório" : ""}{c.obrigatorio ? " · Obrigatório" : ""}</span>
                      <button type="button" className="qf-ico qf-ico-del" aria-label={`Remover critério ${i + 1}`} onClick={() => setCriterios(criterios.filter((x) => x.id !== c.id))}><Trash2 size={15} /></button>
                    </div>
                    <div className="qf-campos">
                      <Campo id={`${id}-nome`} label="Nome do critério">
                        <input id={`${id}-nome`} className="vx-input" value={c.nome} placeholder="Ex.: Possui equipe comercial" onChange={(e) => atualizarCriterio({ ...c, nome: e.target.value })} />
                      </Campo>
                      <Campo id={`${id}-grupo`} label="Grupo">
                        <input id={`${id}-grupo`} className="vx-input" value={c.grupo} placeholder="Ex.: Perfil do cliente" onChange={(e) => atualizarCriterio({ ...c, grupo: e.target.value })} />
                      </Campo>
                      <Campo id={`${id}-req`} label="Requisito avaliado">
                        {selectRequisito({ id: `${id}-req`, value: c.requisitoId, onChange: (v) => atualizarCriterio({ ...c, requisitoId: v }) })}
                      </Campo>
                      <Campo id={`${id}-cond`} label="Condição">
                        <select id={`${id}-cond`} className="vx-input" value={c.condicao} onChange={(e) => atualizarCriterio({ ...c, condicao: e.target.value })}>
                          {CONDICOES.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
                        </select>
                      </Campo>
                      {!SEM_VALOR.includes(c.condicao) && (
                        <Campo id={`${id}-esp`} label="Resposta esperada" full dica={c.condicao === "entre" ? "Informe mínimo e máximo separados por hífen. Ex.: 10-50" : undefined}>
                          <input id={`${id}-esp`} className="vx-input" value={c.respostaEsperada ?? ""} placeholder={c.condicao === "entre" ? "Ex.: 10-50" : "Ex.: Sim, mais de 10 vendedores"} onChange={(e) => atualizarCriterio({ ...c, respostaEsperada: e.target.value })} />
                        </Campo>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            {!criterios.length && !previaCrit && <p className="qf-sub" style={{ textAlign: "center", padding: "8px 0" }}>Nenhum critério definido. Sem critérios não há pontuação de aderência.</p>}
            <button type="button" className="vx-btn vx-btn-sm" style={{ marginTop: 10 }} disabled={!requisitos.length}
              onClick={() => setCriterios([...criterios, criarCriterioFicha({ requisitoId: requisitos[0]?.id || "" })])}><Plus size={14} /> Adicionar critério</button>
            <Erro texto={erroEm("crit")} />
          </div>}

          {/* Percentual mínimo */}
          {!ocultarInteligencia && <div className="vx-card" style={{ padding: 16, marginTop: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{ flex: 1 }}>
                <label htmlFor="qf-perc" className="qf-h3" style={{ display: "block" }}>Percentual mínimo de qualificação</label>
                <p className="qf-sub">Aderência necessária para considerar um lead qualificado.</p>
              </div>
              <span aria-hidden="true" style={{ fontSize: 24, fontWeight: 800, color: "var(--brand)" }}>{percentual}%</span>
            </div>
            <input id="qf-perc" type="range" min={10} max={100} step={5} value={percentual} aria-valuetext={`${percentual}%`}
              onChange={(e) => salvar({ percentualMinimo: Number(e.target.value) })} />
            <div style={{ display: "grid", gap: 8, marginTop: 6 }}>
              {[
                ["qualificado", "Qualificado", "var(--green)"],
                ["nao_qualificado", "Não qualificado", "var(--red)"],
                ["pendente_analise", "Pendente de análise", "var(--amber)"],
              ].map(([k, nome, cor]) => (
                <div key={k} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                  <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: "50%", background: cor, flexShrink: 0, marginTop: 4 }} />
                  <div>
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--ink)" }}>{nome}</div>
                    <div className="qf-sub" style={{ margin: 0 }}>{descricoes[k]}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>}

          {/* Configurações avançadas */}
          {!ocultarInteligencia && <div className="vx-card" style={{ marginTop: 12, padding: 0, overflow: "hidden" }}>
            <button type="button" className="qf-foco" aria-expanded={avancado} aria-controls="qf-avancado" onClick={() => setAvancado(!avancado)}
              style={{ width: "100%", minHeight: 52, display: "flex", alignItems: "center", gap: 10, padding: "10px 16px", background: "transparent", border: "none", cursor: "pointer", font: "inherit", color: "var(--ink)", textAlign: "left" }}>
              <Settings size={16} aria-hidden="true" style={{ color: "var(--icon-secondary)" }} />
              <span style={{ flex: 1 }}>
                <span className="qf-h3" style={{ display: "block" }}>Configurações avançadas</span>
                <span className="qf-sub" style={{ display: "block" }}>Pesos, respostas positivas e negativas, critérios obrigatórios e eliminatórios e regras condicionais.</span>
              </span>
              <ChevronDown size={18} aria-hidden="true" style={{ transform: avancado ? "rotate(180deg)" : "none", transition: "transform .2s", color: "var(--icon-secondary)" }} />
            </button>
            {avancado && (
              <div id="qf-avancado" style={{ padding: "0 16px 16px", display: "grid", gap: 16 }}>
                <div>
                  <h5 className="qf-h3" style={{ fontSize: 13 }}>Critérios: pesos e respostas</h5>
                  <p className="qf-sub" style={{ marginBottom: 8 }}>Peso de 1 a 10. Critérios obrigatórios precisam ser atendidos; eliminatórios desqualificam o lead quando não atendidos.</p>
                  {!criterios.length && <p className="qf-sub">Nenhum critério definido.</p>}
                  <div style={{ display: "grid", gap: 8 }}>
                    {criterios.map((c, i) => {
                      const id = `qf-av-${c.id}`;
                      return (
                        <div key={c.id} className="qf-item" style={{ padding: 10 }}>
                          <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 4 }}>{i + 1}. {c.nome || nomeRequisito(c.requisitoId)}</div>
                          <div className="qf-campos">
                            <Campo id={`${id}-peso`} label={`Peso: ${c.peso}`}>
                              <input id={`${id}-peso`} type="range" min={1} max={10} step={1} value={c.peso} onChange={(e) => atualizarCriterio({ ...c, peso: Number(e.target.value) })} />
                            </Campo>
                            <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "flex-end" }}>
                              <Check2 id={`${id}-obr`} checked={c.obrigatorio} onChange={(v) => atualizarCriterio({ ...c, obrigatorio: v })}>Obrigatório</Check2>
                              <Check2 id={`${id}-eli`} checked={c.eliminatorio} onChange={(v) => atualizarCriterio({ ...c, eliminatorio: v })}>Eliminatório</Check2>
                            </div>
                            <Campo id={`${id}-pos`} label="Respostas positivas (separadas por vírgula)">
                              <input id={`${id}-pos`} key={`${c.id}-pos-${lista(c.positivas).join("|")}`} className="vx-input" defaultValue={lista(c.positivas).join(", ")} placeholder="Ex.: Sim, Imediato"
                                onBlur={(e) => atualizarCriterio({ ...c, positivas: separar(e.target.value) })} />
                            </Campo>
                            <Campo id={`${id}-neg`} label="Respostas negativas (separadas por vírgula)">
                              <input id={`${id}-neg`} key={`${c.id}-neg-${lista(c.negativas).join("|")}`} className="vx-input" defaultValue={lista(c.negativas).join(", ")} placeholder="Ex.: Não, Sem previsão"
                                onBlur={(e) => atualizarCriterio({ ...c, negativas: separar(e.target.value) })} />
                            </Campo>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {cats.has("perguntas") && perguntas.length > 1 && (
                  <div>
                    <h5 className="qf-h3" style={{ fontSize: 13 }}>Perguntas condicionais</h5>
                    <p className="qf-sub" style={{ marginBottom: 8 }}>Exiba uma pergunta somente quando outra tiver uma resposta específica.</p>
                    <div style={{ display: "grid", gap: 8 }}>
                      {perguntas.map((p, i) => {
                        const id = `qf-cp-${p.id}`;
                        return (
                          <div key={p.id} className="qf-campos qf-item" style={{ padding: 10 }}>
                            <div className="qf-full" style={{ fontSize: 12.5, fontWeight: 600 }}>{i + 1}. {p.texto || "Pergunta sem texto"}</div>
                            <Campo id={`${id}-de`} label="Exibir somente se a pergunta">
                              <select id={`${id}-de`} className="vx-input" value={p.condicionalDe || ""} onChange={(e) => atualizarPergunta({ ...p, condicionalDe: e.target.value || null, condicionalValor: e.target.value ? p.condicionalValor : null })}>
                                <option value="">Sempre exibir</option>
                                {perguntasSimNaoOuOpcao.filter((x) => x.id !== p.id).map((x) => <option key={x.id} value={x.id}>{x.texto.slice(0, 80)}</option>)}
                              </select>
                            </Campo>
                            {p.condicionalDe && (
                              <Campo id={`${id}-val`} label="Tiver a resposta">
                                <input id={`${id}-val`} className="vx-input" value={p.condicionalValor || ""} placeholder="Ex.: Sim" onChange={(e) => atualizarPergunta({ ...p, condicionalValor: e.target.value })} />
                              </Campo>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {cats.has("perguntas") && perguntas.length > 0 && CATS_REQ.some((k) => cats.has(k) && lista(cfg[k]).length) && (
                  <div>
                    <h5 className="qf-h3" style={{ fontSize: 13 }}>Requisitos condicionais</h5>
                    <p className="qf-sub" style={{ marginBottom: 8 }}>Peça um documento, evidência ou informação somente quando uma pergunta tiver determinada resposta.</p>
                    <div style={{ display: "grid", gap: 8 }}>
                      {CATS_REQ.filter((k) => cats.has(k)).flatMap((k) => lista(cfg[k]).map((r) => {
                        const id = `qf-cr-${r.id}`;
                        const upd = (nr) => salvar({ [k]: lista(cfg[k]).map((x) => (x.id === r.id ? nr : x)) });
                        return (
                          <div key={r.id} className="qf-campos qf-item" style={{ padding: 10 }}>
                            <div className="qf-full" style={{ fontSize: 12.5, fontWeight: 600 }}>{CONF_REQ[k].item}: {r.nome || "Sem nome"}</div>
                            <Campo id={`${id}-de`} label="Solicitar somente se a pergunta">
                              <select id={`${id}-de`} className="vx-input" value={r.condicionalDe || ""} onChange={(e) => {
                                const v = e.target.value;
                                if (v) upd({ ...r, condicionalDe: v, condicionalValor: r.condicionalValor ?? "" });
                                else { const { condicionalDe, condicionalValor, ...resto } = r; upd(resto); }
                              }}>
                                <option value="">Sempre solicitar</option>
                                {perguntasSimNaoOuOpcao.map((x) => <option key={x.id} value={x.id}>{x.texto.slice(0, 80)}</option>)}
                              </select>
                            </Campo>
                            {r.condicionalDe && (
                              <Campo id={`${id}-val`} label="Tiver a resposta">
                                <input id={`${id}-val`} className="vx-input" value={r.condicionalValor || ""} placeholder="Ex.: Sim" onChange={(e) => upd({ ...r, condicionalValor: e.target.value })} />
                              </Campo>
                            )}
                          </div>
                        );
                      }))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>}
        </>
      )}
    </div>
  );
}
