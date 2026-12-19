import { apiClient } from "./apiClient";

export const dashboardService = {
  async getSummary() {
    const response = await apiClient.get("/dashboard/summary");
    return response.data;
  },
};
