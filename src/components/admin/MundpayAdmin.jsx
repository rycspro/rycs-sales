import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
const empty = () => ({kind:'empresa',product:'',cycle:'MENSAL',country:'',currency:'USD',amount:500,productUuid:'',priority:10,gateways:['mundpay','stripe','asaas']});
export default function MundpayAdmin() {
 const [cfg,setCfg] = useState(null), [key,setKey] = useState(''), [message,setMessage] = useState(''), [busy,setBusy] = useState(false), [finance,setFinance] = useState(null), [filter,setFilter] = useState({});
 const carregar = () => api('/admin/mundpay/financeiro').then(setFinance);
 useEffect(() => { api('/admin/mundpay').then(setCfg); carregar(); },[]);
 if (!cfg || cfg.error) return <p className="vx-mut">{cfg?.error || 'Carregando Mundpay…'}</p>;
 const update = (i,k,v) => setCfg(c => ({...c,mercados:c.mercados.map((m,j) => i === j ? {...m,[k]:v} : m)}));
 const action = async (path,body) => { setBusy(true); const r=await api(path,body); setBusy(false); setMessage(r?.error || (r?.ok ? 'Conexão confirmada.' : r ? 'Configuração salva.' : 'Não foi possível concluir.')); return r; };
 const rows = (finance?.pedidos || []).filter(r => Object.entries(filter).every(([k,v]) => !v || String(r[k] || '').toLowerCase().includes(v.toLowerCase())));
 const money = (n,c) => n == null ? 'Não informado' : new Intl.NumberFormat(navigator.language,{style:'currency',currency:c}).format(n/100);
 return <div className="vx-card" style={{padding:18,marginBottom:20}}>
  <div className="vx-row" style={{flexWrap:'wrap',gap:12}}><h3 className="vx-disp">Integrações financeiras</h3><span className="vx-badge vx-badge-muted">Asaas {cfg.gateways?.asaas ? 'ativo' : 'não configurado'} · Stripe {cfg.gateways?.stripe ? 'ativo' : 'não configurado'}</span></div>
  <h4>Mundpay <span className="vx-mut">· {cfg.ativo && cfg.configurado ? 'Ativa' : 'Desativada'}</span></h4>
  <label><input type="checkbox" checked={cfg.ativo} onChange={e=>setCfg({...cfg,ativo:e.target.checked})}/> Ativar integração</label>
  <label className="vx-label" style={{display:'block',marginTop:12}}>API Key<input className="vx-input" type="password" autoComplete="new-password" value={key} onChange={e=>setKey(e.target.value)} placeholder={cfg.configurado ? 'Configurada · deixe vazio para manter' : 'Obtida com o suporte Mundpay'}/></label>
  <p className="vx-mut" style={{fontSize:12}}>A documentação atual não fornece chave HMAC. A URL secreta abaixo autentica o webhook; o backend também confere cada pedido na API.</p>
  <div className="vx-row" style={{gap:8,flexWrap:'wrap'}}><input className="vx-input" aria-label="URL do webhook" readOnly value={cfg.webhookUrl || 'Salve para gerar a URL'} style={{flex:1,minWidth:200}}/><button className="vx-btn" disabled={!cfg.webhookUrl} onClick={async()=>{try {await navigator.clipboard.writeText(cfg.webhookUrl);setMessage('URL copiada.');}catch{setMessage('Selecione e copie a URL acima.');}}}>Copiar URL</button></div>
  <label style={{display:'block',margin:'14px 0'}}><input type="checkbox" checked={cfg.todosPaises} onChange={e=>setCfg({...cfg,todosPaises:e.target.checked})}/> Todos os países disponíveis na Mundpay</label>
  {!cfg.todosPaises && <label className="vx-label">Países (ISO separados por vírgula)<input className="vx-input" value={cfg.paises.join(',')} onChange={e=>setCfg({...cfg,paises:e.target.value.toUpperCase().split(',')})}/></label>}
  <h4>Produtos, planos e preços por mercado</h4>
  <p className="vx-mut" style={{fontSize:12}}>Associe a chave do plano RYCS ou ID do curso ao UUID do produto aprovado Mundpay. País vazio vale para todos. Preço em centavos; menor prioridade vem primeiro entre ofertas do mesmo mercado. A moeda local e os métodos finais são apresentados pela Mundpay.</p>
  {cfg.mercados.map((m,i)=><div key={i} className="vx-card" style={{padding:12,marginBottom:10}}><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(130px,1fr))',gap:10}}>
   <label className="vx-label">Tipo<select className="vx-input" value={m.kind} onChange={e=>update(i,'kind',e.target.value)}>{['empresa','profissional','curso'].map(k=><option key={k}>{k}</option>)}</select></label>
   <label className="vx-label">Plano / ID curso<input className="vx-input" value={m.product} onChange={e=>update(i,'product',e.target.value)}/></label>
   <label className="vx-label">Produto Mundpay UUID<input className="vx-input" value={m.productUuid} onChange={e=>update(i,'productUuid',e.target.value)}/></label>
   <label className="vx-label">Ciclo<select className="vx-input" value={m.cycle} onChange={e=>update(i,'cycle',e.target.value)}>{['MENSAL','SEMESTRAL','ANUAL'].map(k=><option key={k}>{k}</option>)}</select></label>
   <label className="vx-label">País ISO<input className="vx-input" maxLength={3} value={m.country} placeholder="Todos" onChange={e=>update(i,'country',e.target.value.toUpperCase())}/></label>
   <label className="vx-label">Moeda<select className="vx-input" value={m.currency} onChange={e=>update(i,'currency',e.target.value)}>{['BRL','USD','EUR'].map(k=><option key={k}>{k}</option>)}</select></label>
   <label className="vx-label">Preço em centavos<input className="vx-input" type="number" min="500" max="2000000" value={m.amount} onChange={e=>update(i,'amount',Number(e.target.value))}/></label>
   <label className="vx-label">Prioridade dos gateways<select className="vx-input" value={(m.gateways||['mundpay','stripe','asaas']).join(',')} onChange={e=>update(i,'gateways',e.target.value.split(','))}>{[['mundpay','stripe','asaas'],['mundpay','asaas','stripe'],['stripe','mundpay','asaas'],['stripe','asaas','mundpay'],['asaas','mundpay','stripe'],['asaas','stripe','mundpay']].map(g=><option key={g.join(',')} value={g.join(',')}>{g.join(' → ')}</option>)}</select></label>
   <label className="vx-label">Prioridade da oferta<input className="vx-input" type="number" value={m.priority} onChange={e=>update(i,'priority',Number(e.target.value))}/></label>
  </div><button className="vx-btn vx-btn-sm" style={{marginTop:8}} onClick={()=>setCfg({...cfg,mercados:cfg.mercados.filter((_,j)=>j!==i)})}>Remover mercado</button></div>)}
  <div className="vx-row" style={{gap:8,flexWrap:'wrap'}}><button className="vx-btn" onClick={()=>setCfg({...cfg,mercados:[...cfg.mercados,empty()]})}>Adicionar mercado</button><button className="vx-btn" disabled={busy || !cfg.configurado} onClick={()=>action('/admin/mundpay/testar',{})}>Testar conexão salva</button><button className="vx-btn vx-btn-primary" disabled={busy} onClick={async()=>{const r=await action('/admin/mundpay',{...cfg,apiKey:key});if(r&&!r.error){setCfg({...r,gateways:cfg.gateways});setKey('');}}}>Salvar configuração</button></div>
  {message && <p role="status" style={{fontSize:13}}>{message}</p>}
  <h4>Transações dos gateways</h4>
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(110px,1fr))',gap:8,marginBottom:12}}>{[['country','País'],['currency','Moeda'],['gateway','Gateway'],['status','Status'],['product','Produto']].map(([k,label])=><input key={k} className="vx-input" aria-label={`Filtrar ${label}`} placeholder={label} value={filter[k]||''} onChange={e=>setFilter({...filter,[k]:e.target.value})}/>)}</div>
  <div style={{overflowX:'auto'}}><table className="vx-table" style={{width:'100%',fontSize:12}}><thead><tr>{['Produto','Gateway','País','Status','Bruto','Líquido','Taxas','Ações'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={`${r.id}:${r.paymentId||i}`}><td>{r.product}</td><td>{r.gateway}</td><td>{r.country||'—'}</td><td>{r.paymentStatus||r.status}</td><td>{money(r.amount,r.currency)}</td><td>{money(r.netAmount,r.currency)}</td><td>{money(r.netAmount==null?null:r.amount-r.netAmount,r.currency)}</td><td>{r.gateway==='mundpay' && r.paymentStatus==='paid' && <button className="vx-btn vx-btn-sm" disabled={busy} onClick={async()=>{if(!window.confirm('Solicitar reembolso integral deste pagamento? Se for uma assinatura, a recorrência será cancelada na Mundpay.'))return;const result=await action(`/admin/mundpay/payments/${r.paymentId}/reembolsar`,{});if(result?.message)setMessage(result.message);carregar();}}>Reembolsar</button>}</td></tr>)}</tbody></table></div>
  <p className="vx-mut" style={{fontSize:12}}>Saldo disponível e retido: não fornecidos por este fluxo. Valores em moedas diferentes são exibidos separadamente. Até 300 registros recentes por origem.</p>
  {!!finance?.pendencias?.length && <p role="status" className="vx-mut">{finance.pendencias.length} eventos aguardando conciliação. Confira os pedidos na Mundpay; o processamento é repetido automaticamente.</p>}
 </div>;
}
