import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
const dir = mkdtempSync(join(tmpdir(),'rycs-mundpay-'));
Object.assign(process.env,{DB_PATH:join(dir,'test.db'),NODE_ENV:'test',JWT_SECRET:'test-mundpay-key',PUBLIC_URL:'https://beta.rycs.pro',PLANOS_PROFISSIONAL_ATIVO:'1',RESEND_API_KEY:'',ANTHROPIC_API_KEY:''});
const mp = await import('../server/services/mundpay.js');
const {default:db} = await import('../server/db.js');
const {default:routes,mundpayPublico,protegerTrocaGateway} = await import('../server/routes/mundpay.js');
const year = new Date().getUTCFullYear() + 1;
const dates = { first: `${year}-01-01T12:00:00Z`, second: `${year}-02-01T12:00:00Z`, third: `${year}-03-01T12:00:00Z` };
let seq=0, fail=false, failPost=false, onDelete=null; const requests=[], externals=new Map(), subs=new Map();
mp.usarFetch(async (url,options) => {
 const path=new URL(url).pathname.replace('/api/v1/public','');
 const body=options.body?JSON.parse(options.body):null;
 requests.push({path,body,options,url});
 if(fail || (failPost && options.method==='POST')) throw new Error('timeout');
 if(options.method==='DELETE' && onDelete) return onDelete(url);
 let data;
 if(path==='/payment-methods') data=[{type:'credit_card',countries:['GLOBAL']},{type:'pix',countries:['BR']}];
 else if(options.method==='POST' && /\/offers$/.test(path)) data={id:`offer-${++seq}`};
 else if(options.method==='POST' && /\/checkouts$/.test(path)) data={id:`checkout-${seq}`,link:`https://pay.mundpay.com/checkout-${seq}`} ;
 else if(path==='/payment-links') data={checkout_id:`checkout-${seq+1}`,offer_id:`offer-${++seq}`,link:`https://pay.mundpay.com/checkout-${seq}`};
 else if(options.method==='PUT' && /\/checkouts\//.test(path)) data={ok:true};
 else if(path.startsWith('/orders/')) data=externals.get(path.slice('/orders/'.length));
 else if(path.startsWith('/subscriptions/')) data=subs.get(path.slice('/subscriptions/'.length));
 return {ok:!!data,status:data?200:404,json:async()=>({data})};
});
const row=id=>db.prepare('SELECT * FROM mundpay_orders WHERE id=?').get(id);
function empresa(id) {
 db.prepare('INSERT INTO companies (id,nome,produto,criadoEm) VALUES (?,?,?,?)').run(id,id,'CRM',Date.now());
 db.prepare('INSERT INTO users (id,email,senha,role,entityId,criadoEm) VALUES (?,?,?,?,?,?)').run('u-'+id,id+'@example.invalid','x','empresa',id,Date.now());
 return {id:'u-'+id,role:'empresa',entityId:id};
}
function vendedor(id) {
 db.prepare('INSERT INTO sellers (id,nome,email,whats,criadoEm) VALUES (?,?,?,?,?)').run(id,id,id+'@example.invalid','',Date.now());
 db.prepare('INSERT INTO users (id,email,senha,role,entityId,criadoEm) VALUES (?,?,?,?,?,?)').run('u-'+id,id+'@example.invalid','x','vendedor',id,Date.now());
 return {id:'u-'+id,role:'vendedor',entityId:id};
}
const market={kind:'empresa',product:'growth',cycle:'MENSAL',country:'',currency:'USD',amount:79900,productUuid:'approved-product'};
let config={ativo:true,todosPaises:true,paises:[],mercados:[market]};
mp.salvarConfiguracao({...config,apiKey:'api-secret-test'});
const input={kind:'empresa',product:'growth',cycle:'MENSAL',country:'US',currency:'USD',amount:1};
async function checkout(id,override={}) {const user=empresa(id);const result=await mp.criarCheckout(user,{...input,...override});return {user,order:row(result.id),result};}
function paid(order,id='sale-'+order.id,{date=dates.first,next=dates.second,status='active'}={}) {
 const external={id,status:'paid',amount:order.amount,currency:order.currency,sku:order.id,offer_id:order.offerId,payment_method:'credit_card',paid_at:date};
 externals.set(id,external);
 const sid='sub-'+order.id;
 const sub={id:sid,currency:order.currency,snapshot_price_cents:order.amount,status,next_billing_at:next,current_cycle:1,signup_order:{uuid:id,status:'paid',payment_type:'recurring',recurring_interval:'monthly'}};
 subs.set(sid,sub);
 return {id,event_type:'order.paid',status:'paid',net_amount:order.amount-100,subscription:{public_id:sid,current_cycle:1}};
}
test.after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});

test('credenciais criptografadas, segredo estável e resposta pública sem secrets',()=>{
 const raw=db.prepare('SELECT * FROM mundpay_config').get();
 assert.ok(!JSON.stringify(raw).includes('api-secret-test'));
 assert.equal(mp.configuracao().apiKey,'api-secret-test');
 assert.ok(!JSON.stringify(mp.configuracaoPublica()).includes('secret'));
 const url=mp.configuracaoAdmin().webhookUrl;
 assert.match(url,/^https:\/\/beta\.rycs\.pro\/api\/webhooks\/mundpay\/[a-f0-9]{64}$/);
 const token=url.split('/').at(-1);assert.ok(mp.tokenValido(token));assert.ok(!mp.tokenValido(token+'x'));
 mp.salvarConfiguracao(config);assert.equal(mp.configuracaoAdmin().webhookUrl,url);
});
test('valida mercados e aceita países sem lista fixa',()=>{
 assert.throws(()=>mp.salvarConfiguracao({...config,mercados:[{...market,currency:'INVALID'}]}));
 assert.throws(()=>mp.salvarConfiguracao({...config,mercados:[{...market,amount:499}]}));
 assert.equal(mp.mercadoPara({...input,country:'NZ'}).amount,79900);
 mp.salvarConfiguracao({...config,mercados:[market,{...market,country:'NZ',amount:69900}]});
 assert.equal(mp.mercadoPara({...input,country:'NZ'}).amount,69900);
 mp.salvarConfiguracao({...config,todosPaises:false,paises:['US']});
 assert.throws(()=>mp.mercadoPara({...input,country:'NZ'}));
 mp.salvarConfiguracao(config);
});
test('checkout recorrente usa preço do servidor, SKU e produto aprovado; repetições reutilizam URL',async()=>{
 const {user,order,result}=await checkout('checkout');
 const offer=requests.find(r=>r.body?.sku===order.id);
 assert.equal(offer.path,'/products/approved-product/offers');assert.equal(offer.body.price,79900);assert.equal(offer.body.payment_type,'recurring');assert.equal(offer.body.recurring_interval,'monthly');
 assert.equal(new URL(result.url).searchParams.get('country'),'USA');
 assert.equal(new URL(result.url).searchParams.get('sck'),order.id);
 const count=requests.length;assert.deepEqual(await mp.criarCheckout(user,input),result);assert.equal(requests.length,count);
 assert.ok([null,'free'].includes(db.prepare('SELECT assinatura FROM companies WHERE id=?').get(user.entityId).assinatura));
});
test('timeout mantém pedido indefinido e bloqueia nova tentativa ou outro gateway',async()=>{
 const user=empresa('timeout');failPost=true;
 await assert.rejects(mp.criarCheckout(user,input));failPost=false;
 assert.equal(mp.pedidoAberto(user).status,'indefinido');
 await assert.rejects(mp.criarCheckout(user,input),/em aberto/);
 let code=0;protegerTrocaGateway({method:'POST',path:'/subscription/stripe',user},{status(n){code=n;return this;},json(){}},()=>assert.fail('não deve abrir Stripe'));
 assert.equal(code,409);
});
test('não abre Mundpay quando Stripe/Asaas já possui assinatura',async()=>{
 const user=empresa('other');
 db.prepare("INSERT INTO subscriptions (id,companyId,plano,status,gateway,stripeSessionId,criadoEm) VALUES ('existing','other','growth','pendente','stripe','cs-test',?)").run(Date.now());
 await assert.rejects(mp.criarCheckout(user,input),/assinatura existente/);
});
test('pagamento verificado ativa plano e benefícios uma única vez',async()=>{
 const {order,user}=await checkout('activation');const event=paid(order);
 await mp.processarEvento(event);
 assert.equal(db.prepare('SELECT assinatura FROM companies WHERE id=?').get(user.entityId).assinatura,'growth');
 assert.ok(db.prepare('SELECT 1 FROM grupos_suporte WHERE companyId=?').get(user.entityId));
 const count=db.prepare('SELECT COUNT(*) n FROM notifications').get().n;
 await mp.processarEvento(event);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM notifications').get().n,count);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM mundpay_payments WHERE orderId=?').get(order.id).n,1);
 assert.equal(db.prepare('SELECT proximaCobranca FROM subscriptions WHERE id=?').get(order.id).proximaCobranca,Date.parse(dates.second));
});
test('recusa valor, moeda, SKU, assinatura e ciclo divergentes',async()=>{
 const {order}=await checkout('fraud');const event=paid(order), remote=externals.get(event.id), subscription=subs.get(event.subscription.public_id);
 for(const [field,value] of [['amount',1],['currency','EUR'],['sku','someone-else']]) { const old=remote[field];remote[field]=value;await assert.rejects(mp.processarEvento(event));remote[field]=old; }
 subscription.signup_order.recurring_interval='yearly';await assert.rejects(mp.processarEvento(event));subscription.signup_order.recurring_interval='monthly';
 subscription.signup_order.uuid='unknown';await assert.rejects(mp.processarEvento(event));
 assert.equal(row(order.id).status,'pendente');
 assert.equal(db.prepare('SELECT COUNT(*) n FROM mundpay_payments WHERE orderId=?').get(order.id).n,0);
});
test('evento de assinatura criada não libera acesso sem order.paid',async()=>{
 const {order,user}=await checkout('created');const event=paid(order);event.event_type='subscription.created';
 await mp.processarEvento(event);
 assert.equal(row(order.id).status,'pendente');assert.ok([null,'free'].includes(db.prepare('SELECT assinatura FROM companies WHERE id=?').get(user.entityId).assinatura));
});
test('estorno antes de aprovação e replay de paid não reativam benefícios',async()=>{
 const {order,user}=await checkout('refund-first');const event=paid(order);externals.get(event.id).status='refunded';
 await mp.processarEvento({...event,event_type:'order.refunded'});await mp.processarEvento(event);
 assert.equal(row(order.id).status,'refunded');assert.ok([null,'free'].includes(db.prepare('SELECT assinatura FROM companies WHERE id=?').get(user.entityId).assinatura));
});
test('chargeback revoga acesso e evento atrasado não reativa',async()=>{
 const {order,user}=await checkout('chargeback');const event=paid(order);await mp.processarEvento(event);
 externals.get(event.id).status='chargedback';await mp.processarEvento({...event,event_type:'order.chargeback'});
 await mp.processarEvento(event);assert.equal(row(order.id).status,'chargedback');assert.ok([null,'free'].includes(db.prepare('SELECT assinatura FROM companies WHERE id=?').get(user.entityId).assinatura));
});
test('renovação, reembolso antigo e cancelamento usam estado atual da API',async()=>{
 const {order,user}=await checkout('renewal');const first=paid(order);await mp.processarEvento(first);
 const renewal=paid(order,'renewal-sale',{date:dates.second,next:dates.third});
 // A assinatura continua apontando para o pedido âncora original.
 subs.get(renewal.subscription.public_id).signup_order.uuid=first.id;
 await mp.processarEvento(renewal);externals.get(first.id).status='refunded';await mp.processarEvento({...first,event_type:'order.refunded'});
 assert.equal(row(order.id).status,'ativa');
 subs.get(renewal.subscription.public_id).status='canceled';await mp.processarEvento({...renewal,event_type:'subscription.canceled'});
 assert.equal(row(order.id).status,'canceled');assert.ok([null,'free'].includes(db.prepare('SELECT assinatura FROM companies WHERE id=?').get(user.entityId).assinatura));
});
test('aprovação antiga não restaura período de um ciclo posterior estornado',async()=>{
 const {order}=await checkout('old-cycle');
 const first=paid(order);await mp.processarEvento(first);
 const newer=paid(order,'newer-refund',{date:dates.second,next:dates.third});
 subs.get(newer.subscription.public_id).signup_order.uuid=first.id;
 externals.get(newer.id).status='refunded';await mp.processarEvento({...newer,event_type:'order.refunded'});
 // Remove apenas o registro antigo para simular entrega atrasada nunca processada.
 db.prepare('DELETE FROM mundpay_payments WHERE id=?').run(first.id);
 await mp.processarEvento(first);assert.equal(row(order.id).status,'refunded');
});
test('país efetivo da API não pode contornar preço por mercado',async()=>{
 mp.salvarConfiguracao({...config,mercados:[{...market,country:'USA'}]});
 const {order}=await checkout('country-bound',{country:'USA'});const event=paid(order);
 externals.get(event.id).country='MEX';await assert.rejects(mp.processarEvento(event),/País divergente/);
 assert.equal(row(order.id).status,'pendente');mp.salvarConfiguracao(config);
});
test('falha ao consultar métodos não reserva pedido nem impede nova tentativa',async()=>{
 const user=empresa('methods');fail=true;await assert.rejects(mp.criarCheckout(user,input));fail=false;
 assert.equal(mp.pedidoAberto(user),undefined);assert.ok((await mp.criarCheckout(user,input)).url);
});
test('reativação não usa pagamento histórico depois do ciclo atual estornado',async()=>{
 const {order}=await checkout('reactivation-refund');const first=paid(order);await mp.processarEvento(first);
 const newer=paid(order,'reactivation-newer',{date:dates.second,next:dates.third});subs.get(newer.subscription.public_id).signup_order.uuid=first.id;
 externals.get(newer.id).status='refunded';await mp.processarEvento({...newer,event_type:'order.refunded'});
 await mp.processarEvento({...first,event_type:'subscription.reactivated'});assert.equal(row(order.id).status,'refunded');
});
test('trava de assinatura não bloqueia compra de outro tipo ou curso diferente',async()=>{
 const user=empresa('scope');const r=await mp.criarCheckout(user,input);
 assert.ok(mp.pedidoAberto(user,{kind:'empresa'}));assert.equal(mp.pedidoAberto(user,{kind:'curso',product:'other'}),undefined);
 let passed=false;protegerTrocaGateway({method:'POST',path:'/courses/other/comprar',user},{status(){assert.fail('curso bloqueado');}},()=>{passed=true;});assert.ok(passed);
});
test('vínculo de subscription.created resolve order.paid sem bloco de assinatura',async()=>{
 const {order}=await checkout('late-sub-id');const event=paid(order);await mp.processarEvento({...event,event_type:'subscription.created'});
 const without={...event};delete without.subscription;await mp.processarEvento(without);assert.equal(row(order.id).status,'ativa');
});
test('order.paid permanece pendente enquanto consulta da API ainda não confirmou',async()=>{
 const {order}=await checkout('api-lag');const event=paid(order);externals.get(event.id).status='awaiting_payment';
 await assert.rejects(mp.processarEvento(event),/ainda não confirmado/);assert.equal(row(order.id).status,'pendente');
 externals.get(event.id).status='paid';await mp.processarEvento(event);assert.equal(row(order.id).status,'ativa');
});
test('paid atualiza timestamp de cobrança previamente pendente e charged_back revoga',async()=>{
 const {order}=await checkout('pending-paid');const event=paid(order);const remote=externals.get(event.id);remote.status='awaiting_payment';remote.paid_at=null;
 await mp.processarEvento({...event,event_type:'order.awaiting_payment'});remote.status='paid';remote.paid_at=dates.first;await mp.processarEvento(event);
 assert.equal(db.prepare('SELECT pagoEm FROM mundpay_payments WHERE id=?').get(event.id).pagoEm,Date.parse(dates.first));
 remote.status='charged_back';await mp.processarEvento({...event,event_type:'order.chargeback'});assert.equal(row(order.id).status,'chargedback');
});
test('fila persiste, deduplica, aplica backoff e reprocessa após indisponibilidade',async()=>{
 const {order}=await checkout('queue');const event=paid(order);mp.receberEvento(event);mp.receberEvento(event);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM mundpay_inbox WHERE id=?').get(event.id).n,1);
 fail=true;await mp.processarFila();fail=false;
 const pending=db.prepare('SELECT * FROM mundpay_inbox WHERE id=?').get(event.id);assert.equal(pending.status,'pendente');assert.ok(pending.retryAt>Date.now());
 db.prepare('UPDATE mundpay_inbox SET retryAt=0 WHERE id=?').run(event.id);await mp.processarFila();assert.equal(row(order.id).status,'ativa');
});
test('profissional libera e renova período sem duplicidade',async()=>{
 const user=vendedor('professional');mp.salvarConfiguracao({...config,mercados:[market,{...market,kind:'profissional',product:'pro',amount:4790}]});
 const r=await mp.criarCheckout(user,{...input,kind:'profissional',product:'pro'}), order=row(r.id), event=paid(order);
 await mp.processarEvento(event);await mp.processarEvento(event);
 const assinatura=db.prepare('SELECT * FROM assinaturas_profissional WHERE id=?').get(order.id);assert.equal(assinatura.status,'ativa');assert.equal(assinatura.origem,'mundpay');assert.equal(assinatura.pagoAte,Date.parse(dates.second));
 mp.salvarConfiguracao(config);
});
test('curso usa payment link avulso, matrícula idempotente e revogação no estorno',async()=>{
 const user=vendedor('student'),t=Date.now();
 db.prepare("INSERT INTO courses (id,slug,titulo,status,gratuito,preco,criadoEm,atualizadoEm) VALUES ('course-mp','course-mp','Curso','publicado',0,97,?,?)").run(t,t);
 db.prepare("INSERT INTO course_modules (id,courseId,titulo) VALUES ('mod-mp','course-mp','Módulo')").run();
 db.prepare("INSERT INTO course_lessons (id,courseId,moduleId,titulo) VALUES ('lesson-mp','course-mp','mod-mp','Aula')").run();
 mp.salvarConfiguracao({...config,mercados:[market,{...market,kind:'curso',product:'course-mp',amount:9700}]});
 const r=await mp.criarCheckout(user,{...input,kind:'curso',product:'course-mp'}),order=row(r.id),event=paid(order);delete event.subscription;
 assert.ok(requests.some(r=>r.path==='/payment-links' && r.body.sku===order.id));
 await mp.processarEvento(event);await mp.processarEvento(event);
 assert.equal(db.prepare("SELECT COUNT(*) n FROM course_enrollments WHERE courseId='course-mp'").get().n,1);
 externals.get(event.id).status='refunded';await mp.processarEvento({...event,event_type:'order.refunded'});
 assert.equal(db.prepare("SELECT origem FROM course_enrollments WHERE courseId='course-mp'").get().origem,'reembolsado');
 mp.salvarConfiguracao(config);
});
function trocar(user,path='/subscription/stripe') {
 return new Promise(resolve=>{let code=0;protegerTrocaGateway({method:'POST',path,user},{status(n){code=n;return this;},json(){resolve(code);}},()=>resolve('next'));});
}
test('checkout abandonado é fechado na Mundpay antes de liberar outro gateway',async()=>{
 const {user,order}=await checkout('abandoned');
 assert.equal(await trocar(user),'next');
 const put=requests.find(r=>r.options.method==='PUT' && r.path===`/products/approved-product/checkouts/${order.checkoutId}`);
 assert.deepEqual(put.body,{offer_id:order.offerId,is_active:false});
 assert.equal(row(order.id).status,'expired');assert.equal(mp.pedidoAberto(user),undefined);
 assert.equal(db.prepare('SELECT status FROM subscriptions WHERE id=?').get(order.id).status,'cancelada');
});
test('troca de ciclo na Mundpay fecha o checkout anterior e abre um novo',async()=>{
 mp.salvarConfiguracao({...config,mercados:[market,{...market,cycle:'ANUAL',amount:799000}]});
 const {user,order}=await checkout('cycle-switch');
 const novo=await mp.criarCheckout(user,{...input,cycle:'ANUAL'});
 assert.notEqual(novo.id,order.id);assert.equal(row(order.id).status,'expired');assert.equal(row(novo.id).amount,799000);
 mp.salvarConfiguracao(config);
});
test('sem confirmação da Mundpay ou com pagamento registrado a trava continua',async()=>{
 const {user,order}=await checkout('abandoned-fail');
 fail=true;assert.equal(await trocar(user),409);fail=false;
 assert.equal(row(order.id).status,'pendente');
 db.prepare("INSERT INTO mundpay_payments (id,orderId,status,amount,currency,atualizadoEm) VALUES ('pay-abandoned',?,'awaiting_payment',?,?,?)").run(order.id,order.amount,order.currency,Date.now());
 assert.equal(await trocar(user),409);assert.equal(row(order.id).status,'pendente');
});
const cancelamentos=sid=>requests.filter(r=>r.options.method==='DELETE' && r.path===`/subscriptions/${sid}`);
test('estorno do ciclo vigente cancela a recorrência na Mundpay uma única vez',async()=>{
 const {order,user}=await checkout('refund-cancel');const event=paid(order);await mp.processarEvento(event);
 const sid=event.subscription.public_id;
 externals.get(event.id).status='refunded';await mp.processarEvento({...event,event_type:'order.refunded'});await mp.processarEvento({...event,event_type:'order.refunded'});
 const chamadas=cancelamentos(sid);assert.equal(chamadas.length,1);
 assert.equal(new URL(chamadas[0].url).searchParams.get('mode'),'immediate');assert.equal(chamadas[0].body,null);
 assert.equal(row(order.id).recorrenciaCancelada,1);
 subs.get(sid).status='canceled';await mp.processarEvento({...event,event_type:'subscription.canceled'});
 assert.equal(row(order.id).status,'canceled');assert.equal(mp.pedidoAberto(user),undefined);
 assert.ok([null,'free'].includes(db.prepare('SELECT assinatura FROM companies WHERE id=?').get(user.entityId).assinatura));
});
test('chargeback com assinatura já encerrada na Mundpay não trava a conciliação',async()=>{
 const {order}=await checkout('chargeback-closed');const event=paid(order);await mp.processarEvento(event);
 onDelete=async()=>({ok:false,status:409,json:async()=>({error:true,code:'subscription_not_cancelable'})});
 externals.get(event.id).status='chargedback';await mp.processarEvento({...event,event_type:'order.chargeback'});onDelete=null;
 assert.equal(row(order.id).status,'chargedback');assert.equal(row(order.id).recorrenciaCancelada,1);
});
test('falha ao cancelar é repetida sem duplicar revogação nem avisos',async()=>{
 const user=vendedor('refund-retry');mp.salvarConfiguracao({...config,mercados:[market,{...market,kind:'profissional',product:'pro',amount:4790}]});
 const r=await mp.criarCheckout(user,{...input,kind:'profissional',product:'pro'}),order=row(r.id),event=paid(order);await mp.processarEvento(event);
 onDelete=async()=>({ok:false,status:500,json:async()=>({})});
 externals.get(event.id).status='refunded';await assert.rejects(mp.processarEvento({...event,event_type:'order.refunded'}));onDelete=null;
 assert.equal(row(order.id).recorrenciaCancelada,0);
 const avisos=db.prepare('SELECT COUNT(*) n FROM notifications WHERE userId=?').get(user.id).n;
 await mp.processarEvento({...event,event_type:'order.refunded'});
 assert.equal(row(order.id).recorrenciaCancelada,1);assert.equal(db.prepare('SELECT COUNT(*) n FROM notifications WHERE userId=?').get(user.id).n,avisos);
 // O aviso de assinatura encerrada não troca "reembolsada" por "cancelada" (que manteria benefícios até pagoAte).
 subs.get(event.subscription.public_id).status='canceled';await mp.processarEvento({...event,event_type:'subscription.canceled'});
 assert.equal(db.prepare('SELECT status FROM assinaturas_profissional WHERE id=?').get(order.id).status,'reembolsada');
 mp.salvarConfiguracao(config);
});
test('estorno de ciclo antigo com ciclo posterior pago não cancela a assinatura',async()=>{
 const {order}=await checkout('old-refund-keeps');const first=paid(order);await mp.processarEvento(first);
 const renewal=paid(order,'old-refund-keeps-2',{date:dates.second,next:dates.third});subs.get(renewal.subscription.public_id).signup_order.uuid=first.id;
 await mp.processarEvento(renewal);externals.get(first.id).status='refunded';await mp.processarEvento({...first,event_type:'order.refunded'});
 assert.equal(row(order.id).status,'ativa');assert.equal(cancelamentos(first.subscription.public_id).length,0);
});
test('HTTP: configuração restrita ao admin e webhook exige path secreto',async(t)=>{
 const app=express();app.use(express.json());app.use('/api',mundpayPublico);app.use('/api',(req,_res,next)=>{req.user={id:'u-checkout',entityId:'checkout',role:req.headers['x-role']||'empresa'};next();},protegerTrocaGateway,routes);
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 const base=`http://127.0.0.1:${server.address().port}/api`;
 assert.equal((await fetch(base+'/admin/mundpay')).status,403);
 const adminResponse=await fetch(base+'/admin/mundpay',{headers:{'x-role':'admin'}});assert.equal(adminResponse.status,200);assert.ok(!(await adminResponse.text()).includes('api-secret-test'));
 assert.equal((await fetch(base+'/webhooks/mundpay/wrong',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,401);
 const url=mp.configuracaoAdmin().webhookUrl;
 assert.equal((await fetch(base+'/webhooks/mundpay/'+url.split('/').at(-1),{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,400);
 assert.equal((await fetch(base+'/admin/mundpay/financeiro',{headers:{'x-role':'admin'}})).status,200);
});
