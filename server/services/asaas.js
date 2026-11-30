// Cliente HTTP do Asaas.
//
// A versão anterior fazia `res.json()` sem olhar o status, então um 400 do
// gateway virava "sucesso" com campos undefined e o erro só aparecia depois,
// como saldo que nunca creditou. Aqui todo erro vira exceção.

const AMBIENTES = {
  production: "https://api.asaas.com/v3",
  sandbox: "https://sandbox.asaas.com/api/v3",
};

// A chave carrega o ambiente no próprio prefixo: $aact_prod_ é dinheiro real.
const chaveEhProducao = () => String(process.env.ASAAS_API_KEY || "").includes("_prod_");

// Confere ambiente e chave antes de qualquer chamada. Um ASAAS_ENV digitado
// errado não pode ser a diferença entre testar e movimentar dinheiro real:
// na dúvida o gateway fica desligado, e o depósito é recusado com clareza.
function resolverAmbiente() {
  // Só nos testes automatizados: aponta o cliente para um gateway falso local.
  if (process.env.NODE_ENV === "test" && process.env.ASAAS_BASE_URL_TESTE && process.env.ASAAS_API_KEY)
    return { ok: true, base: process.env.ASAAS_BASE_URL_TESTE, ambiente: "teste" };
  const declarado = String(process.env.ASAAS_ENV || "").trim().toLowerCase();
  if (!process.env.ASAAS_API_KEY) return { ok: false, motivo: "ASAAS_API_KEY não configurada" };

  if (!AMBIENTES[declarado])
    return { ok: false, motivo: `ASAAS_ENV inválido ("${process.env.ASAAS_ENV}"). Use "sandbox" ou "production".` };

  if ((declarado === "production") !== chaveEhProducao())
    return {
      ok: false,
      motivo: `ASAAS_ENV="${declarado}" não corresponde à chave (${chaveEhProducao() ? "produção" : "sandbox"}).`,
    };

  return { ok: true, base: AMBIENTES[declarado], ambiente: declarado };
}

const ambiente = resolverAmbiente();
if (!ambiente.ok) console.warn(`[asaas] desligado — ${ambiente.motivo}`);
else console.log(`[asaas] ${ambiente.ambiente}${ambiente.ambiente === "production" ? " — DINHEIRO REAL" : ""}`);

export const asaasAtivo = () => ambiente.ok;
export const asaasMotivoDesligado = () => ambiente.motivo;

export class AsaasError extends Error {
  constructor(mensagem, status, corpo, cause) {
    super(mensagem, { cause });
    this.name = "AsaasError";
    this.status = status;
    this.corpo = corpo;
  }
}

export async function asaas(caminho, { method = "GET", body, timeoutMs = 15_000 } = {}) {
  if (!ambiente.ok) throw new AsaasError(ambiente.motivo, 0, null);

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res, texto;
  try {
    res = await fetch(`${ambiente.base}${caminho}`, {
      method,
      headers: { "Content-Type": "application/json", access_token: process.env.ASAAS_API_KEY },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    texto = await res.text();
  } catch (err) {
    throw new AsaasError(err.name === "AbortError" ? "Gateway de pagamento não respondeu a tempo. Tente novamente." : (err.message || "Falha de conexão com o gateway."), 0, null, err);
  } finally {
    clearTimeout(timer);
  }
  let dados = null;
  try { dados = texto ? JSON.parse(texto) : null; } catch { /* resposta não-JSON */ }

  if (!res.ok) {
    // O Asaas devolve os detalhes em errors[].description.
    const detalhe = dados?.errors?.map((e) => e.description).join("; ") || texto?.slice(0, 200) || res.statusText;
    throw new AsaasError(detalhe, res.status, dados);
  }
  return dados;
}

// ---------------------------------------------------------------------------
// Cliente da empresa no gateway
//
// Estava dentro de routes/payments.js, privado, e só nascia quando a empresa
// fazia um depósito. A assinatura precisa da mesma coisa e não pode exigir
// depósito antes — ninguém deposita caixa de campanha para poder assinar.
// Mora aqui para os dois caminhos usarem um só.

// O Asaas envia notificações próprias ao pagador (e-mail/SMS de cobrança gerada,
// recebida, etc.). Quem fala com o cliente é a RYCS, com a nossa identidade — o
// Asaas não deve mandar nada. `notificationDisabled: true` no cliente desliga
// todas essas notificações do Asaas. Best-effort: uma falha aqui não derruba o
// fluxo de cobrança.
// Assinatura de plano no Asaas: recorrente (/subscriptions) ou, quando a
// proposta foi parcelada no cartão, cobrança parcelada (/installments).
export const rotaAsaasDaAssinatura = (sub) =>
  `${(sub?.parcelas || 1) > 1 ? "/installments" : "/subscriptions"}/${sub.asaasId}`;

// Cobranças geradas por essa assinatura (as parcelas, no caso parcelado).
export async function cobrancasDaAssinaturaAsaas(sub, limit = 10) {
  const lista = (sub?.parcelas || 1) > 1
    ? await asaas(`/installments/${encodeURIComponent(sub.asaasId)}/payments?limit=${limit}`)
    : await asaas(`/payments?subscription=${encodeURIComponent(sub.asaasId)}&limit=${limit}`);
  return lista?.data || [];
}

export async function desativarNotificacoesAsaas(customerId) {
  if (!customerId) return;
  try {
    await asaas(`/customers/${customerId}`, { method: "POST", body: { notificationDisabled: true } });
  } catch (e) {
    console.warn("[asaas] não foi possível desativar notificações do cliente:", e.message);
  }
}

export async function garantirCliente(db, empresa) {
  if (empresa.asaasCustomerId) {
    // Cliente já existe (criado antes desta regra): garante que o Asaas esteja
    // em silêncio também para ele.
    await desativarNotificacoesAsaas(empresa.asaasCustomerId);
    return empresa.asaasCustomerId;
  }

  if (!empresa.documento) {
    const e = new Error("Cadastre o CNPJ ou CPF da empresa antes de continuar.");
    e.faltaDocumento = true;
    throw e;
  }

  const usuario = db.prepare("SELECT email FROM users WHERE entityId = ? AND role = 'empresa'").get(empresa.id);
  const cliente = await asaas("/customers", {
    method: "POST",
    body: {
      name: empresa.nome,
      cpfCnpj: String(empresa.documento).replace(/\D/g, ""),
      email: usuario?.email || undefined,
      externalReference: empresa.id,
      notificationDisabled: true,
    },
  });

  db.prepare("UPDATE companies SET asaasCustomerId = ? WHERE id = ?").run(cliente.id, empresa.id);
  return cliente.id;
}

// Irmã de garantirCliente para o profissional (plano Pro/Premium). Usa o CPF
// do cadastro (sellers.documento) e guarda o id em sellers.asaasCustomerId.
export async function garantirClienteProfissional(db, vendedor) {
  if (vendedor.asaasCustomerId) {
    await desativarNotificacoesAsaas(vendedor.asaasCustomerId);
    return vendedor.asaasCustomerId;
  }
  if (!vendedor.documento) {
    const e = new Error("Cadastre o seu CPF antes de assinar um plano.");
    e.faltaDocumento = true;
    throw e;
  }
  const cliente = await asaas("/customers", {
    method: "POST",
    body: {
      name: [vendedor.nome, vendedor.sobrenome].filter(Boolean).join(" "),
      cpfCnpj: String(vendedor.documento).replace(/\D/g, ""),
      email: vendedor.email || undefined,
      externalReference: `seller:${vendedor.id}`,
      notificationDisabled: true,
    },
  });
  db.prepare("UPDATE sellers SET asaasCustomerId = ? WHERE id = ?").run(cliente.id, vendedor.id);
  return cliente.id;
}
