import { Router } from "express";

import bookingRoutes from "./booking/booking.routes.js";
import healthRoutes from "./health.routes.js";
import paymentRoutes from "./payment/payment.routes.js";
import serviceRoutes from "./service/service.routes.js";

const router = Router();

router.use(healthRoutes);
router.use("/service", serviceRoutes);
router.use("/bookings", bookingRoutes);
router.use("/payments", paymentRoutes);

export default router;
