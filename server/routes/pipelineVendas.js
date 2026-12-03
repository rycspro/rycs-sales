// Leads › Pipeline de vendas (painel da empresa).
// Só a conta da empresa acessa; cada rota trabalha apenas com o companyId do token.
import { Router } from "express";
import * as pv from "../services/pipelineVendas.js";

const router = Router();

const empresa = (req, res, next) => {
  if (req.user?.role !== "empresa" || !req.user.entityId) return res.status(403).json({ error: "Acesso restrito à empresa." });
  req.companyId = req.user.entityId;
  req.quem = { id: req.user.id || null, nome: req.user.nome || req.user.email || "Empresa" };
  next();
};

const rota = (fn) => (req, res) => {
  try {
    const r = fn(req);
    res.json(r === undefined ? { success: true } : r);
  } catch (e) {
    if (e instanceof pv.ErroPipeline) return res.status(e.status).json({ error: e.message, ...(e.oportunidades ? { oportunidades: e.oportunidades } : {}) });
    console.error("[pipeline]", e);
    res.status(500).json({ error: "Não foi possível concluir. Tente de novo." });
  }
};

router.use("/pipeline-vendas", empresa);

router.get("/pipeline-vendas", rota((req) => ({ pipelines: pv.listarPipelines(req.companyId), opcoes: pv.opcoes(req.companyId) })));
router.post("/pipeline-vendas/pipelines", rota((req) => ({ id: pv.criarPipeline(req.companyId, req.body) })));
router.patch("/pipeline-vendas/pipelines/:id", rota((req) => pv.atualizarPipeline(req.companyId, req.params.id, req.body)));
router.post("/pipeline-vendas/pipelines/:id/excluir", rota((req) => pv.excluirPipeline(req.companyId, req.params.id, req.body || {})));

router.post("/pipeline-vendas/pipelines/:id/etapas", rota((req) => ({ id: pv.criarEtapa(req.companyId, req.params.id, req.body) })));
router.post("/pipeline-vendas/pipelines/:id/etapas/ordem", rota((req) => pv.reordenarEtapas(req.companyId, req.params.id, req.body?.ids)));
router.patch("/pipeline-vendas/etapas/:id", rota((req) => pv.atualizarEtapa(req.companyId, req.params.id, req.body)));
router.post("/pipeline-vendas/etapas/:id/excluir", rota((req) => ({ transferidas: pv.excluirEtapa(req.companyId, req.params.id, req.body || {}, req.quem) })));

router.get("/pipeline-vendas/pipelines/:id/oportunidades", rota((req) => pv.listarOportunidades(req.companyId, req.params.id, req.query)));
router.get("/pipeline-vendas/pipelines/:id/insights", rota((req) => pv.insights(req.companyId, req.params.id)));
router.post("/pipeline-vendas/pipelines/:id/recomendacoes", rota((req) => ({ aplicadas: pv.aplicarRecomendacao(req.companyId, req.params.id, req.body, req.quem) })));
router.post("/pipeline-vendas/pipelines/:id/importar-leads", rota((req) => ({ importadas: pv.importarLeads(req.companyId, req.params.id, req.quem) })));

router.post("/pipeline-vendas/oportunidades", rota((req) => pv.criarOportunidade(req.companyId, req.body, req.quem)));
router.get("/pipeline-vendas/oportunidades/:id", rota((req) => pv.detalhe(req.companyId, req.params.id)));
router.patch("/pipeline-vendas/oportunidades/:id", rota((req) => pv.atualizarOportunidade(req.companyId, req.params.id, req.body, req.quem)));
router.post("/pipeline-vendas/oportunidades/:id/mover", rota((req) => pv.moverOportunidade(req.companyId, req.params.id, req.body, req.quem)));
router.post("/pipeline-vendas/oportunidades/:id/atividades", rota((req) => pv.registrarAtividade(req.companyId, req.params.id, req.body, req.quem)));
router.post("/pipeline-vendas/oportunidades/:id/followup", rota((req) => pv.agendarFollowup(req.companyId, req.params.id, req.body, req.quem)));
router.post("/pipeline-vendas/oportunidades/:id/tarefas", rota((req) => ({ id: pv.criarTarefa(req.companyId, req.params.id, req.body, req.quem) })));
router.post("/pipeline-vendas/oportunidades/:id/venda", rota((req) => pv.vincularVenda(req.companyId, req.params.id, req.body?.closingId, req.quem)));
router.post("/pipeline-vendas/oportunidades/:id/excluir", rota((req) => pv.excluirOportunidade(req.companyId, req.params.id)));

export default router;
