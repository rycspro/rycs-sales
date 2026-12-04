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
