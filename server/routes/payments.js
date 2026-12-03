import { Router } from "express";
import db, { uid, agora } from "../db.js";
import { authMiddleware } from "../middleware/auth.js";
import { notificar } from "./notifications.js";
import { asaas, asaasAtivo, asaasMotivoDesligado, AsaasError, garantirCliente } from "../services/asaas.js";
import { ativarAssinatura, marcarInadimplencia, ativarPixAutomatico, encerrarPixAutomatico, ehAtivacaoPixAutomatico } from "./subscriptions.js";
import { registrarMovimento } from "../services/financeiro.js";
import { emailComprovantePagamento } from "../services/email.js";
import { DESTAQUES, TAXA_ATIVACAO_PIX_AUTOMATICO } from "../../shared/planos.js";
import { comissionarMensalidade, estornarCobrancaCanal } from "../services/parceriaCanal.js";
import { isBetaEnvironment } from "../services/betaEnvironment.js";
import { saqueMinimoPara, decidirSaque, avaliarTransferencia } from "../../shared/saque.js";
import { limite, horasSaque } from "../../shared/planosProfissional.js";
import { planoAtual, tratarEventoProfissional } from "../services/planosProfissional.js";
import { ehEventoDeCurso, tratarEventoCurso } from "../services/academyCompra.js";
import { ehEventoLP, tratarEventoLP } from "../services/lpAsaas.js";

const router = Router();

const DEPOSITO_MINIMO = 1;

// ---------------------------------------------------------------------------
// Repasse ao vendedor — ÚNICO ponto por onde dinheiro sai para o profissional.
//
// Hoje opera em custódia: a plataforma recebe os depósitos e transfere por Pix.
// Para migrar a split do Asaas, basta trocar o corpo desta função por uma
// cobrança com `split` para a carteira do vendedor; nada mais no código
// precisa mudar.
// ---------------------------------------------------------------------------
async function repassarParaVendedor({ vendedor, valor, referencia, saqueId }) {
  if (!asaasAtivo()) return { modo: "manual", externoId: null };

  const transfer = await asaas("/transfers", {
    method: "POST",
    body: {
      value: valor,
      pixAddressKey: normalizarChavePix(vendedor.pix, tipoDaChave(vendedor)),
      pixAddressKeyType: tipoDaChave(vendedor),
      operationType: "PIX",
      description: `RYCS - repasse ${referencia}`,
      // Liga a transferência ao saque antes mesmo de guardarmos o id dela: a
      // validação automática do Asaas pode perguntar por ela nesse intervalo.
      externalReference: saqueId,
    },
  });
  // O status já vem na resposta da criação. Ignorá-lo era o que fazia um Pix
  // concluído na hora continuar escrito como "Processando" na carteira até o
  // webhook chegar — e, se o webhook não chegasse, para sempre.
  return { modo: "pix", externoId: transfer.id, statusGateway: String(transfer.status || "").toUpperCase() };
}


// Mudou de lugar: agora vive em services/asaas.js, porque a assinatura precisa
// do mesmo cliente e não pode exigir um depósito antes para criá-lo.
const clienteAsaasDaEmpresa = (empresa) => garantirCliente(db, empresa);

// ---------------------------------------------------------------------------
// Depósito da empresa
// ---------------------------------------------------------------------------
router.post("/payments/deposit", authMiddleware, async (req, res) => {
  const { role, entityId } = req.user;
  if (role !== "empresa") return res.status(403).json({ error: "Apenas empresas podem depositar" });

  const valor = Number(req.body?.valor);
  if (!Number.isFinite(valor) || valor < DEPOSITO_MINIMO)
    return res.status(400).json({ error: `Valor mínimo: R$ ${DEPOSITO_MINIMO},00` });

  const empresa = db.prepare("SELECT * FROM companies WHERE id = ?").get(entityId);
  if (!empresa) return res.status(404).json({ error: "Empresa não encontrada" });

  if (isBetaEnvironment()) {
    const id = uid();
    db.transaction(() => {
      db.prepare("UPDATE companies SET saldo = saldo + ?, totalAportado = totalAportado + ? WHERE id = ?")
        .run(valor, valor, empresa.id);
      db.prepare("INSERT INTO deposit_requests (id,companyId,valor,status,referencia,observacao,confirmadoPor,criadoEm,confirmadoEm) VALUES (?,?,?,?,?,?,?,?,?)")
        .run(id, empresa.id, valor, "confirmado", "BETA-SIMULADO", "SIMULAÇÃO — depósito fictício sem valor real", req.user.id, agora(), agora());
      registrarMovimento({ companyId: empresa.id, tipo: "beta_deposito_simulado", valor, idempotencyKey: id, dados: { simulacao: true, semValorReal: true } });
    })();
    return res.json({ ok: true, paymentId: id, modo: "beta_simulado", aviso: "SIMULAÇÃO: saldo Beta creditado sem Pix, cartão ou valor real." });
  }

  // Sem gateway o saldo não pode ser creditado de graça: isso pagaria
  // vendedores com dinheiro que nunca entrou. Melhor recusar o depósito.
  if (!asaasAtivo())
    return res.status(503).json({ error: "Pagamentos indisponíveis no momento. Tente mais tarde." });

  const metodo = req.body?.metodo;
  const billingType = metodo === "boleto" ? "BOLETO" : metodo === "cartao" ? "CREDIT_CARD" : "PIX";

  try {
    const customer = await clienteAsaasDaEmpresa(empresa);
    const cobranca = await asaas("/payments", {
      method: "POST",
      body: {
        customer,
        billingType,
        value: valor,
        dueDate: new Date(Date.now() + 86400000).toISOString().split("T")[0],
        description: `Depósito RYCS - ${empresa.nome}`,
        externalReference: empresa.id,
      },
    });

    // O Pix copia-e-cola vem de um endpoint separado.
    let pix = null;
    if (billingType === "PIX") {
      try { pix = await asaas(`/payments/${cobranca.id}/pixQrCode`); }
      catch (e) { console.warn("[asaas] QR Pix indisponível:", e.message); }
    }

    res.json({
      ok: true,
      paymentId: cobranca.id,
      invoiceUrl: cobranca.invoiceUrl,
      bankSlipUrl: cobranca.bankSlipUrl || null,
      pixCopiaECola: pix?.payload || null,
      pixQrCodeBase64: pix?.encodedImage || null,
      aviso: "O saldo entra assim que o pagamento for confirmado.",
    });
  } catch (err) {
    if (err.faltaDocumento) return res.status(400).json({ error: err.message });
    console.error("[asaas] depósito:", err.message);
    const detalhe = err instanceof AsaasError ? err.message : "Erro ao processar depósito";
    res.status(502).json({ error: detalhe });
  }
});

// ---------------------------------------------------------------------------
// Saque do vendedor
// ---------------------------------------------------------------------------
// Núcleo do saque: reserva o saldo e cria o pedido numa transação, envia o Pix
// e fecha (ou devolve) conforme a resposta do banco. Usado pelo pedido do
// profissional e pelo repasse automático depois de uma liberação — as mesmas
// travas valem para os dois. Devolve { status, corpo } no formato da rota.
export async function sacar({ sellerId, valor, automatico = false }) {
  const vendedor = db.prepare("SELECT * FROM sellers WHERE id = ?").get(sellerId);
  if (!vendedor) return { status: 404, corpo: { error: "Profissional não encontrado" } };
  // Piso do saque: o plano pode baixar (limite "saqueMinimo"); pendente = piso de todos.
  const plano = planoAtual(sellerId).plano;
  const minimo = saqueMinimoPara(limite(plano, "saqueMinimo"));
  if (!Number.isFinite(valor) || valor < minimo)
    return { status: 400, corpo: { error: `Valor mínimo: R$ ${minimo.toFixed(2).replace(".", ",")}` } };
  if (!vendedor.pix) return { status: 400, corpo: { error: "Cadastre sua chave Pix antes de sacar" } };
  if (!vendedor.pixTipo) return { status: 400, corpo: { error: "Informe o tipo da sua chave Pix (CPF, celular, e-mail ou aleatória)" } };

  // Reserva o valor e cria o saque numa transação, para que dois pedidos
  // simultâneos não sacem o mesmo saldo duas vezes.
  const wId = uid();
  try {
    db.transaction(() => {
      const atual = db.prepare("SELECT disponivel FROM sellers WHERE id = ?").get(sellerId);
      if (atual.disponivel < valor) throw new Error("SALDO_INSUFICIENTE");
      db.prepare("UPDATE sellers SET disponivel = disponivel - ? WHERE id = ?").run(valor, sellerId);
      // Prazo de processamento interno pelo plano ativo. Registra solicitação,
      // prazo previsto e status para acompanhamento/auditoria. O relógio conta a
      // partir daqui (solicitação válida). Não é o prazo de compensação bancária.
      const ts = agora();
      const processaAte = ts + horasSaque(plano) * 3600000;
      db.prepare("INSERT INTO withdrawals (id, sellerId, valor, pix, status, criadoEm, processaAte) VALUES (?, ?, ?, ?, 'solicitado', ?, ?)")
        .run(wId, sellerId, valor, vendedor.pix, ts, processaAte);
      registrarMovimento({ sellerId, tipo: "saque_reservado", valor: -valor, idempotencyKey: wId, dados: automatico ? { automatico: true } : {} });
    })();
  } catch (e) {
    if (e.message === "SALDO_INSUFICIENTE") return { status: 400, corpo: { error: "Saldo insuficiente" } };
    throw e;
  }

  try {
    if (isBetaEnvironment()) {
      db.prepare("UPDATE withdrawals SET status = 'pago', asaasId = ? WHERE id = ?").run("BETA-SIMULADO", wId);
      registrarMovimento({ sellerId, tipo: "beta_saque_simulado", valor: -valor, idempotencyKey: `${wId}-beta`, dados: { simulacao: true, semValorReal: true } });
      return { status: 200, corpo: { id: wId, modo: "beta_simulado", message: "SIMULAÇÃO: saque Beta registrado como fictício, sem Pix real." } };
    }
    const { modo, externoId, statusGateway } = await repassarParaVendedor({ vendedor, valor, referencia: vendedor.nome, saqueId: wId });
    if (externoId) db.prepare("UPDATE withdrawals SET asaasId = ? WHERE id = ?").run(externoId, wId);

    // Quando o gateway já devolve o Pix concluído, o saque fecha aqui. Antes
    // ele ficava preso em "solicitado" esperando o TRANSFER_DONE, e o
    // profissional via "Processando" sobre um dinheiro que já estava na conta
    // dele. As duas funções são as mesmas do webhook e são idempotentes: se o
    // evento chegar depois, não refaz nada.
    const desfecho = decidirSaque(statusGateway);
    if (externoId && desfecho === "pago") concluirSaque({ id: externoId });
    if (externoId && desfecho === "recusado") {
      devolverSaque({ id: externoId });
      return { status: 502, corpo: { error: "O banco recusou a transferência. O valor voltou para o seu saldo." } };
    }

    const concluido = desfecho === "pago";
    return { status: 200, corpo: { id: wId, modo, status: concluido ? "pago" : "solicitado", message: modo === "manual"
      ? "Saque registrado para processamento manual."
      : concluido
        ? "Pix enviado. O valor já está na sua conta."
        : "Transferência enviada. O Pix cai em instantes." } };
  } catch (err) {
    // O gateway recusou: devolve o saldo em vez de deixar o dinheiro sumido.
    console.error("[asaas] saque:", err.message);
    db.transaction(() => {
      db.prepare("UPDATE sellers SET disponivel = disponivel + ? WHERE id = ?").run(valor, sellerId);
      db.prepare("UPDATE withdrawals SET status = 'falhou', falhaMotivo = ? WHERE id = ?").run(String(err.message).slice(0, 200), wId);
      registrarMovimento({ sellerId, tipo: "saque_estornado", valor, idempotencyKey: wId });
    })();
    return { status: 502, corpo: { error: "Não foi possível concluir o saque. O valor voltou para o seu saldo." } };
  }
}

router.post("/payments/withdraw", authMiddleware, async (req, res) => {
  const { role, entityId } = req.user;
  if (role !== "vendedor") return res.status(403).json({ error: "Apenas profissionais podem sacar" });
  const { status, corpo } = await sacar({ sellerId: entityId, valor: Number(req.body?.valor) });
  res.status(status).json(corpo);
});

// ---------------------------------------------------------------------------
// Repasse automático
//
// O profissional não precisa pedir saque: assim que a plataforma libera
// tarefas (ou ele cadastra a chave Pix), todo o saldo disponível vai por Pix
// para a chave dele, pelo mesmo caminho do saque — validação do Asaas,
// devolução se falhar e conferência dos parados em 5 minutos. Sem chave Pix,
// abaixo do mínimo ou sem gateway, o saldo fica guardado e nada é enviado.
// ---------------------------------------------------------------------------
export async function repassarSaldoAutomatico(sellerId) {
  const s = db.prepare("SELECT disponivel, pix, pixTipo FROM sellers WHERE id = ?").get(sellerId);
  if (!s) return { enviado: false, motivo: "sem_profissional" };
  if (!s.pix || !s.pixTipo) return { enviado: false, motivo: "sem_pix" };
  if (!isBetaEnvironment() && !asaasAtivo()) return { enviado: false, motivo: "sem_gateway" };
  const valor = Math.floor((Number(s.disponivel) || 0) * 100) / 100;
  const minimo = saqueMinimoPara(limite(planoAtual(sellerId).plano, "saqueMinimo"));
  if (valor < minimo) return { enviado: false, motivo: "abaixo_do_minimo" };
  const { status, corpo } = await sacar({ sellerId, valor, automatico: true });
  if (status !== 200) return { enviado: false, motivo: corpo.error };
  const user = db.prepare("SELECT id FROM users WHERE entityId = ? AND role = 'vendedor'").get(sellerId);
  if (user) notificar(user.id, "saque", "Pix a caminho", `R$ ${valor.toFixed(2)} enviados para a sua chave Pix, sem precisar pedir saque.`);
  return { enviado: true, valor, saqueId: corpo.id };
}

// ---------------------------------------------------------------------------
// Conferência de um saque parado
//
// O saque fica em "solicitado" até o webhook TRANSFER_DONE chegar. Se o
// webhook não estiver registrado no Asaas, ou tiver sido interrompido, ele
// fica ali para sempre — e ninguém na plataforma sabe dizer se o Pix saiu.
//
// Cancelar um saque nesse estado para a pessoa pedir de novo é o caminho que
// paga duas vezes: "solicitado" não prova que o dinheiro ficou parado, só que
// não recebemos a confirmação. Esta rota pergunta ao banco qual é o estado
// real e aplica o desfecho — pagar ou devolver o saldo — em vez de adivinhar.
// ---------------------------------------------------------------------------
router.post("/admin/withdrawals/:id/reconciliar", authMiddleware, async (req, res) => {
  if (req.user?.role !== "admin") return res.status(403).json({ error: "Apenas admin" });

  const w = db.prepare("SELECT * FROM withdrawals WHERE id = ?").get(req.params.id);
  if (!w) return res.status(404).json({ error: "Saque não encontrado" });
  if (w.status === "cancelado") return res.json({ ok: true, status: w.status, desfecho: "nada a fazer", message: "Saque cancelado — o valor já voltou para o saldo." });

  if (!w.asaasId)
    return res.status(409).json({
      error: w.status === "pago"
        ? "Este saque foi marcado como pago na mão e nunca gerou transferência no gateway: nenhum Pix saiu por aqui. Use \"Enviar Pix agora\" se o profissional ainda não recebeu."
        : "Este saque não tem transferência no gateway — foi registrado para processamento manual. Confirme o Pix no banco antes de marcar como pago.",
    });

  if (!asaasAtivo())
    return res.status(503).json({ error: `Gateway indisponível: ${asaasMotivoDesligado()}` });

  let transfer;
  try {
    transfer = await asaas(`/transfers/${w.asaasId}`);
  } catch (err) {
    return res.status(502).json({ error: `Não foi possível consultar o banco: ${err.message}` });
  }

  const statusGateway = String(transfer?.status || "").toUpperCase();
  const desfecho = decidirSaque(statusGateway);

  if (desfecho === "pago") {
    concluirSaque({ id: w.asaasId });
    return res.json({ ok: true, statusGateway, desfecho, message: "O Pix já havia sido concluído. Saque marcado como pago — não peça de novo." });
  }
  if (desfecho === "recusado") {
    devolverSaque({ id: w.asaasId });
    return res.json({ ok: true, statusGateway, desfecho, message: "O banco recusou a transferência. O valor voltou para o saldo do profissional, que já pode sacar de novo." });
  }
  res.json({ ok: true, statusGateway, desfecho, message: `O banco ainda está processando (${statusGateway || "sem status"}). O dinheiro não voltou e não saiu: aguarde antes de pedir de novo.` });
});

// ---------------------------------------------------------------------------
// Pagar um saque de verdade
//
// "Marcar pago" só escreve no nosso banco que o Pix saiu — existe para quando
// o admin transferiu na mão, pelo banco. Com o gateway ativo ele vira uma
// mentira registrada: o profissional fica sem o saldo, que saiu no pedido, e
// sem o dinheiro, que nunca foi enviado. Esta rota é a que move dinheiro.
//
// A ordem importa: pergunta ao banco antes de mandar. Reenviar sobre uma
// transferência que já foi concluída paga a mesma pessoa duas vezes, e é
// exatamente o erro que um saque "pago sem Pix" convida a cometer.
// ---------------------------------------------------------------------------
router.post("/admin/withdrawals/:id/pagar-pix", authMiddleware, async (req, res) => {
  if (req.user?.role !== "admin") return res.status(403).json({ error: "Apenas admin" });

  const w = db.prepare("SELECT * FROM withdrawals WHERE id = ?").get(req.params.id);
  if (!w) return res.status(404).json({ error: "Saque não encontrado" });
  if (w.status === "cancelado") return res.status(409).json({ error: "Saque cancelado. O valor já voltou para o saldo; peça um novo saque." });

  if (!asaasAtivo()) return res.status(503).json({ error: `Gateway indisponível: ${asaasMotivoDesligado()}` });

  const vendedor = db.prepare("SELECT * FROM sellers WHERE id = ?").get(w.sellerId);
  if (!vendedor) return res.status(404).json({ error: "Profissional não encontrado" });
  if (!vendedor.pix || !vendedor.pixTipo) return res.status(400).json({ error: "O profissional precisa ter chave Pix e tipo cadastrados." });

  // Se já existe transferência no gateway, o estado dela manda. Só segue para
  // o envio quando o banco confirma que aquela não saiu.
  if (w.asaasId) {
    let anterior;
    try { anterior = await asaas(`/transfers/${w.asaasId}`); }
    catch (err) { return res.status(502).json({ error: `Não foi possível consultar a transferência anterior: ${err.message}` }); }

    const desfechoAnterior = decidirSaque(anterior?.status);
    if (desfechoAnterior === "pago") {
      concluirSaque({ id: w.asaasId });
      return res.status(409).json({ error: "O Pix desta solicitação já foi concluído pelo banco. Não envie de novo — o profissional receberia duas vezes." });
    }
    if (desfechoAnterior === "aguardando") {
      return res.status(409).json({ error: `O banco ainda está processando esta transferência (${String(anterior?.status || "sem status").toUpperCase()}). Aguarde o desfecho antes de reenviar.` });
    }
  }

  let envio;
  try {
    envio = await repassarParaVendedor({ vendedor, valor: w.valor, referencia: vendedor.nome, saqueId: w.id });
  } catch (err) {
    console.error("[asaas] reenvio de saque:", err.message);
    return res.status(502).json({ error: `O banco recusou o envio: ${err.message}` });
  }

  const desfecho = decidirSaque(envio.statusGateway);
  const eraPagoNaMao = w.status === "pago";

  db.transaction(() => {
    if (envio.externoId) db.prepare("UPDATE withdrawals SET asaasId = ? WHERE id = ?").run(envio.externoId, w.id);

    if (desfecho === "recusado") {
      // Devolve o valor. Se o saque tinha sido marcado pago na mão, desfaz
      // também esse lançamento: "sacado" contava um Pix que não existiu.
      db.prepare("UPDATE withdrawals SET status = 'falhou', falhaMotivo = ? WHERE id = ?").run("Transferência recusada pelo banco", w.id);
      db.prepare("UPDATE sellers SET disponivel = disponivel + ? WHERE id = ?").run(w.valor, w.sellerId);
      if (eraPagoNaMao) db.prepare("UPDATE sellers SET sacado = sacado - ? WHERE id = ?").run(w.valor, w.sellerId);
      registrarMovimento({ sellerId: w.sellerId, tipo: "saque_estornado", valor: w.valor, idempotencyKey: `${w.id}:reenvio` });
      return;
    }

    // Enviado. O "sacado" só cresce aqui se ainda não tiver crescido na
    // marcação manual — somar de novo inflaria o total sacado do profissional.
    db.prepare("UPDATE withdrawals SET status = ?, falhaMotivo = NULL WHERE id = ?").run(desfecho === "pago" ? "pago" : "solicitado", w.id);
    if (desfecho === "pago" && !eraPagoNaMao) {
      db.prepare("UPDATE sellers SET sacado = sacado + ? WHERE id = ?").run(w.valor, w.sellerId);
      registrarMovimento({ sellerId: w.sellerId, tipo: "saque_pago", valor: -w.valor, idempotencyKey: `${w.id}:reenvio` });
    }
  })();

  const user = db.prepare("SELECT id FROM users WHERE entityId = ? AND role = 'vendedor'").get(w.sellerId);
  if (user && desfecho !== "recusado") notificar(user.id, "saque", `Pix de R$ ${w.valor.toFixed(2)} enviado.`);

  if (desfecho === "recusado")
    return res.status(502).json({ error: "O banco recusou a transferência. O valor voltou para o saldo do profissional." });

  res.json({ ok: true, desfecho, statusGateway: envio.statusGateway, message: desfecho === "pago"
    ? "Pix enviado e confirmado pelo banco."
    : "Pix enviado. O banco está processando e confirmará em instantes." });
});

// ---------------------------------------------------------------------------
// Devolver um saque ao saldo
//
// Para o caso em que o Pix não saiu e o profissional precisa poder pedir de
// novo. Devolver é seguro só quando se sabe que o dinheiro não está a
// caminho: um saque "pago" na mão, ou "solicitado" há dias, não prova nada
// sobre o que o banco fez — e devolver sobre um Pix que saiu paga duas vezes.
//
// Por isso a rota pergunta ao gateway antes. Se a transferência ainda estiver
// em processamento, ela tenta cancelá-la na origem: só depois de o banco
// confirmar que aquele dinheiro não vai sair é que o saldo volta.
// ---------------------------------------------------------------------------
router.post("/admin/withdrawals/:id/estornar", authMiddleware, async (req, res) => {
  if (req.user?.role !== "admin") return res.status(403).json({ error: "Apenas admin" });

  const w = db.prepare("SELECT * FROM withdrawals WHERE id = ?").get(req.params.id);
  if (!w) return res.status(404).json({ error: "Saque não encontrado" });
  if (w.status === "cancelado" || w.status === "falhou")
    return res.json({ ok: true, jaDevolvido: true, message: "Este saque já estava devolvido — o valor está no saldo do profissional." });

  if (w.asaasId) {
    if (!asaasAtivo()) return res.status(503).json({ error: `Gateway indisponível: ${asaasMotivoDesligado()}` });

    let transfer;
    try { transfer = await asaas(`/transfers/${w.asaasId}`); }
    catch (err) { return res.status(502).json({ error: `Não foi possível consultar o banco antes de devolver: ${err.message}` }); }

    const desfecho = decidirSaque(transfer?.status);
    if (desfecho === "pago") {
      concluirSaque({ id: w.asaasId });
      return res.status(409).json({ error: "O banco confirma que este Pix foi concluído. Devolver o saldo agora pagaria o profissional duas vezes." });
    }
    if (desfecho === "aguardando") {
      // Ainda pode cair na conta dele. Só dá para devolver se o banco aceitar
      // cancelar a transferência.
      try { await asaas(`/transfers/${w.asaasId}`, { method: "DELETE" }); }
      catch (err) {
        return res.status(409).json({
          error: `A transferência ainda está em processamento no banco (${String(transfer?.status || "sem status").toUpperCase()}) e não foi possível cancelá-la: ${err.message}. Cancele no painel do Asaas antes de devolver, senão o Pix pode cair e o valor sair duas vezes.`,
        });
      }
    }
  }

  const eraPago = w.status === "pago";
  db.transaction(() => {
    db.prepare("UPDATE withdrawals SET status = 'cancelado', falhaMotivo = ? WHERE id = ?")
      .run(String(req.body?.motivo || "Devolvido ao saldo pela plataforma").slice(0, 200), w.id);
    db.prepare("UPDATE sellers SET disponivel = disponivel + ? WHERE id = ?").run(w.valor, w.sellerId);
    // "sacado" foi somado quando alguém marcou o saque como pago. Como o Pix
    // não existiu, esse total precisa voltar atrás junto.
    if (eraPago) db.prepare("UPDATE sellers SET sacado = sacado - ? WHERE id = ?").run(w.valor, w.sellerId);
    registrarMovimento({ sellerId: w.sellerId, tipo: "saque_estornado", valor: w.valor, idempotencyKey: `${w.id}:estorno` });
  })();

  const user = db.prepare("SELECT id FROM users WHERE entityId = ? AND role = 'vendedor'").get(w.sellerId);
  if (user) notificar(user.id, "saque", `R$ ${w.valor.toFixed(2)} voltaram para o seu saldo. Você já pode solicitar o saque de novo.`);

  const seller = db.prepare("SELECT disponivel FROM sellers WHERE id = ?").get(w.sellerId);
  res.json({ ok: true, message: `R$ ${w.valor.toFixed(2)} devolvidos ao saldo. O profissional já pode solicitar de novo.`, disponivel: seller?.disponivel });
});

// ---------------------------------------------------------------------------
// Validação automática de saque (Asaas → Mecanismos de segurança)
//
// Sem isto, toda transferência criada pela API fica parada no Asaas até alguém
// digitar o token SMS/app — o profissional pede o saque e o Pix não sai. Com o
// mecanismo ligado, o Asaas pergunta aqui se a transferência é nossa e segue
// na hora quando a resposta é APPROVED. Ninguém aprova na mão.
//
// O que torna isso seguro é que só aprovamos transferência que nasceu de um
// saque registrado aqui, com o mesmo valor. Uma chave de API vazada não
// consegue tirar dinheiro: o Pix dela não tem saque correspondente.
// ---------------------------------------------------------------------------
//
// O token é opcional aqui (o Asaas também o trata como opcional nesta tela, e
// não mostra o token já salvo do webhook para ser copiado). Esta rota não move
// dinheiro nem grava nada: só responde se a transferência corresponde a um
// saque nosso, então uma chamada forjada não ganha nada. Se vier um token,
// ele precisa ser o certo.
router.post("/payments/validar-saque", (req, res) => {
  const token = req.headers["asaas-access-token"];
  if (token && token !== process.env.ASAAS_WEBHOOK_TOKEN)
    return res.status(401).json({ error: "Token inválido" });

  const { type, transfer } = req.body || {};
  if (type !== "TRANSFER" || !transfer?.id)
    return res.json({ status: "REFUSED", refuseReason: "Operação não reconhecida pela RYCS" });

  const saque =
    db.prepare("SELECT * FROM withdrawals WHERE asaasId = ?").get(transfer.id) ||
    (transfer.externalReference && db.prepare("SELECT * FROM withdrawals WHERE id = ?").get(transfer.externalReference));

  const decisao = avaliarTransferencia(transfer, saque);
  if (decisao.status !== "APPROVED") console.warn("[asaas] saque recusado na validação:", transfer.id, decisao.refuseReason);
  res.json(decisao);
});

// ---------------------------------------------------------------------------
// Webhook do gateway
// ---------------------------------------------------------------------------
router.post("/payments/webhook", (req, res) => {
  const token = req.headers["asaas-access-token"] || req.query.token;
  if (!process.env.ASAAS_WEBHOOK_TOKEN || token !== process.env.ASAAS_WEBHOOK_TOKEN)
    return res.status(401).json({ error: "Token inválido" });

  const { event, payment, transfer, authorization, checkout } = req.body || {};
  const eventoId = req.body?.id || payment?.id || transfer?.id || authorization?.id || checkout?.id;
  if (!event || !eventoId) return res.status(400).json({ error: "Evento inválido" });

  // O Asaas reentrega eventos. Sem esta trava, um depósito seria creditado
  // tantas vezes quantas o webhook chegasse.
  const chave = `${event}:${eventoId}`;
  const novo = db.prepare("INSERT OR IGNORE INTO gateway_events (id, evento, criadoEm) VALUES (?, ?, ?)")
    .run(chave, event, agora());
  if (novo.changes === 0) return res.json({ ok: true, duplicado: true });

  // Plano do profissional (Pro/Premium): desviado ANTES da lógica da empresa,
  // senão o pagamento viraria depósito de caixa ou inadimplência de empresa.
  // Compra avulsa de curso da Academy: mesmo motivo do desvio acima.
  // Compra avulsa da landing /agencias (Asaas Checkout): desviada antes da
  // lógica da empresa, senão o pagamento seria tratado como depósito.
  if (ehEventoLP(req.body)) {
    tratarEventoLP(req.body).catch((e) => console.error("[lp] webhook asaas:", e?.message));
    return res.json({ ok: true });
  }

  if (ehEventoDeCurso(payment)) {
    const resultado = tratarEventoCurso(event, payment);
    return res.json({ ok: true, resultado });
  }

  if (String(payment?.externalReference || "").startsWith("prof:")) {
    const resultado = tratarEventoProfissional(event, payment);
    return res.json({ ok: true, resultado });
  }

  if (event === "PAYMENT_RECEIVED" || event === "PAYMENT_CONFIRMED") {
    creditarDeposito(payment);
  } else if (
    // Cobrança que não entrou. O Asaas usa nomes diferentes para recusa de
    // cartão, vencimento e estorno; os três deixam a empresa sem plano em dia.
    event === "PAYMENT_OVERDUE" ||
    event === "PAYMENT_REFUSED" ||
    event === "PAYMENT_DECLINED" ||
    event === "PAYMENT_CREDIT_CARD_CAPTURE_REFUSED" ||
    event === "PAYMENT_REFUNDED" ||
    event === "PAYMENT_CHARGEBACK_REQUESTED"
  ) {
    // Renovação do destaque falhou: desliga a visibilidade (a recorrência do
    // destaque é uma subscription, então distinguimos pela externalReference).
    if (payment?.externalReference && String(payment.externalReference).startsWith("destaque:")) {
      const [, companyId] = String(payment.externalReference).split(":");
      db.prepare("UPDATE companies SET destaque = 0 WHERE id = ?").run(companyId);
    } else if (payment?.subscription || payment?.installment) {
      marcarInadimplencia(payment.subscription || payment.installment, `${event}${payment?.status ? ` (${payment.status})` : ""}`);
    }
    // Cobrança devolvida não gera comissão de parceria.
    if ((event === "PAYMENT_REFUNDED" || event === "PAYMENT_CHARGEBACK_REQUESTED") && payment?.id) {
      try { estornarCobrancaCanal({ provider: "asaas", paymentId: payment.id, motivo: event }); }
      catch (e) { console.error("[canal] estorno:", payment.id, e.message); }
    }
  } else if (event === "PIX_AUTOMATIC_RECURRING_AUTHORIZATION_ACTIVATED" && authorization?.id) {
    // Confere na API antes de ativar; erro aqui não derruba o webhook.
    ativarPixAutomatico(authorization.id).catch((e) => console.warn("[webhook] Pix Automático:", e.message));
  } else if (
    (event === "PIX_AUTOMATIC_RECURRING_AUTHORIZATION_REFUSED" ||
     event === "PIX_AUTOMATIC_RECURRING_AUTHORIZATION_CANCELLED" ||
     event === "PIX_AUTOMATIC_RECURRING_AUTHORIZATION_EXPIRED") && authorization?.id
  ) {
    const motivo = { REFUSED: "autorização recusada pelo banco", CANCELLED: "autorização cancelada", EXPIRED: "autorização expirada" }[event.split("_").pop()];
    encerrarPixAutomatico(authorization.id, authorization.cancellationReason ? `${motivo} (${authorization.cancellationReason})` : motivo);
  } else if (event === "TRANSFER_DONE") {
    concluirSaque(transfer);
  } else if (event === "TRANSFER_FAILED" || event === "TRANSFER_CANCELLED") {
    devolverSaque(transfer);
  }

  res.json({ ok: true });
});

// Mensalidade paga por empresa da carteira de um parceiro de canal. Nunca
// derruba o webhook: o plano já foi ativado, a comissão é consequência.
function comissaoCanalDaCobranca(sub, payment) {
  if (!sub?.companyId || !payment?.id) return;
  try {
    comissionarMensalidade({
      companyId: sub.companyId, subscriptionId: sub.id, ciclo: sub.ciclo || "MENSAL",
      valor: Number(payment.value) || 0, provider: "asaas", paymentId: payment.id,
    });
  } catch (e) { console.error("[canal] comissão da cobrança:", payment.id, e.message); }
}

function creditarDeposito(payment) {
  if (!payment) return;

  // Destaque/visibilidade: ativa o destaque na empresa (não credita caixa).
  // Vem antes da assinatura de plano porque a recorrência do destaque também
  // é uma subscription no Asaas — o que distingue é a externalReference.
  if (payment.externalReference && String(payment.externalReference).startsWith("destaque:")) {
    const [, companyId, tipo] = String(payment.externalReference).split(":");
    const d = DESTAQUES[tipo];
    const empresaD = db.prepare("SELECT id, nome FROM companies WHERE id = ?").get(companyId);
    if (empresaD && d) {
      db.prepare("UPDATE companies SET destaque = 1, destaqueTipo = ? WHERE id = ?").run(tipo, companyId);
      const upd = db.prepare("UPDATE deposit_requests SET status = 'confirmado', confirmadoEm = ? WHERE referencia = ? AND status = 'pendente'").run(agora(), payment.id);
      if (upd.changes > 0) { // primeira confirmação — evita notificar/enviar e-mail em duplicidade
        const userD = db.prepare("SELECT id, email FROM users WHERE entityId = ? AND role = 'empresa'").get(companyId);
        if (userD) {
          notificar(userD.id, "pagamento", `Destaque ${d.nome} ativado!`);
          try { emailComprovantePagamento({ nome: empresaD.nome, email: userD.email, tipo: "visibilidade", valor: Number(payment.value) || d.preco }); }
          catch (e) { console.warn("[webhook] comprovante destaque:", e.message); }
        }
      }
    }
    return;
  }

  // Proposta parcelada no cartão: as parcelas são do plano, não caixa.
  if (payment.installment) {
    const subParcelada = db.prepare("SELECT * FROM subscriptions WHERE asaasId = ?").get(payment.installment);
    if (subParcelada) {
      ativarAssinatura(payment.installment);
      comissaoCanalDaCobranca(subParcelada, payment);
      return;
    }
  }

  // Cobrança de assinatura de plano não é aporte de caixa: ativa o plano e para aqui.
  if (payment.subscription) {
    ativarAssinatura(payment.subscription);
    comissaoCanalDaCobranca(db.prepare("SELECT * FROM subscriptions WHERE asaasId = ?").get(payment.subscription), payment);
    return;
  }
  // externalReference guarda o id interno; asaasCustomerId cobre cobranças
  // criadas fora do app. O id do Asaas nunca bate com o id interno.
  const empresa =
    (payment.externalReference && db.prepare("SELECT * FROM companies WHERE id = ?").get(payment.externalReference)) ||
    db.prepare("SELECT * FROM companies WHERE asaasCustomerId = ?").get(payment.customer);

  if (!empresa) return console.warn("[webhook] pagamento sem empresa:", payment.id);

  // Pix de ativação do Pix Automático: é a taxa do cadastro, não caixa de
  // campanha. Serve de sinal para conferir se a autorização já está ativa.
  const ativacao = ehAtivacaoPixAutomatico(payment, empresa.id);
  if (ativacao) {
    if (ativacao.asaasAutorizacaoId) ativarPixAutomatico(ativacao.asaasAutorizacaoId).catch((e) => console.warn("[webhook] Pix Automático:", e.message));
    // Débito mensal do Pix Automático é mensalidade; o Pix de ativação
    // (valor simbólico) não é.
    if (Number(payment.value) > TAXA_ATIVACAO_PIX_AUTOMATICO) comissaoCanalDaCobranca(ativacao, payment);
    return;
  }

  const valor = Number(payment.value) || 0;
  if (valor <= 0) return;

  // Idempotência por cobrança, não por evento: o Asaas manda PAYMENT_RECEIVED e
  // PAYMENT_CONFIRMED para o mesmo pagamento com ids de evento diferentes, então
  // a trava de gateway_events não cobre os dois. O ledger tem UNIQUE(tipo,
  // idempotencyKey), mas o crédito de saldo abaixo roda à parte — sem esta
  // checagem o caixa seria creditado em dobro. Credita uma única vez por cobrança.
  const jaCreditado = db.prepare("SELECT 1 FROM financial_ledger WHERE tipo = 'deposito' AND idempotencyKey = ?").get(payment.id);
  if (jaCreditado) return;

  db.transaction(() => {
    db.prepare("UPDATE companies SET saldo = saldo + ?, totalAportado = totalAportado + ? WHERE id = ?")
      .run(valor, valor, empresa.id);
    const aportes = JSON.parse(empresa.aportes || "[]");
    aportes.push({ valor, ts: agora(), asaasId: payment.id });
    db.prepare("UPDATE companies SET aportes = ? WHERE id = ?").run(JSON.stringify(aportes), empresa.id);
    registrarMovimento({ companyId: empresa.id, tipo: "deposito", valor, idempotencyKey: payment.id, dados: { gateway: "asaas" } });
    // Marca o pedido rastreável como confirmado (status only — o crédito acima
    // é a única fonte de saldo). A referência é o id da cobrança no Asaas.
    db.prepare("UPDATE deposit_requests SET status = 'confirmado', confirmadoEm = ? WHERE referencia = ? AND status = 'pendente'")
      .run(agora(), payment.id);
  })();

  const user = db.prepare("SELECT id, email FROM users WHERE entityId = ? AND role = 'empresa'").get(empresa.id);
  if (user) {
    notificar(user.id, "pagamento", `Depósito de R$ ${valor.toFixed(2)} confirmado!`);
    try { emailComprovantePagamento({ nome: empresa.nome, email: user.email, tipo: "campanha", valor }); }
    catch (e) { console.warn("[webhook] comprovante e-mail:", e.message); }
  }
}

function concluirSaque(transfer) {
  if (!transfer?.id) return;
  const w = db.prepare("SELECT * FROM withdrawals WHERE asaasId = ?").get(transfer.id);
  if (!w || w.status === "pago") return;

  db.transaction(() => {
    db.prepare("UPDATE withdrawals SET status = 'pago' WHERE id = ?").run(w.id);
    db.prepare("UPDATE sellers SET sacado = sacado + ? WHERE id = ?").run(w.valor, w.sellerId);
    registrarMovimento({ sellerId: w.sellerId, tipo: "saque_pago", valor: -w.valor, idempotencyKey: w.id });
  })();

  const user = db.prepare("SELECT id FROM users WHERE entityId = ? AND role = 'vendedor'").get(w.sellerId);
  if (user) notificar(user.id, "saque", `Saque de R$ ${w.valor.toFixed(2)} foi pago!`);
}

function devolverSaque(transfer, motivo = "Transferência recusada pelo banco") {
  if (!transfer?.id) return;
  const w = db.prepare("SELECT * FROM withdrawals WHERE asaasId = ?").get(transfer.id);
  if (!w || w.status !== "solicitado") return;

  db.transaction(() => {
    db.prepare("UPDATE withdrawals SET status = 'falhou', falhaMotivo = ? WHERE id = ?")
      .run(motivo, w.id);
    db.prepare("UPDATE sellers SET disponivel = disponivel + ? WHERE id = ?").run(w.valor, w.sellerId);
    registrarMovimento({ sellerId: w.sellerId, tipo: "saque_estornado", valor: w.valor, idempotencyKey: w.id });
  })();

  const user = db.prepare("SELECT id FROM users WHERE entityId = ? AND role = 'vendedor'").get(w.sellerId);
  if (user) notificar(user.id, "saque", "Saque não concluído", "O valor voltou para o seu saldo. Confira sua chave Pix.");
}

// ---------------------------------------------------------------------------
// Saque parado
//
// Um saque não pode ficar preso: em até 5 minutos ele termina pago ou com o
// valor de volta no saldo, para o profissional pedir de novo. A cada minuto,
// os saques em "solicitado" há mais de 5 minutos são conferidos no banco —
// a mesma decisão do "Conferir no banco" do admin, sem ninguém clicar:
//   - Pix concluído → pago;
//   - recusado → valor volta ao saldo;
//   - ainda processando → tenta cancelar no banco e só devolve se o
//     cancelamento passar. Se o banco não deixar cancelar, o Pix pode estar
//     a caminho: devolver agora pagaria duas vezes, então ele espera.
// ---------------------------------------------------------------------------
export const SAQUE_PARADO_MS = 5 * 60 * 1000;

export async function resolverSaquesParados(agoraMs = Date.now()) {
  const r = { verificados: 0, pagos: 0, devolvidos: 0, aguardando: 0 };
  if (!asaasAtivo()) return r;
  const parados = db.prepare(`SELECT * FROM withdrawals
    WHERE status = 'solicitado' AND asaasId IS NOT NULL AND asaasId != '' AND asaasId != 'BETA-SIMULADO' AND criadoEm <= ?`)
    .all(agoraMs - SAQUE_PARADO_MS);
  for (const w of parados) {
    r.verificados++;
    let transfer;
    try { transfer = await asaas(`/transfers/${w.asaasId}`); }
    catch (err) { r.aguardando++; console.warn("[saque] não foi possível consultar o banco:", w.id, err.message); continue; }
    const desfecho = decidirSaque(transfer?.status);
    if (desfecho === "pago") { concluirSaque({ id: w.asaasId }); r.pagos++; continue; }
    if (desfecho === "recusado") { devolverSaque({ id: w.asaasId }); r.devolvidos++; continue; }
    try {
      await asaas(`/transfers/${w.asaasId}`, { method: "DELETE" });
      devolverSaque({ id: w.asaasId }, "Não concluído em 5 minutos; cancelado no banco e devolvido ao saldo");
      r.devolvidos++;
    } catch (err) {
      r.aguardando++;
      console.warn("[saque] parado e o banco não deixou cancelar; aguardando:", w.id, err.message);
    }
  }
  return r;
}

let rodandoSaques = false;
export function iniciarSaquesParados() {
  const intervalo = process.env.NODE_ENV === "test" && Number(process.env.SAQUES_PARADOS_INTERVALO_MS) > 0
    ? Number(process.env.SAQUES_PARADOS_INTERVALO_MS) : 60 * 1000;
  const rodar = async () => {
    if (rodandoSaques) return;
    rodandoSaques = true;
    try {
      const r = await resolverSaquesParados();
      if (r.verificados) console.log(`[saque] parados conferidos: ${JSON.stringify(r)}`);
    } catch (err) { console.error("[saque] falha ao conferir saques parados:", err.message); }
    finally { rodandoSaques = false; }
  };
  setInterval(rodar, intervalo).unref?.();
}

// O tipo declarado pelo vendedor manda. A dedução automática é só palpite
// inicial: celular e CPF têm os mesmos 11 dígitos, e errar o tipo faz o Pix
// ir para o lugar errado ou ser recusado.
const TIPOS_VALIDOS = ["CPF", "CNPJ", "EMAIL", "PHONE", "EVP"];
function tipoDaChave(vendedor) {
  const declarado = String(vendedor?.pixTipo || "").toUpperCase();
  return TIPOS_VALIDOS.includes(declarado) ? declarado : tipoChavePix(vendedor?.pix);
}

// Tipos aceitos pelo Asaas: CPF, CNPJ, EMAIL, PHONE e EVP.
// "RANDOM_KEY" não existe na API deles — usar esse valor fazia toda
// transferência para chave aleatória ser recusada.
export function tipoChavePix(chave) {
  const c = String(chave || "").trim();
  if (!c) return "EVP";
  if (c.includes("@")) return "EMAIL";

  // Chave aleatória é um UUID; reconhecer pelo formato evita confundi-la
  // com documento por causa da contagem de dígitos.
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c)) return "EVP";

  const digitos = c.replace(/\D/g, "");
  if (digitos.length === 11 && !c.startsWith("+")) return "CPF";
  if (digitos.length === 14) return "CNPJ";
  if (digitos.length >= 10 && digitos.length <= 13) return "PHONE";
  return "EVP";
}

// O Asaas espera o telefone no padrão internacional.
export function normalizarChavePix(chave, tipo) {
  const c = String(chave || "").trim();
  if (tipo !== "PHONE") return c;
  const d = c.replace(/\D/g, "");
  return d.startsWith("55") ? `+${d}` : `+55${d}`;
}

export default router;
