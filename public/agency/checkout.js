/* ══════════════════════════════════════════════════════════
   RYCS /agency — compra pela Stripe + rastreamento da Meta
   ----------------------------------------------------------
   • Botões [data-checkout] → POST /api/lp/checkout → Checkout da Stripe.
   • Pixel "RYCS Plataforma" só depois do aceite de cookies (mesmo cookie
     rycs_consentimento da landing e do app, em .rycs.pro).
   • Correspondência avançada: id do visitante (rycs_vid) em SHA-256 como
     external_id; fbp/fbc e o mesmo event_id vão para o servidor, que manda
     InitiateCheckout e Purchase pela API de Conversões (deduplicados).
   • Purchase no navegador só na volta da Stripe com session_id, uma vez.
   ══════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var PIXEL = '1690802939434598';
  // Configurável pela tag <script data-*> (o /agencias usa este mesmo arquivo);
  // sem atributos, vale a oferta do /agency.
  var cfg = (document.currentScript && document.currentScript.dataset) || {};
  var OFERTA = cfg.oferta || 'agency';
  var VALOR = Number(cfg.valor) || 27.77, MOEDA = cfg.moeda || 'USD';
  var ANCORA = cfg.ancora || 'offer';
  var TXT_ABRINDO = cfg.textoAbrindo || 'Opening secure checkout…';
  var TXT_ERRO = cfg.textoErro || 'Checkout is temporarily unavailable. Please try again in a moment.';
  var URL_CHECKOUT = /^https:\/\/(checkout\.stripe\.com|(www\.|sandbox\.)?asaas\.com)\//;
  var API_CHECKOUT = '/api/lp/checkout';
  var API_JORNADA = '/api/jornada/evento';
  var CAMPOS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'gclid'];
  var ID_OK = /^[A-Za-z0-9_-]{8,64}$/;

  function ler(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function gravar(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* noop */ } }
  function cookie(n) { var m = document.cookie.match(new RegExp('(?:^|; )' + n + '=([^;]*)')); return m ? decodeURIComponent(m[1]) : ''; }
  function novoId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
  }
  function escolha() { return cookie('rycs_consentimento'); }

  /* ── Visitante e origem do anúncio (mesma jornada da landing) ── */
  var vid = ler('rycs_vid');
  if (!vid || !ID_OK.test(vid)) { vid = novoId(); gravar('rycs_vid', vid); }
  var params = new URLSearchParams(location.search);
  var origem = {};
  CAMPOS.forEach(function (c) { if (params.get(c)) origem[c] = params.get(c).slice(0, c === 'fbclid' || c === 'gclid' ? 500 : 120); });
  if (Object.keys(origem).length && !ler('rycs_origem')) { origem.landing = location.pathname; gravar('rycs_origem', JSON.stringify(origem)); }
  try { origem = JSON.parse(ler('rycs_origem') || '{}'); } catch (e) { origem = {}; }
  if (!Object.keys(origem).length && document.referrer) {
    try { var ref = new URL(document.referrer).hostname; if (ref && !/rycs\.pro$/.test(ref)) origem = { referrer: ref }; } catch (e) { /* noop */ }
  }
  if (!params.get('checkout')) {
    fetch(API_JORNADA, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
      body: JSON.stringify({ visitanteId: vid, evento: 'visita', origem: origem })
    }).catch(function () {});
  }

  /* ── Pixel (só com aceite) ── */
  var pixelPronto = null;
  function hashVid() {
    if (!window.crypto || !crypto.subtle || !window.TextEncoder) return Promise.resolve(vid);
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(vid)).then(function (b) {
      return Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    }, function () { return vid; });
  }
  function carregarPixel() {
    if (pixelPronto || escolha() !== 'aceito') return pixelPronto;
    !function (f, b, e, v, n, t, s) { if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); }; if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = []; t = b.createElement(e); t.async = !0; t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s); }(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
    pixelPronto = hashVid().then(function (id) {
      fbq('init', PIXEL, id ? { external_id: id } : {});
      fbq('track', 'PageView');
      return true;
    });
    return pixelPronto;
  }
  function rastrear(evento, dados, eventId) {
    if (!pixelPronto) return;
    pixelPronto.then(function () { fbq('track', evento, dados, eventId ? { eventID: eventId } : undefined); });
  }

  /* ── Aviso de cookies ── */
  var aviso = document.getElementById('cookie-notice');
  if (aviso) {
    aviso.addEventListener('click', function (e) {
      var valor = e.target.getAttribute && e.target.getAttribute('data-cookies');
      if (valor !== 'aceito' && valor !== 'recusado') return;
      var dominio = /rycs\.pro$/.test(location.hostname) ? '; domain=.rycs.pro' : '';
      var seguro = location.protocol === 'https:' ? '; Secure' : '';
      document.cookie = 'rycs_consentimento=' + valor + '; path=/; max-age=31536000; SameSite=Lax' + dominio + seguro;
      aviso.hidden = true;
      carregarPixel();
    });
    var prefs = document.getElementById('cookie-prefs');
    if (prefs) prefs.addEventListener('click', function () { aviso.hidden = false; });
    if (escolha()) carregarPixel(); else aviso.hidden = false;
  }

  /* ── Aviso de erro ── */
  var alerta = document.getElementById('lp-alert'), alertaT = null;
  function avisar(texto) {
    if (!alerta) return;
    alerta.textContent = texto; alerta.hidden = false;
    clearTimeout(alertaT); alertaT = setTimeout(function () { alerta.hidden = true; }, 6000);
  }

  /* ── Botões de compra → Stripe ── */
  var ocupado = false;
  document.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('[data-checkout]');
    if (!btn) return;
    e.preventDefault();
    if (ocupado) return;
    ocupado = true;
    var original = btn.innerHTML;
    btn.classList.add('lp-loading');
    btn.setAttribute('aria-busy', 'true');
    btn.innerHTML = TXT_ABRINDO;
    var eventId = novoId();
    gravar('rycs_lp_eid', eventId);
    rastrear('InitiateCheckout', { value: VALOR, currency: MOEDA, content_ids: ['lp_' + OFERTA], content_type: 'product', num_items: 1 }, eventId);
    function falhou(msg) {
      ocupado = false;
      btn.classList.remove('lp-loading');
      btn.removeAttribute('aria-busy');
      btn.innerHTML = original;
      avisar(msg || TXT_ERRO);
    }
    fetch(API_CHECKOUT, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        oferta: OFERTA, eventId: eventId, visitanteId: vid, origem: origem,
        meta: { eventId: eventId, fbp: cookie('_fbp'), fbc: cookie('_fbc'), consentimento: escolha() === 'aceito' }
      })
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; });
    }).then(function (res) {
      if (res.ok && res.j && res.j.url && URL_CHECKOUT.test(res.j.url)) location.href = res.j.url;
      else falhou(res.j && res.j.error);
    }).catch(function () { falhou(); });
  });
  // Voltar da Stripe pelo botão "voltar" do navegador restaura a página do cache.
  window.addEventListener('pageshow', function (ev) {
    if (ev.persisted && document.querySelector('[data-checkout].lp-loading')) location.reload();
  });

  /* ── Volta da Stripe ── */
  var estado = params.get('checkout');
  if (estado) {
    // Stripe volta com session_id (cs_…); o Asaas, com ref = event_id do clique.
    var sid = params.get('session_id') || '';
    var ref = params.get('ref') || '';
    var limpa = new URL(location.href);
    limpa.searchParams.delete('checkout'); limpa.searchParams.delete('session_id'); limpa.searchParams.delete('ref');
    history.replaceState(null, '', limpa.pathname + (limpa.search || '') + (estado === 'cancel' ? '#' + ANCORA : ''));
    var chave = /^cs_[A-Za-z0-9_]+$/.test(sid) ? sid : (ID_OK.test(ref) ? ref : '');
    if (estado === 'success' && chave) {
      var modal = document.getElementById('lp-thanks');
      if (modal) {
        modal.hidden = false;
        var fechar = document.getElementById('lp-thanks-close');
        if (fechar) { fechar.focus(); fechar.addEventListener('click', function () { modal.hidden = true; }); }
        modal.addEventListener('click', function (ev) { if (ev.target === modal) modal.hidden = true; });
        document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') modal.hidden = true; });
      }
      // Purchase uma vez por sessão de pagamento, com o event_id do clique
      // (o servidor manda o mesmo pela API de Conversões).
      var marca = 'rycs_lp_pago_' + chave.slice(-24);
      if (!ler(marca)) {
        gravar(marca, '1');
        var eid = ref && ID_OK.test(ref) ? ref : ler('rycs_lp_eid');
        rastrear('Purchase', { value: VALOR, currency: MOEDA, content_ids: ['lp_' + OFERTA], content_type: 'product', num_items: 1 }, eid && ID_OK.test(eid) ? eid : undefined);
      }
    }
  }
})();
