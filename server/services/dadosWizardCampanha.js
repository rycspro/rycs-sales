// Campos do assistente de campanha que não têm coluna própria (suporte, datas
// de início/encerramento, produtos, liberação de pagamentos, kit, rotina etc.).
// Antes eram descartados em silêncio pelo PATCH/POST e o autosave parecia não
// salvar a partir da etapa 7. Agora vão para `dadosWizard` (JSON) e voltam na
// leitura por baixo das colunas reais, que sempre têm prioridade.

import db from "../db.js";

// Nunca entram como dado livre: identidade, status e campos só de tela.
const IGNORADOS = new Set(["id", "companyId", "status", "criadoEm", "atualizadoEm", "dadosWizard", "uploadQueue", "candidaturas"]);
const LIMITE_BYTES = 512 * 1024;

let colunas = null;
const colunasCampanha = () => {
  if (!colunas) colunas = new Set(db.prepare("PRAGMA table_info(campaigns)").all().map((c) => c.name));
  return colunas;
};

// Chaves do corpo sem coluna própria. `tratadas` são as que a rota já grava.
export function extrairDadosWizard(corpo = {}, tratadas = []) {
  const ja = new Set(tratadas);
  const cols = colunasCampanha();
  const extras = {};
  for (const [k, v] of Object.entries(corpo || {})) {
    if (IGNORADOS.has(k) || ja.has(k) || cols.has(k) || v === undefined) continue;
    extras[k] = v;
  }
  return extras;
}

// JSON a gravar: o que já estava somado ao que chegou agora.
export function mesclarDadosWizard(atual, extras) {
  let base = {};
  try { base = JSON.parse(atual || "{}") || {}; } catch { base = {}; }
  const dados = { ...base, ...extras };
  let texto = JSON.stringify(dados);
  // Passou do limite: descarta só os campos maiores (o que chegou agora tem
  // prioridade), em vez de perder todo o resto em silêncio.
  if (texto.length > LIMITE_BYTES) {
    const porTamanho = Object.keys(dados)
      .map((k) => [k, JSON.stringify(dados[k])?.length || 0, k in extras])
      .sort((a, b) => (a[2] - b[2]) || (b[1] - a[1]));
    for (const [k] of porTamanho) {
      if (texto.length <= LIMITE_BYTES) break;
      delete dados[k];
      texto = JSON.stringify(dados);
    }
  }
  return texto.length > LIMITE_BYTES ? null : texto;
}

// `perguntas` traz o gabarito do teste: nunca volta pela leitura genérica (o
// profissional também lê campanhas). A empresa recebe o teste a partir do quiz.
export function lerDadosWizard(row = {}) {
  try {
    const d = JSON.parse(row.dadosWizard || "{}");
    if (!d || typeof d !== "object" || Array.isArray(d)) return {};
    const { perguntas: _gabarito, ...resto } = d;
    return resto;
  } catch { return {}; }
}

// Teste de conhecimento montado no assistente vira o quiz que o profissional
// responde (coluna `quiz` + nota mínima).
export function quizDoWizard(corpo = {}) {
  const sets = {};
  if (Array.isArray(corpo.perguntas)) {
    sets.quiz = JSON.stringify(corpo.perguntas
      .filter((p) => p && String(p.pergunta || "").trim() && Array.isArray(p.opcoes))
      .map((p) => ({ pergunta: String(p.pergunta).trim(), opcoes: p.opcoes.map((o) => String(o ?? "")), correta: Number(p.correta) || 0 })));
  }
  if (corpo.notaMinima != null && Number(corpo.notaMinima) > 0) sets.notaMinimaQuiz = Math.min(100, Math.round(Number(corpo.notaMinima)));
  return sets;
}
