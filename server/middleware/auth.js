import jwt from "jsonwebtoken";
import db from "../db.js";
import { equipeAtiva, rotaDaEquipe } from "../routes/equipe.js";

// Em produção o segredo é obrigatório: o fallback abaixo está publicado no
// GitHub, e quem o conhece forja um token de admin. Melhor não subir do que
// subir com sessão falsificável.
if (process.env.NODE_ENV === "production" && !process.env.JWT_SECRET) {
  console.error("[auth] JWT_SECRET não definido em produção. Encerrando.");
  process.exit(1);
}
const SECRET = process.env.JWT_SECRET || "salesmachine-dev-secret-change-in-production";

// Atalho de desenvolvimento: entra direto, sem tela de login.
// Trava dupla — precisa da variável E de não estar em produção. Nunca liga
// sozinho: em produção este painel aprova saques e move dinheiro real.
const PAPEL_DEV = String(process.env.DEV_SEM_LOGIN || "").trim().toLowerCase();
const DEV_SEM_LOGIN =
  process.env.NODE_ENV !== "production" && ["admin", "vendedor", "empresa"].includes(PAPEL_DEV);

if (DEV_SEM_LOGIN) {
  console.warn(`[dev] LOGIN DESATIVADO — entrando como "${PAPEL_DEV}". Só funciona fora de produção.`);
} else if (PAPEL_DEV) {
  console.warn(`[dev] DEV_SEM_LOGIN ignorado (NODE_ENV=${process.env.NODE_ENV || "não definido"} ou papel inválido).`);
}

// Usuário fictício do modo sem login: reaproveita alguém do banco com o papel
// pedido, para o app ter dados reais para mostrar.
export function usuarioDev() {
  if (!DEV_SEM_LOGIN) return null;
  const u = db.prepare("SELECT id, email, role, entityId FROM users WHERE role = ? ORDER BY criadoEm LIMIT 1").get(PAPEL_DEV);
  return u || { id: "dev", email: `${PAPEL_DEV}@dev.local`, role: PAPEL_DEV, entityId: null };
}

export function signToken(payload) {
  return jwt.sign(payload, SECRET, { expiresIn: "7d" });
}

// Último acesso do usuário, para as sequências de reengajamento. Gravado no
// máximo uma vez por hora por usuário para não escrever no banco a cada request.
const ULTIMO_TOQUE = new Map();
function tocarAcesso(userId) {
  if (!userId) return;
  const agora = Date.now();
  if (agora - (ULTIMO_TOQUE.get(userId) || 0) < 60 * 60 * 1000) return;
  ULTIMO_TOQUE.set(userId, agora);
  try { db.prepare("UPDATE users SET ultimoAcessoEm = ? WHERE id = ?").run(agora, userId); } catch {}
}

export function authMiddleware(req, res, next) {
  if (DEV_SEM_LOGIN) {
    req.user = usuarioDev();
    return next();
  }

  const token = req.cookies?.sm_token;
  if (!token) return res.status(401).json({ error: "Não autenticado" });

  try {
    req.user = jwt.verify(token, SECRET);
  } catch {
    res.clearCookie("sm_token");
    return res.status(401).json({ error: "Sessão expirada" });
  }
  // Equipe RYCS (papel "cs"): bloqueio por padrão. Só passa o que está na
  // lista dela (routes/equipe.js); conta suspensa perde a sessão na hora.
  if (req.user.role === "cs") {
    if (!equipeAtiva(req.user.id)) {
      res.clearCookie("sm_token");
      return res.status(401).json({ error: "Acesso suspenso. Fale com a RYCS." });
    }
    if (!rotaDaEquipe(req.path)) return res.status(403).json({ error: "Sem acesso a esta área." });
  }
  tocarAcesso(req.user.id);
  next();
}
