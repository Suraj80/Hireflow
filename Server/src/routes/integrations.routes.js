const express = require("express");
const {
  disconnectGoogleCalendarConnection,
  getGoogleCalendarStatus,
  googleCalendarOAuthCallback,
  startGoogleCalendarConnect,
} = require("../controllers/integrations.controller");
const { protect, requireRole } = require("../middleware/auth.middleware");

const router = express.Router();

router.get("/google-calendar/callback", googleCalendarOAuthCallback);
router.get("/google-calendar/status", protect, requireRole("admin", "recruiter"), getGoogleCalendarStatus);
router.post("/google-calendar/connect", protect, requireRole("admin", "recruiter"), startGoogleCalendarConnect);
router.delete(
  "/google-calendar",
  protect,
  requireRole("admin", "recruiter"),
  disconnectGoogleCalendarConnection
);

module.exports = router;