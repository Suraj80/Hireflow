const mongoose = require("mongoose");
const Candidate = require("../models/Candidate");
const Job = require("../models/Job");
const { createAuditLog } = require("./audit.service");
const { notifyJobEvent } = require("./notification.service");

const toObjectId = (jobId) =>
  jobId instanceof mongoose.Types.ObjectId ? jobId : new mongoose.Types.ObjectId(jobId.toString());

const buildApplicantCountFilter = (jobId) => ({
  archived: false,
  status: { $ne: "Draft" },
  $or: [{ jobId: toObjectId(jobId) }, { appliedJob: toObjectId(jobId) }],
});

const countJobApplicants = async (jobId) => Candidate.countDocuments(buildApplicantCountFilter(jobId));

const hasApplicantLimit = (job) => typeof job?.maxApplicants === "number" && job.maxApplicants >= 1;

const isApplicantLimitReached = (job, applicantsCount) =>
  hasApplicantLimit(job) && applicantsCount >= job.maxApplicants;

const applicantLimitMessage = (job) =>
  `This job has reached the maximum of ${job.maxApplicants} applicants and is no longer accepting applications.`;

const assertJobAcceptsNewApplicant = async (job) => {
  const applicantsCount = await countJobApplicants(job._id);

  if (!isApplicantLimitReached(job, applicantsCount)) {
    return { allowed: true, applicantsCount };
  }

  return {
    allowed: false,
    applicantsCount,
    message: applicantLimitMessage(job),
  };
};

const closeJobIfApplicantLimitReached = async (job, req = null) => {
  if (!hasApplicantLimit(job) || job.status !== "open") {
    return false;
  }

  const applicantsCount = await countJobApplicants(job._id);

  if (applicantsCount < job.maxApplicants) {
    return false;
  }

  const now = new Date();
  const updateResult = await Job.updateOne(
    { _id: job._id, status: "open" },
    { $set: { status: "closed", updatedAt: now } }
  );

  if (!updateResult.modifiedCount) {
    return false;
  }

  await createAuditLog({
    req,
    actor: {
      id: null,
      name: "System",
      email: "",
      role: "system",
    },
    action: "auto_closed",
    category: "jobs",
    entity: {
      type: "job",
      id: job._id,
      label: job.title,
    },
    description: `Auto-closed job ${job.title} after reaching the applicant limit (${job.maxApplicants})`,
    meta: {
      status: "closed",
      reason: "applicant_limit_reached",
      maxApplicants: job.maxApplicants,
      applicantsCount,
    },
  });

  job.status = "closed";
  await notifyJobEvent({
    job,
    actorId: null,
    action: "applicant-cap-reached",
    meta: {
      reason: "applicant_limit_reached",
      maxApplicants: job.maxApplicants,
      applicantsCount,
    },
  });

  return true;
};

const listApplicantsCount = async (jobIds) => {
  if (!jobIds.length) {
    return {};
  }

  const objectIds = jobIds.map((id) => toObjectId(id));
  const counts = await Candidate.aggregate([
    {
      $match: {
        archived: false,
        status: { $ne: "Draft" },
        $or: [{ jobId: { $in: objectIds } }, { appliedJob: { $in: objectIds } }],
      },
    },
    {
      $project: {
        normalizedJobId: {
          $ifNull: ["$jobId", "$appliedJob"],
        },
      },
    },
    {
      $group: {
        _id: "$normalizedJobId",
        count: { $sum: 1 },
      },
    },
  ]);

  return counts.reduce((accumulator, item) => {
    accumulator[item._id.toString()] = item.count;
    return accumulator;
  }, {});
};

module.exports = {
  applicantLimitMessage,
  assertJobAcceptsNewApplicant,
  buildApplicantCountFilter,
  closeJobIfApplicantLimitReached,
  countJobApplicants,
  hasApplicantLimit,
  isApplicantLimitReached,
  listApplicantsCount,
};