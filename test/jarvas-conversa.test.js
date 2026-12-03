import test from "node:test";
import assert from "node:assert/strict";
import { subirServidor, assinar } from "./apoio/servidor.js";

// Criação de campanha conversando com a IA (POST /api/jarvas/conversa):
// inteligência própria da plataforma, conversa guardada no servidor e teto de
// 10 perguntas controlado pelo backend (contando a confirmação).

const empresa = assinar({ id: "u-conv", role: "empresa", entityId: "emp-conv" });

const chamar = (base, metodo = "GET", corpo) => fetch(`${base}/jarvas/conversa`, {
  method: metodo, headers: { "Content-Type": "application/json", Cookie: empresa },
  body: corpo ? JSON.stringify(corpo) : undefined,
}).then((x) => x.json());

async function conversar(base, falas) {
  let r;
  for (const fala of falas) {
    r = await chamar(base, "POST", { mensagem: fala });
    assert.ok(r.perguntasFeitas <= 10, `passou de 10 perguntas: ${JSON.stringify(r)}`);
    assert.doesNotMatch(r.mensagem, /quantos profissionais|taxa de convers|retorno|ROI|vagas/i);
  }
  return r;
}

test("primeira resposta completa: resumo e pedido de autorização sem nenhuma pergunta extra", async (t) => {
  const { base } = await subirServidor(t, { ANTHROPIC_API_KEY: "" });
  const r = await conversar(base, ["Preciso agendar reuniões para minha empresa. Vendo um CRM com ticket médio de 3 mil para diretores comerciais."]);
  assert.equal(r.pronto, true, r.mensagem);
  assert.equal(r.perguntasFeitas, 2, "abertura + autorização");
  assert.deepEqual(r.impedimentos, []);
  assert.deepEqual(r.pendentes, []);
  assert.match(r.mensagem, /Posso publicar/);
  assert.equal(r.campanha.objetivoChave, "reunioes");
  assert.equal(r.campanha.produto, "CRM");
  assert.ok(Object.values(r.campanha.tarefas).some((v) => v > 0));
});

test("só pergunta campo obrigatório pendente e vincula a pergunta ao campo", async (t) => {
  const { base } = await subirServidor(t, { ANTHROPIC_API_KEY: "" });
  const r1 = await conversar(base, ["Quero vender mais"]);
  assert.equal(r1.pronto, false);
  assert.deepEqual(r1.pergunta.campos, ["tarefas"], JSON.stringify(r1));
  assert.match(r1.mensagem, /valor médio de uma venda/);
  assert.doesNotMatch(r1.mensagem, /exigência|quando você quer começar|seu time|conduzir|contatos|clientes você quer/i);
  const r2 = await conversar(base, ["R$ 4.000"]);
  assert.equal(r2.pronto, true, r2.mensagem);
  assert.equal(r2.perguntasFeitas, 3);
  assert.deepEqual(r2.impedimentos, []);
});

test("visitas presenciais pedem cidade e estado reais", async (t) => {
  const { base } = await subirServidor(t, { ANTHROPIC_API_KEY: "" });
  const r1 = await conversar(base, ["Quero visitas presenciais a clínicas, ticket de 2 mil"]);
  assert.equal(r1.pronto, false);
  assert.equal(r1.pergunta.id, "localizacao");
  const r2 = await conversar(base, ["Campinas, SP"]);
  assert.equal(r2.pronto, true, r2.mensagem);
  assert.equal(r2.campanha.cidade, "Campinas");
  assert.equal(r2.campanha.estado, "SP");
  assert.deepEqual(r2.impedimentos, []);
});

test("conversa por texto monta a campanha inteira com poucas perguntas", async (t) => {
  const { base } = await subirServidor(t, { ANTHROPIC_API_KEY: "" });
  const r = await conversar(base, [
    "Quero agendar reuniões com diretores comerciais de indústrias, orçamento de 5 mil", "Vendo um CRM, ticket médio de 3 mil",
  ]);
  assert.equal(r.pronto, true);
  assert.equal(r.perguntasFeitas, 3, `perguntas: ${r.perguntasFeitas}`);
  const c = r.campanha;
  assert.equal(c.objetivoChave, "reunioes");
  assert.equal(c.produto, "CRM");
  assert.equal(c.origemLeads, "profissional");
  assert.equal(c.orcamento, 5000);
  assert.ok(Object.values(c.tarefas).some((v) => v > 0), "remuneração calculada pelo ticket");
  assert.ok(c.titulo && c.descricao && c.treinamento.length && c.suporte?.canais?.length);
  for (const campo of ["estruturaComercial", "mercado", "distribuicaoLeads", "nivelExperiencia", "processoAdmissao", "origemProfissionais", "acoesAtivas", "vagas", "aprovacaoPagamentos", "inicioCampanha"])
    assert.ok(c[campo] != null, `campo ${campo} ausente`);
  assert.deepEqual(r.impedimentos, []);
  const rotulos = r.resumo.map(([k]) => k);
  for (const k of ["Objetivo", "Produto", "Público", "Equipe", "Atividades", "Remuneração", "Investimento", "Projeção", "Início"]) assert.ok(rotulos.includes(k), k);
});

test("a conversa fica no servidor: retomar mantém o contador e recomeçar zera", async (t) => {
  const { base } = await subirServidor(t, { ANTHROPIC_API_KEY: "" });
  const r1 = await conversar(base, ["Fechar vendas", "Consultoria tributária, ticket de 8 mil"]);
  const retomada = await chamar(base);
  assert.equal(retomada.perguntasFeitas, r1.perguntasFeitas);
  assert.equal(retomada.mensagem, r1.mensagem);
  await chamar(base, "DELETE");
  assert.equal((await chamar(base)).mensagens, 0);
});

test("respostas sem sentido não passam de 10 perguntas e o impedimento é informado", async (t) => {
  const { base } = await subirServidor(t, { ANTHROPIC_API_KEY: "" });
  const r = await conversar(base, Array(14).fill("blablabla xyz"));
  assert.equal(r.pronto, true);
  assert.ok(r.perguntasFeitas <= 10);
  assert.ok(r.impedimentos.length > 0, "sem objetivo e valor de venda, não publica: vira rascunho com o motivo");
  assert.match(r.mensagem, /rascunho/);
});

test("uma frase responde várias perguntas e o ajuste preserva o resto", async (t) => {
  const { base } = await subirServidor(t, { ANTHROPIC_API_KEY: "" });
  const r = await conversar(base, [
    "quero agendar reuniões para escritórios de advocacia, vendo software jurídico com ticket de 2 mil, trabalho remoto, orçamento de 3 mil",
    "muda a região para Campinas",
  ]);
  assert.equal(r.pronto, true);
  assert.equal(r.perguntasFeitas, 2, `perguntas: ${r.perguntasFeitas}`);
  assert.equal(r.campanha.objetivoChave, "reunioes");
  assert.equal(r.campanha.modeloTrabalho, "remoto");
  assert.equal(r.campanha.orcamento, 3000);
  assert.equal(r.campanha.regiao, "Campinas");
});
