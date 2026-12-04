import { useEffect, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { format } from "date-fns";
import { Calendar as CalendarIcon, Copy, LoaderCircle, Save, Send } from "lucide-react";
import { FieldErrors, useForm } from "react-hook-form";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { ConfirmAlertDialog } from "@/components/ConfirmAlertDialog";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { RichTextEditor } from "@/features/jobs/components/RichTextEditor";
import { SalaryInput } from "@/features/jobs/components/SalaryInput";
import { TagSelector } from "@/features/jobs/components/TagSelector";
import { jobsApi } from "@/features/jobs/api";
import {
  defaultJobFormValues,
  employmentTypeOptions,
  JobFormValues,
  jobFormSchema,
  toJobFormValues,
  workModeOptions,
} from "@/features/jobs/schema";
import { Job, JobDepartmentOption, UserSummary } from "@/features/jobs/types";
import { filterStaffAssignable, isStaffAssignable } from "@/features/users/assignable";
import { settingsApi } from "@/features/settings/api";
import { cn } from "@/lib/utils";

type JobFormProps = {
  mode: "create" | "edit";
  job?: Job | null;
};

type JobFormServerError = {
  field?: string;
  message?: string;
};

const JOB_FORM_FIELD_ORDER: (keyof JobFormValues)[] = [
  "title",
  "department",
  "hiringManagerId",
  "hiringManager",
  "type",
  "location",
  "workMode",
  "salaryMin",
  "salaryMax",
  "currency",
  "showSalary",
  "requirementsHTML",
  "descriptionHTML",
  "skills",
  "tags",
  "deadline",
  "maxApplicants",
  "autoClose",
  "visibility",
  "requireCoverLetter",
  "status",
];

const JOB_FORM_FIELD_SECTION: Partial<Record<keyof JobFormValues, string>> = {
  title: "job-form-basic-info",
  department: "job-form-basic-info",
  hiringManagerId: "job-form-basic-info",
  hiringManager: "job-form-basic-info",
  type: "job-form-basic-info",
  location: "job-form-basic-info",
  workMode: "job-form-basic-info",
  salaryMin: "job-form-compensation",
  salaryMax: "job-form-compensation",
  currency: "job-form-compensation",
  showSalary: "job-form-compensation",
  requirementsHTML: "job-form-requirements",
  descriptionHTML: "job-form-requirements",
  skills: "job-form-skills",
  tags: "job-form-skills",
  deadline: "job-form-application-settings",
  maxApplicants: "job-form-application-settings",
  autoClose: "job-form-application-settings",
  visibility: "job-form-application-settings",
  requireCoverLetter: "job-form-application-settings",
  status: "job-form-application-settings",
};

const getFirstJobFormErrorField = (errors: FieldErrors<JobFormValues>) =>
  JOB_FORM_FIELD_ORDER.find((field) => Boolean(errors[field])) ?? null;

const scrollToJobFormError = (field: keyof JobFormValues) => {
  const sectionId = JOB_FORM_FIELD_SECTION[field];
  if (sectionId) {
    document.getElementById(sectionId)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  requestAnimationFrame(() => {
    const fieldElement = document.querySelector<HTMLElement>(`[data-job-field="${String(field)}"]`);
    fieldElement?.scrollIntoView({ behavior: "smooth", block: "center" });
    fieldElement?.focus({ preventScroll: true });
  });
};

export function JobForm({ mode, job = null }: JobFormProps) {
  const navigate = useNavigate();
  const [isSubmitting, setIsSubmitting] = useState<"draft" | "open" | null>(null);
  const [departmentOptions, setDepartmentOptions] = useState<JobDepartmentOption[]>([]);
  const [hiringManagerOptions, setHiringManagerOptions] = useState<UserSummary[]>([]);
  const [metaLoading, setMetaLoading] = useState(true);
  const [workspaceCurrency, setWorkspaceCurrency] = useState(defaultJobFormValues.currency);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const submitIntentRef = useRef<"draft" | "open">("draft");

  const form = useForm<JobFormValues>({
    resolver: zodResolver(jobFormSchema),
    defaultValues: job ? toJobFormValues(job) : defaultJobFormValues,
    mode: "onBlur",
  });

  useEffect(() => {
    let isMounted = true;

    const loadMeta = async () => {
      try {
        setMetaLoading(true);
        const [jobMetaResponse, workspaceResponse] = await Promise.all([
          jobsApi.meta(),
          settingsApi.getWorkspace().catch(() => null),
        ]);

        if (!isMounted) {
          return;
        }

        const nextDepartments = [...jobMetaResponse.departments];
        if (job?.department && !nextDepartments.some((department) => department.name === job.department)) {
          nextDepartments.push({
            id: `current-${job.department}`,
            name: job.department,
            isActive: true,
            isLegacy: true,
          });
        }

        const nextHiringManagers = filterStaffAssignable([...jobMetaResponse.hiringManagers]);
        if (
          job?.hiringManagerId &&
          job.hiringManager &&
          !nextHiringManagers.some((manager) => manager.id === job.hiringManagerId) &&
          (!job.hiringManagerUser || isStaffAssignable(job.hiringManagerUser))
        ) {
          nextHiringManagers.push({
            id: job.hiringManagerId,
            name: job.hiringManager,
            email: job.hiringManagerUser?.email || "",
            role: job.hiringManagerUser?.role || "recruiter",
          });
        }

        setDepartmentOptions(
          nextDepartments.sort((left, right) => left.name.localeCompare(right.name))
        );
        setHiringManagerOptions(
          nextHiringManagers.sort((left, right) => left.name.localeCompare(right.name))
        );

        const nextWorkspaceCurrency = workspaceResponse?.defaultCurrency || defaultJobFormValues.currency;
        setWorkspaceCurrency(nextWorkspaceCurrency);

        const currentCurrency = form.getValues("currency");
        const shouldHydrateCurrency =
          !job &&
          (!form.getFieldState("currency").isDirty || currentCurrency === defaultJobFormValues.currency);

        if (shouldHydrateCurrency && currentCurrency !== nextWorkspaceCurrency) {
          form.setValue("currency", nextWorkspaceCurrency, {
            shouldDirty: false,
            shouldValidate: true,
          });
        }
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Unable to load department and hiring manager options");
      } finally {
        if (isMounted) {
          setMetaLoading(false);
        }
      }
    };

    void loadMeta();

    return () => {
      isMounted = false;
    };
  }, [form, job]);

  useEffect(() => {
    if (job) {
      form.reset(toJobFormValues(job));
    }
  }, [form, job]);

  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!form.formState.isDirty) {
        return;
      }

      event.preventDefault();
      event.returnValue = "";
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [form.formState.isDirty]);

  const handleCancel = () => {
    if (form.formState.isDirty) {
      setLeaveConfirmOpen(true);
      return;
    }

    navigate("/jobs");
  };

  const handleSubmit = async (values: JobFormValues) => {
    const nextValues: JobFormValues = {
      ...values,
      status: submitIntentRef.current,
    };

    setIsSubmitting(submitIntentRef.current);

    try {
      const savedJob =
        mode === "edit" && job
          ? await jobsApi.update(job.id, nextValues)
          : await jobsApi.create(nextValues);

      form.reset(toJobFormValues(savedJob));
      toast.success(submitIntentRef.current === "draft" ? "Draft saved successfully" : "Job published successfully");
      navigate("/jobs");
    } catch (error) {
      const responseData = (error as { response?: { data?: { message?: string; errors?: JobFormServerError[] } } })?.response?.data;
      const fieldErrors = responseData?.errors || [];

      if (fieldErrors.length > 0) {
        fieldErrors.forEach((fieldError) => {
          if (!fieldError.field || !fieldError.message) {
            return;
          }

          form.setError(fieldError.field as keyof JobFormValues, {
            type: "server",
            message: fieldError.message,
          });
        });

        const serverField = fieldErrors.find((entry) => entry.field)?.field as keyof JobFormValues | undefined;
        if (serverField) {
          scrollToJobFormError(serverField);
        }

        return;
      }

      toast.error(responseData?.message || "Unable to save job");
    } finally {
      setIsSubmitting(null);
    }
  };

  const handleInvalid = (errors: FieldErrors<JobFormValues>) => {
    const firstField = getFirstJobFormErrorField(errors);
    if (firstField) {
      scrollToJobFormError(firstField);
    }
  };

  const handleSubmitWithStatus = (status: "draft" | "open") => {
    submitIntentRef.current = status;
    form.setValue("status", status, {
      shouldDirty: true,
      shouldValidate: true,
    });
    void form.handleSubmit(handleSubmit, handleInvalid)();
  };

  const publicUrl = `${window.location.origin}/apply/${job?.id || "preview-after-save"}`;

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(handleSubmit, handleInvalid)} className="space-y-6">
        <Card id="job-form-basic-info" className="scroll-mt-24 rounded-[28px] border border-border/80 shadow-sm">
          <CardHeader>
            <CardTitle>Basic Info</CardTitle>
            <CardDescription>Core details recruiters and candidates will see first.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-5 md:grid-cols-2">
            <FormField
              control={form.control}
              name="title"
              render={({ field }) => (
                <FormItem className="md:col-span-2" data-job-field="title">
                  <FormLabel>Job Title *</FormLabel>
                  <FormControl>
                    <Input {...field} placeholder="Enter job title" className="h-11 rounded-2xl" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="department"
              render={({ field }) => (
                <FormItem data-job-field="department">
                  <FormLabel>Department *</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange} disabled={metaLoading}>
                    <FormControl>
                      <SelectTrigger className="h-11 rounded-2xl">
                        <SelectValue placeholder={metaLoading ? "Loading departments..." : "Choose a department"} />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {departmentOptions.map((department) => (
                        <SelectItem key={department.id} value={department.name}>
                          {department.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="hiringManagerId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Hiring Manager</FormLabel>
                  <Select
                    value={field.value || "unassigned"}
                    onValueChange={(value) => {
                      const manager = hiringManagerOptions.find((item) => item.id === value);
                      field.onChange(value === "unassigned" ? null : value);
                      form.setValue("hiringManager", value === "unassigned" ? "" : manager?.name || "", {
                        shouldDirty: true,
                        shouldValidate: true,
                      });
                    }}
                    disabled={metaLoading}
                  >
                    <FormControl>
                      <SelectTrigger className="h-11 rounded-2xl">
                        <SelectValue placeholder={metaLoading ? "Loading users..." : "Select a hiring manager"} />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="unassigned">Unassigned</SelectItem>
                      {hiringManagerOptions.map((manager) => (
                        <SelectItem key={manager.id} value={manager.id}>
                          {manager.name}{manager.email ? ` | ${manager.email}` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="type"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Employment Type *</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl>
                      <SelectTrigger className="h-11 rounded-2xl">
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {employmentTypeOptions.map((type) => (
                        <SelectItem key={type} value={type}>
                          {type.replace("-", " ")}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="location"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Location *</FormLabel>
                  <FormControl>
                    <Input {...field} placeholder="Enter location" className="h-11 rounded-2xl" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="workMode"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Work Mode *</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl>
                      <SelectTrigger className="h-11 rounded-2xl">
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {workModeOptions.map((workMode) => (
                        <SelectItem key={workMode} value={workMode}>
                          {workMode.charAt(0).toUpperCase() + workMode.slice(1)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormDescription>Choose whether the role is onsite, hybrid, or fully remote.</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          </CardContent>
        </Card>

        <Card id="job-form-compensation" className="scroll-mt-24 rounded-[28px] border border-border/80 shadow-sm">
          <CardHeader>
            <CardTitle>Compensation</CardTitle>
            <CardDescription>Keep this flexible for internal-only or public salary ranges.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5" data-job-field="salaryMin">
            <SalaryInput
              currency={form.watch("currency")}
              salaryMin={form.watch("salaryMin")}
              salaryMax={form.watch("salaryMax")}
              onCurrencyChange={(value) => form.setValue("currency", value, { shouldDirty: true, shouldValidate: true })}
              onSalaryMinChange={(value) => form.setValue("salaryMin", value === "" ? null : Number(value), { shouldDirty: true, shouldValidate: true })}
              onSalaryMaxChange={(value) => form.setValue("salaryMax", value === "" ? null : Number(value), { shouldDirty: true, shouldValidate: true })}
            />
            <p className="text-xs text-muted-foreground">
              Currency defaults to the workspace setting{workspaceCurrency ? ` (${workspaceCurrency})` : ""} and can still be adjusted per job if needed.
            </p>
            <div className="grid gap-4 md:grid-cols-3">
              <div />
              <div className="text-sm font-medium text-destructive">{form.formState.errors.salaryMin?.message}</div>
              <div className="text-sm font-medium text-destructive">{form.formState.errors.salaryMax?.message}</div>
            </div>
            <FormField
              control={form.control}
              name="showSalary"
              render={({ field }) => (
                <FormItem className="rounded-2xl border border-border bg-muted/20 p-4">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <FormLabel>Show salary publicly</FormLabel>
                      <FormDescription>Expose the salary range on the public apply page.</FormDescription>
                    </div>
                    <FormControl>
                      <Switch checked={field.value} onCheckedChange={field.onChange} />
                    </FormControl>
                  </div>
                </FormItem>
              )}
            />
          </CardContent>
        </Card>

        <Card id="job-form-requirements" className="scroll-mt-24 rounded-[28px] border border-border/80 shadow-sm">
          <CardHeader>
            <CardTitle>Requirements</CardTitle>
            <CardDescription>Describe the role, responsibilities, and what you expect from candidates.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <FormField
              control={form.control}
              name="requirementsHTML"
              render={({ field }) => (
                <FormItem data-job-field="requirementsHTML">
                  <FormControl>
                    <RichTextEditor value={field.value} onChange={field.onChange} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </CardContent>
        </Card>

        <Card id="job-form-skills" className="scroll-mt-24 rounded-[28px] border border-border/80 shadow-sm">
          <CardHeader>
            <CardTitle>Skills</CardTitle>
          </CardHeader>
          <CardContent>
            <FormField
              control={form.control}
              name="skills"
              render={({ field }) => (
                <FormItem data-job-field="skills">
                  <FormControl>
                    <TagSelector
                      values={field.value}
                      onChange={field.onChange}
                      placeholder="e.g. React, TypeScript"
                      limit={20}
                      layout="stacked"
                      showSuggestions={false}
                      inputClassName="w-full max-w-[220px] sm:w-[220px] sm:flex-none"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </CardContent>
        </Card>

        <Card id="job-form-application-settings" className="scroll-mt-24 rounded-[28px] border border-border/80 shadow-sm">
          <CardHeader>
            <CardTitle>Application Settings</CardTitle>
            <CardDescription>Define the lifecycle and public exposure of this role.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-5 md:grid-cols-2 items-start">
              <FormField
                control={form.control}
                name="deadline"
                render={({ field }) => (
                  <FormItem className="flex flex-col" data-job-field="deadline">
                    <FormLabel>Deadline</FormLabel>
                    <Popover>
                      <PopoverTrigger asChild>
                        <FormControl>
                          <Button
                            type="button"
                            variant="outline"
                            className={cn("h-11 justify-start rounded-2xl text-left font-normal", !field.value && "text-muted-foreground")}
                          >
                            <CalendarIcon className="mr-2 h-4 w-4" />
                            {field.value ? format(new Date(field.value), "PPP") : "Select deadline"}
                          </Button>
                        </FormControl>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="start">
                        <Calendar
                          mode="single"
                          selected={field.value ? new Date(field.value) : undefined}
                          onSelect={(date) => field.onChange(date ? date.toISOString() : null)}
                          disabled={(date) => date < new Date(new Date().setHours(0, 0, 0, 0))}
                          initialFocus
                        />
                      </PopoverContent>
                    </Popover>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="maxApplicants"
                render={({ field }) => (
                  <FormItem className="flex flex-col">
                    <FormLabel>Max Applicants</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        min={1}
                        value={field.value ?? ""}
                        onChange={(event) => field.onChange(event.target.value === "" ? null : Number(event.target.value))}
                        className="h-11 rounded-2xl"
                        placeholder="Leave empty for unlimited"
                      />
                    </FormControl>
                    <FormDescription>
                      Blocks new public and internal applications when this count is reached. The job closes automatically at
                      the limit.
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <FormField
                control={form.control}
                name="autoClose"
                render={({ field }) => (
                  <FormItem className="rounded-2xl border border-border bg-muted/20 p-4">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <FormLabel>Auto-close on deadline</FormLabel>
                        <FormDescription>Move the role to closed when the deadline passes.</FormDescription>
                      </div>
                      <FormControl>
                        <Switch checked={field.value} onCheckedChange={field.onChange} />
                      </FormControl>
                    </div>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="visibility"
                render={({ field }) => (
                  <FormItem className="rounded-2xl border border-border bg-muted/20 p-4">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <FormLabel>Public visibility</FormLabel>
                        <FormDescription>Allow candidates to access the public apply route.</FormDescription>
                      </div>
                      <FormControl>
                        <Switch checked={field.value === "public"} onCheckedChange={(checked) => field.onChange(checked ? "public" : "private")} />
                      </FormControl>
                    </div>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="requireCoverLetter"
                render={({ field }) => (
                  <FormItem className="rounded-2xl border border-border bg-muted/20 p-4 md:col-span-2">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <FormLabel>Require Cover Letter</FormLabel>
                        <FormDescription>
                          Ask applicants to upload a cover letter file when applying to this role.
                        </FormDescription>
                      </div>
                      <FormControl>
                        <Switch checked={field.value} onCheckedChange={field.onChange} />
                      </FormControl>
                    </div>
                  </FormItem>
                )}
              />
            </div>
          </CardContent>
        </Card>

        {mode === "edit" && job?.status === "open" ? (
          <Card className="rounded-[28px] border border-border/80 shadow-sm">
            <CardHeader>
              <CardTitle>SEO / Public Apply</CardTitle>
              <CardDescription>Use this shareable link when the role is set to public and published.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-2xl border border-border bg-muted/20 p-4">
                <p className="text-sm font-medium text-foreground">Public apply route preview</p>
                <p className="mt-2 break-all text-sm text-muted-foreground">{publicUrl}</p>
              </div>
              <Button
                type="button"
                variant="outline"
                className="rounded-2xl"
                onClick={async () => {
                  await navigator.clipboard.writeText(publicUrl);
                  toast.success("Apply URL copied");
                }}
              >
                <Copy className="mr-2 h-4 w-4" />
                Copy apply URL
              </Button>
            </CardContent>
          </Card>
        ) : null}

        <Separator />

        <div className="flex flex-col gap-3 pb-8 sm:flex-row sm:items-center">
          <Button
            type="button"
            className="h-11 rounded-2xl"
            onClick={() => handleSubmitWithStatus("draft")}
            disabled={Boolean(isSubmitting)}
          >
            {isSubmitting === "draft" ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save draft
          </Button>
          <Button
            type="button"
            className="h-11 rounded-2xl bg-emerald-600 text-white hover:bg-emerald-700"
            onClick={() => handleSubmitWithStatus("open")}
            disabled={Boolean(isSubmitting)}
          >
            {isSubmitting === "open" ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Publish job
          </Button>
          <Button type="button" variant="ghost" className="h-11 rounded-2xl sm:ml-auto" onClick={handleCancel}>
            Cancel
          </Button>
        </div>
      </form>

      <ConfirmAlertDialog
        open={leaveConfirmOpen}
        onOpenChange={setLeaveConfirmOpen}
        title="Leave without saving?"
        description="You have unsaved changes. If you leave now, your edits will be lost."
        confirmLabel="Leave page"
        onConfirm={() => {
          setLeaveConfirmOpen(false);
          navigate("/jobs");
        }}
      />
    </Form>
  );
}
