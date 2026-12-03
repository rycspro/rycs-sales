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
import { OBJETIVO_OPCOES, rotuloObjetivo, numeroDe, dinheiro } from "../../shared/jarvas.js";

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
  if (/\b(tenho (uma )?(base|lista|contatos|leads|clientes|carteira|planilha)|minha base|nossa base|ja tenho (contatos|leads|clientes|base)|eu (forneco|passo|mando) (os )?(contatos|leads)|vou passar (os )?(contatos|leads)|base (de clientes|propria)|crm)\b/.test(n)) return "empresa";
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
  const t = limpar(bruto);
  return t.length >= 3 && t.length <= 120 ? capitalizar(t) : null;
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
// Decisões que o Rico assume sem perguntar.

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
  if (e.modeloTrabalho === "remoto" && !e.regiao) e.regiao = ctx.emp.regiao || "Todo o Brasil";
  if (!e.origemProfissionais) e.origemProfissionais = "rycs";
  const ant = ctx.anteriores[0];
  if (!e.canais && ant?.canais?.length && ant.modeloTrabalho === e.modeloTrabalho) e.canais = ant.canais;
  return e;
}

// Recomendação quando a pessoa não sabe ou não foi entendida duas vezes.
function recomendar(campo, estado, ctx) {
  const ant = ctx.anteriores[0] || {};
  switch (campo) {
    case "objetivo": return { objetivoChave: "reunioes" };
    case "produto": return { produto: ctx.produtos.map((p) => p.nome).join(", ") || ctx.emp.produto || "" };
    case "publico": return { publico: ctx.emp.segmento ? `Empresas do segmento ${ctx.emp.segmento}` : "A definir na revisão" };
    case "origemLeads": return { origemLeads: ant.origemLeads || (estado.objetivoChave === "vendas" ? "empresa" : "profissional") };
    case "modeloTrabalho": return { modeloTrabalho: ant.modeloTrabalho || "remoto" };
    case "regiao": return { regiao: ctx.emp.regiao || ant.regiao || "Todo o Brasil" };
    case "orcamento": return { orcamento: 0 };
    default: return {};
  }
}

const ORDEM = ["objetivo", "produto", "publico", "origemLeads", "modeloTrabalho", "regiao", "orcamento"];

function falta(campo, e, ctx) {
  switch (campo) {
    case "objetivo": return !e.objetivoChave;
    case "produto": return !e.produto && ctx.produtos.length > 1;
    case "publico": return !e.publico;
    case "origemLeads": return !e.origemLeads;
    case "modeloTrabalho": return !e.modeloTrabalho;
    case "regiao": return !e.regiao;
    case "orcamento": return e.orcamento == null;
    default: return false;
  }
}

const proximoCampo = (e, ctx) => ORDEM.find((c) => falta(c, e, ctx)) || null;

// ---------------------------------------------------------------------------
// Perguntas e reações.

function perguntar(campo, e, ctx) {
  const ant = ctx.anteriores[0] || {};
  switch (campo) {
    case "objetivo":
      return { texto: "O que você quer que aconteça nessa campanha?", chips: ["Fechar vendas", "Agendar reuniões", "Gerar leads", "Visitas presenciais"] };
    case "produto":
      return { texto: "Qual produto essa campanha vai vender?", chips: [...ctx.produtos.slice(0, 3).map((p) => p.nome), "Todos"] };
    case "publico":
      return { texto: "Para quem você vende? Me descreve o cliente ideal.", chips: [] };
    case "origemLeads":
      return { texto: "Você já tem contatos para trabalhar ou os profissionais precisam buscar clientes novos?",
        chips: ["Tenho contatos", "Preciso de clientes novos", "Os dois"] };
    case "modeloTrabalho": {
      const chips = ["Remoto", "Presencial", "Híbrido"];
      const i = chips.findIndex((c) => sem(c) === ant.modeloTrabalho);
      if (i > 0) chips.unshift(...chips.splice(i, 1));
      return { texto: "O trabalho vai ser remoto, por telefone e WhatsApp, ou presencial?", chips };
    }
    case "regiao":
      return { texto: "Em qual cidade ou região os profissionais vão atuar?",
        chips: [ctx.emp.regiao, ant.regiao, "Todo o Brasil"].filter((v, i, a) => v && a.indexOf(v) === i).slice(0, 3) };
    case "orcamento":
      return { texto: "Quanto você pensa em investir por mês? Se não souber, eu calculo pelo seu ticket.",
        chips: ["Ainda não sei", "R$ 2.000", "R$ 5.000", "R$ 10.000"] };
    default:
      return { texto: "", chips: [] };
  }
}

function pedirDeNovo(campo, e, ctx) {
  const q = perguntar(campo, e, ctx);
  const dica = {
    objetivo: "Pode ser fechar vendas, agendar reuniões, gerar leads, visitas ou reativar clientes.",
    origemLeads: "Me diz se você já tem uma lista de contatos ou se precisa de clientes novos.",
    modeloTrabalho: "Remoto, presencial ou os dois?",
    regiao: "Pode ser uma cidade, um estado ou todo o Brasil.",
    orcamento: "Diz um valor por mês, ou \"não sei\".",
  }[campo];
  return { texto: `Não entendi bem. ${dica || q.texto}`, chips: q.chips };
}

function reagir(patch, e, ctx, recomendados) {
  const frases = [];
  if (patch.objetivoChave) {
    const obj = OBJETIVOS[e.objetivoChave];
    frases.push(`${rotuloObjetivo(e.objetivoChave)}: vou usar ${obj?.funcao?.toUpperCase() || "um profissional"}.`);
  }
  if (patch.produto && !patch.objetivoChave) frases.push(`Produto: ${e.produto}.`);
  if (patch.origemLeads) frases.push(`Certo, ${ORIGEM_ROTULO[e.origemLeads]}.`);
  if (patch.modeloTrabalho) frases.push(`Trabalho ${MODELO_ROTULO[e.modeloTrabalho]}.`);
  if (patch.regiao && !patch.modeloTrabalho) frases.push(`Região: ${e.regiao}.`);
  if (patch.orcamento != null) frases.push(e.orcamento > 0 ? `${dinheiro(e.orcamento)} por mês.` : "Sem problema, calculo pelo ticket.");
  for (const c of recomendados) {
    if (c === "orcamento") { frases.push("Calculo o investimento pelo seu ticket."); continue; }
    if (c === "publico" && !ctx.emp.segmento) { frases.push("Deixo o cliente ideal para você definir na revisão."); continue; }
    const v = { objetivo: rotuloObjetivo(e.objetivoChave).toLowerCase(), origemLeads: ORIGEM_ROTULO[e.origemLeads], modeloTrabalho: MODELO_ROTULO[e.modeloTrabalho], regiao: e.regiao, publico: e.publico, produto: e.produto }[c];
    if (v) frases.push(`Recomendo ${v}; dá para mudar na revisão.`);
  }
  return frases.join(" ");
}

function fechamento(e) {
  const obj = OBJETIVOS[e.objetivoChave];
  const partes = [
    rotuloObjetivo(e.objetivoChave).toLowerCase(),
    obj?.funcao ? `com ${obj.funcao.toUpperCase()}` : "",
    MODELO_ROTULO[e.modeloTrabalho],
    e.regiao ? (sem(e.regiao) === "todo o brasil" ? "em todo o Brasil" : `em ${e.regiao}`) : "",
  ].filter(Boolean).join(", ");
  return `Pronto: campanha para ${partes}. Confere o resumo. Posso publicar?`;
}

// ---------------------------------------------------------------------------
// Replay da conversa inteira.

const CAMPOS_ESTADO = ["objetivoChave", "produto", "publico", "regiao", "origemLeads", "modeloTrabalho", "orcamento", "canais", "nivelExperiencia", "origemProfissionais", "titulo"];

export function conduzir({ mensagens = [], ctx }) {
  let estado = decidirSozinho({}, ctx);
  let pendente = proximoCampo(estado, ctx);
  const tentativas = {};
  let ultimo = { patch: {}, recomendados: [], naoEntendeu: false, ajuste: false };

  for (const texto of mensagens) {
    const ajuste = pendente == null;
    const anterior = estado;
    const patch = interpretar(texto, pendente, estado, ctx);
    estado = { ...estado, ...patch };
    if (patch.publico) delete estado._publicoDoCadastro;
    const recomendados = [];
    let naoEntendeu = false;

    if (pendente && falta(pendente, estado, ctx)) {
      const n = sem(texto);
      const saudacao = SAUDACAO.test(n) && !Object.keys(patch).length;
      if (!saudacao) tentativas[pendente] = (tentativas[pendente] || 0) + 1;
      if (saudacao) { /* só repete a pergunta */ } else if (NAO_SEI.test(n) || tentativas[pendente] >= MAX_TENTATIVAS) {
        Object.assign(estado, recomendar(pendente, estado, ctx));
        recomendados.push(pendente);
      } else if (!Object.keys(patch).length) naoEntendeu = true;
    }
    estado = decidirSozinho(estado, ctx);
    pendente = proximoCampo(estado, ctx);
    const querMudar = ajuste && !Object.keys(patch).length && /\b(mudar|alterar|trocar|ajustar)( algo| uma coisa)?$/.test(sem(texto));
    ultimo = { patch, recomendados, naoEntendeu, ajuste, querMudar, campoPerguntado: proximoCampo(anterior, ctx) };
  }

  const pronto = pendente == null;
  let mensagem, chips;
  if (ultimo.naoEntendeu) {
    ({ texto: mensagem, chips } = pedirDeNovo(ultimo.campoPerguntado, estado, ctx));
  } else if (pronto && ultimo.querMudar) {
    mensagem = "O que você quer mudar? Pode ser o objetivo, o público, a região, a origem dos leads, o modelo de trabalho ou o investimento.";
    chips = [];
  } else if (pronto) {
    const reacao = ultimo.ajuste ? (Object.keys(ultimo.patch).length ? "Feito." : "Não entendi a mudança. Diga, por exemplo, \"muda a região para Campinas\".") : reagir(ultimo.patch, estado, ctx, ultimo.recomendados);
    mensagem = [reacao, ultimo.ajuste && !Object.keys(ultimo.patch).length ? "" : fechamento(estado)].filter(Boolean).join(" ");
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
    pendentes: ORDEM.filter((c) => falta(c, estado, ctx)),
    pronto,
  };
}
