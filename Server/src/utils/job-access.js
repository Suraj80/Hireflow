const mongoose = require("mongoose");
const Job = require("../models/Job");

const asObjectId = (value) => new mongoose.Types.ObjectId(value);

const toComparableId = (value) => {
  if (!value) {
    return "";
  }

  if (typeof value === "string") {
    return value;
  }

  return value._id?.toString?.() || value.id?.toString?.() || value.toString?.() || "";
};

const applyRecruiterJobScope = (query = {}, user) => {
  if (!user || user.role !== "recruiter") {
    return query;
  }

  return {
    ...query,
    hiringManagerId: user.id,
  };
};

const canAccessJob = (job, user) => {
  if (!user) {
    return false;
  }

  if (user.role === "admin") {
    return true;
  }

  if (user.role === "recruiter") {
    return toComparableId(job.hiringManagerId) === user.id;
  }

  return false;
};

const getRecruiterAssignedJobIds = async (user) => {
  if (!user || user.role !== "recruiter") {
    return [];
  }

  return Job.find({ archived: false, hiringManagerId: user.id }).distinct("_id");
};

const canRecruiterAccessJobId = async (user, jobId) => {
  if (!user || user.role !== "recruiter" || !jobId) {
    return true;
  }

  const assignedJobIds = await getRecruiterAssignedJobIds(user);
  return assignedJobIds.some((id) => id.toString() === String(jobId));
};

const buildRecruiterCandidateScope = async (user, baseMatch = {}) => {
  if (!user || user.role !== "recruiter") {
    return baseMatch;
  }

  const jobIds = await getRecruiterAssignedJobIds(user);
  const recruiterScope = {
    $or: [
      ...(jobIds.length ? [{ jobId: { $in: jobIds } }] : []),
      { recruiterAssigned: asObjectId(user.id) },
      { createdBy: asObjectId(user.id) },
    ],
  };

  if (!recruiterScope.$or.length) {
    recruiterScope.$or = [{ _id: null }];
  }

  return { $and: [baseMatch, recruiterScope] };
};

const buildRecruiterInterviewScope = async (user, baseMatch = {}) => {
  if (!user || user.role !== "recruiter") {
    return baseMatch;
  }

  const jobIds = await getRecruiterAssignedJobIds(user);
  const recruiterScope = {
    $or: [
      ...(jobIds.length ? [{ jobId: { $in: jobIds } }] : []),
      { recruiterId: asObjectId(user.id) },
      { createdBy: asObjectId(user.id) },
    ],
  };

  if (!recruiterScope.$or.length) {
    recruiterScope.$or = [{ _id: null }];
  }

  return { $and: [baseMatch, recruiterScope] };
};

module.exports = {
  applyRecruiterJobScope,
  buildRecruiterCandidateScope,
  buildRecruiterInterviewScope,
  canAccessJob,
  canRecruiterAccessJobId,
  getRecruiterAssignedJobIds,
  toComparableId,
};