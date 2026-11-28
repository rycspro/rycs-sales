// Motor de qualificação de leads para campanhas.
//
// Suporta múltiplas categorias: perguntas, documentos, fotos, áudio/vídeo,
// dados complementares e links. Cada lead tem uma ficha individual.
//
// Compartilhado entre frontend e backend — backend é autoridade final.

const n = (v) => Number(v) || 0;

// Tipos de resposta suportados
export const TIPOS_RESPOSTA = [
  { id: "sim_nao", nome: "Sim ou Não" },
  { id: "texto_curto", nome: "Texto curto" },
  { id: "texto_longo", nome: "Texto longo" },
  { id: "escolha_unica", nome: "Escolha única" },
  { id: "multipla_escolha", nome: "Múltipla escolha" },
  { id: "numero", nome: "Número" },
  { id: "valor_monetario", nome: "Valor monetário" },
  { id: "data", nome: "Data" },
  { id: "escala", nome: "Escala (1-10)" },
  { id: "nao_informado", nome: "Não informado" },
];

// Classificação de prioridade
export const CLASSIFICACOES = {
  alta: { id: "alta", nome: "Alta prioridade", cor: "#16A34A", min: 70 },
  media: { id: "media", nome: "Média prioridade", cor: "#F59E0B", min: 40 },
  baixa: { id: "baixa", nome: "Baixa prioridade", cor: "#EF4444", min: 0 },
};

// Status da qualificação
export const STATUS_QUALIFICACAO = {
  pendente: { id: "pendente", nome: "Pendente", cor: "#8496B4" },
  em_andamento: { id: "em_andamento", nome: "Em andamento", cor: "#3B82F6" },
  qualificado: { id: "qualificado", nome: "Qualificado", cor: "#16A34A" },
  desqualificado: { id: "desqualificado", nome: "Desqualificado", cor: "#EF4444" },
  insuficiente: { id: "insuficiente", nome: "Informações insuficientes", cor: "#F59E0B" },
};

// Calcula o score normalizado (0-100) a partir das respostas e critérios
export function calcularScore(respostas = [], criterios = []) {
  if (!criterios.length) return { score: 0, preenchimento: 0, classificacao: "pendente" };

  let pesoTotal = 0;
  let pesoAtendido = 0;
  let respondidas = 0;
  let obrigatoriasAusentes = 0;
  let eliminatorioFalhou = false;

  for (const criterio of criterios) {
    const peso = n(criterio.peso) || 1;
    pesoTotal += peso;

    const resposta = respostas.find((r) => r.perguntaId === criterio.perguntaId);
    if (!resposta || resposta.valor == null || resposta.valor === "") {
      if (criterio.obrigatoria) obrigatoriasAusentes++;
      continue;
    }

    respondidas++;

    // Verifica critério eliminatório
    if (criterio.eliminatoria && !avaliarCriterio(resposta.valor, criterio)) {
      eliminatorioFalhou = true;
      continue;
    }

    if (avaliarCriterio(resposta.valor, criterio)) {
      pesoAtendido += peso;
    }
  }

  const score = pesoTotal > 0 ? Math.round((pesoAtendido / pesoTotal) * 100) : 0;
  const preenchimento = criterios.length > 0 ? Math.round((respondidas / criterios.length) * 100) : 0;

  let classificacao;
  if (eliminatorioFalhou) {
    classificacao = "desqualificado";
  } else if (obrigatoriasAusentes > 0) {
    classificacao = "pendente";
  } else if (preenchimento < 50) {
    classificacao = "insuficiente";
  } else if (score >= CLASSIFICACOES.alta.min) {
    classificacao = "alta";
  } else if (score >= CLASSIFICACOES.media.min) {
    classificacao = "media";
  } else {
    classificacao = "baixa";
  }

  return {
    score,
    preenchimento,
    classificacao,
    respondidas,
    total: criterios.length,
    obrigatoriasAusentes,
    eliminatorioFalhou,
  };
}

// Avalia se uma resposta atende a um critério
function avaliarCriterio(valor, criterio) {
  if (!criterio.respostaEsperada && !criterio.condicao) return true;

  const condicao = criterio.condicao || "igual";
  const esperado = criterio.respostaEsperada;

  switch (condicao) {
    case "igual": return String(valor).toLowerCase() === String(esperado).toLowerCase();
    case "contem": return String(valor).toLowerCase().includes(String(esperado).toLowerCase());
    case "maior_que": return n(valor) > n(esperado);
    case "menor_que": return n(valor) < n(esperado);
    case "entre": {
      const [min, max] = (esperado || "").split(",").map(Number);
      return n(valor) >= min && n(valor) <= max;
    }
    case "sim": return String(valor).toLowerCase() === "sim" || valor === true;
    case "nao": return String(valor).toLowerCase() === "não" || String(valor).toLowerCase() === "nao" || valor === false;
    case "nao_vazio": return valor != null && String(valor).trim() !== "";
    default: return true;
  }
}

// Classifica prioridade a partir do score
export function classificarPrioridade(score) {
  if (score >= CLASSIFICACOES.alta.min) return "alta";
  if (score >= CLASSIFICACOES.media.min) return "media";
  return "baixa";
}

// Verifica se perguntas condicionais devem ser exibidas
export function perguntasVisiveis(perguntas = [], respostas = []) {
  return perguntas.filter((p) => {
    if (!p.condicionalDe) return true;
    const respRef = respostas.find((r) => r.perguntaId === p.condicionalDe);
    if (!respRef) return false;
    if (p.condicionalValor) {
      return String(respRef.valor).toLowerCase() === String(p.condicionalValor).toLowerCase();
    }
    return respRef.valor != null && String(respRef.valor).trim() !== "";
  });
}

// Gera uma estrutura de pergunta padrão
export function criarPergunta(dados = {}) {
  return {
    id: dados.id || `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    texto: dados.texto || "",
    tipo: dados.tipo || "texto_curto",
    obrigatoria: dados.obrigatoria ?? false,
    opcoes: dados.opcoes || [],
    condicionalDe: dados.condicionalDe || null,
    condicionalValor: dados.condicionalValor || null,
    ordem: n(dados.ordem),
  };
}

// Gera uma estrutura de critério padrão
export function criarCriterio(dados = {}) {
  return {
    perguntaId: dados.perguntaId || "",
    respostaEsperada: dados.respostaEsperada || "",
    condicao: dados.condicao || "nao_vazio",
    peso: n(dados.peso) || 1,
    importancia: dados.importancia || "media",
    obrigatoria: dados.obrigatoria ?? false,
    eliminatoria: dados.eliminatoria ?? false,
  };
}

// Categorias de coleta de informações
export const CATEGORIAS_QUALIFICACAO = [
  { id: "perguntas", nome: "Perguntas e respostas", desc: "Questionário de qualificação." },
  { id: "documentos", nome: "Documentos", desc: "Comprovantes, contratos e arquivos." },
  { id: "fotos", nome: "Fotos e imagens", desc: "Registros visuais e evidências." },
  { id: "audios", nome: "Áudios e vídeos", desc: "Registros e demonstrações." },
  { id: "dados", nome: "Dados complementares", desc: "Informações específicas do cliente." },
  { id: "links", nome: "Links e referências", desc: "Sites, redes sociais e outros links." },
];

// Tipos de formato para dados complementares
export const TIPOS_DADO = [
  { id: "texto", nome: "Texto" },
  { id: "numero", nome: "Número" },
  { id: "valor", nome: "Valor monetário" },
  { id: "cnpj_cpf", nome: "CNPJ / CPF" },
  { id: "email", nome: "E-mail" },
  { id: "telefone", nome: "Telefone" },
  { id: "data", nome: "Data" },
  { id: "sim_nao", nome: "Sim ou Não" },
  { id: "selecao", nome: "Seleção única" },
];

// Menu suspenso adicionado ao TIPOS_RESPOSTA
export const TIPOS_RESPOSTA_COMPLETO = [
  { id: "sim_nao", nome: "Sim ou Não" },
  { id: "texto_curto", nome: "Texto curto" },
  { id: "texto_longo", nome: "Texto longo" },
  { id: "escolha_unica", nome: "Escolha única" },
  { id: "multipla_escolha", nome: "Múltipla escolha" },
  { id: "numero", nome: "Número" },
  { id: "valor_monetario", nome: "Valor monetário" },
  { id: "data", nome: "Data" },
  { id: "escala", nome: "Escala de avaliação" },
  { id: "menu_suspenso", nome: "Menu suspenso" },
];

// Cria um documento solicitado
export function criarDocumento(dados = {}) {
  return {
    id: dados.id || `doc-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    nome: dados.nome || "",
    descricao: dados.descricao || "",
    formatosAceitos: dados.formatosAceitos || ["pdf", "jpg", "png"],
    quantidadeMinima: n(dados.quantidadeMinima) || 1,
    obrigatorio: dados.obrigatorio ?? true,
    criterioValidacao: dados.criterioValidacao || "",
  };
}

// Cria uma evidência visual solicitada
export function criarFoto(dados = {}) {
  return {
    id: dados.id || `foto-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    nome: dados.nome || "",
    instrucoes: dados.instrucoes || "",
    quantidadeMinima: n(dados.quantidadeMinima) || 1,
    obrigatorio: dados.obrigatorio ?? true,
    criterioValidacao: dados.criterioValidacao || "",
  };
}

// Cria um registro de áudio/vídeo solicitado
export function criarAudio(dados = {}) {
  return {
    id: dados.id || `audio-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    nome: dados.nome || "",
    instrucoes: dados.instrucoes || "",
    formato: dados.formato || "ambos",
    quantidadeMinima: n(dados.quantidadeMinima) || 1,
    obrigatorio: dados.obrigatorio ?? false,
  };
}

// Cria um campo de dado complementar
export function criarDado(dados = {}) {
  return {
    id: dados.id || `dado-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    nome: dados.nome || "",
    descricao: dados.descricao || "",
    formato: dados.formato || "texto",
    opcoes: dados.opcoes || [],
    obrigatorio: dados.obrigatorio ?? false,
  };
}

// Cria um requisito de link
export function criarLink(dados = {}) {
  return {
    id: dados.id || `link-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    nome: dados.nome || "",
    descricao: dados.descricao || "",
    obrigatorio: dados.obrigatorio ?? false,
  };
}

// Cria uma configuração completa de qualificação de leads
export function criarConfigQualificacao(dados = {}) {
  return {
    ativa: dados.ativa ?? false,
    categorias: dados.categorias || [],
    perguntas: dados.perguntas || [],
    documentos: dados.documentos || [],
    fotos: dados.fotos || [],
    audios: dados.audios || [],
    dados: dados.dados || [],
    links: dados.links || [],
    criteriosIA: dados.criteriosIA || [],
    percentualMinimo: n(dados.percentualMinimo) || 70,
    configAvancada: dados.configAvancada || {},
  };
}

// Calcula o status de preenchimento de uma ficha
export function calcularPreenchimentoFicha(ficha = {}, config = {}) {
  if (!config.ativa) return { percentual: 0, totalRequisitos: 0, preenchidos: 0 };

  let totalRequisitos = 0;
  let preenchidos = 0;

  const perguntas = config.perguntas || [];
  const respostas = ficha.respostas || [];
  for (const p of perguntas) {
    totalRequisitos++;
    const r = respostas.find((x) => x.perguntaId === p.id);
    if (r && r.valor != null && String(r.valor).trim() !== "") preenchidos++;
  }

  const documentos = config.documentos || [];
  const docsFicha = ficha.documentos || {};
  for (const d of documentos) {
    totalRequisitos++;
    const arqs = docsFicha[d.id] || [];
    if (arqs.length >= (d.quantidadeMinima || 1)) preenchidos++;
  }

  const fotos = config.fotos || [];
  const fotosFicha = ficha.fotos || {};
  for (const f of fotos) {
    totalRequisitos++;
    const arqs = fotosFicha[f.id] || [];
    if (arqs.length >= (f.quantidadeMinima || 1)) preenchidos++;
  }

  const audios = config.audios || [];
  const audiosFicha = ficha.audios || {};
  for (const a of audios) {
    totalRequisitos++;
    const arqs = audiosFicha[a.id] || [];
    if (arqs.length >= (a.quantidadeMinima || 1)) preenchidos++;
  }

  const dados = config.dados || [];
  const dadosFicha = ficha.dados || {};
  for (const d of dados) {
    totalRequisitos++;
    if (dadosFicha[d.id] != null && String(dadosFicha[d.id]).trim() !== "") preenchidos++;
  }

  const links = config.links || [];
  const linksFicha = ficha.links || {};
  for (const l of links) {
    totalRequisitos++;
    if (linksFicha[l.id] && String(linksFicha[l.id]).trim() !== "") preenchidos++;
  }

  const percentual = totalRequisitos > 0 ? Math.round((preenchidos / totalRequisitos) * 100) : 0;
  return { percentual, totalRequisitos, preenchidos };
}

// Verifica se todos os obrigatórios estão presentes
export function verificarObrigatorios(ficha = {}, config = {}) {
  const faltando = [];

  for (const p of (config.perguntas || [])) {
    if (!p.obrigatoria) continue;
    const r = (ficha.respostas || []).find((x) => x.perguntaId === p.id);
    if (!r || r.valor == null || String(r.valor).trim() === "") faltando.push({ tipo: "pergunta", nome: p.texto });
  }
  for (const d of (config.documentos || [])) {
    if (!d.obrigatorio) continue;
    if (((ficha.documentos || {})[d.id] || []).length < (d.quantidadeMinima || 1)) faltando.push({ tipo: "documento", nome: d.nome });
  }
  for (const f of (config.fotos || [])) {
    if (!f.obrigatorio) continue;
    if (((ficha.fotos || {})[f.id] || []).length < (f.quantidadeMinima || 1)) faltando.push({ tipo: "foto", nome: f.nome });
  }
  for (const a of (config.audios || [])) {
    if (!a.obrigatorio) continue;
    if (((ficha.audios || {})[a.id] || []).length < (a.quantidadeMinima || 1)) faltando.push({ tipo: "audio", nome: a.nome });
  }
  for (const d of (config.dados || [])) {
    if (!d.obrigatorio) continue;
    const v = (ficha.dados || {})[d.id];
    if (v == null || String(v).trim() === "") faltando.push({ tipo: "dado", nome: d.nome });
  }
  for (const l of (config.links || [])) {
    if (!l.obrigatorio) continue;
    const v = (ficha.links || {})[l.id];
    if (!v || String(v).trim() === "") faltando.push({ tipo: "link", nome: l.nome });
  }

  return faltando;
}
