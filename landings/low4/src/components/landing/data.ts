import {
  Store, Shuffle, Megaphone, Sparkles, FileText, Phone, MessageCircle, CalendarDays,
  UserSearch, ShieldCheck, Users, BarChart3, LineChart, Bot, GraduationCap,
  type LucideIcon,
} from "lucide-react";

// Dados comerciais: troque pelos valores reais antes de publicar.
export const OFFER = {
  price: "R$ 497",
  billing: "pagamento único",
  installments: "ou 12x de R$ 49,70",
  anchor: "R$ 2.890",
  guarantee: "7 dias",
  payment: "Pix, cartão ou boleto",
  fee: "[taxa]",
  cta: "Quero o Toolkit agora",
};

export type Problem = "leads" | "time" | "treino" | "gestao";

export const PROBLEMS: { id: Problem; label: string }[] = [
  { id: "leads", label: "Faltam clientes novos" },
  { id: "time", label: "Não tenho quem venda" },
  { id: "treino", label: "O time não sabe abordar" },
  { id: "gestao", label: "Não enxergo o resultado" },
];

export const SYSTEMS: { n: string; name: string; text: string; icon: LucideIcon; tags: Problem[] }[] = [
  { n: "01", name: "Loja de Leads", icon: Store, tags: ["leads"], text: "Gere e organize os contatos que a sua operação vai abordar, para o mês não depender de indicação." },
  { n: "02", name: "Distribuidor de Leads", icon: Shuffle, tags: ["leads", "gestao"], text: "Cada lead ganha um responsável. Acabou o contato pago que ninguém atendeu." },
  { n: "03", name: "Sistema de Campanhas", icon: Megaphone, tags: ["leads", "time"], text: "Monte uma operação de prospecção, agendamento ou fechamento, com atividades, materiais e critérios definidos." },
  { n: "04", name: "Criador de Campanha com IA", icon: Sparkles, tags: ["leads"], text: "Você descreve o que vende e a IA monta a primeira versão da campanha. Depois é só ajustar." },
  { n: "05", name: "Gerador de Scripts com IA", icon: FileText, tags: ["treino"], text: "Roteiros de abordagem, retorno e resposta a objeções escritos para a sua oferta. Ninguém mais improvisa." },
  { n: "06", name: "Discadora", icon: Phone, tags: ["time"], text: "Ligue de dentro da plataforma. A operação deixa de depender do celular pessoal de alguém." },
  { n: "07", name: "WhatsApp Comercial", icon: MessageCircle, tags: ["time", "leads"], text: "A abordagem por mensagem fica dentro da operação, e não espalhada em conversas particulares." },
  { n: "08", name: "Calendário Comercial", icon: CalendarDays, tags: ["gestao"], text: "Reuniões, visitas e retornos num lugar só, sem depender da memória de ninguém." },
  { n: "09", name: "Seleção de Profissionais", icon: UserSearch, tags: ["time"], text: "Vendedores independentes por função, segmento e região, com histórico de entregas. Força de venda sem aumentar a folha." },
  { n: "10", name: "Verificador de Entregas", icon: ShieldCheck, tags: ["time", "gestao"], text: "Toda atividade passa por sistema, IA e conferência humana. Você paga pelo que foi feito e aprovado." },
  { n: "11", name: "Gestão de Equipe Interna", icon: Users, tags: ["gestao"], text: "Seus vendedores atuais no mesmo painel, com tarefas e metas visíveis." },
  { n: "12", name: "Painel de Metas e Insights", icon: BarChart3, tags: ["gestao"], text: "O que foi feito hoje, o que foi aprovado e quanto custou cada resultado. Tudo com resposta." },
  { n: "13", name: "Planejador Comercial com IA", icon: LineChart, tags: ["gestao", "leads"], text: "Uma projeção da operação para você planejar antes de gastar. É estimativa, não promessa." },
  { n: "14", name: "Treinador de Vendas com IA", icon: Bot, tags: ["treino"], text: "A IA faz o papel do cliente difícil. Você e o time treinam antes de ligar de verdade." },
  { n: "15", name: "Academy", icon: GraduationCap, tags: ["treino"], text: "Cursos como SDR, Cold call na prática e WhatsApp comercial, para formar quem vai vender por você." },
];

export const PAINS = [
  { who: "Ricardo", text: "Tirou férias e passou a semana respondendo cliente pelo celular." },
  { who: "Fábio", text: "Comemorou o melhor faturamento do ano e, na planilha, quase não sobrou nada." },
  { who: "Renata", text: "Treinou um vendedor por dois meses. Ele pediu demissão quando começou a dar resultado." },
  { who: "Bruno", text: "Pagou por centenas de leads e metade ficou sem resposta, porque não tinha quem atendesse." },
  { who: "Gustavo", text: "Esperou a indicação que não veio e viu o mês fechar sem cliente novo." },
  { who: "Alexandre", text: "Descobriu que o time passa mais tempo preenchendo planilha do que falando com cliente." },
  { who: "Seu Antônio", text: "Viu um concorrente mais novo vender para o Brasil inteiro, enquanto ainda anota pedido no caderno." },
];

export const STEPS = [
  { t: "Compre o Toolkit", d: "O acesso chega por e-mail e WhatsApp logo após a confirmação." },
  { t: "Abra a caixa", d: "Entre com seu login e encontre os 15 sistemas no mesmo painel." },
  { t: "Monte a primeira campanha", d: "Escolha o tipo de operação e as atividades. Ou deixe a IA montar a primeira versão." },
  { t: "Coloque os leads", d: "Use os seus contatos ou gere novos pela Loja de Leads." },
  { t: "Ponha gente para executar", d: "Você, seu time ou profissionais independentes da RYCS, com roteiro e materiais." },
  { t: "Acompanhe e aprove", d: "Cada atividade é conferida. Você vê o resultado e quanto custou." },
];

export const BEFORE_AFTER = [
  ["O dono é o único que vende", "A venda tem processo e mais gente executando"],
  ["Cliente novo só quando alguém indica", "Prospecção ativa rodando toda semana"],
  ["Lead pago e esquecido", "Cada lead com responsável e próxima ação"],
  ["Vendedor contratado no escuro", "Pagamento por atividade conferida"],
  ["Vendedor novo aprende errando com cliente real", "Treino com IA antes da primeira ligação"],
  ["“O que vocês fizeram o dia inteiro?”", "Painel com as entregas do dia"],
  ["Uma ferramenta e uma mensalidade por etapa", "15 sistemas numa caixa, com um login"],
  ["Crescer é aumentar a folha", "Crescer é abrir mais uma campanha"],
] as const;

export const PERSONAS = [
  { name: "Ricardo", role: "O empresário que faz tudo", text: "Você atende, entrega, cobra e vende. O Toolkit tira a venda das suas costas e põe num processo." },
  { name: "Isabela", role: "A que está começando", text: "O produto é bom, mas faltam clientes. O kit traz o roteiro, o lead e o treino para a primeira venda sair." },
  { name: "Gustavo", role: "O que vive de indicação", text: "Em vez de esperar o telefone tocar, você roda prospecção ativa toda semana." },
  { name: "Renata", role: "A que tem medo de contratar", text: "Já treinou gente que foi embora. Aqui você paga por atividade conferida, não por promessa." },
  { name: "Henrique", role: "O que quer escalar", text: "Para dobrar a venda você não precisa de dez contratações: abre mais campanhas e chama mais profissionais." },
  { name: "Bruno", role: "O que investe em anúncio", text: "O lead chega e alguém atende. O dinheiro do tráfego para de escorrer." },
  { name: "Alexandre", role: "O que tem time e não enxerga", text: "O painel mostra quem fez o quê, hoje." },
  { name: "Vanessa", role: "A que quer liberdade", text: "Quando a venda roda com processo, a empresa funciona mesmo no dia em que você não está." },
  { name: "Seu Antônio", role: "O que sempre fez do jeito antigo", text: "Você mantém a experiência e ganha a ferramenta." },
];

export const DIFFS = [
  { t: "Não é um curso.", d: "Você compra sistemas que trabalham junto com você. O treinamento vem dentro, como apoio." },
  { t: "Não precisa construir do zero.", d: "Campanhas, tipos de entrega e critérios de conferência já existem. Você adapta e começa." },
  { t: "Paga pelo que foi conferido.", d: "Com profissionais independentes, você define o valor de cada atividade. O dinheiro só sai após aprovação." },
  { t: "Serve com ou sem equipe.", d: "Use sozinho, com o time que já tem ou com profissionais sob demanda." },
  { t: "Tem suporte de verdade.", d: "Atendimento por WhatsApp em horário comercial para tirar dúvidas e destravar a operação." },
];

export const STACK = [
  ["Ferramenta de geração de leads", "R$ 590"],
  ["Discadora em nuvem", "R$ 390"],
  ["WhatsApp comercial multiusuário", "R$ 450"],
  ["IA para roteiros e campanhas", "R$ 240"],
  ["Plataforma de treinamento", "R$ 520"],
  ["CRM e painel de gestão", "R$ 700"],
] as const;

export const FAQ = [
  { q: "É assinatura ou pagamento único?", a: `Pagamento único de ${OFFER.price}. Você acessa os 15 sistemas sem mensalidade de ferramentas.` },
  { q: "Vou pagar mais alguma coisa?", a: `O acesso aos sistemas está incluso. Se colocar profissionais independentes para trabalhar, paga pelas atividades aprovadas e a taxa da plataforma ${OFFER.fee}.` },
  { q: "Funciona para o meu segmento?", a: "A RYCS atende serviços, tecnologia, imóveis, energia solar, seguros, educação, saúde, varejo e outros. Se a sua empresa vende, funciona." },
  { q: "Preciso ter equipe?", a: "Não. Você pode usar sozinho, com o seu time ou com profissionais da RYCS." },
  { q: "É um curso?", a: "Não. São sistemas para usar, e os cursos vêm junto como apoio." },
  { q: "Garante vendas?", a: "Não. O kit entrega a estrutura. O resultado depende da sua oferta, dos seus leads e da execução." },
  { q: "Como recebo o acesso?", a: "Por e-mail e WhatsApp, logo após a confirmação do pagamento." },
  { q: "E se eu não gostar?", a: `Você tem ${OFFER.guarantee} de garantia. Peça o reembolso e devolvemos 100% do valor.` },
];
