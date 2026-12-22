import { Router } from "express";

import {
  approvedService,
  createService,
  deleteService,
  getPublicService,
  getServices,
  getServicesByTechnician,
  updateService,
} from "../../controllers/service.controller.js";
import {
  requireAuth,
  requireRole,
} from "../../middleware/auth.middleware.js";

const router = Router();

router.get("/", requireAuth, requireRole("admin"), getServices);
router.get("/approved", approvedService);
router.get("/public/:id", getPublicService);
router.get(
  "/:email",
  requireAuth,
  requireRole("admin", "technician"),
  getServicesByTechnician
);
router.post("/", requireAuth, requireRole("technician"), createService);
router.patch(
  "/:id",
  requireAuth,
  requireRole("admin", "technician"),
  updateService
);
router.delete(
  "/:id",
  requireAuth,
  requireRole("admin", "technician"),
  deleteService
);

export default router;
