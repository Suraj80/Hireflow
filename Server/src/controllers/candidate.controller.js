const mongoose = require("mongoose");
const crypto = require("crypto");
const fs = require("fs");
const Candidate = require("../models/Candidate");
const CandidateNote = require("../models/CandidateNote");
const Interview = require("../models/Interview");
const Job = require("../models/Job");
const User = require("../models/User");
const {
  candidateAssignSchema,
  candidateActiveCreateSchema,
  candidateBulkActionSchema,
  candidateCreateSchema,
  candidateDraftCreateSchema,
  candidateInterviewSchema,
  candidateNoteSchema,
  publicCandidateApplicationSchema,
  candidateStageSchema,
  candidateUpdateSchema,
  candidatesQuerySchema,
  interviewModeOptions,
  interviewStatusOptions,
  priorityOptions,
  sourceOptions,
  stageOptions,
  statusOptions,
} = require("../validation/candidate.validation");
const { createAuditLog } = require("../services/audit.service");
const { sendJobApplicationReceivedEmail } = require("../services/email.service");
const {
  notifyCandidateNote,
  notifyCandidateStageChange,
  notifyNewApplication,
  removeNotificationsForEntity,
} = require("../services/notification.service");
const {
  getResumeScoringValidationError,
  queueCandidateResumeScoring,
} = require("../services/resumeScoring.service");
const { getResumeUploadPolicy, validateResumeUpload } = require("../services/workspace-settings.service");
const { buildValidationError } = require("../utils/api-response");
const { applyRecruiterJobScope, buildRecruiterCandidateScope } = require("../utils/job-access");
const { assignableStaffUserFilter } = require("../utils/assignable-users");
const { normalizeMultipartBody, normalizePublicApplyMultipartBody } = require("../utils/multipart");
const { getMergedDepartments } = require("./department.controller");
const {
  assertJobAcceptsNewApplicant,
  closeJobIfApplicantLimitReached,
} = require("../services/job-applicants.service");

const deriveStatusFromStage = (stage, archived = false) => {
  if (archived) {
    return "Archived";
  }

  if (stage === "Rejected") {
    return "Rejected";
  }

  if (stage === "Hired") {
    return "Hired";
  }

  return "Active";
};

const isValidEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || "").trim());

const ensureDraftEmail = (email) => {
  const trimmed = String(email || "").trim();
  if (trimmed && isValidEmail(trimmed)) {
    return trimmed.toLowerCase();
  }

  return `draft.${crypto.randomBytes(12).toString("hex")}@draft.hireflow.local`;
};

const resolveCandidateRecordStatus = (candidate, payloadStatus, nextStage, archived) => {
  if (payloadStatus === "Draft") {
    return "Draft";
  }

  if (candidate?.status === "Draft" && payloadStatus !== "Active") {
    return "Draft";
  }

  if (payloadStatus === "Active") {
    return deriveStatusFromStage(nextStage, archived);
  }

  return deriveStatusFromStage(nextStage, archived);
};

const shouldTreatCandidateAsActive = (candidate, payloadStatus) => {
  if (payloadStatus === "Draft") {
    return false;
  }

  if (payloadStatus === "Active") {
    return true;
  }

  return candidate?.status !== "Draft";
};

const inferMentionsFromContent = (content) => {
  const plainText = content.replace(/<[^>]+>/g, " ");
  return Array.from(new Set((plainText.match(/@([a-z0-9._-]+)/gi) || []).map((item) => item.slice(1))));
};

const applySort = (sort) => {
  switch (sort) {
    case "oldest":
      return { createdAt: 1 };
    case "highest-ai":
      return { aiScore: -1, createdAt: -1 };
    case "stage":
      return { stage: 1, createdAt: -1 };
    case "name":
      return { name: 1, createdAt: -1 };
    case "newest":
    default:
      return { createdAt: -1 };
  }
};

const buildListQuery = (filters) => {
  const query = {};

  if (filters.status === "Archived") {
    query.archived = true;
    query.status = "Archived";
  } else {
    query.archived = false;
  }

  if (filters.search) {
    query.$or = [
      { name: { $regex: filters.search, $options: "i" } },
      { email: { $regex: filters.search, $options: "i" } },
      { phone: { $regex: filters.search, $options: "i" } },
    ];
  }

  if (filters.job !== "all") {
    query.jobId = filters.job;
  }

  if (filters.department !== "all") {
    query.department = filters.department;
  }

  if (filters.stage !== "all") {
    query.stage = filters.stage;
  }

  if (filters.source !== "all") {
    query.source = filters.source;
  }

  if (filters.recruiter !== "all") {
    query.recruiterAssigned = filters.recruiter;
  }

  if (filters.status !== "all" && filters.status !== "Archived") {
    query.status = filters.status;
  }

  if (filters.aiScoreMin !== null || filters.aiScoreMax !== null) {
    query.aiScore = {};
    if (filters.aiScoreMin !== null) {
      query.aiScore.$gte = filters.aiScoreMin;
    }
    if (filters.aiScoreMax !== null) {
      query.aiScore.$lte = filters.aiScoreMax;
    }
  }

  if (filters.appliedFrom || filters.appliedTo) {
    query.createdAt = {};
    if (filters.appliedFrom) {
      query.createdAt.$gte = new Date(filters.appliedFrom);
    }
    if (filters.appliedTo) {
      const end = new Date(filters.appliedTo);
      end.setHours(23, 59, 59, 999);
      query.createdAt.$lte = end;
    }
  }

  return query;
};

const toComparableId = (value) => {
  if (!value) {
    return "";
  }

  if (typeof value === "string") {
    return value;
  }

  return value._id?.toString?.() || value.id?.toString?.() || value.toString?.() || "";
};

const resolveCandidateJobHiringManagerId = async (candidate) => {
  const jobRef = candidate.jobId;
  if (!jobRef) {
    return "";
  }

  if (typeof jobRef === "object" && jobRef !== null && "hiringManagerId" in jobRef) {
    return toComparableId(jobRef.hiringManagerId);
  }

  const jobId = toComparableId(jobRef);
  if (!jobId) {
    return "";
  }

  const job = await Job.findById(jobId).select("hiringManagerId").lean();
  return toComparableId(job?.hiringManagerId);
};

const canManageCandidate = async (candidate, user) => {
  if (!user) {
    return false;
  }

  if (user.role === "admin") {
    return true;
  }

  if (user.role !== "recruiter") {
    return false;
  }

  if (
    toComparableId(candidate.recruiterAssigned) === user.id ||
    toComparableId(candidate.createdBy) === user.id
  ) {
    return true;
  }

  const hiringManagerId = await resolveCandidateJobHiringManagerId(candidate);
  return Boolean(hiringManagerId && hiringManagerId === user.id);
};

const deriveCandidatePermissions = async (candidate, viewerUser) => {
  const canManage = await canManageCandidate(candidate, viewerUser);
  const canView = Boolean(viewerUser);

  return {
    canView,
    canEdit: canManage,
    canMoveStage: canManage,
    canScheduleInterview: canManage,
    canAddNote: canManage,
    canReject: canManage,
    canArchive: canManage,
    canAssignRecruiter: canManage,
  };
};

const deriveStatusIndicator = (candidate) => {
  if (candidate.archived || candidate.status === "Archived") {
    return { tone: "muted", label: "Archived" };
  }

  if (candidate.status === "Draft") {
    return { tone: "muted", label: "Draft" };
  }

  if (candidate.stage === "Hired") {
    return { tone: "success", label: "Hired" };
  }

  if (candidate.stage === "Rejected") {
    return { tone: "destructive", label: "Rejected" };
  }

  const updatedAt = candidate.updatedAt ? new Date(candidate.updatedAt) : new Date();
  const staleForMs = Date.now() - updatedAt.getTime();

  if (staleForMs > 14 * 24 * 60 * 60 * 1000) {
    return { tone: "warning", label: "Stale" };
  }

  return { tone: "success", label: "Active" };
};

const appendActivity = (candidate, entry) => {
  candidate.activityLog.unshift({
    type: entry.type,
    title: entry.title,
    description: entry.description || "",
    actorId: entry.actorId,
    actorName: entry.actorName || "",
    createdAt: new Date(),
    meta: entry.meta || null,
  });
};

const recordCandidateAudit = async (req, candidate, action, description, meta = null) =>
  createAuditLog({
    req,
    action,
    category: "candidates",
    entity: {
      type: "candidate",
      id: candidate._id || candidate.id,
      label: candidate.name,
    },
    description,
    meta,
  });

const normalizeUser = (user) => {
  if (!user) {
    return null;
  }

  return {
    id: user._id || user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  };
};

const mapNote = (note) => ({
  id: note._id,
  candidateId: note.candidateId,
  author: normalizeUser(note.authorId),
  content: note.content,
  mentions: note.mentions,
  pinned: note.pinned,
  createdAt: note.createdAt,
  updatedAt: note.updatedAt,
  editedAt: note.editedAt,
});

const mapEmbeddedCandidateInterview = (interview, index = 0) => ({
  id: interview._id || `legacy-${interview.date}-${index}`,
  date: interview.date,
  interviewers: interview.interviewers,
  mode: interview.mode,
  status: interview.status,
  feedback: interview.feedback || "",
  source: "legacy",
});

const mapInterviewTypeToMode = (type) => {
  if (type === "Video") {
    return "Virtual";
  }

  if (type === "Onsite" || type === "Phone") {
    return type;
  }

  return "Virtual";
};

const computeCandidateInterviewAggregateScore = (feedback = []) => {
  if (!feedback.length) {
    return null;
  }

  const total = feedback.reduce((sum, entry) => sum + Number(entry.rating || 0), 0);
  return Number((total / feedback.length).toFixed(1));
};

const mapScheduledInterviewForCandidate = (interview) => {
  const interviewerNames = (interview.interviewers || [])
    .map((entry) => (entry?.name ? entry.name : typeof entry === "string" ? entry : ""))
    .filter(Boolean);
  const feedbackEntries = (interview.feedback || []).map((entry, index) => ({
    id: String(entry._id || `feedback-${index}`),
    interviewerName: entry.interviewerId?.name || "Interviewer",
    rating: entry.rating,
    recommendation: entry.recommendation,
    strengths: entry.strengths || "",
    concerns: entry.concerns || "",
    submittedAt: entry.submittedAt || entry.createdAt || null,
  }));

  return {
    id: String(interview._id),
    date: interview.scheduledAt,
    interviewers: interviewerNames,
    mode: mapInterviewTypeToMode(interview.type),
    status: interview.status,
    feedback: feedbackEntries.length ? "" : interview.notes || "",
    round: interview.round,
    duration: interview.duration,
    agenda: interview.agenda || "",
    notes: interview.notes || "",
    location: interview.location || "",
    meetLink: interview.meetLink || "",
    aggregateScore: computeCandidateInterviewAggregateScore(interview.feedback),
    feedbackEntries,
    source: "scheduled",
  };
};

const loadCandidateInterviews = async (candidateId, embeddedInterviews = []) => {
  const scheduledInterviews = await Interview.find({ candidateId, deletedAt: null })
    .populate("interviewers", "name email role")
    .populate("feedback.interviewerId", "name email role")
    .sort({ scheduledAt: -1 });

  const merged = [
    ...scheduledInterviews.map(mapScheduledInterviewForCandidate),
    ...(embeddedInterviews || []).map(mapEmbeddedCandidateInterview),
  ].sort((left, right) => new Date(right.date).getTime() - new Date(left.date).getTime());

  return merged;
};

const buildCandidateMetaPayload = ({ jobs, departments, recruiters }) => ({
  jobs: jobs.map((job) => ({
    id: job._id,
    title: job.title,
    department: job.department,
    requireCoverLetter: Boolean(job.requireCoverLetter),
  })),
  departments: departments.filter(Boolean).sort(),
  recruiters: recruiters.map(normalizeUser),
  stages: stageOptions,
  sources: sourceOptions,
  priorities: priorityOptions,
  statuses: statusOptions,
  interviewModes: interviewModeOptions,
  interviewStatuses: interviewStatusOptions,
});

const mergeDepartmentNames = (...groups) =>
  Array.from(
    new Set(
      groups
        .flat()
        .map((value) => String(value || "").trim())
        .filter(Boolean)
    )
  ).sort((left, right) => left.localeCompare(right));

const loadCandidateMeta = async (user = null) => {
  const [jobs, mergedDepartments, candidateDepartments, recruiters] = await Promise.all([
    Job.find(applyRecruiterJobScope({ archived: false }, user)).select("title department requireCoverLetter"),
    getMergedDepartments(),
    Candidate.distinct("department", { archived: false }),
    User.find(assignableStaffUserFilter()).select("name email role"),
  ]);

  const departments = mergeDepartmentNames(
    mergedDepartments.filter((item) => item.isActive).map((item) => item.name),
    candidateDepartments
  );

  return buildCandidateMetaPayload({ jobs, departments, recruiters });
};

const getPublicBaseUrl = (req) => {
  const configuredBaseUrl = process.env.PUBLIC_SERVER_URL || process.env.PUBLIC_API_BASE_URL;
  if (configuredBaseUrl) {
    return configuredBaseUrl.replace(/\/+$/g, "");
  }

  return `${req.protocol}://${req.get("host")}`;
};

const normalizeCandidateResponse = async (
  candidateDocument,
  { includeNotes = false, viewerUser = null } = {}
) => {
  const candidate = candidateDocument.toObject ? candidateDocument.toObject() : candidateDocument;
  const [notes, interviews] = await Promise.all([
    includeNotes
      ? CandidateNote.find({ candidateId: candidate._id })
          .populate("authorId", "name email role")
          .sort({ pinned: -1, createdAt: -1 })
      : Promise.resolve([]),
    loadCandidateInterviews(candidate._id, candidate.interviews),
  ]);

  const timeline = [
    ...candidate.activityLog.map((item, index) => ({
      id: `activity-${index}-${item.createdAt}`,
      type: item.type,
      title: item.title,
      description: item.description,
      createdAt: item.createdAt,
      actorName: item.actorName,
      meta: item.meta,
    })),
    ...candidate.stageHistory.map((item, index) => ({
      id: `stage-${index}-${item.changedAt}`,
      type: "stage-change",
      title: `Moved to ${item.stage}`,
      description: item.reason || "",
      createdAt: item.changedAt,
      actorName: item.changedBy?.name || "",
      meta: { stage: item.stage },
    })),
    ...notes.map((note) => ({
      id: `note-${note._id}`,
      type: "note",
      title: note.pinned ? "Pinned note added" : "Note added",
      description: note.content,
      createdAt: note.createdAt,
      actorName: note.authorId?.name || "",
      meta: { pinned: note.pinned },
    })),
  ].sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime());

  return {
    id: candidate._id,
    name: candidate.name,
    email: candidate.email,
    phone: candidate.phone,
    altPhone: candidate.altPhone,
    location: candidate.location,
    linkedin: candidate.linkedin,
    portfolio: candidate.portfolio,
    currentCompany: candidate.currentCompany,
    currentRole: candidate.currentRole,
    job: candidate.jobId
      ? {
          id: candidate.jobId._id || candidate.jobId.id || candidate.jobId,
          title: candidate.jobId.title,
          department: candidate.jobId.department,
          location: candidate.jobId.location,
        }
      : null,
    jobId: candidate.jobId?._id || candidate.jobId?.id || candidate.jobId || null,
    department: candidate.department,
    source: candidate.source,
    referredBy: candidate.referredBy,
    expectedSalary: candidate.expectedSalary,
    noticePeriod: candidate.noticePeriod,
    workAuthorization: candidate.workAuthorization,
    resumeUrl: candidate.resumeUrl,
    resumeMeta: candidate.resumeMeta,
    coverLetter: candidate.coverLetter,
    coverLetterUrl: candidate.coverLetterUrl || "",
    coverLetterMeta: candidate.coverLetterMeta || {
      filename: "",
      size: 0,
      mimeType: "",
    },
    skills: Array.isArray(candidate.skills) ? candidate.skills : [],
    experience: {
      years: candidate.experience?.years ?? 0,
      months: candidate.experience?.months ?? 0,
    },
    education: Array.isArray(candidate.education) ? candidate.education : [],
    certifications: Array.isArray(candidate.certifications) ? candidate.certifications : [],
    languages: Array.isArray(candidate.languages) ? candidate.languages : [],
    recruiterAssigned: normalizeUser(candidate.recruiterAssigned),
    stage: candidate.stage,
    priority: candidate.priority,
    rating: candidate.rating,
    aiScore: candidate.aiScore,
    aiReasoning: candidate.aiReasoning,
    aiStatus: candidate.aiStatus || (candidate.resumeUrl ? "queued" : "not-started"),
    aiError: candidate.aiError || "",
    aiScoredAt: candidate.aiScoredAt || null,
    permissions: await deriveCandidatePermissions(candidate, viewerUser),
    statusIndicator: deriveStatusIndicator(candidate),
    notesCount: candidate.notesCount,
    archived: candidate.archived,
    status: candidate.status,
    createdBy: normalizeUser(candidate.createdBy),
    updatedBy: normalizeUser(candidate.updatedBy),
    createdAt: candidate.createdAt,
    updatedAt: candidate.updatedAt,
    stageHistory: candidate.stageHistory.map((item) => ({
      stage: item.stage,
      changedBy: normalizeUser(item.changedBy),
      changedAt: item.changedAt,
      reason: item.reason,
    })),
    notes: notes.map(mapNote),
    interviews,
    activity: candidate.activityLog.map((item, index) => ({
      id: `audit-${index}-${item.createdAt}`,
      type: item.type,
      title: item.title,
      description: item.description,
      actorName: item.actorName,
      createdAt: item.createdAt,
      meta: item.meta,
    })),
    timeline,
  };
};

const ensureManageAccess = async (candidate, req, res) => {
  if (!(await canManageCandidate(candidate, req.user))) {
    res.status(403).json({ message: "Forbidden" });
    return false;
  }

  return true;
};

const ensureAssignableRecruiter = async (recruiterId) => {
  if (!recruiterId) {
    return null;
  }

  return User.findOne({
    _id: recruiterId,
    ...assignableStaffUserFilter(),
  }).select("name email role");
};

const deriveAIStateForPayload = (payload) => {
  if (!payload.resumeUrl) {
    return {
      aiScore: null,
      aiReasoning: "",
      aiStatus: "not-started",
      aiError: "",
      aiScoredAt: null,
      aiInputHash: "",
      aiModel: "",
    };
  }

  if (!process.env.OPENAI_API_KEY) {
    return {
      aiScore: null,
      aiReasoning: "AI scoring is unavailable until OPENAI_API_KEY is configured on the server.",
      aiStatus: "unavailable",
      aiError: "AI scoring is unavailable until OPENAI_API_KEY is configured on the server.",
      aiScoredAt: null,
      aiInputHash: "",
      aiModel: "",
    };
  }

  return {
    aiScore: null,
    aiReasoning: "Resume uploaded. AI scoring has been queued and will complete shortly.",
    aiStatus: "queued",
    aiError: "",
    aiScoredAt: null,
    aiInputHash: "",
    aiModel: "",
  };
};

const aiScoringFields = new Set([
  "resumeUrl",
  "resumeMeta",
  "jobId",
  "skills",
  "experience",
  "education",
  "certifications",
  "languages",
  "currentRole",
  "currentCompany",
  "coverLetter",
  "location",
  "workAuthorization",
  "noticePeriod",
]);

const getCandidates = async (req, res) => {
  const parsedQuery = candidatesQuerySchema.safeParse(req.query);

  if (!parsedQuery.success) {
    return res.status(400).json(buildValidationError(parsedQuery.error.issues));
  }

  try {
    const filters = parsedQuery.data;
    const query = await buildRecruiterCandidateScope(req.user, buildListQuery(filters));
    const skip = (filters.page - 1) * filters.limit;

    const [items, total, meta] = await Promise.all([
      Candidate.find(query)
        .populate("jobId", "title department location hiringManagerId")
        .populate("recruiterAssigned", "name email role")
        .populate("createdBy", "name email role")
        .populate("updatedBy", "name email role")
        .sort(applySort(filters.sort))
        .skip(skip)
        .limit(filters.limit),
      Candidate.countDocuments(query),
      loadCandidateMeta(req.user),
    ]);

    return res.status(200).json({
      items: await Promise.all(
        items.map((item) => normalizeCandidateResponse(item, { viewerUser: req.user }))
      ),
      pagination: {
        page: filters.page,
        limit: filters.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / filters.limit)),
      },
      filters: meta,
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const getCandidatesMeta = async (req, res) => {
  try {
    return res.status(200).json(await loadCandidateMeta(req.user));
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const getCandidateById = async (req, res) => {
  try {
    const candidate = await Candidate.findById(req.params.id)
      .populate("jobId", "title department location hiringManagerId")
      .populate("recruiterAssigned", "name email role")
      .populate("createdBy", "name email role")
      .populate("updatedBy", "name email role")
      .populate("stageHistory.changedBy", "name email role");

    if (!candidate) {
      return res.status(404).json({ message: "Candidate not found" });
    }

    return res
      .status(200)
      .json(await normalizeCandidateResponse(candidate, { includeNotes: true, viewerUser: req.user }));
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const createCandidate = async (req, res) => {
  const isDraft = req.body?.status === "Draft";
  const parsedBody = (isDraft ? candidateDraftCreateSchema : candidateActiveCreateSchema).safeParse(req.body);

  if (!parsedBody.success) {
    return res.status(400).json(buildValidationError(parsedBody.error.issues));
  }

  try {
    const payload = {
      ...parsedBody.data,
      source: parsedBody.data.source && parsedBody.data.source.length ? parsedBody.data.source : "manual",
    };
    const job = await Job.findById(payload.jobId);

    if (!job || job.archived) {
      return res.status(404).json({ message: "Job not found" });
    }

    if (!isDraft && job.requireCoverLetter && !String(payload.coverLetterUrl || "").trim()) {
      return res.status(400).json({ message: "Cover letter file is required for this job" });
    }

    if (!isDraft) {
      const applicantCapacity = await assertJobAcceptsNewApplicant(job);
      if (!applicantCapacity.allowed) {
        return res.status(403).json({ message: applicantCapacity.message });
      }
    }

    if (payload.recruiterAssigned) {
      const recruiter = await ensureAssignableRecruiter(payload.recruiterAssigned);
      if (!recruiter) {
        return res.status(404).json({ message: "Assigned recruiter not found" });
      }
    }

    const normalizedEmail = isDraft
      ? ensureDraftEmail(payload.email)
      : String(payload.email || "").toLowerCase();

    const duplicate =
      !isDraft &&
      (await Candidate.findOne({
        email: normalizedEmail,
        jobId: payload.jobId,
        archived: false,
      }).select("_id name createdAt stage"));

    const recordStatus = isDraft ? "Draft" : deriveStatusFromStage(payload.stage, false);
    const candidateName = String(payload.name || "").trim() || "Untitled candidate";

    const candidate = await Candidate.create({
      ...payload,
      ...(isDraft ? {} : deriveAIStateForPayload(payload)),
      name: candidateName,
      department: payload.department || job.department,
      email: normalizedEmail,
      status: recordStatus,
      createdBy: req.user.id,
      updatedBy: req.user.id,
      stageHistory: [
        {
          stage: payload.stage,
          changedBy: req.user.id,
          changedAt: new Date(),
          reason: isDraft ? "Candidate draft saved" : "Candidate created",
        },
      ],
      activityLog: [
        {
          type: "created",
          title: isDraft ? "Candidate draft saved" : "Candidate created",
          description: isDraft
            ? `${candidateName} was saved as a draft for ${job.title}.`
            : `${candidateName} was added to the pipeline for ${job.title}.`,
          actorId: req.user.id,
          actorName: req.user.name || req.user.role,
          createdAt: new Date(),
          meta: {
            source: payload.source,
          },
        },
      ],
    });

    if (!isDraft && candidate.resumeUrl) {
      await queueCandidateResumeScoring(candidate._id.toString());
    }

    await recordCandidateAudit(
      req,
      candidate,
      "created",
      `Created candidate ${candidate.name} for ${job.title}`,
      {
        stage: candidate.stage,
        source: candidate.source,
        jobId: candidate.jobId,
        jobTitle: job.title,
      }
    );

    if (!isDraft) {
      await closeJobIfApplicantLimitReached(job, req);
    }

    const savedCandidate = await Candidate.findById(candidate._id)
      .populate("jobId", "title department location hiringManagerId")
      .populate("recruiterAssigned", "name email role")
      .populate("createdBy", "name email role")
      .populate("updatedBy", "name email role")
      .populate("stageHistory.changedBy", "name email role");

    return res.status(201).json({
      item: await normalizeCandidateResponse(savedCandidate, {
        includeNotes: true,
        viewerUser: req.user,
      }),
      duplicateWarning: duplicate
        ? {
            candidateId: duplicate._id,
            name: duplicate.name,
            stage: duplicate.stage,
            createdAt: duplicate.createdAt,
          }
        : null,
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const updateCandidate = async (req, res) => {
  const parsedBody = candidateUpdateSchema.safeParse(req.body);

  if (!parsedBody.success) {
    return res.status(400).json(buildValidationError(parsedBody.error.issues));
  }

  try {
    const candidate = await Candidate.findById(req.params.id);
    if (!candidate) {
      return res.status(404).json({ message: "Candidate not found" });
    }

    if (!(await ensureManageAccess(candidate, req, res))) {
      return;
    }

    const previousStage = candidate.stage;
    const nextStage = parsedBody.data.stage || previousStage;
    const nextJobId = parsedBody.data.jobId || candidate.jobId?.toString();
    const nextEmail = (parsedBody.data.email || candidate.email).toLowerCase();
    const isActivating = candidate.status === "Draft" && parsedBody.data.status === "Active";
    const treatsAsActive = shouldTreatCandidateAsActive(candidate, parsedBody.data.status);

    if (isActivating) {
      const activePayload = candidateActiveCreateSchema.safeParse({
        ...candidate.toObject(),
        ...parsedBody.data,
        jobId: nextJobId,
        email: nextEmail,
        status: "Active",
      });

      if (!activePayload.success) {
        return res.status(400).json(buildValidationError(activePayload.error.issues));
      }
    }

    if (parsedBody.data.jobId) {
      const job = await Job.findById(parsedBody.data.jobId);
      if (!job || job.archived) {
        return res.status(404).json({ message: "Job not found" });
      }

      if (!parsedBody.data.department) {
        parsedBody.data.department = job.department;
      }

      const nextCoverLetterUrl =
        typeof parsedBody.data.coverLetterUrl === "string"
          ? parsedBody.data.coverLetterUrl
          : candidate.coverLetterUrl;

      if (treatsAsActive && job.requireCoverLetter && !String(nextCoverLetterUrl || "").trim()) {
        return res.status(400).json({ message: "Cover letter file is required for this job" });
      }
    } else if (candidate.jobId) {
      const job = await Job.findById(candidate.jobId);
      if (job?.requireCoverLetter) {
        const nextCoverLetterUrl =
          typeof parsedBody.data.coverLetterUrl === "string"
            ? parsedBody.data.coverLetterUrl
            : candidate.coverLetterUrl;

        if (treatsAsActive && !String(nextCoverLetterUrl || "").trim()) {
          return res.status(400).json({ message: "Cover letter file is required for this job" });
        }
      }
    }

    if (Object.prototype.hasOwnProperty.call(parsedBody.data, "recruiterAssigned") && parsedBody.data.recruiterAssigned) {
      const recruiter = await ensureAssignableRecruiter(parsedBody.data.recruiterAssigned);
      if (!recruiter) {
        return res.status(404).json({ message: "Assigned recruiter not found" });
      }
    }

    const duplicate =
      treatsAsActive &&
      !String(nextEmail).includes("@draft.hireflow.local") &&
      (await Candidate.findOne({
        _id: { $ne: candidate._id },
        email: nextEmail,
        jobId: nextJobId,
        archived: false,
      }).select("_id name"));

    if (duplicate) {
      return res.status(409).json({
        message: "Another candidate with this email already exists for the selected job",
        duplicateWarning: {
          candidateId: duplicate._id,
          name: duplicate.name,
        },
      });
    }

    const shouldRefreshAIScore = Object.keys(parsedBody.data).some((key) => aiScoringFields.has(key));
    const nextRecordStatus = resolveCandidateRecordStatus(
      candidate,
      parsedBody.data.status,
      nextStage,
      parsedBody.data.archived ?? candidate.archived
    );

    const resolvedEmail =
      parsedBody.data.status === "Draft" && !isValidEmail(nextEmail)
        ? ensureDraftEmail(nextEmail)
        : nextEmail;

    const assignmentPayload = {
      ...parsedBody.data,
      updatedBy: req.user.id,
      status: nextRecordStatus,
      email: resolvedEmail,
    };

    if (shouldRefreshAIScore) {
      Object.assign(
        assignmentPayload,
        deriveAIStateForPayload({
          resumeUrl:
            typeof parsedBody.data.resumeUrl === "string" ? parsedBody.data.resumeUrl : candidate.resumeUrl,
        })
      );
    }

    Object.assign(candidate, assignmentPayload);

    if (nextStage !== previousStage) {
      candidate.stageHistory.unshift({
        stage: nextStage,
        changedBy: req.user.id,
        changedAt: new Date(),
        reason: "Updated from candidate form",
      });
      appendActivity(candidate, {
        type: "stage-change",
        title: `Moved to ${nextStage}`,
        description: "Stage updated from the candidate form.",
        actorId: req.user.id,
        actorName: req.user.name || req.user.role,
        meta: { previousStage, nextStage },
      });
    } else {
      appendActivity(candidate, {
        type: "updated",
        title: "Candidate profile updated",
        description: "Candidate details were edited.",
        actorId: req.user.id,
        actorName: req.user.name || req.user.role,
      });
    }

    await candidate.save();

    if (shouldRefreshAIScore && candidate.resumeUrl) {
      await queueCandidateResumeScoring(candidate._id.toString());
    }

    await recordCandidateAudit(req, candidate, "updated", `Updated candidate ${candidate.name}`, {
      stage: candidate.stage,
      recruiterAssigned: candidate.recruiterAssigned,
      aiRescored: shouldRefreshAIScore && Boolean(candidate.resumeUrl),
    });

    if (nextStage !== previousStage) {
      await notifyCandidateStageChange({
        candidate,
        previousStage,
        nextStage,
        actorId: req.user.id,
        reason: "Updated from candidate form",
      });
    }

    const populated = await Candidate.findById(candidate._id)
      .populate("jobId", "title department location hiringManagerId")
      .populate("recruiterAssigned", "name email role")
      .populate("createdBy", "name email role")
      .populate("updatedBy", "name email role")
      .populate("stageHistory.changedBy", "name email role");

    return res.status(200).json(
      await normalizeCandidateResponse(populated, { includeNotes: true, viewerUser: req.user })
    );
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const updateCandidateStage = async (req, res) => {
  const parsedBody = candidateStageSchema.safeParse(req.body);

  if (!parsedBody.success) {
    return res.status(400).json(buildValidationError(parsedBody.error.issues));
  }

  try {
    const candidate = await Candidate.findById(req.params.id);
    if (!candidate) {
      return res.status(404).json({ message: "Candidate not found" });
    }

    if (!(await ensureManageAccess(candidate, req, res))) {
      return;
    }

    const previousStage = candidate.stage;
    candidate.stage = parsedBody.data.stage;
    const nextStage = parsedBody.data.stage;
    candidate.status = deriveStatusFromStage(parsedBody.data.stage, candidate.archived);
    candidate.updatedBy = req.user.id;
    candidate.stageHistory.unshift({
      stage: parsedBody.data.stage,
      changedBy: req.user.id,
      changedAt: new Date(),
      reason: parsedBody.data.reason,
    });
    appendActivity(candidate, {
      type: "stage-change",
      title: `Moved to ${parsedBody.data.stage}`,
      description: parsedBody.data.reason || "",
      actorId: req.user.id,
      actorName: req.user.name || req.user.role,
      meta: { previousStage, nextStage: parsedBody.data.stage },
    });

    await candidate.save();

    await recordCandidateAudit(
      req,
      candidate,
      "stage-moved",
      `Moved candidate ${candidate.name} from ${previousStage} to ${parsedBody.data.stage}`,
      {
        previousStage,
        nextStage: parsedBody.data.stage,
        reason: parsedBody.data.reason,
      }
    );

    if (nextStage !== previousStage) {
      await notifyCandidateStageChange({
        candidate,
        previousStage,
        nextStage,
        actorId: req.user.id,
        reason: parsedBody.data.reason,
      });
    }

    const populated = await Candidate.findById(candidate._id)
      .populate("jobId", "title department location hiringManagerId")
      .populate("recruiterAssigned", "name email role")
      .populate("createdBy", "name email role")
      .populate("updatedBy", "name email role")
      .populate("stageHistory.changedBy", "name email role");

    return res.status(200).json(
      await normalizeCandidateResponse(populated, { includeNotes: true, viewerUser: req.user })
    );
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const assignCandidate = async (req, res) => {
  const parsedBody = candidateAssignSchema.safeParse(req.body);

  if (!parsedBody.success) {
    return res.status(400).json(buildValidationError(parsedBody.error.issues));
  }

  try {
    const candidate = await Candidate.findById(req.params.id);
    if (!candidate) {
      return res.status(404).json({ message: "Candidate not found" });
    }

    if (!(await ensureManageAccess(candidate, req, res))) {
      return;
    }

    if (parsedBody.data.recruiterAssigned) {
      const recruiter = await ensureAssignableRecruiter(parsedBody.data.recruiterAssigned);
      if (!recruiter) {
        return res.status(404).json({ message: "Assigned recruiter not found" });
      }
    }

    candidate.recruiterAssigned = parsedBody.data.recruiterAssigned || null;
    candidate.updatedBy = req.user.id;
    appendActivity(candidate, {
      type: "assignment",
      title: candidate.recruiterAssigned ? "Recruiter assigned" : "Recruiter unassigned",
      description: candidate.recruiterAssigned ? "Ownership was updated." : "Ownership was cleared.",
      actorId: req.user.id,
      actorName: req.user.name || req.user.role,
      meta: { recruiterAssigned: candidate.recruiterAssigned },
    });
    await candidate.save();

    await recordCandidateAudit(
      req,
      candidate,
      "assigned",
      `${candidate.recruiterAssigned ? "Assigned" : "Unassigned"} recruiter for ${candidate.name}`,
      {
        recruiterAssigned: candidate.recruiterAssigned,
      }
    );

    const populated = await Candidate.findById(candidate._id)
      .populate("jobId", "title department location hiringManagerId")
      .populate("recruiterAssigned", "name email role")
      .populate("createdBy", "name email role")
      .populate("updatedBy", "name email role")
      .populate("stageHistory.changedBy", "name email role");

    return res.status(200).json(
      await normalizeCandidateResponse(populated, { includeNotes: true, viewerUser: req.user })
    );
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const addCandidateNote = async (req, res) => {
  const parsedBody = candidateNoteSchema.safeParse(req.body);

  if (!parsedBody.success) {
    return res.status(400).json(buildValidationError(parsedBody.error.issues));
  }

  try {
    const candidate = await Candidate.findById(req.params.id);
    if (!candidate) {
      return res.status(404).json({ message: "Candidate not found" });
    }

    if (!(await ensureManageAccess(candidate, req, res))) {
      return;
    }

    const note = await CandidateNote.create({
      candidateId: candidate._id,
      authorId: req.user.id,
      content: parsedBody.data.content,
      mentions: parsedBody.data.mentions.length ? parsedBody.data.mentions : inferMentionsFromContent(parsedBody.data.content),
      pinned: parsedBody.data.pinned,
    });

    candidate.notesCount += 1;
    candidate.updatedBy = req.user.id;
    appendActivity(candidate, {
      type: "note",
      title: parsedBody.data.pinned ? "Pinned note added" : "Note added",
      description: "Internal recruiter note saved.",
      actorId: req.user.id,
      actorName: req.user.name || req.user.role,
      meta: { pinned: parsedBody.data.pinned },
    });
    await candidate.save();

    const populatedNote = await CandidateNote.findById(note._id).populate("authorId", "name email role");

    await recordCandidateAudit(req, candidate, "note-added", `Added note to ${candidate.name}`, {
      pinned: parsedBody.data.pinned,
      noteId: note._id,
    });

    await notifyCandidateNote({
      candidate,
      actorId: req.user.id,
      action: "added",
      noteId: note._id,
      pinned: parsedBody.data.pinned,
    });

    return res.status(201).json(mapNote(populatedNote));
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const addCandidateInterview = async (req, res) => {
  const parsedBody = candidateInterviewSchema.safeParse(req.body);

  if (!parsedBody.success) {
    return res.status(400).json(buildValidationError(parsedBody.error.issues));
  }

  try {
    const candidate = await Candidate.findById(req.params.id);
    if (!candidate) {
      return res.status(404).json({ message: "Candidate not found" });
    }

    if (!(await ensureManageAccess(candidate, req, res))) {
      return;
    }

    candidate.interviews.unshift({
      ...parsedBody.data,
      date: new Date(parsedBody.data.date),
    });
    candidate.updatedBy = req.user.id;
    appendActivity(candidate, {
      type: "interview",
      title: "Interview scheduled",
      description: `${parsedBody.data.mode} interview set for ${new Date(parsedBody.data.date).toLocaleString()}.`,
      actorId: req.user.id,
      actorName: req.user.name || req.user.role,
      meta: {
        date: parsedBody.data.date,
        mode: parsedBody.data.mode,
        interviewers: parsedBody.data.interviewers,
        status: parsedBody.data.status,
      },
    });
    await candidate.save();

    await recordCandidateAudit(req, candidate, "interview-scheduled", `Scheduled interview for ${candidate.name}`, {
      date: parsedBody.data.date,
      mode: parsedBody.data.mode,
      status: parsedBody.data.status,
      interviewers: parsedBody.data.interviewers,
    });

    const populated = await Candidate.findById(candidate._id)
      .populate("jobId", "title department location hiringManagerId")
      .populate("recruiterAssigned", "name email role")
      .populate("createdBy", "name email role")
      .populate("updatedBy", "name email role")
      .populate("stageHistory.changedBy", "name email role");

    return res.status(201).json(
      await normalizeCandidateResponse(populated, { includeNotes: true, viewerUser: req.user })
    );
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const updateCandidateNote = async (req, res) => {
  const parsedBody = candidateNoteSchema.safeParse(req.body);

  if (!parsedBody.success) {
    return res.status(400).json(buildValidationError(parsedBody.error.issues));
  }

  try {
    const candidate = await Candidate.findById(req.params.id);
    if (!candidate) {
      return res.status(404).json({ message: "Candidate not found" });
    }

    if (!(await ensureManageAccess(candidate, req, res))) {
      return;
    }

    const note = await CandidateNote.findOne({ _id: req.params.noteId, candidateId: candidate._id });
    if (!note) {
      return res.status(404).json({ message: "Note not found" });
    }

    note.content = parsedBody.data.content;
    note.mentions = parsedBody.data.mentions.length ? parsedBody.data.mentions : inferMentionsFromContent(parsedBody.data.content);
    note.pinned = parsedBody.data.pinned;
    note.editedAt = new Date();
    await note.save();

    appendActivity(candidate, {
      type: "note",
      title: "Note updated",
      description: "Internal recruiter note edited.",
      actorId: req.user.id,
      actorName: req.user.name || req.user.role,
      meta: { noteId: note._id },
    });
    candidate.updatedBy = req.user.id;
    await candidate.save();

    const populatedNote = await CandidateNote.findById(note._id).populate("authorId", "name email role");
    await recordCandidateAudit(req, candidate, "note-updated", `Updated note on ${candidate.name}`, {
      pinned: parsedBody.data.pinned,
      noteId: note._id,
    });

    await notifyCandidateNote({
      candidate,
      actorId: req.user.id,
      action: "updated",
      noteId: note._id,
    });

    return res.status(200).json(mapNote(populatedNote));
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const deleteCandidateNote = async (req, res) => {
  try {
    const candidate = await Candidate.findById(req.params.id);
    if (!candidate) {
      return res.status(404).json({ message: "Candidate not found" });
    }

    if (!(await ensureManageAccess(candidate, req, res))) {
      return;
    }

    const note = await CandidateNote.findOneAndDelete({ _id: req.params.noteId, candidateId: candidate._id });
    if (!note) {
      return res.status(404).json({ message: "Note not found" });
    }

    candidate.notesCount = Math.max(0, candidate.notesCount - 1);
    candidate.updatedBy = req.user.id;
    appendActivity(candidate, {
      type: "note",
      title: "Note deleted",
      description: "Internal recruiter note removed.",
      actorId: req.user.id,
      actorName: req.user.name || req.user.role,
      meta: { noteId: note._id },
    });
    await candidate.save();

    await recordCandidateAudit(req, candidate, "note-deleted", `Deleted note from ${candidate.name}`, {
      noteId: note._id,
    });

    await notifyCandidateNote({
      candidate,
      actorId: req.user.id,
      action: "deleted",
      noteId: note._id,
    });

    return res.status(200).json({ message: "Note deleted" });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const deleteCandidate = async (req, res) => {
  try {
    const candidate = await Candidate.findById(req.params.id);
    if (!candidate) {
      return res.status(404).json({ message: "Candidate not found" });
    }

    if (!(await ensureManageAccess(candidate, req, res))) {
      return;
    }

    candidate.archived = true;
    candidate.status = "Archived";
    candidate.updatedBy = req.user.id;
    appendActivity(candidate, {
      type: "archived",
      title: "Candidate archived",
      description: "Candidate was archived from the active pipeline.",
      actorId: req.user.id,
      actorName: req.user.name || req.user.role,
    });
    await candidate.save();

    await recordCandidateAudit(req, candidate, "archived", `Archived candidate ${candidate.name}`, {
      status: candidate.status,
    });

    await removeNotificationsForEntity({ entityType: "candidate", entityId: candidate._id });

    return res.status(200).json({ message: "Candidate archived successfully" });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const bulkActionCandidates = async (req, res) => {
  const parsedBody = candidateBulkActionSchema.safeParse(req.body);

  if (!parsedBody.success) {
    return res.status(400).json(buildValidationError(parsedBody.error.issues));
  }

  try {
    const { action, candidateIds, stage, recruiterAssigned, reason } = parsedBody.data;

    if (action === "assign-recruiter" && recruiterAssigned) {
      const recruiter = await ensureAssignableRecruiter(recruiterAssigned);
      if (!recruiter) {
        return res.status(404).json({ message: "Assigned recruiter not found" });
      }
    }

    const candidates = await Candidate.find({ _id: { $in: candidateIds } }).populate(
      "jobId",
      "hiringManagerId"
    );
    const manageChecks = await Promise.all(
      candidates.map(async (candidate) => ({
        candidate,
        allowed: await canManageCandidate(candidate, req.user),
      }))
    );
    const manageableCandidates = manageChecks.filter((item) => item.allowed).map((item) => item.candidate);

    if (manageableCandidates.length === 0) {
      return res.status(403).json({ message: "No candidates available for this action" });
    }

    for (const candidate of manageableCandidates) {
      candidate.updatedBy = req.user.id;
      let auditEntry = null;

      if (action === "move-stage") {
        const previousStage = candidate.stage;
        candidate.stage = stage;
        candidate.status = deriveStatusFromStage(stage, candidate.archived);
        candidate.stageHistory.unshift({
          stage,
          changedBy: req.user.id,
          changedAt: new Date(),
          reason,
        });
        appendActivity(candidate, {
          type: "stage-change",
          title: `Moved to ${stage}`,
          description: reason,
          actorId: req.user.id,
          actorName: req.user.name || req.user.role,
        });
        auditEntry = {
          action: "stage-moved",
          description: `Moved candidate ${candidate.name} to ${stage} in bulk`,
          meta: {
            previousStage,
            nextStage: stage,
            reason,
            bulkAction: true,
          },
        };
      }

      if (action === "archive") {
        candidate.archived = true;
        candidate.status = "Archived";
        appendActivity(candidate, {
          type: "archived",
          title: "Candidate archived",
          description: reason,
          actorId: req.user.id,
          actorName: req.user.name || req.user.role,
        });
        auditEntry = {
          action: "archived",
          description: `Archived candidate ${candidate.name} in bulk`,
          meta: {
            reason,
            bulkAction: true,
          },
        };
      }

      if (action === "reject") {
        const previousStage = candidate.stage;
        candidate.stage = "Rejected";
        candidate.status = "Rejected";
        candidate.stageHistory.unshift({
          stage: "Rejected",
          changedBy: req.user.id,
          changedAt: new Date(),
          reason,
        });
        appendActivity(candidate, {
          type: "stage-change",
          title: "Candidate rejected",
          description: reason,
          actorId: req.user.id,
          actorName: req.user.name || req.user.role,
        });
        auditEntry = {
          action: "stage-moved",
          description: `Rejected candidate ${candidate.name} in bulk`,
          meta: {
            previousStage,
            nextStage: "Rejected",
            reason,
            bulkAction: true,
          },
        };
      }

      if (action === "assign-recruiter") {
        candidate.recruiterAssigned = recruiterAssigned || null;
        appendActivity(candidate, {
          type: "assignment",
          title: recruiterAssigned ? "Recruiter assigned" : "Recruiter unassigned",
          description: reason,
          actorId: req.user.id,
          actorName: req.user.name || req.user.role,
        });
        auditEntry = {
          action: "assigned",
          description: `${recruiterAssigned ? "Assigned" : "Unassigned"} recruiter for ${candidate.name} in bulk`,
          meta: {
            recruiterAssigned,
            reason,
            bulkAction: true,
          },
        };
      }

      await candidate.save();

      if (auditEntry) {
        await recordCandidateAudit(req, candidate, auditEntry.action, auditEntry.description, auditEntry.meta);
      }

      if (action === "archive") {
        await removeNotificationsForEntity({ entityType: "candidate", entityId: candidate._id });
      }

      if (auditEntry?.action === "stage-moved") {
        await notifyCandidateStageChange({
          candidate,
          previousStage: auditEntry.meta?.previousStage || "Applied",
          nextStage: auditEntry.meta?.nextStage || candidate.stage,
          actorId: req.user.id,
          reason,
          bulkAction: true,
        });
      }
    }

    return res.status(200).json({
      message: "Bulk action completed",
      processed: manageableCandidates.length,
      skipped: candidateIds.length - manageableCandidates.length,
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const checkDuplicateCandidate = async (req, res) => {
  const { email = "", jobId = "" } = req.query;

  if (!email || !jobId || !mongoose.Types.ObjectId.isValid(jobId)) {
    return res.status(200).json({ duplicate: null });
  }

  try {
    const duplicate = await Candidate.findOne({
      email: email.toLowerCase(),
      jobId,
      archived: false,
    })
      .populate("jobId", "title department hiringManagerId")
      .populate("recruiterAssigned", "name email role");

    if (!duplicate) {
      return res.status(200).json({ duplicate: null });
    }

    return res.status(200).json({
      duplicate: await normalizeCandidateResponse(duplicate, { viewerUser: req.user }),
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const requestResumeUploadUrl = async (req, res) => {
  const uploadedFile =
    req.files?.resume?.[0] ||
    req.files?.coverLetterFile?.[0] ||
    req.files?.coverLetter?.[0] ||
    req.file;

  if (!uploadedFile) {
    return res.status(400).json({ message: "File is required" });
  }

  const resumePolicy = await getResumeUploadPolicy();
  const resumeValidationError = validateResumeUpload(uploadedFile, resumePolicy);

  if (resumeValidationError) {
    fs.unlink(uploadedFile.path, () => undefined);
    return res.status(400).json({ message: resumeValidationError });
  }

  const kind =
    uploadedFile.fieldname === "coverLetter" || uploadedFile.fieldname === "coverLetterFile"
      ? "coverLetter"
      : "resume";
  const fileMeta = {
    filename: uploadedFile.originalname,
    size: uploadedFile.size,
    mimeType: uploadedFile.mimetype,
  };

  return res.status(200).json({
    fileUrl: `${getPublicBaseUrl(req)}/uploads/resumes/${uploadedFile.filename}`,
    resumeMeta: fileMeta,
    coverLetterMeta: kind === "coverLetter" ? fileMeta : undefined,
    kind,
  });
};

const unlinkUploadedFiles = (files = []) => {
  files.filter(Boolean).forEach((file) => {
    fs.unlink(file.path, () => undefined);
  });
};

const applyToJobPublic = async (req, res) => {
  const resumeFile = req.files?.resume?.[0] || (req.file?.fieldname === "resume" ? req.file : null);
  const coverLetterFile =
    req.files?.coverLetterFile?.[0] ||
    req.files?.coverLetter?.[0] ||
    (req.file?.fieldname === "coverLetter" || req.file?.fieldname === "coverLetterFile" ? req.file : null);
  const uploadedFiles = [resumeFile, coverLetterFile].filter(Boolean);

  if (!resumeFile) {
    unlinkUploadedFiles(uploadedFiles);
    return res.status(400).json({ message: "Resume file is required" });
  }

  const parsedBody = publicCandidateApplicationSchema.safeParse(normalizePublicApplyMultipartBody(req.body));

  if (!parsedBody.success) {
    unlinkUploadedFiles(uploadedFiles);
    return res.status(400).json(buildValidationError(parsedBody.error.issues));
  }

  try {
    const resumePolicy = await getResumeUploadPolicy();
    const resumeValidationError = validateResumeUpload(resumeFile, resumePolicy);

    if (resumeValidationError) {
      unlinkUploadedFiles(uploadedFiles);
      return res.status(400).json({ message: resumeValidationError });
    }

    if (coverLetterFile) {
      const coverLetterValidationError = validateResumeUpload(coverLetterFile, resumePolicy);
      if (coverLetterValidationError) {
        unlinkUploadedFiles(uploadedFiles);
        return res.status(400).json({ message: coverLetterValidationError.replace(/^Resume/, "Cover letter") });
      }
    }

    const job = await Job.findById(req.params.jobId).populate("createdBy", "name email role");

    if (!job || job.archived || job.status !== "open" || job.visibility !== "public") {
      unlinkUploadedFiles(uploadedFiles);
      return res.status(404).json({ message: "This job is not accepting public applications" });
    }

    if (job.requireCoverLetter && !coverLetterFile) {
      unlinkUploadedFiles(uploadedFiles);
      return res.status(400).json({ message: "Cover letter file is required for this job" });
    }

    const applicantCapacity = await assertJobAcceptsNewApplicant(job);
    if (!applicantCapacity.allowed) {
      unlinkUploadedFiles(uploadedFiles);
      return res.status(403).json({ message: applicantCapacity.message });
    }

    const payload = parsedBody.data;
    const email = payload.email.trim().toLowerCase();
    const fullName = `${payload.firstName.trim()} ${payload.lastName.trim()}`.trim();

    const duplicate = await Candidate.findOne({
      email,
      jobId: job._id,
      archived: false,
    }).select("_id name stage");

    if (duplicate) {
      unlinkUploadedFiles(uploadedFiles);
      return res.status(409).json({
        message: "An application with this email already exists for this role",
      });
    }

    const resumeUrl = `${getPublicBaseUrl(req)}/uploads/resumes/${resumeFile.filename}`;
    const coverLetterUrl = coverLetterFile
      ? `${getPublicBaseUrl(req)}/uploads/resumes/${coverLetterFile.filename}`
      : "";
    const aiState = deriveAIStateForPayload({ resumeUrl });
    const normalizeTagList = (items = []) =>
      items.map((item) => String(item || "").trim()).filter(Boolean);

    const education = (payload.education || [])
      .map((entry) => {
        const degree = String(entry.degree || "").trim();
        const college = String(entry.college || "").trim();
        const rawYear = entry.year;
        let year = null;

        if (typeof rawYear === "number" && !Number.isNaN(rawYear)) {
          year = rawYear;
        } else if (rawYear !== null && rawYear !== undefined && String(rawYear).trim() !== "") {
          const parsed = Number(rawYear);
          year = Number.isNaN(parsed) ? null : parsed;
        }

        return { degree, college, year };
      })
      .filter(
        (entry) =>
          entry.degree || entry.college || (typeof entry.year === "number" && !Number.isNaN(entry.year))
      );

    const assignedJobRecruiter = job.hiringManagerId
      ? await ensureAssignableRecruiter(toComparableId(job.hiringManagerId))
      : null;

    const candidate = await Candidate.create({
      name: fullName,
      email,
      phone: payload.phone,
      altPhone: payload.altPhone,
      location: payload.location,
      linkedin: payload.linkedin,
      portfolio: payload.portfolio,
      currentCompany: payload.currentCompany,
      currentRole: payload.currentRole,
      referredBy: payload.referredBy,
      expectedSalary: payload.expectedSalary,
      noticePeriod: payload.noticePeriod,
      workAuthorization: payload.workAuthorization,
      skills: normalizeTagList(payload.skills),
      certifications: normalizeTagList(payload.certifications),
      languages: normalizeTagList(payload.languages),
      education,
      experience: {
        years: typeof payload.experienceYears === "number" ? payload.experienceYears : 0,
        months: typeof payload.experienceMonths === "number" ? payload.experienceMonths : 0,
      },
      jobId: job._id,
      department: job.department,
      recruiterAssigned: assignedJobRecruiter?._id || null,
      source: "portal",
      resumeUrl,
      resumeMeta: {
        filename: resumeFile.originalname,
        size: resumeFile.size,
        mimeType: resumeFile.mimetype,
      },
      coverLetter: payload.coverLetter,
      coverLetterUrl,
      coverLetterMeta: coverLetterFile
        ? {
            filename: coverLetterFile.originalname,
            size: coverLetterFile.size,
            mimeType: coverLetterFile.mimetype,
          }
        : {
            filename: "",
            size: 0,
            mimeType: "",
          },
      stage: "Applied",
      status: "Active",
      createdBy: job.createdBy?._id || job.createdBy || null,
      updatedBy: job.createdBy?._id || job.createdBy || null,
      stageHistory: [
        {
          stage: "Applied",
          changedBy: job.createdBy?._id || job.createdBy,
          changedAt: new Date(),
          reason: "Candidate applied through public job page",
        },
      ],
      activityLog: [
        {
          type: "created",
          title: "Candidate applied",
          description: `${fullName} applied to ${job.title} through the public job page.`,
          actorId: job.createdBy?._id || job.createdBy,
          actorName: "Public application",
          createdAt: new Date(),
          meta: {
            source: "portal",
          },
        },
        ...(assignedJobRecruiter
          ? [
              {
                type: "assignment",
                title: "Recruiter assigned",
                description: `Automatically assigned to the hiring manager for ${job.title}.`,
                actorId: job.createdBy?._id || job.createdBy,
                actorName: "System",
                createdAt: new Date(),
                meta: {
                  recruiterAssigned: assignedJobRecruiter._id,
                  source: "job-hiring-manager",
                },
              },
            ]
          : []),
      ],
      ...aiState,
    });

    if (candidate.resumeUrl) {
      await queueCandidateResumeScoring(candidate._id.toString());
    }

    await createAuditLog({
      req,
      action: "created",
      category: "candidates",
      entity: {
        type: "candidate",
        id: candidate._id,
        label: candidate.name,
      },
      description: `Public application received for ${job.title}`,
      meta: {
        email: candidate.email,
        jobId: job._id,
        jobTitle: job.title,
      },
    });

    await notifyNewApplication({
      candidate,
      job,
    });

    await sendJobApplicationReceivedEmail({
      candidate,
      job,
    });

    await closeJobIfApplicantLimitReached(job, req);

    return res.status(201).json({
      message: "Application submitted successfully",
      candidateId: candidate._id,
      candidateName: candidate.name,
      jobTitle: job.title,
    });
  } catch (error) {
    unlinkUploadedFiles(uploadedFiles);
    return res.status(500).json({ message: error.message });
  }
};

const rescoreCandidate = async (req, res) => {
  try {
    const candidate = await Candidate.findById(req.params.id);
    if (!candidate) {
      return res.status(404).json({ message: "Candidate not found" });
    }

    if (!(await ensureManageAccess(candidate, req, res))) {
      return;
    }

    if (!candidate.resumeUrl) {
      return res.status(400).json({ message: "Upload a resume before requesting AI scoring" });
    }

    const resumeScoringValidationError = getResumeScoringValidationError(candidate);
    if (resumeScoringValidationError) {
      return res.status(400).json({ message: resumeScoringValidationError });
    }

    await queueCandidateResumeScoring(candidate._id.toString());

    const refreshedCandidate = await Candidate.findById(candidate._id)
      .populate("jobId", "title department location hiringManagerId")
    return res.status(202).json(
      await normalizeCandidateResponse(refreshedCandidate, { includeNotes: true, viewerUser: req.user })
    );
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const rescoreCandidatesForJob = async (req, res) => {
  try {
    const job = await Job.findById(req.params.jobId).select("title archived");
    if (!job || job.archived) {
      return res.status(404).json({ message: "Job not found" });
    }

    const candidates = await Candidate.find({
      jobId: job._id,
      archived: false,
    })
      .select("name resumeUrl resumeMeta recruiterAssigned createdBy jobId")
      .populate("jobId", "hiringManagerId");

    const manageChecks = await Promise.all(
      candidates.map(async (candidate) => ({
        candidate,
        allowed: await canManageCandidate(candidate, req.user),
      }))
    );
    const manageableCandidates = manageChecks.filter((item) => item.allowed).map((item) => item.candidate);

    const queuedCandidates = [];
    const skipped = [];

    for (const candidate of manageableCandidates) {
      if (!candidate.resumeUrl) {
        skipped.push({
          candidateId: candidate._id.toString(),
          candidateName: candidate.name,
          reason: "missing-resume",
        });
        continue;
      }

      const resumeScoringValidationError = getResumeScoringValidationError(candidate);
      if (resumeScoringValidationError) {
        skipped.push({
          candidateId: candidate._id.toString(),
          candidateName: candidate.name,
          reason: "unsupported-resume",
        });
        continue;
      }

      queuedCandidates.push(candidate);
    }

    await Promise.all(queuedCandidates.map((candidate) => queueCandidateResumeScoring(candidate._id.toString())));

    await createAuditLog({
      req,
      action: "job-candidates-rescored",
      category: "candidates",
      entity: {
        type: "job",
        id: job._id,
        label: job.title,
      },
      description: `Queued AI scoring for ${queuedCandidates.length} candidates on ${job.title}`,
      meta: {
        jobId: job._id,
        queuedCount: queuedCandidates.length,
        skippedCount: skipped.length,
        skipped,
      },
    });

    return res.status(202).json({
      message:
        queuedCandidates.length > 0
          ? `Queued AI scoring for ${queuedCandidates.length} candidate${queuedCandidates.length === 1 ? "" : "s"}`
          : "No candidates were eligible for AI scoring",
      jobId: job._id,
      jobTitle: job.title,
      queuedCount: queuedCandidates.length,
      skippedCount: skipped.length,
      skipped,
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

module.exports = {
  addCandidateNote,
  addCandidateInterview,
  applyToJobPublic,
  assignCandidate,
  bulkActionCandidates,
  checkDuplicateCandidate,
  createCandidate,
  deleteCandidate,
  deleteCandidateNote,
  getCandidateById,
  getCandidatesMeta,
  getCandidates,
  requestResumeUploadUrl,
  rescoreCandidate,
  rescoreCandidatesForJob,
  updateCandidate,
  updateCandidateNote,
  updateCandidateStage,
};
