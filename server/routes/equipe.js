// Equipe RYCS no admin: colaboradora interna (ex.: CS) com acesso limitado.
//
// O papel "cs" entra pela entrada da plataforma (/plataforma) com e-mail e
// senha próprios, sem a chave de segurança, e só alcança o que está em
// ROTAS_EQUIPE: roteiro de onboarding, links de onboarding e a consulta de
// empresas. Todo o resto do servidor responde 403 para esse papel (ver
// bloquearForaDaEquipe em middleware/auth.js). Nada financeiro.
//
// A conta nasce por convite do admin: a pessoa abre /equipe/<token> e cria a
// própria senha. O token fica guardado só como hash.

import { Router } from "express";
import db, { uid, agora } from "../db.js";
import { hashToken, novoToken } from "../services/onboarding.js";
import { emailConviteEquipe, urlApp } from "../services/email.js";

const router = Router();
export const VALIDADE_CONVITE_EQUIPE_MS = 7 * 24 * 60 * 60 * 1000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

db.exec(`
  CREATE TABLE IF NOT EXISTS equipe_rycs (
    userId TEXT PRIMARY KEY,
    nome TEXT NOT NULL,
    criadoPor TEXT,
    criadoEm INTEGER NOT NULL,
    suspensoEm INTEGER
  );
  CREATE TABLE IF NOT EXISTS equipe_convites (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    nome TEXT NOT NULL,
    tokenHash TEXT NOT NULL UNIQUE,
    expiraEm INTEGER NOT NULL,
    usadoEm INTEGER,
    canceladoEm INTEGER,
    criadoPor TEXT,
    criadoEm INTEGER NOT NULL
  );
`);

// Convite com e-mail guardado só como hash (ver CONVITES_INICIAIS).
if (!db.prepare("PRAGMA table_info(equipe_convites)").all().some((c) => c.name === "emailHash"))
  db.exec("ALTER TABLE equipe_convites ADD COLUMN emailHash TEXT");

// Convite inicial da CS, pedido pelo dono em 2026-11-30 para ela entrar antes
// de alguém abrir o admin. O repositório é público: aqui ficam só os hashes do
// link e do e-mail; ela digita o e-mail ao aceitar e o servidor confere.
// Uso único, vale 7 dias a partir da primeira subida do servidor.
const CONVITES_INICIAIS = [
  { id: "convite-cs-2026-11-30", nome: "Gabriely",
    tokenHash: "e8efcd205c4fb96d6d1b441039ef0bdc61d16f25ba685d2a904af16de413c3d0",
    emailHash: "a91f04c3c7187f3465fa1b4b2a7194a4bf18db5773934f58ac77c7946a606ae6" },
];
for (const c of CONVITES_INICIAIS) {
  db.prepare(`INSERT OR IGNORE INTO equipe_convites (id, email, emailHash, nome, tokenHash, expiraEm, criadoPor, criadoEm)
    VALUES (?, '', ?, ?, ?, ?, 'sistema', ?)`).run(c.id, c.emailHash, c.nome, c.tokenHash, Date.now() + VALIDADE_CONVITE_EQUIPE_MS, Date.now());
}

// Rotas que o papel "cs" pode chamar. Qualquer outra responde 403.
const ROTAS_EQUIPE = [
  /^\/state$/,
  /^\/notifications(\/.*)?$/,
  /^\/admin\/onboarding-convites(\/[^/]+\/revogar)?$/,
  /^\/equipe\/empresas$/,
];
export const rotaDaEquipe = (caminho) => ROTAS_EQUIPE.some((r) => r.test(caminho));

// Conta da equipe ainda ativa (o admin pode suspender a qualquer momento).
export function equipeAtiva(userId) {
  return !!db.prepare(`SELECT 1 FROM users u JOIN equipe_rycs e ON e.userId = u.id
    WHERE u.id = ? AND u.role = 'cs' AND e.suspensoEm IS NULL`).get(userId);
}

export const soAdminOuEquipe = (req, res) => {
  if (req.user?.role === "admin" || (req.user?.role === "cs" && equipeAtiva(req.user.id))) return true;
  res.status(403).json({ error: "Apenas a plataforma" });
  return false;
};
const soAdmin = (req, res) => {
  if (req.user?.role === "admin") return true;
  res.status(403).json({ error: "Apenas a plataforma" });
  return false;
};

// ── Convite (público, usado por auth.js) ──────────────────────────────────
export function conviteEquipe(token, emailInformado) {
  if (!token || !/^[a-f0-9]{64}$/i.test(token)) return { erro: [404, "Convite inválido ou já usado."] };
  const c = db.prepare("SELECT * FROM equipe_convites WHERE tokenHash = ?").get(hashToken(token));
  if (!c || c.usadoEm || c.canceladoEm) return { erro: [404, "Convite inválido ou já usado."] };
  if (c.expiraEm < Date.now()) return { erro: [410, "Este convite expirou. Peça um novo para a RYCS."] };
  let email = c.email;
  // Convite com e-mail só em hash: a pessoa informa e o servidor confere.
  if (!email) {
    if (emailInformado === undefined) return { convite: { ...c, email: null, pedeEmail: true } };
    const e = String(emailInformado || "").trim().toLowerCase();
    if (!c.emailHash || hashToken(e) !== c.emailHash)
      return { erro: [403, "Este convite é para outro e-mail. Use o e-mail que você passou para a RYCS."] };
    email = e;
  }
  if (db.prepare("SELECT 1 FROM users WHERE email = ?").get(email))
    return { erro: [409, "Este e-mail já tem uma conta na RYCS. Peça para a RYCS convidar outro e-mail."] };
  return { convite: { ...c, email } };
}

// Cria a conta da equipe e consome o convite, numa transação só.
export function aceitarConviteEquipe(token, senhaHash, emailInformado) {
  const { erro, convite } = conviteEquipe(token, emailInformado ?? "");
  if (erro) return { erro };
  const userId = uid();
  let ok = false;
  db.transaction(() => {
    const marca = db.prepare("UPDATE equipe_convites SET usadoEm = ? WHERE id = ? AND usadoEm IS NULL AND canceladoEm IS NULL")
      .run(agora(), convite.id);
    if (!marca.changes) return;
    db.prepare("INSERT INTO users (id, email, senha, role, entityId, aceitouTermos, criadoEm) VALUES (?, ?, ?, 'cs', NULL, 1, ?)")
      .run(userId, convite.email, senhaHash, agora());
    db.prepare("INSERT INTO equipe_rycs (userId, nome, criadoPor, criadoEm) VALUES (?, ?, ?, ?)")
      .run(userId, convite.nome, convite.criadoPor, agora());
    ok = true;
  })();
  if (!ok) return { erro: [404, "Convite inválido ou já usado."] };
  return { userId, email: convite.email };
}

// ── Admin: quem é da equipe ───────────────────────────────────────────────
router.get("/admin/equipe", (req, res) => {
  if (!soAdmin(req, res)) return;
  const membros = db.prepare(`SELECT u.id, u.email, e.nome, e.criadoEm, e.suspensoEm FROM equipe_rycs e
    JOIN users u ON u.id = e.userId ORDER BY e.criadoEm DESC`).all();
  const convites = db.prepare(`SELECT id, email, nome, expiraEm, criadoEm FROM equipe_convites
    WHERE usadoEm IS NULL AND canceladoEm IS NULL AND expiraEm > ? ORDER BY criadoEm DESC`).all(Date.now());
  res.json({ membros, convites });
});

router.post("/admin/equipe/convites", async (req, res) => {
  if (!soAdmin(req, res)) return;
  const nome = String(req.body?.nome || "").trim().slice(0, 120);
  const email = String(req.body?.email || "").trim().toLowerCase();
  if (!nome) return res.status(400).json({ error: "Informe o nome da colaboradora.", campo: "nome" });
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: "Informe um e-mail válido.", campo: "email" });
  if (db.prepare("SELECT 1 FROM users WHERE email = ?").get(email))
    return res.status(409).json({ error: "Este e-mail já tem uma conta na RYCS. Use outro e-mail para o acesso da equipe.", campo: "email" });

  const token = novoToken();
  const agoraMs = agora();
  // Um convite aberto por e-mail: o novo substitui o anterior.
  db.prepare("UPDATE equipe_convites SET canceladoEm = ? WHERE email = ? AND usadoEm IS NULL AND canceladoEm IS NULL").run(agoraMs, email);
  db.prepare("INSERT INTO equipe_convites (id, email, nome, tokenHash, expiraEm, criadoPor, criadoEm) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(uid(), email, nome, hashToken(token), agoraMs + VALIDADE_CONVITE_EQUIPE_MS, req.user.id, agoraMs);
  const link = `${urlApp()}/equipe/${token}`;
  const envio = await emailConviteEquipe({ nome, email, link }).catch((e) => ({ ok: false, error: e?.message }));
  res.status(201).json({ link, emailEnviado: !!envio?.ok && envio.method !== "log" });
});

router.post("/admin/equipe/convites/:id/cancelar", (req, res) => {
  if (!soAdmin(req, res)) return;
  db.prepare("UPDATE equipe_convites SET canceladoEm = ? WHERE id = ? AND usadoEm IS NULL").run(agora(), req.params.id);
  res.json({ ok: true });
});

router.post("/admin/equipe/:userId/acesso", (req, res) => {
  if (!soAdmin(req, res)) return;
  const ativo = !!req.body?.ativo;
  const r = db.prepare("UPDATE equipe_rycs SET suspensoEm = ? WHERE userId = ?").run(ativo ? null : agora(), req.params.userId);
  if (!r.changes) return res.status(404).json({ error: "Pessoa não encontrada na equipe." });
  res.json({ ok: true });
});

// ── Consulta de empresas (admin e equipe) ─────────────────────────────────
// Só o que a CS precisa para a call: nada de saldo nem dado financeiro.
router.get("/equipe/empresas", (req, res) => {
  if (!soAdminOuEquipe(req, res)) return;
  const empresas = db.prepare(`
    SELECT c.id, c.nome, c.whatsapp, c.criadoEm,
      (SELECT u.email FROM users u WHERE u.entityId = c.id AND u.role = 'empresa' ORDER BY u.criadoEm LIMIT 1) AS email,
      (SELECT s.plano FROM subscriptions s WHERE s.companyId = c.id ORDER BY s.criadoEm DESC LIMIT 1) AS plano,
      (SELECT s.status FROM subscriptions s WHERE s.companyId = c.id ORDER BY s.criadoEm DESC LIMIT 1) AS statusPlano,
      (SELECT o.concluidoEm FROM onboarding o WHERE o.companyId = c.id) AS onboardingConcluidoEm,
      (SELECT COUNT(*) FROM onboarding o WHERE o.companyId = c.id) AS temOnboarding,
      (SELECT COUNT(*) FROM campaigns k WHERE k.companyId = c.id AND k.status = 'ativa') AS campanhasAtivas
    FROM companies c ORDER BY c.criadoEm DESC LIMIT 2000`).all();
  res.json({ empresas });
});

export default router;
