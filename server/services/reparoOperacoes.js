// Conserto das operações duplicadas por publicações antigas.
//
// Antes, publicar de novo uma operação podia criar outra campanha para uma
// função que já existia, publicar campanhas vinculadas sem reservar verba e
// acumular sufixos no título ("X — SDR — SDR"). Aqui, a cada subida:
//  1. campanhas de operação sem operacaoId são agrupadas pelo título base e
//     ganham uma operação comum;
//  2. dentro da operação, cada função fica com um único registro: o que tem
//     trabalho de profissionais (candidaturas, tarefas, reuniões) ou verba
//     reservada é mantido; a cópia sem trabalho é cancelada (não é apagada:
//     leads e histórico continuam nela) e a verba reservada dela é liberada;
//  3. o título de cada função volta a ser "<título base> — <FUNÇÃO>".
// Idempotente: depois de consertado, não encontra mais nada para fazer.

import db, { uid, agora } from "../db.js";
import { descricaoDaFuncao, tituloBaseOperacao, tituloFuncaoOperacao } from "../../shared/operacaoCampanha.js";
import { liberarVerbaCampanha, reservarVerbaCampanha, reservadoDaCampanha } from "./financeiro.js";
import { registrarEventoCampanha } from "./campaignEvents.js";

const contar = (sql, id) => { try { return db.prepare(sql).get(id)?.n || 0; } catch { return 0; } };
// Trabalho real de profissionais nesta campanha. Leads NÃO contam: a lista de
// leads é vinculada automaticamente a cada campanha criada, então a cópia
// duplicada também recebia leads e passava por "legítima".
const atividade = (id) =>
  contar("SELECT COUNT(*) n FROM campaign_applications WHERE campaignId = ?", id) +
  contar("SELECT COUNT(*) n FROM submissions WHERE campaignId = ?", id) +
  contar("SELECT COUNT(*) n FROM campaign_sellers WHERE campaignId = ?", id) +
  contar("SELECT COUNT(*) n FROM campaign_reunioes WHERE campaignId = ?", id) +
  contar("SELECT COUNT(*) n FROM closings WHERE campaignId = ?", id);
const leadsDa = (id) => contar("SELECT COUNT(*) n FROM leads WHERE campaignId = ?", id);

// Trabalho feito na cópia passa para a função mantida (nada é apagado).
// Tarefas levam o próprio dinheiro: reservas e pagamentos ficam presos à tarefa
// (submissionId), não à campanha.
const TABELAS_TRABALHO = ["submissions", "campaign_reunioes", "closings", "sales_opportunities", "remuneracoes", "comprovacao_atividades", "calendar_events"];
function moverTrabalho(deId, paraId) {
  const movidos = {};
  const mover = (nome, sql, ...args) => {
    try { const n = db.prepare(sql).run(...args).changes; if (n) movidos[nome] = n; }
    catch (e) { if (!/no such (table|column)/.test(e.message)) throw e; }
  };
  // Candidatura: só move se o profissional ainda não está na função mantida.
  mover("campaign_applications", `UPDATE campaign_applications SET campaignId = ? WHERE campaignId = ?
    AND sellerId NOT IN (SELECT sellerId FROM campaign_applications WHERE campaignId = ?)`, paraId, deId, paraId);
  for (const t of TABELAS_TRABALHO) mover(t, `UPDATE ${t} SET campaignId = ? WHERE campaignId = ?`, paraId, deId);
  // Leads trabalhados na cópia; os que a função mantida já tem ficam na cópia.
  mover("leads", `UPDATE leads SET campaignId = ? WHERE campaignId = ? AND NOT EXISTS (
    SELECT 1 FROM leads l2 WHERE l2.campaignId = ? AND ((COALESCE(l2.telefone,'') <> '' AND l2.telefone = leads.telefone)
      OR (COALESCE(l2.email,'') <> '' AND l2.email = leads.email)))`, paraId, deId, paraId);
  return movidos;
}

// Resultado da última execução (exposto em /api/health, só números).
let ultimo = null;
export const ultimoReparoOperacoes = () => ultimo;

// Funções repetidas que ainda estão no ar (deveria ser sempre 0).
export function contarFuncoesDuplicadas() {
  return db.prepare(`SELECT COUNT(*) n FROM (SELECT operacaoId, LOWER(TRIM(funcao)) f FROM campaigns
    WHERE estruturaComercial = 'operacao' AND COALESCE(operacaoId, '') <> '' AND COALESCE(funcao, '') <> ''
      AND status NOT IN ('cancelada') GROUP BY operacaoId, f HAVING COUNT(*) > 1)`).get().n;
}

export function repararOperacoesDuplicadas() {
  const resumo = { operacoesCriadas: 0, duplicadasCanceladas: 0, copiasMescladas: 0, titulosAjustados: 0, erros: [] };
  ultimo = resumo;
  const campanhas = db.prepare(`SELECT * FROM campaigns WHERE estruturaComercial = 'operacao' AND COALESCE(funcao, '') <> ''
    AND status NOT IN ('cancelada') ORDER BY criadoEm`).all();
  // Encerrada só entra quando é cópia de uma função que continua na operação.
  for (const c of campanhas) c.funcao = String(c.funcao).trim().toLowerCase();

  // 1) Sem operacaoId: agrupa por empresa + título base.
  const orfas = new Map();
  for (const c of campanhas) {
    if (c.operacaoId || c.status === "encerrada") continue;
    const chave = `${c.companyId}|${tituloBaseOperacao(c.titulo).toLowerCase()}`;
    if (!orfas.has(chave)) orfas.set(chave, []);
    orfas.get(chave).push(c);
  }
  for (const grupo of orfas.values()) {
    if (grupo.length < 2) continue;
    const id = uid();
    db.transaction(() => {
      db.prepare("INSERT INTO operacoes_comerciais (id, companyId, nome, descricao, criadoEm) VALUES (?,?,?,?,?)")
        .run(id, grupo[0].companyId, tituloBaseOperacao(grupo[0].titulo) || "Operação", "", agora());
      for (const c of grupo) { db.prepare("UPDATE campaigns SET operacaoId = ? WHERE id = ?").run(id, c.id); c.operacaoId = id; }
    })();
    resumo.operacoesCriadas++;
  }

  // 2) e 3) Por operação e função.
  const porOperacao = new Map();
  for (const c of campanhas) {
    if (!c.operacaoId) continue;
    if (!porOperacao.has(c.operacaoId)) porOperacao.set(c.operacaoId, []);
    porOperacao.get(c.operacaoId).push(c);
  }
  for (const membros of porOperacao.values()) {
    const base = tituloBaseOperacao(membros[0].titulo);
    const porFuncao = new Map();
    for (const c of membros) {
      if (!porFuncao.has(c.funcao)) porFuncao.set(c.funcao, []);
      porFuncao.get(c.funcao).push(c);
    }
    for (const [funcao, lista] of porFuncao) {
      const pontuadas = lista.map((c) => ({ c, atv: atividade(c.id), res: reservadoDaCampanha(c.companyId, c.id), leads: leadsDa(c.id) }))
        .sort((a, b) => ((a.c.status === "encerrada") - (b.c.status === "encerrada")) || (b.atv - a.atv) || (b.res - a.res) || (b.leads - a.leads) || ((b.c.status === "ativa") - (a.c.status === "ativa")) || (a.c.criadoEm - b.c.criadoEm));
      const [principal, ...copias] = pontuadas;
      if (!copias.length && principal?.c.status === "encerrada") continue;
      for (const { c, atv } of copias) {
        try {
          db.transaction(() => {
            const movidos = atv > 0 ? moverTrabalho(c.id, principal.c.id) : {};
            if (c.status === "ativa" || c.status === "pausada") liberarVerbaCampanha({ companyId: c.companyId, campaignId: c.id });
            db.prepare("UPDATE campaigns SET status = 'cancelada' WHERE id = ?").run(c.id);
            registrarEventoCampanha({ companyId: c.companyId, campaignId: c.id, tipo: "CAMPAIGN_CLOSED", actorId: "sistema", actorRole: "sistema", source: "SYSTEM",
              dados: { motivo: "duplicada_na_operacao", mantida: principal.c.id, statusAnterior: c.status, movidos } });
          })();
          resumo.duplicadasCanceladas++;
          if (atv > 0) resumo.copiasMescladas++;
        } catch (e) {
          console.error("[reparo-operacoes] não cancelou cópia", c.id, e.message);
          resumo.erros.push(String(e.message).slice(0, 160));
        }
      }
      // A função mantida, se publicada, fica com a verba reservada (a da cópia
      // acabou de ser liberada; o total reservado da empresa não aumenta).
      const p = principal.c;
      const verba = Number(p.orcamento || 0);
      if (p.status === "ativa" && verba > 0 && reservadoDaCampanha(p.companyId, p.id) < verba) {
        try { reservarVerbaCampanha({ companyId: p.companyId, campaignId: p.id, valor: verba }); }
        catch (e) { console.error("[reparo-operacoes] verba da função mantida", p.id, e.message); resumo.erros.push(String(e.message).slice(0, 160)); }
      }
      const titulo = base ? tituloFuncaoOperacao(base, funcao) : p.titulo;
      for (const { c } of pontuadas) {
        if (c.status === "encerrada") continue;
        const desc = descricaoDaFuncao(c.descricao, funcao);
        if (c.descricao && desc !== c.descricao) { db.prepare("UPDATE campaigns SET descricao = ? WHERE id = ?").run(desc, c.id); resumo.descricoesAjustadas = (resumo.descricoesAjustadas || 0) + 1; }
        if (titulo && c.titulo !== titulo) { db.prepare("UPDATE campaigns SET titulo = ? WHERE id = ?").run(titulo, c.id); resumo.titulosAjustados++; }
      }
    }
  }
  resumo.duplicadasRestantes = contarFuncoesDuplicadas();
  return resumo;
}
