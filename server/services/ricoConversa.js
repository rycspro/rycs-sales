// Inteligência própria do Rico para montar campanha conversando.
//
// Roda inteira dentro da plataforma, sem provedor externo. A cada mensagem a
// conversa INTEIRA é relida do começo (replay determinístico): nenhuma
// resposta se perde, mesmo que a tela perca o estado. O contexto vem do
// cadastro da empresa (produtos, cliente ideal, região, ticket, time interno)
// e das campanhas anteriores, que viram recomendação em vez de pergunta.
//
// Só pergunta o essencial: objetivo, produto (se houver vários), cliente
// ideal (se não houver no cadastro), origem dos leads, modelo de trabalho,
// região (quando presencial) e investimento. Nunca pergunta vagas, conversão
// ou retorno. Resposta não entendida duas vezes vira recomendação do Rico.

import { OBJETIVOS } from "../../shared/objetivosCampanha.js";
import { detectarObjetivo, extrairRegiao, extrairPublico } from "../../shared/interpretacaoCampanha.js";
import { OBJETIVO_OPCOES, rotuloObjetivo, numeroDe, dinheiro, segmentosDeFala } from "../../shared/jarvas.js";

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

const SEM_EXIGENCIA = /\b(nao|nenhuma|nada|sem exigencia|pode seguir|tanto faz|qualquer)\b/;

function lerExigencias(bruto, n, pendente) {
  if (pendente !== "exigencias") return null;
  if (/^(nao|nenhuma|nada|sem)\b/.test(n) || /\bpode seguir\b/.test(n)) return "";
  const t = limpar(bruto);
  return t.length >= 3 ? capitalizar(t.slice(0, 300)) : null;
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
  if (pendente === "inicio" && !p.inicio && (SEM_EXIGENCIA.test(n) || /\bsem data\b/.test(n))) p.inicio = "imediato";
  return p;
}

// ---------------------------------------------------------------------------
// Decisões que a IA assume sem perguntar.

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
    else if (!ctx.produtos.length && ctx.emp.produto) e.produto = ctx.emp.produto;
  }
  if (!e.publico && ctx.emp.icp) { e.publico = ctx.emp.icp; e._publicoDoCadastro = true; }
  if (e.objetivoChave === "reativacao" && !e.origemLeads) e.origemLeads = "empresa";
  if (obj?.usaVisitasPorDia && !e.modeloTrabalho) e.modeloTrabalho = "presencial";
  if (e.modeloTrabalho && !PRESENCIAL(e) && !e.regiao) e.regiao = ctx.emp.regiao || "Todo o Brasil";
  // Sem time interno cadastrado, a equipe é da RYCS: não há o que perguntar.
  if (!e.origemProfissionais && !ctx.time?.length) e.origemProfissionais = "rycs";
  // Base própria sem nenhum contato importado: os profissionais também buscam.
  if (e.origemLeads === "empresa" && ctx.totalLeads === 0) { e.origemLeads = "ambos"; e._semBase = true; }
  const ant = ctx.anteriores[0];
  if (!e.canais && ant?.canais?.length && ant.modeloTrabalho === e.modeloTrabalho) e.canais = ant.canais;
  return e;
}

// Padrão seguro quando a pessoa não sabe, não foi entendida duas vezes ou o
// limite de perguntas chegou. `null` = não existe padrão seguro.
function recomendar(campo, estado, ctx) {
  const ant = ctx.anteriores[0] || {};
  switch (campo) {
    case "objetivo": return { objetivoChave: "reunioes" };
    case "oferta": {
      const p = {};
      if (!estado.produto) p.produto = ctx.produtos.map((x) => x.nome).join(", ") || ctx.emp.produto || "";
      return p;
    }
    case "clientes": {
      const p = {};
      if (!estado.publico) p.publico = ctx.emp.segmento ? `Empresas do segmento ${ctx.emp.segmento}` : "Empresas com potencial de compra do produto";
      if (!estado.regiao) p.regiao = ctx.emp.regiao || ant.regiao || "Todo o Brasil";
      return p;
    }
    case "origemLeads": return { origemLeads: ant.origemLeads || (estado.objetivoChave === "reativacao" ? "empresa" : "profissional") };
    case "reunioes": return { quemReunioes: "empresa" };
    case "compra": return { comoCompra: "Direto com o profissional" };
    case "equipe": return { origemProfissionais: "rycs" };
    case "exigencias": return { exigencias: "", modeloTrabalho: estado.modeloTrabalho || ant.modeloTrabalho || "remoto" };
    case "orcamento": return { orcamento: 0 };
    case "inicio": return { inicio: "imediato" };
    default: return {};
  }
}

// Perguntas na ordem de importância. `essencial`: sempre perguntada se faltar.
// As demais só entram enquanto a conversa está dentro da meta de perguntas.
const BLOCOS = [
  { id: "objetivo", essencial: true, falta: (e) => !e.objetivoChave },
  { id: "oferta", essencial: true, falta: (e, ctx) => !e.produto || !ticketConhecido(e, ctx) },
  { id: "clientes", essencial: true, falta: (e) => !e.publico || (PRESENCIAL(e) && !e.regiao) },
  { id: "origemLeads", essencial: true, falta: (e) => !e.origemLeads },
  { id: "reunioes", essencial: true, falta: (e) => ["reunioes", "prospeccao", "completa", "leads"].includes(e.objetivoChave) && !e.quemReunioes },
  { id: "compra", essencial: false, falta: (e) => e.objetivoChave === "vendas" && !e.comoCompra },
  { id: "equipe", essencial: false, falta: (e) => !e.origemProfissionais },
  { id: "exigencias", essencial: false, falta: (e) => e.exigencias == null },
  { id: "orcamento", essencial: true, falta: (e) => e.orcamento == null },
  { id: "inicio", essencial: false, falta: (e) => !e.inicio },
];

// Meta de 4 a 6 perguntas; teto absoluto de 10 contando a confirmação.
export const LIMITE_PERGUNTAS = 10;
const META_PERGUNTAS = 6;

function proximoBloco(e, ctx, feitas) {
  for (const b of BLOCOS) {
    if (!b.falta(e, ctx) || e._pulados?.[b.id]) continue;
    if (b.essencial || feitas < META_PERGUNTAS) return b.id;
  }
  return null;
}

// Tudo que ainda falta (inclusive opcional) recebe o padrão seguro.
function completarComPadroes(e, ctx) {
  let r = e;
  for (const b of BLOCOS) if (b.falta(r, ctx) && !r._pulados?.[b.id]) r = decidirSozinho({ ...r, ...recomendar(b.id, r, ctx) }, ctx);
  return r;
}

// ---------------------------------------------------------------------------
// Perguntas e reações.

function perguntar(campo, e, ctx) {
  const obj = OBJETIVOS[e.objetivoChave];
  switch (campo) {
    case "objetivo":
      return { texto: "O que você deseja alcançar com essa campanha?", chips: ["Fechar vendas", "Agendar reuniões", "Gerar leads", "Visitas presenciais"] };
    case "oferta": {
      if (!e.produto)
        return { texto: "O que você quer vender nessa campanha e qual é o valor médio de uma venda?", chips: [...ctx.produtos.slice(0, 3).map((p) => p.nome), "Todos"] };
      return { texto: `Qual é o valor médio de uma venda${e.produto ? ` de ${e.produto}` : ""}?`, chips: ["R$ 500", "R$ 2.000", "R$ 10.000"] };
    }
    case "clientes":
      if (e.publico && PRESENCIAL(e)) return { texto: "Em quais cidades ou regiões os profissionais vão atuar?", chips: [ctx.emp.regiao].filter(Boolean) };
      return { texto: "Quem são os clientes que você quer alcançar e em quais regiões?", chips: [] };
    case "origemLeads":
      return { texto: "Você já tem contatos para trabalhar ou os profissionais precisam encontrar clientes novos?",
        chips: ["Tenho contatos", "Preciso de clientes novos", "Os dois"] };
    case "reunioes":
      return { texto: "Quem vai conduzir as reuniões agendadas: você ou seu time, ou um closer da RYCS?", chips: ["Eu ou meu time", "Closer da RYCS"] };
    case "compra":
      return { texto: "Como o cliente fecha a compra: pelo site, com o seu time ou direto com o profissional?", chips: ["Pelo site", "Com meu time", "Direto com o profissional"] };
    case "equipe":
      return { texto: "Você quer usar seu próprio time, profissionais da RYCS ou os dois?", chips: ["Meu time", "Profissionais da RYCS", "Os dois"] };
    case "exigencias":
      return { texto: `Tem alguma exigência para os profissionais ou para o trabalho? Por exemplo: ${obj?.usaVisitasPorDia ? "experiência ou horário" : "presencial, experiência ou horário"}.`,
        chips: ["Não, pode seguir", obj?.usaVisitasPorDia ? "Com experiência" : "Presencial", "Com experiência"].filter((v, i, a) => a.indexOf(v) === i) };
    case "orcamento":
      return { texto: "Quanto você deseja investir nessa campanha? Se preferir, eu recomendo um valor.", chips: ["Recomende um valor", "R$ 2.000", "R$ 5.000", "R$ 10.000"] };
    case "inicio":
      return { texto: "Quando você quer começar? Existe uma data limite?", chips: ["Começar agora", "Semana que vem", "Próximo mês"] };
    default:
      return { texto: "", chips: [] };
  }
}

function pedirDeNovo(campo, e, ctx) {
  const q = perguntar(campo, e, ctx);
  const dica = {
    objetivo: "Pode ser fechar vendas, agendar reuniões, gerar leads, visitas ou reativar clientes.",
    oferta: "Diga o valor médio de uma venda, por exemplo \"R$ 3.000\".",
    origemLeads: "Me diz se você já tem uma lista de contatos ou se precisa de clientes novos.",
    reunioes: "Você ou seu time, ou um closer da RYCS?",
    orcamento: "Diga um valor, ou \"recomende um valor\".",
    inicio: "Pode ser \"agora\", uma data ou \"semana que vem\".",
  }[campo];
  return { texto: `Não entendi bem. ${dica || q.texto}`, chips: q.chips };
}

function reagir(patch, e, ctx, recomendados) {
  const frases = [];
  if (patch.objetivoChave) {
    const obj = OBJETIVOS[e.objetivoChave];
    frases.push(`${rotuloObjetivo(e.objetivoChave)}: vou usar ${obj?.funcao?.toUpperCase() || "um profissional"}.`);
  }
  if (patch.ticket) frases.push(`Venda média de ${dinheiro(e.ticket)}.`);
  if (patch.origemLeads) frases.push(e._semBase ? "Você ainda não tem contatos importados, então os profissionais também vão buscar clientes novos." : `Certo, ${ORIGEM_ROTULO[e.origemLeads]}.`);
  if (patch.regiao && patch.publico) frases.push(sem(e.publico).includes(sem(e.regiao)) ? `Clientes: ${e.publico}.` : `Clientes: ${e.publico}, em ${e.regiao}.`);
  if (patch.orcamento != null) frases.push(e.orcamento > 0 ? `Investimento de ${dinheiro(e.orcamento)}.` : "Eu recomendo o investimento pelo seu ticket.");
  for (const c of recomendados) {
    if (c === "orcamento" || c === "inicio" || c === "exigencias") continue;
    const v = { objetivo: rotuloObjetivo(e.objetivoChave).toLowerCase(), origemLeads: ORIGEM_ROTULO[e.origemLeads], clientes: e.regiao, reunioes: "reuniões com seu time" }[c];
    if (v) frases.push(`Vou seguir com ${v}; dá para mudar antes de publicar.`);
  }
  return frases.join(" ");
}

// ---------------------------------------------------------------------------
// Replay da conversa inteira, com o contador de perguntas.

const CAMPOS_ESTADO = ["objetivoChave", "produto", "ticket", "publico", "regiao", "origemLeads", "modeloTrabalho", "orcamento", "canais",
  "nivelExperiencia", "origemProfissionais", "titulo", "quemReunioes", "comoCompra", "exigencias", "inicio", "dataFim"];

// Frases fixas da conversa (sem dado da empresa), gravadas uma vez na voz.
export function frasesFixasConversa() {
  const ctx = { emp: {}, produtos: [], anteriores: [], time: [], totalLeads: 0 };
  const textos = BLOCOS.flatMap((b) => [perguntar(b.id, {}, ctx).texto, pedirDeNovo(b.id, {}, ctx).texto]);
  textos.push("Sua campanha está pronta. Confira o resumo. Posso publicar com essas configurações?", "Publicando sua campanha.", "Sua campanha foi publicada com sucesso!");
  return [...new Set(textos.flatMap((t) => segmentosDeFala(t)).filter((f) => f && !/R\$/.test(f)))];
}

// Como a frase é lida conforme a pergunta em aberto.
function modoLeitura(pendente, e) {
  if (pendente === "oferta") return e.produto ? "ticket" : "produto";
  if (pendente === "clientes") return e.publico ? "regiao" : "publico";
  if (pendente === "exigencias") return "modeloTrabalho";
  return pendente;
}

export function conduzir({ mensagens = [], ctx }) {
  let estado = decidirSozinho({}, ctx);
  // A abertura já é a primeira pergunta.
  let feitas = 1;
  let pendente = proximoBloco(estado, ctx, feitas);
  const tentativas = {};
  let ultimo = { patch: {}, recomendados: [], naoEntendeu: false, ajuste: false };
  let limiteAtingido = false;

  for (const texto of mensagens) {
    const ajuste = pendente == null;
    const n = sem(texto);
    const patch = interpretar(texto, modoLeitura(pendente, estado), estado, ctx);
    const tk = lerTicket(texto, n, pendente);
    if (tk) patch.ticket = tk;
    const quem = lerQuemReunioes(n, pendente);
    if (quem && (pendente === "reunioes" || ajuste)) patch.quemReunioes = quem;
    const compra = lerComoCompra(texto, n, pendente);
    if (compra) patch.comoCompra = compra;
    const exig = lerExigencias(texto, n, pendente);
    if (exig != null) patch.exigencias = exig;
    Object.assign(patch, lerPeriodo(n, pendente));
    // Depois do resumo, uma data sozinha ("semana que vem") ajusta o início.
    if (ajuste && !patch.inicio) { const d = lerData(n); if (d) patch.inicio = d.tipo === "imediato" ? "imediato" : d.data; }
    if (pendente === "orcamento" && /\brecomend\w*\b/.test(n)) patch.orcamento = 0;

    estado = { ...estado, ...patch };
    if (patch.publico) delete estado._publicoDoCadastro;
    const recomendados = [];
    let naoEntendeu = false;
    const campoPerguntado = pendente;

    if (pendente && BLOCOS.find((b) => b.id === pendente).falta(decidirSozinho(estado, ctx), ctx)) {
      const saudacao = SAUDACAO.test(n) && !Object.keys(patch).length;
      if (!saudacao) tentativas[pendente] = (tentativas[pendente] || 0) + 1;
      if (saudacao) { /* só repete a pergunta */ } else if (NAO_SEI.test(n) || tentativas[pendente] >= MAX_TENTATIVAS || (pendente === "exigencias" && SEM_EXIGENCIA.test(n))) {
        Object.assign(estado, recomendar(pendente, estado, ctx));
        recomendados.push(pendente);
        // Sem padrão seguro (ex.: valor da venda): não insiste mais.
        if (BLOCOS.find((b) => b.id === pendente).falta(decidirSozinho(estado, ctx), ctx)) estado._pulados = { ...estado._pulados, [pendente]: true };
      } else if (!Object.keys(patch).length) naoEntendeu = true;
    }
    estado = decidirSozinho(estado, ctx);
    pendente = ajuste ? null : proximoBloco(estado, ctx, feitas);
    // Teto absoluto: a próxima fala precisa ser a confirmação.
    if (pendente && feitas >= LIMITE_PERGUNTAS - 1) {
      estado = completarComPadroes(estado, ctx);
      pendente = null;
      limiteAtingido = true;
    }
    if (pendente) feitas += 1;
    else if (!ajuste) feitas += 1;
    const querMudar = ajuste && !Object.keys(patch).length && /\b(mudar|alterar|trocar|ajustar)( algo| uma coisa)?$/.test(n);
    ultimo = { patch, recomendados, naoEntendeu, ajuste, querMudar, campoPerguntado };
  }

  // Sem nenhuma mensagem: a pergunta de abertura.
  const pronto = pendente == null;
  if (pronto) estado = completarComPadroes(estado, ctx);

  let mensagem, chips;
  if (ultimo.naoEntendeu && !pronto) {
    ({ texto: mensagem, chips } = pedirDeNovo(ultimo.campoPerguntado, estado, ctx));
  } else if (pronto && ultimo.querMudar) {
    mensagem = "O que você quer mudar? Pode ser o objetivo, o público, a região, a origem dos contatos, o investimento ou a data de início.";
    chips = [];
  } else if (pronto) {
    const reacao = ultimo.ajuste ? (Object.keys(ultimo.patch).length ? "Feito." : "Não entendi a mudança. Diga, por exemplo, \"muda a região para Campinas\".") : reagir(ultimo.patch, estado, ctx, ultimo.recomendados);
    mensagem = [reacao, "Sua campanha está pronta. Confira o resumo. Posso publicar com essas configurações?"].filter(Boolean).join(" ");
    chips = ["Pode publicar", "Mudar algo"];
  } else {
    const q = perguntar(pendente, estado, ctx);
    mensagem = [reagir(ultimo.patch, estado, ctx, ultimo.recomendados), q.texto].filter(Boolean).join(" ");
    chips = q.chips;
  }

  const campanha = {};
  for (const k of CAMPOS_ESTADO) if (estado[k] != null) campanha[k] = estado[k];

  return {
    mensagem,
    chips: chips.slice(0, 4),
    campanha,
    pendentes: BLOCOS.filter((b) => b.falta(estado, ctx)).map((b) => b.id),
    pronto,
    perguntasFeitas: Math.min(feitas, LIMITE_PERGUNTAS),
    limitePerguntas: LIMITE_PERGUNTAS,
    limiteAtingido,
  };
}
