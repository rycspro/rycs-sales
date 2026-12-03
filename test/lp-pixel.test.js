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

test("sem escolha: pixel e CAPI ligados ao abrir, com aviso informativo nas duas páginas", async () => {
  for (const pagina of ["/agency", "/agencias"]) {
    const { contexto, chamadas, scripts, aviso } = await abrir("", pagina);
    assert.equal(aviso.hidden, false);
    assert.equal(scripts.length, 1);
    const pv = contexto.fbq.queue.find(args => args[1] === "PageView");
    assert.ok(pv);
    assert.equal(pv[3].eventID, "evento-pagina-12345");
    const capi = chamadas.filter(c => c.corpo.meta);
    assert.equal(capi.length, 1);
    assert.equal(capi[0].corpo.meta.eventId, "evento-pagina-12345");
    assert.equal(capi[0].corpo.meta.consentimento, true);
    assert.equal(chamadas[0].corpo.origem.landing, pagina);
    assert.ok(contexto.fbq.queue.find(args => args[0] === "init")[2].external_id);
  }
});

test("recusa já salva é respeitada", async () => {
  const { contexto, scripts, chamadas, aviso } = await abrir("recusado");
  assert.equal(scripts.length, 0);
  assert.equal(contexto.fbq, undefined);
  assert.equal(chamadas.filter(c => c.corpo.meta).length, 0);
  assert.equal(aviso.hidden, true);
});

test("recusar depois de abrir revoga o pixel; 'Entendi' não repete o PageView", async () => {
  const a = await abrir();
  a.eventos.click({ target: { getAttribute: () => "aceito" } });
  await Promise.resolve();
  assert.equal(a.chamadas.filter(c => c.corpo.meta).length, 1);
  assert.equal(a.contexto.fbq.queue.filter(args => args[1] === "PageView").length, 1);
  const b = await abrir();
  b.contexto.document.cookie = "rycs_consentimento=recusado";
  b.eventos.click({ target: { getAttribute: () => "recusado" } });
  assert.ok(b.contexto.fbq.queue.find(args => args[0] === "consent" && args[1] === "revoke"));
});
