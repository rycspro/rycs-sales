import { useEffect, useId, useState } from "react";
import { api } from "../../lib/api.js";

// Admin › Equipe RYCS: convida quem da equipe (ex.: CS) entra no painel com
// acesso limitado — roteiro de onboarding, links de onboarding e consulta de
// empresas. A pessoa cria a própria senha pelo link e entra em /plataforma
// sem a chave de segurança. Suspender tira o acesso na hora.

const data = (ts) => (ts ? new Date(ts).toLocaleDateString("pt-BR") : "—");

export default function EquipeAdmin({ aviso }) {
  const id = useId();
  const [dados, setDados] = useState(null);
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [convite, setConvite] = useState(null);

  const carregar = () => api("/admin/equipe").then((r) => setDados(r && !r.error ? r : { membros: [], convites: [] }));
  useEffect(() => { carregar(); }, []);

  const convidar = async (e) => {
    e.preventDefault();
    setErro(""); setEnviando(true);
    const r = await api("/admin/equipe/convites", { nome, email });
    setEnviando(false);
    if (!r || r.error) return setErro(r?.error || "Não foi possível criar o convite.");
    setConvite({ nome, email: email.trim().toLowerCase(), link: r.link, emailEnviado: r.emailEnviado, copiado: false });
    setNome(""); setEmail("");
    carregar();
  };
  const copiar = async () => {
    try { await navigator.clipboard.writeText(convite.link); setConvite((c) => ({ ...c, copiado: true })); }
    catch { aviso?.("Não foi possível copiar. Selecione o link e copie."); }
  };
  const acesso = async (m, ativo) => {
    const r = await api(`/admin/equipe/${m.id}/acesso`, { ativo });
    if (!r || r.error) return aviso?.(r?.error || "Não foi possível mudar o acesso.");
    aviso?.(ativo ? `Acesso de ${m.nome} reativado.` : `Acesso de ${m.nome} suspenso.`);
    carregar();
  };
  const cancelar = async (c) => {
    await api(`/admin/equipe/convites/${c.id}/cancelar`, {});
    carregar();
  };

  return (
    <div className="vx-fade">
      <div className="vx-disp" style={{ fontSize: 22, marginBottom: 6 }}>Equipe RYCS</div>
      <p className="vx-mut" style={{ fontSize: 13, marginTop: 0, marginBottom: 16, lineHeight: 1.6, maxWidth: 760 }}>
        Acesso ao painel para quem é da equipe, como a CS. A pessoa vê só o Roteiro de onboarding, os Links de onboarding e a
        consulta de Empresas. Nada financeiro. Ela cria a própria senha pelo convite e entra em /plataforma sem a chave de segurança.
      </p>

      <form className="vx-card" style={{ padding: 18, marginBottom: 16 }} onSubmit={convidar}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 12, alignItems: "end" }}>
          <div>
            <label className="vx-label" htmlFor={`${id}-nome`}>Nome</label>
            <input id={`${id}-nome`} className="vx-input" value={nome} onChange={(e) => setNome(e.target.value)} required style={{ minHeight: 44 }} />
          </div>
          <div>
            <label className="vx-label" htmlFor={`${id}-email`}>E-mail</label>
            <input id={`${id}-email`} className="vx-input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required style={{ minHeight: 44 }} />
          </div>
          <button className="vx-btn vx-btn-primary" type="submit" disabled={enviando} style={{ minHeight: 44 }}>
            {enviando ? "Criando…" : "Convidar para a equipe"}
          </button>
        </div>
        {erro && <div className="vx-onb-erro" role="alert" style={{ marginTop: 10 }}>{erro}</div>}
      </form>

      {convite && (
        <div className="vx-card" role="status" style={{ padding: 18, marginBottom: 16, display: "flex", flexDirection: "column", gap: 10, borderColor: "var(--brand)" }}>
          <div style={{ fontWeight: 650 }}>Convite criado para {convite.nome}</div>
          <p style={{ margin: 0, fontSize: 13.5, color: "var(--ink-2)" }}>
            {convite.emailEnviado ? `Enviamos o convite para ${convite.email}. ` : "O e-mail não saiu daqui: mande o link pelo WhatsApp. "}
            O link vale 7 dias e uma vez só.
          </p>
          <label className="vx-label" htmlFor={`${id}-link`}>Link do convite</label>
          <div style={{ display: "flex", gap: 8 }}>
            <input id={`${id}-link`} className="vx-input vx-mono" readOnly value={convite.link} onFocus={(e) => e.target.select()} style={{ flex: 1, minWidth: 0, fontSize: 12, minHeight: 44 }} />
            <button type="button" className="vx-btn vx-btn-primary" onClick={copiar} style={{ minHeight: 44 }}>{convite.copiado ? "Copiado" : "Copiar"}</button>
          </div>
        </div>
      )}

      {!dados ? <div className="vx-spinner" /> : (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="vx-card" style={{ padding: 0 }}>
            <div style={{ padding: "12px 16px", fontWeight: 650, borderBottom: "1px solid var(--border)" }}>Com acesso</div>
            {!dados.membros.length ? <div className="vx-mut" style={{ padding: 16, fontSize: 13 }}>Ninguém da equipe ainda.</div> :
              dados.membros.map((m) => (
                <div key={m.id} className="vx-row" style={{ padding: "12px 16px", borderBottom: "1px solid var(--border)", flexWrap: "wrap", gap: 8 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 13.5 }}>{m.nome}</div>
                    <div className="vx-mut" style={{ fontSize: 12, wordBreak: "break-all" }}>{m.email} · desde {data(m.criadoEm)}</div>
                  </div>
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <span className={`vx-badge vx-badge-${m.suspensoEm ? "red" : "brand"}`}>{m.suspensoEm ? "Suspenso" : "Ativo"}</span>
                    <button type="button" className={`vx-btn vx-btn-sm${m.suspensoEm ? "" : " vx-btn-danger"}`} style={{ minHeight: 44 }}
                      onClick={() => acesso(m, !!m.suspensoEm)}>{m.suspensoEm ? "Reativar" : "Suspender"}</button>
                  </div>
                </div>
              ))}
          </div>
          {dados.convites.length > 0 && (
            <div className="vx-card" style={{ padding: 0 }}>
              <div style={{ padding: "12px 16px", fontWeight: 650, borderBottom: "1px solid var(--border)" }}>Convites aguardando</div>
              {dados.convites.map((c) => (
                <div key={c.id} className="vx-row" style={{ padding: "12px 16px", borderBottom: "1px solid var(--border)", flexWrap: "wrap", gap: 8 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 13.5 }}>{c.nome}</div>
                    <div className="vx-mut" style={{ fontSize: 12, wordBreak: "break-all" }}>{c.email} · expira {data(c.expiraEm)}</div>
                  </div>
                  <button type="button" className="vx-btn vx-btn-sm" style={{ minHeight: 44 }} onClick={() => cancelar(c)}>Cancelar convite</button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
