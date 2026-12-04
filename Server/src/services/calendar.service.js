const https = require("https");
const Job = require("../models/Job");
const WorkspaceSetting = require("../models/WorkspaceSetting");
const { loadUserCalendarCredentials } = require("./google-calendar-oauth.service");

const GOOGLE_TOKEN_HOST = "oauth2.googleapis.com";
const GOOGLE_TOKEN_PATH = "/token";
const GOOGLE_API_HOST = "www.googleapis.com";

const CALENDAR_STATUS_MODES = {
  ACTIVE: "active",
  DISABLED: "disabled",
  NEEDS_CONFIG: "needs-config",
  NEEDS_CREDENTIALS: "needs-credentials",
};

const getGoogleCalendarConfig = () => ({
  clientId: String(process.env.GOOGLE_CALENDAR_CLIENT_ID || "").trim(),
  clientSecret: String(process.env.GOOGLE_CALENDAR_CLIENT_SECRET || "").trim(),
  refreshToken: String(process.env.GOOGLE_CALENDAR_REFRESH_TOKEN || "").trim(),
  calendarId: String(process.env.GOOGLE_CALENDAR_ID || "").trim(),
});

const getCalendarProviderConfig = (provider) => {
  if (provider === "google") {
    return getGoogleCalendarConfig();
  }

  return {};
};

const requestJson = async ({ hostname, path, method = "GET", headers = {} }, body = null) => {
  const payload = body
    ? typeof body === "string"
      ? body
      : JSON.stringify(body)
    : null;

  return new Promise((resolve, reject) => {
    const request = https.request(
      {
        hostname,
        path,
        method,
        headers: {
          accept: "application/json",
          ...(payload ? { "content-length": Buffer.byteLength(payload) } : {}),
          ...headers,
        },
      },
      (response) => {
        let raw = "";

        response.on("data", (chunk) => {
          raw += chunk;
        });

        response.on("end", () => {
          let parsed = null;

          if (raw) {
            try {
              parsed = JSON.parse(raw);
            } catch (_error) {
              parsed = null;
            }
          }

          const result = {
            statusCode: response.statusCode || 0,
            headers: response.headers,
            raw,
            data: parsed,
          };

          if (result.statusCode >= 200 && result.statusCode < 300) {
            resolve(result);
            return;
          }

          const errorMessage =
            parsed?.error_description ||
            parsed?.error?.message ||
            parsed?.message ||
            raw ||
            `Calendar request failed with status ${result.statusCode}`;

          const error = new Error(errorMessage);
          error.statusCode = result.statusCode;
          error.response = result;
          reject(error);
        });
      }
    );

    request.on("error", reject);

    if (payload) {
      request.write(payload);
    }

    request.end();
  });
};

const toCalendarSettings = (settings) => {
  const provider = settings?.provider === "google" ? "google" : "none";

  return {
    provider,
    enabled: settings?.enabled ?? false,
    organizerEmail: settings?.organizerEmail || "",
  };
};

const buildProviderStatus = (provider, settings) => {
  const calendarSettings = toCalendarSettings({ ...settings, provider });
  const enabled = calendarSettings.enabled;
  const organizerEmail = calendarSettings.organizerEmail;

  if (!enabled || calendarSettings.provider === "none") {
    return {
      provider: "none",
      enabled: false,
      configured: true,
      ready: false,
      mode: CALENDAR_STATUS_MODES.DISABLED,
      organizerEmail,
      message: "Calendar sync is turned off for this workspace.",
    };
  }

  const config = getGoogleCalendarConfig();
  const hasOAuthApp = Boolean(config.clientId && config.clientSecret);
  const hasWorkspaceToken = Boolean(config.refreshToken && organizerEmail);

  return {
    provider: "google",
    enabled: true,
    configured: hasOAuthApp,
    ready: hasOAuthApp,
    mode: hasOAuthApp ? CALENDAR_STATUS_MODES.ACTIVE : CALENDAR_STATUS_MODES.NEEDS_CREDENTIALS,
    organizerEmail,
    message: hasOAuthApp
      ? hasWorkspaceToken
        ? "Google Calendar OAuth is ready. Interviews sync to each job hiring manager's connected calendar; workspace calendar is fallback."
        : "Google Calendar OAuth is ready. Each hiring manager should connect Google Calendar from Profile. Workspace refresh token is optional fallback."
      : "Add GOOGLE_CALENDAR_CLIENT_ID and GOOGLE_CALENDAR_CLIENT_SECRET on the server.",
  };
};

const buildCalendarIntegrationStatus = (settings) =>
  buildProviderStatus(settings?.provider || "none", settings);

const getWorkspaceCalendarStatus = async () => {
  const settings = await WorkspaceSetting.findOne().select("integrations.calendar");
  return buildCalendarIntegrationStatus(settings?.integrations?.calendar);
};

const getInterviewEnd = (interview) =>
  new Date(new Date(interview.scheduledAt).getTime() + Number(interview.duration || 0) * 60 * 1000);

const buildInterviewDescription = ({ interview, candidate, job, panelUsers = [], companyName = "HireFlow" }) => {
  const panelNames = panelUsers.map((user) => user?.name).filter(Boolean);

  return [
    `${companyName} interview scheduled from HireFlow.`,
    `Candidate: ${candidate?.name || "Candidate"}`,
    `Role: ${job?.title || interview.round || "Interview"}`,
    `Round: ${interview.round || "Interview"}`,
    `Type: ${interview.type || "Interview"}`,
    `Timezone: ${interview.timezone || "UTC"}`,
    interview.location ? `Location: ${interview.location}` : "",
    interview.meetLink ? `Meeting link: ${interview.meetLink}` : "",
    panelNames.length ? `Panel: ${panelNames.join(", ")}` : "",
    interview.agenda ? `Agenda: ${interview.agenda}` : "",
    interview.notes ? `Notes: ${interview.notes}` : "",
  ]
    .filter(Boolean)
    .join("\n");
};

const buildAttendees = ({ candidate, panelUsers = [] }) => {
  const unique = new Map();

  [candidate, ...panelUsers].forEach((person) => {
    const email = String(person?.email || "").trim().toLowerCase();
    if (!email || unique.has(email)) {
      return;
    }

    unique.set(email, {
      email,
      name: person?.name || "",
    });
  });

  return Array.from(unique.values());
};

const getGoogleAccessToken = async (credentials) => {
  const body = new URLSearchParams({
    client_id: credentials.clientId,
    client_secret: credentials.clientSecret,
    refresh_token: credentials.refreshToken,
    grant_type: "refresh_token",
  }).toString();

  const response = await requestJson(
    {
      hostname: GOOGLE_TOKEN_HOST,
      path: GOOGLE_TOKEN_PATH,
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
      },
    },
    body
  );

  return response.data?.access_token || "";
};

const resolveWorkspaceCalendarCredentials = (organizerEmail) => {
  const config = getGoogleCalendarConfig();
  if (!config.clientId || !config.clientSecret || !config.refreshToken) {
    return null;
  }

  return {
    source: "workspace",
    userId: null,
    refreshToken: config.refreshToken,
    clientId: config.clientId,
    clientSecret: config.clientSecret,
    calendarId: config.calendarId || organizerEmail || "primary",
    organizerEmail: organizerEmail || "",
  };
};

const resolveCalendarCredentialsForInterview = async ({ job, interview, organizerEmail }) => {
  let jobDocument = job;

  if (!jobDocument && interview?.jobId) {
    jobDocument = await Job.findById(interview.jobId).select("hiringManagerId title");
  }

  const hiringManagerId = jobDocument?.hiringManagerId?.toString?.() || jobDocument?.hiringManagerId || "";

  if (hiringManagerId) {
    const userCredentials = await loadUserCalendarCredentials(hiringManagerId);
    if (userCredentials) {
      return userCredentials;
    }
  }

  return resolveWorkspaceCalendarCredentials(organizerEmail);
};

const loadCalendarCredentialsForInterview = async (interview) => {
  const managedByUserId = interview?.calendarSync?.managedByUserId;
  if (managedByUserId) {
    const userCredentials = await loadUserCalendarCredentials(managedByUserId);
    if (userCredentials) {
      return userCredentials;
    }
  }

  const workspaceSettings = await WorkspaceSetting.findOne().select("integrations.calendar");
  const calendarSettings = toCalendarSettings(workspaceSettings?.integrations?.calendar);
  return resolveCalendarCredentialsForInterview({
    interview,
    organizerEmail: calendarSettings.organizerEmail,
  });
};

const upsertGoogleEvent = async ({
  interview,
  candidate,
  job,
  panelUsers,
  companyName,
  notifyAttendees,
  credentials,
}) => {
  const accessToken = await getGoogleAccessToken(credentials);
  const calendarId = credentials.calendarId || credentials.organizerEmail || "primary";
  const attendees = buildAttendees({ candidate, panelUsers });
  const end = getInterviewEnd(interview);
  const payload = {
    summary: `${candidate?.name || "Candidate"} - ${interview.round} Interview`,
    description: buildInterviewDescription({ interview, candidate, job, panelUsers, companyName }),
    location: interview.location || interview.meetLink || "",
    start: {
      dateTime: new Date(interview.scheduledAt).toISOString(),
      timeZone: interview.timezone || "UTC",
    },
    end: {
      dateTime: end.toISOString(),
      timeZone: interview.timezone || "UTC",
    },
    attendees,
  };

  const eventId = interview.calendarSync?.provider === "google" ? interview.calendarSync?.eventId : "";
  const pathBase = `/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`;
  const path = eventId ? `${pathBase}/${encodeURIComponent(eventId)}` : pathBase;
  const method = eventId ? "PUT" : "POST";
  const sendUpdates = notifyAttendees ? "all" : "none";
  const response = await requestJson(
    {
      hostname: GOOGLE_API_HOST,
      path: `${path}?sendUpdates=${sendUpdates}`,
      method,
      headers: {
        authorization: `Bearer ${accessToken}`,
        "content-type": "application/json",
      },
    },
    payload
  );

  return {
    provider: "google",
    calendarId,
    eventId: response.data?.id || eventId,
    eventUrl: response.data?.htmlLink || "",
  };
};

const deleteGoogleEvent = async ({ eventId, calendarId, notifyAttendees, credentials }) => {
  if (!eventId || !credentials) {
    return;
  }

  const accessToken = await getGoogleAccessToken(credentials);
  await requestJson({
    hostname: GOOGLE_API_HOST,
    path: `/calendar/v3/calendars/${encodeURIComponent(calendarId || "primary")}/events/${encodeURIComponent(eventId)}?sendUpdates=${
      notifyAttendees ? "all" : "none"
    }`,
    method: "DELETE",
    headers: {
      authorization: `Bearer ${accessToken}`,
    },
  });
};

const markCalendarSyncState = async (interview, updates) => {
  interview.calendarSync = {
    provider: "none",
    eventId: "",
    calendarId: "",
    eventUrl: "",
    status: "disabled",
    lastSyncedAt: null,
    lastError: "",
    ...(interview.calendarSync?.toObject ? interview.calendarSync.toObject() : interview.calendarSync || {}),
    ...updates,
  };

  await interview.save();
};

const deleteSyncedEventForStoredProvider = async (interview, notifyAttendees = false) => {
  const syncState = interview.calendarSync?.toObject ? interview.calendarSync.toObject() : interview.calendarSync || {};

  if (!syncState.eventId || !syncState.provider || syncState.provider === "none") {
    return;
  }

  if (syncState.provider !== "google") {
    return;
  }

  const credentials = await loadCalendarCredentialsForInterview(interview);
  if (!credentials) {
    return;
  }

  await deleteGoogleEvent({
    eventId: syncState.eventId,
    calendarId: syncState.calendarId,
    notifyAttendees,
    credentials,
  });
};

const removeInterviewCalendarEvent = async ({ interview, notifyAttendees = Boolean(interview.sendInvite) } = {}) => {
  if (!interview) {
    return { skipped: true, reason: "missing-interview" };
  }

  if (!interview.calendarSync?.eventId) {
    await markCalendarSyncState(interview, {
      provider: interview.calendarSync?.provider || "none",
      status: "deleted",
      lastError: "",
      lastSyncedAt: new Date(),
    });
    return { skipped: true, reason: "no-event" };
  }

  try {
    await deleteSyncedEventForStoredProvider(interview, notifyAttendees);
    await markCalendarSyncState(interview, {
      provider: interview.calendarSync?.provider || "none",
      eventId: "",
      eventUrl: "",
      status: "deleted",
      lastError: "",
      lastSyncedAt: new Date(),
    });
    return { removed: true };
  } catch (error) {
    await markCalendarSyncState(interview, {
      status: "error",
      lastError: error.message,
      lastSyncedAt: new Date(),
    });
    console.error("[calendar] remove sync failed", error);
    return { removed: false, error: error.message };
  }
};

const syncInterviewCalendarEvent = async ({
  interview,
  candidate = null,
  job = null,
  panelUsers = [],
  notifyAttendees = Boolean(interview?.sendInvite),
} = {}) => {
  if (!interview) {
    return { skipped: true, reason: "missing-interview" };
  }

  const workspaceSettings = await WorkspaceSetting.findOne().select("integrations.calendar companyName");
  const calendarSettings = toCalendarSettings(workspaceSettings?.integrations?.calendar);
  const status = buildCalendarIntegrationStatus(calendarSettings);
  const hasProviderChanged =
    Boolean(interview.calendarSync?.eventId) &&
    Boolean(interview.calendarSync?.provider) &&
    interview.calendarSync.provider !== "none" &&
    interview.calendarSync.provider !== status.provider;

  if (interview.deletedAt || interview.status === "Cancelled") {
    return removeInterviewCalendarEvent({ interview, notifyAttendees });
  }

  if (!status.enabled || status.provider === "none") {
    await markCalendarSyncState(interview, {
      provider: "none",
      status: "disabled",
      lastError: "",
    });
    return { skipped: true, reason: "calendar-disabled" };
  }

  if (!status.ready) {
    await markCalendarSyncState(interview, {
      provider: status.provider,
      status: "error",
      lastError: status.message,
    });
    return { skipped: true, reason: "calendar-not-ready", message: status.message };
  }

  const credentials = await resolveCalendarCredentialsForInterview({
    job,
    interview,
    organizerEmail: calendarSettings.organizerEmail,
  });

  if (!credentials) {
    const hiringManagerId = job?.hiringManagerId?.toString?.() || job?.hiringManagerId || "";
    const message = hiringManagerId
      ? "The job hiring manager has not connected Google Calendar, and no workspace fallback calendar is configured."
      : "No hiring manager calendar or workspace fallback calendar is configured.";

    await markCalendarSyncState(interview, {
      provider: status.provider,
      status: "error",
      lastError: message,
    });
    return { skipped: true, reason: "calendar-not-ready", message };
  }

  try {
    if (hasProviderChanged) {
      await deleteSyncedEventForStoredProvider(interview, false);
    }

    await markCalendarSyncState(interview, {
      provider: status.provider,
      eventId: hasProviderChanged ? "" : interview.calendarSync?.eventId || "",
      calendarId: hasProviderChanged ? "" : interview.calendarSync?.calendarId || "",
      eventUrl: hasProviderChanged ? "" : interview.calendarSync?.eventUrl || "",
      managedByUserId: credentials.userId || null,
      status: "pending",
      lastError: "",
    });

    const syncResult = await upsertGoogleEvent({
      interview,
      candidate,
      job,
      panelUsers,
      companyName: workspaceSettings?.companyName || "HireFlow",
      notifyAttendees,
      credentials,
    });

    await markCalendarSyncState(interview, {
      provider: syncResult.provider,
      eventId: syncResult.eventId,
      calendarId: syncResult.calendarId,
      eventUrl: syncResult.eventUrl,
      managedByUserId: credentials.userId || null,
      status: "synced",
      lastError: "",
      lastSyncedAt: new Date(),
    });

    return { synced: true, provider: syncResult.provider, eventId: syncResult.eventId };
  } catch (error) {
    await markCalendarSyncState(interview, {
      provider: status.provider,
      status: "error",
      lastError: error.message,
      lastSyncedAt: new Date(),
    });
    console.error("[calendar] sync failed", error);
    return { synced: false, error: error.message };
  }
};

module.exports = {
  buildCalendarIntegrationStatus,
  getCalendarProviderConfig,
  getWorkspaceCalendarStatus,
  removeInterviewCalendarEvent,
  syncInterviewCalendarEvent,
};