import { useEffect, useId, useState } from "react";
import { XCircle } from "lucide-react";
import MolduraAuth from "./MolduraAuth.jsx";
import Termos from "./Termos.jsx";
import { api } from "../../lib/api.js";
import { ROTAS, navegar } from "../../lib/rotas.js";

// Tela de /equipe/<token>: convite da RYCS para alguém da equipe (CS).
// A pessoa cria a senha e já entra no painel com acesso limitado. Depois,
// entra por /plataforma com e-mail e senha, sem a chave de segurança.

export default function ConviteEquipe({ token, onLogin }) {
  const id = useId();
  const [convite, setConvite] = useState(null);
  const [erroConvite, setErroConvite] = useState("");
  const [senha, setSenha] = useState("");
  const [email, setEmail] = useState("");
  const [aceitouTermos, setAceitouTermos] = useState(false);
  const [verTermos, setVerTermos] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");

  useEffect(() => {
    api(`/auth/convite-equipe/${encodeURIComponent(token || "")}`).then((r) => {
      if (r && !r.error) setConvite(r);
      else setErroConvite(r?.error || "Não foi possível abrir o convite. Tente de novo.");
    });
  }, [token]);

  const aceitar = async (e) => {
    e.preventDefault();
    setErro("");
    if (convite.pedeEmail && !email.trim()) return setErro("Informe seu e-mail.");
    if (senha.length < 8) return setErro("A senha precisa ter pelo menos 8 caracteres.");
    if (!aceitouTermos) return setErro("Aceite os termos de uso para continuar.");
    setEnviando(true);
    const r = await api(`/auth/convite-equipe/${encodeURIComponent(token)}`, { senha, aceitouTermos, ...(convite.pedeEmail ? { email } : {}) });
    if (r?.id) return onLogin(r);
    setEnviando(false);
    setErro(r?.error || "Não foi possível aceitar o convite. Tente de novo.");
  };

  if (verTermos) return <Termos onAceitar={() => { setAceitouTermos(true); setVerTermos(false); }} onVoltar={() => setVerTermos(false)} />;

  if (erroConvite) return (
    <MolduraAuth tarja="Equipe RYCS" titulo="Convite indisponível" subtitulo={erroConvite}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 20, padding: "16px 0" }}>
        <XCircle size={32} strokeWidth={1.8} color="var(--danger,#ef4444)" aria-hidden="true" />
        <button className="vx-btn vx-btn-primary" style={{ minHeight: 48 }} onClick={() => navegar(ROTAS.plataforma)}>Ir para a entrada da plataforma</button>
      </div>
    </MolduraAuth>
  );

  if (!convite) return (
    <MolduraAuth tarja="Equipe RYCS" titulo="Abrindo o convite…" subtitulo="Aguarde um momento.">
      <div className="vx-onb-estado" role="status">Carregando…</div>
    </MolduraAuth>
  );

  return (
    <MolduraAuth tarja="Equipe RYCS" titulo={`Olá, ${convite.nome}`}
      subtitulo="Crie sua senha para entrar no painel da RYCS. Nas próximas vezes, entre em app.rycs.pro/plataforma com seu e-mail e esta senha.">
      <form onSubmit={aceitar} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div>
          <label className="vx-label" htmlFor={`${id}-email`}>E-mail</label>
          {convite.pedeEmail
            ? <input id={`${id}-email`} className="vx-input" type="email" autoComplete="email" required value={email}
                onChange={(e) => setEmail(e.target.value)} style={{ minHeight: 44 }} />
            : <input id={`${id}-email`} className="vx-input" type="email" value={convite.email} readOnly style={{ minHeight: 44 }} />}
        </div>
        <div>
          <label className="vx-label" htmlFor={`${id}-senha`}>Crie uma senha</label>
          <input id={`${id}-senha`} className="vx-input" type="password" required minLength={8} autoComplete="new-password"
            value={senha} onChange={(e) => setSenha(e.target.value)} style={{ minHeight: 44 }} />
          <div className="vx-mut" style={{ fontSize: 12.5, marginTop: 4 }}>Pelo menos 8 caracteres.</div>
        </div>
        <label htmlFor={`${id}-termos`} style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 13, cursor: "pointer", minHeight: 44 }}>
          <input id={`${id}-termos`} type="checkbox" checked={aceitouTermos} onChange={(e) => setAceitouTermos(e.target.checked)}
            style={{ marginTop: 3, width: 18, height: 18 }} />
          <span>Li e aceito os{" "}
            <button type="button" onClick={() => setVerTermos(true)}
              style={{ color: "var(--brand)", textDecoration: "underline", background: "none", border: "none", padding: 0, font: "inherit", cursor: "pointer" }}>
              termos de uso
            </button>.
          </span>
        </label>
        <div aria-live="polite">{erro && <div className="vx-onb-erro" role="alert">{erro}</div>}</div>
        <button className="vx-btn vx-btn-primary vx-btn-block" type="submit" disabled={enviando} style={{ minHeight: 48 }}>
          {enviando ? "Entrando…" : "Criar senha e entrar"}
        </button>
      </form>
    </MolduraAuth>
  );
}
