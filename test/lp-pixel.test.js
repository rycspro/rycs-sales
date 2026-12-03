import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const codigo = readFileSync(new URL("../public/agency/checkout.js", import.meta.url), "utf8").split("/* ── Aviso de erro ── */")[0] + "})();";
async function abrir(consentimento = "", pagina = "/agency") {
  const chamadas = [], scripts = [], eventos = {};
  const aviso = { hidden: true, addEventListener: (nome, cb) => { eventos[nome] = cb; } };
  const documento = {
    cookie: consentimento ? `rycs_consentimento=${consentimento}` : "", referrer: "", currentScript: { dataset: {} },
    getElementById: id => id === "cookie-notice" ? aviso : null,
    createElement: () => ({}),
    getElementsByTagName: () => [{ parentNode: { insertBefore: s => scripts.push(s.src) } }],
  };
  const contexto = { document: documento, location: { search: "", pathname: pagina, hostname: "app.rycs.pro", protocol: "https:" },
    localStorage: { getItem: () => null, setItem: () => {} }, URLSearchParams, URL,
    fetch: (url, op) => { chamadas.push({ url, corpo: JSON.parse(op.body) }); return Promise.resolve({}); },
    crypto: { randomUUID: () => "evento-pagina-12345" },
  };
  contexto.window = contexto;
  runInNewContext(codigo, contexto);
  await Promise.resolve();
  return { contexto, chamadas, scripts, aviso, eventos };
}

test("PageView imediato nas duas páginas, sem abrir aviso nem enviar CAPI sem aceite", async () => {
  for (const pagina of ["/agency", "/agencias"]) {
    const { contexto, chamadas, scripts, aviso } = await abrir("", pagina);
    assert.equal(aviso.hidden, true);
    assert.equal(scripts.length, 1);
    const pv = contexto.fbq.queue.find(args => args[1] === "PageView");
    assert.ok(pv);
    assert.equal(pv[3].eventID, "evento-pagina-12345");
    assert.equal(chamadas.filter(c => c.corpo.meta).length, 0);
    assert.equal(chamadas[0].corpo.origem.landing, pagina);
    assert.equal(contexto.fbq.queue.find(args => args[0] === "init")[2].external_id, undefined);
  }
});

test("recusa já salva é respeitada", async () => {
  const { contexto, scripts } = await abrir("recusado");
  assert.equal(scripts.length, 0);
  assert.equal(contexto.fbq, undefined);
});

test("aceite posterior envia CAPI com o mesmo ID e não repete PageView no navegador", async () => {
  const { contexto, chamadas, eventos } = await abrir();
  eventos.click({ target: { getAttribute: () => "aceito" } });
  await Promise.resolve();
  const capi = chamadas.filter(c => c.corpo.meta);
  assert.equal(capi.length, 1);
  assert.equal(capi[0].corpo.meta.eventId, "evento-pagina-12345");
  assert.equal(capi[0].corpo.meta.consentimento, true);
  assert.equal(contexto.fbq.queue.filter(args => args[1] === "PageView").length, 1);
  eventos.click({ target: { getAttribute: () => "aceito" } });
  assert.equal(chamadas.filter(c => c.corpo.meta).length, 1);
});
