const express = require("express");
const { getIntegrationStatuses, getSettings, updateSettings } = require("../controllers/settings.controller");
const { protect, requireRole } = require("../middleware/auth.middleware");

const router = express.Router();

router.get("/", protect, getSettings);
router.patch("/", protect, requireRole("admin"), updateSettings);
router.get("/integrations/status", protect, requireRole("admin"), getIntegrationStatuses);

module.exports = router;
