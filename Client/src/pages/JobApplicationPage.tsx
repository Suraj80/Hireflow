import { useEffect, useState } from "react";
import { Briefcase, Clock3, LoaderCircle, MapPin, Zap } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { jobsApi } from "@/features/jobs/api";
import {
  employmentTypeLabels,
  formatAbsoluteDate,
  formatJobLocation,
  formatJobSalary,
  isJobSalaryPublic,
  jobRequirementsProseClassName,
} from "@/features/jobs/helpers";
import { PublicJob } from "@/features/jobs/types";

export default function JobApplicationPage() {
  const { jobId = "" } = useParams();
  const [job, setJob] = useState<PublicJob | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const tags = Array.isArray(job?.tags) ? job.tags : [];
  const skills = Array.isArray(job?.skills) ? job.skills : [];
  const applicationsOpen = job?.applicationsOpen !== false;
  const applyFormPath = `/apply/${jobId}/form`;

  useEffect(() => {
    const loadJob = async () => {
      try {
        setLoading(true);
        const response = await jobsApi.getPublicById(jobId);
        setJob(response);
        setError(null);
      } catch (loadError) {
        const message =
          (loadError as { response?: { data?: { message?: string } } })?.response?.data?.message ||
          "This job is unavailable";
        setError(message);
      } finally {
        setLoading(false);
      }
    };

    void loadJob();
  }, [jobId]);

  return (
    <div className="min-h-screen bg-background">
      <nav className="border-b border-border bg-card/80 backdrop-blur-sm">
        <div className="container flex h-14 items-center">
          <Link to="/" className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg gradient-primary">
              <Zap className="h-3.5 w-3.5 text-primary-foreground" />
            </div>
            <span className="font-bold">HireFlow</span>
          </Link>
        </div>
      </nav>

      <div className="container max-w-2xl py-12">
        {loading ? (
          <Card className="border border-border">
            <CardContent className="flex items-center gap-3 p-8 text-muted-foreground">
              <LoaderCircle className="h-5 w-5 animate-spin" />
              Loading job details...
            </CardContent>
          </Card>
        ) : error && !job ? (
          <Card className="border border-border">
            <CardContent className="p-8">
              <h1 className="text-xl font-semibold">Job unavailable</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {error || "This role is not publicly accessible."}
              </p>
            </CardContent>
          </Card>
        ) : !job ? null : (
          <Card className="border border-border">
            <CardContent className="p-6">
              {tags.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {tags.slice(0, 3).map((tag) => (
                    <Badge key={tag} variant="outline">
                      {tag}
                    </Badge>
                  ))}
                </div>
              ) : null}
              <p className={`text-sm font-medium text-muted-foreground${tags.length > 0 ? " mt-4" : ""}`}>
                {job.companyName}
              </p>
              <h1 className="mt-1 text-2xl font-bold">{job.title}</h1>
              <div className="mt-3 flex flex-wrap gap-4 text-sm text-muted-foreground">
                <span className="flex items-center gap-1">
                  <MapPin className="h-4 w-4" /> {formatJobLocation(job)}
                </span>
                <span className="flex items-center gap-1">
                  <Briefcase className="h-4 w-4" /> {employmentTypeLabels[job.type]}
                </span>
                <span className="flex items-center gap-1">
                  <Clock3 className="h-4 w-4" /> {formatAbsoluteDate(job.deadline)}
                </span>
              </div>
              {isJobSalaryPublic(job) ? (
                <p className="mt-4 text-sm font-medium text-foreground">{formatJobSalary(job)}</p>
              ) : null}
              <div className="mt-5">
                <div
                  className={jobRequirementsProseClassName}
                  dangerouslySetInnerHTML={{
                    __html:
                      job.requirementsHTML || job.descriptionHTML || "<p>No requirements added.</p>",
                  }}
                />
              </div>
              <div className="mt-6">
                <p className="text-sm font-semibold uppercase tracking-[0.2em] text-muted-foreground">Skills</p>
                <div className="mt-3 flex flex-wrap gap-2">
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
              <div className="mt-8 flex flex-wrap items-center justify-end gap-3">
                {!applicationsOpen ? (
                  <p className="text-sm text-muted-foreground">
                    This role is no longer accepting applications.
                  </p>
                ) : null}
                {applicationsOpen ? (
                  <Button asChild size="default" className="min-w-[7.5rem] rounded-lg px-8">
                    <Link to={applyFormPath}>Apply</Link>
                  </Button>
                ) : (
                  <Button disabled size="default" variant="secondary" className="min-w-[7.5rem] rounded-lg px-8">
                    Applications closed
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}