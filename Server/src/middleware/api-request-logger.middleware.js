const { logApiRequest, sanitizeValue } = require("../utils/api-logger");

const shouldSkipRequest = (req) => {
  if (req.method === "OPTIONS") {
    return true;
  }

  if (req.method === "GET" && req.path === "/") {
    return true;
  }

  return false;
};

const apiRequestLogger = (req, res, next) => {
  if (shouldSkipRequest(req)) {
    return next();
  }

  const startedAt = Date.now();
  let responsePayload = null;

  const originalJson = res.json.bind(res);
  res.json = (body) => {
    responsePayload = body;
    return originalJson(body);
  };

  res.on("finish", () => {
    const statusCode = res.statusCode;
    const durationMs = Date.now() - startedAt;
    const entry = {
      requestId: req.requestId || "",
      method: req.method,
      path: req.originalUrl || req.url,
      statusCode,
      durationMs,
      userId: req.user?.id || req.user?._id?.toString?.() || "",
      userRole: req.user?.role || "",
    };

    if (statusCode >= 400 && responsePayload) {
      entry.response = sanitizeValue(responsePayload);
    }

    logApiRequest(entry);
  });

  next();
};

module.exports = apiRequestLogger;