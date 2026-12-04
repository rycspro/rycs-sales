// Equipe de uma operação comercial (várias funções com o mesmo operacaoId).
//
// Cada função continua sendo uma campanha com candidaturas próprias; aqui se
// calcula o que é da operação inteira: quem está em cada função (profissionais
// aprovados e equipe interna da empresa), vagas, status da equipe, e as
// dependências entre funções definidas pelos vínculos de transferência
// (origem → destino). Nenhuma campanha é criada aqui.

import db from "../db.js";
import { FUNCOES } from "../../shared/funcoes.js";

const contar = (sql, ...args) => { try { return db.prepare(sql).get(...args)?.n || 0; } catch { return 0; } };

export const ehMembroDeOperacao = (c) => !!c && c.estruturaComercial === "operacao" && !!c.operacaoId && !!c.funcao;

export function membrosDaOperacao(operacaoId) {
  return db.prepare(`SELECT * FROM campaigns WHERE operacaoId = ? AND estruturaComercial = 'operacao'
    AND COALESCE(funcao, '') <> '' AND status IN ('ativa', 'pausada', 'encerrada') ORDER BY ordemOperacao, criadoEm`).all(operacaoId);
}

export function vinculosEntre(ids = []) {
  if (!ids.length) return [];
  const ph = ids.map(() => "?").join(",");
  return db.prepare(`SELECT DISTINCT campanhaOrigemId, campanhaDestinoId FROM vinculos_campanhas
    WHERE campanhaOrigemId IN (${ph}) AND campanhaDestinoId IN (${ph})`).all(...ids, ...ids);
}

// Equipe interna da empresa conta como integrante quando a função aceita
// profissionais da própria empresa e há alguém ativo no Meu time com o cargo.
export function internosDaFuncao(c) {
  if (!["interno", "ambos"].includes(c.origemProfissionais)) return 0;
  const nome = String(FUNCOES[c.funcao]?.nome || c.funcao).toLowerCase();
  return contar("SELECT COUNT(*) n FROM internal_team WHERE companyId = ? AND status = 'active' AND LOWER(COALESCE(jobTitle, '')) LIKE ?", c.companyId, `%${nome}%`);
}

function resumoFuncao(c) {
  const aprovados = contar("SELECT COUNT(*) n FROM campaign_applications WHERE campaignId = ? AND status = 'aprovado'", c.id);
  const pendentes = contar("SELECT COUNT(*) n FROM campaign_applications WHERE campaignId = ? AND status = 'pendente'", c.id);
  const sairam = contar("SELECT COUNT(*) n FROM campaign_applications WHERE campaignId = ? AND status = 'removido'", c.id);
  const internos = internosDaFuncao(c);
  const vagas = Math.max(0, Number(c.vagas) || 0);
  const soInterno = c.origemProfissionais === "interno";
  return {
    campaignId: c.id, funcao: c.funcao, status: c.status, titulo: c.titulo, vagas, aprovados, pendentes, internos, sairam, soInterno,
    ocupada: aprovados + internos > 0,
    vagasDisponiveis: soInterno ? 0 : Math.max(0, vagas - aprovados),
  };
}

export const funcaoOcupada = (c) => resumoFuncao(c).ocupada;

// Status da equipe inteira (mostrado no card e na página da campanha).
export function statusDaEquipe(funcoes) {
  if (funcoes.some((f) => f.sairam > 0 && f.aprovados + f.internos < Math.max(1, f.vagas))) return "aguardando_substituicao";
  if (funcoes.some((f) => !f.ocupada)) return "em_formacao";
  if (funcoes.every((f) => f.soInterno || f.aprovados >= Math.max(1, f.vagas) || f.internos > 0)) {
    return funcoes.some((f) => contar("SELECT COUNT(*) n FROM submissions WHERE campaignId = ?", f.campaignId) > 0) ? "em_andamento" : "completa";
  }
  return "em_andamento";
}

export function equipeDaOperacao(operacaoId) {
  const membros = membrosDaOperacao(operacaoId);
  const funcoes = membros.map(resumoFuncao);
  const vinculos = vinculosEntre(membros.map((m) => m.id));
  return { operacaoId, funcoes, vinculos, status: statusDaEquipe(funcoes) };
}

// Funções que recebem oportunidades desta (destino) e que a alimentam (origem).
const destinosDe = (campaignId) => db.prepare("SELECT DISTINCT campanhaDestinoId id FROM vinculos_campanhas WHERE campanhaOrigemId = ?").all(campaignId).map((r) => r.id);
const origensDe = (campaignId) => db.prepare("SELECT DISTINCT campanhaOrigemId id FROM vinculos_campanhas WHERE campanhaDestinoId = ?").all(campaignId).map((r) => r.id);
const campanha = (id) => db.prepare("SELECT * FROM campaigns WHERE id = ?").get(id);
const nomeFuncao = (c) => FUNCOES[c?.funcao]?.nome || String(c?.funcao || "").toUpperCase();

// Agendar/transferir exige alguém disponível na função seguinte da jornada.
export function agendamentoLiberado(c) {
  if (!ehMembroDeOperacao(c)) return { ok: true };
  const destinos = destinosDe(c.id).map(campanha).filter((d) => d && ["ativa", "pausada"].includes(d.status));
  if (!destinos.length) return { ok: true };
  const livres = destinos.filter((d) => resumoFuncao(d).ocupada);
  if (livres.length) return { ok: true };
  const faltam = [...new Set(destinos.map(nomeFuncao))];
  return { ok: false, faltam, motivo: `Agendamentos ficam liberados quando a equipe tiver ${faltam.join(" ou ")} aprovado para receber as reuniões. Enquanto isso, você pode prospectar e qualificar leads.` };
}

// Disponibilidade operacional do profissional aprovado nesta função.
export function disponibilidadeDoProfissional(c, sellerId) {
  if (!ehMembroDeOperacao(c)) return null;
  const minhasTarefas = contar("SELECT COUNT(*) n FROM submissions WHERE campaignId = ? AND sellerId = ? AND status NOT IN ('liberado','recusado','reprovado','cancelado')", c.id, sellerId);
  if (minhasTarefas > 0) return { status: "em_andamento", mensagem: "Você tem atividades em andamento." };
  const origens = origensDe(c.id).map(campanha).filter((o) => o && ["ativa", "pausada"].includes(o.status));
  const fontePropria = !!c.aceitaLeadProprio;
  if (origens.length && !fontePropria) {
    const meusLeads = contar("SELECT COUNT(*) n FROM leads WHERE campaignId = ? AND sellerId = ?", c.id, sellerId);
    if (meusLeads > 0) return { status: "disponivel", mensagem: "Você tem oportunidades para trabalhar." };
    const semEquipe = origens.filter((o) => !resumoFuncao(o).ocupada);
    if (semEquipe.length) {
      const faltam = [...new Set(semEquipe.map(nomeFuncao))];
      return { status: "aguardando_formacao", faltam, mensagem: `Suas atividades começam quando a equipe tiver ${faltam.join(" e ")}: as oportunidades chegam dessa etapa.` };
    }
    return { status: "aguardando_oportunidades", mensagem: `Aguardando oportunidades de ${[...new Set(origens.map(nomeFuncao))].join(" e ")}. Você será avisado quando chegar a primeira.` };
  }
  const ag = agendamentoLiberado(c);
  if (!ag.ok) return { status: "disponivel", parcial: true, faltam: ag.faltam, mensagem: ag.motivo };
  return { status: "disponivel", mensagem: "Você já pode trabalhar nesta operação." };
}

// Funções da mesma operação em que o profissional já está (pendente/aprovado).
export function minhaFuncaoNaOperacao(operacaoId, sellerId) {
  return db.prepare(`SELECT c.id, c.funcao, a.status FROM campaign_applications a JOIN campaigns c ON c.id = a.campaignId
    WHERE c.operacaoId = ? AND a.sellerId = ? AND a.status IN ('pendente', 'aprovado')`).get(operacaoId, sellerId) || null;
}

// Depois de aprovar alguém numa função: avisa quem estava esperando por ela.
// Retorna [{ sellerId, titulo, corpo }] para quem chamar enviar a notificação.
export function avisosAoOcuparFuncao(c) {
  if (!ehMembroDeOperacao(c)) return [];
  const avisos = [];
  // Funções anteriores (ex.: SDR) passam a poder agendar.
  for (const id of origensDe(c.id)) {
    const o = campanha(id);
    if (!o || o.status !== "ativa") continue;
    for (const { sellerId } of db.prepare("SELECT sellerId FROM campaign_applications WHERE campaignId = ? AND status = 'aprovado'").all(id))
      avisos.push({ sellerId, titulo: "Agendamentos liberados", corpo: `A equipe de "${o.titulo}" agora tem ${nomeFuncao(c)}. Você já pode agendar reuniões.` });
  }
  // Funções seguintes (ex.: Closer) passam a receber oportunidades.
  for (const id of destinosDe(c.id)) {
    const d = campanha(id);
    if (!d || d.status !== "ativa") continue;
    for (const { sellerId } of db.prepare("SELECT sellerId FROM campaign_applications WHERE campaignId = ? AND status = 'aprovado'").all(id))
      avisos.push({ sellerId, titulo: "Sua equipe está formada", corpo: `A etapa de ${nomeFuncao(c)} de "${d.titulo}" foi preenchida. As oportunidades vão começar a chegar para você.` });
  }
  return avisos;
}
