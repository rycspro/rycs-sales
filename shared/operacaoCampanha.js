// Operação comercial: várias funções (SDR, Closer…) que viram uma campanha por
// função no banco, todas com o mesmo operacaoId. Funções usadas pela tela, pelo
// assistente e pelo servidor para tratar a operação como uma coisa só.

import { FUNCOES } from "./funcoes.js";

// Responsabilidade curta de cada função (mini cards da operação).
export const RESPONSABILIDADE_FUNCAO = {
  bdr: "Encontrar clientes",
  sdr: "Prospecção e agendamento",
  closer: "Reuniões e fechamento",
  pap: "Visitas comerciais",
  "sem-exp": "Primeiros contatos",
};

// O que cada função faz (texto da descrição gerada para a vaga).
export const ATIVIDADES_FUNCAO = {
  sdr: "qualificar leads, fazer ligações de prospecção, enviar mensagens e agendar reuniões para o time de vendas",
  bdr: "prospectar ativamente novos clientes, mapear contas e gerar demanda outbound",
  closer: "conduzir reuniões de vendas, apresentar propostas, negociar e fechar contratos",
  pap: "visitar clientes presencialmente, fazer demonstrações in loco e fechar vendas no campo",
};
export const ATIVIDADE_PADRAO = "realizar atividades comerciais de prospecção e vendas";

// Na operação a descrição gerada é uma só (de uma função); cada campanha de
// função recebe a sua versão. Texto escrito pela empresa não é alterado.
export function descricaoDaFuncao(descricao = "", funcao) {
  const texto = String(descricao || "");
  const m = texto.match(/^Profissional na função de (\S+) responsável por /);
  if (!m) return texto;
  const origem = Object.keys(ATIVIDADES_FUNCAO).find((k) => k.toUpperCase() === m[1].toUpperCase());
  let resto = texto.slice(m[0].length);
  const atvOrigem = ATIVIDADES_FUNCAO[origem] || ATIVIDADE_PADRAO;
  const atvDestino = ATIVIDADES_FUNCAO[funcao] || ATIVIDADE_PADRAO;
  if (resto.startsWith(atvOrigem)) resto = atvDestino + resto.slice(atvOrigem.length);
  return `Profissional na função de ${String(funcao || "").toUpperCase()} responsável por ${resto}`;
}

// Título da operação sem os sufixos de função (" — SDR", " — CLOSER"…). Remove
// sufixos repetidos que publicações anteriores acumularam ("X — SDR — SDR").
export function tituloBaseOperacao(titulo = "") {
  const nomes = Object.values(FUNCOES).map((f) => f.nome.toLowerCase());
  let t = String(titulo || "").trim();
  for (let i = 0; i < 10; i++) {
    const m = t.match(/^(.*\S)\s+[—–-]\s+([^—–-]+)$/);
    if (!m || !nomes.includes(m[2].trim().toLowerCase())) break;
    t = m[1].trim();
  }
  return t;
}

export const tituloFuncaoOperacao = (titulo, funcao) =>
  `${tituloBaseOperacao(titulo)} — ${FUNCOES[funcao]?.nome || funcao}`;

// Campanha que faz parte de uma operação com várias funções.
export const ehDaOperacao = (c = {}) => c.estruturaComercial === "operacao" && !!c.operacaoId && !!c.funcao;

// Status que representa a operação inteira no card.
export function statusDaOperacao(membros = []) {
  const st = membros.map((m) => m.status);
  for (const s of ["ativa", "pausada", "rascunho", "encerrada", "cancelada"]) if (st.includes(s)) return s;
  return st[0] || "rascunho";
}

// Agrupa campanhas: operações (2+ funções com o mesmo operacaoId) viram um item
// só; o resto segue individual. Mantém a ordem da primeira aparição.
export function agruparPorOperacao(campanhas = []) {
  const grupos = new Map();
  const itens = [];
  for (const c of campanhas) {
    if (!ehDaOperacao(c)) { itens.push({ tipo: "campanha", campanha: c }); continue; }
    let g = grupos.get(c.operacaoId);
    if (!g) { g = { tipo: "operacao", operacaoId: c.operacaoId, membros: [] }; grupos.set(c.operacaoId, g); itens.push(g); }
    g.membros.push(c);
  }
  return itens.map((it) => {
    if (it.tipo !== "operacao") return it;
    if (it.membros.length < 2) return { tipo: "campanha", campanha: it.membros[0] };
    const membros = [...it.membros].sort((a, b) => (Number(a.ordemOperacao) || 0) - (Number(b.ordemOperacao) || 0));
    return { ...it, membros, status: statusDaOperacao(membros), titulo: tituloBaseOperacao(membros[0].titulo) };
  });
}

// Status da equipe da operação (lado do profissional e da empresa).
export const STATUS_EQUIPE = {
  em_formacao: "Equipe em formação",
  completa: "Equipe completa",
  em_andamento: "Operação em andamento",
  aguardando_substituicao: "Aguardando substituição de profissional",
};

// Disponibilidade operacional do profissional aprovado.
export const DISPONIBILIDADE = {
  aguardando_formacao: "Aguardando formação da equipe",
  aguardando_oportunidades: "Aguardando oportunidades",
  disponivel: "Disponível para trabalhar",
  em_andamento: "Atividades em andamento",
};
