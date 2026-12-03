import test from "node:test";
import assert from "node:assert/strict";
import { calcularFunilProjecao, entradaDaCampanha } from "../shared/funilProjecao.js";

// A projeção respeita o custo por ação: a verba paga todas as ações do funil.
test("verba de R$ 100 pagando R$ 30 por contato rende no máximo 3 contatos", () => {
  const p = calcularFunilProjecao(entradaDaCampanha({ orcamento: 100, tarefas: { contato: 30 }, origemLeads: "profissional" }, {}));
  assert.equal(p.funil.contatos, 3);
  assert.ok(p.financeiro.custoTotal <= 100.01);
});

test("o custo total das ações não passa da verba, contando agendamento, reunião e venda", () => {
  const c = { orcamento: 1000, tarefas: { contato: 5, agendamento: 50, realizada: 40, venda: 200, lead_qualificado: 3 }, produtosCampanha: [{ nome: "x", preco: 2000 }] };
  const { financeiro: f } = calcularFunilProjecao(entradaDaCampanha(c, {}));
  assert.ok(Math.abs(f.custoTotal - f.taxasImpostos - 1000) < 0.5, `custo ${f.custoTotal}`);
});

test("sem preço de produto cadastrado não há faturamento nem ROI (faixa do perfil não vale)", () => {
  const e = entradaDaCampanha({ orcamento: 1000, tarefas: { contato: 5 } }, { ticket: "R$ 500 a R$ 2.000" });
  assert.equal(e.ticketMensal, 0);
  assert.equal(calcularFunilProjecao(e).financeiro.faturamento, 0);
});

test("operação soma as remunerações de todas as funções", () => {
  const c = { orcamento: 300, estruturaComercial: "operacao", funcoesOperacao: ["sdr", "closer"],
    config_sdr: { tarefas: { contato: 10 } }, config_closer: { tarefas: { realizada: 0 } } };
  assert.equal(calcularFunilProjecao(entradaDaCampanha(c, {})).funil.contatos, 30);
});
