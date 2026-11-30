const mongoose = require("mongoose");
const Candidate = require("../models/Candidate");
const Interview = require("../models/Interview");
const Job = require("../models/Job");
const Notification = require("../models/Notification");
const { Offer } = require("../models/Offer");
const User = require("../models/User");
const WorkspaceSetting = require("../models/WorkspaceSetting");

const DEFAULT_NOTIFICATION_SETTINGS = {
  email: true,
  inApp: true,
  newApplications: true,
  interviewReminders: true,
  stageChanges: true,
  dailyDigest: false,
};

const toIdString = (value) => {
  if (!value) {
    return "";
  }

  if (typeof value === "string") {
    return value;
  }

  return value._id?.toString?.() || value.id?.toString?.() || value.toString?.() || "";
};

const getWorkspaceNotificationSettings = async () => {
  const settings = await WorkspaceSetting.findOne().select("notifications");
  return {
    ...DEFAULT_NOTIFICATION_SETTINGS,
    ...(settings?.notifications?.toObject?.() || settings?.notifications || {}),
  };
};

const getAdminAndRecruiterIds = async () => {
  const users = await User.find({
    role: { $in: ["admin", "recruiter"] },
    isActive: { $ne: false },
  }).select("_id");

  return users.map((user) => user._id.toString());
};

const resolveActiveRecipients = async (recipientIds, actorId = "") => {
  const uniqueIds = Array.from(
    new Set(
      recipientIds
        .map(toIdString)
        .filter(Boolean)
        .filter((value) => value !== actorId)
    )
  );

  if (!uniqueIds.length) {
    return [];
  }

  const users = await User.find({
    _id: { $in: uniqueIds },
    isActive: { $ne: false },
  }).select("_id");

  return users.map((user) => user._id.toString());
};

const createNotifications = async ({
  recipientIds,
  type,
  title,
  message,
  actorId = null,
  entityType,
  entityId = null,
  entityLabel = "",
  meta = null,
}) => {
  const activeRecipientIds = await resolveActiveRecipients(recipientIds, toIdString(actorId));

  if (!activeRecipientIds.length) {
    return [];
  }

  const documents = activeRecipientIds.map((recipientId) => ({
    recipientId,
    type,
    title,
    message,
    actorId: actorId || null,
    entityType,
    entityId: entityId || null,
    entityLabel,
    meta,
  }));

  return Notification.insertMany(documents);
};

const notifyNewApplication = async ({ candidate, job }) => {
  const settings = await getWorkspaceNotificationSettings();
  if (!settings.inApp || !settings.newApplications) {
    return [];
  }

  const adminRecruiterIds = await getAdminAndRecruiterIds();
  const ownerId = toIdString(job.createdBy);

  return createNotifications({
    recipientIds: [...adminRecruiterIds, ownerId],
    type: "new-application",
    title: "New application received",
    message: `${candidate.name} applied for ${job.title}.`,
    entityType: "candidate",
    entityId: candidate._id,
    entityLabel: candidate.name,
    meta: {
      candidateId: candidate._id,
      candidateName: candidate.name,
      jobId: job._id,
      jobTitle: job.title,
      stage: candidate.stage,
    },
  });
};

const notifyCandidateStageChange = async ({
  candidate,
  previousStage,
  nextStage,
  actorId,
  reason = "",
  bulkAction = false,
}) => {
  const settings = await getWorkspaceNotificationSettings();
  if (!settings.inApp || !settings.stageChanges) {
    return [];
  }

  const adminRecruiterIds = await getAdminAndRecruiterIds();

  return createNotifications({
    recipientIds: [...adminRecruiterIds, toIdString(candidate.recruiterAssigned), toIdString(candidate.createdBy)],
    type: "candidate-stage",
    title: "Candidate stage updated",
    message: `${candidate.name} moved from ${previousStage} to ${nextStage}.`,
    actorId,
    entityType: "candidate",
    entityId: candidate._id,
    entityLabel: candidate.name,
    meta: {
      candidateId: candidate._id,
      candidateName: candidate.name,
      previousStage,
      nextStage,
      reason,
      bulkAction,
    },
  });
};

const notifyInterviewEvent = async ({
  interview,
  candidate,
  job,
  actorId,
  type,
  title,
  message,
  meta = null,
}) => {
  const settings = await getWorkspaceNotificationSettings();
  if (!settings.inApp || !settings.interviewReminders) {
    return [];
  }

  const adminRecruiterIds = await getAdminAndRecruiterIds();

  return createNotifications({
    recipientIds: [
      ...adminRecruiterIds,
      toIdString(interview.recruiterId),
      toIdString(interview.createdBy),
      toIdString(interview.leadInterviewer),
      ...(interview.interviewers || []).map(toIdString),
    ],
    type,
    title,
    message,
    actorId,
    entityType: "interview",
    entityId: interview._id,
    entityLabel: `${candidate?.name || "Candidate"} - ${interview.round}`,
    meta: {
      interviewId: interview._id,
      round: interview.round,
      candidateId: candidate?._id || interview.candidateId,
      candidateName: candidate?.name || "",
      jobId: job?._id || interview.jobId,
      jobTitle: job?.title || "",
      scheduledAt: interview.scheduledAt,
      status: interview.status,
      ...(meta || {}),
    },
  });
};

const notifyOfferEvent = async ({
  offer,
  candidate,
  job,
  actorId,
  type,
  title,
  message,
  meta = null,
}) => {
  const settings = await getWorkspaceNotificationSettings();
  if (!settings.inApp) {
    return [];
  }

  const adminRecruiterIds = await getAdminAndRecruiterIds();

  return createNotifications({
    recipientIds: [
      ...adminRecruiterIds,
      toIdString(candidate?.recruiterAssigned),
      toIdString(candidate?.createdBy),
      toIdString(offer.createdBy),
      toIdString(offer.updatedBy),
    ],
    type,
    title,
    message,
    actorId,
    entityType: "offer",
    entityId: offer._id,
    entityLabel: `${candidate?.name || "Candidate"} - ${offer.title}`,
    meta: {
      offerId: offer._id,
      candidateId: candidate?._id || offer.candidateId,
      candidateName: candidate?.name || "",
      jobId: job?._id || offer.jobId,
      jobTitle: job?.title || "",
      status: offer.status,
      version: offer.version,
      expiresAt: offer.expiresAt,
      ...(meta || {}),
    },
  });
};

const asObjectId = (value) => {
  if (!value) {
    return null;
  }

  if (value instanceof mongoose.Types.ObjectId) {
    return value;
  }

  try {
    return new mongoose.Types.ObjectId(String(value));
  } catch (_error) {
    return null;
  }
};

const collectLinkedEntityIds = (notifications) => {
  const candidateIds = new Set();
  const jobIds = new Set();
  const interviewIds = new Set();
  const offerIds = new Set();

  const track = (bucket, value) => {
    const objectId = asObjectId(value);
    if (objectId) {
      bucket.add(objectId.toString());
    }
  };

  notifications.forEach((notification) => {
    const meta = notification.meta || {};
    const entityType = String(notification.entityType || "").toLowerCase();

    if (entityType === "candidate") {
      track(candidateIds, notification.entityId);
    }
    if (entityType === "job") {
      track(jobIds, notification.entityId);
    }
    if (entityType === "interview") {
      track(interviewIds, notification.entityId);
    }
    if (entityType === "offer") {
      track(offerIds, notification.entityId);
    }

    track(candidateIds, meta.candidateId);
    track(jobIds, meta.jobId);
    track(interviewIds, meta.interviewId);
    track(offerIds, meta.offerId);
  });

  return { candidateIds, jobIds, interviewIds, offerIds };
};

const loadActiveEntityIdSets = async (linkedIds) => {
  const toObjectIds = (set) =>
    Array.from(set)
      .map((value) => asObjectId(value))
      .filter(Boolean);

  const [candidates, jobs, interviews, offers] = await Promise.all([
    linkedIds.candidateIds.size
      ? Candidate.find({ _id: { $in: toObjectIds(linkedIds.candidateIds) }, archived: { $ne: true } }).select("_id")
      : [],
    linkedIds.jobIds.size
      ? Job.find({ _id: { $in: toObjectIds(linkedIds.jobIds) }, archived: { $ne: true } }).select("_id")
      : [],
    linkedIds.interviewIds.size
      ? Interview.find({ _id: { $in: toObjectIds(linkedIds.interviewIds) }, deletedAt: null }).select("_id")
      : [],
    linkedIds.offerIds.size
      ? Offer.find({ _id: { $in: toObjectIds(linkedIds.offerIds) }, deletedAt: null }).select("_id")
      : [],
  ]);

  return {
    candidates: new Set(candidates.map((document) => document._id.toString())),
    jobs: new Set(jobs.map((document) => document._id.toString())),
    interviews: new Set(interviews.map((document) => document._id.toString())),
    offers: new Set(offers.map((document) => document._id.toString())),
  };
};

const getNotificationLinkedRequirements = (notification) => {
  const meta = notification.meta || {};
  const entityType = String(notification.entityType || "").toLowerCase();
  const requirements = {
    candidates: [],
    jobs: [],
    interviews: [],
    offers: [],
  };

  const push = (bucket, value) => {
    const objectId = asObjectId(value);
    if (objectId) {
      requirements[bucket].push(objectId.toString());
    }
  };

  if (entityType === "candidate") {
    push("candidates", notification.entityId);
  }
  if (entityType === "job") {
    push("jobs", notification.entityId);
  }
  if (entityType === "interview") {
    push("interviews", notification.entityId);
  }
  if (entityType === "offer") {
    push("offers", notification.entityId);
  }

  push("candidates", meta.candidateId);
  push("jobs", meta.jobId);
  push("interviews", meta.interviewId);
  push("offers", meta.offerId);

  return requirements;
};

const isNotificationEntityActive = (notification, activeSets) => {
  const requirements = getNotificationLinkedRequirements(notification);
  const linkedIds = [
    ...requirements.candidates,
    ...requirements.jobs,
    ...requirements.interviews,
    ...requirements.offers,
  ];

  if (!linkedIds.length) {
    return true;
  }

  return (
    requirements.candidates.every((id) => activeSets.candidates.has(id)) &&
    requirements.jobs.every((id) => activeSets.jobs.has(id)) &&
    requirements.interviews.every((id) => activeSets.interviews.has(id)) &&
    requirements.offers.every((id) => activeSets.offers.has(id))
  );
};

const filterNotificationsWithActiveEntities = async (notifications) => {
  if (!notifications.length) {
    return [];
  }

  const linkedIds = collectLinkedEntityIds(notifications);
  const activeSets = await loadActiveEntityIdSets(linkedIds);

  return notifications.filter((notification) => isNotificationEntityActive(notification, activeSets));
};

const removeNotificationsForEntity = async ({ entityType, entityId }) => {
  const objectId = asObjectId(entityId);
  if (!objectId) {
    return 0;
  }

  const normalizedType = String(entityType || "").toLowerCase();
  const metaFieldByType = {
    candidate: "meta.candidateId",
    job: "meta.jobId",
    interview: "meta.interviewId",
    offer: "meta.offerId",
  };

  const clauses = [{ entityType: normalizedType, entityId: objectId }];
  const metaField = metaFieldByType[normalizedType];
  if (metaField) {
    clauses.push({ [metaField]: objectId });
  }

  const result = await Notification.deleteMany({ $or: clauses });
  return result.deletedCount || 0;
};

module.exports = {
  filterNotificationsWithActiveEntities,
  notifyCandidateStageChange,
  notifyInterviewEvent,
  notifyNewApplication,
  notifyOfferEvent,
  removeNotificationsForEntity,
};
