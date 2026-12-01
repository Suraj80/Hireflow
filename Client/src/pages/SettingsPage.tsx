import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { departmentsApi } from "@/features/departments/api";
import { buildTimezoneChoices, canonicalTimeZone, formatTimezoneOptionLabel } from "@/features/interviews/helpers";
import { DepartmentItem } from "@/features/departments/types";
import { settingsApi } from "@/features/settings/api";
import { SettingsIntegrationStatuses, WorkspaceSettings } from "@/features/settings/types";
import {
  BellRing,
  Building2,
  CalendarSync,
  ImagePlus,
  LoaderCircle,
  PlugZap,
  Plus,
  Save,
  X,
} from "lucide-react";

const defaultNotificationSettings: WorkspaceSettings["notifications"] = {
  email: true,
  inApp: true,
  newApplications: true,
  interviewReminders: true,
  stageChanges: true,
  dailyDigest: false,
};

const defaultWorkspaceSettings: WorkspaceSettings = {
  workspaceName: "",
  companyName: "",
  defaultPipelineDisplay: "Applied -> Screening -> Interview -> Offer -> Hired",
  defaultTimezone: "Asia/Kolkata",
  defaultCurrency: "USD",
  officeHours: {
    start: "09:00",
    end: "18:00",
  },
  officeWeek: ["monday", "tuesday", "wednesday", "thursday", "friday"],
  brandingLogo: "",
  notifications: defaultNotificationSettings,
  integrations: {
    calendar: {
      provider: "none",
      enabled: false,
      organizerEmail: "",
    },
  },
};

const currencyOptions = ["USD", "EUR", "GBP", "INR", "AED", "CAD", "AUD", "SGD"];
const officeDayOptions: Array<{ value: WorkspaceSettings["officeWeek"][number]; label: string }> = [
  { value: "sunday", label: "Sun" },
  { value: "monday", label: "Mon" },
  { value: "tuesday", label: "Tue" },
  { value: "wednesday", label: "Wed" },
  { value: "thursday", label: "Thu" },
  { value: "friday", label: "Fri" },
  { value: "saturday", label: "Sat" },
];

const defaultIntegrationStatuses: SettingsIntegrationStatuses = {
  calendar: {
    provider: "none",
    enabled: false,
    configured: true,
    ready: false,
    mode: "disabled",
    organizerEmail: "",
    message: "Calendar sync is turned off for this workspace.",
  },
};

const normalizeWorkspaceSettings = (settings: Partial<WorkspaceSettings> | null | undefined): WorkspaceSettings => ({
  ...defaultWorkspaceSettings,
  ...settings,
  notifications: {
    ...defaultNotificationSettings,
    ...(settings?.notifications || {}),
  },
  integrations: {
    ...defaultWorkspaceSettings.integrations,
    ...(settings?.integrations || {}),
    calendar: {
      ...defaultWorkspaceSettings.integrations.calendar,
      ...(settings?.integrations?.calendar || {}),
    },
  },
});

const getIntegrationBadge = (ready: boolean, configured: boolean, fallback: string) => {
  if (ready) {
    return { label: "Ready", variant: "secondary" as const };
  }

  if (configured) {
    return { label: fallback, variant: "outline" as const };
  }

  return { label: "Needs setup", variant: "outline" as const };
};

const readImageAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(new Error("Unable to read the selected image"));
    reader.readAsDataURL(file);
  });

export default function SettingsPage() {
  const [workspaceSettings, setWorkspaceSettings] = useState<WorkspaceSettings>(defaultWorkspaceSettings);
  const [initialWorkspaceSettings, setInitialWorkspaceSettings] = useState<WorkspaceSettings | null>(null);
  const [loadingWorkspace, setLoadingWorkspace] = useState(true);
  const [savingWorkspace, setSavingWorkspace] = useState(false);
  const [departments, setDepartments] = useState<DepartmentItem[]>([]);
  const [loadingDepartments, setLoadingDepartments] = useState(true);
  const [departmentName, setDepartmentName] = useState("");
  const [creatingDepartment, setCreatingDepartment] = useState(false);
  const [workingDepartmentId, setWorkingDepartmentId] = useState<string | null>(null);
  const [integrationStatuses, setIntegrationStatuses] = useState<SettingsIntegrationStatuses>(defaultIntegrationStatuses);
  const [loadingIntegrationStatuses, setLoadingIntegrationStatuses] = useState(true);
  const [logoInputKey, setLogoInputKey] = useState(0);

  const loadWorkspaceSettings = async () => {
    try {
      setLoadingWorkspace(true);
      const response = await settingsApi.getWorkspace();
      const normalized = normalizeWorkspaceSettings(response);
      setWorkspaceSettings(normalized);
      setInitialWorkspaceSettings(normalized);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to load workspace settings");
    } finally {
      setLoadingWorkspace(false);
    }
  };

  const loadDepartments = async () => {
    try {
      setLoadingDepartments(true);
      const response = await departmentsApi.list(true);
      setDepartments(response.items);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to load departments");
    } finally {
      setLoadingDepartments(false);
    }
  };

  const loadIntegrationStatuses = async () => {
    try {
      setLoadingIntegrationStatuses(true);
      const response = await settingsApi.getIntegrationStatuses();
      setIntegrationStatuses(response);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to load integration statuses");
    } finally {
      setLoadingIntegrationStatuses(false);
    }
  };

  useEffect(() => {
    void loadWorkspaceSettings();
    void loadDepartments();
    void loadIntegrationStatuses();
  }, []);

  const workspaceDirty = useMemo(() => {
    if (!initialWorkspaceSettings) {
      return false;
    }

    return JSON.stringify(workspaceSettings) !== JSON.stringify(initialWorkspaceSettings);
  }, [initialWorkspaceSettings, workspaceSettings]);

  const notificationRows: Array<{
    key: keyof WorkspaceSettings["notifications"];
    label: string;
    description: string;
  }> = [
    { key: "email", label: "Email notifications", description: "Receive email updates for important hiring activity" },
    { key: "inApp", label: "In-app notifications", description: "Show notification badges and inbox alerts in HireFlow" },
    { key: "newApplications", label: "New application alerts", description: "Notify recruiters when a candidate applies" },
    { key: "interviewReminders", label: "Interview reminder alerts", description: "Send reminders for scheduled interviews" },
    { key: "stageChanges", label: "Stage change alerts", description: "Track stage movement across the hiring pipeline" },
  ];

  const handleWorkspaceChange = <K extends keyof WorkspaceSettings>(key: K, value: WorkspaceSettings[K]) => {
    setWorkspaceSettings((current) => ({
      ...current,
      [key]: value,
    }));
  };

  const handleOfficeWeekToggle = (day: WorkspaceSettings["officeWeek"][number], checked: boolean) => {
    setWorkspaceSettings((current) => {
      const nextDays = checked
        ? Array.from(new Set([...current.officeWeek, day]))
        : current.officeWeek.filter((entry) => entry !== day);

      return {
        ...current,
        officeWeek: nextDays.length > 0 ? nextDays : current.officeWeek,
      };
    });
  };

  const handleSaveWorkspace = async () => {
    try {
      setSavingWorkspace(true);
      const response = await settingsApi.updateWorkspace({
        workspaceName: workspaceSettings.workspaceName.trim(),
        companyName: workspaceSettings.companyName.trim(),
        defaultPipelineDisplay: workspaceSettings.defaultPipelineDisplay,
        defaultTimezone: workspaceSettings.defaultTimezone.trim(),
        defaultCurrency: workspaceSettings.defaultCurrency.trim().toUpperCase(),
        officeHours: workspaceSettings.officeHours,
        officeWeek: workspaceSettings.officeWeek,
        brandingLogo: workspaceSettings.brandingLogo.trim(),
        notifications: workspaceSettings.notifications,
        integrations: workspaceSettings.integrations,
      });
      const normalized = normalizeWorkspaceSettings(response.settings);
      setWorkspaceSettings(normalized);
      setInitialWorkspaceSettings(normalized);
      await loadIntegrationStatuses();
      toast.success("Workspace settings saved");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to save workspace settings");
    } finally {
      setSavingWorkspace(false);
    }
  };

  const handleCreateDepartment = async () => {
    const nextName = departmentName.trim();

    if (!nextName) {
      toast.error("Department name is required");
      return;
    }

    try {
      setCreatingDepartment(true);
      const response = await departmentsApi.create({ name: nextName });
      setDepartments((current) =>
        [...current, response.item].sort((left, right) => left.name.localeCompare(right.name))
      );
      setDepartmentName("");
      toast.success("Department added");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to add department");
    } finally {
      setCreatingDepartment(false);
    }
  };

  const handleToggleDepartment = async (department: DepartmentItem, isActive: boolean) => {
    if (department.isLegacy) {
      toast.error("Legacy departments need to be recreated before they can be managed here");
      return;
    }

    try {
      setWorkingDepartmentId(department.id);
      const response = await departmentsApi.update(department.id, { isActive });
      setDepartments((current) =>
        current.map((item) => (item.id === department.id ? response.item : item))
      );
      toast.success(isActive ? "Department activated" : "Department archived");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to update department");
    } finally {
      setWorkingDepartmentId(null);
    }
  };

  const handleBrandLogoSelect = async (file?: File | null) => {
    if (!file) {
      return;
    }

    const allowedTypes = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];
    if (!allowedTypes.includes(file.type)) {
      toast.error("Please upload a PNG, JPG, WEBP, or SVG logo");
      setLogoInputKey((current) => current + 1);
      return;
    }

    if (file.size > 1024 * 1024) {
      toast.error("Logo image must be 1 MB or smaller");
      setLogoInputKey((current) => current + 1);
      return;
    }

    try {
      const dataUrl = await readImageAsDataUrl(file);
      handleWorkspaceChange("brandingLogo", dataUrl);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to load logo preview");
    } finally {
      setLogoInputKey((current) => current + 1);
    }
  };

  const handleRemoveLogo = () => {
    handleWorkspaceChange("brandingLogo", "");
    setLogoInputKey((current) => current + 1);
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Settings</h1>
        <p className="mt-1 text-muted-foreground">
          Manage workspace preferences, notifications, and integrations.
        </p>
      </div>

      <Tabs defaultValue="workspace" className="space-y-6">
        <TabsList className="h-auto flex-wrap justify-start gap-2 rounded-[22px] bg-muted/40 p-1.5">
          <TabsTrigger value="workspace" className="rounded-[18px] px-4 py-2.5">
            Workspace
          </TabsTrigger>
          <TabsTrigger value="notifications" className="rounded-[18px] px-4 py-2.5">
            Notifications
          </TabsTrigger>
          <TabsTrigger value="integrations" className="rounded-[18px] px-4 py-2.5">
            Integrations
          </TabsTrigger>
        </TabsList>

        <TabsContent value="workspace" className="space-y-6">
          <Card className="rounded-[28px] border border-border/80 shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Building2 className="h-5 w-5 text-primary" />
                Workspace Defaults
              </CardTitle>
              <CardDescription>
                Configure the core workspace values used across the ATS. These settings now persist for admins.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-2">
                <Label>Workspace name</Label>
                <Input
                  value={workspaceSettings.workspaceName}
                  disabled={loadingWorkspace || savingWorkspace}
                  onChange={(event) => handleWorkspaceChange("workspaceName", event.target.value)}
                  className="h-11 rounded-2xl"
                  placeholder="HireFlow Workspace"
                />
              </div>
              <div className="space-y-2">
                <Label>Company name</Label>
                <Input
                  value={workspaceSettings.companyName}
                  disabled={loadingWorkspace || savingWorkspace}
                  onChange={(event) => handleWorkspaceChange("companyName", event.target.value)}
                  className="h-11 rounded-2xl"
                  placeholder="HireFlow Labs"
                />
              </div>
              <div className="space-y-3 lg:col-span-2">
                <div className="space-y-1">
                  <Label>Workspace logo</Label>
                  <p className="text-sm text-muted-foreground">
                    Upload a logo for your workspace header. PNG, JPG, WEBP, or SVG up to 1 MB.
                  </p>
                </div>
                <div className="flex flex-col gap-4 rounded-[22px] border border-border/80 bg-muted/20 p-4 sm:flex-row sm:items-center">
                  <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-2xl border border-border bg-background">
                    {workspaceSettings.brandingLogo ? (
                      <img
                        src={workspaceSettings.brandingLogo}
                        alt="Workspace logo preview"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Building2 className="h-8 w-8 text-muted-foreground" />
                    )}
                  </div>
                  <div className="flex-1 space-y-3">
                    <div className="flex flex-wrap gap-2">
                      <label>
                        <input
                          key={logoInputKey}
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml"
                          className="sr-only"
                          disabled={loadingWorkspace || savingWorkspace}
                          onChange={(event) => void handleBrandLogoSelect(event.target.files?.[0])}
                        />
                        <span className="inline-flex h-11 cursor-pointer items-center rounded-2xl border border-input bg-background px-4 text-sm font-medium shadow-sm transition hover:bg-accent hover:text-accent-foreground">
                          <ImagePlus className="mr-2 h-4 w-4" />
                          Upload logo
                        </span>
                      </label>
                      {workspaceSettings.brandingLogo ? (
                        <Button
                          type="button"
                          variant="outline"
                          className="h-11 rounded-2xl"
                          disabled={loadingWorkspace || savingWorkspace}
                          onClick={handleRemoveLogo}
                        >
                          <X className="mr-2 h-4 w-4" />
                          Remove logo
                        </Button>
                      ) : null}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      The uploaded logo is saved with workspace settings and shown in the sidebar header.
                    </p>
                  </div>
                </div>
              </div>
              <div className="space-y-2">
                <Label>Default timezone</Label>
                <Select
                  value={canonicalTimeZone(workspaceSettings.defaultTimezone)}
                  disabled={loadingWorkspace || savingWorkspace}
                  onValueChange={(value) => handleWorkspaceChange("defaultTimezone", canonicalTimeZone(value))}
                >
                  <SelectTrigger className="h-11 rounded-2xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {buildTimezoneChoices(workspaceSettings.defaultTimezone).map((timezone) => (
                      <SelectItem key={timezone} value={timezone}>
                        {formatTimezoneOptionLabel(timezone)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Default currency</Label>
                <Select
                  value={workspaceSettings.defaultCurrency}
                  disabled={loadingWorkspace || savingWorkspace}
                  onValueChange={(value) => handleWorkspaceChange("defaultCurrency", value)}
                >
                  <SelectTrigger className="h-11 rounded-2xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {currencyOptions.map((currency) => (
                      <SelectItem key={currency} value={currency}>
                        {currency}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Office hours start</Label>
                <Input
                  type="time"
                  value={workspaceSettings.officeHours.start}
                  disabled={loadingWorkspace || savingWorkspace}
                  onChange={(event) =>
                    setWorkspaceSettings((current) => ({
                      ...current,
                      officeHours: {
                        ...current.officeHours,
                        start: event.target.value,
                      },
                    }))
                  }
                  className="h-11 rounded-2xl"
                />
              </div>
              <div className="space-y-2">
                <Label>Office hours end</Label>
                <Input
                  type="time"
                  value={workspaceSettings.officeHours.end}
                  disabled={loadingWorkspace || savingWorkspace}
                  onChange={(event) =>
                    setWorkspaceSettings((current) => ({
                      ...current,
                      officeHours: {
                        ...current.officeHours,
                        end: event.target.value,
                      },
                    }))
                  }
                  className="h-11 rounded-2xl"
                />
              </div>
              <div className="space-y-3 lg:col-span-2">
                <div className="space-y-1">
                  <Label>Office week</Label>
                  <p className="text-sm text-muted-foreground">
                    The interview calendar will use these days as the visible working week.
                  </p>
                </div>
                <div className="flex flex-wrap gap-3 rounded-[22px] border border-border/80 bg-muted/20 p-4">
                  {officeDayOptions.map((day) => (
                    <label
                      key={day.value}
                      className="flex items-center gap-2 rounded-2xl border border-border/70 bg-background px-3 py-2 text-sm shadow-sm"
                    >
                      <Switch
                        checked={workspaceSettings.officeWeek.includes(day.value)}
                        disabled={loadingWorkspace || savingWorkspace}
                        onCheckedChange={(checked) => handleOfficeWeekToggle(day.value, checked)}
                      />
                      <span>{day.label}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="lg:col-span-2 flex flex-col gap-3 rounded-[22px] border border-border/80 bg-muted/20 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-medium">Save workspace configuration</p>
                </div>
                <Button
                  className="h-11 rounded-2xl"
                  disabled={loadingWorkspace || savingWorkspace || !workspaceDirty}
                  onClick={() => void handleSaveWorkspace()}
                >
                  {savingWorkspace ? <LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                  Save workspace
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="rounded-[28px] border border-border/80 shadow-sm">
            <CardHeader>
              <CardTitle>Departments</CardTitle>
              <CardDescription>Add and manage the department list used across jobs and forms.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto]">
                <Input
                  value={departmentName}
                  onChange={(event) => setDepartmentName(event.target.value)}
                  placeholder="Add a department like Engineering, Design, or Talent"
                  className="h-11 rounded-2xl"
                />
                <Button
                  className="h-11 rounded-2xl"
                  disabled={creatingDepartment}
                  onClick={() => void handleCreateDepartment()}
                >
                  {creatingDepartment ? <LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
                  Add department
                </Button>
              </div>

              <div className="space-y-2">
                {loadingDepartments ? (
                  <div className="rounded-[24px] border border-border/80 bg-muted/20 p-5 text-sm text-muted-foreground">
                    Loading departments...
                  </div>
                ) : departments.length === 0 ? (
                  <div className="rounded-[24px] border border-dashed border-border/80 bg-muted/20 p-5 text-sm text-muted-foreground">
                    No departments yet.
                  </div>
                ) : (
                  departments.map((department) => (
                    <div
                      key={department.id}
                      className="flex items-center justify-between gap-3 rounded-[20px] border border-border/80 bg-background/80 px-4 py-3 shadow-sm"
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <p className="truncate font-medium">{department.name}</p>
                        {department.isLegacy && (
                          <Badge variant="outline" className="rounded-full px-2 py-0.5 text-[11px]">
                            Legacy
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-sm text-muted-foreground">{department.isActive ? "Active" : "Archived"}</span>
                        <Switch
                          checked={department.isActive}
                          disabled={Boolean(workingDepartmentId) || department.isLegacy}
                          onCheckedChange={(checked) => void handleToggleDepartment(department, checked)}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="notifications" className="space-y-6">
          <Card className="rounded-[28px] border border-border/80 shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <BellRing className="h-5 w-5 text-primary" />
                Notifications
              </CardTitle>
              <CardDescription>
                Configure which in-app and email notifications should be delivered across the workspace.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {notificationRows.map(({ key, label, description }) => (
                <div key={label} className="flex items-center justify-between gap-4 rounded-[22px] border border-border/80 bg-muted/20 px-4 py-3">
                  <div>
                    <p className="font-medium">{label}</p>
                    <p className="text-sm text-muted-foreground">{description}</p>
                  </div>
                  <Switch
                    checked={workspaceSettings.notifications[key]}
                    disabled={loadingWorkspace || savingWorkspace}
                    onCheckedChange={(checked) =>
                      setWorkspaceSettings((current) => ({
                        ...current,
                        notifications: {
                          ...current.notifications,
                          [key]: checked,
                        },
                      }))
                    }
                  />
                </div>
              ))}
              <div className="flex flex-col gap-3 rounded-[22px] border border-border/80 bg-muted/20 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-medium">Save notification preferences</p>
                  <p className="text-sm text-muted-foreground">
                    These settings now control the real notification and email delivery rules used by the workspace.
                  </p>
                </div>
                <Button
                  className="h-11 rounded-2xl"
                  disabled={loadingWorkspace || savingWorkspace || !workspaceDirty}
                  onClick={() => void handleSaveWorkspace()}
                >
                  {savingWorkspace ? <LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                  Save notifications
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="integrations" className="space-y-6">
          <Card className="rounded-[28px] border border-border/80 shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <PlugZap className="h-5 w-5 text-primary" />
                Integrations
              </CardTitle>
              <CardDescription>
                Save provider settings here and monitor whether each backend integration is actually ready.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid gap-4 lg:grid-cols-1">
                <div className="rounded-[22px] border border-border/80 bg-muted/20 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <CalendarSync className="h-4 w-4 text-primary" />
                      <p className="font-medium">Calendar sync</p>
                    </div>
                    <Badge
                      variant={
                        getIntegrationBadge(
                          integrationStatuses.calendar.ready,
                          integrationStatuses.calendar.configured,
                          integrationStatuses.calendar.enabled ? "Config saved" : "Disabled"
                        ).variant
                      }
                      className="rounded-full px-3 py-1"
                    >
                      {
                        getIntegrationBadge(
                          integrationStatuses.calendar.ready,
                          integrationStatuses.calendar.configured,
                          integrationStatuses.calendar.enabled ? "Config saved" : "Disabled"
                        ).label
                      }
                    </Badge>
                  </div>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {loadingIntegrationStatuses
                      ? "Checking calendar status..."
                      : integrationStatuses.calendar.message}
                  </p>
                </div>
              </div>

              <div className="grid gap-6 lg:grid-cols-1">
                <div className="space-y-4 rounded-[22px] border border-border/80 bg-muted/20 p-4">
                  <div className="space-y-1">
                    <p className="font-medium">Calendar integration</p>
                    <p className="text-sm text-muted-foreground">
                      Choose the calendar provider, organizer, and let the backend report whether live provider credentials are ready.
                    </p>
                  </div>
                  <div className="grid gap-4 lg:grid-cols-[220px_220px_minmax(0,1fr)]">
                    <div className="space-y-2">
                      <Label>Provider</Label>
                      <Select
                        value={workspaceSettings.integrations.calendar.provider}
                        disabled={loadingWorkspace || savingWorkspace}
                        onValueChange={(value: WorkspaceSettings["integrations"]["calendar"]["provider"]) =>
                          setWorkspaceSettings((current) => ({
                            ...current,
                            integrations: {
                              ...current.integrations,
                              calendar: {
                                ...current.integrations.calendar,
                                provider: value,
                              },
                            },
                          }))
                        }
                      >
                        <SelectTrigger className="h-11 rounded-2xl">
                          <SelectValue placeholder="Select provider" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">None</SelectItem>
                          <SelectItem value="google">Google Calendar</SelectItem>
                          <SelectItem value="outlook">Outlook</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label>Sync enabled</Label>
                      <div className="flex h-11 items-center justify-between rounded-2xl border border-input bg-background px-4">
                        <span className="text-sm text-muted-foreground">Allow calendar sync</span>
                        <Switch
                          checked={workspaceSettings.integrations.calendar.enabled}
                          disabled={loadingWorkspace || savingWorkspace}
                          onCheckedChange={(checked) =>
                            setWorkspaceSettings((current) => ({
                              ...current,
                              integrations: {
                                ...current.integrations,
                                calendar: {
                                  ...current.integrations.calendar,
                                  enabled: checked,
                                },
                              },
                            }))
                          }
                        />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label>Organizer email</Label>
                      <Input
                        value={workspaceSettings.integrations.calendar.organizerEmail}
                        disabled={loadingWorkspace || savingWorkspace}
                        onChange={(event) =>
                          setWorkspaceSettings((current) => ({
                            ...current,
                            integrations: {
                              ...current.integrations,
                              calendar: {
                                ...current.integrations.calendar,
                                organizerEmail: event.target.value,
                              },
                            },
                          }))
                        }
                        className="h-11 rounded-2xl"
                        placeholder="scheduler@company.com"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex justify-end">
                <Button
                  className="h-11 rounded-2xl"
                  disabled={loadingWorkspace || savingWorkspace || !workspaceDirty}
                  onClick={() => void handleSaveWorkspace()}
                >
                  {savingWorkspace ? <LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                  Save integrations
                </Button>
              </div>
            </CardContent>
          </Card>

        </TabsContent>
      </Tabs>
    </div>
  );
}
