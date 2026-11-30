import { lazy, Suspense, useEffect, useState } from "react";
import { Instagram, MessageSquare, Wifi, Plus, Unplug, RefreshCw } from "lucide-react";
import { api, apiDelete } from "../../../lib/api.js";

const CaixaCanal = lazy(() => import("../leads/CaixaCanal.jsx"));
const ConectarCanal = lazy(() => import("../leads/ConectarCanal.jsx"));

// ── Painel de contas conectadas ───────────────────────────────────────────────

function ContasConectadas({ aviso }) {
  const [info, setInfo] = useState(null);
  const [adicionando, setAdicionando] = useState(false);

  const carregar = () => api("/canais").then((r) => { if (r && !r.error) setInfo(r); });
  useEffect(() => { carregar(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!info) return <div style={{ padding: 40, textAlign: "center" }}><div className="vx-spinner" /></div>;

  const conexoes = (info.conexoes || []).filter((c) => c.canal === "instagram");

  return (
    <div style={{ padding: "24px 20px", maxWidth: 680 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
        <div>
          <h2 style={{ fontSize: 18, fontWeight: 600, margin: 0 }}>Contas conectadas</h2>
          <p style={{ fontSize: 13, color: "var(--muted)", margin: "4px 0 0" }}>
            Perfis do Instagram vinculados ao RYCS para recebimento de mensagens e comentários.
          </p>
        </div>
        {conexoes.length > 0 && (
          <button className="vx-btn vx-btn-primary vx-btn-sm" style={{ minHeight: 44, gap: 6 }} onClick={() => setAdicionando(true)}>
            <Plus size={16} /> Adicionar conta
          </button>
        )}
      </div>

      {conexoes.length === 0 && !adicionando ? (
        <div className="vx-card" style={{ padding: 40, textAlign: "center" }}>
          <Instagram size={40} style={{ color: "var(--muted-2)", marginBottom: 12 }} />
          <p style={{ fontWeight: 600, marginBottom: 6 }}>Nenhuma conta conectada</p>
          <p style={{ fontSize: 13, color: "var(--muted)", marginBottom: 20 }}>
            Conecte um perfil do Instagram para receber directs e comentários aqui.
          </p>
          <button className="vx-btn vx-btn-primary" style={{ gap: 6 }} onClick={() => setAdicionando(true)}>
            <Plus size={16} /> Conectar Instagram
          </button>
        </div>
      ) : (
        <>
          {conexoes.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: adicionando ? 20 : 0 }}>
              {conexoes.map((c) => (
                <ContaCard key={c.id} conta={c} aviso={aviso} onAtualizado={carregar} />
              ))}
            </div>
          )}
          {adicionando && (
            <Suspense fallback={<div style={{ padding: 20, textAlign: "center" }}><div className="vx-spinner" /></div>}>
              <div className="vx-card" style={{ padding: 20, marginTop: conexoes.length > 0 ? 16 : 0 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                  <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Adicionar conta do Instagram</h3>
                  <button className="vx-btn vx-btn-sm" onClick={() => setAdicionando(false)}>Cancelar</button>
                </div>
                <ConectarCanal canal="instagram" papel="empresa" info={info} aviso={aviso}
                  recarregar={() => { carregar(); setAdicionando(false); }}
                  aberto setAberto={setAdicionando} />
              </div>
            </Suspense>
          )}
        </>
      )}
    </div>
  );
}

function ContaCard({ conta, aviso, onAtualizado }) {
  const [removendo, setRemovendo] = useState(false);

  const desconectar = async () => {
    if (!window.confirm(`Desconectar @${conta.nome}? As novas mensagens deixam de chegar. O histórico fica guardado.`)) return;
    setRemovendo(true);
    const r = await apiDelete(`/canais/conexoes/${conta.id}`, {});
    setRemovendo(false);
    if (!r || r.error) return aviso?.(r?.error || "Não foi possível desconectar.");
    aviso?.("Conta desconectada.");
    onAtualizado?.();
  };

  return (
    <div className="vx-card" style={{ padding: "14px 16px", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
      <div style={{ width: 42, height: 42, borderRadius: "50%", background: "var(--brand-100)", color: "var(--brand)", display: "grid", placeItems: "center", flexShrink: 0 }}>
        <Instagram size={22} />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 600, fontSize: 14 }}>@{conta.nome}</div>
        <div style={{ fontSize: 12, color: conta.status === "ativa" ? "var(--green)" : "var(--red)", marginTop: 2 }}>
          {conta.status === "ativa" ? "Conectado e ativo" : "Conexão inativa — reconecte"}
          {conta.ultimoErro ? ` · ${conta.ultimoErro}` : ""}
        </div>
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        {conta.status !== "ativa" && (
          <button className="vx-btn vx-btn-sm" style={{ gap: 5, minHeight: 36 }} title="Reconectar"
            onClick={() => api("/canais/instagram/iniciar", { consentimento: true }).then((r) => { if (r?.url) window.location.href = r.url; else aviso?.(r?.error || "Não foi possível abrir o Instagram."); })}>
            <RefreshCw size={14} /> Reconectar
          </button>
        )}
        <button className="vx-btn vx-btn-sm" style={{ gap: 5, minHeight: 36, color: "var(--red)" }} onClick={desconectar} disabled={removendo}>
          <Unplug size={14} /> Desconectar
        </button>
      </div>
    </div>
  );
}

// ── Componente principal ──────────────────────────────────────────────────────

const ABAS = [
  { key: "inbox", label: "Caixa de entrada" },
  { key: "comentarios", label: "Comentários" },
  { key: "contas", label: "Contas conectadas" },
];

export default function RedesSociais({ aviso, time = [], campanhas = [], onGerarPedido, onAbrirPipeline }) {
  const [aba, setAba] = useState("inbox");

  return (
    <div style={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
      {/* Barra de abas */}
      <div style={{ display: "flex", borderBottom: "1px solid var(--border)", background: "var(--surface)", flexShrink: 0, overflowX: "auto" }}>
        {ABAS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setAba(t.key)}
            style={{
              padding: "12px 20px",
              border: "none",
              borderBottom: aba === t.key ? "2px solid var(--brand)" : "2px solid transparent",
              background: "none",
              cursor: "pointer",
              color: aba === t.key ? "var(--brand)" : "var(--muted)",
              fontWeight: aba === t.key ? 600 : 400,
              fontSize: 14,
              whiteSpace: "nowrap",
              minHeight: 44,
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Conteúdo */}
      <Suspense fallback={<div style={{ padding: 40, textAlign: "center" }}><div className="vx-spinner" /></div>}>
        {aba === "inbox" && (
          <CaixaCanal
            key="inbox"
            canal="instagram"
            tipoInicial="direta"
            aviso={aviso}
            time={time}
            campanhas={campanhas}
            onGerarPedido={onGerarPedido}
            onAbrirPipeline={onAbrirPipeline}
          />
        )}
        {aba === "comentarios" && (
          <CaixaCanal
            key="comentarios"
            canal="instagram"
            tipoInicial="comentario"
            aviso={aviso}
            time={time}
            campanhas={campanhas}
            onGerarPedido={onGerarPedido}
            onAbrirPipeline={onAbrirPipeline}
          />
        )}
        {aba === "contas" && <ContasConectadas aviso={aviso} />}
      </Suspense>
    </div>
  );
}
