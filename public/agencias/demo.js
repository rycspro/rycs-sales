/* ══════════════════════════════════════════════════════════
   RYCS /agencias — 15 microtelas interativas e gamificadas
   ----------------------------------------------------------
   • 100% no navegador: sem IA, sem API, sem banco, sem cobrança.
   • Perfis, empresas e valores são fictícios e ilustrativos.
   • Sem duplicidade: contratos (C#) e oportunidades (O#) têm ID
     único numa mesma operação simulada. O painel global soma a
     UNIÃO dos IDs, então a mesma venda nunca entra duas vezes.
   ══════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var root = document.getElementById('rycs-demo');
  if (!root) return;

  var REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var SPEED = REDUCED ? 0.08 : 1;

  /* ── Config central ─────────────────────────────────────── */
  var TICKETS = [500, 1000, 2500, 5000, 10000];
  var DEFAULT_TICKET = 1000;
  var HOURLY_COST = 20; // custo hipotético por hora manual (US$)

  var CARDS = [
    { id: 'marketplace', name: 'Global Sales Marketplace', copy: 'Seu próximo time de vendas já está aqui.', tag: 'Marketplace', mount: mMarketplace },
    { id: 'campaign', name: 'Sales Campaign Builder', copy: 'Crie uma campanha. Imagine novos clientes chegando.', tag: 'Campanhas', mount: mCampaign },
    { id: 'performance', name: 'Performance Sales', copy: 'Pague pelo que sua operação produzir.', tag: 'Resultados', mount: mPerformance },
    { id: 'leadfinder', name: 'Lead Finder', copy: 'Encontre seus próximos clientes em segundos.', tag: 'Prospecção', mount: mLeadFinder },
    { id: 'dialer', name: 'Sales Dialer', copy: 'Transforme ligações em reuniões comerciais.', tag: 'Discadora', mount: mDialer },
    { id: 'hub', name: 'Conversation Hub', copy: 'Transforme conversas em clientes.', tag: 'Conversas', mount: mHub },
    { id: 'crm', name: 'Smart CRM', copy: 'Veja oportunidades se transformando em dinheiro.', tag: 'CRM', mount: mCrm },
    { id: 'intel', name: 'Sales Intelligence', copy: 'Descubra o que dizer para fechar mais vendas.', tag: 'Inteligência', mount: mIntel },
    { id: 'automation', name: 'Business Automation', copy: 'Automatize tarefas. Recupere seu tempo.', tag: 'Automações', mount: mAutomation },
    { id: 'team', name: 'Team Manager', copy: 'Aumente sua capacidade comercial sem aumentar sua rotina.', tag: 'Equipe', mount: mTeam },
    { id: 'tracker', name: 'Performance Tracker', copy: 'Acompanhe suas metas se transformando em resultados.', tag: 'Metas', mount: mTracker },
    { id: 'academy', name: 'Business Academy', copy: 'Uma equipe mais preparada pode vender mais.', tag: 'Treinamento', mount: mAcademy },
    { id: 'calendar', name: 'Business Calendar', copy: 'Uma agenda cheia de novas oportunidades.', tag: 'Agenda', mount: mCalendar },
    { id: 'booking', name: 'Smart Booking', copy: 'Seu próximo cliente pode agendar sozinho.', tag: 'Agendamento', mount: mBooking },
    { id: 'verify', name: 'Sales Verification', copy: 'Proteja seu investimento comercial.', tag: 'Auditoria', mount: mVerify }
  ];

  /* ── Estado global ──────────────────────────────────────── */
  var S = { ticket: DEFAULT_TICKET, tried: {}, claims: {}, totals: { contracts: 0, opps: 0, savings: 0 } };
  var ticketListeners = [];

  /* ── Utilidades ─────────────────────────────────────────── */
  var nf = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  var intf = new Intl.NumberFormat('pt-BR');
  function usd(v) { return nf.format(Math.round(v || 0)); }
  function num(v) { return intf.format(Math.round(v || 0)); }
  function short(v) { return v >= 1000 ? 'US$ ' + (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + 'k' : usd(v); }
  function range(a, b) { var out = []; for (var i = a; i <= b; i++) out.push(i); return out; }
  function C(ids) { return ids.map(function (i) { return 'C' + i; }); }
  function O(ids) { return ids.map(function (i) { return 'O' + i; }); }
  function el(html) { var t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; }
  function q(ctx, sel) { return ctx.querySelector(sel); }
  function qa(ctx, sel) { return Array.prototype.slice.call(ctx.querySelectorAll(sel)); }
  var ICON_CHECK = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
  var ICON_X = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
  var ICON_PHONE = '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z"/></svg>';
  var ICON_HAND = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V11"/><path d="M12 10.5V9a1.5 1.5 0 0 1 3 0v2"/><path d="M15 10.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1a6 6 0 0 1-5.2-3l-2.1-3.7a1.5 1.5 0 0 1 2.6-1.5L9 15"/></svg>';
  var ICON_BOLT = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>';

  function animateNum(node, to, fmt) {
    fmt = fmt || usd;
    if (node._raf) cancelAnimationFrame(node._raf);
    var from = node._v || 0;
    if (REDUCED || from === to) { node._v = to; node.textContent = fmt(to); return; }
    var t0 = performance.now(), dur = 650;
    function f(now) {
      var p = Math.min((now - t0) / dur, 1), e = 1 - Math.pow(1 - p, 3);
      var v = from + (to - from) * e;
      node.textContent = fmt(v);
      if (p < 1) node._raf = requestAnimationFrame(f); else { node._v = to; node.textContent = fmt(to); }
    }
    node._raf = requestAnimationFrame(f);
  }

  /* ── Painel global ─────────────────────────────────────── */
  var panel = {
    rev: q(root, '[data-g="rev"]'), sav: q(root, '[data-g="sav"]'), opp: q(root, '[data-g="opp"]'),
    tried: q(root, '[data-g="tried"]'), prog: q(root, '[data-g="prog"]'),
    hud: q(root, '.dm-hud'), toasts: q(root, '.dm-toasts'), final: q(root, '.dm-final')
  };

  function recompute() {
    var cs = {}, os = {}, sav = 0;
    Object.keys(S.claims).forEach(function (k) {
      var c = S.claims[k];
      (c.contracts || []).forEach(function (id) { cs[id] = 1; });
      (c.opps || []).forEach(function (id) { os[id] = 1; });
      sav += c.savings || 0;
    });
    var prev = S.totals;
    S.totals = { contracts: Object.keys(cs).length, opps: Object.keys(os).length, savings: sav };
    renderPanel();
    return { contracts: S.totals.contracts - prev.contracts, opps: S.totals.opps - prev.opps, savings: S.totals.savings - prev.savings };
  }

  function renderPanel() {
    var rev = S.totals.contracts * S.ticket;
    var n = Object.keys(S.tried).length;
    animateNum(panel.rev, rev);
    animateNum(panel.sav, S.totals.savings);
    animateNum(panel.opp, S.totals.opps, num);
    panel.tried.textContent = n + '/15';
    panel.prog.style.width = (n / 15 * 100) + '%';
    qa(panel.hud, '[data-h]').forEach(function (h) {
      var k = h.getAttribute('data-h');
      h.textContent = k === 'rev' ? usd(rev) : k === 'sav' ? usd(S.totals.savings) : n + '/15';
    });
    if (n === 15 && !panel.final.classList.contains('on')) {
      panel.final.classList.add('on');
      toast('Operação comercial completa na simulação!', '15/15', 'info');
    }
  }

  function toast(text, strong, kind) {
    var t = el('<div class="dm-toast ' + (kind || '') + '">' + (strong ? '<b>' + strong + '</b>' : '') + '<span>' + text + '</span></div>');
    qa(panel.toasts, '.dm-toast').forEach(function (o) { if (q(o, 'span').textContent === text) o.remove(); });
    panel.toasts.appendChild(t);
    while (panel.toasts.children.length > 3) panel.toasts.removeChild(panel.toasts.firstChild);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 3300);
  }

  /* HUD flutuante: aparece quando o painel sai da tela e a seção está visível */
  (function () {
    if (!('IntersectionObserver' in window)) return;
    var panelVisible = true, sectionVisible = false;
    function upd() { panel.hud.classList.toggle('on', sectionVisible && !panelVisible && Object.keys(S.tried).length > 0); }
    new IntersectionObserver(function (es) { panelVisible = es[0].isIntersecting; upd(); }).observe(q(root, '.dm-panel'));
    new IntersectionObserver(function (es) { sectionVisible = es[0].isIntersecting; upd(); }, { rootMargin: '-20% 0px -20% 0px' }).observe(q(root, '.dm-grid'));
    panel._upd = upd;
  })();

  /* ── Ticket médio ───────────────────────────────────────── */
  (function () {
    var wrap = q(root, '.dm-ticket-opts');
    var custom = q(root, '.dm-custom'), input = q(root, '#dm-ticket-custom');
    TICKETS.forEach(function (v) {
      var b = el('<button type="button" class="dm-pill" aria-pressed="' + (v === DEFAULT_TICKET) + '" data-v="' + v + '">' + usd(v) + '</button>');
      wrap.appendChild(b);
    });
    var cb = el('<button type="button" class="dm-pill" aria-pressed="false" data-v="custom">Personalizado</button>');
    wrap.appendChild(cb);
    wrap.addEventListener('click', function (e) {
      var b = e.target.closest('[data-v]'); if (!b) return;
      qa(wrap, '[data-v]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      if (b.getAttribute('data-v') === 'custom') {
        custom.classList.add('on'); input.value = S.ticket; input.focus(); return;
      }
      custom.classList.remove('on');
      setTicket(Number(b.getAttribute('data-v')));
    });
    input.addEventListener('input', function () {
      var v = Math.round(Number(input.value));
      if (v >= 50 && v <= 1000000) setTicket(v);
    });
  })();

  function setTicket(v) {
    if (v === S.ticket) return;
    S.ticket = v;
    ticketListeners.forEach(function (fn) { try { fn(); } catch (e) { /* noop */ } });
    renderPanel();
  }

  /* ── Montagem dos cards ─────────────────────────────────── */
  var grid = q(root, '.dm-grid');
  CARDS.forEach(function (cfg, i) {
    var n = String(i + 1).padStart(2, '0');
    var card = el(
      '<article class="dm-card" id="dm-' + cfg.id + '">' +
        '<div class="dm-chead"><span class="dm-num">' + n + '</span><span class="dm-state">Interativo</span></div>' +
        '<h3 class="dm-name">' + cfg.name + '</h3>' +
        '<p class="dm-copy">' + cfg.copy + '</p>' +
        '<div class="dm-try"><span class="dm-try-ico" aria-hidden="true">' + ICON_HAND + '</span><span class="dm-try-txt">Faça a simulação aqui</span></div>' +
        '<div class="dm-screen">' +
          '<div class="dm-sbar"><span class="dm-logo"><i></i>RYCS <em>· ' + cfg.tag + '</em></span>' +
          '<button type="button" class="dm-reset" aria-label="Reiniciar ' + cfg.name + '">Reiniciar</button></div>' +
          '<div class="dm-body"><div class="dm-loading">Carregando…</div></div>' +
          '<div class="dm-res" aria-live="polite"><small></small><strong class="zero">' + usd(0) + '</strong><span></span></div>' +
          '<div class="dm-flag">Demonstração interativa — cenário ilustrativo</div>' +
        '</div>' +
      '</article>'
    );
    grid.appendChild(card);
    cfg.card = card;
  });

  function makeCtx(cfg) {
    var card = cfg.card, screen = q(card, '.dm-screen');
    var res = q(card, '.dm-res'), resL = q(res, 'small'), resV = q(res, 'strong'), resD = q(res, 'span');
    var timers = [], tl = [];
    var ctx = {
      card: card, screen: screen, body: q(card, '.dm-body'),
      later: function (ms, fn) { var id = setTimeout(fn, Math.max(0, ms * SPEED)); timers.push(id); return id; },
      every: function (ms, fn) { var id = setInterval(fn, ms); timers.push(id); return id; },
      clear: function () { timers.forEach(function (t) { clearTimeout(t); clearInterval(t); }); timers = []; },
      result: function (label, value, detail, kind) {
        res.classList.toggle('saving', kind === 'saving');
        resL.textContent = label;
        resD.textContent = detail || '';
        resV.classList.toggle('zero', !value);
        animateNum(resV, value || 0);
      },
      bump: function () { resV.classList.remove('bump'); void resV.offsetWidth; resV.classList.add('bump'); },
      float: function (text, blue) {
        if (REDUCED) return;
        var f = el('<div class="dm-float' + (blue ? ' b' : '') + '" aria-hidden="true">' + text + '</div>');
        screen.appendChild(f); setTimeout(function () { f.remove(); }, 1550);
        burst(screen, blue);
      },
      claim: function (c) { S.claims[cfg.id] = c; return recompute(); },
      tried: function () {
        if (S.tried[cfg.id]) return;
        S.tried[cfg.id] = 1; card.classList.add('done');
        q(card, '.dm-state').textContent = 'Experimentado';
        q(card, '.dm-try-txt').textContent = 'Simulação feita · teste outras opções';
        q(card, '.dm-try-ico').innerHTML = ICON_CHECK;
        renderPanel(); if (panel._upd) panel._upd();
      },
      onTicket: function (fn) { tl.push(fn); },
      _tl: tl
    };
    return ctx;
  }

  function burst(screen, blue) {
    var colors = blue ? ['#1764ed', '#50a0ff', '#9cc3ff'] : ['#16a34a', '#34c46e', '#f5c542'];
    for (var i = 0; i < 10; i++) {
      var a = Math.random() * Math.PI * 2, d = 30 + Math.random() * 40;
      var s = el('<i class="dm-spark" aria-hidden="true"></i>');
      s.style.right = '60px'; s.style.bottom = '84px';
      s.style.background = colors[i % 3];
      s.style.setProperty('--dx', Math.cos(a) * d + 'px');
      s.style.setProperty('--dy', Math.sin(a) * d - 20 + 'px');
      screen.appendChild(s);
      (function (n) { setTimeout(function () { n.remove(); }, 850); })(s);
    }
  }

  /* Comunica receita nova (ou já contabilizada) de forma honesta */
  function announceSale(ctx, delta, amount) {
    ctx.float('+' + usd(amount));
    ctx.bump();
    if (delta.contracts > 0) toast('em receita simulada!', '+' + usd(delta.contracts * S.ticket));
    else toast('já contado no painel, sem duplicar.', 'Contrato fechado!', 'info');
  }

  function mount(cfg) {
    if (cfg.mounted) return;
    cfg.mounted = true;
    var ctx = makeCtx(cfg);
    cfg.ctx = ctx;
    ticketListeners.push(function () { ctx._tl.forEach(function (fn) { fn(); }); });
    ctx.body.innerHTML = '';
    cfg.mount(ctx);
    q(cfg.card, '.dm-reset').addEventListener('click', function () {
      ctx.clear();
      ctx._tl.length = 0;
      delete S.claims[cfg.id];
      recompute();
      ctx.body.innerHTML = '';
      cfg.mount(ctx);
    });
  }

  if ('IntersectionObserver' in window) {
    var mio = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        var cfg = CARDS.filter(function (c) { return c.card === e.target; })[0];
        if (cfg) mount(cfg);
        mio.unobserve(e.target);
      });
    }, { rootMargin: '400px 0px' });
    CARDS.forEach(function (c) { mio.observe(c.card); });
  } else {
    CARDS.forEach(mount);
  }

  /* Helpers de UI */
  function steps(labels, winLast) {
    return '<div class="dm-steps">' + labels.map(function (l, i) {
      return '<div class="dm-step' + (winLast && i === labels.length - 1 ? ' win' : '') + '"><i>' + (i + 1) + '</i><span>' + l + '</span></div>';
    }).join('') + '</div>';
  }
  function setStep(wrap, idx) { // idx = etapa atual (as anteriores ficam ok)
    qa(wrap, '.dm-step').forEach(function (s, i) {
      s.classList.toggle('ok', i < idx);
      s.classList.toggle('on', i === idx);
      q(s, 'i').innerHTML = i < idx ? ICON_CHECK : String(i + 1);
    });
  }
  function select(id, label, opts, val) {
    return '<div class="dm-f"><label for="' + id + '">' + label + '</label><select id="' + id + '">' +
      opts.map(function (o) { var v = Array.isArray(o) ? o[0] : o, t = Array.isArray(o) ? o[1] : o; return '<option value="' + v + '"' + (String(v) === String(val) ? ' selected' : '') + '>' + t + '</option>'; }).join('') +
      '</select></div>';
  }

  /* ══════════════════════════════════════════════════════
     01 — Global Sales Marketplace
     ══════════════════════════════════════════════════════ */
  function mMarketplace(ctx) {
    var P = [
      { name: 'Sarah M.', ini: 'SM', where: 'Estados Unidos', role: 'SDR', contacts: 40, meet: 5, sales: 2, c: [1, 2], o: [1, 5] },
      { name: 'Michael T.', ini: 'MT', where: 'Reino Unido', role: 'BDR', contacts: 60, meet: 8, sales: 3, c: [3, 5], o: [6, 13] },
      { name: 'Emily R.', ini: 'ER', where: 'Dubai', role: 'Closer', contacts: 90, meet: 12, sales: 5, c: [6, 10], o: [14, 25] }
    ];
    var on = {};
    ctx.body.innerHTML =
      '<div><div class="dm-h">Ative seu time</div><div class="dm-hint">Perfis fictícios de demonstração.</div></div>' +
      '<div class="dm-list">' + P.map(function (p, i) {
        return '<div class="dm-item"><div class="dm-av">' + p.ini + '</div><div class="dm-sp"><div class="dm-b">' + p.name + ' <span class="dm-tag b">' + p.role + '</span></div>' +
          '<div class="dm-s" data-act="' + i + '">' + p.where + '</div></div>' +
          '<button type="button" class="dm-btn sm" data-p="' + i + '" aria-pressed="false">Ativar</button></div>';
      }).join('') + '</div>' +
      '<div class="dm-stats dm-mt"><div class="dm-stat"><small>Contatos</small><b data-k="c">0</b></div><div class="dm-stat"><small>Reuniões</small><b data-k="m">0</b></div><div class="dm-stat"><small>Vendas</small><b data-k="s">0</b></div></div>';

    function totals() {
      var t = { c: 0, m: 0, s: 0, cs: [], os: [] };
      P.forEach(function (p, i) { if (on[i] === 2) { t.c += p.contacts; t.m += p.meet; t.s += p.sales; t.cs = t.cs.concat(range(p.c[0], p.c[1])); t.os = t.os.concat(range(p.o[0], p.o[1])); } });
      return t;
    }
    function paint() {
      var t = totals();
      animateNum(q(ctx.body, '[data-k="c"]'), t.c, num);
      animateNum(q(ctx.body, '[data-k="m"]'), t.m, num);
      animateNum(q(ctx.body, '[data-k="s"]'), t.s, num);
      var n = Object.keys(on).filter(function (k) { return on[k] === 2; }).length;
      ctx.result('Faturamento simulado', t.s * S.ticket, n ? n + (n > 1 ? ' profissionais' : ' profissional') + ' · ' + t.s + ' vendas no cenário' : 'Ative um profissional para simular.');
      return ctx.claim({ contracts: C(t.cs), opps: O(t.os) });
    }
    ctx.body.addEventListener('click', function (e) {
      var b = e.target.closest('[data-p]'); if (!b) return;
      var i = Number(b.getAttribute('data-p')), p = P[i], line = q(ctx.body, '[data-act="' + i + '"]');
      if (on[i] === 2) { // desativar
        delete on[i]; b.className = 'dm-btn sm'; b.textContent = 'Ativar'; b.setAttribute('aria-pressed', 'false');
        line.textContent = p.where; paint(); return;
      }
      if (on[i] === 1) return;
      on[i] = 1; b.disabled = true; b.textContent = 'Ativando…';
      line.innerHTML = '<span class="dm-muted">Prospectando…</span>';
      ctx.later(450, function () { line.innerHTML = p.contacts + ' contatos · <b>' + p.meet + ' reuniões</b>'; });
      ctx.later(950, function () {
        on[i] = 2; b.disabled = false; b.className = 'dm-btn sm ok'; b.innerHTML = ICON_CHECK + ' Ativo'; b.setAttribute('aria-pressed', 'true');
        line.innerHTML = p.meet + ' reuniões · <b class="dm-green">' + p.sales + ' vendas</b>';
        var d = paint(); ctx.tried();
        ctx.float('+' + usd(p.sales * S.ticket)); ctx.bump();
        if (d.contracts > 0) toast(p.name + ' ativada(o) na simulação', '+' + usd(d.contracts * S.ticket));
      });
    });
    ctx.onTicket(paint);
    paint();
  }

  /* ══════════════════════════════════════════════════════
     02 — Sales Campaign Builder
     ══════════════════════════════════════════════════════ */
  function mCampaign(ctx) {
    ctx.body.innerHTML =
      '<div class="dm-fields">' +
        select('cp-country', 'País', ['Estados Unidos', 'Reino Unido', 'Dubai', 'Canadá', 'Austrália'], 'Estados Unidos') +
        select('cp-seg', 'Segmento', ['Clínicas', 'Imobiliárias', 'Advocacia', 'SaaS B2B', 'E-commerce'], 'Clínicas') +
        select('cp-leads', 'Meta de leads', [[50, '50 leads'], [100, '100 leads'], [200, '200 leads'], [500, '500 leads']], 100) +
        select('cp-sellers', 'Vendedores', [[1, '1 vendedor'], [2, '2 vendedores'], [3, '3 vendedores'], [5, '5 vendedores']], 2) +
        '<div class="wide">' + select('cp-goal', 'Objetivo comercial', [['meet', 'Agendar reuniões'], ['sale', 'Fechar vendas']], 'sale') + '</div>' +
      '</div>' +
      '<button type="button" class="dm-btn full" data-go>Ativar campanha simulada</button>' +
      '<div class="dm-funnel">' +
        '<div class="dm-fs" data-st="0"><span>Leads</span><div class="dm-bar"><i></i></div><b>0</b></div>' +
        '<div class="dm-fs" data-st="1"><span>Reuniões</span><div class="dm-bar"><i></i></div><b>0</b></div>' +
        '<div class="dm-fs" data-st="2"><span>Vendas</span><div class="dm-bar g"><i></i></div><b>0</b></div>' +
      '</div>' +
      '<div class="dm-tiny dm-mt" data-eta></div>';
    var go = q(ctx.body, '[data-go]'), done = false;
    function v(id) { return q(ctx.body, '#' + id).value; }
    function calc() {
      var leads = Number(v('cp-leads')), meet = Math.round(leads * 0.2), sales = Math.round(meet * 0.4);
      var sellers = Number(v('cp-sellers')), days = Math.max(1, Math.ceil(leads / (sellers * 8)));
      return { leads: leads, meet: meet, sales: sales, days: days, sellers: sellers };
    }
    function hl() {
      var g = v('cp-goal');
      qa(ctx.body, '.dm-fs').forEach(function (r, i) { r.classList.toggle('hl', (g === 'meet' && i === 1) || (g === 'sale' && i === 2)); });
    }
    function reset() {
      done = false; ctx.clear(); go.disabled = false; go.className = 'dm-btn full'; go.textContent = 'Ativar campanha simulada';
      qa(ctx.body, '.dm-fs').forEach(function (r) { q(r, 'i').style.width = '0'; animateNum(q(r, 'b'), 0, num); });
      q(ctx.body, '[data-eta]').textContent = '';
      ctx.result('Faturamento simulado', 0, 'Configure e ative a campanha.');
      ctx.claim({});
      hl();
    }
    qa(ctx.body, 'select').forEach(function (s) { s.addEventListener('change', reset); });
    go.addEventListener('click', function () {
      var c = calc(), vals = [c.leads, c.meet, c.sales];
      go.disabled = true; go.textContent = 'Campanha em andamento…';
      qa(ctx.body, '.dm-fs').forEach(function (r, i) {
        ctx.later(i * 700, function () {
          q(r, 'i').style.width = (i === 0 ? 100 : i === 1 ? 60 : 30) + '%';
          animateNum(q(r, 'b'), vals[i], num);
        });
      });
      ctx.later(2200, function () {
        done = true; go.className = 'dm-btn full ok'; go.innerHTML = ICON_CHECK + ' Campanha concluída';
        q(ctx.body, '[data-eta]').textContent = v('cp-seg') + ' · ' + v('cp-country') + ' · ~' + c.days + ' dias com ' + c.sellers + (c.sellers > 1 ? ' vendedores' : ' vendedor') + ' (simulação acelerada)';
        var d = paint(); ctx.tried(); announceSale(ctx, d, c.sales * S.ticket);
      });
    });
    function paint() {
      if (!done) return ctx.claim({});
      var c = calc();
      ctx.result('Faturamento simulado', c.sales * S.ticket, c.leads + ' leads → ' + c.meet + ' reuniões → ' + c.sales + ' vendas');
      return ctx.claim({ contracts: C(range(1, c.sales)), opps: O(range(1, c.meet)) });
    }
    ctx.onTicket(paint);
    reset();
  }

  /* ══════════════════════════════════════════════════════
     03 — Performance Sales
     ══════════════════════════════════════════════════════ */
  function mPerformance(ctx) {
    var T = [['Contato efetivo', 2], ['Lead qualificado', 8], ['Reunião realizada', 15], ['Venda realizada', 25]];
    var COST = T.reduce(function (s, t) { return s + t[1]; }, 0);
    var stage = 0;
    ctx.body.innerHTML =
      '<div><div class="dm-h">Oportunidade #A</div><div class="dm-hint">Valide cada entrega e pague só por ela.</div></div>' +
      '<div class="dm-bar"><i data-prog></i></div>' +
      '<div class="dm-list">' + T.map(function (t, i) {
        return '<div class="dm-item"><div class="dm-sp"><div class="dm-b">' + t[0] + '</div><div class="dm-s">Custo da entrega: ' + usd(t[1]) + '</div></div>' +
          '<button type="button" class="dm-btn sm" data-t="' + i + '">Validar</button></div>';
      }).join('') + '</div>' +
      '<div class="dm-stats two dm-mt"><div class="dm-stat"><small>Investimento comercial</small><b data-k="inv">' + usd(0) + '</b></div>' +
      '<div class="dm-stat"><small>ROI comercial simulado</small><b data-k="roi">—</b></div></div>' +
      '<div class="dm-line"><span>Receita menos custo comercial*</span><b data-k="net">' + usd(0) + '</b></div>' +
      '<div class="dm-tiny">*Não é lucro líquido: não considera impostos, entrega do serviço e demais custos.</div>';
    function paint() {
      var inv = T.slice(0, stage).reduce(function (s, t) { return s + t[1]; }, 0);
      var sold = stage === T.length, rev = sold ? S.ticket : 0;
      qa(ctx.body, '[data-t]').forEach(function (b, i) {
        b.disabled = i !== stage;
        if (i < stage) { b.className = 'dm-btn sm ok'; b.innerHTML = ICON_CHECK + ' Validado'; }
        else { b.className = 'dm-btn sm' + (i === stage ? '' : ' soft'); b.textContent = 'Validar'; }
      });
      q(ctx.body, '[data-prog]').style.width = (stage / T.length * 100) + '%';
      animateNum(q(ctx.body, '[data-k="inv"]'), inv);
      animateNum(q(ctx.body, '[data-k="net"]'), sold ? rev - COST : 0);
      q(ctx.body, '[data-k="roi"]').textContent = sold ? num((rev - COST) / COST * 100) + '%' : '—';
      ctx.result('Receita simulada', rev, sold ? 'Investimento comercial ' + usd(COST) + ' · ROI simulado ' + num((rev - COST) / COST * 100) + '%' : 'Valide as entregas até a venda.');
      return ctx.claim(sold ? { contracts: ['C1'], opps: ['O1'] } : stage ? { opps: ['O1'] } : {});
    }
    ctx.body.addEventListener('click', function (e) {
      var b = e.target.closest('[data-t]'); if (!b || b.disabled) return;
      stage++; ctx.tried();
      var d = paint();
      if (stage === T.length) announceSale(ctx, d, S.ticket);
      else if (stage === 1) toast('Nova oportunidade!', '', 'info');
    });
    ctx.onTicket(paint);
    paint();
  }

  /* ══════════════════════════════════════════════════════
     04 — Lead Finder
     ══════════════════════════════════════════════════════ */
  function mLeadFinder(ctx) {
    var CITIES = { 'Estados Unidos': ['Miami', 'Nova York', 'Austin'], 'Reino Unido': ['Londres', 'Manchester'], 'Emirados Árabes': ['Dubai', 'Abu Dhabi'], 'Canadá': ['Toronto', 'Vancouver'] };
    ctx.body.innerHTML =
      '<div class="dm-fields">' +
        select('lf-country', 'País', Object.keys(CITIES), 'Estados Unidos') +
        '<div class="dm-f" data-city></div>' +
        select('lf-seg', 'Segmento', ['Clínicas', 'Imobiliárias', 'Advocacia', 'Restaurantes', 'SaaS B2B'], 'Clínicas') +
        select('lf-qty', 'Quantidade', [[50, '50 leads'], [100, '100 leads'], [200, '200 leads']], 100) +
      '</div>' +
      '<button type="button" class="dm-btn full" data-go>Encontrar clientes</button>' +
      '<div class="dm-list" data-found style="min-height:118px"></div>' +
      '<div class="dm-stats dm-mt"><div class="dm-stat"><small>Encontradas</small><b data-k="f">0</b></div><div class="dm-stat"><small>Qualificadas</small><b data-k="q">0</b></div><div class="dm-stat"><small>Clientes*</small><b data-k="c" class="dm-green">0</b></div></div>';
    var found = q(ctx.body, '[data-found]'), go = q(ctx.body, '[data-go]'), last = null;
    function cityField() {
      var c = q(ctx.body, '#lf-country').value;
      q(ctx.body, '[data-city]').outerHTML = select('lf-city', 'Cidade', CITIES[c], CITIES[c][0]).replace('class="dm-f"', 'class="dm-f" data-city');
    }
    cityField();
    q(ctx.body, '#lf-country').addEventListener('change', cityField);
    function v(id) { return q(ctx.body, '#' + id).value; }
    function paint() {
      if (!last) { ctx.result('Potencial de faturamento', 0, 'Escolha um mercado e busque.'); return ctx.claim({}); }
      ctx.result('Potencial de faturamento', last.c * S.ticket, last.qty + ' empresas → ' + last.q + ' qualificadas → ' + last.c + ' clientes no cenário ideal');
      return ctx.claim({ contracts: C(range(1, last.c)), opps: O(range(1, last.q)) });
    }
    go.addEventListener('click', function () {
      ctx.clear();
      var qty = Number(v('lf-qty')), seg = v('lf-seg'), city = v('lf-city');
      var r = { qty: qty, q: Math.round(qty * 0.2), c: Math.round(qty * 0.05) };
      go.disabled = true; go.textContent = 'Buscando em ' + city + '…';
      found.innerHTML = '';
      ['f', 'q', 'c'].forEach(function (k) { animateNum(q(ctx.body, '[data-k="' + k + '"]'), 0, num); });
      var singular = { 'Clínicas': 'Clínica', 'Imobiliárias': 'Imobiliária', 'Advocacia': 'Escritório', 'Restaurantes': 'Restaurante', 'SaaS B2B': 'Empresa SaaS' }[seg];
      for (var i = 0; i < 4; i++) (function (i) {
        ctx.later(250 + i * 280, function () {
          var id = String(Math.floor(100 + Math.random() * 899));
          var qual = i % 2 === 0;
          found.appendChild(el('<div class="dm-item" style="animation:dm-in .3s ease-out"><div class="dm-av d">' + singular.slice(0, 2).toUpperCase() + '</div><div class="dm-sp"><div class="dm-b">' + singular + ' #' + id + '</div><div class="dm-s">' + city + ' · empresa fictícia</div></div>' +
            (qual ? '<span class="dm-tag g">Qualificada</span>' : '<span class="dm-tag">Nova</span>') + '</div>'));
          animateNum(q(ctx.body, '[data-k="f"]'), Math.round(qty * (i + 1) / 4), num);
        });
      })(i);
      ctx.later(1500, function () { animateNum(q(ctx.body, '[data-k="q"]'), r.q, num); });
      ctx.later(1950, function () {
        animateNum(q(ctx.body, '[data-k="c"]'), r.c, num);
        go.disabled = false; go.textContent = 'Buscar outro mercado';
        var repeat = !!last; last = r;
        var d = paint(); ctx.tried();
        if (repeat) { ctx.float('+' + usd(r.c * S.ticket)); toast('Nova busca substitui a anterior — sem resultados duplicados.', '', 'info'); }
        else announceSale(ctx, d, r.c * S.ticket);
      });
    });
    ctx.onTicket(paint);
    paint();
    ctx.body.appendChild(el('<div class="dm-tiny">*Clientes conquistados no cenário ideal.</div>'));
  }

  /* ══════════════════════════════════════════════════════
     05 — Sales Dialer
     ══════════════════════════════════════════════════════ */
  function mDialer(ctx) {
    var ST = ['Chamando…', 'Cliente atendeu', 'Cliente demonstrou interesse', 'Reunião agendada', 'Negociação concluída no cenário ideal'];
    var closed = false, sec = 0;
    ctx.body.innerHTML =
      '<div class="dm-dial"><div class="dm-av">DR</div><div><div class="dm-b">Daniel R. · Diretor</div><div class="dm-s">Prospect fictício · Miami</div></div>' +
      '<div class="dm-s" style="letter-spacing:.04em">+1 (305) •••-••47</div><div class="dm-timer" data-tm>00:00</div>' +
      '<span class="dm-tag" data-st>Pronto para ligar</span>' +
      '<button type="button" class="dm-call" data-call aria-label="Ligar para o prospect fictício">' + ICON_PHONE + '</button></div>' +
      '<div class="dm-track">' + ST.map(function () { return '<span></span>'; }).join('') + '</div>' +
      '<div class="dm-script"><p>1. Abertura: “Oi Daniel, aqui é da agência…”</p><p>2. Descoberta: “Como vocês captam clientes hoje?”</p><p>3. Próximo passo: “Que tal 20 min na quinta?”</p></div>';
    var call = q(ctx.body, '[data-call]'), st = q(ctx.body, '[data-st]'), tm = q(ctx.body, '[data-tm]');
    function tick() { sec += 3; tm.textContent = String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0'); }
    function phase(i) {
      st.textContent = ST[i];
      st.className = 'dm-tag ' + (i === ST.length - 1 ? 'g' : 'b');
      qa(ctx.body, '.dm-track span').forEach(function (s, k) { s.className = k <= i ? (i === ST.length - 1 ? 'win' : 'ok') : ''; });
      qa(ctx.body, '.dm-script p').forEach(function (p, k) { p.classList.toggle('on', (i === 1 && k === 0) || (i === 2 && k === 1) || (i >= 3 && k === 2)); });
    }
    function paint() {
      ctx.result('Nova venda simulada', closed ? S.ticket : 0, closed ? 'Ligação → reunião → contrato (cenário ideal)' : 'Toque em ligar. Nenhuma ligação real é feita.');
      return ctx.claim(closed ? { contracts: ['C2'], opps: ['O2'] } : {});
    }
    call.addEventListener('click', function () {
      if (call.disabled) return;
      ctx.clear(); closed = false; sec = 0; tm.textContent = '00:00'; paint();
      call.disabled = true; call.classList.add('ring'); phase(0);
      ctx.later(1300, function () { call.classList.remove('ring'); phase(1); ctx.every(REDUCED ? 60 : 400, tick); });
      ctx.later(2500, function () { phase(2); toast('Cliente interessado!', '', 'info'); });
      ctx.later(3700, function () { phase(3); toast('Reunião confirmada!', '', 'info'); });
      ctx.later(5000, function () {
        ctx.clear(); phase(4); closed = true; ctx.tried();
        var d = paint(); announceSale(ctx, d, S.ticket);
        call.disabled = false; call.setAttribute('aria-label', 'Ligar novamente');
      });
    });
    ctx.onTicket(paint);
    paint();
  }

  /* ══════════════════════════════════════════════════════
     06 — Conversation Hub
     ══════════════════════════════════════════════════════ */
  function mHub(ctx) {
    var R = [
      'Claro! Trabalhamos com foco em resultado. Qual é seu objetivo para este trimestre?',
      'Temos casos no seu segmento. Posso te enviar uma proposta rápida?',
      'Que tal 15 minutos hoje para eu te mostrar como funciona?'
    ];
    var closed = false;
    ctx.body.innerHTML =
      '<div class="dm-chips" data-status><span class="dm-tag">Cliente interessado</span><span class="dm-tag">Proposta enviada</span><span class="dm-tag">Contrato aceito</span></div>' +
      '<div class="dm-chat" data-chat aria-live="polite"><div class="dm-msg c">Olá! Gostaria de saber mais sobre os serviços da sua agência.</div></div>' +
      '<div class="dm-replies" data-replies><div class="dm-tiny">Escolha uma resposta sugerida:</div>' + R.map(function (r, i) { return '<button type="button" class="dm-reply" data-r="' + i + '">' + r + '</button>'; }).join('') + '</div>';
    var chat = q(ctx.body, '[data-chat]'), reps = q(ctx.body, '[data-replies]');
    function msg(cls, text) { var m = el('<div class="dm-msg ' + cls + '">' + text + '</div>'); chat.appendChild(m); while (chat.children.length > 6) chat.removeChild(chat.firstChild); }
    function typing() { var t = el('<div class="dm-typing" aria-hidden="true"><i></i><i></i><i></i></div>'); chat.appendChild(t); return t; }
    function mark(i) { var s = qa(ctx.body, '[data-status] .dm-tag')[i]; s.className = 'dm-tag g'; s.innerHTML = ICON_CHECK + ' ' + s.textContent; }
    function paint() {
      ctx.result('Venda simulada', closed ? S.ticket : 0, closed ? 'Conversa → proposta → contrato aceito' : 'Responda o cliente para negociar.');
      return ctx.claim(closed ? { contracts: ['C3'], opps: ['O3'] } : {});
    }
    reps.addEventListener('click', function (e) {
      var b = e.target.closest('[data-r]'); if (!b) return;
      reps.style.visibility = 'hidden'; ctx.tried();
      msg('a', R[Number(b.getAttribute('data-r'))]);
      var t1;
      ctx.later(400, function () { t1 = typing(); });
      ctx.later(1300, function () { t1.remove(); msg('c', 'Gostei! Pode me mandar uma proposta?'); mark(0); toast('Cliente interessado!', '', 'info'); });
      ctx.later(2000, function () { msg('a', 'Enviada! Proposta mensal de ' + usd(S.ticket) + '.'); msg('sys', 'Proposta enviada'); mark(1); });
      ctx.later(2600, function () { t1 = typing(); });
      ctx.later(3500, function () {
        t1.remove(); msg('c', 'Aprovado. Vamos começar!'); msg('sys', 'Contrato aceito na simulação'); mark(2);
        closed = true; var d = paint(); announceSale(ctx, d, S.ticket);
        reps.innerHTML = '<div class="dm-note">' + ICON_CHECK + '<span>Você conduziu a negociação até o contrato.</span></div>';
        reps.style.visibility = 'visible';
      });
    });
    ctx.onTicket(paint);
    paint();
  }

  /* ══════════════════════════════════════════════════════
     07 — Smart CRM (Kanban)
     ══════════════════════════════════════════════════════ */
  function mCrm(ctx) {
    var COLS = ['Novo lead', 'Qualificado', 'Reunião', 'Proposta', 'Venda'];
    var SHORT = ['Novo', 'Qualif.', 'Reun.', 'Prop.', 'Venda'];
    var D = [{ k: 'A', col: 0, c: 'C6', o: 'O6' }, { k: 'B', col: 1, c: 'C7', o: 'O7' }, { k: 'C', col: 2, c: 'C8', o: 'O8' }];
    ctx.body.innerHTML =
      '<div class="dm-hint">Toque num card (ou arraste) para avançar a oportunidade.</div>' +
      '<div class="dm-kb">' + COLS.map(function (c, i) { return '<div class="dm-col' + (i === 4 ? ' win' : '') + '" data-col="' + i + '"><h6 title="' + c + '">' + SHORT[i] + '</h6></div>'; }).join('') + '</div>' +
      '<div class="dm-stats two"><div class="dm-stat"><small>Em negociação</small><b data-k="pipe">0</b></div><div class="dm-stat"><small>Contratos fechados</small><b data-k="won" class="dm-green">0</b></div></div>';
    function draw() {
      qa(ctx.body, '.dm-deal').forEach(function (d) { d.remove(); });
      D.forEach(function (d, i) {
        var won = d.col === 4;
        var b = el('<button type="button" class="dm-deal' + (won ? ' won' : '') + '" data-d="' + i + '" draggable="' + !won + '" aria-label="Oportunidade ' + d.k + ', etapa ' + COLS[d.col] + (won ? '' : '. Avançar') + '"' + (won ? ' aria-disabled="true"' : '') + '><b>' + (won ? '✓ ' : '') + d.k + '</b><small>' + short(S.ticket) + '</small></button>');
        q(ctx.body, '[data-col="' + d.col + '"]').appendChild(b);
      });
    }
    function paint() {
      var won = D.filter(function (d) { return d.col === 4; });
      animateNum(q(ctx.body, '[data-k="pipe"]'), (D.length - won.length) * S.ticket);
      animateNum(q(ctx.body, '[data-k="won"]'), won.length, num);
      ctx.result('Faturamento simulado', won.length * S.ticket, won.length + (won.length === 1 ? ' contrato fechado' : ' contratos fechados') + ' · cada um contado uma vez');
      return ctx.claim({ contracts: won.map(function (d) { return d.c; }), opps: D.map(function (d) { return d.o; }) });
    }
    function move(i, to) {
      var d = D[i]; if (d.col === 4 || to <= d.col) return;
      d.col = Math.min(4, to); ctx.tried(); draw();
      var r = paint();
      if (d.col === 4) announceSale(ctx, r, S.ticket);
      if (D.every(function (x) { return x.col === 4; })) toast('3 contratos fechados no CRM!', '', 'info');
    }
    ctx.body.addEventListener('click', function (e) { var b = e.target.closest('[data-d]'); if (b) move(Number(b.getAttribute('data-d')), D[Number(b.getAttribute('data-d'))].col + 1); });
    var dragI = null;
    ctx.body.addEventListener('dragstart', function (e) { var b = e.target.closest('[data-d]'); if (!b) return; dragI = Number(b.getAttribute('data-d')); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', String(dragI)); } catch (x) { /* noop */ } });
    ctx.body.addEventListener('dragover', function (e) { var c = e.target.closest('[data-col]'); if (c && dragI !== null) { e.preventDefault(); c.classList.add('over'); } });
    ctx.body.addEventListener('dragleave', function (e) { var c = e.target.closest('[data-col]'); if (c) c.classList.remove('over'); });
    ctx.body.addEventListener('drop', function (e) { var c = e.target.closest('[data-col]'); if (!c || dragI === null) return; e.preventDefault(); c.classList.remove('over'); move(dragI, Number(c.getAttribute('data-col'))); dragI = null; });
    ctx.body.addEventListener('dragend', function () { dragI = null; qa(ctx.body, '.over').forEach(function (c) { c.classList.remove('over'); }); });
    ctx.onTicket(function () { draw(); paint(); });
    draw(); paint();
  }

  /* ══════════════════════════════════════════════════════
     08 — Sales Intelligence
     ══════════════════════════════════════════════════════ */
  function mIntel(ctx) {
    var OBJ = [
      ['Está muito caro', 'Entendo. Vamos olhar o retorno: um único cliente novo já paga o investimento. Posso te mostrar a conta?'],
      ['Preciso pensar', 'Claro. O que falta para você se sentir seguro? Te envio um resumo com os próximos passos.'],
      ['Já tenho uma agência', 'Ótimo, você já valoriza marketing. Que tal um piloto de 30 dias num canal que hoje ninguém cobre?'],
      ['Não tenho orçamento', 'Faz sentido. Começamos com um escopo menor e ampliamos conforme os resultados aparecerem.'],
      ['Não conheço sua empresa', 'Justo. Posso te mostrar dois casos parecidos com o seu numa conversa de 15 minutos?']
    ];
    var sel = null, closed = false;
    ctx.body.innerHTML =
      '<div class="dm-tiny">O cliente disse:</div>' +
      '<div class="dm-chips" data-obj>' + OBJ.map(function (o, i) { return '<button type="button" class="dm-chip" aria-pressed="false" data-o="' + i + '">“' + o[0] + '”</button>'; }).join('') + '</div>' +
      '<div class="dm-note b" data-ans style="min-height:58px">' + ICON_BOLT + '<span>Escolha uma objeção para ver a resposta sugerida.</span></div>' +
      '<button type="button" class="dm-btn full" data-apply disabled>Aplicar estratégia</button>' +
      '<div data-steps>' + steps(['Objeção superada', 'Negociação avançou', 'Contrato fechado'], true) + '</div>';
    var apply = q(ctx.body, '[data-apply]'), sw = q(ctx.body, '[data-steps]');
    function paint() {
      ctx.result('Receita recuperada (simulada)', closed ? S.ticket : 0, closed ? 'Objeção “' + OBJ[sel][0] + '” superada no cenário ideal' : 'Selecione uma objeção e aplique a estratégia.');
      return ctx.claim(closed ? { contracts: ['C4'], opps: ['O4'] } : {});
    }
    q(ctx.body, '[data-obj]').addEventListener('click', function (e) {
      var b = e.target.closest('[data-o]'); if (!b || apply.textContent === 'Aplicando…') return;
      sel = Number(b.getAttribute('data-o'));
      qa(ctx.body, '[data-o]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      q(ctx.body, '[data-ans] span').textContent = OBJ[sel][1];
      apply.disabled = false; apply.className = 'dm-btn full'; apply.textContent = 'Aplicar estratégia';
      qa(sw, '.dm-step').forEach(function (s, i) { s.className = 'dm-step' + (i === 2 ? ' win' : ''); q(s, 'i').textContent = i + 1; });
    });
    apply.addEventListener('click', function () {
      if (sel === null) return;
      apply.disabled = true; apply.textContent = 'Aplicando…'; ctx.tried();
      setStep(sw, 0);
      ctx.later(800, function () { setStep(sw, 1); });
      ctx.later(1600, function () { setStep(sw, 2); });
      ctx.later(2400, function () {
        setStep(sw, 3); closed = true;
        apply.className = 'dm-btn full ok'; apply.innerHTML = ICON_CHECK + ' Contrato fechado na simulação';
        var d = paint(); announceSale(ctx, d, S.ticket);
      });
    });
    ctx.onTicket(paint);
    paint();
  }

  /* ══════════════════════════════════════════════════════
     09 — Business Automation
     ══════════════════════════════════════════════════════ */
  function mAutomation(ctx) {
    var A = [['Follow-up automático', 8], ['Qualificação de leads', 7], ['Envio de propostas', 6], ['Lembretes de reuniões', 4], ['Distribuição de oportunidades', 5]];
    var on = {};
    ctx.body.innerHTML =
      '<div class="dm-list">' + A.map(function (a, i) {
        return '<div class="dm-item"><div class="dm-sp"><div class="dm-b" id="au-' + i + '">' + a[0] + '</div><div class="dm-s">−' + a[1] + ' h/mês de trabalho manual</div></div>' +
          '<button type="button" class="dm-sw" role="switch" aria-checked="false" aria-labelledby="au-' + i + '" data-a="' + i + '"></button></div>';
      }).join('') + '</div>' +
      '<div data-recover></div>' +
      '<div class="dm-stats two dm-mt"><div class="dm-stat"><small>Horas economizadas/mês</small><b data-k="h">0 h</b></div><div class="dm-stat"><small>Custo manual evitado</small><b data-k="x" class="dm-red">' + usd(0) + '</b></div></div>' +
      '<div class="dm-tiny">Custo hipotético de ' + usd(HOURLY_COST) + '/hora. Economia de custo não é faturamento.</div>';
    function paint() {
      var h = A.reduce(function (s, a, i) { return s + (on[i] ? a[1] : 0); }, 0), sav = h * HOURLY_COST;
      animateNum(q(ctx.body, '[data-k="h"]'), h, function (v) { return Math.round(v) + ' h'; });
      animateNum(q(ctx.body, '[data-k="x"]'), sav, function (v) { return (v ? '−' : '') + usd(v); });
      ctx.result('Economia operacional simulada / mês', sav, h ? h + ' horas economizadas por mês × ' + usd(HOURLY_COST) + '/h' : 'Ative uma automação.', 'saving');
      return ctx.claim({ savings: sav, opps: on[0] ? ['O9'] : [] });
    }
    ctx.body.addEventListener('click', function (e) {
      var b = e.target.closest('[data-a]'); if (!b) return;
      var i = Number(b.getAttribute('data-a'));
      on[i] = !on[i]; b.setAttribute('aria-checked', String(!!on[i]));
      var d = paint(); ctx.tried();
      if (on[i]) { ctx.float('−' + A[i][1] + ' h', true); if (d.savings > 0) toast('em economia simulada!', '+' + usd(d.savings)); }
      var rec = q(ctx.body, '[data-recover]');
      if (i === 0) {
        rec.innerHTML = on[0] ? '<div class="dm-note b">' + ICON_BOLT + '<span>Follow-up reativou 1 oportunidade parada há 14 dias.</span></div>' : '';
        if (on[0] && d.opps > 0) toast('Nova oportunidade recuperada!', '', 'info');
      }
    });
    ctx.onTicket(paint);
    paint();
  }

  /* ══════════════════════════════════════════════════════
     10 — Team Manager
     ══════════════════════════════════════════════════════ */
  function mTeam(ctx) {
    var sdr = 0, cl = 0, MAX_S = 10, MAX_C = 5, lastSales = 0;
    ctx.body.innerHTML =
      '<div class="dm-item"><div class="dm-av">SDR</div><div class="dm-sp"><div class="dm-b">SDRs</div><div class="dm-s">10 reuniões/mês</div></div>' +
        '<div class="dm-stepper"><button type="button" data-s="-1" aria-label="Remover SDR">−</button><output data-o="s">0</output><button type="button" data-s="1" aria-label="Adicionar SDR">+</button></div></div>' +
      '<div class="dm-item"><div class="dm-av d">CL</div><div class="dm-sp"><div class="dm-b">Closers</div><div class="dm-s">até 8 vendas/mês</div></div>' +
        '<div class="dm-stepper"><button type="button" data-c="-1" aria-label="Remover closer">−</button><output data-o="c">0</output><button type="button" data-c="1" aria-label="Adicionar closer">+</button></div></div>' +
      '<div class="dm-dots" data-dots aria-hidden="true"></div>' +
      '<div class="dm-stats four"><div class="dm-stat"><small>Ativos</small><b data-k="a">0</b></div><div class="dm-stat"><small>Contatos</small><b data-k="p">0</b></div><div class="dm-stat"><small>Reuniões</small><b data-k="m">0</b></div><div class="dm-stat"><small>Vendas</small><b data-k="v" class="dm-green">0</b></div></div>' +
      '<div class="dm-tiny dm-mt" data-tip>Adicione SDRs e closers para ver a operação crescer.</div>';
    function calc() { var m = sdr * 10; return { m: m, p: sdr * 200, v: Math.min(Math.round(m * 0.3), cl * 8) }; }
    function paint() {
      var c = calc();
      q(ctx.body, '[data-o="s"]').textContent = sdr; q(ctx.body, '[data-o="c"]').textContent = cl;
      q(ctx.body, '[data-s="-1"]').disabled = !sdr; q(ctx.body, '[data-s="1"]').disabled = sdr >= MAX_S;
      q(ctx.body, '[data-c="-1"]').disabled = !cl; q(ctx.body, '[data-c="1"]').disabled = cl >= MAX_C;
      animateNum(q(ctx.body, '[data-k="a"]'), sdr + cl, num);
      animateNum(q(ctx.body, '[data-k="p"]'), c.p, num);
      animateNum(q(ctx.body, '[data-k="m"]'), c.m, num);
      animateNum(q(ctx.body, '[data-k="v"]'), c.v, num);
      var tip = q(ctx.body, '[data-tip]');
      tip.textContent = !sdr && !cl ? 'Adicione SDRs e closers para ver a operação crescer.' : !cl ? 'Adicione um closer para converter reuniões em vendas.' : cl * 8 < Math.round(c.m * 0.3) ? 'Closers no limite: adicione mais para converter as reuniões.' : !sdr ? 'Adicione SDRs para gerar reuniões.' : 'Operação equilibrada · 30% das reuniões viram venda no cenário.';
      ctx.result('Faturamento potencial / mês', c.v * S.ticket, sdr + ' SDRs · ' + cl + ' closers · ' + c.m + ' reuniões · ' + c.v + ' vendas');
      return ctx.claim({ contracts: C(range(1, c.v)), opps: O(range(1, c.m)) });
    }
    var shown = { s: 0, c: 0 };
    function dots() {
      var w = q(ctx.body, '[data-dots]'), out = '';
      for (var i = 0; i < sdr; i++) out += '<i class="dm-dot"' + (i < shown.s ? ' style="animation:none"' : '') + '></i>';
      for (var j = 0; j < cl; j++) out += '<i class="dm-dot c"' + (j < shown.c ? ' style="animation:none"' : '') + '></i>';
      w.innerHTML = out; shown = { s: sdr, c: cl };
    }
    ctx.body.addEventListener('click', function (e) {
      var b = e.target.closest('[data-s],[data-c]'); if (!b || b.disabled) return;
      if (b.hasAttribute('data-s')) sdr = Math.max(0, Math.min(MAX_S, sdr + Number(b.getAttribute('data-s'))));
      else cl = Math.max(0, Math.min(MAX_C, cl + Number(b.getAttribute('data-c'))));
      dots(); var d = paint(); ctx.tried();
      var v = calc().v;
      if (v > lastSales) { ctx.float('+' + usd((v - lastSales) * S.ticket)); ctx.bump(); if (d.contracts > 0) toast('em receita simulada!', '+' + usd(d.contracts * S.ticket)); }
      lastSales = v;
    });
    ctx.onTicket(paint);
    paint();
  }

  /* ══════════════════════════════════════════════════════
     11 — Performance Tracker
     ══════════════════════════════════════════════════════ */
  function mTracker(ctx) {
    var GOALS = [10000, 25000, 50000, 100000], goal = 25000, ran = false;
    var CURVE = [0.12, 0.33, 0.62, 1];
    ctx.body.innerHTML =
      '<div class="dm-chips" data-goals>' + GOALS.map(function (g) { return '<button type="button" class="dm-chip" aria-pressed="' + (g === goal) + '" data-g="' + g + '">' + short(g) + '</button>'; }).join('') + '</div>' +
      '<div class="dm-chart" aria-hidden="true"><div class="dm-goal"><span>Meta</span></div>' + [1, 2, 3, 4].map(function (w, i) { return '<div class="col' + (i === 3 ? ' last' : '') + '"><small data-cv="' + i + '"></small><i data-c="' + i + '"></i></div>'; }).join('') + '</div>' +
      '<div class="dm-xlabels"><span>Sem 1</span><span>Sem 2</span><span>Sem 3</span><span>Sem 4</span></div>' +
      '<button type="button" class="dm-btn full" data-go>Simular crescimento</button>' +
      '<div class="dm-stats four"><div class="dm-stat"><small>Leads</small><b data-k="l">0</b></div><div class="dm-stat"><small>Reuniões</small><b data-k="m">0</b></div><div class="dm-stat"><small>Vendas</small><b data-k="v">0</b></div><div class="dm-stat"><small>Meta</small><b data-k="p" class="dm-green">0%</b></div></div>';
    var go = q(ctx.body, '[data-go]');
    function calc() { var v = Math.max(1, Math.ceil(goal / S.ticket)), m = Math.ceil(v / 0.4); return { v: v, m: m, l: m * 5 }; }
    function bars(p) {
      CURVE.forEach(function (c, i) {
        var bar = q(ctx.body, '[data-c="' + i + '"]'), lab = q(ctx.body, '[data-cv="' + i + '"]');
        var h = p ? Math.round(c * 88) : 0;
        bar.style.height = h + '%'; lab.textContent = p ? short(goal * c) : '';
      });
    }
    function paint(final) {
      var c = calc();
      if (final) {
        animateNum(q(ctx.body, '[data-k="l"]'), c.l, num); animateNum(q(ctx.body, '[data-k="m"]'), c.m, num); animateNum(q(ctx.body, '[data-k="v"]'), c.v, num);
        animateNum(q(ctx.body, '[data-k="p"]'), 100, function (x) { return Math.round(x) + '%'; });
        ctx.result('Meta atingida no cenário hipotético', goal, c.l + ' leads → ' + c.m + ' reuniões → ' + c.v + ' vendas de ' + usd(S.ticket));
      } else {
        ['l', 'm', 'v'].forEach(function (k) { animateNum(q(ctx.body, '[data-k="' + k + '"]'), 0, num); });
        animateNum(q(ctx.body, '[data-k="p"]'), 0, function (x) { return Math.round(x) + '%'; });
        ctx.result('Meta mensal selecionada', 0, 'Escolha a meta e simule. Trajetória otimista, não é previsão.');
      }
    }
    q(ctx.body, '[data-goals]').addEventListener('click', function (e) {
      var b = e.target.closest('[data-g]'); if (!b) return;
      goal = Number(b.getAttribute('data-g'));
      qa(ctx.body, '[data-g]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      ctx.clear(); ran = false; bars(false); paint(false);
      go.disabled = false; go.className = 'dm-btn full'; go.textContent = 'Simular crescimento';
    });
    go.addEventListener('click', function () {
      go.disabled = true; go.textContent = 'Simulando…'; ctx.tried();
      CURVE.forEach(function (c, i) {
        ctx.later(i * 450, function () {
          var bar = q(ctx.body, '[data-c="' + i + '"]'); bar.style.height = Math.round(c * 88) + '%';
          q(ctx.body, '[data-cv="' + i + '"]').textContent = short(goal * c);
          var k = calc();
          animateNum(q(ctx.body, '[data-k="l"]'), Math.round(k.l * c), num); animateNum(q(ctx.body, '[data-k="m"]'), Math.round(k.m * c), num);
          animateNum(q(ctx.body, '[data-k="v"]'), Math.round(k.v * c), num);
          animateNum(q(ctx.body, '[data-k="p"]'), c * 100, function (x) { return Math.round(x) + '%'; });
        });
      });
      ctx.later(1900, function () {
        ran = true; paint(true); go.className = 'dm-btn full ok'; go.innerHTML = ICON_CHECK + ' Meta atingida na simulação';
        ctx.float(short(goal)); ctx.bump(); toast('Meta de ' + usd(goal) + ' atingida no cenário hipotético!', '', 'info');
      });
    });
    ctx.onTicket(function () { if (ran) paint(true); });
    bars(false); paint(false);
  }

  /* ══════════════════════════════════════════════════════
     12 — Business Academy
     ══════════════════════════════════════════════════════ */
  function mAcademy(ctx) {
    var M = ['Prospecção', 'Qualificação', 'Negociação', 'Fechamento', 'Tratamento de objeções'];
    var sel = { 0: 1, 1: 1, 2: 1, 3: 1, 4: 1 }, trained = false, BASE = 5;
    ctx.body.innerHTML =
      '<div class="dm-list" data-mods>' + M.map(function (m, i) {
        return '<div class="dm-mod"><button type="button" class="dm-chk" role="checkbox" aria-checked="true" id="ac-' + i + '" data-m="' + i + '">' + ICON_CHECK + '</button>' +
          '<label for="ac-' + i + '">' + m + '</label><div class="dm-bar"><i data-b="' + i + '"></i></div></div>';
      }).join('') + '</div>' +
      '<button type="button" class="dm-btn full" data-go>Treinar equipe</button>' +
      '<div class="dm-cmpbar before"><span>Antes</span><div class="dm-bar"><i data-k="b"></i></div></div>' +
      '<div class="dm-cmpbar"><span>Depois*</span><div class="dm-bar g"><i data-k="a"></i></div></div>' +
      '<div class="dm-tiny dm-mt">*Comparação hipotética em cenário otimista. Não é resultado comprovado do treinamento.</div>';
    var go = q(ctx.body, '[data-go]');
    function extra() { var n = Object.keys(sel).filter(function (k) { return sel[k]; }).length; return Math.round(n * 0.6); }
    function paint() {
      var b = q(ctx.body, '[data-k="b"]'), a = q(ctx.body, '[data-k="a"]'), x = extra(), after = BASE + x;
      b.style.width = (BASE / 8 * 100) + '%'; b.textContent = BASE + ' vendas = ' + short(BASE * S.ticket);
      a.style.width = trained ? (after / 8 * 100) + '%' : '0'; a.textContent = trained ? after + ' vendas = ' + short(after * S.ticket) : '';
      ctx.result('Potencial adicional (hipotético)', trained ? x * S.ticket : 0, trained ? '+' + x + ' vendas por mês no cenário otimista' : 'Selecione módulos e treine a equipe.');
    }
    q(ctx.body, '[data-mods]').addEventListener('click', function (e) {
      var b = e.target.closest('[data-m]'); if (!b || go.disabled) return;
      var i = Number(b.getAttribute('data-m')); sel[i] = sel[i] ? 0 : 1;
      b.setAttribute('aria-checked', String(!!sel[i])); b.innerHTML = sel[i] ? ICON_CHECK : '';
      var any = Object.keys(sel).some(function (k) { return sel[k]; });
      trained = false; qa(ctx.body, '[data-b]').forEach(function (x) { x.style.width = '0'; });
      go.disabled = !any; go.className = 'dm-btn full'; go.textContent = any ? 'Treinar equipe' : 'Selecione um módulo';
      paint();
    });
    go.addEventListener('click', function () {
      go.disabled = true; go.textContent = 'Treinando…'; ctx.tried();
      var idx = Object.keys(sel).filter(function (k) { return sel[k]; });
      idx.forEach(function (k, n) { ctx.later(n * 350, function () { q(ctx.body, '[data-b="' + k + '"]').style.width = '100%'; }); });
      ctx.later(idx.length * 350 + 300, function () {
        trained = true; paint(); go.className = 'dm-btn full ok'; go.innerHTML = ICON_CHECK + ' Equipe treinada';
        ctx.float('+' + usd(extra() * S.ticket)); ctx.bump(); toast('Equipe mais preparada na simulação!', '', 'info');
      });
    });
    ctx.onTicket(paint);
    paint();
  }

  /* ══════════════════════════════════════════════════════
     13 — Business Calendar
     ══════════════════════════════════════════════════════ */
  function mCalendar(ctx) {
    var DAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex'], HOURS = ['9h', '11h', '14h', '16h'];
    var BUSY = { '0-0': 1, '2-2': 1, '4-3': 1 }, FREE = DAYS.length * HOURS.length - 3;
    var on = {}, lastSales = 0;
    var html = '<span></span>' + DAYS.map(function (d) { return '<span>' + d + '</span>'; }).join('');
    HOURS.forEach(function (h, r) {
      html += '<span>' + h + '</span>';
      DAYS.forEach(function (d, c) {
        var k = c + '-' + r;
        html += BUSY[k] ? '<button type="button" class="dm-slot" disabled aria-label="' + d + ' ' + h + ' ocupado"></button>' : '<button type="button" class="dm-slot" data-k="' + k + '" aria-pressed="false" aria-label="Agendar reunião ' + d + ' ' + h + '">+</button>';
      });
    });
    ctx.body.innerHTML =
      '<div class="dm-row"><div class="dm-sp"><div class="dm-h">Semana comercial</div><div class="dm-hint">Toque num horário livre para agendar.</div></div></div>' +
      '<div class="dm-cal">' + html + '</div>' +
      '<div><div class="dm-row dm-tiny" style="justify-content:space-between"><span>Capacidade comercial usada</span><b data-k="cap">0%</b></div><div class="dm-bar"><i data-cap></i></div></div>' +
      '<div class="dm-stats two dm-mt"><div class="dm-stat"><small>Reuniões agendadas</small><b data-k="m">0</b></div><div class="dm-stat"><small>Vendas hipotéticas</small><b data-k="v" class="dm-green">0</b></div></div>';
    function count() { return Object.keys(on).length; }
    function paint() {
      var m = count(), v = Math.floor(m * 0.4);
      animateNum(q(ctx.body, '[data-k="m"]'), m, num); animateNum(q(ctx.body, '[data-k="v"]'), v, num);
      q(ctx.body, '[data-cap]').style.width = (m / FREE * 100) + '%';
      q(ctx.body, '[data-k="cap"]').textContent = Math.round(m / FREE * 100) + '%';
      ctx.result('Potencial de faturamento', v * S.ticket, m ? m + ' reuniões · ' + v + ' vendas hipotéticas (40%)' : 'Agende reuniões fictícias na semana.');
      return ctx.claim({ contracts: C(range(1, v)), opps: O(range(1, m)) });
    }
    ctx.body.addEventListener('click', function (e) {
      var b = e.target.closest('[data-k].dm-slot'); if (!b) return;
      var k = b.getAttribute('data-k');
      if (on[k]) { delete on[k]; b.classList.remove('on'); b.innerHTML = '+'; b.setAttribute('aria-pressed', 'false'); }
      else { on[k] = 1; b.classList.add('on'); b.innerHTML = ICON_CHECK; b.setAttribute('aria-pressed', 'true'); ctx.float('+1 reunião', true); }
      var d = paint(); ctx.tried();
      var v = Math.floor(count() * 0.4);
      if (v > lastSales) { ctx.bump(); if (d.contracts > 0) toast('Nova venda hipotética!', '+' + usd(d.contracts * S.ticket)); else toast('Reunião confirmada!', '', 'info'); }
      lastSales = v;
    });
    ctx.onTicket(paint);
    paint();
  }

  /* ══════════════════════════════════════════════════════
     14 — Smart Booking
     ══════════════════════════════════════════════════════ */
  function mBooking(ctx) {
    var TIMES = ['Ter · 10:00', 'Ter · 15:30', 'Qua · 11:00', 'Qui · 16:30'];
    var pick = null, closed = false;
    ctx.body.innerHTML =
      '<div class="dm-cmp"><div class="m">Manual<b>6 mensagens · 2 dias</b></div><div class="s">Inteligente<b>1 clique · 30 s</b></div></div>' +
      '<div class="dm-tiny">Você é o cliente. Escolha um horário:</div>' +
      '<div class="dm-times" data-times>' + TIMES.map(function (t, i) { return '<button type="button" class="dm-chip" aria-pressed="false" data-t="' + i + '">' + t + '</button>'; }).join('') + '</div>' +
      '<button type="button" class="dm-btn full" data-go disabled>Confirmar agendamento</button>' +
      '<div data-steps>' + steps(['Cliente interessado', 'Horário escolhido', 'Confirmação automática', 'Lembrete enviado', 'Reunião realizada', 'Contrato fechado no cenário ideal'], true) + '</div>' +
      '<div class="dm-tiny dm-mt">Nem toda reunião vira venda. Aqui mostramos o cenário ideal.</div>';
    var go = q(ctx.body, '[data-go]'), sw = q(ctx.body, '[data-steps]');
    setStep(sw, 1);
    function paint() {
      ctx.result('Nova venda simulada', closed ? S.ticket : 0, closed ? 'Agendado sozinho em ' + TIMES[pick] + ' → contrato (cenário ideal)' : 'Escolha um horário e confirme.');
      return ctx.claim(closed ? { contracts: ['C5'], opps: ['O5'] } : pick !== null ? { opps: ['O5'] } : {});
    }
    q(ctx.body, '[data-times]').addEventListener('click', function (e) {
      var b = e.target.closest('[data-t]'); if (!b || go.textContent === 'Confirmando…') return;
      pick = Number(b.getAttribute('data-t'));
      qa(ctx.body, '[data-t]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      ctx.clear(); closed = false; setStep(sw, 1);
      go.disabled = false; go.className = 'dm-btn full'; go.textContent = 'Confirmar ' + TIMES[pick];
      ctx.tried(); paint();
    });
    go.addEventListener('click', function () {
      if (pick === null) return;
      go.disabled = true; go.textContent = 'Confirmando…';
      setStep(sw, 2);
      ctx.later(700, function () { setStep(sw, 3); toast('Reunião confirmada!', '', 'info'); });
      ctx.later(1400, function () { setStep(sw, 4); });
      ctx.later(2100, function () { setStep(sw, 5); });
      ctx.later(2800, function () {
        setStep(sw, 6); closed = true;
        go.className = 'dm-btn full ok'; go.innerHTML = ICON_CHECK + ' Agendado sem troca de mensagens';
        var d = paint(); announceSale(ctx, d, S.ticket);
      });
    });
    ctx.onTicket(paint);
    paint();
  }

  /* ══════════════════════════════════════════════════════
     15 — Sales Verification
     ══════════════════════════════════════════════════════ */
  function mVerify(ctx) {
    var V = [
      ['Lead qualificado', 'AL', 10, 'ok'], ['Ligação realizada', 'BK', 5, 'ok'], ['Reunião comprovada', 'CS', 40, 'ok'],
      ['Venda confirmada', 'DM', 100, 'ok'], ['Lead duplicado', 'EP', 50, 'dup'], ['Comprovação inválida', 'FR', 200, 'bad']
    ];
    var state = {};
    ctx.body.innerHTML =
      '<div class="dm-row"><div class="dm-sp"><div class="dm-h">Entregas enviadas</div><div class="dm-hint">Vendedores fictícios · aguardando auditoria</div></div>' +
      '<button type="button" class="dm-btn sm soft" data-all>Verificar todas</button></div>' +
      '<div class="dm-list dm-vlist">' + V.map(function (v, i) {
        return '<div class="dm-item"><div class="dm-av d">' + v[1] + '</div><div class="dm-sp"><div class="dm-b">' + v[0] + '</div><div class="dm-s">' + usd(v[2]) + '</div></div>' +
          '<div data-slot="' + i + '"><button type="button" class="dm-btn sm" data-v="' + i + '" aria-label="Verificar entrega: ' + v[0] + '">Verificar</button></div></div>';
      }).join('') + '</div>' +
      '<div class="dm-stats two dm-mt"><div class="dm-stat"><small>Aprovado p/ pagamento</small><b data-k="ok">' + usd(0) + '</b></div><div class="dm-stat"><small>Pagamento indevido evitado</small><b data-k="bad" class="dm-red">' + usd(0) + '</b></div></div>';
    function paint() {
      var ok = 0, bad = 0;
      V.forEach(function (v, i) { if (state[i] === 'done') { if (v[3] === 'ok') ok += v[2]; else bad += v[2]; } });
      animateNum(q(ctx.body, '[data-k="ok"]'), ok); animateNum(q(ctx.body, '[data-k="bad"]'), bad);
      ctx.result('Economia financeira simulada', bad, bad ? usd(bad) + ' em cobranças inválidas identificadas · despesa evitada, não é receita' : 'Verifique as entregas antes de pagar.', 'saving');
      return ctx.claim({ savings: bad });
    }
    function check(i) {
      if (state[i]) return;
      state[i] = 'run'; ctx.tried();
      var slot = q(ctx.body, '[data-slot="' + i + '"]');
      slot.innerHTML = '<span class="dm-tag"><i class="dm-spin" aria-hidden="true"></i> Analisando</span>';
      ctx.later(700, function () {
        state[i] = 'done'; var v = V[i];
        slot.innerHTML = v[3] === 'ok' ? '<span class="dm-tag g">' + ICON_CHECK + ' Aprovada</span>' : v[3] === 'dup' ? '<span class="dm-tag r">' + ICON_X + ' Duplicidade</span>' : '<span class="dm-tag r">' + ICON_X + ' Rejeitada</span>';
        var d = paint();
        if (v[3] !== 'ok') { ctx.float('−' + usd(v[2]), true); ctx.bump(); if (d.savings > 0) toast('em economia simulada!', '+' + usd(d.savings)); }
        if (V.every(function (x, k) { return state[k] === 'done'; })) q(ctx.body, '[data-all]').disabled = true;
      });
    }
    ctx.body.addEventListener('click', function (e) {
      var b = e.target.closest('[data-v]'); if (b) return check(Number(b.getAttribute('data-v')));
      if (e.target.closest('[data-all]')) V.forEach(function (v, i) { ctx.later(i * 180, function () { check(i); }); });
    });
    ctx.onTicket(paint);
    paint();
  }

  renderPanel();
})();
