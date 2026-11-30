import { format, formatDistanceToNowStrict, isValid } from "date-fns";
import { EmploymentType, Job, JobStatus, WorkMode } from "@/features/jobs/types";

export const employmentTypeLabels: Record<EmploymentType, string> = {
  "full-time": "Full-time",
  "part-time": "Part-time",
  contract: "Contract",
  internship: "Internship",
};

export const statusLabels: Record<JobStatus, string> = {
  draft: "Draft",
  open: "Open",
  closed: "Closed",
};

export const workModeLabels: Record<WorkMode, string> = {
  onsite: "Onsite",
  hybrid: "Hybrid",
  remote: "Remote",
};

export const formatJobLocation = (job: Pick<Job, "location" | "workMode" | "remote">) => {
  const workMode = job.workMode || (job.remote ? "remote" : "onsite");
  return `${job.location} | ${workModeLabels[workMode]}`;
};

export const isJobSalaryPublic = (job: Pick<Job, "salaryMin" | "salaryMax" | "showSalary">) =>
  job.showSalary && (job.salaryMin !== null || job.salaryMax !== null);

export const formatJobSalary = (job: Pick<Job, "salaryMin" | "salaryMax" | "currency" | "showSalary">) => {
  if (!isJobSalaryPublic(job)) {
    return "Not disclosed";
  }

  const formatter = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: job.currency || "USD",
    maximumFractionDigits: 0,
  });

  if (job.salaryMin !== null && job.salaryMax !== null) {
    return `${formatter.format(job.salaryMin)} - ${formatter.format(job.salaryMax)}`;
  }

  if (job.salaryMin !== null) {
    return `From ${formatter.format(job.salaryMin)}`;
  }

  return `Up to ${formatter.format(job.salaryMax ?? 0)}`;
};

export const formatAbsoluteDate = (value: string | null) => {
  if (!value) {
    return "No deadline";
  }

  const date = new Date(value);
  return isValid(date) ? format(date, "MMM d, yyyy") : "Invalid date";
};

export const formatRelativeDate = (value: string) => {
  const date = new Date(value);
  return isValid(date) ? formatDistanceToNowStrict(date, { addSuffix: true }) : "Invalid date";
};

/** Shared typography for job requirements HTML (editor + read-only views). */
export const jobRequirementsProseClassName =
  "prose prose-sm max-w-none text-foreground prose-headings:font-semibold prose-headings:text-foreground prose-headings:first:mt-0 prose-h1:mt-4 prose-h1:mb-1.5 prose-h2:mt-4 prose-h2:mb-1 prose-h3:mt-3 prose-h3:mb-1 prose-p:my-0 prose-p:leading-6 prose-p:text-foreground prose-strong:text-foreground prose-li:my-0 prose-li:leading-6 prose-li:text-foreground prose-ul:my-1 prose-ol:my-1 [&_li>p]:my-0 [&_h1+p]:mt-0 [&_h2+p]:mt-0 [&_h3+p]:mt-0 [&_h2+ul]:mt-1 [&_h2+ol]:mt-1";
