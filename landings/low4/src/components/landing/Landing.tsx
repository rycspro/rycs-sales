import { useState, type ReactNode } from "react";
import {
  ArrowRight, Check, ShieldCheck, KeyRound, Boxes, Lock, X, Play, Quote,
  Target, MessageSquare, CalendarCheck, Handshake, Activity,
} from "lucide-react";
import boxAsset from "@/assets/toolkit-box.webp.asset.json";
import peopleAsset from "@/assets/empresarios.webp.asset.json";
import {
  Accordion, AccordionContent, AccordionItem, AccordionTrigger,
} from "@/components/ui/accordion";
import { cn } from "@/lib/utils";
import {
  OFFER, PROBLEMS, SYSTEMS, PAINS, STEPS, BEFORE_AFTER, PERSONAS, DIFFS, STACK, FAQ,
  type Problem,
} from "./data";

function Cta({ className, variant = "brand" }: { className?: string; variant?: "brand" | "light" }) {
  return (
    <a
      href="#oferta"
      className={cn(
        "group inline-flex h-14 items-center justify-center gap-2 rounded-full px-8 text-base font-semibold transition-all duration-300 hover:-translate-y-0.5",
        variant === "brand"
          ? "bg-gradient-brand text-primary-foreground shadow-brand"
          : "bg-navy-foreground text-navy",
        className,
      )}
    >
      {OFFER.cta}
      <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
    </a>
  );
}

function Eyebrow({ children, dark }: { children: ReactNode; dark?: boolean | undefined }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em]",
        dark ? "border-navy-foreground/15 bg-navy-foreground/5 text-navy-muted" : "border-brand/20 bg-brand-soft text-brand",
      )}
    >
      {children}
    </span>
  );
}

function SectionHead({ n, eyebrow, title, sub, dark, center = true }: {
  n: string; eyebrow: string; title: ReactNode; sub?: string; dark?: boolean | undefined; center?: boolean;
}) {
  return (
    <div className={cn("mb-14 max-w-3xl", center && "mx-auto text-center")}>
      <Eyebrow dark={dark}><span className="opacity-60">{n}</span> {eyebrow}</Eyebrow>
      <h2 className={cn("mt-5 text-4xl font-semibold leading-[1.05] md:text-5xl", dark ? "text-navy-foreground" : "text-foreground")}>
        {title}
      </h2>
      {sub && <p className={cn("mt-5 text-lg", dark ? "text-navy-muted" : "text-muted-foreground")}>{sub}</p>}
    </div>
  );
}

function Header() {
  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-border/60 bg-background/75 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5">
        <a href="#top" className="flex items-center gap-2 font-semibold">
          <span className="grid size-8 place-items-center rounded-lg bg-gradient-brand text-primary-foreground"><Boxes className="size-4" /></span>
          <span className="font-display text-lg tracking-tight">RYCS <span className="text-muted-foreground font-medium">Toolkit</span></span>
        </a>
        <nav className="hidden items-center gap-8 text-sm text-muted-foreground md:flex">
          <a href="#sistemas" className="hover:text-foreground">Sistemas</a>
          <a href="#como-funciona" className="hover:text-foreground">Como funciona</a>
          <a href="#para-quem" className="hover:text-foreground">Para quem é</a>
          <a href="#faq" className="hover:text-foreground">Dúvidas</a>
        </nav>
        <a href="#oferta" className="rounded-full bg-foreground px-5 py-2 text-sm font-semibold text-background transition-opacity hover:opacity-90">
          {OFFER.price}
        </a>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section id="top" className="relative overflow-hidden pt-32 pb-20 md:pt-40 md:pb-28">
      <div className="pointer-events-none absolute inset-0 bg-grid [mask-image:radial-gradient(ellipse_at_top,black_30%,transparent_70%)]" />
      <div className="pointer-events-none absolute -top-40 right-0 size-[600px] rounded-full bg-brand/20 blur-[120px]" />
      <div className="relative mx-auto grid max-w-7xl items-center gap-14 px-5 lg:grid-cols-[1.05fr_1fr]">
        <div>
          <Eyebrow><span className="size-1.5 rounded-full bg-brand" /> RYCS Toolkit Comercial · 15 sistemas prontos</Eyebrow>
          <h1 className="mt-6 text-5xl font-semibold leading-[1.02] md:text-6xl xl:text-7xl">
            15 sistemas para sua empresa{" "}
            <span className="bg-gradient-brand bg-clip-text text-transparent">vender sem depender só de você.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg text-muted-foreground">
            Leads, campanhas, scripts com IA, discadora, WhatsApp comercial, treinador de vendas e mais 9 sistemas numa caixa só. Abra, escolha o que resolve o problema de hoje e ponha para rodar.
          </p>
          <div className="mt-9 flex flex-col gap-4 sm:flex-row sm:items-center">
            <Cta />
            <div className="text-sm">
              <div className="font-semibold">Por {OFFER.price} <span className="font-normal text-muted-foreground">· {OFFER.billing}</span></div>
              <div className="text-muted-foreground">Garantia de {OFFER.guarantee}. {OFFER.payment}.</div>
            </div>
          </div>
          <div className="mt-10 flex flex-wrap gap-3">
            {[
              { i: Boxes, t: "15 sistemas" },
              { i: KeyRound, t: "Um login" },
              { i: ShieldCheck, t: `Garantia de ${OFFER.guarantee}` },
            ].map(({ i: I, t }) => (
              <span key={t} className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium shadow-card">
                <I className="size-4 text-brand" /> {t}
              </span>
            ))}
          </div>
        </div>
        <div className="relative">
          <div className="absolute inset-8 rounded-full bg-brand/25 blur-3xl" />
          <img src={boxAsset.url} alt="Caixa aberta do RYCS Toolkit com 15 sistemas" width={1472} height={1104}
            fetchPriority="high" className="animate-float relative w-full rounded-[2rem]" />
          <div className="absolute -bottom-4 left-4 rounded-2xl border border-border bg-card/90 p-4 shadow-card backdrop-blur-md md:left-0">
            <div className="text-xs text-muted-foreground">Dentro da caixa</div>
            <div className="font-display text-2xl font-semibold">15 <span className="text-base font-medium text-muted-foreground">sistemas prontos</span></div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Pain() {
  return (
    <section className="bg-muted/50 py-24 md:py-32">
      <div className="mx-auto max-w-7xl px-5">
        <SectionHead n="02" eyebrow="Reconhece?" title={<>Você abriu uma empresa e acabou com um <span className="text-brand">segundo emprego de vendedor.</span></>} />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PAINS.map((p, i) => (
            <article key={p.who} className={cn("group rounded-3xl border border-border bg-card p-7 shadow-card transition-all hover:-translate-y-1", i === 0 && "lg:col-span-2")}>
              <div className="flex items-center gap-3">
                <span className="grid size-10 place-items-center rounded-full bg-gradient-brand text-sm font-semibold text-primary-foreground">
                  {p.who.replace("Seu ", "").charAt(0)}
                </span>
                <span className="text-sm font-semibold">{p.who}</span>
              </div>
              <p className={cn("mt-5 leading-relaxed text-foreground/85", i === 0 ? "text-2xl font-display" : "text-lg")}>“{p.text}”</p>
            </article>
          ))}
          <figure className="overflow-hidden rounded-3xl border border-border bg-card shadow-card">
            <img src={peopleAsset.url} alt="Empresários brasileiros" loading="lazy" width={1400} height={788} className="h-full w-full object-cover" />
          </figure>
        </div>
        <div className="mx-auto mt-20 max-w-3xl space-y-6 text-center">
          <p className="font-display text-3xl font-semibold leading-tight md:text-4xl">
            O problema de fundo é o mesmo: a venda da sua empresa depende de sorte, de memória e de você.
          </p>
          <p className="text-lg text-muted-foreground">
            O caminho tradicional custa caro: vendedor fixo pago antes do resultado, uma ferramenta para cada etapa e semanas configurando tudo. No fim, você continua sem saber o que funcionou.
          </p>
          <p className="text-xl font-semibold">Esforço você já tem de sobra. <span className="text-brand">O que falta é estrutura comercial.</span></p>
        </div>
      </div>
    </section>
  );
}

function Solution() {
  const path = [
    { i: Target, t: "Lead" }, { i: MessageSquare, t: "Abordagem" }, { i: CalendarCheck, t: "Reunião" },
    { i: Handshake, t: "Fechamento" }, { i: Activity, t: "Acompanhamento" },
  ];
  return (
    <section className="py-24 md:py-32">
      <div className="mx-auto grid max-w-7xl gap-16 px-5 lg:grid-cols-2 lg:items-center">
        <div>
          <SectionHead center={false} n="03" eyebrow="A solução" title="Conheça o RYCS Toolkit Comercial." />
          <div className="-mt-6 space-y-5 text-lg text-muted-foreground">
            <p>São <strong className="text-foreground">15 sistemas de vendas prontos para usar.</strong> Sem desenvolvedor, sem semanas de configuração, sem uma assinatura para cada etapa.</p>
            <p>Não é curso para assistir quando sobrar tempo, nem planilha para preencher. É a estrutura comercial de empresa com departamento de vendas, entregue pronta para quem ainda não tem um.</p>
            <p>Funciona sozinho ou com time, por telefone, WhatsApp ou porta a porta, em qualquer segmento. Comece pelo sistema que mais pesa hoje. Os outros ficam na caixa.</p>
          </div>
        </div>
        <div className="rounded-[2rem] border border-border bg-card p-8 shadow-card md:p-10">
          <div className="text-sm font-semibold text-muted-foreground">O caminho da venda, coberto de ponta a ponta</div>
          <ol className="mt-8 space-y-3">
            {path.map(({ i: I, t }, idx) => (
              <li key={t} className="flex items-center gap-4 rounded-2xl border border-border bg-background p-4">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand"><I className="size-5" /></span>
                <span className="font-semibold">{t}</span>
                <span className="ml-auto font-mono text-xs text-muted-foreground">0{idx + 1}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

function Inventory() {
  const items = [
    "15 sistemas comerciais com um único login",
    "Estrutura de campanha pronta para adaptar ao seu negócio",
    "Scripts e mensagens criados por IA para a sua empresa",
    "Simulações de venda com IA para treinar antes do cliente",
    "Cursos de vendas para você e para o time",
    "Conferência de cada atividade antes de qualquer pagamento",
    "Suporte por WhatsApp em horário comercial",
  ];
  return (
    <section className="bg-gradient-navy py-24 text-navy-foreground md:py-32">
      <div className="mx-auto grid max-w-7xl gap-14 px-5 lg:grid-cols-[1fr_1.1fr] lg:items-center">
        <div>
          <SectionHead dark center={false} n="04" eyebrow="Inventário" title="O que você recebe ao abrir a caixa" />
          <p className="-mt-8 text-lg text-navy-muted">Você entra, monta a primeira campanha e começa a operar.</p>
        </div>
        <ul className="divide-y divide-navy-foreground/10 rounded-3xl border border-navy-foreground/10 bg-navy-foreground/5 backdrop-blur">
          {items.map((t, i) => (
            <li key={t} className="flex items-center gap-4 px-6 py-5">
              <span className="font-mono text-xs text-navy-muted">{String(i + 1).padStart(2, "0")}</span>
              <span className="flex-1 font-medium">{t}</span>
              <span className="grid size-6 place-items-center rounded-md bg-brand text-primary-foreground"><Check className="size-4" /></span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Systems() {
  const [filter, setFilter] = useState<Problem | null>(null);
  return (
    <section id="sistemas" className="py-24 md:py-32">
      <div className="mx-auto max-w-7xl px-5">
        <SectionHead n="05" eyebrow="Os 15 sistemas" title="Cada um resolve um pedaço da sua venda." />
        <div className="mb-10 flex flex-wrap items-center justify-center gap-2">
          <span className="mr-2 text-sm font-semibold text-muted-foreground">Meu problema é…</span>
          {PROBLEMS.map((p) => (
            <button key={p.id} type="button" aria-pressed={filter === p.id}
              onClick={() => setFilter(filter === p.id ? null : p.id)}
              className={cn("rounded-full border px-4 py-2 text-sm font-medium transition-colors",
                filter === p.id ? "border-brand bg-brand text-primary-foreground" : "border-border bg-card hover:border-brand/50")}>
              {p.label}
            </button>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {SYSTEMS.map((s) => {
            const on = !filter || s.tags.includes(filter);
            const I = s.icon;
            return (
              <article key={s.n} className={cn(
                "relative overflow-hidden rounded-3xl border bg-card p-7 transition-all duration-300",
                on ? "border-border shadow-card" : "border-border/50 opacity-35",
                filter && on && "border-brand/60 ring-4 ring-brand/10",
              )}>
                <span className="pointer-events-none absolute -right-2 -top-6 font-display text-[7rem] font-semibold leading-none text-foreground/[0.04]">{s.n}</span>
                <div className="flex items-center justify-between">
                  <span className="grid size-12 place-items-center rounded-2xl bg-brand-soft text-brand"><I className="size-6" /></span>
                  <span className="rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground">Incluso no kit</span>
                </div>
                <h3 className="mt-6 text-xl font-semibold"><span className="mr-2 font-mono text-sm text-brand">{s.n}</span>{s.name}</h3>
                <p className="mt-3 text-muted-foreground">{s.text}</p>
              </article>
            );
          })}
        </div>
        <div className="mt-14 text-center"><Cta /></div>
      </div>
    </section>
  );
}

function HowItWorks() {
  return (
    <section id="como-funciona" className="bg-muted/50 py-24 md:py-32">
      <div className="mx-auto max-w-7xl px-5">
        <SectionHead n="06" eyebrow="Na prática" title="Da compra à primeira campanha em 6 passos." />
        <ol className="relative grid gap-6 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.t} className="rounded-3xl border border-border bg-card p-7 shadow-card">
              <div className="flex items-center gap-3">
                <span className="grid size-10 place-items-center rounded-full bg-foreground font-mono text-sm font-semibold text-background">{i + 1}</span>
                <span className="h-px flex-1 bg-border" />
              </div>
              <h3 className="mt-6 text-xl font-semibold">{s.t}</h3>
              <p className="mt-2 text-muted-foreground">{s.d}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function BeforeAfter() {
  return (
    <section className="py-24 md:py-32">
      <div className="mx-auto max-w-5xl px-5">
        <SectionHead n="07" eyebrow="Antes e depois" title="A mesma empresa, com estrutura." />
        <div className="overflow-hidden rounded-3xl border border-border shadow-card">
          <div className="grid grid-cols-2 text-sm font-semibold">
            <div className="bg-muted px-6 py-4 text-muted-foreground">Sem o Toolkit</div>
            <div className="bg-gradient-brand px-6 py-4 text-primary-foreground">Com o Toolkit</div>
          </div>
          {BEFORE_AFTER.map(([a, b]) => (
            <div key={a} className="grid grid-cols-2 border-t border-border">
              <div className="flex items-start gap-3 bg-muted/40 px-6 py-5 text-muted-foreground line-through decoration-muted-foreground/30">
                <X className="mt-0.5 size-4 shrink-0 opacity-50" /> {a}
              </div>
              <div className="flex items-start gap-3 bg-card px-6 py-5 font-medium">
                <Check className="mt-0.5 size-4 shrink-0 text-brand" /> {b}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Personas() {
  return (
    <section id="para-quem" className="overflow-hidden bg-muted/50 py-24 md:py-32">
      <div className="mx-auto max-w-7xl px-5">
        <SectionHead n="08" eyebrow="Para quem é" title="Se a sua empresa precisa vender, o kit serve." />
        <img src={peopleAsset.url} alt="Os empresários que usam o RYCS Toolkit" loading="lazy" width={1400} height={788}
          className="mx-auto mb-12 w-full max-w-5xl rounded-[2rem] border border-border shadow-card" />
        <div className="-mx-5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-6 [scrollbar-width:thin]">
          {PERSONAS.map((p) => (
            <article key={p.name} className="w-[300px] shrink-0 snap-start rounded-3xl border border-border bg-card p-7 shadow-card">
              <div className="flex items-center gap-3">
                <span className="grid size-11 place-items-center rounded-full bg-navy font-semibold text-navy-foreground">{p.name.replace("Seu ", "").charAt(0)}</span>
                <div>
                  <div className="font-semibold">{p.name}</div>
                  <div className="text-xs text-muted-foreground">{p.role}</div>
                </div>
              </div>
              <p className="mt-5 text-foreground/85">{p.text}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function Diffs() {
  return (
    <section className="py-24 md:py-32">
      <div className="mx-auto max-w-7xl px-5">
        <SectionHead n="09" eyebrow="Diferenciais" title="Por que é diferente de tudo que você já tentou." />
        <div className="grid gap-4 md:grid-cols-5">
          {DIFFS.map((d, i) => (
            <div key={d.t} className="rounded-3xl border border-border bg-card p-6 shadow-card">
              <span className="font-mono text-xs text-brand">0{i + 1}</span>
              <h3 className="mt-3 text-lg font-semibold leading-snug">{d.t}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{d.d}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Proof() {
  return (
    <section className="bg-gradient-navy py-24 text-navy-foreground md:py-32">
      <div className="mx-auto max-w-6xl px-5">
        <SectionHead dark n="10" eyebrow="Prova" title="A plataforma existe e está no ar." sub="Veja o kit sendo aberto e uma campanha montada do zero." />
        <div className="relative mx-auto grid aspect-video max-w-4xl place-items-center overflow-hidden rounded-[2rem] border border-navy-foreground/10 bg-navy-foreground/5">
          <img src={boxAsset.url} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover opacity-30" />
          <div className="relative flex flex-col items-center gap-4">
            <span className="grid size-20 place-items-center rounded-full bg-navy-foreground text-navy shadow-brand"><Play className="size-8 translate-x-0.5" /></span>
            <span className="text-sm text-navy-muted">Vídeo de demonstração · em breve</span>
          </div>
        </div>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <figure key={n} className="rounded-3xl border border-dashed border-navy-foreground/20 p-6 text-navy-muted">
              <Quote className="size-6 text-brand" />
              <p className="mt-4">Espaço reservado para depoimento real de cliente, com nome, empresa e resultado confirmado.</p>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}

function Anchor() {
  return (
    <section className="py-24 md:py-32">
      <div className="mx-auto max-w-6xl px-5">
        <SectionHead n="11" eyebrow="Faça a conta" title="Quanto custa montar essa estrutura por conta própria?" />
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-3xl border border-border bg-card p-8 shadow-card">
            <div className="text-sm font-semibold text-muted-foreground">Ferramentas separadas, por mês</div>
            <ul className="mt-6 space-y-3">
              {STACK.map(([t, v]) => (
                <li key={t} className="flex items-center justify-between rounded-xl bg-muted/60 px-4 py-3">
                  <span>{t}</span><span className="font-mono font-semibold">{v}</span>
                </li>
              ))}
            </ul>
            <div className="mt-6 flex items-center justify-between border-t border-border pt-6">
              <span className="font-semibold">Total mensal</span>
              <span className="font-display text-3xl font-semibold line-through decoration-destructive/60">{OFFER.anchor}</span>
            </div>
            <p className="mt-4 text-sm text-muted-foreground">Sem contar semanas de configuração e o salário de um vendedor fixo pago antes do resultado. Valores de referência de mercado.</p>
          </div>
          <div className="relative flex flex-col items-center justify-center overflow-hidden rounded-3xl bg-gradient-brand p-10 text-center text-primary-foreground shadow-brand">
            <div className="text-sm font-semibold uppercase tracking-[0.14em] opacity-80">RYCS Toolkit · 15 sistemas</div>
            <div className="mt-4 font-display text-7xl font-semibold md:text-8xl">{OFFER.price}</div>
            <div className="mt-2 opacity-90">{OFFER.billing} · {OFFER.installments}</div>
            <Cta variant="light" className="mt-8" />
          </div>
        </div>
      </div>
    </section>
  );
}

function Offer() {
  return (
    <section id="oferta" className="bg-muted/50 py-24 md:py-32">
      <div className="mx-auto max-w-4xl px-5">
        <div className="relative overflow-hidden rounded-[2.5rem] bg-gradient-navy p-8 text-navy-foreground shadow-card md:p-14">
          <div className="pointer-events-none absolute -right-20 -top-20 size-80 rounded-full bg-brand/30 blur-3xl" />
          <div className="relative text-center">
            <Eyebrow dark>12 · Oferta</Eyebrow>
            <h2 className="mt-5 text-4xl font-semibold md:text-5xl">RYCS Toolkit Comercial</h2>
            <p className="mt-3 text-navy-muted">Tudo o que vem na caixa</p>
          </div>
          <ul className="relative mt-10 grid gap-x-8 gap-y-3 sm:grid-cols-2">
            {SYSTEMS.map((s) => (
              <li key={s.n} className="flex items-center gap-3 text-sm">
                <Check className="size-4 shrink-0 text-brand" />
                <span className="font-mono text-xs text-navy-muted">{s.n}</span> {s.name}
              </li>
            ))}
          </ul>
          <div className="relative mt-12 border-t border-navy-foreground/10 pt-10 text-center">
            <div className="text-navy-muted">De <span className="line-through">{OFFER.anchor}/mês</span> em ferramentas separadas</div>
            <div className="mt-2 font-display text-7xl font-semibold md:text-8xl">{OFFER.price}</div>
            <div className="mt-1 text-navy-muted">{OFFER.billing} · {OFFER.installments}</div>
            <Cta className="mt-8 w-full sm:w-auto" />
            <div className="mt-5 flex items-center justify-center gap-4 text-sm text-navy-muted">
              <span className="inline-flex items-center gap-1.5"><Lock className="size-4" /> Pagamento seguro</span>
              <span className="inline-flex items-center gap-1.5"><ShieldCheck className="size-4" /> Garantia de {OFFER.guarantee}</span>
            </div>
            <p className="mx-auto mt-8 max-w-xl text-xs text-navy-muted/80">
              Transparência: se você usar profissionais independentes da RYCS, paga pelas atividades aprovadas mais a taxa da plataforma {OFFER.fee}.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

function Guarantee() {
  return (
    <section className="py-24 md:py-32">
      <div className="mx-auto grid max-w-5xl items-center gap-12 px-5 md:grid-cols-[auto_1fr]">
        <div className="relative mx-auto grid size-56 place-items-center rounded-full bg-gradient-navy text-navy-foreground shadow-card">
          <div className="absolute inset-3 rounded-full border-2 border-dashed border-navy-foreground/25" />
          <div className="text-center">
            <ShieldCheck className="mx-auto size-10 text-brand" />
            <div className="mt-2 font-display text-5xl font-semibold">{OFFER.guarantee.split(" ")[0]}</div>
            <div className="text-sm uppercase tracking-[0.2em] text-navy-muted">dias de garantia</div>
          </div>
        </div>
        <div>
          <Eyebrow>13 · Garantia</Eyebrow>
          <h2 className="mt-5 text-4xl font-semibold leading-tight">{OFFER.guarantee} para abrir a caixa e testar. Se não servir, o dinheiro volta.</h2>
          <p className="mt-5 text-lg text-muted-foreground">Entre, monte uma campanha e use os sistemas. Se concluir que o Toolkit não é para a sua empresa, peça o reembolso pelo WhatsApp do suporte e devolvemos 100% do valor.</p>
          <p className="mt-4 text-lg font-semibold">O risco da compra fica com a gente.</p>
          <Cta className="mt-8" />
        </div>
      </div>
    </section>
  );
}

function Faq() {
  return (
    <section id="faq" className="bg-muted/50 py-24 md:py-32">
      <div className="mx-auto max-w-3xl px-5">
        <SectionHead n="14" eyebrow="Dúvidas" title="Perguntas frequentes" />
        <Accordion type="single" collapsible className="space-y-3">
          {FAQ.map((f) => (
            <AccordionItem key={f.q} value={f.q} className="rounded-2xl border border-border bg-card px-6 shadow-card">
              <AccordionTrigger className="py-5 text-left text-base font-semibold hover:no-underline">{f.q}</AccordionTrigger>
              <AccordionContent className="pb-5 text-base text-muted-foreground">{f.a}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
        <div className="mt-12 text-center"><Cta /></div>
      </div>
    </section>
  );
}

function FinalCall() {
  return (
    <section className="relative overflow-hidden bg-gradient-navy py-28 text-navy-foreground md:py-36">
      <div className="pointer-events-none absolute inset-0 bg-grid opacity-20" />
      <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-5 lg:grid-cols-2">
        <div>
          <h2 className="text-5xl font-semibold leading-[1.02] md:text-6xl">Sua empresa já tem produto. <span className="text-brand">Falta a máquina de vender.</span></h2>
          <p className="mt-6 text-lg text-navy-muted">Você pode continuar vendendo sozinho, esperando indicação e pagando por lead que ninguém atende. Ou abrir uma caixa com 15 sistemas prontos e começar pelo problema que mais pesa hoje.</p>
          <p className="mt-6 font-semibold">15 sistemas · um login · {OFFER.price} · garantia de {OFFER.guarantee}</p>
          <Cta className="mt-8" />
        </div>
        <img src={boxAsset.url} alt="Caixa do RYCS Toolkit" loading="lazy" className="animate-float w-full rounded-[2rem]" />
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-border py-10 pb-28 md:pb-10">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-5 text-sm text-muted-foreground md:flex-row">
        <span>© 2026 RYCS. Todos os direitos reservados.</span>
        <span>Resultados dependem da oferta, dos leads e da execução.</span>
      </div>
    </footer>
  );
}

function MobileBar() {
  return (
    <div className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-background/90 p-3 backdrop-blur-xl md:hidden">
      <div className="flex items-center gap-3">
        <div className="min-w-0">
          <div className="font-display text-xl font-semibold">{OFFER.price}</div>
          <div className="truncate text-xs text-muted-foreground">{OFFER.billing}</div>
        </div>
        <a href="#oferta" className="ml-auto inline-flex h-12 shrink-0 items-center gap-2 rounded-full bg-gradient-brand px-5 text-sm font-semibold text-primary-foreground shadow-brand">
          {OFFER.cta} <ArrowRight className="size-4" />
        </a>
      </div>
    </div>
  );
}

export function Landing() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <Header />
      <main>
        <Hero /><Pain /><Solution /><Inventory /><Systems /><HowItWorks /><BeforeAfter />
        <Personas /><Diffs /><Proof /><Anchor /><Offer /><Guarantee /><Faq /><FinalCall />
      </main>
      <Footer />
      <MobileBar />
    </div>
  );
}
