import { useEffect, useId, useState } from "react";
import { Users, XCircle } from "lucide-react";
import MolduraAuth from "./MolduraAuth.jsx";
import Termos from "./Termos.jsx";
import { api } from "../../lib/api.js";
import { ROTAS, navegar } from "../../lib/rotas.js";

// Tela de /time/<token>: convite que a empresa mandou pelo Meu time.
// Quem ainda não tem conta cria a senha; quem já é profissional entra com a
// senha dele. Ao aceitar, o servidor aprova a pessoa na empresa e abre a sessão.

export default function ConviteTime({ token, onLogin }) {
  const id = useId();
  const [convite, setConvite] = useState(null); // null = carregando
  const [erroConvite, setErroConvite] = useState("");
  const [senha, setSenha] = useState("");
  const [aceitouTermos, setAceitouTermos] = useState(false);
  const [verTermos, setVerTermos] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");

  useEffect(() => {
    api(`/auth/convite-time/${encodeURIComponent(token || "")}`).then((r) => {
      if (r && !r.error) setConvite(r);
      else setErroConvite(r?.error || "Não foi possível abrir o convite. Tente de novo.");
    });
  }, [token]);

  const aceitar = async (e) => {
    e.preventDefault();
    setErro("");
    if (!convite.contaExiste && senha.length < 6) return setErro("A senha precisa ter pelo menos 6 caracteres.");
    if (!convite.contaExiste && !aceitouTermos) return setErro("Aceite os termos de uso para continuar.");
    setEnviando(true);
    const r = await api(`/auth/convite-time/${encodeURIComponent(token)}`, { senha, aceitouTermos });
    if (r?.id) return onLogin(r);
    setEnviando(false);
    setErro(r?.error || "Não foi possível aceitar o convite. Tente de novo.");
  };

  if (verTermos) return <Termos onAceitar={() => { setAceitouTermos(true); setVerTermos(false); }} onVoltar={() => setVerTermos(false)} />;

  if (erroConvite) return (
    <MolduraAuth tarja="Profissional" titulo="Convite indisponível" subtitulo={erroConvite}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 20, padding: "16px 0" }}>
        <XCircle size={32} strokeWidth={1.8} color="var(--danger,#ef4444)" aria-hidden="true" />
        <button className="vx-btn vx-btn-primary" style={{ minHeight: 48 }} onClick={() => navegar(ROTAS.login)}>Ir para o login</button>
      </div>
    </MolduraAuth>
  );

  if (!convite) return (
    <MolduraAuth tarja="Profissional" titulo="Abrindo o convite…" subtitulo="Aguarde um momento.">
      <div className="vx-onb-estado" role="status">Carregando…</div>
    </MolduraAuth>
  );

  return (
    <MolduraAuth tarja="Profissional" titulo={`Entrar no time da ${convite.empresa}`}
      subtitulo={convite.contaExiste
        ? "Você já tem conta na RYCS. Entre com a sua senha para aceitar o convite."
        : "Crie sua senha para acessar a plataforma e trabalhar nas campanhas da empresa."}>
      <form onSubmit={aceitar} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: 12, borderRadius: 10, background: "var(--brand-50)" }}>
          <Users size={20} color="var(--brand)" aria-hidden="true" />
          <span style={{ fontSize: 14 }}>{convite.nome}</span>
        </div>
        <div>
          <label className="vx-label" htmlFor={`${id}-email`}>E-mail</label>
          <input id={`${id}-email`} className="vx-input" type="email" value={convite.email} readOnly style={{ minHeight: 44 }} />
        </div>
        <div>
          <label className="vx-label" htmlFor={`${id}-senha`}>{convite.contaExiste ? "Sua senha" : "Crie uma senha"}</label>
          <input id={`${id}-senha`} className="vx-input" type="password" required minLength={convite.contaExiste ? undefined : 6}
            autoComplete={convite.contaExiste ? "current-password" : "new-password"}
            value={senha} onChange={(e) => setSenha(e.target.value)} style={{ minHeight: 44 }} />
          {!convite.contaExiste && <div className="vx-mut" style={{ fontSize: 12.5, marginTop: 4 }}>Pelo menos 6 caracteres.</div>}
        </div>
        {!convite.contaExiste && (
          <label htmlFor={`${id}-termos`} style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 13, cursor: "pointer", minHeight: 44 }}>
            <input id={`${id}-termos`} type="checkbox" checked={aceitouTermos} onChange={(e) => setAceitouTermos(e.target.checked)}
              style={{ marginTop: 3, width: 18, height: 18 }} />
            <span>Li e aceito os{" "}
              <button type="button" className="vx-btn-link" onClick={() => setVerTermos(true)}
                style={{ color: "var(--brand)", textDecoration: "underline", background: "none", border: "none", padding: 0, font: "inherit", cursor: "pointer" }}>
                termos de uso
              </button>.
            </span>
          </label>
        )}
        <div aria-live="polite">{erro && <div className="vx-onb-erro" role="alert">{erro}</div>}</div>
        <button className="vx-btn vx-btn-primary vx-btn-block" type="submit" disabled={enviando} style={{ minHeight: 48 }}>
          {enviando ? "Entrando…" : "Aceitar convite"}
        </button>
        {convite.contaExiste && (
          <button type="button" className="vx-btn vx-btn-ghost vx-btn-block" style={{ minHeight: 44 }} onClick={() => navegar(ROTAS.login)}>
            Esqueci a senha
          </button>
        )}
      </form>
    </MolduraAuth>
  );
}
