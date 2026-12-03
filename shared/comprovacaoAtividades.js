// Comprovação de atividades comerciais.
//
// Define quais atividades pertencem a cada objetivo de campanha,
// quais métodos de comprovação existem por atividade, e as funções
// auxiliares para montar mensagens de confirmação via WhatsApp.

export const ATIVIDADES_POR_OBJETIVO = {
  encontrar_clientes: ["cadastro_lead", "autenticidade_lead"],
  qualificar: ["contato_efetivo", "lead_qualificado"],
  agendar_reunioes: ["contato_efetivo", "lead_qualificado", "reuniao_agendada"],
  realizar_vendas: ["contato_efetivo", "negociacao", "venda_realizada"],
  visitas_comerciais: ["visita_presencial", "atendimento"],
  reativar_clientes: ["contato_efetivo", "reativacao_cliente"],
  personalizar: ["atividades_personalizadas"],
};

export const DEFINICAO_ATIVIDADES = {
  cadastro_lead: {
    icone: "UserPlus",
    nome: "Cadastro de lead",
    descricaoBreve: "Dados cadastrais e autenticidade do lead",
    metodos: [
      { id: "validacao_dados", label: "Validação dos dados cadastrais" },
      { id: "verificacao_duplicidade", label: "Verificação de duplicidade" },
      { id: "evidencias_complementares", label: "Evidências complementares" },
    ],
    recomendados: ["validacao_dados", "verificacao_duplicidade"],
  },
  autenticidade_lead: {
    icone: "ShieldCheck",
    nome: "Autenticidade do lead",
    descricaoBreve: "Confirmação de que o lead é real e qualificável",
    metodos: [
      { id: "validacao_dados", label: "Validação dos dados cadastrais" },
      { id: "verificacao_duplicidade", label: "Verificação de duplicidade" },
      { id: "evidencias_complementares", label: "Evidências complementares" },
    ],
    recomendados: ["validacao_dados"],
  },
  contato_efetivo: {
    icone: "MessageCircle",
    nome: "Contato efetivo",
    descricaoBreve: "Comprovação de que houve contato real com o cliente",
    metodos: [
      { id: "historico_conversa", label: "Histórico de conversas ou ligações", automatico: true },
      { id: "confirmacao_cliente", label: "Confirmação pelo cliente", exigeWhatsapp: true },
      { id: "analise_ia", label: "Análise de evidências pela IA", automatico: true },
    ],
    recomendados: ["historico_conversa", "confirmacao_cliente"],
    perguntaCliente: "Você confirma que conversou com este profissional sobre os produtos ou serviços da empresa?",
  },
  lead_qualificado: {
    icone: "Filter",
    nome: "Lead qualificado",
    descricaoBreve: "Validação da qualificação do potencial cliente",
    metodos: [
      { id: "ficha_qualificacao", label: "Ficha individual de qualificação", automatico: true },
      { id: "analise_ia_qual", label: "Análise das respostas, documentos e evidências pela IA", automatico: true },
      { id: "revisao_empresa", label: "Revisão pela empresa" },
    ],
    recomendados: ["ficha_qualificacao", "analise_ia_qual"],
  },
  reuniao_agendada: {
    icone: "CalendarCheck",
    nome: "Reunião agendada",
    descricaoBreve: "Confirmação do agendamento da reunião",
    metodos: [
      { id: "registro_calendario", label: "Registro no calendário da RYCS", automatico: true },
      { id: "confirmacao_cliente_ag", label: "Confirmação do agendamento pelo cliente", exigeWhatsapp: true },
    ],
    recomendados: ["registro_calendario", "confirmacao_cliente_ag"],
    perguntaCliente: "Você confirma este agendamento?",
    camposExtras: ["data", "horario"],
  },
  reuniao_realizada: {
    icone: "Users",
    nome: "Reunião realizada",
    descricaoBreve: "Comprovação de que a reunião aconteceu",
    metodos: [
      { id: "registro_participacao", label: "Registro de participação", automatico: true },
      { id: "confirmacao_cliente_re", label: "Confirmação pelo cliente", exigeWhatsapp: true },
      { id: "evidencias_reuniao", label: "Evidências da reunião" },
    ],
    recomendados: ["registro_participacao", "confirmacao_cliente_re"],
    perguntaCliente: "Você confirma que participou desta reunião?",
    camposExtras: ["data", "horario"],
  },
  negociacao: {
    icone: "TrendingUp",
    nome: "Negociação",
    descricaoBreve: "Evidências do processo de negociação",
    metodos: [
      { id: "historico_conversa", label: "Histórico de conversas ou ligações", automatico: true },
      { id: "confirmacao_cliente", label: "Confirmação pelo cliente", exigeWhatsapp: true },
      { id: "analise_ia", label: "Análise de evidências pela IA", automatico: true },
    ],
    recomendados: ["historico_conversa"],
    perguntaCliente: "Você confirma que conversou com este profissional sobre os produtos ou serviços da empresa?",
  },
  venda_realizada: {
    icone: "HandCoins",
    nome: "Venda realizada",
    descricaoBreve: "Comprovação da conclusão da venda",
    metodos: [
      { id: "confirmacao_empresa_v", label: "Confirmação pela empresa" },
      { id: "confirmacao_comprador", label: "Confirmação pelo comprador", exigeWhatsapp: true },
      { id: "integracao_comercial", label: "Integração comercial ou financeira, quando disponível", automatico: true },
      { id: "documentacao_venda", label: "Documentação comprobatória" },
    ],
    recomendados: ["confirmacao_comprador"],
    perguntaCliente: "Você confirma que realizou esta compra?",
    camposExtras: ["produto", "valor"],
  },
  visita_presencial: {
    icone: "MapPin",
    nome: "Visita presencial",
    descricaoBreve: "Comprovação da presença física no local",
    metodos: [
      { id: "registro_localizacao", label: "Registro de localização", automatico: true },
      { id: "confirmacao_cliente_vi", label: "Confirmação pelo cliente", exigeWhatsapp: true },
      { id: "fotos_visita", label: "Fotos e evidências da visita" },
    ],
    recomendados: ["registro_localizacao", "confirmacao_cliente_vi"],
    perguntaCliente: "Você confirma que recebeu a visita deste profissional?",
    camposExtras: ["data", "horario"],
  },
  atendimento: {
    icone: "ClipboardCheck",
    nome: "Atendimento",
    descricaoBreve: "Registro e validação do atendimento realizado",
    metodos: [
      { id: "confirmacao_cliente_at", label: "Confirmação pelo cliente", exigeWhatsapp: true },
      { id: "fotos_visita", label: "Fotos e evidências da visita" },
      { id: "evidencias_complementares", label: "Evidências complementares" },
    ],
    recomendados: ["confirmacao_cliente_at"],
    perguntaCliente: "Você confirma que foi atendido por este profissional?",
  },
  reativacao_cliente: {
    icone: "RotateCcw",
    nome: "Reativação de cliente",
    descricaoBreve: "Evidências do resultado da reativação",
    metodos: [
      { id: "historico_comunicacao", label: "Histórico da comunicação", automatico: true },
      { id: "confirmacao_cliente_rc", label: "Confirmação pelo cliente", exigeWhatsapp: true },
      { id: "evidencia_resultado", label: "Evidência do resultado comercial esperado" },
    ],
    recomendados: ["historico_comunicacao", "confirmacao_cliente_rc"],
    perguntaCliente: "Você confirma que retomou o relacionamento comercial com esta empresa?",
  },
  atividades_personalizadas: {
    icone: "Settings",
    nome: "Atividades personalizadas",
    descricaoBreve: "Comprovação conforme a operação definida",
    metodos: [
      { id: "confirmacao_cliente_pe", label: "Confirmação pelo cliente", exigeWhatsapp: true },
      { id: "documentos_pe", label: "Documentos" },
      { id: "imagens_pe", label: "Imagens" },
      { id: "registros_comerciais_pe", label: "Registros comerciais" },
      { id: "revisao_empresa_pe", label: "Revisão pela empresa" },
    ],
    recomendados: ["confirmacao_cliente_pe", "revisao_empresa_pe"],
    perguntaCliente: "Você confirma o resultado desta atividade comercial?",
  },
};

export const STATUS_COMPROVACAO = {
  nao_solicitada: { id: "nao_solicitada", nome: "Não solicitada", cor: "#8496B4" },
  aguardando_envio: { id: "aguardando_envio", nome: "Aguardando envio", cor: "#F59E0B" },
  enviada: { id: "enviada", nome: "Enviada", cor: "#3B82F6" },
  aguardando_resposta: { id: "aguardando_resposta", nome: "Aguardando resposta", cor: "#6366F1" },
  confirmada: { id: "confirmada", nome: "Confirmada", cor: "#16A34A" },
  nao_reconhecida: { id: "nao_reconhecida", nome: "Não reconhecida", cor: "#EF4444" },
  expirada: { id: "expirada", nome: "Expirada", cor: "#F59E0B" },
  falha_envio: { id: "falha_envio", nome: "Falha no envio", cor: "#DC2626" },
  em_analise: { id: "em_analise", nome: "Em análise", cor: "#8B5CF6" },
};

// Monta a mensagem de confirmação por atividade.
export function montarMensagemComprovacao({
  atividadeId,
  nomeCliente,
  nomeProfissional,
  nomeEmpresa,
  camposExtras = {},
  linkConfirmacao,
}) {
  const def = DEFINICAO_ATIVIDADES[atividadeId] || {};
  const pergunta = def.perguntaCliente || "Você confirma esta atividade?";
  const nome = nomeCliente || "";
  const prof = nomeProfissional || "o profissional";
  const emp = nomeEmpresa || "a empresa";

  let contexto = "";
  if (atividadeId === "reuniao_agendada" || atividadeId === "reuniao_realizada") {
    if (camposExtras.data) contexto += `\nData: ${camposExtras.data}`;
    if (camposExtras.horario) contexto += `\nHorário: ${camposExtras.horario}`;
  }
  if (atividadeId === "visita_presencial" || atividadeId === "atendimento") {
    if (camposExtras.data) contexto += `\nData: ${camposExtras.data}`;
    if (camposExtras.horario) contexto += `\nHorário: ${camposExtras.horario}`;
  }
  if (atividadeId === "venda_realizada") {
    if (camposExtras.produto) contexto += `\nProduto/serviço: ${camposExtras.produto}`;
    if (camposExtras.valor) contexto += `\nValor: ${camposExtras.valor}`;
  }

  return (
    `Olá${nome ? `, ${nome}` : ""}! Tudo bem?\n` +
    `O profissional ${prof}, que está atuando comercialmente em nome da ${emp}, informou que realizou um atendimento com você.\n` +
    `${contexto ? contexto.trim() + "\n\n" : "\n"}` +
    `${pergunta}\n\n` +
    (linkConfirmacao ? `Para responder, acesse: ${linkConfirmacao}\n` : "")
  );
}

// IDs de métodos que exigem confirmação via WhatsApp do cliente.
export const METODOS_WHATSAPP = new Set([
  "confirmacao_cliente", "confirmacao_cliente_ag", "confirmacao_cliente_re",
  "confirmacao_cliente_vi", "confirmacao_cliente_at", "confirmacao_cliente_rc",
  "confirmacao_comprador", "confirmacao_cliente_pe",
]);

// Retorna as atividades efetivas para um objetivo, respeitando
// seleção personalizada quando disponível.
export function atividadesEfetivas(objetivoUI, validacaoAtividades) {
  const defaults = ATIVIDADES_POR_OBJETIVO[objetivoUI] || ATIVIDADES_POR_OBJETIVO.personalizar;
  if (!validacaoAtividades || typeof validacaoAtividades !== "object") return defaults;
  return defaults;
}
