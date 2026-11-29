import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { StatusBadge } from "@/features/jobs/components/StatusBadge";
import {
  employmentTypeLabels,
  formatAbsoluteDate,
  formatJobLocation,
  formatJobSalary,
} from "@/features/jobs/helpers";
import { Job } from "@/features/jobs/types";
import { Copy, Globe, Users } from "lucide-react";
import { toast } from "sonner";

type JobDetailsContentProps = {
  job: Job;
};

export function JobDetailsContent({ job }: JobDetailsContentProps) {
  const skills = Array.isArray(job.skills) ? job.skills : [];
  const applyUrl = `${window.location.origin}/apply/${job.id}`;
  const showPublicApplyUrl = job.visibility === "public" && job.status === "open";

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{job.title}</h1>
          <p className="mt-1 text-muted-foreground">{job.department}</p>
        </div>
        <StatusBadge status={job.status} />
      </div>

      <div className="grid gap-3 rounded-3xl border border-border bg-muted/20 p-4 md:grid-cols-2 xl:grid-cols-3">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Employment</p>
          <p className="mt-1 font-medium">{employmentTypeLabels[job.type]}</p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Location</p>
          <p className="mt-1 font-medium">{formatJobLocation(job)}</p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Deadline</p>
          <p className="mt-1 font-medium">{formatAbsoluteDate(job.deadline)}</p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Applicants</p>
          <p className="mt-1 flex items-center gap-2 font-medium">
            <Users className="h-4 w-4 text-primary" />{" "}
            {typeof job.maxApplicants === "number" && job.maxApplicants > 0
              ? `${job.applicantsCount} / ${job.maxApplicants}`
              : job.applicantsCount}
          </p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Salary Range</p>
          <p className="mt-1 font-medium">{formatJobSalary(job)}</p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Visibility</p>
          <p className="mt-1 font-medium capitalize">{job.visibility}</p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Cover Letter</p>
          <p className="mt-1 font-medium">{job.requireCoverLetter ? "Required" : "Optional"}</p>
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.2fr_0.8fr]">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-[0.2em] text-muted-foreground">Requirements</h2>
          <div
            className="prose prose-sm mt-4 max-w-none prose-headings:font-semibold prose-headings:first:mt-0 prose-p:my-0 prose-p:leading-6 prose-p:text-justify prose-li:my-0 prose-li:leading-6 prose-ul:my-2 prose-ol:my-2 [&_li>p]:my-0 [&_li>p]:text-justify"
            dangerouslySetInnerHTML={{
              __html: job.requirementsHTML || job.descriptionHTML || "<p>No requirements added</p>",
            }}
          />
          <div className="mt-5">
            <p className="text-sm font-medium">Skills</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {skills.length ? (
                skills.map((skill) => (
                  <Badge key={skill} variant="secondary">
                    {skill}
                  </Badge>
                ))
              ) : (
                <span className="text-sm text-muted-foreground">No skills added</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {showPublicApplyUrl ? (
        <div className="rounded-3xl border border-border bg-card p-4">
          <div className="flex items-center gap-2 text-sm font-medium">
            <Globe className="h-4 w-4 text-primary" />
            Public apply URL
          </div>
          <p className="mt-3 break-all text-sm text-muted-foreground">{applyUrl}</p>
          <Button
            type="button"
            variant="outline"
            className="mt-4 w-full rounded-2xl"
            onClick={async () => {
              await navigator.clipboard.writeText(applyUrl);
              toast.success("Public URL copied");
            }}
          >
            <Copy className="mr-2 h-4 w-4" />
            Copy apply link
          </Button>
        </div>
      ) : null}
    </div>
  );
}
