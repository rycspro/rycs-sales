// Cópia que sempre vira JSON: descarta referências circulares, elementos da
// tela, eventos, arquivos e funções que tenham ido parar no estado por engano.
// Um valor assim fazia JSON.stringify lançar erro e o salvamento da campanha
// ficava preso em "Salvando alterações…" (e a publicação travava junto).
// Objetos repetidos que não formam ciclo são mantidos.
export function paraJsonSeguro(valor) {
  const ancestrais = [];
  const texto = JSON.stringify(valor, function (k, v) {
    if (typeof v === "function" || typeof v === "symbol") return undefined;
    if (typeof v === "bigint") return Number(v);
    if (!v || typeof v !== "object") return v;
    if (typeof Node !== "undefined" && v instanceof Node) return undefined;
    if (typeof Event !== "undefined" && v instanceof Event) return undefined;
    if (typeof File !== "undefined" && v instanceof File) return undefined;
    if ("nativeEvent" in v && "target" in v) return undefined; // evento do React
    while (ancestrais.length && ancestrais[ancestrais.length - 1] !== this) ancestrais.pop();
    if (ancestrais.includes(v)) return undefined;
    ancestrais.push(v);
    return v;
  });
  return texto === undefined ? {} : JSON.parse(texto);
}

// Campos JSON que chegaram como texto (às vezes embrulhado várias vezes) voltam
// a ser objeto/lista. Evita reenviar o texto, que o servidor embrulharia de novo.
export function desembrulharCampos(obj, campos) {
  if (!obj || typeof obj !== "object") return obj;
  let mudou = false;
  const novo = { ...obj };
  for (const k of campos) {
    let v = novo[k];
    for (let i = 0; i < 80 && typeof v === "string"; i++) { try { v = JSON.parse(v); } catch { break; } }
    if (v !== novo[k]) { novo[k] = v && typeof v === "object" ? v : {}; mudou = true; }
  }
  return mudou ? novo : obj;
}
