import { Router } from "express";
import * as energyCtrl from "../controllers/energy.controller.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { UserRole } from "../types/sourceTypes.js";

const energyRouter = Router();

energyRouter.get("/current", requireAuth, energyCtrl.getElexonCurrent);
energyRouter.get("/history", requireAuth, energyCtrl.getElexonHistory);
energyRouter.get("/wind", requireAuth, energyCtrl.getElexonWind);
energyRouter.get("/status", requireAuth, energyCtrl.getElexonStatus);
energyRouter.get("/fuel-comparison", requireAuth, energyCtrl.getElexonFuelComparison);
energyRouter.post(
  "/sync",
  requireAuth,
  requireRole(UserRole.ADMIN, UserRole.ENGINEER, UserRole.OPERATOR),
  energyCtrl.triggerElexonSync
);

export { energyRouter };
