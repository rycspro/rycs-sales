import test from "node:test";
import assert from "node:assert/strict";
import { requisitosPublicacao } from "../shared/empresa.js";

const pend = (c) => requisitosPublicacao({ titulo: "T", objetivo: "vendas", ...c }, { statusCadastro: "aprovada" })
  .filter((r) => !r.ok).map((r) => r.pendencia);

// Campanha de uma função já publicada da operação não pode acusar "sem função".
test("operação publicada (uma campanha por função) não pede função de novo", () => {
  assert.ok(!pend({ estruturaComercial: "operacao", funcao: "sdr" }).includes("defina ao menos uma função na operação"));
  assert.ok(!pend({ estruturaComercial: "operacao", rascunhoOperacao: { funcoesOperacao: ["sdr", "closer"] } }).includes("defina ao menos uma função na operação"));
  assert.ok(!pend({ estruturaComercial: "operacao", funcoesOperacao: ["sdr"] }).includes("defina ao menos uma função na operação"));
  assert.ok(pend({ estruturaComercial: "operacao" }).includes("defina ao menos uma função na operação"));
});
