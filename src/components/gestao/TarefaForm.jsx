import { useState, useEffect, useMemo } from "react";
import { api } from "../../lib/api.js";
import {
  Plus, X, Sparkles, RefreshCw, PenLine, ChevronDown, ChevronRight,
  User, Users, Zap, CheckCircle2, Circle, Repeat, Hash, CalendarCheck, Info,
} from "lucide-react";

// Formulário lateral de criação/edição de tarefas (Gestão interna › Gestão de tarefas).
// Começa escolhendo entre "Criar com IA" e "Criar manualmente"; a IA preenche o
// mesmo formulário, que continua editável antes de salvar.

const CATEGORIAS = ["Comercial", "Pós-venda", "Marketing", "Operacional", "Administrativo", "Financeiro", "Capacitação", "Interno"];

// Modelos prontos por categoria. Ao escolher, preenchem título, descrição e instruções.
const MODELOS = [
  { id: "visita", category: "Comercial", titulo: "Visita comercial", estimatedHours: 2, validationType: "evidence",
    description: "Visitar o cliente ou prospect para apresentar a solução e entender as necessidades.",
    instructions: "1. Confirme o horário com o cliente na véspera.\n2. Revise o histórico do cliente antes de sair.\n3. Apresente a solução e anote objeções.\n4. Registre o resultado e o próximo passo no CRM.",
    checklist: ["Horário confirmado", "Apresentação realizada", "Próximo passo registrado"] },
  { id: "proposta", category: "Comercial", titulo: "Envio de proposta", estimatedHours: 1, validationType: "manager",
    description: "Montar e enviar a proposta comercial ao cliente.",
    instructions: "1. Confira escopo, valores e condições.\n2. Envie a proposta pelo canal combinado.\n3. Agende o retorno em até 2 dias.",
    checklist: ["Valores conferidos", "Proposta enviada", "Retorno agendado"] },
  { id: "followup", category: "Comercial", titulo: "Follow-up de leads", estimatedHours: 0.5, validationType: "checklist",
    description: "Retomar contato com leads que não responderam.",
    instructions: "1. Filtre os leads sem resposta há 3 dias ou mais.\n2. Envie mensagem personalizada.\n3. Atualize a etapa de cada lead.",
    checklist: ["Leads filtrados", "Mensagens enviadas", "Etapas atualizadas"] },
  { id: "ligacao", category: "Comercial", titulo: "Ligações de prospecção", estimatedHours: 0.5, validationType: "self",
    description: "Fazer ligações para novos contatos qualificados.",
    instructions: "1. Use o roteiro de abordagem.\n2. Registre o resultado de cada ligação.\n3. Agende reunião com os interessados." },
  { id: "onboarding", category: "Pós-venda", titulo: "Onboarding de cliente", estimatedHours: 3, validationType: "manager",
    description: "Conduzir os primeiros passos do novo cliente.",
    instructions: "1. Faça a reunião de boas-vindas.\n2. Configure o que foi contratado.\n3. Envie o material de apoio.\n4. Agende o acompanhamento de 15 dias.",
    checklist: ["Boas-vindas feitas", "Configuração concluída", "Material enviado", "Acompanhamento agendado"] },
  { id: "pesquisa", category: "Pós-venda", titulo: "Pesquisa de satisfação", estimatedHours: 1, validationType: "self",
    description: "Ouvir clientes ativos sobre a experiência.",
    instructions: "1. Envie a pesquisa aos clientes da lista.\n2. Ligue para quem deu nota baixa.\n3. Registre os pontos de melhoria." },
  { id: "conteudo", category: "Marketing", titulo: "Publicação de conteúdo", estimatedHours: 1, validationType: "evidence",
    description: "Criar e publicar conteúdo nas redes da empresa.",
    instructions: "1. Siga o calendário editorial.\n2. Revise texto e imagem antes de publicar.\n3. Anexe o link da publicação como evidência." },
  { id: "entrega", category: "Operacional", titulo: "Entrega de produto", estimatedHours: 2, validationType: "evidence",
    description: "Entregar o pedido ao cliente no prazo combinado.",
    instructions: "1. Confira o pedido e a nota.\n2. Confirme endereço e horário.\n3. Colete a assinatura ou foto do recebimento.",
    checklist: ["Pedido conferido", "Entrega confirmada", "Comprovante anexado"] },
  { id: "manutencao", category: "Operacional", titulo: "Manutenção técnica", estimatedHours: 3, validationType: "checklist",
    description: "Executar a manutenção preventiva ou corretiva.",
    instructions: "1. Leia o histórico do equipamento.\n2. Execute os procedimentos do manual.\n3. Registre peças trocadas e o estado final." },
  { id: "relatorio", category: "Administrativo", titulo: "Relatório semanal", estimatedHours: 1, validationType: "manager",
    description: "Consolidar os resultados da semana.",
    instructions: "1. Reúna os números da semana.\n2. Compare com a meta.\n3. Envie ao gestor com destaques e riscos." },
  { id: "conciliacao", category: "Financeiro", titulo: "Conciliação financeira", estimatedHours: 2, validationType: "manager",
    description: "Conferir entradas e saídas com o extrato bancário.",
    instructions: "1. Exporte o extrato do período.\n2. Concilie lançamento a lançamento.\n3. Liste as divergências para o gestor." },
  { id: "treinamento", category: "Capacitação", titulo: "Treinamento", estimatedHours: 4, validationType: "self",
    description: "Participar ou conduzir um treinamento da equipe.",
    instructions: "1. Leia o material antes.\n2. Participe da sessão.\n3. Registre os aprendizados principais." },
  { id: "reuniao", category: "Interno", titulo: "Reunião de equipe", estimatedHours: 1, validationType: "self",
    description: "Alinhar prioridades e bloqueios da equipe.",
    instructions: "1. Envie a pauta com antecedência.\n2. Conduza a reunião no horário.\n3. Registre decisões e responsáveis." },
];

const TIPOS = [
  { id: "unica", titulo: "Única", icon: CalendarCheck, texto: "Feita uma vez, com prazo de entrega." },
  { id: "recorrente", titulo: "Recorrente", icon: Repeat, texto: "Se repete numa frequência, como uma rotina." },
  { id: "quantidade", titulo: "Por quantidade", icon: Hash, texto: "Concluída ao atingir uma meta de volume." },
];

const VALIDACAO = [
  { id: "self", titulo: "O próprio colaborador", texto: "Marca como concluída." },
  { id: "manager", titulo: "Aprovação do gestor", texto: "Você confere a entrega." },
  { id: "evidence", titulo: "Envio de evidência", texto: "Foto, arquivo ou link." },
  { id: "checklist", titulo: "Checklist completo", texto: "Todos os itens marcados." },
];

const PRIORIDADES = { low: "Baixa", normal: "Normal", high: "Alta", urgent: "Urgente" };

const st = {
  overlay: { position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", display: "flex", justifyContent: "flex-end", zIndex: 999 },
  drawer: { width: "min(100vw,560px)", height: "100dvh", background: "var(--surface-solid)", borderLeft: "1px solid var(--border)", display: "flex", flexDirection: "column", overflow: "hidden" },
  head: { padding: "16px 20px", borderBottom: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexShrink: 0 },
  body: { flex: 1, overflowY: "auto", padding: "16px 20px 24px", display: "flex", flexDirection: "column", gap: 14 },
  foot: { flexShrink: 0, padding: "12px 20px", borderTop: "1px solid var(--border)", background: "var(--surface-solid)", display: "flex", flexDirection: "column", gap: 10 },
  sec: { border: "1px solid var(--border)", borderRadius: 12, padding: 14, display: "flex", flexDirection: "column", gap: 12 },
  secHead: { display: "flex", alignItems: "center", gap: 10, fontSize: 14, fontWeight: 700, color: "var(--ink)" },
  num: { width: 24, height: 24, borderRadius: 12, background: "var(--brand-50)", color: "var(--brand)", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 700, flexShrink: 0 },
  label: { display: "block", fontSize: 12, fontWeight: 600, color: "var(--muted)", marginBottom: 4 },
  input: { width: "100%", minHeight: 40, padding: "8px 12px", borderRadius: 8, fontSize: 13, border: "1px solid var(--border)", background: "var(--surface-2)", color: "var(--ink)", boxSizing: "border-box" },
  textarea: { width: "100%", padding: "8px 12px", borderRadius: 8, fontSize: 13, border: "1px solid var(--border)", background: "var(--surface-2)", color: "var(--ink)", boxSizing: "border-box", resize: "vertical", minHeight: 64, fontFamily: "inherit" },
  grid2: { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10 },
  hint: { fontSize: 12, color: "var(--muted)" },
  chip: (on) => ({ display: "inline-flex", alignItems: "center", gap: 6, minHeight: 36, padding: "4px 12px", borderRadius: 18, fontSize: 12, cursor: "pointer", background: on ? "var(--brand)" : "var(--surface-2)", border: `1px solid ${on ? "var(--brand)" : "var(--border)"}`, color: on ? "#fff" : "var(--ink)" }),
  opt: (on) => ({ textAlign: "left", cursor: "pointer", borderRadius: 10, padding: "10px 12px", minHeight: 44, background: on ? "var(--brand-50)" : "var(--surface-2)", border: `1.5px solid ${on ? "var(--brand)" : "var(--border)"}`, color: "var(--ink)", display: "flex", flexDirection: "column", gap: 2 }),
  btn: { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "0 16px", minHeight: 44, borderRadius: 8, fontWeight: 600, fontSize: 14, cursor: "pointer", border: "none", background: "var(--brand)", color: "#fff" },
  outBtn: { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "0 14px", minHeight: 44, borderRadius: 8, fontWeight: 500, fontSize: 13, cursor: "pointer", border: "1px solid var(--border)", background: "var(--surface-2)", color: "var(--ink)" },
  iconBtn: { background: "none", border: "none", cursor: "pointer", color: "var(--muted)", minWidth: 44, minHeight: 44, display: "inline-flex", alignItems: "center", justifyContent: "center" },
  choice: { textAlign: "left", cursor: "pointer", borderRadius: 14, padding: 18, border: "1.5px solid var(--border)", background: "var(--surface-2)", color: "var(--ink)", display: "flex", gap: 14, alignItems: "flex-start" },
};

const paraData = (ts) => (ts ? new Date(ts).toISOString().split("T")[0] : "");
const fmtBRL = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function formInicial(task) {
  return {
    title: "", description: "", instructions: "", category: "",
    tipo: "unica", priority: "normal", validationType: "self",
    responsaveis: [], equipes: [], estimatedHours: "", quantidadeMeta: null, recorrencia: null,
    checklist: [], criterios: "", bonificacao: "", materiais: [], vinculos: [], templateId: null,
    ...(task || {}),
    startDate: paraData(task?.startDate),
    dueDate: paraData(task?.dueDate),
    estimatedHours: task?.estimatedHours ?? "",
    bonificacao: task?.bonificacao ?? "",
  };
}

// Custo da tarefa: custo/hora de cada responsável (Meu time) × tempo estimado,
// mais o valor por tarefa de quem é remunerado por tarefa.
export function custoDaTarefa(form, members) {
  const horas = parseFloat(form.estimatedHours) || 0;
  const pessoas = (form.responsaveis || []).map((id) => members.find((m) => m.id === id)).filter(Boolean);
  const linhas = pessoas.map((m) => {
    const porHora = (m.custo?.hora || 0) * horas;
    const porTarefa = m.compensationModel === "tarefa" ? Number(m.taskRate) || 0 : 0;
    return { id: m.id, nome: m.name, valor: porHora + porTarefa, semDados: !m.custo?.hora && !porTarefa };
  });
  const bonus = parseFloat(form.bonificacao) || 0;
  return { linhas, horas, bonus, total: linhas.reduce((s, l) => s + l.valor, 0) + bonus * pessoas.length };
}

function Secao({ n, titulo, children }) {
  return (
    <section style={st.sec} aria-label={titulo}>
      <div style={st.secHead}><span style={st.num}>{n}</span>{titulo}</div>
      {children}
    </section>
  );
}

function Campo({ id, label, children, hint }) {
  return (
    <div>
      <label htmlFor={id} style={st.label}>{label}</label>
      {children}
      {hint && <div style={{ ...st.hint, marginTop: 4 }}>{hint}</div>}
    </div>
  );
}

export default function TarefaForm({ task, members, onClose, onSaved, aviso }) {
  const editing = !!task?.id;
  const [modo, setModo] = useState(editing ? "manual" : null); // null | "ia" | "manual"
  const [form, setForm] = useState(() => formInicial(task));
  const [veioDaIA, setVeioDaIA] = useState(false);
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [extrasAberto, setExtrasAberto] = useState(false);
  const [checkInput, setCheckInput] = useState("");
  const [equipes, setEquipes] = useState([]);
  const [modelosEmpresa, setModelosEmpresa] = useState([]);
  const [opcoes, setOpcoes] = useState({ materiais: null, lead: null, campanha: null, pedido: null });
  const [vincTipo, setVincTipo] = useState("lead");

  const set = (k, v) => setForm((p) => ({ ...p, [k]: v }));

  useEffect(() => {
    api("/gestao/equipes").then((r) => setEquipes(Array.isArray(r) ? r : []));
    api("/gestao/tarefa-modelos").then((r) => setModelosEmpresa(Array.isArray(r) ? r.filter((m) => !m.builtin) : []));
  }, []);

  useEffect(() => { // listas de "Configurações adicionais" só quando abertas
    if (!extrasAberto || opcoes.materiais) return;
    Promise.all([api("/materiais"), api("/leads"), api("/campaigns"), api("/pedidos")]).then(([m, l, c, p]) => setOpcoes({
      materiais: (m?.materiais || []).map((x) => ({ id: x.id, nome: x.nome })),
      lead: (Array.isArray(l) ? l : []).map((x) => ({ id: x.id, nome: x.nome })),
      campanha: (Array.isArray(c) ? c : []).map((x) => ({ id: x.id, nome: x.titulo })),
      pedido: (p?.pedidos || []).map((x) => ({ id: x.id, nome: `Pedido ${x.numero}${x.cliente?.nome ? ` · ${x.cliente.nome}` : ""}` })),
    }));
  }, [extrasAberto, opcoes.materiais]);

  const ativos = members.filter((m) => !m.status || m.status === "active");
  const modelos = useMemo(() => {
    const daEmpresa = modelosEmpresa.map((m) => ({ ...m.dados, id: `emp-${m.id}`, category: m.dados?.category || "Interno", titulo: m.titulo }));
    return [...MODELOS, ...daEmpresa].filter((m) => !form.category || m.category === form.category);
  }, [modelosEmpresa, form.category]);
  const categorias = useMemo(() => [...new Set([...CATEGORIAS, ...modelosEmpresa.map((m) => m.dados?.category).filter(Boolean), form.category].filter(Boolean))], [modelosEmpresa, form.category]);

  function aplicarModelo(id) {
    const m = modelos.find((x) => x.id === id);
    if (!m) { set("templateId", null); return; }
    setForm((p) => ({
      ...p, templateId: m.id, category: m.category, title: m.titulo,
      description: m.description || "", instructions: m.instructions || "",
      estimatedHours: m.estimatedHours ?? p.estimatedHours, validationType: m.validationType || p.validationType,
      checklist: (m.checklist || []).map((t) => (typeof t === "string" ? { text: t, done: false } : t)),
    }));
  }

  const membrosDaEquipe = (eq) => (eq.membros || []).filter((m) => m.status === "active").map((m) => m.id);
  function alternarEquipe(eq) {
    const ids = membrosDaEquipe(eq);
    setForm((p) => {
      const on = p.equipes.includes(eq.id);
      return on
        ? { ...p, equipes: p.equipes.filter((x) => x !== eq.id), responsaveis: p.responsaveis.filter((r) => !ids.includes(r)) }
        : { ...p, equipes: [...p.equipes, eq.id], responsaveis: [...new Set([...p.responsaveis, ...ids])] };
    });
  }
  const alternarPessoa = (id) => set("responsaveis", form.responsaveis.includes(id) ? form.responsaveis.filter((r) => r !== id) : [...form.responsaveis, id]);

  async function gerarComIA() {
    if (!aiPrompt.trim()) { aviso?.("Descreva a tarefa para a IA montar o formulário."); return; }
    setAiLoading(true);
    try {
      const { tarefa } = await api.post("/gestao/tarefas/ia", { prompt: aiPrompt });
      const eqIds = tarefa.equipes || [];
      const daEquipe = equipes.filter((e) => eqIds.includes(e.id)).flatMap(membrosDaEquipe);
      setForm((p) => ({
        ...p, ...tarefa, templateId: null,
        equipes: eqIds, responsaveis: [...new Set([...(tarefa.responsaveis || []), ...daEquipe])],
        estimatedHours: tarefa.estimatedHours ?? "", dueDate: paraData(tarefa.dueDate) || p.dueDate,
        quantidadeMeta: tarefa.quantidadeMeta ?? null, recorrencia: tarefa.recorrencia ?? null,
      }));
      setVeioDaIA(true);
      setModo("manual");
    } catch (e) { aviso?.(e.message || "Não foi possível gerar com IA."); }
    setAiLoading(false);
  }

  async function salvar() {
    if (!form.title.trim()) { aviso?.("Informe o que precisa ser feito (título)."); return; }
    if (form.tipo === "quantidade" && !(form.quantidadeMeta > 0)) { aviso?.("Informe a meta de quantidade."); return; }
    setSaving(true);
    try {
      const payload = {
        ...form,
        startDate: form.startDate ? new Date(`${form.startDate}T00:00:00`).getTime() : null,
        dueDate: form.dueDate ? new Date(`${form.dueDate}T23:59:00`).getTime() : null,
        estimatedHours: form.estimatedHours !== "" ? parseFloat(form.estimatedHours) : null,
        bonificacao: form.bonificacao !== "" ? parseFloat(form.bonificacao) : null,
        recorrencia: form.tipo === "recorrente" ? { frequencia: form.recorrencia?.frequencia || "semanal" } : null,
        quantidadeMeta: form.tipo === "quantidade" ? form.quantidadeMeta : null,
        materiais: form.materiais.map((m) => m.id),
      };
      if (editing) await api.patch(`/gestao/tarefas/${task.id}`, payload);
      else await api.post("/gestao/tarefas", payload);
      aviso?.(editing ? "Tarefa atualizada." : "Tarefa criada.");
      onSaved?.();
      onClose();
    } catch (e) { aviso?.(e.message); }
    setSaving(false);
  }

  function addCheck() {
    if (!checkInput.trim()) return;
    set("checklist", [...form.checklist, { text: checkInput.trim(), done: false }]);
    setCheckInput("");
  }

  const custo = custoDaTarefa(form, members);
  const extrasQtd = form.checklist.length + form.materiais.length + form.vinculos.length + (form.bonificacao ? 1 : 0);

  return (
    <div style={st.overlay} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div style={st.drawer} role="dialog" aria-modal="true" aria-labelledby="tarefa-form-titulo">
        <div style={st.head}>
          <div>
            <div id="tarefa-form-titulo" style={{ fontSize: 17, fontWeight: 700, color: "var(--ink)" }}>{editing ? "Editar tarefa" : "Nova tarefa"}</div>
            {!editing && modo && (
              <button type="button" onClick={() => setModo(null)} style={{ background: "none", border: "none", padding: 0, marginTop: 2, cursor: "pointer", color: "var(--brand)", fontSize: 12, fontWeight: 600 }}>
                ← Trocar forma de criação
              </button>
            )}
          </div>
          <button type="button" onClick={onClose} style={st.iconBtn} aria-label="Fechar"><X size={18} /></button>
        </div>

        <div style={st.body}>
          {!modo && (
            <>
              <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>Como você quer criar esta tarefa?</p>
              <button type="button" style={st.choice} onClick={() => setModo("ia")}>
                <span style={{ ...st.num, width: 40, height: 40, borderRadius: 12 }}><Sparkles size={20} /></span>
                <span><b style={{ fontSize: 15 }}>Criar com IA</b><br /><span style={st.hint}>Descreva em poucas palavras. A IA preenche o formulário inteiro e você revisa antes de criar.</span></span>
              </button>
              <button type="button" style={st.choice} onClick={() => setModo("manual")}>
                <span style={{ ...st.num, width: 40, height: 40, borderRadius: 12 }}><PenLine size={20} /></span>
                <span><b style={{ fontSize: 15 }}>Criar manualmente</b><br /><span style={st.hint}>Preencha passo a passo ou comece por um modelo pronto.</span></span>
              </button>
            </>
          )}

          {modo === "ia" && (
            <Secao n={<Sparkles size={13} />} titulo="Descreva a tarefa">
              <Campo id="tf-ia" label="O que precisa ser feito, por quem e até quando?" hint="Ex.: “Toda segunda, a equipe comercial deve ligar para 30 leads parados e registrar o resultado. Validação pelo gestor.”">
                <textarea id="tf-ia" style={{ ...st.textarea, minHeight: 140 }} value={aiPrompt} onChange={(e) => setAiPrompt(e.target.value)} autoFocus />
              </Campo>
              <button type="button" onClick={gerarComIA} disabled={aiLoading} style={{ ...st.btn, opacity: aiLoading ? 0.7 : 1 }}>
                {aiLoading ? <RefreshCw size={15} style={{ animation: "spin 1s linear infinite" }} /> : <Sparkles size={15} />}
                {aiLoading ? "Montando a tarefa…" : "Preencher com IA"}
              </button>
            </Secao>
          )}

          {modo === "manual" && (
            <>
              {veioDaIA && (
                <div role="status" style={{ display: "flex", gap: 8, alignItems: "flex-start", background: "var(--brand-50)", borderRadius: 10, padding: "10px 12px", fontSize: 12, color: "var(--ink)" }}>
                  <Sparkles size={15} style={{ color: "var(--brand)", flexShrink: 0, marginTop: 1 }} />
                  Formulário preenchido pela IA. Revise e ajuste o que quiser antes de criar.
                </div>
              )}

              <Secao n={1} titulo="O que precisa ser feito?">
                <div style={st.grid2}>
                  <Campo id="tf-cat" label="Categoria">
                    <select id="tf-cat" style={st.input} value={form.category} onChange={(e) => setForm((p) => ({ ...p, category: e.target.value, templateId: null }))}>
                      <option value="">Todas</option>
                      {categorias.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </Campo>
                  <Campo id="tf-modelo" label="Modelo (opcional)">
                    <select id="tf-modelo" style={st.input} value={modelos.some((m) => m.id === form.templateId) ? form.templateId : ""} onChange={(e) => aplicarModelo(e.target.value)}>
                      <option value="">{modelos.length ? "Sem modelo" : "Nenhum modelo nesta categoria"}</option>
                      {modelos.map((m) => <option key={m.id} value={m.id}>{m.titulo}</option>)}
                    </select>
                  </Campo>
                </div>
                <Campo id="tf-titulo" label="Título *">
                  <input id="tf-titulo" style={st.input} value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="Ex.: Follow-up de leads" />
                </Campo>
                <Campo id="tf-desc" label="Descrição">
                  <textarea id="tf-desc" style={st.textarea} value={form.description || ""} onChange={(e) => set("description", e.target.value)} placeholder="Objetivo e contexto da tarefa" />
                </Campo>
              </Secao>

              <Secao n={2} titulo="Quem vai realizar?">
                {equipes.length > 0 && (
                  <div>
                    <span style={st.label}>Equipes inteiras</span>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {equipes.map((eq) => {
                        const on = form.equipes.includes(eq.id);
                        return (
                          <button type="button" key={eq.id} aria-pressed={on} onClick={() => alternarEquipe(eq)} style={st.chip(on)}>
                            <Users size={13} />{eq.name}<span style={{ opacity: 0.75 }}>· {membrosDaEquipe(eq).length}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                <div>
                  <span style={st.label}>Colaboradores</span>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {ativos.map((m) => {
                      const on = form.responsaveis.includes(m.id);
                      return (
                        <button type="button" key={m.id} aria-pressed={on} onClick={() => alternarPessoa(m.id)} style={st.chip(on)}>
                          <User size={13} />{m.name}{m.jobTitle ? <span style={{ opacity: 0.75 }}>· {m.jobTitle}</span> : null}
                        </button>
                      );
                    })}
                    {!ativos.length && <span style={st.hint}>Nenhum colaborador ativo. Cadastre em Meu time — você pode criar a tarefa sem responsável e atribuir depois.</span>}
                  </div>
                </div>
                {form.responsaveis.length > 0 && <div style={st.hint}>{form.responsaveis.length} {form.responsaveis.length === 1 ? "pessoa selecionada" : "pessoas selecionadas"}.</div>}
              </Secao>

              <Secao n={3} titulo="Como a tarefa será executada?">
                <div role="radiogroup" aria-label="Tipo de tarefa" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(140px,1fr))", gap: 8 }}>
                  {TIPOS.map((t) => {
                    const on = form.tipo === t.id; const Ic = t.icon;
                    return (
                      <button type="button" role="radio" aria-checked={on} key={t.id} onClick={() => set("tipo", t.id)} style={st.opt(on)}>
                        <span style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 13 }}><Ic size={14} style={{ color: "var(--brand)" }} />{t.titulo}</span>
                        <span style={st.hint}>{t.texto}</span>
                      </button>
                    );
                  })}
                </div>
                {form.tipo === "recorrente" && (
                  <Campo id="tf-freq" label="Frequência">
                    <select id="tf-freq" style={st.input} value={form.recorrencia?.frequencia || "semanal"} onChange={(e) => set("recorrencia", { frequencia: e.target.value })}>
                      <option value="diaria">Diária</option><option value="semanal">Semanal</option>
                      <option value="quinzenal">Quinzenal</option><option value="mensal">Mensal</option>
                    </select>
                  </Campo>
                )}
                {form.tipo === "quantidade" && (
                  <Campo id="tf-meta" label="Meta de quantidade *" hint="Ex.: 30 ligações, 10 visitas.">
                    <input id="tf-meta" type="number" min="1" style={st.input} value={form.quantidadeMeta || ""} onChange={(e) => set("quantidadeMeta", e.target.value ? parseInt(e.target.value, 10) : null)} />
                  </Campo>
                )}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(120px,1fr))", gap: 10 }}>
                  <Campo id="tf-inicio" label="Início"><input id="tf-inicio" type="date" style={st.input} value={form.startDate} onChange={(e) => set("startDate", e.target.value)} /></Campo>
                  <Campo id="tf-prazo" label="Prazo"><input id="tf-prazo" type="date" style={st.input} value={form.dueDate} onChange={(e) => set("dueDate", e.target.value)} /></Campo>
                  <Campo id="tf-pri" label="Prioridade">
                    <select id="tf-pri" style={st.input} value={form.priority} onChange={(e) => set("priority", e.target.value)}>
                      {Object.entries(PRIORIDADES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </Campo>
                  <Campo id="tf-horas" label="Tempo estimado (h)"><input id="tf-horas" type="number" min="0" step="0.25" style={st.input} value={form.estimatedHours} onChange={(e) => set("estimatedHours", e.target.value)} placeholder="0" /></Campo>
                </div>
                <Campo id="tf-instr" label="Instruções">
                  <textarea id="tf-instr" style={{ ...st.textarea, minHeight: 84 }} value={form.instructions || ""} onChange={(e) => set("instructions", e.target.value)} placeholder="Passo a passo para executar" />
                </Campo>
              </Secao>

              <Secao n={4} titulo="Como será validada?">
                <div role="radiogroup" aria-label="Validação" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 8 }}>
                  {VALIDACAO.map((v) => {
                    const on = form.validationType === v.id;
                    return (
                      <button type="button" role="radio" aria-checked={on} key={v.id} onClick={() => set("validationType", v.id)} style={st.opt(on)}>
                        <b style={{ fontSize: 13 }}>{v.titulo}</b><span style={st.hint}>{v.texto}</span>
                      </button>
                    );
                  })}
                </div>
                <Campo id="tf-crit" label="Critérios de aceitação (opcional)">
                  <textarea id="tf-crit" style={{ ...st.textarea, minHeight: 52 }} value={form.criterios || ""} onChange={(e) => set("criterios", e.target.value)} placeholder="O que define que a tarefa está pronta?" />
                </Campo>
              </Secao>

              <section style={{ ...st.sec, gap: 0, padding: 0 }}>
                <button type="button" aria-expanded={extrasAberto} onClick={() => setExtrasAberto((v) => !v)} style={{ ...st.secHead, background: "none", border: "none", cursor: "pointer", padding: 14, minHeight: 44, width: "100%", textAlign: "left" }}>
                  {extrasAberto ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                  Configurações adicionais
                  <span style={{ ...st.hint, fontWeight: 400 }}>{extrasQtd ? `· ${extrasQtd} definida(s)` : "· checklist, materiais, vínculos, bonificação"}</span>
                </button>
                {extrasAberto && (
                  <div style={{ padding: "0 14px 14px", display: "flex", flexDirection: "column", gap: 14 }}>
                    <div>
                      <label htmlFor="tf-check" style={st.label}>Checklist</label>
                      <div style={{ display: "flex", gap: 8 }}>
                        <input id="tf-check" style={st.input} value={checkInput} onChange={(e) => setCheckInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCheck(); } }} placeholder="Adicionar item e pressionar Enter" />
                        <button type="button" onClick={addCheck} style={{ ...st.outBtn, padding: "0 12px" }} aria-label="Adicionar item"><Plus size={15} /></button>
                      </div>
                      {form.checklist.map((item, i) => (
                        <div key={i} style={{ display: "flex", alignItems: "center", gap: 6, borderBottom: "1px solid var(--border)" }}>
                          {item.done ? <CheckCircle2 size={15} style={{ color: "var(--brand)" }} /> : <Circle size={15} style={{ color: "var(--muted)" }} />}
                          <span style={{ flex: 1, fontSize: 13, color: "var(--ink)" }}>{item.text}</span>
                          <button type="button" onClick={() => set("checklist", form.checklist.filter((_, x) => x !== i))} style={st.iconBtn} aria-label={`Remover ${item.text}`}><X size={14} /></button>
                        </div>
                      ))}
                    </div>

                    <div>
                      <label htmlFor="tf-mat" style={st.label}>Materiais de apoio</label>
                      <select id="tf-mat" style={st.input} value="" onChange={(e) => { const m = opcoes.materiais?.find((x) => x.id === e.target.value); if (m && !form.materiais.some((x) => x.id === m.id)) set("materiais", [...form.materiais, m]); }}>
                        <option value="">{opcoes.materiais == null ? "Carregando…" : opcoes.materiais.length ? "Adicionar material…" : "Nenhum material cadastrado"}</option>
                        {(opcoes.materiais || []).map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
                      </select>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                        {form.materiais.map((m) => <button type="button" key={m.id} style={st.chip(true)} onClick={() => set("materiais", form.materiais.filter((x) => x.id !== m.id))} aria-label={`Remover ${m.nome}`}>{m.nome}<X size={12} /></button>)}
                      </div>
                    </div>

                    <div>
                      <span style={st.label}>Vínculos</span>
                      <div style={{ display: "grid", gridTemplateColumns: "130px 1fr", gap: 8 }}>
                        <select aria-label="Tipo de vínculo" style={st.input} value={vincTipo} onChange={(e) => setVincTipo(e.target.value)}>
                          <option value="lead">Lead</option><option value="campanha">Campanha</option><option value="pedido">Pedido</option>
                        </select>
                        <select aria-label="Item a vincular" style={st.input} value="" onChange={(e) => { const it = opcoes[vincTipo]?.find((x) => String(x.id) === e.target.value); if (it && !form.vinculos.some((v) => v.tipo === vincTipo && v.id === it.id)) set("vinculos", [...form.vinculos, { tipo: vincTipo, id: it.id, nome: it.nome }]); }}>
                          <option value="">{opcoes[vincTipo] == null ? "Carregando…" : opcoes[vincTipo].length ? "Selecionar…" : "Nada cadastrado"}</option>
                          {(opcoes[vincTipo] || []).slice(0, 300).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
                        </select>
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                        {form.vinculos.map((v) => <button type="button" key={`${v.tipo}-${v.id}`} style={st.chip(true)} onClick={() => set("vinculos", form.vinculos.filter((x) => !(x.tipo === v.tipo && x.id === v.id)))} aria-label={`Remover ${v.nome}`}>{{ lead: "Lead", campanha: "Campanha", pedido: "Pedido" }[v.tipo]}: {v.nome}<X size={12} /></button>)}
                      </div>
                    </div>

                    <Campo id="tf-bonus" label="Bonificação por responsável (R$)" hint="Valor pago a cada responsável ao concluir.">
                      <input id="tf-bonus" type="number" min="0" step="0.01" style={st.input} value={form.bonificacao} onChange={(e) => set("bonificacao", e.target.value)} placeholder="0,00" />
                    </Campo>
                  </div>
                )}
              </section>
            </>
          )}
        </div>

        {modo === "manual" && (
          <div style={st.foot}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "var(--ink)" }}>
              <Zap size={15} style={{ color: "var(--brand)", flexShrink: 0 }} />
              {!form.responsaveis.length ? <span style={{ color: "var(--muted)" }}>Escolha quem vai realizar para ver o custo estimado.</span>
                : !custo.horas && !custo.total ? <span style={{ color: "var(--muted)" }}>Informe o tempo estimado para calcular o custo.</span>
                : (
                  <span title={custo.linhas.map((l) => `${l.nome}: ${l.semDados ? "sem remuneração cadastrada" : fmtBRL(l.valor)}`).join("\n")}>
                    Custo operacional estimado: <b>{fmtBRL(custo.total)}</b>
                    <span style={{ color: "var(--muted)" }}> · {custo.linhas.length} pessoa(s){custo.horas ? ` × ${String(custo.horas).replace(".", ",")} h` : ""}{custo.bonus ? " + bonificação" : ""}</span>
                    {custo.linhas.some((l) => l.semDados) && <span style={{ color: "var(--amber)" }}> <Info size={11} /> sem remuneração de {custo.linhas.filter((l) => l.semDados).length}</span>}
                  </span>
                )}
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <button type="button" onClick={onClose} style={st.outBtn}>Cancelar</button>
              <button type="button" onClick={salvar} disabled={saving} style={{ ...st.btn, flex: 1, opacity: saving ? 0.7 : 1 }}>
                {saving ? "Salvando…" : (editing ? "Salvar alterações" : "Criar tarefa")}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
