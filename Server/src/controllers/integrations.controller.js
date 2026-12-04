const {
  buildAuthorizeUrl,
  disconnectGoogleCalendar,
  getClientAppUrl,
  getGoogleCalendarConnectionForUser,
  handleOAuthCallback,
} = require("../services/google-calendar-oauth.service");

const startGoogleCalendarConnect = async (req, res) => {
  try {
    if (!["admin", "recruiter"].includes(req.user.role)) {
      return res.status(403).json({ message: "Only recruiters and admins can connect Google Calendar" });
    }

    const authorizeUrl = buildAuthorizeUrl(req.user.id);
    return res.status(200).json({ authorizeUrl });
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
};

const googleCalendarOAuthCallback = async (req, res) => {
  const redirectBase = `${getClientAppUrl()}/profile`;

  try {
    const { code, state, error } = req.query;

    if (error) {
      return res.redirect(`${redirectBase}?googleCalendar=error&message=${encodeURIComponent(String(error))}`);
    }

    if (!code || !state) {
      return res.redirect(`${redirectBase}?googleCalendar=error&message=missing_oauth_parameters`);
    }

    await handleOAuthCallback({
      code: String(code),
      state: String(state),
    });

    return res.redirect(`${redirectBase}?googleCalendar=connected`);
  } catch (callbackError) {
    return res.redirect(
      `${redirectBase}?googleCalendar=error&message=${encodeURIComponent(callbackError.message || "oauth_failed")}`
    );
  }
};

const getGoogleCalendarStatus = async (req, res) => {
  try {
    const status = await getGoogleCalendarConnectionForUser(req.user.id);
    if (!status) {
      return res.status(404).json({ message: "User not found" });
    }

    return res.status(200).json(status);
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const disconnectGoogleCalendarConnection = async (req, res) => {
  try {
    if (!["admin", "recruiter"].includes(req.user.role)) {
      return res.status(403).json({ message: "Only recruiters and admins can disconnect Google Calendar" });
    }

    await disconnectGoogleCalendar(req.user.id);
    return res.status(200).json({ message: "Google Calendar disconnected" });
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
};

module.exports = {
  disconnectGoogleCalendarConnection,
  getGoogleCalendarStatus,
  googleCalendarOAuthCallback,
  startGoogleCalendarConnect,
};