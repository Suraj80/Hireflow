const test = require("node:test");
const assert = require("node:assert/strict");

const { normalizeMultipartBody } = require("../src/utils/multipart");
const { publicCandidateApplicationSchema } = require("../src/validation/candidate.validation");

test("normalizeMultipartBody flattens multer string fields", () => {
  const body = normalizeMultipartBody({
    firstName: "Jane",
    currentCompany: ["Acme Corp"],
    currentRole: "Engineer",
  });

  assert.equal(body.currentCompany, "Acme Corp");
  assert.equal(body.currentRole, "Engineer");
});

test("publicCandidateApplicationSchema keeps current role and company", () => {
  const parsed = publicCandidateApplicationSchema.safeParse({
    firstName: "Jane",
    lastName: "Doe",
    email: "jane@example.com",
    currentCompany: "Acme Corp",
    currentRole: "Senior Engineer",
  });

  assert.equal(parsed.success, true);
  assert.equal(parsed.data.currentCompany, "Acme Corp");
  assert.equal(parsed.data.currentRole, "Senior Engineer");
});