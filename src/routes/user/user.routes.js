import { Router } from "express";

import {
  getUserLookup,
  getUsers,
  updateUserRole,
} from "../../controllers/user.controller.js";
import {
  requireAuth,
  requireRole,
} from "../../middleware/auth.middleware.js";

const router = Router();

router.get("/", requireAuth, requireRole("admin"), getUsers);
// Safe projection used by public service pages and the profile page.
router.get("/lookup", getUserLookup);
router.patch(
  "/:id/role",
  requireAuth,
  requireRole("admin"),
  updateUserRole
);

export default router;
