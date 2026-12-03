import test from "node:test";
import assert from "node:assert/strict";
import { subirServidor, assinar } from "./apoio/servidor.js";

// Conversa do Rico (POST /api/jarvas/conversa): inteligência própria da
// plataforma, sem provedor externo, relendo a conversa inteira a cada vez.

const empresa = assinar({ id: "u-conv", role: "empresa", entityId: "emp-conv" });

async function conversar(base, falas) {
  const historico = [];
  let r;
  for (const fala of falas) {
    historico.push({ role: "user", content: fala });
    r = await fetch(`${base}/jarvas/conversa`, {
      method: "POST", headers: { "Content-Type": "application/json", Cookie: empresa },
      body: JSON.stringify({ historico, mensagem: fala }),
    }).then((x) => x.json());
    historico.push({ role: "assistant", content: r.mensagem });
  }
  return r;
}

test("conversa completa sem chave da Anthropic gera a campanha inteira", async (t) => {
  const { base } = await subirServidor(t, { ANTHROPIC_API_KEY: "" });
  const r = await conversar(base, ["Fechar vendas", "Clínicas odontológicas", "Preciso de clientes novos", "Presencial", "Sorocaba", "5 mil"]);

  assert.equal(r.pronto, true);
  const c = r.campanha;
  assert.equal(c.objetivoChave, "vendas");
  assert.equal(c.objetivoUI, "realizar_vendas");
  assert.equal(c.funcao, "closer");
  assert.equal(c.publico, "Clínicas odontológicas");
  assert.equal(c.origemLeads, "profissional");
  assert.equal(c.modeloTrabalho, "presencial");
  assert.equal(c.restricaoGeo, "regioes");
  assert.equal(c.regiao, "Sorocaba");
  assert.equal(c.orcamento, 5000);
  assert.ok(c.canais.includes("presencial"));
  for (const campo of ["estruturaComercial", "mercado", "distribuicaoLeads", "nivelExperiencia", "processoAdmissao", "origemProfissionais", "acoesAtivas", "tarefas"])
    assert.ok(c[campo] != null, `campo ${campo} ausente`);
});

test("uma frase só responde várias perguntas e o ajuste preserva o resto", async (t) => {
  const { base } = await subirServidor(t, { ANTHROPIC_API_KEY: "" });
  const r = await conversar(base, [
    "quero agendar reuniões para escritórios de advocacia, já tenho uma lista de contatos, trabalho remoto, orçamento de 3 mil",
    "muda a região para Campinas",
  ]);
  assert.equal(r.pronto, true);
  assert.equal(r.campanha.objetivoChave, "reunioes");
  assert.equal(r.campanha.origemLeads, "empresa");
  assert.equal(r.campanha.modeloTrabalho, "remoto");
  assert.equal(r.campanha.orcamento, 3000);
  assert.equal(r.campanha.regiao, "Campinas");
});

test("nunca pergunta vagas, conversão nem retorno", async (t) => {
  const { base } = await subirServidor(t, { ANTHROPIC_API_KEY: "" });
  const historico = [];
  for (const fala of ["Gerar leads", "não sei", "não sei", "não sei", "não sei", "não sei"]) {
    historico.push({ role: "user", content: fala });
    const r = await fetch(`${base}/jarvas/conversa`, {
      method: "POST", headers: { "Content-Type": "application/json", Cookie: empresa },
      body: JSON.stringify({ historico, mensagem: fala }),
    }).then((x) => x.json());
    assert.doesNotMatch(r.mensagem, /quantos profissionais|convers|retorno|ROI/i);
    if (r.pronto) return;
  }
  assert.fail("a conversa não terminou com recomendações");
});
