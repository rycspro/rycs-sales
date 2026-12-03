// Pipeline de vendas da empresa (Leads › Pipeline de vendas).
//
// Regras puras, usadas pelo servidor e pela tela. Nada aqui toca banco nem
// gera pagamento: mover uma oportunidade é só registro comercial.

export const ETAPAS_PADRAO = [
  { name: "Novo lead",         color: "#8496B4", tipo: "aberta", acaoAuto: null },
  { name: "Em contato",        color: "#5B8CFF", tipo: "aberta", acaoAuto: "contato_efetivo" },
  { name: "Qualificado",       color: "#7C6CF2", tipo: "aberta", acaoAuto: "lead_qualificado" },
  { name: "Reunião agendada",  color: "#318CE7", tipo: "aberta", acaoAuto: "reuniao_agendada" },
  { name: "Em negociação",     color: "#F0B45E", tipo: "aberta", acaoAuto: "reuniao_realizada" },
  { name: "Proposta enviada",  color: "#E8913A", tipo: "aberta", acaoAuto: "proposta_enviada" },
  { name: "Venda realizada",   color: "#2FA36B", tipo: "ganho",  acaoAuto: "venda_realizada" },
  { name: "Perdido",           color: "#E5534B", tipo: "perdido", acaoAuto: null },
];

// Ações comerciais da RYCS que podem mover uma oportunidade sozinhas.
export const ACOES_AUTOMATICAS = {
  contato_efetivo:   "Contato efetivo",
  lead_qualificado:  "Lead qualificado",
  reuniao_agendada:  "Reunião agendada",
  reuniao_realizada: "Reunião realizada",
  proposta_enviada:  "Proposta enviada",
  venda_realizada:   "Venda realizada",
};

// Atividades de campanha (comprovação) e eventos comerciais que equivalem a
// uma ação do pipeline.
export const ACAO_POR_ATIVIDADE = {
  contato_efetivo: "contato_efetivo",
  lead_qualificado: "lead_qualificado",
  reuniao_agendada: "reuniao_agendada",
  reuniao_realizada: "reuniao_realizada",
  negociacao: "reuniao_realizada",
  proposta_enviada: "proposta_enviada",
  venda_realizada: "venda_realizada",
  MEETING_SCHEDULED: "reuniao_agendada",
  MEETING_COMPLETED: "reuniao_realizada",
  SALE_RECORDED: "venda_realizada",
};

export const MODOS_MOVIMENTACAO = {
  manual: "Manual: só a equipe move as oportunidades.",
  automatico: "Automática: as ações validadas movem as oportunidades; etapas com ação ligada não aceitam movimento manual.",
  hibrido: "Híbrida: ações validadas movem e a equipe também pode mover.",
};

export const TIPOS_ETAPA = { aberta: "Em andamento", ganho: "Venda realizada", perdido: "Perdido" };

export const ORIGENS = {
  manual: "Cadastro manual",
  campanha: "Campanha",
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  discadora: "Discadora",
  indicacao: "Indicação",
  site: "Site / landing page",
  loja_leads: "Loja de Leads",
  outro: "Outro",
};

export const TIPOS_ATIVIDADE = {
  nota: "Anotação",
  ligacao: "Ligação",
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  email: "E-mail",
  reuniao: "Reunião",
  proposta: "Proposta",
  tarefa: "Tarefa",
  followup: "Follow-up",
};

export const DIA = 24 * 60 * 60 * 1000;

// Valida um movimento antes de gravar. Devolve uma mensagem de erro ou null.
export function erroMovimento({ pipeline, destino, dados = {}, manual = true }) {
  if (!destino) return "Etapa de destino não encontrada.";
  if (manual && pipeline?.moveMode === "automatico" && destino.acaoAuto) {
    return `A etapa "${destino.name}" é preenchida pelas ações validadas (${ACOES_AUTOMATICAS[destino.acaoAuto] || destino.acaoAuto}). Mude a movimentação para híbrida ou manual para mover à mão.`;
  }
  if (manual && destino.tipo === "perdido" && !String(dados.motivoPerda || "").trim()) return "Informe o motivo da perda.";
  if (manual && destino.tipo === "ganho" && !(Number(dados.valor) > 0)) return "Informe o valor da venda antes de marcar como venda realizada.";
  return null;
}

export const statusDaEtapa = (etapa) => (etapa?.tipo === "ganho" ? "ganha" : etapa?.tipo === "perdido" ? "perdida" : "aberta");

// Indicadores do cabeçalho. `ops` são oportunidades já filtradas.
export function indicadores(ops, agora = Date.now()) {
  const abertas = ops.filter((o) => o.status === "aberta");
  const ganhas = ops.filter((o) => o.status === "ganha");
  const perdidas = ops.filter((o) => o.status === "perdida");
  const soma = (l) => Math.round(l.reduce((s, o) => s + (Number(o.valor) || 0), 0) * 100) / 100;
  const fimMes = new Date(agora); fimMes.setMonth(fimMes.getMonth() + 1, 1); fimMes.setHours(0, 0, 0, 0);
  const previstas = abertas.filter((o) => o.previsaoFechamento && o.previsaoFechamento < fimMes.getTime());
  const decididas = ganhas.length + perdidas.length;
  return {
    abertas: abertas.length,
    valorNegociacao: soma(abertas),
    vendas: ganhas.length,
    valorVendas: soma(ganhas),
    conversao: decididas ? Math.round((ganhas.length / decididas) * 1000) / 10 : 0,
    previsao: soma(previstas),
    previsaoQtd: previstas.length,
  };
}

// Leitura do pipeline: oportunidades paradas, sem atendimento, propostas sem
// retorno, negociações atrasadas e gargalos. Só recomenda; nada é executado
// sem a empresa confirmar.
export function analisarPipeline({ ops, etapas, agora = Date.now(), diasParada = 7, diasProposta = 5 }) {
  const porId = new Map(etapas.map((e) => [e.id, e]));
  const abertas = ops.filter((o) => o.status === "aberta");
  const alertas = [];
  const add = (tipo, titulo, texto, itens, recomendacao) => { if (itens.length) alertas.push({ tipo, titulo, texto, ids: itens.map((o) => o.id), quantidade: itens.length, recomendacao }); };

  const semAtendimento = abertas.filter((o) => !o.responsavelId || (!o.ultimaAtividadeEm && agora - o.criadoEm > DIA));
  add("sem_atendimento", "Leads sem atendimento", "Oportunidades sem responsável ou sem nenhuma atividade desde que entraram.", semAtendimento,
    { acao: "redistribuir", texto: "Distribuir entre os responsáveis com menos oportunidades abertas." });

  const propostas = abertas.filter((o) => porId.get(o.stageId)?.acaoAuto === "proposta_enviada" && agora - (o.ultimaAtividadeEm || o.etapaDesde) > diasProposta * DIA);
  add("proposta_sem_retorno", "Propostas sem retorno", `Propostas enviadas há mais de ${diasProposta} dias sem nova atividade.`, propostas,
    { acao: "followup", texto: "Agendar follow-up para cada proposta." });

  const atrasadas = abertas.filter((o) => (o.previsaoFechamento && o.previsaoFechamento < agora) || (o.proximaAcaoEm && o.proximaAcaoEm < agora - DIA));
  add("negociacao_atrasada", "Negociações atrasadas", "Previsão de fechamento vencida ou próxima ação atrasada.", atrasadas,
    { acao: "tarefa", texto: "Criar tarefa interna para o responsável retomar a negociação." });

  const jaListadas = new Set([...semAtendimento, ...propostas, ...atrasadas].map((o) => o.id));
  const paradas = abertas.filter((o) => !jaListadas.has(o.id) && agora - (o.etapaDesde || o.criadoEm) > diasParada * DIA && agora - (o.ultimaAtividadeEm || 0) > diasParada * DIA);
  add("parada", "Oportunidades paradas", `Na mesma etapa e sem atividade há mais de ${diasParada} dias.`, paradas,
    { acao: "followup", texto: "Agendar follow-up ou reatribuir." });

  // Gargalo: etapa aberta que concentra a maior fatia das oportunidades abertas.
  if (abertas.length >= 5) {
    const cont = new Map();
    for (const o of abertas) cont.set(o.stageId, (cont.get(o.stageId) || 0) + 1);
    const [stageId, n] = [...cont.entries()].sort((a, b) => b[1] - a[1])[0];
    if (n / abertas.length >= 0.4) {
      const etapa = porId.get(stageId);
      alertas.push({
        tipo: "gargalo", titulo: `Gargalo em "${etapa?.name || "etapa"}"`,
        texto: `${n} de ${abertas.length} oportunidades abertas estão nesta etapa.`,
        ids: abertas.filter((o) => o.stageId === stageId).map((o) => o.id), quantidade: n,
        recomendacao: { acao: "campanha", texto: "Criar uma campanha com profissionais da RYCS para destravar esta etapa." },
      });
    }
  }
  return alertas;
}
