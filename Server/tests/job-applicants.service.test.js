const test = require("node:test");
const assert = require("node:assert/strict");

const {
  applicantLimitMessage,
  hasApplicantLimit,
  isApplicantLimitReached,
} = require("../src/services/job-applicants.service");

test("hasApplicantLimit and isApplicantLimitReached respect configured caps", () => {
  const job = { maxApplicants: 3 };

  assert.equal(hasApplicantLimit(job), true);
  assert.equal(isApplicantLimitReached(job, 2), false);
  assert.equal(isApplicantLimitReached(job, 3), true);
  assert.equal(isApplicantLimitReached({ maxApplicants: null }, 100), false);
});

test("applicantLimitMessage includes the configured cap", () => {
  assert.match(applicantLimitMessage({ maxApplicants: 25 }), /25/);
});