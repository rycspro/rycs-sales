import { normalizarPaisMundpay } from '../../shared/mundpayCountries.js';
// Contratos: docs.mundpay.com (Payments API e verificação de postbacks).
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import db, { uid, agora } from '../db.js';
import { cifrar, decifrar } from './meta.js';
import { PLANOS } from '../../shared/planos.js';
import { PLANOS_PROFISSIONAL } from '../../shared/planosProfissional.js';
import { ativarAssinatura } from '../routes/subscriptions.js';
import { acessoAoCurso } from './academy.js';
import { tratarEventoProfissional } from './planosProfissional.js';
import { tratarEventoCurso } from './academyCompra.js';

// Configuração e pedidos permanecem no mesmo banco persistente da aplicação.
db.exec(`
 CREATE TABLE IF NOT EXISTS mundpay_config (id INTEGER PRIMARY KEY CHECK(id=1), dados TEXT NOT NULL, apiKey TEXT NOT NULL, token TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS mundpay_orders (
 id TEXT PRIMARY KEY, userId TEXT NOT NULL, entityId TEXT NOT NULL, kind TEXT NOT NULL, product TEXT NOT NULL,
 cycle TEXT NOT NULL, country TEXT NOT NULL, currency TEXT NOT NULL, amount INTEGER NOT NULL,
 productUuid TEXT NOT NULL, checkoutId TEXT, checkoutClosed INTEGER NOT NULL DEFAULT 0, offerId TEXT UNIQUE, subscriptionId TEXT UNIQUE, anchorId TEXT,
 marketPolicy TEXT NOT NULL DEFAULT '{}', status TEXT NOT NULL, url TEXT, criadoEm INTEGER NOT NULL, atualizadoEm INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS mundpay_orders_user ON mundpay_orders(userId, status);
 CREATE TABLE IF NOT EXISTS mundpay_payments (
 id TEXT PRIMARY KEY, orderId TEXT NOT NULL REFERENCES mundpay_orders(id), status TEXT NOT NULL,
 amount INTEGER NOT NULL, currency TEXT NOT NULL, netAmount INTEGER, method TEXT, country TEXT,
 pagoEm INTEGER, atualizadoEm INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS mundpay_inbox (
 id TEXT NOT NULL, event TEXT NOT NULL, payload TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pendente',
 tentativas INTEGER NOT NULL DEFAULT 0, retryAt INTEGER NOT NULL DEFAULT 0, erro TEXT, criadoEm INTEGER NOT NULL, PRIMARY KEY(id,event));
`);
// Coluna aditiva (bancos em uso): marca a recorrência já encerrada na Mundpay após estorno/chargeback.
if (!db.prepare('PRAGMA table_info(mundpay_orders)').all().some(c => c.name === 'recorrenciaCancelada')) db.exec('ALTER TABLE mundpay_orders ADD COLUMN recorrenciaCancelada INTEGER NOT NULL DEFAULT 0');
const intervalos = { MENSAL: 'monthly', SEMESTRAL: 'semiannual', ANUAL: 'yearly', mensal: 'monthly', anual: 'yearly' };
const erro = (message, status = 400) => Object.assign(new Error(message), { status });
const segredoDisponivel = () => !!(process.env.META_TOKEN_KEY || process.env.JWT_SECRET);
export function configuracao() {
 const row = db.prepare('SELECT * FROM mundpay_config WHERE id=1').get();
 return row ? { ...JSON.parse(row.dados), apiKey: decifrar(row.apiKey), token: decifrar(row.token) } : { ativo: false, todosPaises: true, paises: [], mercados: [] };
}
export function configuracaoPublica() {
 const c = configuracao();
 return { ativo: c.ativo, todosPaises: c.todosPaises, paises: c.paises, mercados: c.mercados.map(({ productUuid, ...m }) => m), configurado: !!c.apiKey };
}
export function configuracaoAdmin() {
 const c = configuracao();
 const base = (process.env.PUBLIC_URL || 'https://app.rycs.pro').replace(/\/$/, '');
 return { ...configuracaoPublica(), mercados: c.mercados, webhookUrl: c.token ? `${base}/api/webhooks/mundpay/${c.token}` : null, criptografiaDisponivel: segredoDisponivel() };
}
export function salvarConfiguracao(input) {
 if (!segredoDisponivel()) throw erro('Chave de criptografia do servidor indisponível.', 503);
 const anterior = configuracao();
 if (!Array.isArray(input.mercados) || input.mercados.length > 300) throw erro('Mercados inválidos.');
 const mercados = input.mercados.map((m) => {
  const n = { kind: String(m.kind), product: String(m.product || ''), cycle: String(m.cycle || 'MENSAL'), country: normalizarPaisMundpay(m.country), currency: String(m.currency || '').toUpperCase(), amount: Number(m.amount), productUuid: String(m.productUuid || ''), priority: Number(m.priority ?? 10), gateways: Array.isArray(m.gateways) ? m.gateways : ['mundpay','stripe','asaas'] };
  if (!['empresa','profissional','curso'].includes(n.kind) || !/^[a-zA-Z0-9_-]{1,100}$/.test(n.product) || !/^[a-zA-Z0-9-]{1,100}$/.test(n.productUuid) || !['BRL','USD','EUR'].includes(n.currency) || !Number.isSafeInteger(n.amount) || n.amount < 500 || n.amount > 2000000 || (n.country && !/^[A-Z]{2,3}$/.test(n.country)) || !Number.isFinite(n.priority)) throw erro('Revise produto, país, moeda e preço (500 a 2.000.000 centavos).');
  if (n.kind === 'empresa' && (!PLANOS[n.product]?.preco || !['MENSAL','SEMESTRAL','ANUAL'].includes(n.cycle))) throw erro('Plano/ciclo empresarial inválido.');
  if (n.kind === 'profissional' && (!PLANOS_PROFISSIONAL[n.product]?.preco || !['MENSAL','SEMESTRAL','ANUAL'].includes(n.cycle))) throw erro('Plano/ciclo profissional inválido.');
  if (n.kind === 'curso' && !db.prepare('SELECT id FROM courses WHERE id=?').get(n.product)) throw erro('Curso inexistente.');
  if (n.gateways.length !== 3 || new Set(n.gateways).size !== 3 || n.gateways.some(g => !['mundpay','stripe','asaas'].includes(g))) throw erro('Prioridade de gateways inválida.');
  return n;
 });
 const paises = Array.isArray(input.paises) ? [...new Set(input.paises.map(p => normalizarPaisMundpay(p)).filter(Boolean))] : [];
 if (paises.some(p => !/^[A-Z]{2,3}$/.test(p))) throw erro('Use códigos ISO de país.');
 const dados = { ativo: input.ativo === true, todosPaises: input.todosPaises === true, paises, mercados };
 const apiKey = String(input.apiKey || anterior.apiKey || '').trim();
 if (dados.ativo && (!apiKey || !mercados.length || (!dados.todosPaises && !paises.length))) throw erro('Informe a API Key e pelo menos um mercado/país.');
 db.prepare('INSERT INTO mundpay_config VALUES (1,?,?,?) ON CONFLICT(id) DO UPDATE SET dados=excluded.dados,apiKey=excluded.apiKey,token=excluded.token')
 .run(JSON.stringify(dados), cifrar(apiKey), cifrar(anterior.token || randomBytes(32).toString('hex')));
 return configuracaoAdmin();
}
let fetchImpl = (...a) => fetch(...a);
export function usarFetch(fn) { fetchImpl = fn; }
export async function mundpay(path, { method = 'GET', body } = {}) {
 const c = configuracao();
 if (!c.apiKey) throw erro('Mundpay não configurada.', 503);
 let r;
 try { r = await fetchImpl(`https://v2.mundpay.com/api/v1/public${path}`, { method, headers: { 'X-API-Key': c.apiKey, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(7000), redirect: 'error' }); }
 catch { throw erro('Mundpay indisponível. O pedido será mantido para conciliação; não tente outro gateway.', 502); }
 const json = r.status === 204 ? {} : await r.json().catch(() => ({}));
 if (!r.ok) throw Object.assign(erro('A Mundpay recusou a operação. Confira credenciais e produto no painel Mundpay.', r.status === 422 ? 400 : 502), { rejeitado: [400,401,403,422].includes(r.status), statusRemoto: r.status, codigo: json.code });
 return json.data;
}
export function tokenValido(value) {
 const token = configuracao().token;
 if (!token || typeof value !== 'string') return false;
 return timingSafeEqual(createHash('sha256').update(token).digest(), createHash('sha256').update(value).digest());
}
export function mercadoPara({ kind, product, cycle, country = '', currency }) {
 const c = configuracao();
 if (!c.ativo) throw erro('Mundpay desativada.', 503);
 country = normalizarPaisMundpay(country);
 if (!c.todosPaises && !c.paises.map(normalizarPaisMundpay).includes(country)) throw erro('Selecione um país habilitado.');
 const m = c.mercados.filter(m => m.kind === kind && m.product === product && m.cycle === cycle && m.currency === currency && (!m.country || normalizarPaisMundpay(m.country) === country))
 .sort((a,b) => Number(!!b.country)-Number(!!a.country) || a.priority-b.priority)[0];
 if (!m) throw erro('Não há oferta Mundpay para este produto, ciclo e mercado.');
 return m;
}
export function pedidoAberto(user, {kind=null,product=null} = {}) {
 return db.prepare("SELECT * FROM mundpay_orders WHERE entityId=? AND (? IS NULL OR kind=?) AND (? IS NULL OR product=?) AND (status IN ('criando','pendente','indefinido','ativa','past_due','suspended') OR (kind!='curso' AND status NOT IN ('canceled','expired','falhou'))) ORDER BY criadoEm DESC LIMIT 1").get(user.entityId,kind,kind,kind==='curso'?product:null,kind==='curso'?product:null);
}
// Checkout emitido e nunca pago: só solta a trava depois que a Mundpay confirma
// a página desativada. Pago, conciliando ou sem checkout conhecido continua bloqueado.
export function pedidoLiberavel(order) {
 return !!order && order.status === 'pendente' && !order.subscriptionId && !!order.checkoutId && !!order.offerId
  && !db.prepare('SELECT 1 FROM mundpay_payments WHERE orderId=?').get(order.id)
  && !db.prepare("SELECT 1 FROM mundpay_inbox WHERE status='pendente' AND criadoEm>=?").get(order.criadoEm);
}
export async function liberarPedidoAbandonado(order) {
 if (!pedidoLiberavel(order)) return false;
 try { await mundpay(`/products/${order.productUuid}/checkouts/${encodeURIComponent(order.checkoutId)}`, {method:'PUT',body:{offer_id:order.offerId,is_active:false}}); }
 catch { return false; }
 const atual = db.prepare('SELECT * FROM mundpay_orders WHERE id=?').get(order.id);
 if (!pedidoLiberavel(atual)) return false;
 const t = agora();
 db.transaction(() => {
  db.prepare("UPDATE mundpay_orders SET status='expired',checkoutClosed=1,atualizadoEm=? WHERE id=? AND status='pendente'").run(t,order.id);
  if (order.kind === 'empresa') db.prepare("UPDATE subscriptions SET status='cancelada',atualizadoEm=? WHERE id=? AND status='pendente'").run(t,order.id);
  if (order.kind === 'profissional') db.prepare("UPDATE assinaturas_profissional SET status='expirada',atualizadoEm=? WHERE id=? AND status='pendente'").run(t,order.id);
  if (order.kind === 'curso') db.prepare("UPDATE course_purchases SET status='expirada',atualizadoEm=? WHERE id=? AND status='pendente'").run(t,order.id);
 })();
 return true;
}
function validarOutrosGateways(user, kind, product) {
 if (kind === 'empresa') {
  if (db.prepare("SELECT 1 FROM subscriptions WHERE companyId=? AND gateway!='mundpay' AND status IN ('pendente','ativa','trial','inadimplente') AND (asaasId IS NOT NULL OR asaasAutorizacaoId IS NOT NULL OR stripeSessionId IS NOT NULL OR stripeSubscriptionId IS NOT NULL)").get(user.entityId)) throw erro('Encerre e concilie a assinatura existente antes de abrir outro gateway.',409);
  if (db.prepare('SELECT 1 FROM credit_subscription_attempts WHERE companyId=?').get(user.entityId)) throw erro('Há uma cobrança de cartão em processamento.',409);
 } else if (kind === 'profissional') {
  if (process.env.PLANOS_PROFISSIONAL_ATIVO !== '1') throw erro('Planos profissionais ainda não habilitados.',503);
  if (db.prepare("SELECT 1 FROM assinaturas_profissional WHERE sellerId=? AND status IN ('pendente','ativa','atrasada')").get(user.entityId)) throw erro('Já existe uma assinatura. Concilie antes de abrir outro gateway.',409);
 } else {
  const curso = db.prepare('SELECT * FROM courses WHERE id=?').get(product);
  if (!curso || curso.status !== 'publicado' || curso.gratuito || !db.prepare('SELECT 1 FROM course_lessons WHERE courseId=? LIMIT 1').get(product)) throw erro('Curso indisponível.',404);
  if (acessoAoCurso({curso,sellerId:user.entityId}).acesso) throw erro('Você já tem acesso a este curso.',409);
  if (db.prepare("SELECT 1 FROM course_purchases WHERE sellerId=? AND courseId=? AND status IN ('pendente','paga')").get(user.entityId,product) || db.prepare("SELECT 1 FROM course_enrollments WHERE sellerId=? AND courseId=? AND origem!='reembolsado'").get(user.entityId,product)) throw erro('Curso já adquirido ou pagamento pendente.',409);
 }
}
export async function criarCheckout(user, input) {
 const {kind,product,cycle,currency} = input;
 if ((kind === 'empresa' && user.role !== 'empresa') || (['curso','profissional'].includes(kind) && user.role !== 'vendedor') || !['empresa','profissional','curso'].includes(kind)) throw erro('Produto indisponível para este perfil.',403);
 const country = normalizarPaisMundpay(input.country);
 if (country && !/^[A-Z]{2,3}$/.test(country)) throw erro('País inválido.');
 const m = mercadoPara({kind,product,cycle,country,currency});
 const existing = pedidoAberto(user,{kind,product});
 if (existing) {
  if (existing.kind === kind && existing.product === product && existing.cycle === cycle && existing.currency === currency && existing.country === country && existing.url && existing.status === 'pendente') return { id: existing.id, url: existing.url };
  if (!(await liberarPedidoAbandonado(existing))) throw erro('Há um pedido ou assinatura Mundpay em aberto. Aguarde a conciliação antes de cobrar novamente.',409);
 }
 validarOutrosGateways(user,kind,product);
 if (kind !== 'curso') {
  const methods = await mundpay('/payment-methods');
  if (!Array.isArray(methods) || !methods.some(m => m.type === 'credit_card')) throw erro('Cartão recorrente indisponível nesta conta.',503);
 }
 if (pedidoAberto(user,{kind,product})) throw erro('Pedido já em processamento.',409);
 validarOutrosGateways(user,kind,product);
 const id = uid(), t = agora();
 db.transaction(() => {
  db.prepare("INSERT INTO mundpay_orders (id,userId,entityId,kind,product,cycle,country,currency,amount,productUuid,status,criadoEm,atualizadoEm) VALUES (?,?,?,?,?,?,?,?,?,?,'criando',?,?)")
   .run(id,user.id,user.entityId,kind,product,cycle,country,currency,m.amount,m.productUuid,t,t);
  const c = configuracao();
  db.prepare('UPDATE mundpay_orders SET marketPolicy=? WHERE id=?').run(JSON.stringify({country:m.country,allowed:c.todosPaises ? null : c.paises}),id);
  if (kind === 'empresa') db.prepare("INSERT INTO subscriptions (id,companyId,plano,status,valor,ciclo,gateway,moeda,criadoEm,atualizadoEm,formaPagamento) VALUES (?,?,?,'pendente',?,?,'mundpay',?,?,?,'MUNDPAY')").run(id,user.entityId,product,m.amount/100,cycle,currency,t,t);
  if (kind === 'profissional') db.prepare("INSERT INTO assinaturas_profissional (id,sellerId,plano,ciclo,valor,origem,criadoEm) VALUES (?,?,?,?,?,'mundpay',?)").run(id,user.entityId,product,cycle,m.amount/100,t);
  if (kind === 'curso') db.prepare("INSERT INTO course_purchases (id,courseId,sellerId,valor,criadoEm) VALUES (?,?,?,?,?)").run(id,product,user.entityId,m.amount/100,t);
 })();
 try {
  let checkout;
  if (kind === 'curso') {
   checkout = await mundpay('/payment-links',{method:'POST',body:{product_uuid:m.productUuid,amount:m.amount,currency,sku:id,name:`RYCS ${product}`}});
   db.prepare('UPDATE mundpay_orders SET offerId=? WHERE id=?').run(checkout?.offer_id || null,id);
  } else {
   const offer = await mundpay(`/products/${m.productUuid}/offers`,{method:'POST',body:{name:`RYCS ${product} ${id}`,price:m.amount,currency,sku:id,payment_type:'recurring',recurring_interval:intervalos[cycle],payment_methods:['credit_card']}});
   if (!offer?.id) throw erro('Resposta inválida da Mundpay.',502);
   db.prepare('UPDATE mundpay_orders SET offerId=? WHERE id=?').run(offer.id,id);
   checkout = await mundpay(`/products/${m.productUuid}/checkouts`,{method:'POST',body:{name:`RYCS ${id}`,offer_id:offer.id}});
  }
  const checkoutId = checkout?.checkout_id || checkout?.id;
  if (!checkoutId) throw erro('Checkout sem identificador para conciliação.',502);
  db.prepare('UPDATE mundpay_orders SET checkoutId=? WHERE id=?').run(checkoutId,id);
  const url = new URL(checkout?.link);
  if (url.protocol !== 'https:' || url.username || url.password) throw erro('URL de checkout inválida.',502);
  if (country) url.searchParams.set('country',country);
  url.searchParams.set('sck',id);
  db.prepare("UPDATE mundpay_orders SET url=?,status='pendente',atualizadoEm=? WHERE id=?").run(url.toString(),agora(),id);
  return { id, url:url.toString() };
 } catch (e) {
  // Sem retry de POST: a API não documenta chave de idempotência.
  db.prepare('UPDATE mundpay_orders SET status=?,atualizadoEm=? WHERE id=?').run(e.rejeitado ? 'falhou' : 'indefinido',agora(),id);
  if(e.rejeitado) {
   if(kind==='empresa') db.prepare("UPDATE subscriptions SET status='cancelada' WHERE id=?").run(id);
   if(kind==='profissional') db.prepare("UPDATE assinaturas_profissional SET status='expirada' WHERE id=?").run(id);
   if(kind==='curso') db.prepare("UPDATE course_purchases SET status='expirada' WHERE id=?").run(id);
  }
  throw e;
 }
}
export function receberEvento(payload) {
 if (!payload || typeof payload.id !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(payload.id) || typeof payload.event_type !== 'string') throw erro('Payload inválido.');
 const permitidos = ['order.paid','order.refunded','order.chargeback','order.refused','order.awaiting_payment','subscription.created','subscription.activated','subscription.reactivated','subscription.canceled','subscription.past_due','subscription.suspended','subscription.expired'];
 if (!permitidos.includes(payload.event_type)) return;
 db.prepare('INSERT OR IGNORE INTO mundpay_inbox (id,event,payload,criadoEm) VALUES (?,?,?,?)').run(payload.id,payload.event_type + (payload.event_type.startsWith('subscription.') ? `:${payload.subscription?.current_cycle || 0}` : ''),JSON.stringify(payload),agora());
}
const terminal = s => ['refunded','chargedback','chargeback'].includes(s);
function revogar(order, motivo) {
 if (order.kind === 'empresa') {
  db.prepare("UPDATE subscriptions SET status='inadimplente',falhaMotivo=?,atualizadoEm=? WHERE id=?").run(motivo,agora(),order.id);
  // Não sobrescreve eventual plano posterior de outro gateway.
  if (!db.prepare("SELECT 1 FROM subscriptions WHERE companyId=? AND id!=? AND status IN ('ativa','trial')").get(order.entityId,order.id)) db.prepare('UPDATE companies SET assinatura=NULL WHERE id=? AND assinatura=?').run(order.entityId,order.product);
 }
}
function aplicarPagamento(order, remote, payload) {
 const id = remote.id, status = remote.status;
 const anterior = db.prepare('SELECT * FROM mundpay_payments WHERE id=?').get(id);
 if (order.kind === 'curso' && order.anchorId && order.anchorId !== id) throw erro('Oferta avulsa já utilizada.');
 if (anterior && anterior.orderId !== order.id) throw erro('Pagamento já vinculado a outro pedido.');
 if (terminal(anterior?.status) && (!terminal(status) || anterior.status === status)) return;
 if (anterior?.status === 'paid' && !terminal(status)) return;
 const net = Number(payload.net_amount);
 const netAmount = payload.net_amount != null && Number.isSafeInteger(net) && net >= 0 && net <= order.amount ? net : null;
 const t = agora();
 db.prepare('INSERT INTO mundpay_payments (id,orderId,status,amount,currency,netAmount,method,country,pagoEm,atualizadoEm) VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status,netAmount=COALESCE(excluded.netAmount,mundpay_payments.netAmount),pagoEm=COALESCE(excluded.pagoEm,mundpay_payments.pagoEm),atualizadoEm=excluded.atualizadoEm')
 .run(id,order.id,status,order.amount,order.currency,netAmount,remote.payment_method || null,remote.country || order.country,Date.parse(remote.paid_at)||null,t);
 const payment = { id, value:order.amount/100, dueDate:(remote.paid_at || new Date().toISOString()).slice(0,10), externalReference:`${order.kind === 'curso' ? 'curso' : 'prof'}:${order.id}` };
 if (status === 'paid') {
  const posterior = db.prepare("SELECT 1 FROM mundpay_payments WHERE orderId=? AND id!=? AND status IN ('refunded','chargedback','chargeback') AND pagoEm>=?").get(order.id,id,Date.parse(remote.paid_at)||anterior?.pagoEm||0);
  if (posterior) return;
  if (order.kind === 'empresa') {
   ativarAssinatura(order.id, { gateway: 'mundpay' });
  } else if (order.kind === 'curso') tratarEventoCurso('PAYMENT_CONFIRMED',payment);
  else tratarEventoProfissional('PAYMENT_CONFIRMED',payment);
  db.prepare("UPDATE mundpay_orders SET status=?,anchorId=COALESCE(anchorId,?),atualizadoEm=? WHERE id=?").run(order.kind === 'curso' ? 'paga' : 'ativa',id,t,order.id);
 } else if (terminal(status)) {
  // Estorno de um ciclo antigo não remove o período pago por um ciclo posterior.
  const posterior = db.prepare("SELECT 1 FROM mundpay_payments WHERE orderId=? AND id!=? AND status='paid' AND pagoEm>?").get(order.id,id,Date.parse(remote.paid_at)||anterior?.pagoEm||0);
  if (posterior) return;
  revogar(order,status);
  if (order.kind === 'curso') tratarEventoCurso('PAYMENT_REFUNDED',payment);
  if (order.kind === 'profissional') tratarEventoProfissional('PAYMENT_REFUNDED',payment);
  db.prepare('UPDATE mundpay_orders SET status=?,atualizadoEm=? WHERE id=?').run(status,t,order.id);
 }
}
export async function processarEvento(payload) {
 const remote = await mundpay(`/orders/${encodeURIComponent(payload.id)}`);
 if (!remote || remote.id !== payload.id || typeof remote.offer_id !== 'string') throw erro('Pedido externo inválido.');
 const order = db.prepare('SELECT * FROM mundpay_orders WHERE offerId=?').get(remote.offer_id);
 if (!order) return 'sem_pedido';
 if (Number(remote.amount) !== order.amount || remote.currency !== order.currency || (remote.sku && remote.sku !== order.id)) throw erro('Valor, moeda ou SKU divergente.');
 if (remote.status === 'charged_back' || remote.status === 'chargeback') remote.status = 'chargedback';
 const policy = JSON.parse(order.marketPolicy || '{}');
 const effectiveCountry = normalizarPaisMundpay(remote.country);
 // A API devolve o país efetivo: rejeita mudança de mercado com preço restrito.
 // Use o mesmo código ISO que a conta Mundpay retorna (alpha-2 ou alpha-3).
 if ((policy.country && effectiveCountry !== normalizarPaisMundpay(policy.country)) || (policy.allowed && !policy.allowed.map(normalizarPaisMundpay).includes(effectiveCountry))) throw erro('País divergente do mercado autorizado.');
 // O offerId foi obtido diretamente da API durante a criação no produto aprovado.
 let subscription = null;
 const subscriptionId = payload.subscription?.public_id || order.subscriptionId;
 if (order.kind !== 'curso' && payload.event_type === 'order.paid' && !subscriptionId) throw erro('Aguardando identificação da assinatura recorrente.');
 if (subscriptionId) {
  subscription = await mundpay(`/subscriptions/${encodeURIComponent(subscriptionId)}`);
  if (!subscription || subscription.id !== subscriptionId || subscription.currency !== order.currency || Number(subscription.snapshot_price_cents) !== order.amount) throw erro('Assinatura divergente.');
  const anchor = await mundpay(`/orders/${encodeURIComponent(subscription.signup_order?.uuid || '')}`);
  if (!anchor || anchor.offer_id !== order.offerId || (anchor.sku && anchor.sku !== order.id)) throw erro('Assinatura sem pedido âncora válido.');
  if (order.subscriptionId && order.subscriptionId !== subscription.id) throw erro('Oferta já utilizada por outra assinatura.');
  if (subscription.signup_order?.payment_type !== 'recurring' || subscription.signup_order?.recurring_interval !== intervalos[order.cycle]) throw erro('Ciclo recorrente divergente.');
  if (payload.event_type === 'order.paid' && !(Date.parse(subscription.next_billing_at || subscription.ends_at) > agora())) throw erro('Período pago da assinatura indisponível.');
 }
 const result = db.transaction(() => {
  if (subscription) db.prepare('UPDATE mundpay_orders SET subscriptionId=? WHERE id=?').run(subscription.id,order.id);
  if (payload.event_type.startsWith('order.')) {
   const expected = {'order.paid':'paid','order.refunded':'refunded','order.chargeback':'chargedback','order.refused':'refused','order.awaiting_payment':'awaiting_payment'}[payload.event_type];
   // Eventos atrasados usam o estado atual consultado na API; nunca reativam estornos.
   if (remote.status === expected || terminal(remote.status)) aplicarPagamento(order,remote,payload);
   else if (['order.paid','order.refunded','order.chargeback'].includes(payload.event_type)) throw erro('Estado financeiro ainda não confirmado pela API; aguarde conciliação.',503);
  }
  if (subscription) {
   const next = (['canceled','expired'].includes(subscription.status) ? Date.parse(subscription.ends_at) : Date.parse(subscription.next_billing_at)) || Date.parse(subscription.ends_at) || null;
   if (order.kind === 'empresa') db.prepare('UPDATE subscriptions SET proximaCobranca=? WHERE id=?').run(next,order.id);
   if (order.kind === 'profissional' && next) db.prepare('UPDATE assinaturas_profissional SET proximaCobranca=?,pagoAte=CASE WHEN pagoAte IS NOT NULL THEN ? ELSE pagoAte END WHERE id=?').run(next,next,order.id);
   if (subscription.status === 'active' && payload.event_type === 'subscription.reactivated' && next > agora() && db.prepare('SELECT status FROM mundpay_payments WHERE orderId=? ORDER BY pagoEm DESC,atualizadoEm DESC LIMIT 1').get(order.id)?.status === 'paid') {
    if (order.kind === 'empresa') ativarAssinatura(order.id,{gateway:'mundpay'});
    if (order.kind === 'profissional') db.prepare("UPDATE assinaturas_profissional SET status='ativa' WHERE id=?").run(order.id);
    db.prepare("UPDATE mundpay_orders SET status='ativa' WHERE id=?").run(order.id);
   }
   if (['canceled','expired','suspended','past_due'].includes(subscription.status)) {
    revogar(order,subscription.status);
    if (order.kind === 'profissional') db.prepare("UPDATE assinaturas_profissional SET status=?,atualizadoEm=? WHERE id=? AND status NOT IN ('reembolsada','expirada')").run(['canceled','expired'].includes(subscription.status) ? 'cancelada' : 'atrasada',agora(),order.id);
    db.prepare('UPDATE mundpay_orders SET status=?,atualizadoEm=? WHERE id=?').run(subscription.status,agora(),order.id);
   }
  }
  return 'processado';
 })();
 // Encerra a página individual após pagamento; a oferta e a assinatura permanecem separadas.
 if ((remote.status === 'paid' || terminal(remote.status)) && order.checkoutId && !order.checkoutClosed) {
  await mundpay(`/products/${order.productUuid}/checkouts/${encodeURIComponent(order.checkoutId)}`, {method:'PUT',body:{offer_id:order.offerId,is_active:false}});
  db.prepare('UPDATE mundpay_orders SET checkoutClosed=1 WHERE id=?').run(order.id);
 }
 await cancelarRecorrenciaEstornada(order.id);
 return result;
}
// Estorno/chargeback do ciclo vigente encerra a assinatura na hora: o reembolso da
// Mundpay não cancela a recorrência e o cliente seria cobrado no ciclo seguinte.
async function cancelarRecorrenciaEstornada(orderId) {
 const o = db.prepare('SELECT * FROM mundpay_orders WHERE id=?').get(orderId);
 if (!o || o.kind === 'curso' || !o.subscriptionId || o.recorrenciaCancelada || !terminal(o.status)) return;
 try { await mundpay(`/subscriptions/${encodeURIComponent(o.subscriptionId)}?mode=immediate`, {method:'DELETE'}); }
 catch (e) { if (!(e.statusRemoto === 409 && e.codigo === 'subscription_not_cancelable')) throw e; }
 db.prepare('UPDATE mundpay_orders SET recorrenciaCancelada=1,atualizadoEm=? WHERE id=?').run(agora(),o.id);
}
let processando = false;
export async function processarFila() {
 if (processando) return;
 processando = true;
 try {
  for (const row of db.prepare("SELECT * FROM mundpay_inbox WHERE status='pendente' AND retryAt<=? ORDER BY criadoEm LIMIT 10").all(agora())) {
   try {
    await processarEvento(JSON.parse(row.payload));
    db.prepare("UPDATE mundpay_inbox SET status='processado',erro=NULL WHERE id=? AND event=?").run(row.id,row.event);
   } catch {
    db.prepare("UPDATE mundpay_inbox SET tentativas=tentativas+1,retryAt=?,erro='Falha de validação ou indisponibilidade; aguardando conciliação' WHERE id=? AND event=?").run(agora()+Math.min(21600000,60000*2**Math.min(row.tentativas,9)),row.id,row.event);
   }
  }
 } finally { processando = false; }
}
export function iniciarMundpay() { setInterval(() => { processarFila().catch(() => {}); },60000).unref(); }
