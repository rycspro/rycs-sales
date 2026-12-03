import { Router } from "express";
import { createHash } from "crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import db from "../db.js";
import { paraFala, frasesFixas } from "../../shared/jarvas.js";
import { montarCampanha, ticketEmNumero, OBJETIVOS } from "../../shared/objetivosCampanha.js";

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
  for (const frase of frasesFixas()) {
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

function contextoEmpresa(companyId) {
  const emp = db.prepare(`
    SELECT nome, produto, ticket, icp, segmento, nicho, regiao, diferenciais, objecoes,
           processo, suporteWhatsapp, whatsapp, suporteEmail, emailEmpresa
    FROM companies WHERE id = ?
  `).get(companyId);
  if (!emp) return "Sem dados cadastrados.";

  const materiais = db.prepare(
    "SELECT categoria, nome FROM materiais WHERE companyId = ? AND ativo = 1 ORDER BY categoria LIMIT 15"
  ).all(companyId);

  const colaboradores = db.prepare(
    "SELECT nome, funcao FROM colaboradores WHERE companyId = ? AND status = 'ativo' LIMIT 8"
  ).all(companyId);

  const produtos = db.prepare(`
    SELECT titulo, dados FROM company_info_entries
    WHERE companyId = ? AND secao = 'produtos' AND status = 'salvo' LIMIT 8
  `).all(companyId);

  const campanhasRecentes = db.prepare(`
    SELECT titulo, objetivo, publico, regiao
    FROM campaigns WHERE companyId = ? AND status IN ('ativa', 'encerrada')
    ORDER BY criadoEm DESC LIMIT 2
  `).all(companyId);

  const linhas = [`Empresa: ${emp.nome || "—"}`];
  if (emp.produto) linhas.push(`Produto/serviço: ${emp.produto}`);
  if (emp.ticket) linhas.push(`Ticket médio: ${emp.ticket}`);
  if (emp.icp) linhas.push(`Cliente ideal: ${emp.icp}`);
  if (emp.segmento) linhas.push(`Segmento: ${emp.segmento}${emp.nicho ? ` / ${emp.nicho}` : ""}`);
  if (emp.regiao) linhas.push(`Região de atuação: ${emp.regiao}`);
  if (emp.processo) linhas.push(`Processo comercial: ${String(emp.processo).slice(0, 300)}`);
  if (emp.diferenciais) linhas.push(`Diferenciais: ${String(emp.diferenciais).slice(0, 200)}`);
  if (emp.objecoes) linhas.push(`Objeções comuns: ${String(emp.objecoes).slice(0, 200)}`);

  if (produtos.length > 0) {
    const lista = produtos.map((p) => {
      let preco = "";
      try { const d = JSON.parse(p.dados || "{}"); if (d.preco) preco = ` (R$ ${d.preco})`; } catch { /* noop */ }
      return `${p.titulo}${preco}`;
    }).join(", ");
    linhas.push(`\nProdutos/serviços cadastrados: ${lista}`);
  }

  if (materiais.length > 0) {
    const porCat = {};
    for (const m of materiais) {
      (porCat[m.categoria] = porCat[m.categoria] || []).push(m.nome);
    }
    linhas.push(`\nMateriais disponíveis: ${Object.entries(porCat).map(([c, ns]) => `${c}: ${ns.join(", ")}`).join(" | ")}`);
  }

  if (colaboradores.length > 0) {
    linhas.push(`\nTime interno: ${colaboradores.map((c) => `${c.nome}${c.funcao ? ` (${c.funcao})` : ""}`).join(", ")}`);
  }

  if (campanhasRecentes.length > 0) {
    linhas.push(`\nCampanhas anteriores: ${campanhasRecentes.map((c) => `"${c.titulo}" (${c.objetivo}, ${c.publico || "sem público"}, ${c.regiao || "sem região"})`).join("; ")}`);
  }

  return linhas.join("\n");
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

// Monta campanha completa a partir das decisões da IA + dados da empresa.
// montarCampanha() calcula tarefas/ticket; a IA decide o resto.
function montarCampanhaIA(ai, emp) {
  const chave = ai.objetivoChave || "reunioes";
  const base = montarCampanha(chave, emp) || {};

  const modeloTrabalho = ai.modeloTrabalho || "remoto";
  const isPresencial = modeloTrabalho === "presencial" || modeloTrabalho === "hibrido";

  // Inferir mercado a partir da região
  const regiaoBruta = String(ai.regiao || "").toLowerCase();
  const mercado = !regiaoBruta || /brasil|todo|nacional|qualquer/i.test(regiaoBruta)
    ? "pais_todo" : "regioes_pais";

  // restricaoGeo: presencial/híbrido precisa de localização
  const restricaoGeo = isPresencial ? "regioes" : "nenhuma";

  // Canais válidos
  const canaisValidos = ["whatsapp", "ligacao", "email", "linkedin", "instagram", "presencial", "outro"];
  const canaisIA = Array.isArray(ai.canais) ? ai.canais.filter((c) => canaisValidos.includes(c)) : [];
  const canais = canaisIA.length > 0 ? canaisIA : (CANAIS_PADRAO_MODELO[modeloTrabalho] || ["whatsapp", "ligacao"]);

  return {
    ...base,
    // Decisões da IA
    objetivoChave: chave,
    objetivoUI: ai.objetivoUI || OBJETIVO_UI_MAP[chave] || "",
    funcao: ai.funcao || base.funcao || "sdr",
    titulo: ai.titulo || base.titulo || "",
    descricao: ai.descricao || "",
    produto: ai.produto || base.produto || "",
    publico: ai.publico || base.publico || "",
    regiao: ai.regiao || base.regiao || "",
    estruturaComercial: ai.estruturaComercial || "independente",
    modeloTrabalho,
    restricaoGeo,
    mercado,
    origemLeads: ai.origemLeads || "profissional",
    distribuicaoLeads: "automatica",
    canais,
    nivelExperiencia: ai.nivelExperiencia || "indiferente",
    processoAdmissao: ai.processoAdmissao || "manual",
    visibilidade: "publica",
    orcamento: ai.orcamento != null && Number(ai.orcamento) > 0 ? Number(ai.orcamento) : 0,
    temComissao: false,
    remuneracaoCumulativa: true,
    acoesAtivas: Object.keys(base.tarefas || {}),
    // Defaults complementares
    icpTipo: "", icpEstruturado: {}, qualificacaoCriterios: [],
    reuniaoConfig: {}, alcance: "nacional", paisesAceitos: [],
    idiomasExigidos: [], disponibilidade: "flexivel",
    requisitosObrigatorios: [], requisitosDesejaveis: [],
    limiteProf: 0, comissaoConfig: {},
  };
}

const SYSTEM_CONVERSA = `Você é o Rico, especialista comercial da RYCS, plataforma de vendas por comissão.
Conduza uma conversa curta e direta para montar a campanha.

DADOS DA EMPRESA:
{contexto}

O QUE DESCOBRIR:
1. Objetivo (vender, agendar reuniões, gerar leads, visitas, prospecção, reativação)
2. Produto/serviço — confirme só se ambíguo (já está no cadastro)
3. Perfil do cliente ideal — confirme só se ambíguo (já está no ICP)
4. Se já tem contatos ou precisa que profissionais busquem (origemLeads)
5. Equipe própria ou profissionais da RYCS, e como trabalham (modeloTrabalho)
6. Investimento desejado ("não sei" → orcamento null)

REGRAS DA CONVERSA:
- Uma pergunta por vez, curta, natural, pronta para voz
- Se dado estiver no cadastro, não pergunte de novo
- Nunca pergunte: vagas, conversão, ROI, visitas/dia, remuneração por atividade
- Quando empresário não souber algo técnico, recomende você mesmo
- Português do Brasil, sem jargão comercial

DECISÕES AUTOMÁTICAS (derive das respostas, não pergunte):
funcao: vendas → "closer"; reunioes/leads/reativacao → "sdr"; prospeccao → "bdr"; visitas/campo → "pap"
estruturaComercial: use "independente" na maioria; "operacao" só se explicitamente precisar 2+ funções diferentes
processoAdmissao: "manual" (padrão); mude só se solicitado
nivelExperiencia: "indiferente" (padrão); mude só se solicitado
canais remoto: ["whatsapp","ligacao"]; presencial: ["presencial"]; hibrido: ["whatsapp","ligacao","presencial"]
  — adicione "email" para B2B; "linkedin" para tech/executivos; "instagram" para varejo/consumidor

MAPEAMENTO objetivoChave → objetivoUI:
vendas → realizar_vendas | reunioes → agendar_reunioes | leads → encontrar_clientes (bdr) ou qualificar (sdr)
visitas → visitas_comerciais | campo → visitas_comerciais | prospeccao → encontrar_clientes
reativacao → reativar_clientes | completa → personalizar

FORMATO DE RESPOSTA (JSON puro, sem markdown):
{
  "mensagem": "texto curto e natural",
  "chips": ["opção 1"],
  "campanha": {
    "objetivoChave": "vendas|reunioes|leads|visitas|prospeccao|campo|reativacao|completa|null",
    "objetivoUI": "realizar_vendas|agendar_reunioes|encontrar_clientes|qualificar|visitas_comerciais|reativar_clientes|personalizar|null",
    "funcao": "sdr|bdr|closer|pap|null",
    "titulo": "título curto ou null",
    "descricao": "uma frase do que o profissional vai fazer ou null",
    "produto": "produto/serviço ou null",
    "publico": "perfil do cliente ideal ou null",
    "regiao": "região de atuação ou null",
    "estruturaComercial": "independente|multiplos|operacao|null",
    "modeloTrabalho": "remoto|presencial|hibrido|null",
    "origemLeads": "empresa|profissional|ambos|null",
    "canais": ["whatsapp","ligacao"] ou null,
    "nivelExperiencia": "indiferente|junior|pleno|senior",
    "processoAdmissao": "manual|ia|automatico|convite",
    "orcamento": numero_ou_null
  },
  "pendentes": ["lista do que falta"],
  "pronto": false
}

REGRAS:
- Inclua TODOS os campos acumulados na campanha (null para desconhecidos)
- pronto=true quando tiver objetivoChave + (publico OU empresa tem ICP) + origemLeads + modeloTrabalho
- chips: até 4 strings simples; [] se não houver opções óbvias`;

router.post("/jarvas/conversa", async (req, res) => {
  if (!["empresa", "admin"].includes(req.user.role))
    return res.status(403).json({ error: "Apenas empresas" });

  if (!process.env.ANTHROPIC_API_KEY)
    return res.status(503).json({ error: "IA não configurada.", fallback: true });

  const companyId = req.user.role === "empresa" ? req.user.entityId : req.body.companyId;
  if (!companyId) return res.status(400).json({ error: "companyId obrigatório" });

  const { historico = [], mensagem = "" } = req.body;
  if (!mensagem) return res.status(400).json({ error: "mensagem é obrigatória" });

  // Carrega empresa para montarCampanhaIA (ticket, produto, icp, etc.)
  const emp = db.prepare(
    "SELECT nome, produto, ticket, icp, segmento, nicho, regiao FROM companies WHERE id = ?"
  ).get(companyId);

  const system = SYSTEM_CONVERSA.replace("{contexto}", contextoEmpresa(companyId));

  // Monta turns preservando alternância user/assistant (limite de 20)
  const turns = historico.slice(-20).filter((t) => t.role && t.content);
  const ultimo = turns[turns.length - 1];
  if (!ultimo || ultimo.role !== "user" || ultimo.content !== mensagem) {
    turns.push({ role: "user", content: mensagem });
  }

  try {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 0, timeout: 30000 });

    const r = await client.messages.create({
      model: "claude-sonnet-5",
      max_tokens: 650,
      system,
      messages: turns,
    });

    const texto = r.content.map((b) => b.text || "").join("").replace(/```json|```/g, "").trim();
    const inicio = texto.indexOf("{");
    const fim = texto.lastIndexOf("}");
    if (inicio < 0 || fim <= inicio) throw new Error("resposta sem JSON");
    const json = JSON.parse(texto.slice(inicio, fim + 1));

    const aiCampanha = json.campanha || {};
    const pronto = !!json.pronto;

    // Quando pronto, monta a campanha completa com todas as regras comerciais
    const campanha = pronto
      ? montarCampanhaIA(aiCampanha, emp)
      : {
          objetivoChave: aiCampanha.objetivoChave || null,
          objetivoUI: aiCampanha.objetivoUI || null,
          funcao: aiCampanha.funcao || null,
          titulo: aiCampanha.titulo || null,
          descricao: aiCampanha.descricao || null,
          produto: aiCampanha.produto || null,
          publico: aiCampanha.publico || null,
          regiao: aiCampanha.regiao || null,
          estruturaComercial: aiCampanha.estruturaComercial || null,
          modeloTrabalho: aiCampanha.modeloTrabalho || null,
          origemLeads: aiCampanha.origemLeads || null,
          canais: Array.isArray(aiCampanha.canais) ? aiCampanha.canais : null,
          nivelExperiencia: aiCampanha.nivelExperiencia || null,
          processoAdmissao: aiCampanha.processoAdmissao || null,
          orcamento: aiCampanha.orcamento != null ? Number(aiCampanha.orcamento) : null,
        };

    return res.json({
      mensagem: String(json.mensagem || "Pode continuar.").slice(0, 500),
      chips: Array.isArray(json.chips) ? json.chips.slice(0, 4).map(String) : [],
      campanha,
      pendentes: Array.isArray(json.pendentes) ? json.pendentes : [],
      pronto,
    });
  } catch (err) {
    console.error("[jarvas/conversa]", err.message);
    return res.status(502).json({ error: "A IA não respondeu agora. Tente de novo.", fallback: false });
  }
});

export default router;
