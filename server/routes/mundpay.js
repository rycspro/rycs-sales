import { Router } from 'express';
import db from '../db.js';
import { configuracaoAdmin, configuracaoPublica, salvarConfiguracao, criarCheckout, mundpay, tokenValido, receberEvento, processarFila, pedidoAberto, pedidoLiberavel, liberarPedidoAbandonado } from '../services/mundpay.js';
import { stripeAtivo } from '../services/stripe.js';
import { asaasAtivo } from '../services/asaas.js';

export const mundpayPublico = Router();
mundpayPublico.post('/webhooks/mundpay/:token', (req,res) => {
 if (!tokenValido(req.params.token)) return res.status(401).json({error:'Webhook não autorizado.'});
 try { receberEvento(req.body); res.json({received:true}); setImmediate(() => processarFila().catch(() => {})); }
 catch { res.status(400).json({error:'Evento inválido.'}); }
});
const router = Router();
const admin = (req,res,next) => req.user?.role === 'admin' ? next() : res.status(403).json({error:'Apenas administradores.'});
const executar = fn => async (req,res) => {
 try { await fn(req,res); }
 catch(e) { res.status(e.status || 500).json({error:e.status ? e.message : 'Não foi possível concluir a operação Mundpay.'}); }
};
router.get('/admin/mundpay',admin,executar((_req,res) => res.json({...configuracaoAdmin(),gateways:{asaas:asaasAtivo(),stripe:stripeAtivo()}})));
router.post('/admin/mundpay',admin,executar((req,res) => res.json(salvarConfiguracao(req.body))));
router.post('/admin/mundpay/testar',admin,executar(async (_req,res) => res.json({ok:true,metodos:await mundpay('/payment-methods')})));
router.get('/mundpay/status',executar((_req,res) => res.json(configuracaoPublica())));
router.post('/mundpay/checkout',executar(async (req,res) => res.json(await criarCheckout(req.user,req.body))));
router.get('/mundpay/orders',executar((req,res) => res.json(db.prepare('SELECT id,kind,product,currency,amount,status,url,criadoEm FROM mundpay_orders WHERE userId=? ORDER BY criadoEm DESC LIMIT 30').all(req.user.id))));
router.post('/mundpay/orders/:id/cancelar',executar(async (req,res) => {
 const order = db.prepare('SELECT * FROM mundpay_orders WHERE id=? AND userId=?').get(req.params.id,req.user.id);
 if (!order?.subscriptionId) return res.status(409).json({error:'Assinatura ainda não confirmada. Concilie o pedido no painel Mundpay.'});
 await mundpay(`/subscriptions/${encodeURIComponent(order.subscriptionId)}`,{method:'DELETE',body:{mode:'end_of_cycle'}});
 res.json({ok:true,message:'Cancelamento solicitado ao fim do ciclo. O acesso será atualizado pelo webhook.'});
}));
router.post('/admin/mundpay/payments/:id/reembolsar',admin,executar(async (req,res) => {
 const payment = db.prepare('SELECT * FROM mundpay_payments WHERE id=?').get(req.params.id);
 if (!payment || payment.status !== 'paid') return res.status(409).json({error:'Pagamento não disponível para reembolso.'});
 await mundpay(`/orders/${encodeURIComponent(payment.id)}/refund`,{method:'POST'});
 res.json({ok:true,message:'Reembolso integral solicitado. Ao confirmar, o webhook retira o acesso e cancela a recorrência na Mundpay.'});
}));
router.get('/admin/mundpay/financeiro',admin,executar((_req,res) => {
 const pedidos = db.prepare('SELECT o.*,p.id paymentId,p.status paymentStatus,p.netAmount,p.method,p.country paymentCountry FROM mundpay_orders o LEFT JOIN mundpay_payments p ON p.orderId=o.id ORDER BY o.criadoEm DESC LIMIT 300').all();
 const outras = [
  ...db.prepare("SELECT id,plano product,gateway,moeda currency,CAST(ROUND(valor*100) AS INTEGER) amount,status,criadoEm,'' country,NULL netAmount FROM subscriptions WHERE gateway!='mundpay' ORDER BY criadoEm DESC LIMIT 300").all(),
  ...db.prepare("SELECT id,'deposito' product,gateway,moeda currency,CAST(ROUND(valor*100) AS INTEGER) amount,status,criadoEm,'' country,NULL netAmount FROM deposit_requests ORDER BY criadoEm DESC LIMIT 300").all(),
  ...db.prepare("SELECT id,plano product,'asaas' gateway,'BRL' currency,CAST(ROUND(valor*100) AS INTEGER) amount,status,criadoEm,'' country,NULL netAmount FROM assinaturas_profissional WHERE origem='asaas' ORDER BY criadoEm DESC LIMIT 300").all(),
  ...db.prepare("SELECT id,courseId product,'asaas' gateway,'BRL' currency,CAST(ROUND(valor*100) AS INTEGER) amount,status,criadoEm,'' country,NULL netAmount FROM course_purchases WHERE NOT EXISTS (SELECT 1 FROM mundpay_orders WHERE mundpay_orders.id=course_purchases.id) ORDER BY criadoEm DESC LIMIT 300").all()
 ];
 const pendencias = db.prepare("SELECT id,event,tentativas,erro FROM mundpay_inbox WHERE status='pendente' ORDER BY criadoEm DESC LIMIT 50").all();
 res.json({pedidos:[...pedidos.map(p=>({...p,country:p.paymentCountry||p.country,status:p.paymentStatus||p.status,gateway:'mundpay'})),...outras].sort((a,b)=>b.criadoEm-a.criadoEm),pendencias});
}));
// Executado ANTES dos handlers atuais: nunca cancela silenciosamente uma oferta
// Mundpay que ainda pode cobrar nem cria cobranças paralelas no Asaas/Stripe.
export function protegerTrocaGateway(req,res,next) {
 if (!req.user) return next();
 if (req.method === 'DELETE' && ['/subscription','/profissional/assinatura'].includes(req.path)) {
  const order = pedidoAberto(req.user,{kind:req.path==='/subscription'?'empresa':'profissional'});
  if (!order || order.kind === 'curso') return next();
  if (!order.subscriptionId) return res.status(409).json({error:'Pedido Mundpay ainda não conciliado. Confira no painel Mundpay antes de cancelar.'});
  mundpay(`/subscriptions/${encodeURIComponent(order.subscriptionId)}`,{method:'DELETE',body:{mode:'end_of_cycle'}}).then(() => res.json({ok:true,message:'Cancelamento solicitado na Mundpay ao fim do ciclo.'})).catch(() => res.status(502).json({error:'Não foi possível confirmar o cancelamento na Mundpay.'}));
  return;
 }
 if (req.method !== 'POST') return next();
 const caminhos = ['/subscription','/subscription/stripe','/subscription/pix-automatico','/profissional/assinatura'];
 if (!caminhos.includes(req.path) && !/^\/courses\/[^/]+\/comprar$/.test(req.path)) return next();
 const order = pedidoAberto(req.user,{kind:req.path.startsWith('/courses/')?'curso':req.path.startsWith('/profissional/')?'profissional':'empresa',product:req.path.startsWith('/courses/')?req.path.split('/')[2]:null});
 if (!order) return next();
 const bloquear = () => res.status(409).json({error:'Existe pedido/assinatura Mundpay em aberto. Concilie ou cancele na Mundpay antes de trocar de gateway.'});
 // Checkout abandonado: fecha a página na Mundpay e só então libera Asaas/Stripe.
 if (!pedidoLiberavel(order)) return bloquear();
 liberarPedidoAbandonado(order).then(ok => ok ? next() : bloquear()).catch(bloquear);
}
export default router;
