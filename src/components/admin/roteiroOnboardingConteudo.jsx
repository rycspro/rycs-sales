// Conteúdo do roteiro da call de onboarding (Admin › Roteiro de onboarding).
//
// Cada módulo diz onde fica a tela, o que mostrar e o que fazer junto com o
// cliente. Links: alvo "admin" abre a tela no painel da RYCS; alvo "cliente"
// gera o link que o cliente abre logado na conta da empresa (?aba=…).
// Quando uma tela mudar, atualize o módulo correspondente aqui.

export const SECOES = [
  {
    id: "preparo", quando: "antes", titulo: "Preparação",
    apoio: "Faça até 1 hora antes da call, aqui no admin.",
    modulos: [
      {
        titulo: "Criar a cobrança do plano", caminho: "Admin › Planos › Propostas",
        links: [{ rotulo: "Abrir Planos", aba: "planos", alvo: "admin" }],
        checks: [
          ["p1", "Nova proposta para a empresa: plano-base e ciclo combinados (ex.: Start semestral)."],
          ["p2", "Valor final = o que falta pagar (calculadora na seção Pagamento). Forma de pagamento: Pix."],
          ["p3", "Copiar o link gerado (app.rycs.pro/proposta/…) para mandar na call."],
        ],
      },
      {
        titulo: "Link de onboarding (empresa nova)", caminho: "Admin › Links de onboarding",
        links: [{ rotulo: "Abrir Links de onboarding", aba: "onboarding", alvo: "admin" }],
        checks: [
          ["p4", "Conferir em Empresas se a empresa já existe. Empresa existente também passa pelo onboarding, com os dados preenchidos."],
          ["p5", "Gerar o link preso ao e-mail do dono, com ou sem trial, e enviar antes da call."],
        ],
      },
      {
        titulo: "Pedir ao cliente antes da call", largo: true,
        checks: [
          ["p6", "Lista dos vendedores: nome, e-mail, função (SDR, BDR, closer, vendedor, gestor), departamento e gestor."],
          ["p7", "Qual ERP usa (Olist Tiny, Omie, Bling ou outro) e quem é administrador dele."],
          ["p8", "Celular com o WhatsApp Business da empresa e acesso ao Instagram profissional."],
          ["p9", "Metas do mês e como paga o time (fixo, fixo + comissão, só comissão, por tarefa)."],
          ["p10", "Logo e materiais de venda em PDF."],
        ],
        aviso: "Limites do plano: confira em Planos quantos profissionais ativos e campanhas ativas o plano do cliente permite. O cadastro em Meu time não conta no limite; cada vendedor que trabalha nas campanhas conta.",
      },
    ],
  },
  {
    id: "pagamento", quando: "0–10 min", titulo: "Pagamento do plano", especial: "pagamento",
    apoio: "O cliente paga o que falta pelo link da proposta, por Pix.",
    modulos: [
      {
        titulo: "Cliente paga pela proposta", caminho: "Link app.rycs.pro/proposta/… (gerado na preparação)",
        checks: [
          ["g1", "Mandar o link da proposta no WhatsApp do cliente. Ele abre logado na conta da empresa."],
          ["g2", "Cliente confere plano, ciclo e valor, aceita as condições e gera o Pix."],
          ["g3", "Pix pago: em Admin › Planos a proposta passa de \"Pix gerado\" para Paga."],
        ],
      },
      {
        titulo: "Conferir o plano ativo", caminho: "Pagamentos › Planos RYCS",
        links: [{ rotulo: "Planos RYCS", aba: "planos", alvo: "cliente" }],
        checks: [["g4", "Na conta do cliente, o plano aparece com o ciclo certo."]],
        aviso: "A assinatura é separada do caixa das campanhas. O Pix do plano não vira saldo de campanha.",
      },
    ],
  },
  {
    id: "cadastro", quando: "10–20 min", titulo: "Cadastro da empresa e IA",
    apoio: "Se o cliente não terminou o onboarding guiado, ele continua de onde parou. Não dá para pular etapa.",
    modulos: [
      {
        titulo: "Perfil e materiais", caminho: "Onboarding · etapas 1 a 3",
        links: [{ rotulo: "Onboarding", caminhoUrl: "/onboarding", alvo: "cliente" }],
        checks: [
          ["c1", "Perfil: produto, ticket, público, diferencial, regras da marca e o que a IA pode fazer sozinha (preço, desconto, prazo, emojis)."],
          ["c2", "Materiais enviados. Apresentações em PDF (PPT, DOC, XLS e KEY antigos não são lidos)."],
        ],
      },
      {
        titulo: "Script, funil e follow-ups", caminho: "Onboarding · etapa 4",
        links: [{ rotulo: "Onboarding", caminhoUrl: "/onboarding", alvo: "cliente" }],
        checks: [
          ["c3", "Ler o que a IA gerou com o cliente e ajustar o tom."],
          ["c4", "Dono aprova. Nada da IA fica ativo antes disso."],
        ],
        dica: "Esse script vira o padrão que o time do cliente segue na ligação e no WhatsApp.",
      },
      {
        titulo: "Dados da empresa", caminho: "Outros › Dados da empresa", largo: true,
        links: [{ rotulo: "Outros", aba: "outros", alvo: "cliente" }],
        checks: [["c5", "CNPJ, razão social, e-mail financeiro, região atendida e ticket médio conferidos. Notificações por e-mail ligadas."]],
      },
    ],
  },
  {
    id: "time", quando: "20–45 min", titulo: "Gestão interna do time",
    apoio: "Gestão interna é a ficha de cada vendedor (função, remuneração, metas, vendas). Pelo convite do Meu time o vendedor ganha login e trabalha nas campanhas da empresa.",
    fala: "Vamos montar seu time aqui dentro: cada vendedor com função, gestor e forma de pagamento. Cada um recebe um convite, cria a senha e já começa a trabalhar nas suas campanhas.",
    modulos: [
      {
        titulo: "1. Campanha interna", caminho: "Campanhas › Nova campanha",
        links: [{ rotulo: "Campanhas", aba: "campanhas", alvo: "cliente" }],
        texto: "Crie antes dos convites: o vendedor que aceita entra direto nas campanhas ativas da empresa.",
        checks: [
          ["m1", "Em \"Quem pode se candidatar\", escolher Só convidados."],
          ["m2", "Definir como validar cada ação: manual, automática ou com IA."],
        ],
        aviso: "Se a campanha pagar valor por tarefa pelo caixa, a taxa por movimentação do plano incide sobre esse valor. Time pago pela folha do cliente: combine com a RYCS como montar a campanha.",
      },
      {
        titulo: "2. Cadastrar e convidar o time", caminho: "Gestão interna › Meu time",
        links: [{ rotulo: "Meu time", aba: "meu-time", alvo: "cliente" }],
        texto: "Cada vendedor ganha uma ficha: função, departamento, gestor, data de entrada, carga horária, remuneração (fixo, fixo + comissão, só comissão, por tarefa) e nível de acesso.",
        checks: [
          ["m3", "Cadastrar o primeiro vendedor com \"Enviar convite por e-mail\" marcado."],
          ["m4", "Copiar o link do convite e mandar no WhatsApp do vendedor. Ele cria a senha e entra aprovado."],
          ["m5", "Mostrar como desativar quem sai: o acesso às campanhas é tirado e nada é apagado."],
        ],
        dica: "O convite vale 7 dias e uma vez só. Convite vencido se reenvia pelo menu ⋮ do colaborador. Quem já tem conta de profissional entra com a própria senha.",
      },
      {
        titulo: "3. Metas do mês", caminho: "Gestão interna › Metas e desempenho",
        links: [{ rotulo: "Metas", aba: "metas-desempenho", alvo: "cliente" }],
        texto: "Meta individual, por equipe, por departamento ou da empresa: ligações, leads trabalhados, reuniões, vendas, valor em vendas, conversão ou personalizada.",
        checks: [["m6", "Criar a meta geral do mês e uma individual para o vendedor cadastrado."]],
      },
      {
        titulo: "4. Fechamentos e comissões", caminho: "Gestão interna › Fechamentos",
        links: [{ rotulo: "Fechamentos", aba: "fechamentos", alvo: "cliente" }],
        texto: "Cada venda vira um fechamento com cliente, produto, valor, forma de pagamento, responsável e comissão (% ou R$). O gestor confirma ou rejeita.",
        checks: [
          ["m7", "Configurar as etapas do fechamento."],
          ["m8", "Registrar e confirmar uma venda de exemplo."],
        ],
      },
      {
        titulo: "5. Acompanhar o dia a dia", caminho: "Profissionais · Aprovações · Tarefas · Comissões",
        links: [
          { rotulo: "Profissionais", aba: "profissionais", alvo: "cliente" },
          { rotulo: "Aprovações", aba: "conferir-fila", alvo: "cliente" },
          { rotulo: "Tarefas", aba: "campanhas-tarefas", alvo: "cliente" },
        ],
        checks: [["m9", "Mostrar o vendedor que aceitou em Profissionais, as tarefas entregues e onde aprovar."]],
      },
      {
        titulo: "6. Treinar o time", caminho: "Materiais › Academy",
        links: [{ rotulo: "Academy", aba: "academy-empresa", alvo: "cliente" }],
        checks: [["m10", "Criar um treinamento com IA a partir da apresentação e publicar."]],
      },
    ],
  },
  {
    id: "integracoes", quando: "45–65 min", titulo: "ERP, WhatsApp e Instagram",
    apoio: "O cliente conecta com o próprio login. A CS nunca digita senha nem token do cliente.",
    modulos: [
      {
        titulo: "ERP", caminho: "Integrações › categoria ERP", largo: true,
        links: [{ rotulo: "Integrações", aba: "integracoes", alvo: "cliente" }, { rotulo: "Gerador de pedidos", aba: "gerador-pedidos", alvo: "cliente" }],
        lista: [
          "Olist Tiny: no Tiny, Configurações › E-commerce › Token API. Copiar e colar na RYCS.",
          "Omie: Portal do Desenvolvedor › Meus Aplicativos. Copiar a App Key e a App Secret.",
          "Bling: entra com a conta do Bling e autoriza. Ainda aparece como \"em ativação pela RYCS\".",
          "Outro ERP: a RYCS gera um endereço que recebe produtos e clientes e envia os pedidos aprovados ao endereço do cliente. Passe para o TI dele.",
        ],
        checks: [
          ["i1", "ERP conectado e \"Sincronizar agora\" rodado. Conferir produtos e clientes."],
          ["i2", "Mostrar o Gerador de pedidos (Gestão interna), que monta o pedido com os clientes e produtos do ERP."],
        ],
        aviso: "Um ERP por vez: trocar de ERP apaga a cópia de produtos e clientes do anterior (os pedidos continuam).",
      },
      {
        titulo: "WhatsApp", caminho: "Atendimentos › WhatsApp",
        links: [{ rotulo: "WhatsApp", aba: "leads-whatsapp", alvo: "cliente" }],
        texto: "API oficial da Meta, lendo um QR code no WhatsApp Business. O celular continua funcionando e as conversas aparecem na RYCS.",
        checks: [
          ["i3", "Conectar o número da empresa."],
          ["i4", "Cada vendedor pode conectar o próprio WhatsApp Business na conta dele. Só ficam as conversas com leads da empresa."],
        ],
        aviso: "WhatsApp pessoal não é aceito pela Meta. Se a tela mostrar \"em ativação\", anote como pendência e não prometa data.",
      },
      {
        titulo: "Instagram", caminho: "Atendimentos › Redes Sociais",
        links: [{ rotulo: "Instagram", aba: "leads-instagram", alvo: "cliente" }],
        texto: "Directs e comentários chegam na RYCS. A conta precisa ser profissional (empresa ou criador).",
        checks: [["i5", "Conectar, ou anotar como pendência se a tela mostrar \"em ativação\"."]],
      },
      {
        titulo: "Contatos de planilha", caminho: "Integrações › Google Sheets",
        links: [{ rotulo: "Integrações", aba: "integracoes", alvo: "cliente" }],
        checks: [["i6", "Importar a base que o time já trabalha."]],
      },
    ],
  },
  {
    id: "rotina", quando: "65–75 min", titulo: "Ferramentas do dia a dia",
    modulos: [
      {
        titulo: "Início e Insights", caminho: "Início · Insights",
        links: [{ rotulo: "Início", aba: "inicio", alvo: "cliente" }, { rotulo: "Insights", aba: "painel", alvo: "cliente" }],
        checks: [["r1", "Combinar a rotina: abrir o Início todo dia e zerar as aprovações pendentes."]],
      },
      {
        titulo: "Pipeline e Calendário", caminho: "Leads › Pipeline · Calendário",
        links: [{ rotulo: "Pipeline", aba: "leads", alvo: "cliente" }, { rotulo: "Calendário", aba: "calendario", alvo: "cliente" }],
        checks: [["r2", "Mover um lead de etapa com o cliente."]],
      },
      {
        titulo: "Discadora e roteiros", caminho: "Leads › Discadora",
        links: [{ rotulo: "Discadora", aba: "discadora", alvo: "cliente" }],
        texto: "Roteiro gerado pela IA a partir de PDF ou texto; a empresa revisa e publica na campanha, e o vendedor segue o roteiro guiado na ligação.",
        checks: [["r3", "Gerar e publicar o roteiro da campanha interna."]],
        aviso: "A telefonia real ainda está em ativação. Se aparecer \"Discadora não ativada\", mostre os roteiros e não prometa data.",
      },
      {
        titulo: "Chat com o time", caminho: "Atendimentos › Chat Rycs",
        links: [{ rotulo: "Chat", aba: "conversas", alvo: "cliente" }],
        checks: [["r4", "Mandar a primeira mensagem para o vendedor que aceitou o convite."]],
      },
    ],
  },
  {
    id: "fechamento", quando: "75–85 min", titulo: "Fechamento",
    fala: "Sua rotina de gestor: de manhã, Início e aprovações; durante o dia, pipeline e conversas; venda feita entra em Fechamentos com a comissão calculada. No fim do mês, as metas.",
    modulos: [
      {
        titulo: "O cliente sai da call com", largo: true,
        checks: [
          ["f1", "Plano pago e ativo."],
          ["f2", "Script e roteiro aprovados pelo dono."],
          ["f3", "Campanha interna \"Só convidados\" ativa."],
          ["f4", "Primeiro vendedor cadastrado, convidado e com acesso."],
          ["f5", "Meta do mês e etapas de fechamento configuradas."],
          ["f6", "ERP conectado e sincronizado."],
          ["f7", "WhatsApp e Instagram conectados, ou pendência anotada."],
          ["f8", "Data do próximo check-in combinada."],
        ],
      },
    ],
  },
  {
    id: "pos", quando: "depois", titulo: "Primeira semana",
    modulos: [
      { titulo: "D+0", checks: [["d0", "Mandar no WhatsApp o resumo e as pendências, e lembrar de convidar o resto do time pelo Meu time."]] },
      { titulo: "D+1", checks: [["d1", "Ver no Meu time se há \"Convite enviado\" sem aceite. Convite vencido se reenvia pelo menu."]] },
      { titulo: "D+3", checks: [["d3", "Ver se os primeiros fechamentos foram registrados e se o ERP recebeu pedidos."]] },
      { titulo: "D+7", checks: [["d7", "Revisar metas e Insights com o gestor e ajustar."]] },
    ],
  },
];

export const PERGUNTAS = [
  ["Meu vendedor entra com o login da empresa?", "Não. Cada vendedor recebe o próprio convite pelo Meu time, cria a senha e entra aprovado nas campanhas da empresa. Cada ligação, conversa e tarefa fica no nome de quem fez."],
  ["Outras empresas veem minha campanha interna?", "Não, com \"Só convidados\" ou \"Oculta\". Só entra quem a empresa convidar ou quem tiver o link."],
  ["Posso usar meu WhatsApp pessoal?", "Não. A Meta só aceita WhatsApp Business. A conexão é por QR code e o celular continua funcionando."],
  ["A RYCS lê as conversas pessoais do vendedor?", "Não. Do número do vendedor só ficam as conversas com leads da empresa em que ele foi aprovado."],
    ["A IA dá desconto ou fala preço sem eu saber?", "Só se essas permissões estiverem marcadas no perfil da empresa. E nada da IA vai ao ar antes da aprovação do dono."],
];
