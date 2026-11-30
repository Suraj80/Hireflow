import { ChangeEvent, useEffect, useMemo, useState } from "react";
import { ArrowLeft, CheckCircle, LoaderCircle, Upload, Zap } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { candidatesApi } from "@/features/candidates/api";
import { candidateWorkAuthorizationOptions } from "@/features/candidates/schema";
import { jobsApi } from "@/features/jobs/api";
import { PublicJob } from "@/features/jobs/types";

type ApplyFormState = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  altPhone: string;
  location: string;
  linkedin: string;
  portfolio: string;
  currentCompany: string;
  currentRole: string;
  referredBy: string;
  expectedSalary: string;
  noticePeriod: string;
  workAuthorization: string;
  coverLetter: string;
  resume: File | null;
  coverLetterFile: File | null;
};

const defaultFormState: ApplyFormState = {
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  altPhone: "",
  location: "",
  linkedin: "",
  portfolio: "",
  currentCompany: "",
  currentRole: "",
  referredBy: "",
  expectedSalary: "",
  noticePeriod: "",
  workAuthorization: "",
  coverLetter: "",
  resume: null,
  coverLetterFile: null,
};

const fieldClassName = "mt-1.5 h-11 rounded-2xl";

export default function JobApplyFormPage() {
  const { jobId = "" } = useParams();
  const navigate = useNavigate();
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
  const requiresCoverLetter = Boolean(job?.requireCoverLetter);
  const applicationsOpen = job?.applicationsOpen !== false;
  const jobDetailPath = `/apply/${jobId}`;

  useEffect(() => {
    const loadJob = async () => {
      try {
        setLoading(true);
        const response = await jobsApi.getPublicById(jobId);
        setJob(response);
        setError(null);
        if (response.applicationsOpen === false) {
          navigate(`/apply/${jobId}`, { replace: true });
        }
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
  }, [jobId, navigate]);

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
    (field: Exclude<keyof ApplyFormState, "resume" | "coverLetterFile" | "workAuthorization">) =>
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

    const parsedSalary = form.expectedSalary.trim() === "" ? null : Number(form.expectedSalary);
    if (parsedSalary !== null && (Number.isNaN(parsedSalary) || parsedSalary < 0)) {
      setError("Enter a valid expected salary.");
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
        altPhone: form.altPhone.trim(),
        location: form.location.trim(),
        linkedin: form.linkedin.trim(),
        portfolio: form.portfolio.trim(),
        currentCompany: form.currentCompany.trim(),
        currentRole: form.currentRole.trim(),
        referredBy: form.referredBy.trim(),
        expectedSalary: parsedSalary,
        noticePeriod: form.noticePeriod.trim(),
        workAuthorization: form.workAuthorization,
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
        (submitError as { response?: { data?: { message?: string; errors?: { message?: string }[] } } })
          ?.response?.data?.errors?.[0]?.message ||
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

      <div className="container max-w-3xl py-12">
        {loading ? (
          <Card className="border border-border">
            <CardContent className="flex items-center gap-3 p-8 text-muted-foreground">
              <LoaderCircle className="h-5 w-5 animate-spin" />
              Loading...
            </CardContent>
          </Card>
        ) : error && !job ? (
          <Card className="border border-border">
            <CardContent className="p-8">
              <h1 className="text-xl font-semibold">Job unavailable</h1>
              <p className="mt-2 text-sm text-muted-foreground">{error}</p>
              <Link to={jobDetailPath} className="mt-4 inline-block text-sm text-primary hover:underline">
                Back to job details
              </Link>
            </CardContent>
          </Card>
        ) : !job ? null : (
          <Card className="border border-border">
            <CardHeader className="space-y-3">
              <Link
                to={jobDetailPath}
                className="inline-flex items-center gap-1 text-sm text-muted-foreground transition hover:text-foreground"
              >
                <ArrowLeft className="h-4 w-4" />
                Back to job details
              </Link>
              <CardTitle className="text-lg">Apply for {job.title}</CardTitle>
              <p className="text-sm text-muted-foreground">{job.companyName}</p>
            </CardHeader>
            <CardContent className="space-y-8">
              <fieldset disabled={!applicationsOpen || submitting} className="space-y-8 disabled:opacity-60">
                <section className="space-y-4">
                  <div>
                    <h2 className="text-base font-semibold">Basic information</h2>
                    <p className="text-sm text-muted-foreground">Contact details used for this application.</p>
                  </div>
                  <div className="grid gap-4 md:grid-cols-2">
                    <div>
                      <Label htmlFor="fname">First name *</Label>
                      <Input
                        id="fname"
                        placeholder="John"
                        className={fieldClassName}
                        value={form.firstName}
                        onChange={handleFieldChange("firstName")}
                      />
                    </div>
                    <div>
                      <Label htmlFor="lname">Last name *</Label>
                      <Input
                        id="lname"
                        placeholder="Doe"
                        className={fieldClassName}
                        value={form.lastName}
                        onChange={handleFieldChange("lastName")}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <Label htmlFor="email">Email *</Label>
                      <Input
                        id="email"
                        type="email"
                        placeholder="john@example.com"
                        className={fieldClassName}
                        value={form.email}
                        onChange={handleFieldChange("email")}
                      />
                    </div>
                    <div>
                      <Label htmlFor="phone">Phone</Label>
                      <Input
                        id="phone"
                        placeholder="98765 43210"
                        className={fieldClassName}
                        value={form.phone}
                        onChange={handleFieldChange("phone")}
                      />
                    </div>
                    <div>
                      <Label htmlFor="altPhone">Alternate phone</Label>
                      <Input
                        id="altPhone"
                        placeholder="91234 56789"
                        className={fieldClassName}
                        value={form.altPhone}
                        onChange={handleFieldChange("altPhone")}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <Label htmlFor="location">Current location</Label>
                      <Input
                        id="location"
                        placeholder="Pune, India"
                        className={fieldClassName}
                        value={form.location}
                        onChange={handleFieldChange("location")}
                      />
                    </div>
                    <div>
                      <Label htmlFor="linkedin">LinkedIn URL</Label>
                      <Input
                        id="linkedin"
                        placeholder="https://linkedin.com/in/..."
                        className={fieldClassName}
                        value={form.linkedin}
                        onChange={handleFieldChange("linkedin")}
                      />
                    </div>
                    <div>
                      <Label htmlFor="portfolio">Portfolio URL</Label>
                      <Input
                        id="portfolio"
                        placeholder="https://portfolio.site"
                        className={fieldClassName}
                        value={form.portfolio}
                        onChange={handleFieldChange("portfolio")}
                      />
                    </div>
                  </div>
                </section>

                <section className="space-y-4">
                  <div>
                    <h2 className="text-base font-semibold">Current role</h2>
                    <p className="text-sm text-muted-foreground">Where you work today and what you do.</p>
                  </div>
                  <div className="grid gap-4 md:grid-cols-2">
                    <div>
                      <Label htmlFor="currentCompany">Current company</Label>
                      <Input
                        id="currentCompany"
                        placeholder="Orbit Labs"
                        className={fieldClassName}
                        value={form.currentCompany}
                        onChange={handleFieldChange("currentCompany")}
                      />
                    </div>
                    <div>
                      <Label htmlFor="currentRole">Current role</Label>
                      <Input
                        id="currentRole"
                        placeholder="Senior Product Designer"
                        className={fieldClassName}
                        value={form.currentRole}
                        onChange={handleFieldChange("currentRole")}
                      />
                    </div>
                  </div>
                </section>

                <section className="space-y-4">
                  <div>
                    <h2 className="text-base font-semibold">Application details</h2>
                    <p className="text-sm text-muted-foreground">Salary, notice period, and work authorization.</p>
                  </div>
                  <div className="grid gap-4 md:grid-cols-2">
                    <div>
                      <Label htmlFor="referredBy">Referred by</Label>
                      <Input
                        id="referredBy"
                        placeholder="Employee / external referrer"
                        className={fieldClassName}
                        value={form.referredBy}
                        onChange={handleFieldChange("referredBy")}
                      />
                    </div>
                    <div>
                      <Label htmlFor="expectedSalary">Expected salary</Label>
                      <Input
                        id="expectedSalary"
                        type="number"
                        min={0}
                        placeholder="900000"
                        className={fieldClassName}
                        value={form.expectedSalary}
                        onChange={handleFieldChange("expectedSalary")}
                      />
                    </div>
                    <div>
                      <Label htmlFor="noticePeriod">Notice period</Label>
                      <Input
                        id="noticePeriod"
                        placeholder="30 days"
                        className={fieldClassName}
                        value={form.noticePeriod}
                        onChange={handleFieldChange("noticePeriod")}
                      />
                    </div>
                    <div>
                      <Label>Work authorization</Label>
                      <Select
                        value={
                          candidateWorkAuthorizationOptions.includes(
                            form.workAuthorization as (typeof candidateWorkAuthorizationOptions)[number],
                          )
                            ? form.workAuthorization
                            : undefined
                        }
                        onValueChange={(value) =>
                          setForm((current) => ({ ...current, workAuthorization: value }))
                        }
                      >
                        <SelectTrigger className={fieldClassName}>
                          <SelectValue placeholder="Select work authorization" />
                        </SelectTrigger>
                        <SelectContent>
                          {candidateWorkAuthorizationOptions.map((option) => (
                            <SelectItem key={option} value={option}>
                              {option}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </section>

                <section className="space-y-4">
                  <div>
                    <h2 className="text-base font-semibold">Resume & cover letter</h2>
                    <p className="text-sm text-muted-foreground">PDF or DOCX up to 5MB.</p>
                  </div>
                  <div>
                    <Label>Resume file *</Label>
                    <label className="mt-1.5 block cursor-pointer rounded-xl border-2 border-dashed border-border p-8 text-center transition-colors hover:border-primary/50">
                      <Upload className="mx-auto mb-2 h-8 w-8 text-muted-foreground" />
                      <p className="text-sm text-muted-foreground">{resumeLabel}</p>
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
                  <div>
                    <Label>Cover letter file{requiresCoverLetter ? " *" : ""}</Label>
                    {requiresCoverLetter ? (
                      <p className="mt-1 text-sm text-muted-foreground">This job requires a cover letter file.</p>
                    ) : null}
                    <label className="mt-1.5 block cursor-pointer rounded-xl border-2 border-dashed border-border p-8 text-center transition-colors hover:border-primary/50">
                      <Upload className="mx-auto mb-2 h-8 w-8 text-muted-foreground" />
                      <p className="text-sm text-muted-foreground">{coverLetterLabel}</p>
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
                </section>

                {error ? <p className="text-sm text-destructive">{error}</p> : null}
                <Button
                  className="h-11 w-full border-0 gradient-primary text-primary-foreground sm:w-auto sm:px-10"
                  disabled={!applicationsOpen || submitting}
                  onClick={() => void handleSubmit()}
                >
                  {submitting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : "Submit Application"}
                </Button>
              </fieldset>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}