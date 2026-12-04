import { api } from "@/lib/api";

export type GoogleCalendarConnectionStatus = {
  canConnect: boolean;
  connected: boolean;
  calendarEmail: string;
  calendarId: string;
  connectedAt: string | null;
  oauthConfigured: boolean;
};

export const googleCalendarApi = {
  getStatus: async () => {
    const response = await api.get<GoogleCalendarConnectionStatus>("/integrations/google-calendar/status");
    return response.data;
  },
  startConnect: async () => {
    const response = await api.post<{ authorizeUrl: string }>("/integrations/google-calendar/connect");
    return response.data;
  },
  disconnect: async () => {
    const response = await api.delete<{ message: string }>("/integrations/google-calendar");
    return response.data;
  },
};