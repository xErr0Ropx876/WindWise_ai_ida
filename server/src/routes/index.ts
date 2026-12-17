import { Router } from "express";
import * as aiCtrl from "../controllers/aiController.js";
import * as analyticsCtrl from "../controllers/analyticsController.js";
import * as authCtrl from "../controllers/authController.js";
import * as dashboardCtrl from "../controllers/dashboardController.js";
import * as farmCtrl from "../controllers/farmController.js";
import * as mlCtrl from "../controllers/mlController.js";
import * as opsCtrl from "../controllers/operationsController.js";
import * as sourceCtrl from "../controllers/sourceController.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { inspectionImageUpload } from "../middleware/upload.js";
import { validateBody } from "../middleware/validate.js";
import { UserRole } from "../types/sourceTypes.js";
import { energyRouter } from "./energy.routes.js";

const apiRouter = Router();

// --- Auth ---
apiRouter.get("/auth/providers", authCtrl.authProviders);
apiRouter.get("/auth/google", authCtrl.googleAuthStart);
apiRouter.get("/auth/google/callback", authCtrl.googleAuthCallback);
apiRouter.post("/auth/register", validateBody(authCtrl.registerSchema), authCtrl.register);
apiRouter.post("/auth/login", validateBody(authCtrl.loginSchema), authCtrl.login);
apiRouter.get("/auth/me", requireAuth, authCtrl.me);

// --- Dashboard ---
apiRouter.get("/dashboard/summary", requireAuth, dashboardCtrl.getDashboardSummary);
apiRouter.get("/dashboard/performance", requireAuth, dashboardCtrl.getDashboardPerformance);
apiRouter.get("/dashboard/alerts", requireAuth, dashboardCtrl.getDashboardAlerts);
apiRouter.post(
  "/dashboard/alerts/:id/acknowledge",
  requireAuth,
  requireRole(UserRole.ADMIN, UserRole.ENGINEER, UserRole.OPERATOR),
  dashboardCtrl.acknowledgeAlert
);

// --- Data Sources ---
apiRouter.get("/sources", requireAuth, sourceCtrl.listSources);
apiRouter.get("/sources/status", requireAuth, sourceCtrl.getSourcesStatus);
apiRouter.post(
  "/sources/:id/sync",
  requireAuth,
  requireRole(UserRole.ADMIN, UserRole.ENGINEER, UserRole.OPERATOR),
  sourceCtrl.syncSource
);
apiRouter.get("/sources/:id/history", requireAuth, sourceCtrl.getSourceHistory);

// --- Wind Farms ---
apiRouter.get("/farms", requireAuth, farmCtrl.listFarms);
apiRouter.get("/farms/:id", requireAuth, farmCtrl.getFarmById);
apiRouter.get("/farms/:id/turbines", requireAuth, farmCtrl.getFarmTurbines);

// --- Turbines ---
apiRouter.get("/turbines", requireAuth, farmCtrl.listTurbines);
apiRouter.get("/turbines/:id", requireAuth, farmCtrl.getTurbineById);
apiRouter.get("/turbines/:id/readings", requireAuth, farmCtrl.getTurbineReadings);
apiRouter.get("/turbines/:id/predictions", requireAuth, farmCtrl.getTurbinePredictions);

// --- ML ---
apiRouter.get("/models", requireAuth, mlCtrl.listModels);
apiRouter.get("/models/:id", requireAuth, mlCtrl.getModelById);
apiRouter.post(
  "/ml/predict",
  requireAuth,
  requireRole(UserRole.ADMIN, UserRole.ENGINEER, UserRole.OPERATOR),
  mlCtrl.predictPower
);
apiRouter.post(
  "/ml/anomaly",
  requireAuth,
  requireRole(UserRole.ADMIN, UserRole.ENGINEER, UserRole.OPERATOR),
  mlCtrl.detectAnomaly
);
apiRouter.post("/ml/explain", requireAuth, mlCtrl.explainPrediction);
apiRouter.get("/ml/evaluations", requireAuth, mlCtrl.getModelEvaluations);
apiRouter.post(
  "/ml/telemetry-anomaly",
  requireAuth,
  requireRole(UserRole.ADMIN, UserRole.ENGINEER, UserRole.OPERATOR),
  mlCtrl.detectTelemetryAnomaly
);
apiRouter.post(
  "/ml/run-telemetry-anomaly",
  requireAuth,
  requireRole(UserRole.ADMIN, UserRole.ENGINEER, UserRole.OPERATOR),
  mlCtrl.runTelemetryPipelineEndpoint
);
apiRouter.post(
  "/ml/run-scada-pipeline",
  requireAuth,
  requireRole(UserRole.ADMIN, UserRole.ENGINEER, UserRole.OPERATOR),
  mlCtrl.runScadaPipelineEndpoint
);
apiRouter.get("/ml/telemetry-anomalies", requireAuth, mlCtrl.listStoredTelemetryAnomalies);

// --- Analytics ---
apiRouter.get("/analytics/power-performance", requireAuth, analyticsCtrl.getPowerPerformance);
apiRouter.get("/analytics/anomalies", requireAuth, analyticsCtrl.getAnomalies);
apiRouter.get("/analytics/energy", requireAuth, analyticsCtrl.getEnergyAnalytics);
apiRouter.use("/energy/elexon", energyRouter);
apiRouter.get("/analytics/weather", requireAuth, analyticsCtrl.getWeatherAnalytics);
apiRouter.get("/analytics/telemetry", requireAuth, analyticsCtrl.getTelemetryAnalytics);

// --- Simulation ---
apiRouter.get("/simulations/baseline", requireAuth, opsCtrl.getSimulationBaseline);
apiRouter.get("/simulations/history", requireAuth, opsCtrl.getSimulationHistory);
apiRouter.post(
  "/simulations/what-if",
  requireAuth,
  requireRole(UserRole.ADMIN, UserRole.ENGINEER, UserRole.OPERATOR),
  validateBody(opsCtrl.whatIfSimulationSchema),
  opsCtrl.runWhatIfSimulation
);
apiRouter.get("/simulations/:id", requireAuth, opsCtrl.getSimulationById);

// --- Federated Learning ---
apiRouter.get("/federated/baseline", requireAuth, opsCtrl.getFederatedBaseline);
apiRouter.get("/federated/experiments", requireAuth, opsCtrl.listFederatedExperiments);
apiRouter.post(
  "/federated/experiments",
  requireAuth,
  requireRole(UserRole.ADMIN, UserRole.ENGINEER),
  validateBody(opsCtrl.federatedRunSchema),
  opsCtrl.createFederatedExperiment
);
apiRouter.get("/federated/experiments/:id", requireAuth, opsCtrl.getFederatedExperimentById);
apiRouter.get(
  "/federated/experiments/:id/metrics",
  requireAuth,
  opsCtrl.getFederatedExperimentMetrics
);

// --- Gemini AI ---
apiRouter.get("/ai/agents", requireAuth, aiCtrl.listAgents);
apiRouter.get("/ai/investigations", requireAuth, aiCtrl.listAiInvestigations);
apiRouter.post("/ai/chat", requireAuth, validateBody(aiCtrl.aiChatSchema), aiCtrl.aiChat);
apiRouter.post(
  "/ai/investigate",
  requireAuth,
  validateBody(aiCtrl.aiChatSchema),
  aiCtrl.aiInvestigate
);
apiRouter.post("/ai/scenario", requireAuth, validateBody(aiCtrl.aiScenarioSchema), aiCtrl.aiScenario);
apiRouter.post("/ai/report", requireAuth, validateBody(aiCtrl.aiChatSchema), aiCtrl.aiReport);
apiRouter.post(
  "/ai/explain-shap",
  requireAuth,
  validateBody(aiCtrl.aiExplainShapSchema),
  aiCtrl.aiExplainShap
);
apiRouter.post(
  "/ai/inspect-image",
  requireAuth,
  requireRole(UserRole.ADMIN, UserRole.ENGINEER, UserRole.OPERATOR),
  inspectionImageUpload.single("image"),
  aiCtrl.inspectTurbineImage
);
apiRouter.get("/ai/inspections", requireAuth, aiCtrl.listInspectionImages);
apiRouter.patch(
  "/ai/inspections/:id/review",
  requireAuth,
  requireRole(UserRole.ADMIN, UserRole.ENGINEER, UserRole.OPERATOR),
  validateBody(aiCtrl.inspectReviewSchema),
  aiCtrl.reviewInspectionImage
);

// --- Maintenance ---
apiRouter.get("/maintenance/priorities", requireAuth, opsCtrl.getMaintenancePriorities);
apiRouter.post(
  "/maintenance/investigations",
  requireAuth,
  requireRole(UserRole.ADMIN, UserRole.ENGINEER, UserRole.OPERATOR),
  validateBody(opsCtrl.maintenanceLogSchema),
  opsCtrl.createMaintenanceInvestigation
);
apiRouter.get("/maintenance/history", requireAuth, opsCtrl.getMaintenanceHistory);

export { apiRouter };
