import { useEffect, useState } from 'react';
import { Globe } from 'lucide-react';
import { api } from '../lib/api.js';
import { normalizarPaisMundpay } from '../../shared/mundpayCountries.js';

// O país em branco preserva a geolocalização e os métodos locais do checkout oficial.
export default function MundpayCheckout({ kind, product, cycle = 'MENSAL', aviso, onContext }) {
 const [config,setConfig] = useState(null), [country,setCountry] = useState(''), [currency,setCurrency] = useState(''), [busy,setBusy] = useState(false);
 useEffect(() => { api('/mundpay/status').then(setConfig); },[]);
 const paisNormalizado = normalizarPaisMundpay(country);
 const markets = config?.ativo ? (config.mercados || []).filter(m => m.kind === kind && m.product === product && m.cycle === cycle && (!m.country || normalizarPaisMundpay(m.country) === paisNormalizado)) : [];
 const currencies = [...new Set(markets.map(m => m.currency))];
 const selected = currencies.includes(currency) ? currency : currencies[0];
 const market = markets.filter(m => m.currency === selected).sort((a,b) => Number(!!b.country)-Number(!!a.country) || a.priority-b.priority)[0];
 useEffect(() => { if(market) onContext?.(market.gateways || ['mundpay','stripe','asaas']); },[market?.country,market?.currency,market?.gateways?.join(',')]);
 if (!config?.ativo || !(config.mercados || []).some(m => m.kind === kind && m.product === product && m.cycle === cycle)) return null;
 const pay = async () => {
  setBusy(true);
  const r = await api('/mundpay/checkout',{kind,product,cycle,country:paisNormalizado,currency:selected});
  setBusy(false);
  if (!r?.url || r.error) return aviso?.(r?.error || 'Não foi possível abrir o checkout.');
  window.location.assign(r.url);
 };
 return <div className="vx-card" style={{padding:16,margin:'16px 0'}}>
  <div className="vx-row" style={{gap:8}}><Globe size={17}/><b>Mundpay · Pagamento global</b></div>
  <div className="vx-grid vx-g2" style={{gap:10,marginTop:12}}>
   <label className="vx-label">País (código ISO)<input className="vx-input" value={country} maxLength={3} placeholder="Automático no checkout · ex.: US" onChange={e => setCountry(e.target.value.toUpperCase().replace(/[^A-Z]/g,''))}/></label>
   <label className="vx-label">Moeda<select className="vx-input" value={selected || ''} onChange={e => setCurrency(e.target.value)}>{currencies.map(c => <option key={c}>{c}</option>)}</select></label>
  </div>
  <p className="vx-mut" style={{fontSize:12}}>Prioridade neste mercado: {(market?.gateways || ['mundpay']).join(' → ')}. Escolha o gateway desejado; nenhuma cobrança é transferida automaticamente.</p>
  <p className="vx-mut" style={{fontSize:12,margin:'10px 0'}}>O checkout identifica seu país e apresenta os métodos locais disponíveis. Você pode alterar o país acima ou na página de pagamento.</p>
  <button type="button" className="vx-btn vx-btn-primary vx-btn-block" disabled={busy || !market} onClick={pay}>{busy ? 'Abrindo…' : market ? `Pagar com Mundpay · ${new Intl.NumberFormat(navigator.language,{style:'currency',currency:market.currency}).format(market.amount/100)}` : 'Selecione um país habilitado'}</button>
  <p className="vx-mut" style={{fontSize:11,marginTop:8}}>{kind === 'curso' ? 'Pagamento único.' : 'Assinatura recorrente no cartão. Cobrança a cada ciclo selecionado.'} O acesso é liberado após a confirmação do pagamento.</p>
 </div>;
}
