import { Router } from "express";
import { createHash } from "crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import db from "../db.js";
import { paraFala, frasesFixas } from "../../shared/jarvas.js";
import { montarCampanha, OBJETIVOS } from "../../shared/objetivosCampanha.js";
import { ACOES } from "../../shared/acoes.js";
import { FUNCOES } from "../../shared/funcoes.js";
import { capacidadeOperacional, investimentoRecomendado } from "../../shared/otimizacaoVerba.js";
import { conduzir, frasesFixasConversa, PEDIDO_PUBLICACAO } from "../services/ricoConversa.js";
import { diagnosticoCampanha } from "../../shared/campaignEngine.js";
import { gerarICPDeterministico } from "../services/campanhaAssistida.js";

// Voz do Rico (ElevenLabs).
//
// A chave fica só aqui (ELEVENLABS_API_KEY); a tela manda o texto e recebe o
// áudio. Sem chave, ou se o ElevenLabs falhar, a resposta diz `fallback` e a
// tela mostra a frase só na legenda: a conversa nunca trava por causa da voz.
//
// Economia de créditos (o ElevenLabs cobra por caractere):
// - a tela pede o áudio frase por frase (shared/jarvas.js, segmentosDeFala),
//   então as perguntas fixas são reaproveitadas em qualquer conversa;
// - cada frase gerada é gravada em disco, no volume da Railway: gerou uma
//   vez, nunca mais paga, nem depois de um deploy;
// - as frases fixas (frasesFixas, ~1.250 caracteres) são gravadas uma única vez
//   na subida do servidor, se ainda não estiverem no disco;
// - duas pessoas pedindo a mesma frase ao mesmo tempo geram um áudio só;
// - teto mensal de caracteres para a conta toda e teto diário por empresa.
//   Passou do teto, as frases já gravadas continuam tocando; a frase nova
//   aparece só na legenda (a tela nunca usa a voz robótica do navegador).
//
// Variáveis: ELEVENLABS_API_KEY; ELEVENLABS_VOICE_ID (sem ela, usa a primeira
// voz masculina em português da conta, ou uma voz padrão masculina);
// ELEVENLABS_MODELO (padrão eleven_multilingual_v2, a mais natural);
// JARVAS_VOZ_LIMITE_MES (caracteres por mês, padrão 25000);
// JARVAS_VOZ_LIMITE_DIA (caracteres por empresa por dia, padrão 3000);
// JARVAS_VOZ_DIR (pasta das gravações; padrão: voz-jarvas ao lado dos arquivos).

const router = Router();

const BASE = (process.env.NODE_ENV === "test" && process.env.ELEVENLABS_BASE_URL) || "https://api.elevenlabs.io";
const MODELO = process.env.ELEVENLABS_MODELO || "eleven_multilingual_v2";
const FORMATO = "mp3_44100_128";
// Voz padrão masculina e multilíngue ("Adam", da biblioteca padrão).
const VOZ_PADRAO = "pNInz6obpgDQGcFmaJgB";
const LIMITE_MES = Number(process.env.JARVAS_VOZ_LIMITE_MES) || 25000;
const LIMITE_DIA = Number(process.env.JARVAS_VOZ_LIMITE_DIA) || 3000;
const MAX_TEXTO = 700;
const MAX_MEMORIA = 300;

const PASTA = process.env.JARVAS_VOZ_DIR || join(
  process.env.ARQUIVOS_DIR || join(dirname(process.env.DB_PATH || join(dirname(fileURLToPath(import.meta.url)), "..", "data.db")), "arquivos"),
  "voz-jarvas",
);

const vozDisponivel = () => !!process.env.ELEVENLABS_API_KEY;

let vozEscolhida = null;
async function vozId() {
  if (process.env.ELEVENLABS_VOICE_ID) return process.env.ELEVENLABS_VOICE_ID;
  if (vozEscolhida) return vozEscolhida;
  try {
    const r = await fetch(`${BASE}/v1/voices`, { headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY }, signal: AbortSignal.timeout(8000) });
    const { voices = [] } = r.ok ? await r.json() : {};
    // O Rico é masculino: primeiro voz masculina em português, depois
    // qualquer voz masculina da conta.
    const pt = (v) => /portugu|brazil|brasil|pt-br/i.test(JSON.stringify(v.labels || {}) + (v.name || ""));
    const masculina = (v) => /\bmale\b|masculin/i.test(v.labels?.gender || "");
    const escolhida = voices.find((v) => pt(v) && masculina(v)) || voices.find((v) => masculina(v) && v.category !== "premade");
    vozEscolhida = escolhida?.voice_id || VOZ_PADRAO;
  } catch {
    vozEscolhida = VOZ_PADRAO;
  }
  return vozEscolhida;
}

// ---- gravações -------------------------------------------------------------

const memoria = new Map(); // chave → Buffer (LRU: Map mantém a ordem)
const gerando = new Map(); // chave → Promise<Buffer>

const arquivoDe = (chave) => join(PASTA, `${chave}.mp3`);

function lerGravacao(chave) {
  let audio = memoria.get(chave);
  if (!audio && existsSync(arquivoDe(chave))) {
    try { audio = readFileSync(arquivoDe(chave)); } catch { /* arquivo ilegível: gera de novo */ }
  }
  if (audio) {
    memoria.delete(chave);
    memoria.set(chave, audio);
    if (memoria.size > MAX_MEMORIA) memoria.delete(memoria.keys().next().value);
  }
  return audio || null;
}

function gravar(chave, audio) {
  memoria.set(chave, audio);
  try {
    mkdirSync(PASTA, { recursive: true });
    const tmp = `${arquivoDe(chave)}.tmp`;
    writeFileSync(tmp, audio);
    renameSync(tmp, arquivoDe(chave));
  } catch (e) {
    console.warn("[jarvas] não gravou o áudio no disco:", e.message);
  }
}

// ---- tetos de gasto ------------------------------------------------------------

const arquivoUso = () => join(PASTA, "uso.json");
const mesAtual = () => new Date().toISOString().slice(0, 7);

function usoDoMes() {
  try {
    const u = JSON.parse(readFileSync(arquivoUso(), "utf8"));
    if (u.mes === mesAtual()) return u;
  } catch { /* primeiro uso do mês */ }
  return { mes: mesAtual(), caracteres: 0 };
}

function somarUsoDoMes(caracteres) {
  const u = usoDoMes();
  u.caracteres += caracteres;
  try { mkdirSync(PASTA, { recursive: true }); writeFileSync(arquivoUso(), JSON.stringify(u)); } catch { /* segue sem persistir */ }
}

const usoDia = new Map(); // empresa → { dia, caracteres }
function cabeNoDia(dono, caracteres) {
  const dia = new Date().toISOString().slice(0, 10);
  const atual = usoDia.get(dono);
  const usado = atual?.dia === dia ? atual.caracteres : 0;
  return usado + caracteres <= LIMITE_DIA;
}
function somarUsoDoDia(dono, caracteres) {
  const dia = new Date().toISOString().slice(0, 10);
  const atual = usoDia.get(dono);
  usoDia.set(dono, { dia, caracteres: (atual?.dia === dia ? atual.caracteres : 0) + caracteres });
}

class SemCredito extends Error {}

// Áudio de uma frase: da gravação, se houver; senão gera (uma vez só).
async function audioDe(texto, dono) {
  const voz = await vozId();
  const chave = createHash("sha256").update(`${voz}|${MODELO}|${FORMATO}|${texto}`).digest("hex");
  const pronto = lerGravacao(chave);
  if (pronto) return { audio: pronto, gravado: true };
  if (gerando.has(chave)) return { audio: await gerando.get(chave), gravado: true };

  if (usoDoMes().caracteres + texto.length > LIMITE_MES) throw new SemCredito("Limite mensal de voz atingido.");
  if (dono && !cabeNoDia(dono, texto.length)) throw new SemCredito("Limite diário de voz atingido.");

  const p = (async () => {
    const r = await fetch(`${BASE}/v1/text-to-speech/${encodeURIComponent(voz)}?output_format=${FORMATO}`, {
      method: "POST",
      headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY, "Content-Type": "application/json", Accept: "audio/mpeg" },
      body: JSON.stringify({
        text: texto,
        model_id: MODELO,
        // Menos estabilidade e um pouco de estilo: entonação mais viva, de conversa.
        voice_settings: { stability: 0.4, similarity_boost: 0.8, style: 0.3, use_speaker_boost: true, speed: 1.0 },
      }),
      signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) throw new Error(`ElevenLabs recusou (HTTP ${r.status}): ${(await r.text()).slice(0, 200)}`);
    const audio = Buffer.from(await r.arrayBuffer());
    somarUsoDoMes(texto.length);
    if (dono) somarUsoDoDia(dono, texto.length);
    gravar(chave, audio);
    return audio;
  })();
  gerando.set(chave, p);
  try { return { audio: await p, gravado: false }; } finally { gerando.delete(chave); }
}

// Grava as frases fixas que ainda não estão no disco. Roda na subida do
// servidor; depois da primeira vez, não gasta nada.
export async function aquecerVozJarvas() {
  if (!vozDisponivel()) return;
  let novas = 0, prontas = 0;
  for (const frase of new Set([...frasesFixas(), ...frasesFixasConversa()])) {
    try {
      const r = await audioDe(paraFala(frase), null);
      if (r.gravado) prontas++; else novas++;
    } catch (e) {
      console.warn(`[jarvas] aquecimento parou: ${e.message}`);
      break;
    }
  }
  console.log(`[jarvas] voz: ${prontas} frases já gravadas, ${novas} novas · uso do mês ${usoDoMes().caracteres}/${LIMITE_MES} caracteres`);
}

// ---- rotas -------------------------------------------------------------------

router.get("/jarvas/voz", (req, res) => {
  // Disponível = há chave. O teto do mês vale frase a frase: as gravadas
  // continuam tocando mesmo com o teto atingido.
  res.json({ disponivel: vozDisponivel() });
});

router.post("/jarvas/voz", async (req, res) => {
  if (!["empresa", "admin"].includes(req.user.role)) return res.status(403).json({ error: "Apenas empresas" });
  const texto = paraFala(String(req.body?.texto || "")).slice(0, MAX_TEXTO);
  if (!texto) return res.status(400).json({ error: "Texto vazio." });
  if (!vozDisponivel()) return res.status(503).json({ error: "Voz humana não configurada.", fallback: true });

  try {
    const { audio, gravado } = await audioDe(texto, req.user.entityId || req.user.id);
    res.set({ "Content-Type": "audio/mpeg", "Cache-Control": "private, max-age=604800", "X-Voz-Gravada": gravado ? "1" : "0" });
    res.send(audio);
  } catch (e) {
    if (e instanceof SemCredito) return res.status(429).json({ error: e.message, fallback: true });
    console.warn("[jarvas]", e.message);
    res.status(502).json({ error: "A voz não respondeu agora.", fallback: true });
  }
});

// ---- conversa inteligente ---------------------------------------------------

// Contexto da empresa para o Rico: cadastro, produtos e as
// decisões das campanhas anteriores (viram recomendação, não pergunta).
function contextoEmpresa(companyId) {
  const emp = db.prepare(`
    SELECT nome, produto, ticket, icp, segmento, nicho, regiao, endereco, telefoneEmpresa
    FROM companies WHERE id = ?
  `).get(companyId) || {};

  const produtos = db.prepare(`
    SELECT titulo, dados FROM company_info_entries
    WHERE companyId = ? AND secao = 'produtos' AND status = 'salvo' LIMIT 12
  `).all(companyId).map((p) => {
    let preco = null;
    try { preco = JSON.parse(p.dados || "{}").preco || null; } catch { /* dados inválidos */ }
    return { nome: String(p.titulo || "").trim(), preco };
  }).filter((p) => p.nome);

  const anteriores = db.prepare(`
    SELECT objetivo, publico, regiao, modeloTrabalho, origemLeads, canais
    FROM campaigns WHERE companyId = ? AND status IN ('ativa', 'encerrada', 'pausada')
    ORDER BY criadoEm DESC LIMIT 5
  `).all(companyId).map((c) => {
    let canais = [];
    try { canais = JSON.parse(c.canais || "[]"); } catch { /* dados inválidos */ }
    return { ...c, canais };
  });

  // Time interno e base de contatos: só o que existe de verdade.
  let time = [];
  try {
    time = db.prepare("SELECT id, name, jobTitle FROM internal_team WHERE companyId = ? AND status = 'active' LIMIT 50").all(companyId);
  } catch { /* módulo de gestão não instalado nesta base */ }
  let totalLeads = 0;
  try { totalLeads = db.prepare("SELECT COUNT(*) n FROM leads WHERE companyId = ?").get(companyId)?.n || 0; } catch { /* sem tabela */ }

  return { emp, produtos, anteriores, time, totalLeads };
}

// Mapeia objetivoChave → objetivoUI (para a tela de seleção)
const OBJETIVO_UI_MAP = {
  vendas: "realizar_vendas", reunioes: "agendar_reunioes",
  leads: "encontrar_clientes", visitas: "visitas_comerciais",
  prospeccao: "encontrar_clientes", campo: "visitas_comerciais",
  reativacao: "reativar_clientes", completa: "personalizar",
};

// Canais padrão por modelo de trabalho
const CANAIS_PADRAO_MODELO = {
  remoto: ["whatsapp", "ligacao"],
  presencial: ["presencial"],
  hibrido: ["whatsapp", "ligacao", "presencial"],
};

const ROTULO_ORIGEM = { empresa: "Base de contatos da empresa", profissional: "Profissionais buscam clientes novos", ambos: "Base da empresa e clientes novos" };
const ROTULO_EQUIPE = { rycs: "profissionais da RYCS", interno: "seu time", ambos: "seu time e profissionais da RYCS" };
const ROTULO_MODELO = { remoto: "remoto", presencial: "presencial", hibrido: "híbrido" };
const dinheiroBR = (v) => `R$ ${Number(v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

// Monta a campanha completa, com todos os campos das etapas da criação
// manual, a partir das decisões da conversa e dos dados reais da empresa.
// Nada é inventado: produto, preço, time e contatos vêm do que existe.
function montarCampanhaIA(ai, ctx) {
  const emp = ctx.emp || {};
  const chave = ai.objetivoChave || "reunioes";
  const obj = OBJETIVOS[chave] || OBJETIVOS.reunioes;
  // O valor das ações sai do ticket informado na conversa (ou do cadastro).
  const ticket = Number(ai.ticket) > 0 ? Number(ai.ticket) : emp.ticket;
  const base = montarCampanha(chave, { ...emp, ticket, produto: ai.produto || emp.produto, icp: ai.publico || emp.icp, regiao: ai.regiao || emp.regiao }) || {};
  const tarefas = base.tarefas || {};

  const modeloTrabalho = ai.modeloTrabalho || (obj.usaVisitasPorDia ? "presencial" : "remoto");
  const isPresencial = modeloTrabalho === "presencial" || modeloTrabalho === "hibrido";
  const regiaoBruta = String(ai.regiao || "").toLowerCase();
  const nacional = !regiaoBruta || /brasil|todo|nacional|qualquer/i.test(regiaoBruta);
  const canaisValidos = ["whatsapp", "ligacao", "email", "linkedin", "instagram", "presencial", "outro"];
  const canaisIA = Array.isArray(ai.canais) ? ai.canais.filter((c) => canaisValidos.includes(c)) : [];
  const canais = canaisIA.length ? canaisIA : (CANAIS_PADRAO_MODELO[modeloTrabalho] || ["whatsapp", "ligacao"]);

  // Investimento: o informado, ou o recomendado pelos cálculos do sistema
  // para a meta padrão (profissionais × meta por profissional).
  const limitePorProfissional = base.limitePorProfissional || 10;
  const recomendado = investimentoRecomendado({ metaQuantidade: 2 * limitePorProfissional, tarefas });
  const orcamento = Number(ai.orcamento) > 0 ? Number(ai.orcamento) : (recomendado?.investimentoRecomendado || 0);
  const cap = capacidadeOperacional({ orcamento, tarefas });
  // Equipe recomendada: quantos profissionais a verba sustenta na meta.
  const vagas = cap?.jornadas ? Math.max(1, Math.min(10, Math.round(cap.jornadas / limitePorProfissional) || 1)) : 2;

  const origemProfissionais = ai.origemProfissionais || "rycs";
  const usaTime = origemProfissionais !== "rycs" && (ctx.time || []).length > 0;
  const funcao = obj.funcao;
  const nomeFuncao = FUNCOES[funcao]?.nome || String(funcao).toUpperCase();

  const telefone = String(emp.telefoneEmpresa || "").replace(/\D/g, "");
  const suporte = { canais: telefone ? ["chat", "whatsapp"] : ["chat"], ...(telefone ? { whatsappSuporte: telefone } : {}) };

  const icp = gerarICPDeterministico({ ...emp, produto: ai.produto || emp.produto, ticket: ticket || "" }, { publico: ai.publico, regiao: ai.regiao });
  const detalhes = [
    ai.quemReunioes === "empresa" ? "As reuniões agendadas são conduzidas pelo time da empresa." : ai.quemReunioes === "rycs" ? "As reuniões agendadas são conduzidas por um closer da RYCS." : "",
    ai.comoCompra ? `Fechamento: ${ai.comoCompra}.` : "",
    ai.exigencias ? `Exigências: ${ai.exigencias}.` : "",
  ].filter(Boolean).join(" ");
  const produto = ai.produto || base.produto || "";
  const descricao = `${obj.objetivoTexto}${produto ? ` para ${produto}` : ""}${ai.publico ? `, com foco em ${ai.publico}` : ""}${!nacional ? ` em ${ai.regiao}` : ""}. ${detalhes}`.trim();

  return {
    ...base,
    objetivoChave: chave,
    objetivoUI: OBJETIVO_UI_MAP[chave] || "",
    funcao,
    titulo: ai.titulo || base.titulo || obj.nome,
    descricao,
    produto,
    publico: ai.publico || base.publico || "",
    icpEstruturado: icp.estruturado,
    regiao: nacional ? (ai.regiao || "Todo o Brasil") : ai.regiao,
    estruturaComercial: "independente",
    modeloTrabalho,
    restricaoGeo: isPresencial ? "regioes" : "nenhuma",
    cidade: isPresencial ? (ai.cidade || "") : "",
    estado: isPresencial ? (ai.estado || "") : "",
    mercado: nacional ? "pais_todo" : "regioes_pais",
    origemLeads: ai.origemLeads || "profissional",
    fontesContatosSelecionadas: ai.origemLeads !== "profissional" && ctx.totalLeads > 0 ? ["meus-contatos"] : [],
    distribuicaoLeads: "automatica",
    canais,
    nivelExperiencia: ai.nivelExperiencia || "indiferente",
    origemProfissionais: usaTime ? origemProfissionais : "rycs",
    usaTimeInterno: usaTime,
    colaboradoresVinculados: usaTime ? ctx.time.map((m) => ({ id: m.id, nome: m.name, jobTitle: m.jobTitle, funcaoCampanha: nomeFuncao })) : [],
    processoAdmissao: "manual",
    visibilidade: "publica",
    vagas,
    orcamento,
    temComissao: false,
    remuneracaoCumulativa: true,
    tarefas,
    acoesAtivas: Object.keys(tarefas),
    aprovacaoPagamentos: "manual",
    requisitos: ai.exigencias || "",
    modalidadeTreinamento: "recomendado",
    conteudosTreinamento: ["ia"],
    validacaoTreinamento: "conclusao",
    treinamento: [
      { id: `mod-ia-1`, titulo: `${base.titulo || obj.nome} — visão geral`, conteudo: `Objetivo: ${obj.objetivoTexto}.\nProduto: ${produto || "conforme materiais da empresa"}.\nCliente ideal: ${ai.publico || "conforme briefing"}.\nRegião: ${ai.regiao || "Todo o Brasil"}.\n${detalhes}` },
      { id: `mod-ia-2`, titulo: "Abordagem e comprovação", conteudo: `Abordagem: apresente-se, confirme se fala com o decisor e mostre como ${produto || "a solução"} resolve a necessidade do cliente.\nComprovação: ${Object.keys(tarefas).map((k) => `${ACOES[k]?.nome || k}: ${ACOES[k]?.regra || ""}`).join(" ")}` },
    ],
    suporte,
    inicioCampanha: ai.inicio && ai.inicio !== "imediato" ? "programado" : "imediato",
    dataInicioCampanha: ai.inicio && ai.inicio !== "imediato" ? ai.inicio : "",
    definirEncerramento: !!ai.dataFim,
    dataEncerramentoCampanha: ai.dataFim || "",
    icpTipo: "", qualificacaoCriterios: [],
    reuniaoConfig: {}, alcance: "nacional", paisesAceitos: [],
    idiomasExigidos: [], disponibilidade: "flexivel",
    requisitosObrigatorios: ai.exigencias ? [ai.exigencias] : [], requisitosDesejaveis: [],
    limiteProf: 0, comissaoConfig: {},
    criadaPorIA: true,
  };
}

// As mesmas validações da criação manual (diagnosticoCampanha). Ficam de fora
// só as pendências opcionais da tela manual e as regras de cadastro e saldo,
// que a publicação já aplica (aprovação, recarga, plano).
const PENDENCIA_OPCIONAL = new Set(["descricao", "publico", "treinamento"]);
const FORA_DA_CAMPANHA = new Set(["empresa"]);

function pendenciasManuais(c) {
  const diag = diagnosticoCampanha(c, { statusCadastro: "aprovada", saldo: Number.MAX_SAFE_INTEGER, saldoReservado: 0 });
  return [...diag.bloqueios, ...diag.recomendacoes.filter((r) => !PENDENCIA_OPCIONAL.has(r.campo))]
    .filter((p) => !FORA_DA_CAMPANHA.has(p.campo));
}

// Monta a campanha com o que a conversa já tem; objetivo não informado fica
// vazio (não é decisão que a IA tome pelo empresário).
function campanhaParaValidar(ai, ctx) {
  const c = montarCampanhaIA(ai, ctx);
  if (!ai.objetivoChave) { c.objetivo = ""; c.objetivoUI = ""; }
  return c;
}

const impedimentos = (c) => pendenciasManuais(c).map((p) => p.msg);

function resumoCampanha(c) {
  const obj = OBJETIVOS[c.objetivoChave] || {};
  const cap = capacidadeOperacional({ orcamento: c.orcamento, tarefas: c.tarefas });
  const principal = ACOES[obj.principal]?.nome || "resultados";
  const ativas = Object.entries(c.tarefas || {}).filter(([, v]) => Number(v) > 0);
  const equipe = `${c.vagas || 1} ${FUNCOES[c.funcao]?.nome || c.funcao}${c.usaTimeInterno ? ` · ${ROTULO_EQUIPE[c.origemProfissionais]}` : " da RYCS"}`;
  const inicio = c.inicioCampanha === "programado" && c.dataInicioCampanha
    ? new Date(`${c.dataInicioCampanha}T12:00:00Z`).toLocaleDateString("pt-BR") : "Assim que publicar";
  return [
    ["Objetivo", obj.nome || c.objetivo],
    ["Produto", c.produto || "—"],
    ["Público", `${c.publico}${c.regiao && !String(c.publico).toLowerCase().includes(String(c.regiao).toLowerCase()) ? ` · ${c.regiao}` : ""}`],
    ["Contatos", ROTULO_ORIGEM[c.origemLeads] || "—"],
    ["Equipe", `${equipe} · ${ROTULO_MODELO[c.modeloTrabalho] || ""}`],
    ["Atividades", ativas.map(([k]) => ACOES[k]?.nome || k).join(", ") || "—"],
    ["Remuneração", ativas.map(([k, v]) => `${ACOES[k]?.nome || k}: ${dinheiroBR(v)}`).join(" · ") || "—"],
    ["Investimento", c.orcamento > 0 ? dinheiroBR(c.orcamento) : "—"],
    ["Projeção", cap?.jornadas ? `Até ${cap.jornadas} ${principal.toLowerCase()} com essa verba` : "—"],
    ["Início", inicio],
  ];
}

// Conversa guardada no servidor: o contador de perguntas e as respostas
// sobrevivem a recarregar a página ou trocar de aparelho.
db.exec(`CREATE TABLE IF NOT EXISTS jarvas_conversas (
  companyId TEXT PRIMARY KEY,
  mensagens TEXT NOT NULL DEFAULT '[]',
  atualizadoEm INTEGER NOT NULL
)`);
const lerConversa = (companyId) => {
  try { return JSON.parse(db.prepare("SELECT mensagens FROM jarvas_conversas WHERE companyId = ?").get(companyId)?.mensagens || "[]"); } catch { return []; }
};
const gravarConversa = (companyId, mensagens) => db.prepare(`INSERT INTO jarvas_conversas (companyId, mensagens, atualizadoEm) VALUES (?, ?, ?)
  ON CONFLICT(companyId) DO UPDATE SET mensagens = excluded.mensagens, atualizadoEm = excluded.atualizadoEm`).run(companyId, JSON.stringify(mensagens), Date.now());

function responderConversa(companyId, mensagens) {
  const ctx = contextoEmpresa(companyId);
  // O backend decide as perguntas: só campos obrigatórios pendentes.
  ctx.validar = (estado) => pendenciasManuais(campanhaParaValidar(estado, ctx)).map((p) => p.campo);
  const r = conduzir({ mensagens, ctx });
  if (!r.pronto) return { ...r, mensagens: mensagens.length };
  const campanha = campanhaParaValidar(r.campanha, ctx);
  const bloqueios = impedimentos(campanha);
  // Pendência que só o empresário resolve e não foi resolvida: guarda o
  // rascunho e diz o motivo, em vez de publicar.
  const mensagem = bloqueios.length
    ? r.mensagem.replace(PEDIDO_PUBLICACAO, `Ainda não dá para publicar: ${bloqueios.join("; ").toLowerCase()}. Posso salvar como rascunho para você completar depois?`)
    : r.mensagem;
  const chips = bloqueios.length ? ["Pode salvar", "Mudar algo"] : r.chips;
  return { ...r, mensagem, chips, campanha, resumo: resumoCampanha(campanha), impedimentos: bloqueios, mensagens: mensagens.length };
}

const MAX_MENSAGENS_CONVERSA = 200;

const empresaDaConversa = (req) => (req.user.role === "empresa" ? req.user.entityId : (req.body?.companyId || req.query?.companyId));

// Retoma a conversa em andamento (mesmo contador de perguntas).
router.get("/jarvas/conversa", (req, res) => {
  if (!["empresa", "admin"].includes(req.user.role)) return res.status(403).json({ error: "Apenas empresas" });
  const companyId = empresaDaConversa(req);
  if (!companyId) return res.status(400).json({ error: "companyId obrigatório" });
  const mensagens = lerConversa(companyId);
  if (!mensagens.length) return res.json({ mensagens: 0 });
  try { return res.json(responderConversa(companyId, mensagens)); } catch (err) {
    console.error("[jarvas/conversa]", err.message);
    return res.json({ mensagens: 0 });
  }
});

// Recomeçar ou encerrar depois de publicar: apaga só a conversa.
router.delete("/jarvas/conversa", (req, res) => {
  if (!["empresa", "admin"].includes(req.user.role)) return res.status(403).json({ error: "Apenas empresas" });
  const companyId = empresaDaConversa(req);
  if (companyId) db.prepare("DELETE FROM jarvas_conversas WHERE companyId = ?").run(companyId);
  res.json({ ok: true });
});

router.post("/jarvas/conversa", (req, res) => {
  if (!["empresa", "admin"].includes(req.user.role))
    return res.status(403).json({ error: "Apenas empresas" });
  const companyId = empresaDaConversa(req);
  if (!companyId) return res.status(400).json({ error: "companyId obrigatório" });

  const mensagem = String(req.body?.mensagem || "").trim().slice(0, 1000);
  if (!mensagem) return res.status(400).json({ error: "mensagem é obrigatória" });

  // A conversa é do servidor: o contador de perguntas não depende da tela.
  const mensagens = [...lerConversa(companyId), mensagem].slice(-MAX_MENSAGENS_CONVERSA);
  try {
    gravarConversa(companyId, mensagens);
    return res.json(responderConversa(companyId, mensagens));
  } catch (err) {
    console.error("[jarvas/conversa]", err.message);
    return res.status(500).json({ error: "Tive um problema agora. Pode repetir?" });
  }
});

export default router;
