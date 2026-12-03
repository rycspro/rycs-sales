// Teste de conhecimento da campanha, montado pelo motor interno (sem IA
// externa). As perguntas saem dos dados da própria campanha: objetivo, função,
// público, produto, região, ações remuneradas com suas regras de comprovação
// e os conteúdos do treinamento. Cada pergunta tem 4 alternativas e a correta
// em `correta` (índice). Nada aqui fica ativo sozinho: a empresa revisa no
// editor de perguntas antes de salvar.

import { FUNCOES } from "../../shared/funcoes.js";
import { ACOES } from "../../shared/acoes.js";

const curto = (t, max = 140) => {
  const s = String(t || "").replace(/\s+/g, " ").trim();
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
};

const embaralhar = (lista, aleatorio) => {
  const a = [...lista];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(aleatorio() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

// Pergunta com a correta e até 3 distratores distintos dela.
function pergunta(texto, correta, distratores, aleatorio) {
  const certa = curto(correta);
  const outros = [...new Set(distratores.map((d) => curto(d)).filter((d) => d && d !== certa))].slice(0, 3);
  if (!certa || outros.length < 2) return null;
  const opcoes = embaralhar([certa, ...outros], aleatorio);
  return { pergunta: texto, opcoes, correta: opcoes.indexOf(certa) };
}

// Distrator que repete o tema da resposta certa ("Agendar reuniões" x
// "Agendamento de reuniões") deixaria duas alternativas corretas.
const radicais = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .split(/[^a-z]+/).filter((w) => w.length >= 5).map((w) => w.slice(0, 5));
const mesmoTema = (a, b) => { const rb = new Set(radicais(b)); return radicais(a).some((r) => rb.has(r)); };

const OBJETIVOS_GENERICOS = [
  "Agendar reuniões com decisores",
  "Fechar vendas diretamente",
  "Reativar clientes inativos",
  "Fazer visitas presenciais",
  "Qualificar leads para o time comercial",
];

export function gerarQuizCampanha({ campanha = {}, empresa = {} } = {}, aleatorio = Math.random) {
  const perguntas = [];
  const add = (p) => { if (p) perguntas.push(p); };

  const objetivo = campanha.objetivo || campanha.titulo;
  if (objetivo) {
    add(pergunta("Qual é o objetivo desta campanha?", objetivo,
      OBJETIVOS_GENERICOS.filter((o) => !mesmoTema(o, objetivo)), aleatorio));
  }

  const funcao = FUNCOES[campanha.funcao];
  if (funcao?.descricao) {
    const outras = Object.entries(FUNCOES).filter(([k]) => k !== campanha.funcao).map(([, f]) => f.descricao);
    add(pergunta(`Nesta campanha você atua como ${funcao.nome}. O que essa função faz?`, funcao.descricao, embaralhar(outras, aleatorio), aleatorio));
  }

  const publico = campanha.publico || empresa.icp;
  if (publico) {
    add(pergunta("Quem é o público que você deve abordar?", publico, [
      "Qualquer pessoa que atender o telefone, sem filtro de perfil",
      "Somente clientes que já compraram da empresa",
      "Pessoas físicas sem poder de decisão de compra",
    ], aleatorio));
  }

  const produto = campanha.produto || empresa.produto;
  if (produto) {
    add(pergunta(`O que a ${empresa.nome || "empresa"} oferece aos clientes?`, produto, [
      "Consultoria jurídica para pessoas físicas",
      "Revenda de equipamentos usados",
      "Cursos livres de idiomas",
    ], aleatorio));
  }

  const modelo = campanha.modeloTrabalho;
  if (modelo) {
    const regiao = campanha.regiao && !/todo|brasil|nacional/i.test(campanha.regiao) ? ` em ${campanha.regiao}` : " em todo o Brasil";
    const certo = modelo === "presencial" ? `Presencial${regiao}` : modelo === "hibrido" ? `Híbrido (remoto e presencial)${regiao}` : `Remoto${regiao}`;
    add(pergunta("Como e onde a campanha é executada?", certo, [
      modelo === "remoto" ? "Somente presencial, na sede da empresa" : "Somente remoto, sem visitas",
      "Apenas em eventos e feiras",
      "Somente fora do Brasil",
    ], aleatorio));
  }

  // Regras de comprovação das ações remuneradas (até 3 perguntas).
  const acoesCampanha = Object.entries(campanha.tarefas || {})
    .filter(([k, v]) => ACOES[k] && Number(v) > 0).map(([k]) => k);
  const outrasRegras = Object.keys(ACOES).map((k) => ACOES[k].regra).filter(Boolean);
  for (const k of acoesCampanha.slice(0, 3)) {
    const a = ACOES[k];
    if (!a.regra) continue;
    add(pergunta(`Para a ação "${a.nome}" ser validada e paga, o que é preciso?`, a.regra,
      embaralhar(outrasRegras.filter((r) => r !== a.regra), aleatorio), aleatorio));
  }

  // Conteúdos do treinamento (módulos e materiais do kit).
  const conteudos = [
    ...(campanha.treinamento || []).map((m) => m?.titulo),
    ...(campanha.materiais || []),
  ].filter(Boolean);
  if (conteudos.length) {
    add(pergunta("Qual destes conteúdos faz parte do treinamento da campanha?", conteudos[0], [
      "Manual de RH e política de férias",
      "Planilha de controle de estoque",
      "Tabela de preços de concorrentes",
    ], aleatorio));
  }

  // Conduta comercial (vale para qualquer campanha).
  add(pergunta("O lead diz que não tem tempo agora. Qual a melhor resposta?",
    "Respeitar o momento e propor um horário curto em outro dia", [
      "Insistir até ele aceitar falar naquele momento",
      "Encerrar o contato e descartar o lead",
      "Enviar a proposta completa sem entender a necessidade",
    ], aleatorio));
  add(pergunta("O que fazer depois de cada contato?",
    "Registrar o resultado na plataforma com a evidência pedida pela campanha", [
      "Nada; o registro é feito só no fim do mês",
      "Avisar a empresa por mensagem pessoal, sem registrar",
      "Registrar apenas os contatos que viraram venda",
    ], aleatorio));

  return perguntas.slice(0, 10);
}
