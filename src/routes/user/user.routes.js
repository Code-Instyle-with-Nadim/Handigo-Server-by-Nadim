import { Router } from "express";

import {
  getUserLookup,
  getUsers,
  updateUserRole,
} from "../../controllers/user.controller.js";

const router = Router();

router.get("/", getUsers);
router.get("/lookup", getUserLookup);
router.patch("/:id/role", updateUserRole);

export default router;
