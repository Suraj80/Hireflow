import { ChangeEvent, useEffect, useMemo, useState } from "react";
import { Briefcase, CheckCircle, Clock3, LoaderCircle, MapPin, Upload, Zap } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { candidatesApi } from "@/features/candidates/api";
import { jobsApi } from "@/features/jobs/api";
import {
  employmentTypeLabels,
  formatAbsoluteDate,
  formatJobLocation,
  formatJobSalary,
} from "@/features/jobs/helpers";
import { PublicJob } from "@/features/jobs/types";

type ApplyFormState = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  linkedin: string;
  coverLetter: string;
  resume: File | null;
  coverLetterFile: File | null;
};

const defaultFormState: ApplyFormState = {
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  linkedin: "",
  coverLetter: "",
  resume: null,
  coverLetterFile: null,
};

export default function JobApplicationPage() {
  const { jobId = "" } = useParams();
  const [job, setJob] = useState<PublicJob | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<{
    candidateName: string;
    jobTitle: string;
    statusToken: string;
  } | null>(null);
  const [form, setForm] = useState<ApplyFormState>(defaultFormState);
  const tags = Array.isArray(job?.tags) ? job.tags : [];
  const skills = Array.isArray(job?.skills) ? job.skills : [];
  const requiresCoverLetter = Boolean(job?.requireCoverLetter);
  const applicationsOpen = job?.applicationsOpen !== false;
  const applicantLimitLabel =
    typeof job?.maxApplicants === "number" && job.maxApplicants > 0
      ? `${job.applicantsCount ?? 0} / ${job.maxApplicants} applicants`
      : null;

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

  const resumeLabel = useMemo(() => {
    if (!form.resume) {
      return "Drop your resume here or click to upload";
    }

    return `${form.resume.name} | ${Math.round(form.resume.size / 1024)} KB`;
  }, [form.resume]);

  const coverLetterLabel = useMemo(() => {
    if (!form.coverLetterFile) {
      return "Drop your cover letter here or click to upload";
    }

    return `${form.coverLetterFile.name} | ${Math.round(form.coverLetterFile.size / 1024)} KB`;
  }, [form.coverLetterFile]);

  const handleFieldChange =
    (field: Exclude<keyof ApplyFormState, "resume" | "coverLetterFile">) =>
    (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setForm((current) => ({ ...current, [field]: event.target.value }));
    };

  const handleSubmit = async () => {
    if (!applicationsOpen) {
      setError("This role is no longer accepting applications.");
      return;
    }

    if (!form.firstName.trim() || !form.lastName.trim() || !form.email.trim() || !form.resume) {
      setError("First name, last name, email, and resume are required.");
      return;
    }

    if (requiresCoverLetter && !form.coverLetterFile) {
      setError("Cover letter file is required for this job.");
      return;
    }

    try {
      setSubmitting(true);
      setError(null);
      const response = await candidatesApi.applyPublic(jobId, {
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        linkedin: form.linkedin.trim(),
        coverLetter: form.coverLetter.trim(),
        resume: form.resume,
        coverLetterFile: form.coverLetterFile,
      });

      setSubmitted({
        candidateName: response.candidateName,
        jobTitle: response.jobTitle,
        statusToken: response.statusToken,
      });
      setForm(defaultFormState);
    } catch (submitError) {
      const message =
        (submitError as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        (submitError instanceof Error ? submitError.message : "Unable to submit application");
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <Card className="max-w-md w-full border border-border animate-scale-in">
          <CardContent className="p-8 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-success/10 mx-auto mb-4">
              <CheckCircle className="h-8 w-8 text-success" />
            </div>
            <h2 className="text-xl font-bold mb-2">Application Submitted</h2>
            <p className="text-muted-foreground text-sm mb-2">
              {submitted.candidateName} has been submitted for {submitted.jobTitle}.
            </p>
            <p className="text-muted-foreground text-sm mb-6">
              You can track progress anytime from the public status page.
            </p>
            <div className="flex flex-col gap-3">
              <Link to={`/status/${submitted.statusToken}`}>
                <Button className="w-full">Track Application Status</Button>
              </Link>
              <Link to="/">
                <Button variant="outline" className="w-full">
                  Back to Home
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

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
          <>
            <Card className="border border-border mb-6">
              <CardContent className="p-6">
                <div className="flex flex-wrap gap-2">
                  <Badge variant="secondary">{job.department}</Badge>
                  {tags.slice(0, 3).map((tag) => (
                    <Badge key={tag} variant="outline">
                      {tag}
                    </Badge>
                  ))}
                </div>
                <h1 className="mt-4 text-2xl font-bold">{job.title}</h1>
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
                <p className="mt-4 text-sm font-medium text-foreground">{formatJobSalary(job)}</p>
                <div className="mt-5">
                  <p className="text-sm font-semibold uppercase tracking-[0.2em] text-muted-foreground">Requirements</p>
                  <div
                    className="prose prose-sm mt-3 max-w-none prose-headings:font-semibold prose-headings:first:mt-0 prose-p:my-0 prose-p:leading-6 prose-li:my-0 prose-li:leading-6 prose-ul:my-2 prose-ol:my-2 [&_li>p]:my-0"
                    dangerouslySetInnerHTML={{
                      __html:
                        job.requirementsHTML ||
                        job.descriptionHTML ||
                        "<p>No requirements added.</p>",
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
              </CardContent>
            </Card>

            <Card className="border border-border">
              <CardHeader>
                <CardTitle className="text-lg">Apply for this Position</CardTitle>
                {applicantLimitLabel ? (
                  <p className="text-sm text-muted-foreground">{applicantLimitLabel}</p>
                ) : null}
              </CardHeader>
              <CardContent className="space-y-4">
                {!applicationsOpen ? (
                  <p className="rounded-xl border border-border bg-muted/30 p-4 text-sm text-muted-foreground">
                    This role has reached its applicant limit and is no longer accepting applications.
                  </p>
                ) : null}
                <fieldset disabled={!applicationsOpen || submitting} className="space-y-4 disabled:opacity-60">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="fname">First Name *</Label>
                    <Input
                      id="fname"
                      placeholder="John"
                      className="mt-1.5"
                      value={form.firstName}
                      onChange={handleFieldChange("firstName")}
                    />
                  </div>
                  <div>
                    <Label htmlFor="lname">Last Name *</Label>
                    <Input
                      id="lname"
                      placeholder="Doe"
                      className="mt-1.5"
                      value={form.lastName}
                      onChange={handleFieldChange("lastName")}
                    />
                  </div>
                </div>
                <div>
                  <Label htmlFor="email">Email *</Label>
                  <Input
                    id="email"
                    type="email"
                    placeholder="john@example.com"
                    className="mt-1.5"
                    value={form.email}
                    onChange={handleFieldChange("email")}
                  />
                </div>
                <div>
                  <Label htmlFor="phone">Phone</Label>
                  <Input
                    id="phone"
                    placeholder="9876543210"
                    className="mt-1.5"
                    value={form.phone}
                    onChange={handleFieldChange("phone")}
                  />
                </div>
                <div>
                  <Label htmlFor="linkedin">LinkedIn Profile</Label>
                  <Input
                    id="linkedin"
                    placeholder="https://linkedin.com/in/..."
                    className="mt-1.5"
                    value={form.linkedin}
                    onChange={handleFieldChange("linkedin")}
                  />
                </div>
                <div>
                  <Label>Resume *</Label>
                  <label className="mt-1.5 block cursor-pointer border-2 border-dashed border-border rounded-xl p-8 text-center hover:border-primary/50 transition-colors">
                    <Upload className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
                    <p className="text-sm text-muted-foreground">{resumeLabel}</p>
                    <p className="text-xs text-muted-foreground mt-1">PDF or DOCX up to 5MB</p>
                    <input
                      type="file"
                      accept=".pdf,.docx"
                      className="sr-only"
                      onChange={(event) => {
                        const file = event.target.files?.[0] || null;
                        setForm((current) => ({ ...current, resume: file }));
                      }}
                    />
                  </label>
                </div>
                {requiresCoverLetter && (
                  <div>
                    <Label>Cover Letter *</Label>
                    <label className="mt-1.5 block cursor-pointer border-2 border-dashed border-border rounded-xl p-8 text-center hover:border-primary/50 transition-colors">
                      <Upload className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
                      <p className="text-sm text-muted-foreground">{coverLetterLabel}</p>
                      <p className="text-xs text-muted-foreground mt-1">PDF or DOCX up to 5MB</p>
                      <input
                        type="file"
                        accept=".pdf,.docx"
                        className="sr-only"
                        onChange={(event) => {
                          const file = event.target.files?.[0] || null;
                          setForm((current) => ({ ...current, coverLetterFile: file }));
                        }}
                      />
                    </label>
                  </div>
                )}
                {error && <p className="text-sm text-destructive">{error}</p>}
                <Button
                  className="w-full gradient-primary text-primary-foreground border-0 h-11"
                  disabled={!applicationsOpen || submitting}
                  onClick={() => void handleSubmit()}
                >
                  {submitting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : "Submit Application"}
                </Button>
                </fieldset>
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </div>
  );
}
