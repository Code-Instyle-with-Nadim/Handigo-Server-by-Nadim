import { Router } from "express";

import {
  createService,
  deleteService,
  getServices,
  getServicesByTechnician,
  updateService,
} from "../../controllers/service.controller.js";

const router = Router();

router.get("/", getServices);
router.get("/:email", getServicesByTechnician);
router.post("/", createService);
router.patch("/:id", updateService);
router.delete("/:id", deleteService);

export default router;
