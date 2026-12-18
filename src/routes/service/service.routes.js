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

const router = Router();

router.get("/", getServices);
router.get("/approved", approvedService);
router.get("/public/:id", getPublicService);
router.get("/:email", getServicesByTechnician);
router.post("/", createService);
router.patch("/:id", updateService);
router.delete("/:id", deleteService);

export default router;
