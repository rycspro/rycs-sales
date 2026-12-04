// Salvamento do rascunho da campanha: o corpo sempre vira JSON, mesmo que algo
// não serializável tenha entrado no estado (antes travava em "Salvando…").
import { test } from "node:test";
import assert from "node:assert/strict";
import { paraJsonSeguro } from "../src/lib/jsonSeguro.js";

test("descarta referência circular e mantém o resto", () => {
  const c = { titulo: "Campanha", kit: { script: { materiais: [{ id: "m1" }] } } };
  c.kit.pai = c;
  const r = paraJsonSeguro(c);
  assert.equal(r.titulo, "Campanha");
  assert.deepEqual(r.kit.script.materiais, [{ id: "m1" }]);
  assert.equal("pai" in r.kit, false);
});

test("objeto repetido sem ciclo não é descartado", () => {
  const mat = { id: "m1", nome: "Apresentação" };
  const r = paraJsonSeguro({ a: { materiais: [mat] }, b: { materiais: [mat] } });
  assert.deepEqual(r.b.materiais, [mat]);
});

test("evento do React, funções e bigint não quebram a serialização", () => {
  const evento = { nativeEvent: {}, target: {} };
  evento.target.dono = evento;
  const r = paraJsonSeguro({ titulo: "x", onChange: () => 1, valor: evento, n: 10n });
  assert.deepEqual(r, { titulo: "x", n: 10 });
});
