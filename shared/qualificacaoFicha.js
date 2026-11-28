// Ficha individual de qualificação de leads.
//
// A campanha define o que precisa ser coletado de cada contato (perguntas,
// documentos, fotos, áudios/vídeos, dados complementares e links) e os
// critérios de aderência ao perfil desejado. Cada lead tem a sua ficha.
//
// Compartilhado entre frontend e backend. O backend é a autoridade: o
// percentual e o status são sempre recalculados no servidor com os critérios
// aprovados pela empresa. Regras:
//   - resposta ausente nunca conta como positiva;
//   - sem critério definido não há pontuação;
//   - evidência que não pôde ser validada vai para revisão (nunca aprova);
//   - preencher tudo não significa qualificar.

import { avaliarCriterio, criarPergunta } from "./qualificacaoLeads.js";

export const CATEGORIAS_QUALIFICACAO = [
  { id: "perguntas", titulo: "Perguntas e respostas", descricao: "Questionário de qualificação." },
  { id: "documentos", titulo: "Documentos", descricao: "Comprovantes, contratos e arquivos." },
  { id: "fotos", titulo: "Fotos e imagens", descricao: "Registros visuais e evidências." },
  { id: "midias", titulo: "Áudios e vídeos", descricao: "Registros e demonstrações." },
  { id: "dados", titulo: "Dados complementares", descricao: "Informações específicas do cliente." },
  { id: "links", titulo: "Links e referências", descricao: "Sites, redes sociais e outros links." },
];

// Formatos de resposta das perguntas (inclui os já existentes).
export const FORMATOS_PERGUNTA = [
  { id: "texto_curto", nome: "Texto curto" },
  { id: "texto_longo", nome: "Texto longo" },
  { id: "sim_nao", nome: "Sim ou não" },
  { id: "escolha_unica", nome: "Seleção única" },
  { id: "multipla_escolha", nome: "Múltipla escolha" },
  { id: "numero", nome: "Número" },
  { id: "valor_monetario", nome: "Valor monetário" },
  { id: "data", nome: "Data" },
  { id: "escala", nome: "Escala de avaliação" },
  { id: "menu_suspenso", nome: "Menu suspenso" },
];
export const FORMATOS_COM_OPCOES = ["escolha_unica", "multipla_escolha", "menu_suspenso"];

export const FORMATOS_DADO = [
  { id: "texto", nome: "Texto" },
  { id: "numero", nome: "Número" },
  { id: "moeda", nome: "Valor monetário" },
  { id: "data", nome: "Data" },
  { id: "documento_fiscal", nome: "Documento fiscal (CNPJ/CPF ou equivalente)" },
  { id: "email", nome: "E-mail" },
  { id: "telefone", nome: "Telefone" },
];

export const FORMATOS_ARQUIVO = {
  pdf: { nome: "PDF", mimes: ["application/pdf"] },
  imagem: { nome: "Imagem", mimes: ["image/jpeg", "image/png", "image/webp", "image/heic"] },
  audio: { nome: "Áudio", mimes: ["audio/mpeg", "audio/webm", "audio/ogg", "audio/mp4", "audio/wav", "audio/x-m4a"] },
  video: { nome: "Vídeo", mimes: ["video/mp4", "video/webm", "video/quicktime"] },
};

// Campos que o lead já tem: não são pedidos de novo como "dados complementares".
export const CAMPOS_DO_LEAD = ["nome", "empresa", "cargo", "telefone", "email"];

export const STATUS_FICHA = {
  nao_iniciado: { id: "nao_iniciado", nome: "Não iniciado", cor: "var(--muted)" },
  em_preenchimento: { id: "em_preenchimento", nome: "Em preenchimento", cor: "var(--brand)" },
  pendente_analise: { id: "pendente_analise", nome: "Pendente de análise", cor: "#B45309" },
  qualificado: { id: "qualificado", nome: "Qualificado", cor: "#15803D" },
  nao_qualificado: { id: "nao_qualificado", nome: "Não qualificado", cor: "#B91C1C" },
};

export const STATUS_EVIDENCIA = {
  pendente: { id: "pendente", nome: "Pendente" },
  validado: { id: "validado", nome: "Validado" },
  insuficiente: { id: "insuficiente", nome: "Insuficiente" },
  inconsistente: { id: "inconsistente", nome: "Inconsistente" },
};

export const PROXIMAS_ACOES = {
  agendar_reuniao: "Agendar reunião comercial",
  encaminhar_negociacao: "Encaminhar para negociação",
  solicitar_documentacao: "Solicitar documentação complementar",
  confirmar_informacao: "Confirmar uma informação",
  novo_contato: "Realizar novo contato",
  aguardar_revisao: "Aguardar revisão da empresa",
  encerrar_qualificacao: "Encerrar qualificação",
};

export const PERCENTUAL_PADRAO = 70;

const novoId = (p) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
const vazio = (v) => v == null || (typeof v === "string" && v.trim() === "") || (Array.isArray(v) && v.length === 0);
const lista = (v) => (Array.isArray(v) ? v : []);
const limitar = (v, min, max) => Math.min(max, Math.max(min, v));

export function percentualValido(p) {
  const n = Math.round((Number(p) || PERCENTUAL_PADRAO) / 5) * 5;
  return limitar(n, 10, 100);
}

// ── Estruturas padrão ──────────────────────────────────────────────────
export function criarRequisito(categoria, dados = {}) {
  const base = { id: dados.id || novoId(categoria.slice(0, 3)), nome: String(dados.nome || "").slice(0, 160), descricao: String(dados.descricao || "").slice(0, 600), obrigatorio: !!dados.obrigatorio };
  const cond = dados.condicionalDe ? { condicionalDe: dados.condicionalDe, condicionalValor: dados.condicionalValor ?? "" } : {};
  if (categoria === "documentos") return { ...base, ...cond, formatos: lista(dados.formatos).length ? dados.formatos : ["pdf", "imagem"], minimo: limitar(Number(dados.minimo) || 1, 1, 20), criterioValidacao: String(dados.criterioValidacao || "").slice(0, 400) };
  if (categoria === "fotos") return { ...base, ...cond, minimo: limitar(Number(dados.minimo) || 1, 1, 20), criterioValidacao: String(dados.criterioValidacao || "").slice(0, 400) };
  if (categoria === "midias") return { ...base, ...cond, formato: ["audio", "video", "ambos"].includes(dados.formato) ? dados.formato : "ambos", minimo: limitar(Number(dados.minimo) || 1, 1, 10) };
  if (categoria === "dados") return { ...base, ...cond, formato: FORMATOS_DADO.some((f) => f.id === dados.formato) ? dados.formato : "texto" };
  if (categoria === "links") return { ...base, ...cond, tipo: dados.tipo || "outro" };
  return base;
}

export function criarCriterioFicha(dados = {}) {
  return {
    id: dados.id || novoId("crit"),
    nome: String(dados.nome || "").slice(0, 120),
    grupo: String(dados.grupo || dados.nome || "").slice(0, 80),
    requisitoId: dados.requisitoId || dados.perguntaId || "",
    condicao: dados.condicao || "nao_vazio",
    respostaEsperada: dados.respostaEsperada ?? "",
    positivas: lista(dados.positivas).map(String),
    negativas: lista(dados.negativas).map(String),
    peso: limitar(Number(dados.peso) || 1, 1, 10),
    obrigatorio: !!(dados.obrigatorio ?? dados.obrigatoria),
    eliminatorio: !!(dados.eliminatorio ?? dados.eliminatoria),
  };
}

export function configPadrao() {
  return { ativa: false, categorias: [], documentos: [], fotos: [], midias: [], dados: [], links: [], criterios: [], percentualMinimo: PERCENTUAL_PADRAO, versao: 0 };
}

// Normaliza o que vier do cliente ou do banco (aceita campos ausentes).
export function normalizarConfig(c = {}, criteriosLegados = []) {
  const p = configPadrao();
  const cfg = c && typeof c === "object" ? c : {};
  const categorias = lista(cfg.categorias).filter((id) => CATEGORIAS_QUALIFICACAO.some((x) => x.id === id));
  const out = {
    ...p,
    ativa: !!cfg.ativa,
    categorias: [...new Set(categorias)],
    percentualMinimo: percentualValido(cfg.percentualMinimo ?? PERCENTUAL_PADRAO),
    versao: Number(cfg.versao) || 0,
  };
  for (const cat of ["documentos", "fotos", "midias", "dados", "links"]) out[cat] = lista(cfg[cat]).slice(0, 50).map((r) => criarRequisito(cat, r));
  const criterios = lista(cfg.criterios).length ? cfg.criterios : lista(criteriosLegados);
  out.criterios = criterios.slice(0, 60).map(criarCriterioFicha);
  return out;
}

// ── Requisitos (lista única, na ordem de exibição) ─────────────────────
export function listarRequisitos(config, perguntas = []) {
  const cfg = normalizarConfig(config);
  const sel = new Set(cfg.categorias);
  const out = [];
  if (sel.has("perguntas")) {
    for (const p of [...lista(perguntas)].sort((a, b) => (Number(a.ordem) || 0) - (Number(b.ordem) || 0))) {
      out.push({ id: p.id, categoria: "perguntas", nome: p.texto, tipo: p.tipo, opcoes: lista(p.opcoes), obrigatorio: !!p.obrigatoria, condicionalDe: p.condicionalDe || null, condicionalValor: p.condicionalValor ?? null });
    }
  }
  for (const cat of ["dados", "documentos", "fotos", "midias", "links"]) {
    if (!sel.has(cat)) continue;
    for (const r of cfg[cat]) out.push({ ...r, categoria: cat });
  }
  return out;
}

const valorTexto = (v) => (Array.isArray(v) ? v.join(", ") : v == null ? "" : String(v));

export function requisitoVisivel(req, ficha) {
  if (!req.condicionalDe) return true;
  const ref = ficha?.respostas?.[req.condicionalDe];
  if (vazio(ref)) return false;
  if (req.condicionalValor == null || req.condicionalValor === "") return true;
  const esperado = String(req.condicionalValor).toLowerCase();
  return Array.isArray(ref) ? ref.some((x) => String(x).toLowerCase() === esperado) : String(ref).toLowerCase() === esperado;
}

const ehArquivo = (cat) => ["documentos", "fotos", "midias"].includes(cat);

export function requisitoPreenchido(req, ficha) {
  if (ehArquivo(req.categoria)) return lista(ficha?.arquivos?.[req.id]).length >= (Number(req.minimo) || 1);
  return !vazio(ficha?.respostas?.[req.id]);
}

export function progressoFicha(requisitos, ficha) {
  const visiveis = requisitos.filter((r) => requisitoVisivel(r, ficha));
  const preenchidos = visiveis.filter((r) => requisitoPreenchido(r, ficha)).length;
  const obrigatoriosFaltando = visiveis.filter((r) => r.obrigatorio && !requisitoPreenchido(r, ficha)).map((r) => ({ id: r.id, nome: r.nome, categoria: r.categoria }));
  return { total: visiveis.length, preenchidos, percentual: visiveis.length ? Math.round((preenchidos / visiveis.length) * 100) : 0, obrigatoriosFaltando };
}

// Estado de validação dos arquivos de um requisito.
export function statusEvidencia(req, ficha) {
  const arqs = lista(ficha?.arquivos?.[req.id]);
  if (!arqs.length) return "pendente";
  if (arqs.some((a) => a.validacao === "inconsistente")) return "inconsistente";
  if (arqs.some((a) => a.validacao === "insuficiente")) return "insuficiente";
  if (arqs.length < (Number(req.minimo) || 1)) return "insuficiente";
  if (arqs.some((a) => a.validacao !== "validado")) return "pendente";
  return "validado";
}

// Avalia um critério: true (atende), false (não atende) ou null (não dá para
// concluir — falta informação ou evidência ainda não validada).
function avaliarCriterioFicha(crit, req, ficha) {
  if (!req) return null;
  if (ehArquivo(req.categoria)) {
    const st = statusEvidencia(req, ficha);
    if (st === "validado") return true;
    if (st === "inconsistente") return false;
    if (st === "insuficiente" && lista(ficha?.arquivos?.[req.id]).length && lista(ficha.arquivos[req.id]).every((a) => a.validacao && a.validacao !== "pendente")) return false;
    return null;
  }
  const v = ficha?.respostas?.[req.id];
  if (vazio(v)) return null;
  const valores = Array.isArray(v) ? v.map((x) => String(x).toLowerCase()) : [String(v).toLowerCase()];
  if (crit.negativas.some((n) => valores.includes(String(n).toLowerCase()))) return false;
  if (crit.positivas.length) return crit.positivas.some((p) => valores.includes(String(p).toLowerCase()));
  return avaliarCriterio(Array.isArray(v) ? v.join(", ") : v, { condicao: crit.condicao, respostaEsperada: crit.respostaEsperada });
}

// Análise completa da ficha. `acoes` = ids das atividades ativas da campanha
// (para a próxima ação recomendada respeitar o que a campanha faz).
export function analisarFicha({ config, perguntas = [], ficha = {}, acoes = [] }) {
  const cfg = normalizarConfig(config);
  const requisitos = listarRequisitos(cfg, perguntas);
  const porId = new Map(requisitos.map((r) => [r.id, r]));
  const prog = progressoFicha(requisitos, ficha);

  const evidencias = requisitos.filter((r) => ehArquivo(r.categoria) && requisitoVisivel(r, ficha)).map((r) => ({ id: r.id, nome: r.nome, categoria: r.categoria, obrigatorio: r.obrigatorio, status: statusEvidencia(r, ficha) }));
  const ordemGravidade = ["validado", "pendente", "insuficiente", "inconsistente"];
  const statusValidacao = evidencias.filter((e) => e.obrigatorio || e.status !== "pendente")
    .reduce((pior, e) => (ordemGravidade.indexOf(e.status) > ordemGravidade.indexOf(pior) ? e.status : pior), "validado");

  const criterios = cfg.criterios.filter((c) => { const r = porId.get(c.requisitoId); return r && requisitoVisivel(r, ficha); });
  const avaliados = criterios.map((c) => ({ ...c, requisitoNome: porId.get(c.requisitoId)?.nome || "", resultado: avaliarCriterioFicha(c, porId.get(c.requisitoId), ficha) }));

  const pesoTotal = avaliados.reduce((s, c) => s + c.peso, 0);
  const pesoAtendido = avaliados.filter((c) => c.resultado === true).reduce((s, c) => s + c.peso, 0);
  const aderencia = pesoTotal > 0 ? Math.round((pesoAtendido / pesoTotal) * 100) : null;

  const grupos = new Map();
  for (const c of avaliados) {
    const g = c.grupo || c.nome || c.requisitoNome || "Critério";
    const at = grupos.get(g) || { nome: g, peso: 0, atendido: 0 };
    at.peso += c.peso; if (c.resultado === true) at.atendido += c.peso;
    grupos.set(g, at);
  }
  const criteriosResultado = [...grupos.values()].map((g) => ({ nome: g.nome, percentual: g.peso ? Math.round((g.atendido / g.peso) * 100) : 0 }));

  const eliminados = avaliados.filter((c) => c.eliminatorio && c.resultado === false);
  const indeterminadosObrig = avaliados.filter((c) => (c.obrigatorio || c.eliminatorio) && c.resultado === null);
  const criteriosObrigNaoAtendidos = avaliados.filter((c) => c.obrigatorio && c.resultado === false);
  const evidObrigProblema = evidencias.filter((e) => e.obrigatorio && e.status !== "validado");
  const minimo = cfg.percentualMinimo;

  const motivos = [];
  let status;
  if (eliminados.length) {
    status = "nao_qualificado";
    motivos.push(`Critério eliminatório não atendido: ${eliminados.map((c) => c.nome || c.requisitoNome).join(", ")}.`);
  } else if (!criterios.length) {
    status = "pendente_analise";
    motivos.push("A campanha ainda não tem critérios de qualificação definidos; a ficha precisa de revisão da empresa.");
  } else if (prog.obrigatoriosFaltando.length || indeterminadosObrig.length || evidObrigProblema.some((e) => e.status === "pendente")) {
    status = "pendente_analise";
    if (prog.obrigatoriosFaltando.length) motivos.push(`Itens obrigatórios pendentes: ${prog.obrigatoriosFaltando.map((r) => r.nome).join(", ")}.`);
    if (evidObrigProblema.some((e) => e.status === "pendente")) motivos.push("Há evidências aguardando validação.");
    if (indeterminadosObrig.length && !prog.obrigatoriosFaltando.length) motivos.push("Faltam informações para concluir critérios obrigatórios.");
  } else if (criteriosObrigNaoAtendidos.length || evidObrigProblema.length) {
    status = "nao_qualificado";
    if (criteriosObrigNaoAtendidos.length) motivos.push(`Critérios obrigatórios não atendidos: ${criteriosObrigNaoAtendidos.map((c) => c.nome || c.requisitoNome).join(", ")}.`);
    if (evidObrigProblema.length) motivos.push(`Evidências obrigatórias ${evidObrigProblema.map((e) => `${e.nome} (${STATUS_EVIDENCIA[e.status]?.nome.toLowerCase()})`).join(", ")}.`);
  } else if (aderencia >= minimo) {
    status = "qualificado";
    motivos.push(`Aderência de ${aderencia}% atinge o mínimo de ${minimo}% e os requisitos obrigatórios estão completos.`);
  } else {
    status = "nao_qualificado";
    motivos.push(`Aderência de ${aderencia}% abaixo do mínimo de ${minimo}%.`);
  }

  const temAcao = (id) => !acoes.length || acoes.includes(id);
  let proximaAcao;
  if (status === "qualificado") proximaAcao = temAcao("agendamento") ? "agendar_reuniao" : "encaminhar_negociacao";
  else if (status === "nao_qualificado") proximaAcao = evidencias.some((e) => e.status === "inconsistente") ? "confirmar_informacao" : "encerrar_qualificacao";
  else if (prog.obrigatoriosFaltando.some((r) => ehArquivo(r.categoria)) || evidencias.some((e) => e.status === "insuficiente")) proximaAcao = "solicitar_documentacao";
  else if (evidencias.some((e) => e.status === "pendente" && e.obrigatorio)) proximaAcao = "aguardar_revisao";
  else if (prog.percentual < 50) proximaAcao = "novo_contato";
  else proximaAcao = "confirmar_informacao";

  const nomeStatus = STATUS_FICHA[status].nome.toLowerCase();
  const resumo = [
    `Resultado: ${nomeStatus}.`,
    aderencia == null ? "Sem critérios para calcular a aderência." : `Aderência ao perfil desejado: ${aderencia}% (mínimo ${minimo}%).`,
    `Ficha ${prog.percentual}% preenchida (${prog.preenchidos} de ${prog.total} itens).`,
    ...motivos,
  ].join(" ");

  return {
    status,
    aderencia,
    preenchimento: prog.percentual,
    preenchidos: prog.preenchidos,
    total: prog.total,
    statusValidacao,
    obrigatoriosCompletos: prog.obrigatoriosFaltando.length === 0,
    obrigatoriosFaltando: prog.obrigatoriosFaltando,
    percentualMinimo: minimo,
    criterios: criteriosResultado,
    detalhesCriterios: avaliados.map((c) => ({ id: c.id, nome: c.nome || c.requisitoNome, peso: c.peso, resultado: c.resultado, eliminatorio: c.eliminatorio, obrigatorio: c.obrigatorio })),
    evidencias,
    motivos,
    proximaAcao,
    proximaAcaoTexto: PROXIMAS_ACOES[proximaAcao],
    resumo,
    versaoCriterios: cfg.versao,
  };
}

// Descrições dos três resultados conforme o percentual escolhido.
export function descricoesStatus(percentual) {
  const p = percentualValido(percentual);
  return {
    qualificado: `Aderência igual ou superior a ${p}% e cumprimento dos requisitos obrigatórios.`,
    nao_qualificado: `Aderência inferior a ${p}% ou descumprimento comprovado de um critério eliminatório.`,
    pendente_analise: "Informações, documentos ou evidências insuficientes para concluir a avaliação.",
  };
}

// ── Importação de perguntas ────────────────────────────────────────────
const normalizarTexto = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

export function chavePergunta(texto) { return normalizarTexto(texto); }

const RE_NUMERO = /^\s*(?:\d{1,3}\s*[.)\-–:]|[IVX]{1,4}\s*[.)])\s+/;
const RE_MARCADOR = /^\s*[-•*▪◦·]\s+/;
const RE_ALTERNATIVA = /^\s*(?:[a-zA-Z]\s*[).]|\(\s*[xX ]?\s*\)|\[\s*[xX ]?\s*\]|[○●◯☐])\s*/;

const limparLinha = (l) => l.replace(RE_NUMERO, "").replace(RE_MARCADOR, "").trim();

// Sugere o formato da resposta pelo texto da pergunta e alternativas.
export function inferirFormato(texto, opcoes = []) {
  if (opcoes.length) {
    const ops = opcoes.map((o) => normalizarTexto(o));
    if (ops.length === 2 && ops.includes("sim") && (ops.includes("nao"))) return "sim_nao";
    return /(marque|selecione) (todas|todos|as que|os que)|mais de uma/.test(normalizarTexto(texto)) ? "multipla_escolha" : "escolha_unica";
  }
  const t = normalizarTexto(texto);
  if (/\b(valor|orcamento|faturamento|investimento|quanto (custa|paga|gasta|investe)|r )/.test(t)) return "valor_monetario";
  if (/\b(quantos|quantas|quantidade|numero de|metragem|area|consumo)/.test(t)) return "numero";
  if (/\b(data|quando|prazo)\b/.test(t)) return "data";
  if (/\b(de 1 a|de 0 a|nota|escala)\b/.test(t)) return "escala";
  if (/^(possui|tem|ja|e |esta|existe|voce|vc|aceita|gostaria|pretende|ha )/.test(t) && String(texto).trim().endsWith("?")) return "sim_nao";
  if (/\b(descreva|explique|conte|detalhe)\b/.test(t)) return "texto_longo";
  return "texto_curto";
}

// Modo simples: uma pergunta por linha, sem IA.
export function importarUmaPorLinha(texto, { formato = "texto_curto", obrigatorias = false, existentes = [] } = {}) {
  const jaTem = new Set(existentes.map((p) => chavePergunta(p.texto)));
  const out = [];
  for (const linha of String(texto || "").split(/\r?\n/)) {
    const t = limparLinha(linha);
    if (t.length < 2) continue;
    const k = chavePergunta(t);
    if (!k || jaTem.has(k)) continue;
    jaTem.add(k);
    out.push(criarPergunta({ texto: t.slice(0, 300), tipo: formato, obrigatoria: obrigatorias, opcoes: [] }));
  }
  return out;
}

// Modo inteligente determinístico: entende numeração, marcadores e
// alternativas abaixo de cada pergunta. A IA, quando disponível, só refina.
export function interpretarQuestionario(texto, { obrigatorias = false, existentes = [] } = {}) {
  const linhas = String(texto || "").split(/\r?\n/).map((l) => l.replace(/\t/g, " ")).filter((l) => l.trim());
  const blocos = [];
  for (const bruta of linhas) {
    const ehNumerada = RE_NUMERO.test(bruta);
    const ehAlternativa = !ehNumerada && RE_ALTERNATIVA.test(bruta) && !!blocos.length;
    const indentada = /^\s{2,}/.test(bruta) && !!blocos.length;
    const ultima = blocos[blocos.length - 1];
    if (ehAlternativa || (indentada && RE_MARCADOR.test(bruta)) || (ultima && ultima.texto.trim().endsWith(":") && RE_MARCADOR.test(bruta))) {
      const alt = bruta.replace(RE_ALTERNATIVA, "").replace(RE_MARCADOR, "").trim();
      if (alt) ultima.opcoes.push(alt.slice(0, 120));
      continue;
    }
    blocos.push({ texto: limparLinha(bruta), opcoes: [] });
  }
  const jaTem = new Set(existentes.map((p) => chavePergunta(p.texto)));
  const out = [];
  for (const b of blocos) {
    if (b.texto.length < 2) continue;
    const k = chavePergunta(b.texto);
    if (!k || jaTem.has(k)) continue;
    jaTem.add(k);
    const tipo = inferirFormato(b.texto, b.opcoes);
    out.push(criarPergunta({ texto: b.texto.replace(/:$/, "?").slice(0, 300), tipo, obrigatoria: obrigatorias, opcoes: tipo === "sim_nao" ? [] : b.opcoes.slice(0, 20) }));
  }
  return out;
}

// Junta perguntas novas ao questionário sem duplicar e renumera a ordem.
export function mesclarPerguntas(existentes = [], novas = []) {
  const vistos = new Set(existentes.map((p) => chavePergunta(p.texto)));
  const out = [...existentes];
  for (const p of novas) {
    const k = chavePergunta(p.texto);
    if (!k || vistos.has(k)) continue;
    vistos.add(k);
    out.push(p);
  }
  return out.map((p, i) => ({ ...p, ordem: i + 1 }));
}

// Valida o formato de um link ou dado complementar (retorna mensagem ou "").
export function validarValor(req, valor) {
  if (vazio(valor)) return "";
  const v = String(valor).trim();
  if (req.categoria === "links") {
    try { const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`); return /\./.test(u.hostname) ? "" : "Link inválido."; } catch { return "Link inválido."; }
  }
  if (req.categoria === "dados") {
    if (req.formato === "email") return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? "" : "E-mail inválido.";
    if (req.formato === "numero" || req.formato === "moeda") return Number.isFinite(Number(v.replace(/\./g, "").replace(",", "."))) ? "" : "Informe um número.";
    if (req.formato === "telefone") return v.replace(/\D/g, "").length >= 8 ? "" : "Telefone inválido.";
    if (req.formato === "documento_fiscal") return v.replace(/\W/g, "").length >= 5 ? "" : "Documento inválido.";
    if (req.formato === "data") return Number.isNaN(Date.parse(v)) ? "Data inválida." : "";
  }
  return "";
}

export function formatosAceitos(req) {
  if (req.categoria === "fotos") return FORMATOS_ARQUIVO.imagem.mimes;
  if (req.categoria === "midias") return req.formato === "audio" ? FORMATOS_ARQUIVO.audio.mimes : req.formato === "video" ? FORMATOS_ARQUIVO.video.mimes : [...FORMATOS_ARQUIVO.audio.mimes, ...FORMATOS_ARQUIVO.video.mimes];
  return lista(req.formatos).flatMap((f) => FORMATOS_ARQUIVO[f]?.mimes || []);
}

export { valorTexto };
