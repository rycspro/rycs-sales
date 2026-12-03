// Ofertas das landing pages avulsas (public/<slug>/index.html), cobradas pela
// Stripe em pagamento único. O valor mostrado na página precisa bater com este:
// é este que a Stripe cobra.
export const OFERTAS_LP = {
  agency: {
    valor: 27.77,
    moeda: "USD",
    nome: "RYCS — 15 AI Sales Tools (lifetime access)",
    pagina: "/agency",
    idioma: "en",
    // Aparece no Checkout da Stripe, embaixo do produto.
    descricao: "Lifetime access to all 15 AI sales tools: Global Sales Marketplace, Sales Campaign Builder, Performance Sales, " +
      "Lead Finder, Sales Dialer, Conversation Hub, Smart CRM, Sales Intelligence, Business Automation, Team Manager, " +
      "Performance Tracker, Business Academy, Business Calendar, Smart Booking and Sales Verification. One-time payment, no monthly fee.",
    // Aparece no Checkout da Stripe, acima do botão de pagar (até 1.200 caracteres).
    aposPagamento: "What you get after payment: ✓ Lifetime access to the 15 AI sales tools (one-time payment, no monthly fee). " +
      "✓ Access to 170+ global SDRs and Closers to sell in dollars, euros and pounds. ✓ AI-powered sales reverse engineering. " +
      "✓ Quick setup: everything running in about 1 hour. ✓ Right after payment, an email with your receipt and the next steps to access your tools.",
  },
  // Português, cobrada em reais pelo Asaas Checkout (server/services/lpAsaas.js).
  agencias: {
    valor: 127,
    moeda: "BRL",
    nome: "RYCS — 15 ferramentas de vendas com IA (acesso vitalício)",
    nomeCurto: "RYCS 15 Ferramentas IA", // Asaas: nome do item com até 30 caracteres
    pagina: "/agencias",
    idioma: "pt",
    gateway: "asaas",
  },
};
