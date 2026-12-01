const test = require("node:test");
const assert = require("node:assert/strict");

const emailService = require("../src/services/email.service");

const ORIGINAL_ENV = { ...process.env };

const resetEnv = () => {
  process.env = { ...ORIGINAL_ENV };
};

test.afterEach(() => {
  resetEnv();
});

test("getEmailConfig reads Brevo env values", () => {
  process.env.BREVO_API_KEY = "test-api-key";
  process.env.BREVO_SENDER_EMAIL = "sender@example.com";
  process.env.BREVO_SENDER_NAME = "HireFlow QA";
  process.env.BREVO_REPLY_TO_EMAIL = "reply@example.com";
  process.env.BREVO_SANDBOX_MODE = "true";

  const config = emailService.getEmailConfig();

  assert.equal(config.apiKey, "test-api-key");
  assert.equal(config.senderEmail, "sender@example.com");
  assert.equal(config.senderName, "HireFlow QA");
  assert.equal(config.replyToEmail, "reply@example.com");
  assert.equal(config.sandboxMode, true);
});

test("sendTransactionalEmail skips cleanly when Brevo is not configured", async () => {
  delete process.env.BREVO_API_KEY;
  delete process.env.BREVO_SENDER_EMAIL;

  const result = await emailService.sendTransactionalEmail({
    to: [{ email: "candidate@example.com", name: "Candidate" }],
    subject: "Test",
    htmlContent: "<p>Hello</p>",
    textContent: "Hello",
  });

  assert.deepEqual(result, {
    skipped: true,
    reason: "email-not-configured",
  });
});
