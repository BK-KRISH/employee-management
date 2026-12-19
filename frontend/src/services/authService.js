import { apiClient, refreshAccessToken } from "./apiClient";

export const authService = {
  async login(email, password) {
    const response = await apiClient.post("/auth/login", { email, password });
    return response.data;
  },

  async refresh() {
    return refreshAccessToken();
  },

  async fetchCurrentUser() {
    const response = await apiClient.get("/auth/me");
    return response.data;
  },

  async logout() {
    await apiClient.post("/auth/logout", {});
  },
};
