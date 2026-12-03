import { useEffect, useState } from "react";
import { api } from "../../lib/api.js";

// Escolhe uma lista da Loja de Leads e devolve os contatos com telefone.
// Usado pela Discadora (Subir lista e Gerenciar filas).
export default function EscolherListaLoja({ onContatos, onCancelar }) {
  const [grupos, setGrupos] = useState(null); // [{ pasta, listas: [{ id, nome, totalContatos }] }]
  const [listaId, setListaId] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const { pastas = [] } = await api.get("/loja-leads/pastas");
        const res = await Promise.all(pastas.map(async (p) => {
          const { listas = [] } = await api.get(`/loja-leads/listas/${p.id}`);
          const planas = listas.flatMap((l) => [l, ...(l.subListas || []).map((s) => ({ ...s, nome: `${l.nome} › ${s.nome}` }))]);
          return { pasta: p, listas: planas.filter((l) => l.totalContatos > 0) };
        }));
        setGrupos(res.filter((g) => g.listas.length));
      } catch (e) {
        setErro(e.message || "Não foi possível abrir a Loja de Leads.");
        setGrupos([]);
      }
    })();
  }, []);

  const usar = async () => {
    if (!listaId) return;
    setCarregando(true);
    setErro("");
    try {
      const { contatos = [] } = await api.get(`/loja-leads/listas/${listaId}/contatos`);
      const comTelefone = contatos.filter((c) => String(c.telefone || "").replace(/\D/g, "").length >= 8);
      if (!comTelefone.length) setErro("Essa lista não tem contatos com telefone.");
      else {
        const nome = grupos.flatMap((g) => g.listas).find((l) => l.id === listaId)?.nome || "";
        await onContatos(comTelefone, nome);
      }
    } catch (e) {
      setErro(e.message || "Falha ao ler a lista.");
    }
    setCarregando(false);
  };

  if (!grupos) return <p style={{ margin: "10px 0 0", fontSize: 13, color: "var(--muted)" }}>Abrindo a Loja de Leads…</p>;

  return (
    <div style={{ marginTop: 10 }}>
      {!grupos.length ? (
        <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>
          {erro || "Você ainda não tem listas com contatos na Loja de Leads. Compre contatos lá e salve numa lista; ela aparece aqui."}
        </p>
      ) : (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "end" }}>
          <label style={{ flex: "1 1 260px", maxWidth: 420 }}>
            <span className="vx-label">Lista da Loja de Leads</span>
            <select className="vx-input" style={{ minHeight: 44 }} value={listaId} onChange={(e) => setListaId(e.target.value)}>
              <option value="">Escolha a lista…</option>
              {grupos.map((g) => (
                <optgroup key={g.pasta.id} label={g.pasta.nome}>
                  {g.listas.map((l) => <option key={l.id} value={l.id}>{l.nome} ({l.totalContatos})</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          <button type="button" className="vx-btn vx-btn-primary" style={{ minHeight: 44 }} disabled={!listaId || carregando} onClick={usar}>
            {carregando ? "Lendo…" : "Usar esta lista"}
          </button>
          {onCancelar && <button type="button" className="vx-btn" style={{ minHeight: 44 }} onClick={onCancelar}>Cancelar</button>}
        </div>
      )}
      {erro && grupos.length > 0 && <p role="alert" style={{ margin: "8px 0 0", fontSize: 12, color: "var(--red)" }}>{erro}</p>}
    </div>
  );
}
