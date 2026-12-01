const { z } = require("zod");
const { createAuditLog } = require("../services/audit.service");
const {
  buildIntegrationStatuses,
  ensureWorkspaceSettings,
  normalizeWorkspaceSettingsResponse,
} = require("../services/workspace-settings.service");

const weekdayOptions = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];

const officeHourSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, "Time must be in HH:mm format");

const workspaceSettingsSchema = z.object({
  workspaceName: z.string().trim().min(2).max(120),
  companyName: z.string().trim().min(2).max(120),
  defaultPipelineDisplay: z.string().trim().min(2).max(200),
  defaultTimezone: z.string().trim().min(2).max(120),
  defaultCurrency: z.string().trim().min(3).max(5).transform((value) => value.toUpperCase()),
  officeHours: z
    .object({
      start: officeHourSchema,
      end: officeHourSchema,
    })
    .refine(({ start, end }) => start < end, {
      message: "Office end time must be after start time",
      path: ["end"],
    }),
  officeWeek: z
    .array(z.enum(weekdayOptions))
    .min(1, "Select at least one office day")
    .max(7)
    .transform((days) => Array.from(new Set(days))),
  brandingLogo: z.string().trim().max(2_000_000).optional().default(""),
  notifications: z.object({
    email: z.boolean().default(true),
    inApp: z.boolean().default(true),
    newApplications: z.boolean().default(true),
    interviewReminders: z.boolean().default(true),
    stageChanges: z.boolean().default(true),
    dailyDigest: z.boolean().default(false),
  }),
  integrations: z.object({
    calendar: z.object({
      provider: z.enum(["none", "google", "outlook"]).default("none"),
      enabled: z.boolean().default(false),
      organizerEmail: z.string().trim().email().or(z.literal("")).default(""),
    }),
  }),
});

const { buildValidationError } = require("../utils/api-response");

const getSettings = async (_req, res) => {
  try {
    const settings = await ensureWorkspaceSettings();
    return res.status(200).json(normalizeWorkspaceSettingsResponse(settings));
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const updateSettings = async (req, res) => {
  const parsedBody = workspaceSettingsSchema.safeParse(req.body);

  if (!parsedBody.success) {
    return res.status(400).json(buildValidationError(parsedBody.error.issues));
  }

  try {
    const settings = await ensureWorkspaceSettings();

    Object.assign(settings, parsedBody.data, {
      updatedBy: req.user.id,
    });

    await settings.save();

    await createAuditLog({
      req,
      action: "settings-updated",
      category: "settings",
      entity: {
        type: "settings",
        id: settings._id,
        label: settings.workspaceName,
      },
      description: `Updated workspace settings for ${settings.workspaceName}`,
      meta: {
        companyName: settings.companyName,
        timezone: settings.defaultTimezone,
        currency: settings.defaultCurrency,
        officeHours: settings.officeHours,
        officeWeek: settings.officeWeek,
        notifications: settings.notifications,
        integrations: settings.integrations,
      },
    });

    return res.status(200).json({
      message: "Workspace settings updated successfully",
      settings: normalizeWorkspaceSettingsResponse(settings),
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const getIntegrationStatuses = async (_req, res) => {
  try {
    return res.status(200).json(await buildIntegrationStatuses());
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

module.exports = {
  getIntegrationStatuses,
  getSettings,
  updateSettings,
};