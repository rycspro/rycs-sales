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
