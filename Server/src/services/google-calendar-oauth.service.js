const https = require("https");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { ACCESS_TOKEN_SECRET } = require("../utils/auth");

const GOOGLE_AUTH_HOST = "accounts.google.com";
const GOOGLE_TOKEN_HOST = "oauth2.googleapis.com";
const GOOGLE_API_HOST = "www.googleapis.com";
const OAUTH_SCOPES = [
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/userinfo.email",
];

const getOAuthAppConfig = () => ({
  clientId: String(process.env.GOOGLE_CALENDAR_CLIENT_ID || "").trim(),
  clientSecret: String(process.env.GOOGLE_CALENDAR_CLIENT_SECRET || "").trim(),
});

const getOAuthRedirectUri = () => {
  const explicit = String(process.env.GOOGLE_CALENDAR_REDIRECT_URI || "").trim();
  if (explicit) {
    return explicit;
  }

  const apiBase =
    String(process.env.PUBLIC_SERVER_URL || process.env.PUBLIC_API_BASE_URL || "").trim() ||
    "http://localhost:5000";

  return `${apiBase.replace(/\/+$/g, "")}/api/integrations/google-calendar/callback`;
};

const getClientAppUrl = () =>
  String(process.env.PUBLIC_CLIENT_URL || process.env.CLIENT_ORIGIN || "http://localhost:8080")
    .split(",")[0]
    .trim()
    .replace(/\/+$/g, "");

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
            data: parsed,
            raw,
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
            `Google OAuth request failed with status ${result.statusCode}`;

          const error = new Error(errorMessage);
          error.statusCode = result.statusCode;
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

const createOAuthStateToken = (userId) =>
  jwt.sign(
    {
      purpose: "google-calendar-connect",
      userId: String(userId),
    },
    ACCESS_TOKEN_SECRET,
    { expiresIn: "15m" }
  );

const verifyOAuthStateToken = (state) => {
  const decoded = jwt.verify(state, ACCESS_TOKEN_SECRET);
  if (decoded?.purpose !== "google-calendar-connect" || !decoded?.userId) {
    throw new Error("Invalid OAuth state");
  }

  return String(decoded.userId);
};

const buildAuthorizeUrl = (userId) => {
  const { clientId, clientSecret } = getOAuthAppConfig();
  if (!clientId || !clientSecret) {
    throw new Error("Google Calendar OAuth is not configured on the server");
  }

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getOAuthRedirectUri(),
    response_type: "code",
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    scope: OAUTH_SCOPES.join(" "),
    state: createOAuthStateToken(userId),
  });

  return `https://${GOOGLE_AUTH_HOST}/o/oauth2/v2/auth?${params.toString()}`;
};

const exchangeAuthorizationCode = async (code) => {
  const { clientId, clientSecret } = getOAuthAppConfig();
  const body = new URLSearchParams({
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: getOAuthRedirectUri(),
    grant_type: "authorization_code",
  }).toString();

  const response = await requestJson(
    {
      hostname: GOOGLE_TOKEN_HOST,
      path: "/token",
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
      },
    },
    body
  );

  return response.data;
};

const fetchGoogleEmail = async (accessToken) => {
  const response = await requestJson({
    hostname: GOOGLE_API_HOST,
    path: "/oauth2/v2/userinfo",
    method: "GET",
    headers: {
      authorization: `Bearer ${accessToken}`,
    },
  });

  return String(response.data?.email || "").trim().toLowerCase();
};

const handleOAuthCallback = async ({ code, state }) => {
  const userId = verifyOAuthStateToken(state);
  const tokenResponse = await exchangeAuthorizationCode(code);
  const refreshToken = String(tokenResponse?.refresh_token || "").trim();

  if (!refreshToken) {
    throw new Error("Google did not return a refresh token. Try reconnecting and accept calendar access.");
  }

  const accessToken = String(tokenResponse?.access_token || "").trim();
  let calendarEmail = "";

  if (accessToken) {
    try {
      calendarEmail = await fetchGoogleEmail(accessToken);
    } catch (_error) {
      calendarEmail = "";
    }
  }

  const user = await User.findById(userId).select("+googleCalendar.refreshToken email role");
  if (!user || user.isActive === false) {
    throw new Error("User not found");
  }

  if (!["admin", "recruiter"].includes(user.role)) {
    throw new Error("Only recruiters and admins can connect Google Calendar");
  }

  user.googleCalendar = {
    connected: true,
    calendarEmail: calendarEmail || user.email,
    calendarId: user.googleCalendar?.calendarId || "primary",
    refreshToken,
    connectedAt: new Date(),
  };

  await user.save();

  return {
    userId: user._id.toString(),
    calendarEmail: user.googleCalendar.calendarEmail,
  };
};

const disconnectGoogleCalendar = async (userId) => {
  const user = await User.findById(userId).select("+googleCalendar.refreshToken");
  if (!user) {
    throw new Error("User not found");
  }

  user.googleCalendar = {
    connected: false,
    calendarEmail: "",
    calendarId: "primary",
    refreshToken: "",
    connectedAt: null,
  };

  await user.save();
  return { disconnected: true };
};

const getGoogleCalendarConnectionForUser = async (userId) => {
  const user = await User.findById(userId).select("email googleCalendar role");
  if (!user) {
    return null;
  }

  const { clientId, clientSecret } = getOAuthAppConfig();

  return {
    canConnect: Boolean(clientId && clientSecret) && ["admin", "recruiter"].includes(user.role),
    connected: Boolean(user.googleCalendar?.connected),
    calendarEmail: user.googleCalendar?.calendarEmail || "",
    calendarId: user.googleCalendar?.calendarId || "primary",
    connectedAt: user.googleCalendar?.connectedAt || null,
    oauthConfigured: Boolean(clientId && clientSecret),
  };
};

const loadUserCalendarCredentials = async (userId) => {
  if (!userId) {
    return null;
  }

  const user = await User.findById(userId).select(
    "email +googleCalendar.refreshToken googleCalendar.connected googleCalendar.calendarEmail googleCalendar.calendarId"
  );
  if (!user?.googleCalendar?.connected || !user.googleCalendar.refreshToken) {
    return null;
  }

  const { clientId, clientSecret } = getOAuthAppConfig();
  if (!clientId || !clientSecret) {
    return null;
  }

  return {
    source: "user",
    userId: user._id.toString(),
    refreshToken: user.googleCalendar.refreshToken,
    clientId,
    clientSecret,
    calendarId: user.googleCalendar.calendarId || "primary",
    organizerEmail: user.googleCalendar.calendarEmail || user.email,
  };
};

module.exports = {
  buildAuthorizeUrl,
  disconnectGoogleCalendar,
  getClientAppUrl,
  getGoogleCalendarConnectionForUser,
  getOAuthAppConfig,
  getOAuthRedirectUri,
  handleOAuthCallback,
  loadUserCalendarCredentials,
};