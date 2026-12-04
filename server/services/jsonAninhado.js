// JSON gravado como texto de texto: um campo que o servidor devolvia sem
// converter (texto) voltava no salvamento seguinte e era convertido de novo,
// dobrando as barras a cada autosave. O rascunho crescia sem parar (MBs) e o
// salvamento/publicação travavam. Aqui o valor é "desembrulhado" até virar o
// objeto/lista original.

export function desembrulharJson(valor, limite = 80) {
  let v = valor;
  for (let i = 0; i < limite && typeof v === "string"; i++) {
    try { v = JSON.parse(v); } catch { break; }
  }
  return v;
}

// Leitura de coluna JSON tolerante a valores embrulhados várias vezes.
export function lerJsonColuna(texto, padrao) {
  if (texto == null || texto === "") return padrao;
  const v = desembrulharJson(texto);
  if (Array.isArray(padrao)) return Array.isArray(v) ? v : padrao;
  if (padrao && typeof padrao === "object") return v && typeof v === "object" && !Array.isArray(v) ? v : padrao;
  return v ?? padrao;
}

// Valor recebido para uma coluna JSON: se veio como texto que é JSON de um
// objeto/lista, usa o objeto (assim nunca se embrulha de novo).
export function valorJsonParaGravar(v) {
  if (typeof v !== "string") return JSON.stringify(v);
  const d = desembrulharJson(v);
  return d && typeof d === "object" ? JSON.stringify(d) : JSON.stringify(v);
}

// Conserta registros já inchados: regrava só o que está embrulhado (começa com
// aspas) e desembrulha num objeto/lista. O conteúdo não muda, só o excesso de
// barras sai. Seguro para rodar a cada subida.
export function repararJsonAninhado(db, tabela, colunas) {
  const existentes = new Set(db.prepare(`PRAGMA table_info(${tabela})`).all().map((c) => c.name));
  let total = 0;
  for (const col of colunas) {
    if (!existentes.has(col)) continue;
    const linhas = db.prepare(`SELECT id, ${col} AS v FROM ${tabela} WHERE substr(${col}, 1, 1) = '"'`).all();
    const upd = db.prepare(`UPDATE ${tabela} SET ${col} = ? WHERE id = ?`);
    for (const l of linhas) {
      const d = desembrulharJson(l.v);
      if (!d || typeof d !== "object") continue;
      upd.run(JSON.stringify(d), l.id);
      total++;
    }
  }
  return total;
}
