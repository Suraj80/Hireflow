const fs = require("fs");
const path = require("path");

const LOG_DIRECTORY = path.join(__dirname, "..", "..", "logs");
const API_LOG_FILE = path.join(LOG_DIRECTORY, "api.log");

const SENSITIVE_KEYS = new Set([
  "password",
  "currentpassword",
  "newpassword",
  "confirmpassword",
  "refreshtoken",
  "accesstoken",
  "token",
  "authorization",
  "cookie",
  "client_secret",
  "clientsecret",
]);

const ensureLogDirectory = () => {
  fs.mkdirSync(LOG_DIRECTORY, { recursive: true });
};

const sanitizeValue = (value, depth = 0) => {
  if (depth > 6) {
    return "[truncated]";
  }

  if (Array.isArray(value)) {
    return value.map((entry) => sanitizeValue(entry, depth + 1));
  }

  if (!value || typeof value !== "object") {
    return value;
  }

  return Object.entries(value).reduce((accumulator, [key, nestedValue]) => {
    if (SENSITIVE_KEYS.has(String(key).toLowerCase())) {
      accumulator[key] = "[redacted]";
      return accumulator;
    }

    accumulator[key] = sanitizeValue(nestedValue, depth + 1);
    return accumulator;
  }, {});
};

const appendLogLine = (entry) => {
  try {
    ensureLogDirectory();
    fs.appendFileSync(API_LOG_FILE, `${JSON.stringify(entry)}\n`, "utf8");
  } catch (error) {
    console.error("[api-logger] failed to write log file", error.message);
  }
};

const initApiLog = () => {
  appendLogLine({
    timestamp: new Date().toISOString(),
    level: "info",
    type: "server_start",
    message: "HireFlow API logging enabled",
    logFile: API_LOG_FILE,
  });
  return API_LOG_FILE;
};

const logApiRequest = (payload) => {
  appendLogLine({
    timestamp: new Date().toISOString(),
    level: payload.statusCode >= 500 ? "error" : payload.statusCode >= 400 ? "warn" : "info",
    ...payload,
  });
};

const logApiException = (payload) => {
  appendLogLine({
    timestamp: new Date().toISOString(),
    level: "error",
    type: "exception",
    ...payload,
  });
};

module.exports = {
  API_LOG_FILE,
  initApiLog,
  logApiException,
  logApiRequest,
  sanitizeValue,
};