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

import { mascaraWhatsapp, numeroWhatsappLink } from "../shared/onboarding.js";
test("WhatsApp de suporte: máscara e link sempre com 55", () => {
  assert.equal(mascaraWhatsapp("5515992726799"), "+55 (15) 99272-6799");
  assert.equal(mascaraWhatsapp("15992726799"), "+55 (15) 99272-6799");
  assert.equal(numeroWhatsappLink("(15) 99272-6799"), "5515992726799");
  assert.equal(numeroWhatsappLink("+55 (15) 3333-4444"), "551533334444");
  assert.equal(numeroWhatsappLink("1599"), "");
});
test("WhatsApp: apagar até o DDD não vira 55", () => {
  assert.equal(mascaraWhatsapp("+55 ("), "");
  assert.equal(mascaraWhatsapp("+55 (1"), "+55 (1");
});
