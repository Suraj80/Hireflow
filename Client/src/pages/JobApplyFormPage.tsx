import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, CheckCircle, LoaderCircle, Plus, Trash2, Upload, Zap } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { TagSelector } from "@/features/jobs/components/TagSelector";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { candidatesApi } from "@/features/candidates/api";
import { normalizePublicEducation } from "@/features/candidates/helpers";
import { candidateWorkAuthorizationOptions } from "@/features/candidates/schema";
import { jobsApi } from "@/features/jobs/api";
import { PublicApplicationEducation } from "@/features/candidates/types";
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
  skills: string[];
  certifications: string[];
  languages: string[];
  education: PublicApplicationEducation[];
  experienceYears: string;
  experienceMonths: string;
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
  skills: [],
  certifications: [],
  languages: [],
  education: [{ degree: "", college: "", year: null }],
  experienceYears: "",
  experienceMonths: "",
  resume: null,
  coverLetterFile: null,
};

const fieldClassName = "mt-1.5 h-11 rounded-2xl";

const APPLY_STEPS = [
  {
    id: "contact",
    title: "Contact",
    description: "How we can reach you about this role.",
  },
  {
    id: "work",
    title: "Work & preferences",
    description: "Current employment and application preferences.",
  },
  {
    id: "background",
    title: "Professional background",
    description: "Skills, experience, and education.",
  },
  {
    id: "documents",
    title: "Resume & documents",
    description: "Upload your resume and any required files.",
  },
] as const;

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const urlPattern = /^https?:\/\//i;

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
  } | null>(null);
  const [form, setFormState] = useState<ApplyFormState>(defaultFormState);
  const formRef = useRef(form);
  const [stepIndex, setStepIndex] = useState(0);

  const setForm = useCallback((updater: React.SetStateAction<ApplyFormState>) => {
    setFormState((current) => {
      const next = typeof updater === "function" ? updater(current) : updater;
      formRef.current = next;
      return next;
    });
  }, []);

  useEffect(() => {
    formRef.current = form;
  }, [form]);
  const requiresCoverLetter = Boolean(job?.requireCoverLetter);
  const step = APPLY_STEPS[stepIndex];
  const progressValue = ((stepIndex + 1) / APPLY_STEPS.length) * 100;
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

  const parseOptionalNumber = (value: string) => (value.trim() === "" ? null : Number(value));

  const validateStep = (index: number, state: ApplyFormState = form): string | null => {
    if (index === 0) {
      if (!state.firstName.trim() || !state.lastName.trim() || !state.email.trim()) {
        return "First name, last name, and email are required.";
      }
      if (!emailPattern.test(state.email.trim())) {
        return "Enter a valid email address.";
      }
      if (state.linkedin.trim() && !urlPattern.test(state.linkedin.trim())) {
        return "LinkedIn URL must start with http:// or https://";
      }
      if (state.portfolio.trim() && !urlPattern.test(state.portfolio.trim())) {
        return "Portfolio URL must start with http:// or https://";
      }
      return null;
    }

    if (index === 1) {
      const parsedSalary = parseOptionalNumber(state.expectedSalary);
      if (parsedSalary !== null && (Number.isNaN(parsedSalary) || parsedSalary < 0)) {
        return "Enter a valid expected salary.";
      }
      return null;
    }

    if (index === 2) {
      const parsedExperienceYears = parseOptionalNumber(state.experienceYears);
      if (parsedExperienceYears !== null && (Number.isNaN(parsedExperienceYears) || parsedExperienceYears < 0)) {
        return "Enter valid experience years.";
      }
      const parsedExperienceMonths = parseOptionalNumber(state.experienceMonths);
      if (
        parsedExperienceMonths !== null &&
        (Number.isNaN(parsedExperienceMonths) || parsedExperienceMonths < 0 || parsedExperienceMonths > 11)
      ) {
        return "Experience months must be between 0 and 11.";
      }

      for (const entry of state.education) {
        const degree = entry.degree.trim();
        const college = entry.college.trim();
        const hasContent = Boolean(degree || college || entry.year !== null);
        if (hasContent && !degree && !college) {
          return "Enter degree and college for each education row, or remove the row.";
        }
        if (entry.year !== null && (entry.year < 1950 || entry.year > 2100)) {
          return "Graduation year must be between 1950 and 2100.";
        }
      }
      return null;
    }

    if (index === 3) {
      if (!state.resume) {
        return "Resume file is required.";
      }
      if (requiresCoverLetter && !state.coverLetterFile) {
        return "Cover letter file is required for this job.";
      }
    }
    return null;
  };

  const flushFocusedField = () => {
    const active = document.activeElement;
    if (active instanceof HTMLElement) {
      active.blur();
    }
  };

  const handleNext = async () => {
    flushFocusedField();
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, 0);
    });

    const snapshot = formRef.current;
    const message = validateStep(stepIndex, snapshot);
    if (message) {
      setError(message);
      return;
    }
    setError(null);
    setStepIndex((current) => Math.min(current + 1, APPLY_STEPS.length - 1));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleBack = () => {
    setError(null);
    setStepIndex((current) => Math.max(current - 1, 0));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSubmit = async () => {
    flushFocusedField();
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, 0);
    });

    const activeForm = formRef.current;

    if (!applicationsOpen) {
      setError("This role is no longer accepting applications.");
      return;
    }

    for (let index = 0; index < APPLY_STEPS.length; index += 1) {
      const message = validateStep(index, activeForm);
      if (message) {
        setStepIndex(index);
        setError(message);
        return;
      }
    }

    const parsedSalary = parseOptionalNumber(activeForm.expectedSalary);
    const parsedExperienceYears = parseOptionalNumber(activeForm.experienceYears);
    const parsedExperienceMonths = parseOptionalNumber(activeForm.experienceMonths);
    const education = normalizePublicEducation(activeForm.education);

    try {
      setSubmitting(true);
      setError(null);
      const response = await candidatesApi.applyPublic(jobId, {
        firstName: activeForm.firstName.trim(),
        lastName: activeForm.lastName.trim(),
        email: activeForm.email.trim(),
        phone: activeForm.phone.trim(),
        altPhone: activeForm.altPhone.trim(),
        location: activeForm.location.trim(),
        linkedin: activeForm.linkedin.trim(),
        portfolio: activeForm.portfolio.trim(),
        currentCompany: activeForm.currentCompany.trim(),
        currentRole: activeForm.currentRole.trim(),
        referredBy: activeForm.referredBy.trim(),
        expectedSalary: parsedSalary,
        noticePeriod: activeForm.noticePeriod.trim(),
        workAuthorization: activeForm.workAuthorization,
        coverLetter: activeForm.coverLetter.trim(),
        skills: activeForm.skills,
        certifications: activeForm.certifications,
        languages: activeForm.languages,
        education,
        experienceYears: parsedExperienceYears,
        experienceMonths: parsedExperienceMonths,
        resume: activeForm.resume,
        coverLetterFile: activeForm.coverLetterFile,
      });

      setSubmitted({
        candidateName: response.candidateName,
        jobTitle: response.jobTitle,
      });
      setForm(defaultFormState);
      setStepIndex(0);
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
            <p className="text-muted-foreground text-sm mb-6">
              Thank you, {submitted.candidateName}. Your application for {submitted.jobTitle} was received. Our
              recruiting team will contact you by email if they need anything else.
            </p>
            <div className="flex flex-col gap-3">
              <Link to={jobDetailPath}>
                <Button variant="outline" className="w-full">
                  Back to job details
                </Button>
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
            <CardHeader>
              <Link
                to={jobDetailPath}
                className="inline-flex items-center gap-1 text-sm text-muted-foreground transition hover:text-foreground"
              >
                <ArrowLeft className="h-4 w-4" />
                Back to job details
              </Link>
            </CardHeader>
            <CardContent className="space-y-8">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <p className="font-medium">
                    Step {stepIndex + 1} of {APPLY_STEPS.length}: {step.title}
                  </p>
                  <p className="text-muted-foreground">{Math.round(progressValue)}% complete</p>
                </div>
                <Progress value={progressValue} className="h-2" />
                <p className="text-sm text-muted-foreground">{step.description}</p>
              </div>

              <fieldset disabled={!applicationsOpen || submitting} className="space-y-8 disabled:opacity-60">
                {step.id === "contact" ? (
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
                ) : null}

                {step.id === "work" ? (
                <>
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
                </>
                ) : null}

                {step.id === "background" ? (
                <section className="space-y-4">
                  <div>
                    <h2 className="text-base font-semibold">Professional background</h2>
                    <p className="text-sm text-muted-foreground">
                      Same talent profile fields recruiters see on manual candidate entries.
                    </p>
                  </div>
                  <div>
                    <Label>Skills</Label>
                    <p className="text-sm text-muted-foreground">Press Enter or tab out of the field after each skill.</p>
                    <div className="mt-1.5">
                      <TagSelector
                        values={form.skills}
                        onChange={(skills) => setForm((current) => ({ ...current, skills }))}
                        placeholder="Add skills"
                        limit={25}
                      />
                    </div>
                  </div>
                  <div className="grid gap-4 md:grid-cols-2">
                    <div>
                      <Label htmlFor="experienceYears">Experience (years)</Label>
                      <Input
                        id="experienceYears"
                        type="number"
                        min={0}
                        max={50}
                        placeholder="5"
                        className={fieldClassName}
                        value={form.experienceYears}
                        onChange={handleFieldChange("experienceYears")}
                      />
                    </div>
                    <div>
                      <Label htmlFor="experienceMonths">Experience (months)</Label>
                      <Input
                        id="experienceMonths"
                        type="number"
                        min={0}
                        max={11}
                        placeholder="6"
                        className={fieldClassName}
                        value={form.experienceMonths}
                        onChange={handleFieldChange("experienceMonths")}
                      />
                    </div>
                  </div>
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-medium">Education</p>
                        <p className="text-sm text-muted-foreground">
                          Add degree and college for each qualification (graduation year optional).
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="rounded-xl"
                        onClick={() =>
                          setForm((current) => ({
                            ...current,
                            education: [...current.education, { degree: "", college: "", year: null }],
                          }))
                        }
                      >
                        <Plus className="mr-2 h-4 w-4" />
                        Add education
                      </Button>
                    </div>
                    {form.education.map((entry, index) => (
                      <div
                        key={`education-${index}`}
                        className="grid gap-4 rounded-xl border border-border/80 p-4 md:grid-cols-[1fr_1fr_120px_auto]"
                      >
                        <div>
                          <Label htmlFor={`degree-${index}`}>Degree</Label>
                          <Input
                            id={`degree-${index}`}
                            placeholder="B.Tech"
                            className={fieldClassName}
                            value={entry.degree}
                            onChange={(event) =>
                              setForm((current) => ({
                                ...current,
                                education: current.education.map((item, itemIndex) =>
                                  itemIndex === index ? { ...item, degree: event.target.value } : item,
                                ),
                              }))
                            }
                          />
                        </div>
                        <div>
                          <Label htmlFor={`college-${index}`}>College</Label>
                          <Input
                            id={`college-${index}`}
                            placeholder="IIT Delhi"
                            className={fieldClassName}
                            value={entry.college}
                            onChange={(event) =>
                              setForm((current) => ({
                                ...current,
                                education: current.education.map((item, itemIndex) =>
                                  itemIndex === index ? { ...item, college: event.target.value } : item,
                                ),
                              }))
                            }
                          />
                        </div>
                        <div>
                          <Label htmlFor={`year-${index}`}>Year</Label>
                          <Input
                            id={`year-${index}`}
                            type="number"
                            min={1950}
                            max={2100}
                            placeholder="2020"
                            className={fieldClassName}
                            value={entry.year ?? ""}
                            onChange={(event) =>
                              setForm((current) => ({
                                ...current,
                                education: current.education.map((item, itemIndex) =>
                                  itemIndex === index
                                    ? {
                                        ...item,
                                        year: event.target.value === "" ? null : Number(event.target.value),
                                      }
                                    : item,
                                ),
                              }))
                            }
                          />
                        </div>
                        <div className="flex items-end">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="rounded-xl text-destructive"
                            disabled={form.education.length === 1}
                            onClick={() =>
                              setForm((current) => ({
                                ...current,
                                education: current.education.filter((_, itemIndex) => itemIndex !== index),
                              }))
                            }
                          >
                            <Trash2 className="mr-1 h-4 w-4" />
                            Remove
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div>
                    <Label>Certifications</Label>
                    <div className="mt-1.5">
                      <TagSelector
                        values={form.certifications}
                        onChange={(certifications) => setForm((current) => ({ ...current, certifications }))}
                        placeholder="Add certifications"
                        limit={20}
                      />
                    </div>
                  </div>
                  <div>
                    <Label>Languages</Label>
                    <div className="mt-1.5">
                      <TagSelector
                        values={form.languages}
                        onChange={(languages) => setForm((current) => ({ ...current, languages }))}
                        placeholder="Add languages"
                        limit={15}
                      />
                    </div>
                  </div>
                </section>
                ) : null}

                {step.id === "documents" ? (
                <section className="space-y-4">
                  <div>
                    <h2 className="text-base font-semibold">
                      {requiresCoverLetter ? "Resume & cover letter" : "Resume"}
                    </h2>
                    <p className="text-sm text-muted-foreground">PDF or DOCX up to 5MB.</p>
                  </div>
                  {requiresCoverLetter ? (
                    <div>
                      <Label htmlFor="coverLetterText">Cover letter message</Label>
                      <Textarea
                        id="coverLetterText"
                        placeholder="A short note about why you are a fit for this role."
                        className="mt-1.5 min-h-28 rounded-2xl"
                        value={form.coverLetter}
                        onChange={handleFieldChange("coverLetter")}
                      />
                    </div>
                  ) : null}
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
                  {requiresCoverLetter ? (
                    <div>
                      <Label>Cover letter file *</Label>
                      <p className="mt-1 text-sm text-muted-foreground">This job requires a cover letter file.</p>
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
                  ) : null}
                </section>
                ) : null}

                {error ? <p className="text-sm text-destructive">{error}</p> : null}
                <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11 rounded-2xl"
                    disabled={stepIndex === 0 || submitting}
                    onClick={handleBack}
                  >
                    Back
                  </Button>
                  {stepIndex < APPLY_STEPS.length - 1 ? (
                    <Button
                      type="button"
                      className="h-11 rounded-2xl border-0 gradient-primary text-primary-foreground sm:min-w-[9rem]"
                      disabled={!applicationsOpen || submitting}
                      onClick={handleNext}
                    >
                      Continue
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      className="h-11 rounded-2xl border-0 gradient-primary text-primary-foreground sm:min-w-[9rem]"
                      disabled={!applicationsOpen || submitting}
                      onClick={() => void handleSubmit()}
                    >
                      {submitting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : "Submit Application"}
                    </Button>
                  )}
                </div>
              </fieldset>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}