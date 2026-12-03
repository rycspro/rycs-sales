import { test } from "node:test";
import assert from "node:assert/strict";
import { gerarQuizCampanha } from "../server/services/quizCampanha.js";

test("teste de conhecimento sai dos dados da campanha, 4 alternativas e correta válida", () => {
  const q = gerarQuizCampanha({
    campanha: { objetivo: "Agendamento de reuniões", funcao: "sdr", publico: "CEOs", modeloTrabalho: "remoto", tarefas: { agendamento: 50 }, materiais: ["Estrategia.pdf"] },
    empresa: { nome: "ACME", produto: "Software de gestão" },
  });
  assert.ok(q.length >= 6);
  for (const p of q) {
    assert.equal(p.opcoes.length, 4);
    assert.ok(p.correta >= 0 && p.correta < 4);
    assert.equal(new Set(p.opcoes).size, 4);
  }
  const obj = q.find((p) => /objetivo/.test(p.pergunta));
  assert.equal(obj.opcoes[obj.correta], "Agendamento de reuniões");
  assert.ok(!obj.opcoes.some((o) => /^Agendar/.test(o)), "sem distrator com o mesmo tema");
});

test("campanha vazia ainda gera perguntas de conduta", () => {
  assert.ok(gerarQuizCampanha({}).length >= 2);
});
