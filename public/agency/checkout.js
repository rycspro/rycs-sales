/* ══════════════════════════════════════════════════════════
   RYCS /agency — compra pela Stripe + rastreamento da Meta
   ----------------------------------------------------------
   • Botões [data-checkout] → pop-up (nome, e-mail, empresa, telefone) →
     POST /api/lp/checkout → Checkout da Stripe ou do Asaas.
   • Pixel e API de Conversões ligados ao abrir a página; quem clica em
     "Recusar" desliga o rastreamento (cookie rycs_consentimento=recusado,
     o mesmo da landing e do app, em .rycs.pro). Decisão do dono (2026-12-03).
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
  // Rastreia todo mundo, menos quem recusou.
  function consente() { return escolha() !== 'recusado'; }

  /* ── Visitante e origem do anúncio (mesma jornada da landing) ── */
  var vid = ler('rycs_vid');
  if (!vid || !ID_OK.test(vid)) { vid = novoId(); gravar('rycs_vid', vid); }
  var params = new URLSearchParams(location.search);
  var pageViewId = novoId();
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
      body: JSON.stringify({ visitanteId: vid, evento: 'visita', papel: 'empresa', origem: Object.assign({}, origem, { landing: location.pathname }) })
    }).catch(function () {});
  }

  /* ── Pixel ao abrir; "Recusar" desliga ── */
  var pixelPronto = null, pageViewServidorEnviado = false;
  function hashVid() {
    if (!window.crypto || !crypto.subtle || !window.TextEncoder) return Promise.resolve(vid);
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(vid)).then(function (b) {
      return Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    }, function () { return vid; });
  }
  function carregarPixel() {
    if (!consente()) return pixelPronto;
    // CAPI manda o PageView com o mesmo ID do navegador (deduplicado).
    if (!pageViewServidorEnviado) {
      pageViewServidorEnviado = true;
      fetch(API_JORNADA, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
      body: JSON.stringify({ visitanteId: vid, evento: 'visita', papel: 'empresa', pagina: location.pathname,
        origem: Object.assign({}, origem, { landing: location.pathname }),
        meta: { eventId: pageViewId, fbp: cookie('_fbp'), fbc: cookie('_fbc'), consentimento: true } })
      }).catch(function () {});
    }
    if (pixelPronto) return pixelPronto;
    !function (f, b, e, v, n, t, s) { if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); }; if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = []; t = b.createElement(e); t.async = !0; t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s); }(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
    pixelPronto = hashVid().then(function (id) {
      fbq('init', PIXEL, id ? { external_id: id } : {});
      fbq('track', 'PageView', {}, { eventID: pageViewId });
      return true;
    });
    return pixelPronto;
  }
  function rastrear(evento, dados, eventId) {
    if (!pixelPronto || !consente()) return;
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
      if (valor === 'recusado') { if (window.fbq) fbq('consent', 'revoke'); }
      else { if (window.fbq) fbq('consent', 'grant'); carregarPixel(); }
    });
    var prefs = document.getElementById('cookie-prefs');
    if (prefs) prefs.addEventListener('click', function () { aviso.hidden = false; });
    // Aviso informativo na primeira visita (o rastreamento já está ligado);
    // depois da escolha, só pelo rodapé.
    if (!escolha()) aviso.hidden = false;
  }
  carregarPixel();

  /* ── Aviso de erro ── */
  var alerta = document.getElementById('lp-alert'), alertaT = null;
  function avisar(texto) {
    if (!alerta) return;
    alerta.textContent = texto; alerta.hidden = false;
    clearTimeout(alertaT); alertaT = setTimeout(function () { alerta.hidden = true; }, 6000);
  }

  /* ── Pop-up em 2 passos: 1) dados  2) pagamento dentro do pop-up ── */
  // Passo 1: nome, e-mail, empresa, telefone (e CPF/CNPJ na página em reais,
  // exigido pelo Pix). O servidor grava junto da compra e liga à empresa já
  // cadastrada na RYCS com o mesmo e-mail. Passo 2: Stripe embutida (dólar) ou
  // Pix com QR code (reais), sem sair da página e sem pedir os dados de novo.
  var PT = /^pt/i.test(document.documentElement.lang || '');
  var PIX = MOEDA === 'BRL';
  var AGENCIAS = OFERTA === 'agencias';
  var PAISES = 'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW'.split(' ');
  var nomesPaises = new Intl.DisplayNames([PT ? 'pt-BR' : 'en-US'], { type: 'region' });
  function paisDoNavegador() {
    var idiomas = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language];
    for (var i = 0; i < idiomas.length; i++) {
      try {
        var regiao = new Intl.Locale(idiomas[i]).region;
        if (PAISES.indexOf(regiao) !== -1) return regiao;
      } catch (e) { /* Idioma sem região válida: tenta o próximo. */ }
    }
    return AGENCIAS ? 'BR' : 'US';
  }
  var paisInicial = paisDoNavegador();
  var T = PT ? {
    titulo: 'Falta pouco!', sub: 'Preencha seus dados e pague aqui mesmo.',
    passo1: 'Seus dados', passo2: 'Pagamento',
    nome: 'Nome completo', email: 'E-mail', pais: 'País', empresa: 'Nome da empresa', telefone: 'Telefone (WhatsApp)', documento: 'CPF ou CNPJ',
    phTel: '(11) 99999-9999', phDoc: 'Para emitir o Pix', continuar: 'Ir para o pagamento', fechar: 'Fechar', voltar: '← Editar meus dados',
    seguro: 'Seus dados ficam só com a RYCS e servem para liberar seu acesso.',
    pixTitulo: 'Pague com Pix', pixInstr: 'Abra o app do seu banco, escolha Pix e escaneie o QR code ou use o copia e cola.',
    copiar: 'Copiar código Pix', copiado: 'Código copiado!', aguardando: 'Aguardando o pagamento… esta tela atualiza sozinha.',
    cartao: 'Prefiro pagar com cartão de crédito', carregando: 'Carregando o pagamento seguro…',
    erroPag: 'Não foi possível carregar o pagamento. Tente de novo.',
    erros: { nome: 'Informe seu nome.', email: 'Informe um e-mail válido.', pais: 'Selecione um país válido.', empresa: 'Informe o nome da empresa.', telefone: 'Informe um telefone com DDD.', documento: 'Informe um CPF ou CNPJ válido.' }
  } : {
    titulo: 'Almost there!', sub: 'Fill in your details and pay right here.',
    passo1: 'Your details', passo2: 'Payment',
    nome: 'Full name', email: 'Email', pais: 'Country', empresa: 'Company name', telefone: 'Phone (WhatsApp)', documento: '',
    phTel: '+1 305 555 0101', phDoc: '', continuar: 'Continue to payment', fechar: 'Close', voltar: '← Edit my details',
    seguro: 'Your details stay with RYCS and are used to set up your access.',
    pixTitulo: '', pixInstr: '', copiar: '', copiado: '', aguardando: '', cartao: '',
    carregando: 'Loading secure payment…', erroPag: 'We couldn\'t load the payment. Please try again.',
    erros: { nome: 'Please enter your name.', email: 'Please enter a valid email.', pais: 'Please select a valid country.', empresa: 'Please enter your company name.', telefone: 'Please enter a valid phone number.' }
  };
  var precoTxt = (function () {
    try { return new Intl.NumberFormat(PT ? 'pt-BR' : 'en-US', { style: 'currency', currency: MOEDA, minimumFractionDigits: VALOR % 1 ? 2 : 0 }).format(VALOR); }
    catch (e) { return String(VALOR); }
  })();
  var CAMPOS_LEAD = [
    { id: 'nome', tipo: 'text', auto: 'name' },
    { id: 'email', tipo: 'email', auto: 'email', modo: 'email' },
    { id: 'pais', auto: 'country' },
    { id: 'telefone', tipo: 'tel', auto: 'tel', modo: 'tel' }
  ];
  if (PIX) CAMPOS_LEAD.push({ id: 'documento', tipo: 'text', auto: 'off', modo: 'numeric' });
  function esc(v) { return String(v).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function soDigitos(v) { return String(v || '').replace(/\D/g, ''); }
  function cpfOk(d) {
    if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
    for (var t = 9; t < 11; t++) { var s = 0; for (var i = 0; i < t; i++) s += d[i] * (t + 1 - i); if (((s * 10) % 11) % 10 !== +d[t]) return false; }
    return true;
  }
  function cnpjOk(d) {
    if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
    var calc = function (n) { var s = 0, p = n - 7; for (var i = 0; i < n; i++) { s += d[i] * p--; if (p < 2) p = 9; } var r = s % 11; return r < 2 ? 0 : 11 - r; };
    return calc(12) === +d[12] && calc(13) === +d[13];
  }

  var modal = null, form = null, ultimoFoco = null, passoAtual = 1;
  var pagamento = null; // { eventId, sessionId, modo, stripeCheckout, timer }
  function montar() {
    if (modal) return;
    modal = document.createElement('div');
    modal.className = 'lp-modal lp-lead';
    modal.hidden = true;
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'lp-lead-titulo');
    modal.innerHTML =
      '<div class="lp-modal-card lp-lead-card">' +
        '<button type="button" class="lp-lead-x" data-fechar aria-label="' + esc(T.fechar) + '">&times;</button>' +
        '<h3 id="lp-lead-titulo">' + esc(T.titulo) + '</h3>' +
        '<ol class="lp-steps" aria-label="' + esc(T.passo1 + ' / ' + T.passo2) + '">' +
          '<li data-passo="1"><span>1</span>' + esc(T.passo1) + '</li><li data-passo="2"><span>2</span>' + esc(T.passo2) + '</li></ol>' +
        '<form class="lp-step1" novalidate>' +
          '<p class="lp-lead-sub">' + esc(T.sub) + '</p>' +
          CAMPOS_LEAD.map(function (c) {
            if (c.id === 'pais') return '<div class="lp-lead-f"><label for="lp-lead-pais">' + esc(T.pais) + '</label><select id="lp-lead-pais" name="pais" autocomplete="country" required aria-describedby="lp-lead-e-pais">' + PAISES.slice().sort(function (a, b) { return nomesPaises.of(a).localeCompare(nomesPaises.of(b), PT ? 'pt-BR' : 'en-US'); }).map(function (codigo) { return '<option value="' + codigo + '"' + (codigo === paisInicial ? ' selected' : '') + '>' + esc(codigo.replace(/[A-Z]/g, function (letra) { return String.fromCodePoint(127397 + letra.charCodeAt(0)); }) + ' ' + nomesPaises.of(codigo)) + '</option>'; }).join('') + '</select><span class="lp-lead-erro" id="lp-lead-e-pais" role="alert"></span></div>';
            var ph = c.id === 'telefone' ? T.phTel : c.id === 'documento' ? T.phDoc : '';
            return '<div class="lp-lead-f"><label for="lp-lead-' + c.id + '">' + esc(T[c.id]) + '</label>' +
              '<input id="lp-lead-' + c.id + '" name="' + c.id + '" type="' + c.tipo + '" autocomplete="' + c.auto + '"' +
              (c.modo ? ' inputmode="' + c.modo + '"' : '') + (ph ? ' placeholder="' + esc(ph) + '"' : '') +
              ' required aria-describedby="lp-lead-e-' + c.id + '"><span class="lp-lead-erro" id="lp-lead-e-' + c.id + '" role="alert"></span></div>';
          }).join('') +
          (AGENCIAS ? '<div class="lp-lead-f"><label for="lp-lead-forma">Forma de pagamento</label><select id="lp-lead-forma" name="forma"><option value="pix">Pix</option><option value="cartao">Cartão de crédito · Asaas</option></select></div>' : '') +
          '<button type="submit" class="lp-modal-btn lp-lead-ir">' + esc(T.continuar) + ' · ' + esc(precoTxt) + '</button>' +
          (AGENCIAS ? '<div class="lp-trust"><img src="/agencias/selos-compra-segura-garantia-90-dias.png" alt="Compra segura Asaas e garantia de 90 dias" width="2172" height="724" decoding="async"></div>' : OFERTA === 'agency' ? '<div class="lp-trust"><img src="/agency/selo-stripe-verified.png" alt="Stripe Verified" width="2172" height="724" decoding="async"></div>' : '') +
          '<p class="lp-lead-seguro">🔒 ' + esc(T.seguro) + '</p>' +
        '</form>' +
        '<div class="lp-step2" hidden>' +
          '<div class="lp-pay" aria-live="polite"></div>' +
          '<button type="button" class="lp-lead-voltar" data-voltar>' + esc(T.voltar) + '</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(modal);
    form = modal.querySelector('form');
    var salvo = {};
    try { salvo = JSON.parse(ler('rycs_lp_lead') || '{}') || {}; } catch (e) { salvo = {}; }
    CAMPOS_LEAD.forEach(function (c) { if (salvo[c.id]) form.elements[c.id].value = salvo[c.id]; });
    modal.addEventListener('click', function (ev) {
      if (ev.target === modal || ev.target.closest('[data-fechar]')) fechar();
      else if (ev.target.closest('[data-voltar]')) irPara(1);
      else if (ev.target.closest('[data-copiar]')) copiarPix(ev.target.closest('[data-copiar]'));
      else if (ev.target.closest('[data-cartao]')) pagarComCartao(ev.target.closest('[data-cartao]'));
    });
    modal.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') { fechar(); return; }
      if (ev.key !== 'Tab') return;
      var foc = Array.prototype.filter.call(modal.querySelectorAll('button, input, select, textarea, a[href]'), function (el) { return el.offsetParent !== null; });
      if (!foc.length) return;
      var prim = foc[0], ult = foc[foc.length - 1];
      if (ev.shiftKey && document.activeElement === prim) { ev.preventDefault(); ult.focus(); }
      else if (!ev.shiftKey && document.activeElement === ult) { ev.preventDefault(); prim.focus(); }
    });
    form.addEventListener('input', function (ev) { marcarErro(ev.target.name, ''); });
    if (AGENCIAS) form.elements.forma.addEventListener('change', function () {
      var cartao = form.elements.forma.value === 'cartao';
      form.elements.documento.required = !cartao;
      form.elements.documento.closest('.lp-lead-f').hidden = cartao;
      marcarErro('documento', '');
    });
    form.addEventListener('submit', function (ev) { ev.preventDefault(); enviar(); });
  }
  function irPara(n) {
    passoAtual = n;
    modal.querySelector('.lp-step1').hidden = n !== 1;
    modal.querySelector('.lp-step2').hidden = n !== 2;
    modal.querySelector('.lp-lead-card').classList.toggle('lp-wide', n === 2 && pagamento && pagamento.modo === 'stripe');
    Array.prototype.forEach.call(modal.querySelectorAll('.lp-steps li'), function (li) {
      var p = +li.getAttribute('data-passo');
      li.className = p === n ? 'on' : p < n ? 'ok' : '';
      if (p === n) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    });
    if (n === 1) { encerrarPagamento(); var b = form.querySelector('.lp-lead-ir'); b.classList.remove('lp-loading'); b.removeAttribute('aria-busy'); b.innerHTML = esc(T.continuar) + ' · ' + esc(precoTxt); ocupado = false; }
  }
  function abrir(origem) {
    montar();
    ultimoFoco = origem;
    modal.hidden = false;
    document.documentElement.style.overflow = 'hidden';
    if (passoAtual === 2 && pagamento) return; // Pix/Stripe em andamento: volta para ele
    irPara(1);
    var vazio = CAMPOS_LEAD.filter(function (c) { return !form.elements[c.id].value.trim(); })[0];
    setTimeout(function () { form.elements[vazio ? vazio.id : 'nome'].focus(); }, 30);
  }
  function fechar() {
    if (!modal) return;
    modal.hidden = true;
    document.documentElement.style.overflow = '';
    if (ultimoFoco && ultimoFoco.focus) ultimoFoco.focus();
  }
  function marcarErro(campo, msg) {
    if (!form || !form.elements[campo]) return;
    var span = document.getElementById('lp-lead-e-' + campo);
    if (span) span.textContent = msg || '';
    form.elements[campo].setAttribute('aria-invalid', msg ? 'true' : 'false');
  }
  function lerForm() {
    var d = {};
    CAMPOS_LEAD.forEach(function (c) { d[c.id] = form.elements[c.id].value.replace(/\s+/g, ' ').trim(); });
    var dig = soDigitos(d.telefone).length, doc = soDigitos(d.documento);
    var invalidos = {
      nome: d.nome.length < 2,
      email: !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(d.email),
      pais: PAISES.indexOf(d.pais) < 0,
      telefone: dig < 8 || dig > 15,
      documento: PIX && !(AGENCIAS && form.elements.forma.value === 'cartao') && !(cpfOk(doc) || cnpjOk(doc))
    };
    var primeiro = null;
    CAMPOS_LEAD.forEach(function (c) {
      marcarErro(c.id, invalidos[c.id] ? T.erros[c.id] : '');
      if (invalidos[c.id] && !primeiro) primeiro = c.id;
    });
    if (primeiro) { form.elements[primeiro].focus(); return null; }
    return d;
  }

  /* ── Botões de compra → pop-up ── */
  var ocupado = false;
  document.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('[data-checkout]');
    if (!btn) return;
    e.preventDefault();
    abrir(btn);
  });

  function pedirCheckout(lead, extra) {
    var eventId = novoId();
    gravar('rycs_lp_eid', eventId);
    rastrear('InitiateCheckout', { value: VALOR, currency: MOEDA, content_ids: ['lp_' + OFERTA], content_type: 'product', num_items: 1 }, eventId);
    var corpo = {
      oferta: OFERTA, eventId: eventId, visitanteId: vid, origem: origem, lead: lead,
      meta: { eventId: eventId, fbp: cookie('_fbp'), fbc: cookie('_fbc'), consentimento: consente() }
    };
    for (var k in extra) corpo[k] = extra[k];
    return fetch(API_CHECKOUT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j, eventId: eventId }; }); });
  }

  function enviar() {
    if (ocupado) return;
    var lead = lerForm();
    if (!lead) return;
    gravar('rycs_lp_lead', JSON.stringify(lead));
    ocupado = true;
    var btn = form.querySelector('.lp-lead-ir');
    var original = btn.innerHTML;
    btn.classList.add('lp-loading');
    btn.setAttribute('aria-busy', 'true');
    btn.innerHTML = TXT_ABRINDO;
    function falhou(msg, campo) {
      ocupado = false;
      btn.classList.remove('lp-loading');
      btn.removeAttribute('aria-busy');
      btn.innerHTML = original;
      if (campo && form.elements[campo]) { marcarErro(campo, msg); form.elements[campo].focus(); }
      else avisar(msg || TXT_ERRO);
    }
    pedirCheckout(lead, { embutido: true, forma: AGENCIAS ? form.elements.forma.value : undefined }).then(function (res) {
      var j = res.j || {};
      if (!res.ok) return falhou(j.error, j.campo);
      if (j.modo === 'pix' && j.pix) return mostrarPix(j, res.eventId);
      if (j.modo === 'stripe' && j.clientSecret && j.chavePublica) return mostrarStripe(j, res.eventId, falhou);
      if (j.url && URL_CHECKOUT.test(j.url)) { location.href = j.url; return; }
      falhou(j.error);
    }).catch(function () { falhou(); });
  }

  /* ── Passo 2: Pix (reais) ── */
  function mostrarPix(j, eventId) {
    pagamento = { eventId: eventId, sessionId: j.sessionId, modo: 'pix' };
    var p = j.pix || {};
    var area = modal.querySelector('.lp-pay');
    area.innerHTML =
      '<div class="lp-pix">' +
        '<h4>' + esc(T.pixTitulo) + ' · ' + esc(precoTxt) + '</h4>' +
        '<p class="lp-lead-sub">' + esc(T.pixInstr) + '</p>' +
        (p.qrCode ? '<img class="lp-pix-qr" alt="QR code Pix" src="data:image/png;base64,' + esc(p.qrCode) + '">' : '') +
        (p.copiaECola ? '<label class="lp-pix-l" for="lp-pix-code">Pix copia e cola</label><textarea id="lp-pix-code" class="lp-pix-code" readonly rows="3">' + esc(p.copiaECola) + '</textarea>' +
          '<button type="button" class="lp-modal-btn" data-copiar>' + esc(T.copiar) + '</button>' : '') +
        (!p.qrCode && !p.copiaECola && p.invoiceUrl ? '<a class="lp-modal-btn lp-pix-link" href="' + esc(p.invoiceUrl) + '" target="_blank" rel="noopener">' + esc(T.pixTitulo) + '</a>' : '') +
        '<p class="lp-pix-wait"><i class="lp-spin" aria-hidden="true"></i>' + esc(T.aguardando) + '</p>' +
        '<button type="button" class="lp-link-cartao" data-cartao>' + esc(T.cartao) + '</button>' +
      '</div>';
    irPara(2);
    var code = area.querySelector('.lp-pix-code');
    if (code) code.addEventListener('focus', function () { code.select(); });
    var tentativas = 0;
    pagamento.timer = setInterval(function () {
      if (++tentativas > 720) return clearInterval(pagamento.timer); // 1 hora
      fetch(API_CHECKOUT + '/status?id=' + encodeURIComponent(j.sessionId) + '&e=' + encodeURIComponent(eventId), { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (s) { if (s && s.pago) pago(eventId, j.sessionId); })
        .catch(function () {});
    }, 5000);
    var foco = area.querySelector('[data-copiar]') || area.querySelector('[data-voltar]');
    if (foco) foco.focus();
  }
  function copiarPix(btn) {
    var code = modal.querySelector('.lp-pix-code');
    if (!code) return;
    var feito = function () { btn.textContent = T.copiado; setTimeout(function () { btn.textContent = T.copiar; }, 2500); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code.value).then(feito, function () { code.select(); document.execCommand('copy'); feito(); });
    else { code.select(); document.execCommand('copy'); feito(); }
  }
  function pagarComCartao(btn) {
    var lead = lerForm();
    if (!lead) { irPara(1); return; }
    btn.disabled = true;
    btn.textContent = TXT_ABRINDO;
    pedirCheckout(lead, { forma: 'cartao' }).then(function (res) {
      if (res.ok && res.j && res.j.url && URL_CHECKOUT.test(res.j.url)) location.href = res.j.url;
      else { btn.disabled = false; btn.textContent = T.cartao; avisar((res.j && res.j.error) || TXT_ERRO); }
    }).catch(function () { btn.disabled = false; btn.textContent = T.cartao; avisar(TXT_ERRO); });
  }

  /* ── Passo 2: Stripe embutida (dólar) ── */
  var stripeJs = null;
  function carregarStripe() {
    if (window.Stripe) return Promise.resolve(window.Stripe);
    if (!stripeJs) {
      stripeJs = new Promise(function (ok, falha) {
        var s = document.createElement('script');
        s.src = 'https://js.stripe.com/endive/stripe.js'; // versão da API da conta (embedded_page)
        s.async = true;
        s.onload = function () { window.Stripe ? ok(window.Stripe) : falha(new Error('stripe')); };
        s.onerror = function () { stripeJs = null; falha(new Error('stripe')); };
        document.head.appendChild(s);
      });
    }
    return stripeJs;
  }
  function mostrarStripe(j, eventId, falhou) {
    pagamento = { eventId: eventId, sessionId: j.sessionId, modo: 'stripe' };
    var area = modal.querySelector('.lp-pay');
    area.innerHTML = '<div class="lp-stripe" id="lp-stripe"><p class="lp-pix-wait"><i class="lp-spin" aria-hidden="true"></i>' + esc(T.carregando) + '</p></div>';
    irPara(2);
    carregarStripe().then(function (Stripe) {
      var stripe = Stripe(j.chavePublica);
      var criar = (stripe.createEmbeddedCheckoutPage || stripe.initEmbeddedCheckout).bind(stripe);
      return criar({
        fetchClientSecret: function () { return Promise.resolve(j.clientSecret); },
        onComplete: function () { pago(eventId, j.sessionId); }
      });
    }).then(function (checkout) {
      if (!pagamento || pagamento.sessionId !== j.sessionId) { checkout.destroy(); return; }
      pagamento.stripeCheckout = checkout;
      area.querySelector('#lp-stripe').innerHTML = '';
      checkout.mount('#lp-stripe');
    }).catch(function () {
      irPara(1);
      falhou(T.erroPag);
    });
  }

  function encerrarPagamento() {
    if (!pagamento) return;
    if (pagamento.timer) clearInterval(pagamento.timer);
    if (pagamento.stripeCheckout) { try { pagamento.stripeCheckout.destroy(); } catch (e) { /* já desmontado */ } }
    pagamento = null;
    if (modal) modal.querySelector('.lp-pay').innerHTML = '';
  }

  /* ── Pago: agradecimento + Purchase (uma vez) ── */
  function pago(eventId, sessionId) {
    if (pagamento && pagamento.timer) clearInterval(pagamento.timer);
    var marca = 'rycs_lp_pago_' + String(sessionId).slice(-24);
    if (!ler(marca)) {
      gravar(marca, '1');
      rastrear('Purchase', { value: VALOR, currency: MOEDA, content_ids: ['lp_' + OFERTA], content_type: 'product', num_items: 1 }, eventId);
    }
    if (pagamento && pagamento.stripeCheckout) { try { pagamento.stripeCheckout.destroy(); } catch (e) { /* já desmontado */ } }
    pagamento = null;
    passoAtual = 1;
    if (modal) { modal.hidden = true; modal.querySelector('.lp-pay').innerHTML = ''; }
    var obrigado = document.getElementById('lp-thanks');
    if (obrigado) {
      obrigado.hidden = false;
      var b = document.getElementById('lp-thanks-close');
      if (b) { b.focus(); b.onclick = function () { obrigado.hidden = true; document.documentElement.style.overflow = ''; }; }
    } else {
      document.documentElement.style.overflow = '';
    }
  }

  // Voltar da Stripe pelo botão "voltar" do navegador restaura a página do cache.
  window.addEventListener('pageshow', function (ev) {
    if (ev.persisted && document.querySelector('.lp-loading')) location.reload();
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
