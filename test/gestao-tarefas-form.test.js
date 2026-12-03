import test from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { subirServidor, assinar, cliente } from "./apoio/servidor.js";

// Gestão de tarefas › formulário lateral: equipe inteira vira responsáveis,
// materiais e vínculos só da própria empresa, e tudo volta na leitura/edição.

test("tarefas: equipes, materiais e vínculos validados por empresa", async (t) => {
  const { base, dbPath } = await subirServidor(t);
  const req = cliente(base);
  const db = new Database(dbPath);
  t.after(() => db.close());
  const agora = Date.now();
  db.prepare("INSERT INTO companies (id, nome, produto, criadoEm) VALUES ('emp-a', 'Empresa A', 'Produto', ?), ('emp-b', 'Empresa B', 'Produto', ?)").run(agora, agora);
  const empA = assinar({ id: "u-emp-a", role: "empresa", entityId: "emp-a" });
  const empB = assinar({ id: "u-emp-b", role: "empresa", entityId: "emp-b" });

  const membro = async (cookie, name) => (await req("/gestao/team", { cookie, body: { name, email: `${name.toLowerCase()}@x.invalid`, compensationModel: "fixo", salary: 3520, weeklyHours: 44 } })).corpo.id;
  const ana = await membro(empA, "Ana"), bia = await membro(empA, "Bia"), caio = await membro(empA, "Caio");
  const deB = await membro(empB, "Duda");
  let r = await req("/gestao/equipes", { cookie: empA, body: { name: "Comercial", memberIds: [ana, bia] } });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  const equipe = r.corpo.id;

  db.prepare("INSERT INTO materiais (id, companyId, categoria, nome, atualizadoEm, criadoEm) VALUES ('mat-a', 'emp-a', 'roteiro', 'Roteiro de ligação', ?, ?), ('mat-b', 'emp-b', 'roteiro', 'Material de B', ?, ?)").run(agora, agora, agora, agora);

  r = await req("/gestao/tarefas", { cookie: empA, body: {
    title: "Ligar para leads parados", tipo: "quantidade", quantidadeMeta: 30, estimatedHours: 2,
    equipes: [equipe], responsaveis: [caio, deB], materiais: ["mat-a", "mat-b"],
    vinculos: [{ tipo: "campanha", id: "nao-existe" }],
  } });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  const id = r.corpo.id ?? r.corpo.tarefa?.id;

  r = await req(`/gestao/tarefas/${id}`, { cookie: empA });
  const tarefa = r.corpo.tarefa || r.corpo;
  assert.deepEqual([...tarefa.responsaveis].sort(), [ana, bia, caio].sort(), "equipe expandida; colaborador de outra empresa descartado");
  assert.deepEqual(tarefa.equipes, [equipe]);
  assert.deepEqual(tarefa.materiais.map((m) => m.id), ["mat-a"]);
  assert.deepEqual(tarefa.vinculos, []);
  assert.equal(tarefa.quantidadeMeta, 30);

  // Edição: troca responsáveis e materiais; equipe de outra empresa é ignorada.
  r = await req(`/gestao/tarefas/${id}`, { cookie: empA, method: "PATCH", body: { responsaveis: [caio], equipes: [], materiais: [] } });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  const lista = (await req("/gestao/tarefas", { cookie: empA })).corpo;
  const editada = (Array.isArray(lista) ? lista : lista.tarefas).find((x) => x.id === id);
  assert.deepEqual(editada.responsaveis, [caio]);
  assert.deepEqual(editada.materiais, []);

  // Outra empresa não enxerga a tarefa.
  const deOutra = (await req("/gestao/tarefas", { cookie: empB })).corpo;
  assert.ok(!(Array.isArray(deOutra) ? deOutra : deOutra.tarefas).some((x) => x.id === id));
});
