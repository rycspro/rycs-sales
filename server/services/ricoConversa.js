// Inteligência própria do Rico para montar campanha conversando.
//
// Roda inteira dentro da plataforma, sem provedor externo. A cada mensagem a
// conversa INTEIRA é relida do começo (replay determinístico): nenhuma
// resposta se perde, mesmo que a tela perca o estado. O contexto vem do
// cadastro da empresa (produtos, cliente ideal, região, ticket, time interno)
// e das campanhas anteriores, que viram recomendação em vez de pergunta.
//
// A abertura é livre ("Me conte o que você precisa para sua empresa."). Depois
// disso, só existe pergunta quando um campo obrigatório da campanha manual,
// aplicável à configuração atual, está pendente e depende exclusivamente do
// empresário (objetivo, valor da venda para remunerar as atividades, cidade e
// estado da operação presencial). O resto vem do cadastro ou dos padrões.

import { OBJETIVOS } from "../../shared/objetivosCampanha.js";
import { detectarObjetivo, extrairRegiao, extrairPublico } from "../../shared/interpretacaoCampanha.js";
import { OBJETIVO_OPCOES, rotuloObjetivo, numeroDe, dinheiro, segmentosDeFala } from "../../shared/jarvas.js";
import { ESTADOS_BR, CIDADES_BR } from "../../shared/localidades.js";

const sem = (t) => String(t || "").toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
const capitalizar = (t) => (t ? t[0].toLocaleUpperCase("pt-BR") + t.slice(1) : t);
const limpar = (t) => String(t || "").trim()
  .replace(/^(e |é |eh |acho que |seria |sera |vai ser |fica |bom |ent[aã]o |tipo |olha |ah |[oó]timo |quero |preciso de |gostaria de )/i, "")
  .replace(/[.!?]+$/, "").trim();

const NAO_SEI = /\b(nao sei|sei la|nao faco ideia|nao tenho (ideia|certeza)|ainda nao sei|nao defini|tanto faz|voce decide|decide voce|pode escolher|recomenda|sugere|sugira|o que voce (acha|recomenda|sugere))\b/;
const SIM = /^(sim|isso|isso mesmo|pode|pode ser|mant\w*|confirm\w*|ok|certo|correto|exato|claro|beleza|esse mesmo|esse|isso ai)\b/;
const MUDANCA = /\b(mud\w*|alter\w*|troc\w*|corrig\w*|na verdade|ajust\w*|em vez|ao inves|errei)\b/;

const MAX_TENTATIVAS = 2;
const ORIGEM_ROTULO = { empresa: "sua base de contatos", profissional: "profissionais buscando clientes novos", ambos: "sua base e clientes novos" };
const MODELO_ROTULO = { remoto: "remoto", presencial: "presencial", hibrido: "híbrido" };

// ---------------------------------------------------------------------------
// Leitura de cada decisão a partir do texto.

function lerOrigem(n, pendente) {
  if (/\b(ambos|as duas|os dois|um pouco de cada|misto|tenho alguns?|tenho uma parte)\b/.test(n) && pendente === "origemLeads") return "ambos";
  if (/\b(nao tenho (base|lista|contatos?|leads?|clientes)|sem (base|lista|contatos)|preciso de (clientes|contatos|leads) novos|clientes novos|do zero|prospect\w+|buscar (clientes|leads|contatos)|encontrar (clientes|leads)|eles (buscam|acham|trazem|encontram)|o profissional (busca|encontra|traz))\b/.test(n)) return "profissional";
  if (/\b(tenho (uma )?(base|lista|contatos|leads|clientes|carteira|planilha)|minha base|nossa base|ja tenho (contatos|leads|clientes|base)|eu (forneco|passo|mando) (os )?(contatos|leads)|vou passar (os )?(contatos|leads)|base (de clientes|propria))\b/.test(n)) return "empresa";
  if (pendente === "origemLeads" && !NAO_SEI.test(n)) {
    if (/^(nao|nenhum|nada)\b/.test(n)) return "profissional";
    if (/^(sim|tenho|temos)\b/.test(n)) return "empresa";
  }
  return null;
}

function lerModelo(n, pendente) {
  if (/\bh[ií]brid\w*\b/.test(n)) return "hibrido";
  if (pendente === "modeloTrabalho" && /\b(ambos|os dois|as duas|misto)\b/.test(n)) return "hibrido";
  if (/\b(presencial\w*|na rua|porta a porta|in loco|em campo|visitando|visita\w* (presencial|na empresa|ao cliente))\b/.test(n)) return "presencial";
  if (/\b(remot\w*|online|a distancia|por telefone|pelo telefone|home office|de casa|so (whats|ligacao|telefone)|por whats\w*)\b/.test(n)) return "remoto";
  return null;
}

const CANAIS_RE = [
  ["whatsapp", /\b(whats\w*|zap)\b/],
  ["ligacao", /\b(liga\w+|telefone|telefonema)\b/],
  ["email", /\b(e-?mail)\b/],
  ["linkedin", /\blinked\s?in\b/],
  ["instagram", /\b(instagram|insta|direct)\b/],
  ["presencial", /\b(presencial|pessoalmente|visita)\b/],
];
const lerCanais = (n) => CANAIS_RE.filter(([, re]) => re.test(n)).map(([id]) => id);

function lerNivel(n) {
  if (/\b(senior|experiente|muita experiencia|bem experiente)\b/.test(n)) return "senior";
  if (/\bpleno\b/.test(n)) return "pleno";
  if (/\b(junior|iniciante|sem experiencia|comecando)\b/.test(n)) return "junior";
  return null;
}

function lerEquipe(n) {
  if (/\b(meu time|minha equipe|nosso time|nossa equipe|time interno|equipe interna|meus vendedores|time proprio)\b/.test(n)) {
    return /\b(e (da|os da) rycs|tambem (da )?rycs|mais (os )?da rycs)\b/.test(n) ? "ambos" : "interno";
  }
  if (/\b(da rycs|profissionais da plataforma|freelanc\w+)\b/.test(n)) return "rycs";
  return null;
}

function lerProduto(bruto, n, ctx, pendente) {
  const achado = ctx.produtos.find((p) => p.nome && n.includes(sem(p.nome)));
  if (achado) return achado.nome;
  if (pendente !== "produto") return null;
  if (NAO_SEI.test(n) || /\b(todos|todas|tudo|qualquer)\b/.test(n)) return ctx.produtos.map((p) => p.nome).join(", ") || ctx.emp.produto || null;
  // "Vendo um CRM, ticket de 3 mil": fica só "CRM".
  const t = limpar(bruto)
    .replace(/^(eu )?(vendo|vendemos|vender|comercializo|comercializamos|ofere\w+|trabalho com|trabalhamos com)\s+((um|uma|o|a|os|as)\s+)?/i, "")
    .split(/,|\s+(?:com |e |de )?(?:ticket|valor|pre[cç]o|que custa|custa|por r\$|a r\$|r\$|m[eé]dia)/i)[0].trim();
  if (!/[a-zà-ú]{2}/i.test(t.replace(/\b(mil|reais|real)\b/gi, ""))) return null;
  return t.length >= 2 && t.length <= 120 ? capitalizar(t) : null;
}

function lerOrcamento(bruto, n, pendente) {
  if (pendente === "orcamento") {
    if (NAO_SEI.test(n) || /^(nao|ainda nao|depois)\b/.test(n)) return 0;
    const v = numeroDe(bruto);
    return v != null && v >= 0 ? v : null;
  }
  const m = n.match(/\b(orcamento|investir|investimento|verba|gastar|ate)\b\D{0,25}(\d[\d.,]*\s*(mil|k)?|\w+ mil)/);
  return m ? numeroDe(m[2]) : null;
}

const objetivoPorRotulo = (n) => OBJETIVO_OPCOES.find((o) => sem(o.label) === n.replace(/[.!?]+$/, ""))?.valor || null;

// O modelo de trabalho ("trabalho presencial") não define o objetivo.
function lerObjetivo(bruto, n) {
  return objetivoPorRotulo(n)
    || detectarObjetivo(bruto.replace(/\b(trabalho|atendimento|modelo|equipe|time)?\s*(presencia\w*|remot\w*|h[ií]brid\w*)\b/gi, " "))
    || null;
}

const SAUDACAO = /^(oi|ola|ola rico|oi rico|bom dia|boa tarde|boa noite|tudo bem|e ai|opa|hey|alo)\b[\s!.,?]*$/;

// "muda a região para Jundiaí": o valor novo vem depois do "para".
function valorDaMudanca(bruto, rotulo) {
  const m = bruto.match(new RegExp(`\\b(?:${rotulo})\\b.*?\\b(?:para|pra|é|e|:)\\s+(.+)$`, "i"));
  return m ? capitalizar(limpar(m[1])) : null;
}

// O que uma frase diz, dado o campo em aberto.
function interpretar(texto, pendente, estado, ctx) {
  const bruto = String(texto || "").trim();
  const n = sem(bruto);
  const p = {};
  if (!bruto) return p;
  const mudando = MUDANCA.test(n);
  const textoLivre = pendente === "publico" || pendente === "produto";

  // Chip de objetivo vale em qualquer momento; texto livre, só quando cabe.
  const porRotulo = objetivoPorRotulo(n);
  if (porRotulo) { p.objetivoChave = porRotulo; return p; }
  if (!estado.objetivoChave || pendente === "objetivo" || mudando) {
    const o = lerObjetivo(bruto, n);
    if (o) p.objetivoChave = o;
  }
  if (mudando) {
    const reg = valorDaMudanca(bruto, "regi[aã]o|cidade|local|estado");
    if (reg) p.regiao = reg;
    const prod = valorDaMudanca(bruto, "produto|servi[cç]o");
    if (prod) p.produto = prod;
  }
  const produto = lerProduto(bruto, n, ctx, pendente);
  if (produto) p.produto = produto;

  const origem = lerOrigem(n, pendente);
  if (origem) p.origemLeads = origem;
  const modelo = lerModelo(n, pendente);
  if (modelo) p.modeloTrabalho = modelo;

  const regiao = p.regiao ? null : extrairRegiao(bruto);
  if (regiao) p.regiao = regiao;
  else if (pendente === "regiao" && !NAO_SEI.test(n)) {
    const t = limpar(bruto).replace(/^(em|no|na|nos|nas|para|pra)\s+/i, "");
    if (/[a-zà-ú]{2}/i.test(t) && t.length <= 80) p.regiao = capitalizar(t);
  }

  if (pendente === "publico") {
    if (SIM.test(n) && ctx.emp.icp) p.publico = ctx.emp.icp;
    else if (!NAO_SEI.test(n)) {
      const t = extrairPublico(bruto) || limpar(bruto);
      if (t.length >= 3) p.publico = capitalizar(t);
    }
  } else if (!textoLivre && !mudando) {
    const pub = extrairPublico(bruto);
    const pareceAcao = pub && (/^[a-zà-ú]+(ar|er|ir)\b/i.test(pub) || detectarObjetivo(pub));
    if (pub && !pareceAcao && !p.regiao?.toLowerCase().includes(pub.toLowerCase())) p.publico = capitalizar(pub);
  } else if (mudando && /\b(publico|cliente ideal|perfil)\b/.test(n)) {
    const t = bruto.replace(/^.*?\b(p[uú]blico|cliente ideal|perfil)\b\s*(para|pra|é|e|:)?\s*/i, "");
    if (t.length >= 3) p.publico = capitalizar(limpar(t));
  }

  const orc = lerOrcamento(bruto, n, pendente);
  if (orc != null) p.orcamento = orc;

  const canais = lerCanais(n);
  if (canais.length) p.canais = canais;
  const nivel = lerNivel(n);
  if (nivel) p.nivelExperiencia = nivel;
  const equipe = lerEquipe(n);
  if (equipe) p.origemProfissionais = equipe;

  const titulo = bruto.match(/\b(?:nome da campanha|campanha se chama|chamar a campanha de|titulo)\s*(?:é|e|:|de)?\s*["“]?([^"”.]{3,80})/i);
  if (titulo) p.titulo = capitalizar(titulo[1].trim());

  // Resposta "sim" ao produto único sugerido.
  if (pendente === "produto" && !p.produto && SIM.test(n) && ctx.produtos[0]) p.produto = ctx.produtos[0].nome;
  return p;
}

// ---------------------------------------------------------------------------
// Leituras das perguntas complementares.

function lerTicket(bruto, n, pendente) {
  const m = n.match(/\b(ticket|valor medio|media|custa|preco|cada venda|por venda|vale|sai por)\b\D{0,25}(\d[\d.,]*\s*(mil|k)?|\w+ mil)/);
  if (m) return numeroDe(m[2]);
  if (pendente !== "oferta") return null;
  const v = numeroDe(bruto);
  return v != null && v > 0 ? v : null;
}

function lerQuemReunioes(n, pendente) {
  if (/\b(closer|rycs|da plataforma|profissional (fecha|conduz|faz))\b/.test(n)) return "rycs";
  if (/\b(eu|eu mesmo|eu mesma|meu time|minha equipe|nosso time|nossa equipe|meus vendedores|comercial interno|nos mesmos|a gente)\b/.test(n)) return "empresa";
  if (pendente === "reunioes" && SIM.test(n)) return "empresa";
  return null;
}

function lerComoCompra(bruto, n, pendente) {
  if (/\b(site|loja online|e-?commerce|link de pagamento|checkout)\b/.test(n)) return "Pelo site ou link de pagamento";
  if (/\b(meu time|minha equipe|nosso time|comercial interno|eu fecho|nos fechamos)\b/.test(n)) return "Com o time comercial da empresa";
  if (/\b(profissional|vendedor|direto|na hora|contrato)\b/.test(n) && pendente === "compra") return "Direto com o profissional";
  if (pendente === "compra" && !NAO_SEI.test(n)) { const t = limpar(bruto); if (t.length >= 3 && t.length <= 120) return capitalizar(t); }
  return null;
}

const MESES = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const iso = (d) => d.toISOString().slice(0, 10);

// "agora", "semana que vem", "dia 10", "10/02", "próximo mês", "em março".
function lerData(n, hoje = new Date()) {
  if (/\b(agora|hoje|ja|imediat\w*|assim que publicar|o quanto antes)\b/.test(n)) return { tipo: "imediato" };
  const base = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), hoje.getUTCDate()));
  if (/\bamanha\b/.test(n)) { base.setUTCDate(base.getUTCDate() + 1); return { tipo: "data", data: iso(base) }; }
  if (/\b(semana que vem|proxima semana|em uma semana|daqui a uma semana)\b/.test(n)) { base.setUTCDate(base.getUTCDate() + 7); return { tipo: "data", data: iso(base) }; }
  if (/\b(mes que vem|proximo mes)\b/.test(n)) return { tipo: "data", data: iso(new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 1))) };
  const dm = n.match(/\b(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\/\s*(\d{2,4}))?\b/);
  if (dm) {
    let ano = dm[3] ? Number(dm[3].length === 2 ? `20${dm[3]}` : dm[3]) : base.getUTCFullYear();
    const d = new Date(Date.UTC(ano, Number(dm[2]) - 1, Number(dm[1])));
    if (!dm[3] && d < base) d.setUTCFullYear(++ano);
    return { tipo: "data", data: iso(d) };
  }
  const mes = MESES.findIndex((m) => new RegExp(`\\b${m}\\b`).test(n));
  if (mes >= 0) {
    const dia = Number((n.match(/\bdia (\d{1,2})\b/) || [])[1] || 1);
    const d = new Date(Date.UTC(base.getUTCFullYear(), mes, dia));
    if (d < base) d.setUTCFullYear(d.getUTCFullYear() + 1);
    return { tipo: "data", data: iso(d) };
  }
  const dia = n.match(/\bdia (\d{1,2})\b/);
  if (dia) {
    const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), Number(dia[1])));
    if (d < base) d.setUTCMonth(d.getUTCMonth() + 1);
    return { tipo: "data", data: iso(d) };
  }
  return null;
}

// "começar agora e terminar em março": início e, depois de "até/termin", o fim.
function lerPeriodo(n, pendente) {
  if (pendente !== "inicio" && !/\b(comec\w*|inici\w*|termin\w*|ate o dia|data limite|encerr\w*)\b/.test(n)) return {};
  const [antes, depois] = n.split(/\b(?:ate|termin\w*|encerr\w*|data limite|prazo)\b/);
  const p = {};
  const ini = lerData(antes || "");
  if (ini) p.inicio = ini.tipo === "imediato" ? "imediato" : ini.data;
  const fim = depois != null ? lerData(depois) : null;
  if (fim?.data) p.dataFim = fim.data;
  if (pendente === "inicio" && !p.inicio && /\bsem data\b/.test(n)) p.inicio = "imediato";
  return p;
}

// ---------------------------------------------------------------------------
// Localização (cidade/estado), usada só quando a operação é presencial.

const ESTADO_POR_NOME = ESTADOS_BR.map((e) => ({ uf: e.uf, n: sem(e.nome) }));
const CIDADES = Object.entries(CIDADES_BR).flatMap(([uf, lista]) => lista.map((c) => ({ uf, nome: c, n: sem(c) })))
  .sort((a, b) => b.n.length - a.n.length);
const contemPalavra = (texto, termo) => new RegExp(`(^|[^a-z0-9])${termo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9])`).test(texto);

// "Campinas/SP", "em Belo Horizonte", "Minas Gerais": cidade e UF reais.
export function lerLocal(texto) {
  const bruto = String(texto || "");
  const n = sem(bruto);
  if (!n) return {};
  const sigla = bruto.match(/\b(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)\b/);
  let uf = sigla?.[1] || null;
  const cidade = CIDADES.find((c) => (!uf || c.uf === uf) && contemPalavra(n, c.n));
  if (!uf) uf = cidade?.uf || ESTADO_POR_NOME.find((e) => contemPalavra(n, e.n))?.uf || null;
  const r = {};
  if (uf) r.estado = uf;
  if (cidade && cidade.uf === uf) r.cidade = cidade.nome;
  return r;
}

// ---------------------------------------------------------------------------
// Preenchimento automático: dados da empresa, cadastro e padrões da versão
// manual. Nada que dependa de decisão do empresário é inventado aqui.

const PRESENCIAL = (e) => e.modeloTrabalho === "presencial" || e.modeloTrabalho === "hibrido";

function ticketConhecido(e, ctx) {
  if (Number(e.ticket) > 0) return Number(e.ticket);
  const prod = ctx.produtos.find((p) => p.nome && e.produto && sem(p.nome) === sem(e.produto));
  if (Number(prod?.preco) > 0) return Number(prod.preco);
  return numeroDe(String(ctx.emp.ticket || "")) || 0;
}

function decidirSozinho(estado, ctx) {
  const e = { ...estado };
  const obj = OBJETIVOS[e.objetivoChave];
  if (!e.produto) {
    if (ctx.produtos.length === 1) e.produto = ctx.produtos[0].nome;
    else if (ctx.produtos.length) e.produto = ctx.produtos.map((p) => p.nome).join(", ");
    else if (ctx.emp.produto) e.produto = ctx.emp.produto;
  }
  if (!e.ticket) { const t = ticketConhecido(e, ctx); if (t) e.ticket = t; }
  if (!e.publico && ctx.emp.icp) { e.publico = ctx.emp.icp; e._publicoDoCadastro = true; }
  if (e.objetivoChave === "reativacao" && !e.origemLeads) e.origemLeads = "empresa";
  if (obj?.usaVisitasPorDia && !e.modeloTrabalho) e.modeloTrabalho = "presencial";
  // Cidade e estado: o que foi dito na conversa, senão o endereço da empresa.
  if (PRESENCIAL(e) && (!e.cidade || !e.estado)) {
    const dito = lerLocal(e.regiao);
    const cadastro = lerLocal(`${ctx.emp.endereco || ""} ${ctx.emp.regiao || ""}`);
    const fonte = dito.estado ? dito : cadastro;
    if (!e.estado && fonte.estado) e.estado = fonte.estado;
    if (!e.cidade && fonte.cidade && fonte.estado === e.estado) e.cidade = fonte.cidade;
    if (!e.regiao && e.cidade) e.regiao = `${e.cidade}/${e.estado}`;
  }
  if (!PRESENCIAL(e) && !e.regiao) e.regiao = ctx.emp.regiao || "Todo o Brasil";
  if (!e.origemProfissionais && !ctx.time?.length) e.origemProfissionais = "rycs";
  if (!e.origemLeads) e.origemLeads = ctx.anteriores[0]?.origemLeads || "profissional";
  // Base própria sem nenhum contato importado: os profissionais também buscam.
  if (e.origemLeads === "empresa" && ctx.totalLeads === 0) { e.origemLeads = "ambos"; e._semBase = true; }
  const ant = ctx.anteriores[0];
  if (!e.canais && ant?.canais?.length && ant.modeloTrabalho === e.modeloTrabalho) e.canais = ant.canais;
  return e;
}

// ---------------------------------------------------------------------------
// Controle das perguntas pelos campos obrigatórios da campanha manual.
//
// O validador (`ctx.validar`) monta a campanha e roda as mesmas validações da
// criação manual, devolvendo os identificadores dos campos obrigatórios
// pendentes. Só viram pergunta os campos que dependem exclusivamente do
// empresário; o resto é preenchido sozinho ou vira impedimento.

// Campo da campanha manual → pergunta que o resolve.
const PERGUNTA_DO_CAMPO = { objetivo: "objetivo", tarefas: "tarefas", cidade: "localizacao", estado: "localizacao", regiao: "localizacao" };
const ORDEM = ["objetivo", "tarefas", "localizacao"];

function pendenciasPadrao(e, ctx) {
  const p = [];
  if (!e.objetivoChave) p.push("objetivo");
  if (!ticketConhecido(e, ctx)) p.push("tarefas");
  if (PRESENCIAL(e)) { if (!e.estado) p.push("estado"); if (!e.cidade) p.push("cidade"); }
  return p;
}

function camposPendentes(e, ctx) {
  return (typeof ctx.validar === "function" ? ctx.validar(e) : pendenciasPadrao(e, ctx)) || [];
}

// Próxima pergunta autorizada: campo obrigatório, aplicável, pendente, sem
// valor automático e ainda não dado como impossível nesta conversa.
function proximaPergunta(e, ctx) {
  const pendentes = camposPendentes(e, ctx);
  const perguntas = new Set(pendentes.map((c) => PERGUNTA_DO_CAMPO[c]).filter(Boolean));
  const id = ORDEM.find((q) => perguntas.has(q) && !e._pulados?.[q]) || null;
  return { id, campos: id ? pendentes.filter((c) => PERGUNTA_DO_CAMPO[c] === id) : [], pendentes };
}

export const LIMITE_PERGUNTAS = 10;

function perguntar(id, e, ctx) {
  switch (id) {
    case "objetivo":
      return { texto: "Qual resultado você quer que os profissionais entreguem nessa campanha?", chips: OBJETIVO_OPCOES.filter((o) => ["vendas", "reunioes", "leads", "visitas"].includes(o.valor)).map((o) => o.label) };
    case "tarefas": {
      // Opções só dos preços cadastrados nos produtos da empresa.
      const precos = [...new Set(ctx.produtos.map((p) => Number(p.preco)).filter((v) => v > 0))].slice(0, 4);
      return { texto: `Qual é o valor médio de uma venda${e.produto ? ` de ${e.produto}` : ""}? Com ele eu calculo quanto pagar por cada atividade.`, chips: precos.map((v) => dinheiro(v)) };
    }
    case "localizacao": {
      const cad = lerLocal(`${ctx.emp.endereco || ""} ${ctx.emp.regiao || ""}`);
      const chip = cad.cidade && cad.estado ? [`${cad.cidade}/${cad.estado}`] : [];
      if (e.estado && !e.cidade) return { texto: `Em qual cidade de ${e.estado} os profissionais vão atuar?`, chips: chip.filter((c) => c.endsWith(`/${e.estado}`)) };
      return { texto: "Em qual cidade e estado os profissionais vão atuar?", chips: chip };
    }
    default:
      return { texto: "", chips: [] };
  }
}

function pedirDeNovo(id, e, ctx) {
  const q = perguntar(id, e, ctx);
  const dica = {
    objetivo: "Pode ser fechar vendas, agendar reuniões, gerar leads ou visitas presenciais.",
    tarefas: "Diga o valor médio de uma venda, por exemplo \"R$ 3.000\".",
    localizacao: "Diga a cidade e o estado, por exemplo \"Campinas, SP\".",
  }[id];
  return { texto: `Não entendi bem. ${dica || q.texto}`, chips: q.chips };
}

function reagir(patch, e) {
  const frases = [];
  if (patch.objetivoChave) {
    const obj = OBJETIVOS[e.objetivoChave];
    frases.push(`${rotuloObjetivo(e.objetivoChave)}: vou usar ${obj?.funcao?.toUpperCase() || "um profissional"}.`);
  }
  if (patch.ticket) frases.push(`Venda média de ${dinheiro(e.ticket)}.`);
  if ((patch.regiao || patch.cidade) && e.cidade) frases.push(`Atuação em ${e.cidade}/${e.estado}.`);
  return frases.join(" ");
}

const CAMPOS_ESTADO = ["objetivoChave", "produto", "ticket", "publico", "regiao", "cidade", "estado", "origemLeads", "modeloTrabalho", "orcamento", "canais",
  "nivelExperiencia", "origemProfissionais", "titulo", "quemReunioes", "comoCompra", "inicio", "dataFim"];

export const ABERTURA = "Me conte o que você precisa para sua empresa.";
export const PEDIDO_PUBLICACAO = "Sua campanha está pronta. Confira o resumo. Posso publicar com essas configurações?";

// Frases fixas da conversa (sem dado da empresa), gravadas uma vez na voz.
export function frasesFixasConversa() {
  const ctx = { emp: {}, produtos: [], anteriores: [], time: [], totalLeads: 0 };
  const textos = [ABERTURA, ...ORDEM.flatMap((id) => [perguntar(id, {}, ctx).texto, pedirDeNovo(id, {}, ctx).texto])];
  textos.push(PEDIDO_PUBLICACAO, "Publicando sua campanha.", "Sua campanha foi publicada com sucesso!");
  return [...new Set(textos.flatMap((t) => segmentosDeFala(t)).filter((f) => f && !/R\$/.test(f)))];
}

// Como a frase é lida conforme a pergunta em aberto.
const MODO_LEITURA = { objetivo: "objetivo", tarefas: "oferta", localizacao: "regiao" };

// Produto dito livremente ("vendo software jurídico com ticket de 2 mil").
function produtoLivre(bruto) {
  const m = bruto.match(/\b(?:vendo|vendemos|comercializo|comercializamos|ofere[cç]o|oferecemos|trabalho com|trabalhamos com)\s+(?:(?:um|uma|o|a|os|as)\s+)?([^,.;!?]+)/i);
  if (!m) return null;
  const t = m[1].split(/\s+(?:com |e |de |por |a |para |pra )?(?:ticket|valor|pre[cç]o|que custa|custa|r\$|m[eé]dia)|\s+(?:para|pra|em|no|na)\s/i)[0].trim();
  return t.length >= 2 && t.length <= 80 && /[a-zà-ú]{2}/i.test(t) ? capitalizar(t) : null;
}

// Replay da conversa inteira. O backend decide se existe pergunta autorizada.
export function conduzir({ mensagens = [], ctx }) {
  let estado = decidirSozinho({}, ctx);
  let feitas = 1; // a abertura
  let pendente = "abertura";
  const tentativas = {};
  let ultimo = { patch: {}, naoEntendeu: false, ajuste: false };
  let limiteAtingido = false;
  let pronto = false;

  for (const texto of mensagens) {
    const ajuste = pronto;
    const n = sem(texto);
    const perguntaAberta = pendente === "abertura" || ajuste ? null : pendente;
    const patch = interpretar(texto, MODO_LEITURA[perguntaAberta] || null, estado, ctx);
    if (!patch.produto) { const p = produtoLivre(texto); if (p) patch.produto = p; }
    const tk = lerTicket(texto, n, perguntaAberta === "tarefas" ? "oferta" : null);
    if (tk) patch.ticket = tk;
    if (/\b(reunio\w*|closer)\b/.test(n)) { const quem = lerQuemReunioes(n, null); if (quem) patch.quemReunioes = quem; }
    const compra = lerComoCompra(texto, n, null);
    if (compra) patch.comoCompra = compra;
    Object.assign(patch, lerPeriodo(n, null));
    if (ajuste && !patch.inicio) { const d = lerData(n); if (d) patch.inicio = d.tipo === "imediato" ? "imediato" : d.data; }
    // Local dito na conversa substitui o anterior.
    const local = lerLocal(patch.regiao || (perguntaAberta === "localizacao" ? texto : ""));
    if (local.estado) { patch.estado = local.estado; delete estado.cidade; }
    if (local.cidade) patch.cidade = local.cidade;
    if (patch.modeloTrabalho && !PRESENCIAL({ modeloTrabalho: patch.modeloTrabalho })) { delete estado.cidade; delete estado.estado; }

    estado = { ...estado, ...patch };
    if (patch.publico) delete estado._publicoDoCadastro;
    if (patch.ticket || patch.produto) delete estado._pulados?.tarefas;
    estado = decidirSozinho(estado, ctx);

    let naoEntendeu = false;
    const campoPerguntado = perguntaAberta;
    // A pergunta feita continua pendente? Tenta mais uma vez; na segunda
    // falha (ou "não sei") não insiste e não inventa o valor.
    if (perguntaAberta && proximaPergunta(estado, ctx).id === perguntaAberta) {
      const saudacao = SAUDACAO.test(n) && !Object.keys(patch).length;
      if (!saudacao) tentativas[perguntaAberta] = (tentativas[perguntaAberta] || 0) + 1;
      if (!saudacao && (NAO_SEI.test(n) || tentativas[perguntaAberta] >= MAX_TENTATIVAS)) estado._pulados = { ...estado._pulados, [perguntaAberta]: true };
      else if (!saudacao) naoEntendeu = true;
    }

    const prox = proximaPergunta(estado, ctx);
    // Teto absoluto: a última fala precisa ser o pedido de autorização.
    if (prox.id && feitas < LIMITE_PERGUNTAS - 1) {
      pendente = prox.id;
      pronto = false;
      feitas += 1;
    } else {
      if (prox.id) limiteAtingido = true;
      pendente = null;
      if (!pronto) feitas += 1; // o pedido de autorização
      pronto = true;
    }
    const querMudar = ajuste && !Object.keys(patch).length && /\b(mudar|alterar|trocar|ajustar)( algo| uma coisa)?$/.test(n);
    ultimo = { patch, naoEntendeu: naoEntendeu && !pronto, ajuste, querMudar, campoPerguntado };
  }

  let mensagem, chips;
  if (!mensagens.length) {
    mensagem = ABERTURA; chips = [];
  } else if (ultimo.naoEntendeu && pendente === ultimo.campoPerguntado) {
    ({ texto: mensagem, chips } = pedirDeNovo(pendente, estado, ctx));
  } else if (pronto && ultimo.querMudar) {
    mensagem = "O que você quer mudar? Pode ser o objetivo, o público, a região, a origem dos contatos, o investimento ou a data de início.";
    chips = [];
  } else if (pronto) {
    const reacao = ultimo.ajuste ? (Object.keys(ultimo.patch).length ? "Feito." : "Não entendi a mudança. Diga, por exemplo, \"muda a região para Campinas\".") : reagir(ultimo.patch, estado);
    mensagem = [reacao, PEDIDO_PUBLICACAO].filter(Boolean).join(" ");
    chips = ["Pode publicar", "Mudar algo"];
  } else {
    const q = perguntar(pendente, estado, ctx);
    mensagem = [reagir(ultimo.patch, estado), q.texto].filter(Boolean).join(" ");
    chips = q.chips;
  }

  const campanha = {};
  for (const k of CAMPOS_ESTADO) if (estado[k] != null) campanha[k] = estado[k];
  const atual = proximaPergunta(estado, ctx);

  return {
    mensagem,
    chips: chips.slice(0, 4),
    campanha,
    // Campos obrigatórios da campanha manual ainda pendentes e a pergunta
    // (com os campos a que está vinculada) autorizada pelo backend.
    pendentes: atual.pendentes,
    pergunta: pronto ? null : { id: pendente, campos: atual.campos },
    pronto,
    perguntasFeitas: Math.min(feitas, LIMITE_PERGUNTAS),
    limitePerguntas: LIMITE_PERGUNTAS,
    limiteAtingido,
  };
}
