export type WorkspaceSettings = {
  workspaceName: string;
  companyName: string;
  defaultPipelineDisplay: string;
  defaultTimezone: string;
  defaultCurrency: string;
  officeHours: {
    start: string;
    end: string;
  };
  officeWeek: Array<
    "sunday" | "monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday"
  >;
  brandingLogo: string;
  notifications: {
    email: boolean;
    inApp: boolean;
    newApplications: boolean;
    interviewReminders: boolean;
    stageChanges: boolean;
    dailyDigest: boolean;
  };
  integrations: {
    calendar: {
      provider: "none" | "google" | "outlook";
      enabled: boolean;
      organizerEmail: string;
    };
  };
  updatedAt?: string | null;
};

export type SettingsIntegrationStatuses = {
  calendar: {
    provider: "none" | "google" | "outlook";
    enabled: boolean;
    configured: boolean;
    ready: boolean;
    mode: "active" | "disabled" | "needs-config" | "needs-credentials";
    organizerEmail: string;
    message: string;
  };
};
