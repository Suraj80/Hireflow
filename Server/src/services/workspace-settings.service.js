const WorkspaceSetting = require("../models/WorkspaceSetting");
const { buildCalendarIntegrationStatus } = require("./calendar.service");

const DEFAULT_WORKSPACE_SETTINGS = {
  workspaceName: "HireFlow Workspace",
  companyName: "HireFlow Labs",
  defaultPipelineDisplay: "Applied -> Screening -> Interview -> Offer -> Hired",
  defaultTimezone: "Asia/Kolkata",
  defaultCurrency: "USD",
  officeHours: {
    start: "09:00",
    end: "18:00",
  },
  officeWeek: ["monday", "tuesday", "wednesday", "thursday", "friday"],
  brandingLogo: "",
  notifications: {
    email: true,
    inApp: true,
    newApplications: true,
    interviewReminders: true,
    stageChanges: true,
    dailyDigest: false,
  },
  integrations: {
    calendar: {
      provider: "none",
      enabled: false,
      organizerEmail: "",
    },
  },
};

const resumeFormatMimeTypes = {
  PDF: "application/pdf",
  DOCX: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

const supportedResumeFormats = ["PDF", "DOCX"];
const DEFAULT_RESUME_FILE_SIZE_MB = 5;
const DEFAULT_ALLOWED_RESUME_FORMATS = ["PDF", "DOCX"];

const PASSWORD_MIN_LENGTH = 6;

const sanitizeResumeFormats = (formats) => {
  const filtered = Array.from(new Set((formats || []).filter((format) => supportedResumeFormats.includes(format))));
  return filtered.length ? filtered : [...supportedResumeFormats];
};

const normalizeWorkspaceSettingsResponse = (settings) => ({
  workspaceName: settings.workspaceName,
  companyName: settings.companyName,
  defaultPipelineDisplay: settings.defaultPipelineDisplay,
  defaultTimezone: settings.defaultTimezone,
  defaultCurrency: settings.defaultCurrency,
  officeHours: {
    start: settings.officeHours?.start || "09:00",
    end: settings.officeHours?.end || "18:00",
  },
  officeWeek:
    settings.officeWeek?.length
      ? settings.officeWeek
      : ["monday", "tuesday", "wednesday", "thursday", "friday"],
  brandingLogo: settings.brandingLogo || "",
  notifications: {
    email: settings.notifications?.email ?? true,
    inApp: settings.notifications?.inApp ?? true,
    newApplications: settings.notifications?.newApplications ?? true,
    interviewReminders: settings.notifications?.interviewReminders ?? true,
    stageChanges: settings.notifications?.stageChanges ?? true,
    dailyDigest: settings.notifications?.dailyDigest ?? false,
  },
  integrations: {
    calendar: {
      provider: settings.integrations?.calendar?.provider || "none",
      enabled: settings.integrations?.calendar?.enabled ?? false,
      organizerEmail: settings.integrations?.calendar?.organizerEmail || "",
    },
  },
  updatedAt: settings.updatedAt || null,
});

const ensureWorkspaceSettings = async () => {
  let settings = await WorkspaceSetting.findOne();

  if (!settings) {
    settings = await WorkspaceSetting.create(DEFAULT_WORKSPACE_SETTINGS);
  }

  return settings;
};

const getWorkspaceSettings = async () => normalizeWorkspaceSettingsResponse(await ensureWorkspaceSettings());

const validatePasswordAgainstPolicy = (password) => {
  const normalizedPassword = String(password || "");

  if (!normalizedPassword || normalizedPassword.length < PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${PASSWORD_MIN_LENGTH} characters`;
  }

  return null;
};

const getResumeUploadPolicy = async () => {
  const allowedFormats = sanitizeResumeFormats(DEFAULT_ALLOWED_RESUME_FORMATS);
  const allowedMimeTypes = allowedFormats.map((format) => resumeFormatMimeTypes[format]).filter(Boolean);

  return {
    allowedFormats,
    allowedMimeTypes,
    maxSizeMb: DEFAULT_RESUME_FILE_SIZE_MB,
    maxSizeBytes: DEFAULT_RESUME_FILE_SIZE_MB * 1024 * 1024,
  };
};

const validateResumeUpload = (file, policy) => {
  if (!file) {
    return "Resume file is required";
  }

  if (file.size > policy.maxSizeBytes) {
    return `Resume must be smaller than ${policy.maxSizeMb}MB`;
  }

  if (!policy.allowedMimeTypes.includes(file.mimetype)) {
    return `Resume must be ${policy.allowedFormats.join(", ")}`;
  }

  return null;
};

const buildCalendarStatus = (settings) => {
  return buildCalendarIntegrationStatus(settings.integrations.calendar);
};

const buildIntegrationStatuses = async () => {
  const settings = await getWorkspaceSettings();

  return {
    calendar: buildCalendarStatus(settings),
  };
};

module.exports = {
  DEFAULT_WORKSPACE_SETTINGS,
  buildIntegrationStatuses,
  ensureWorkspaceSettings,
  getResumeUploadPolicy,
  getWorkspaceSettings,
  normalizeWorkspaceSettingsResponse,
  validatePasswordAgainstPolicy,
  validateResumeUpload,
};
