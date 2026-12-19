import { apiClient } from "./apiClient";

export const leaveService = {
  async submit(payload) {
    const response = await apiClient.post("/leaves", payload);
    return response.data;
  },

  async listMy({ status, limit = 50, offset = 0 } = {}) {
    const params = { limit, offset };
    if (status) params.status = status;
    const response = await apiClient.get("/leaves/my", { params });
    return response.data;
  },

  async listTeam({ status, limit = 50, offset = 0 } = {}) {
    const params = { limit, offset };
    if (status) params.status = status;
    const response = await apiClient.get("/leaves/team", { params });
    return response.data;
  },

  async listAll({ status, employee_id, limit = 50, offset = 0 } = {}) {
    const params = { limit, offset };
    if (status) params.status = status;
    if (employee_id) params.employee_id = employee_id;
    const response = await apiClient.get("/leaves", { params });
    return response.data;
  },

  async getById(leaveId) {
    const response = await apiClient.get(`/leaves/${leaveId}`);
    return response.data;
  },

  async cancel(leaveId) {
    const response = await apiClient.post(`/leaves/${leaveId}/cancel`);
    return response.data;
  },

  async approve(leaveId, review_comment) {
    const payload = review_comment ? { review_comment } : {};
    const response = await apiClient.post(`/leaves/${leaveId}/approve`, payload);
    return response.data;
  },

  async reject(leaveId, review_comment) {
    const payload = review_comment ? { review_comment } : {};
    const response = await apiClient.post(`/leaves/${leaveId}/reject`, payload);
    return response.data;
  },

  async override(leaveId, { status, review_comment }) {
    const response = await apiClient.post(`/leaves/${leaveId}/override`, {
      status,
      review_comment,
    });
    return response.data;
  },

  async getHistory(leaveId) {
    const response = await apiClient.get(`/leaves/${leaveId}/history`);
    return response.data;
  },

  async getCoverageTasks(leaveId) {
    const response = await apiClient.get(`/leaves/${leaveId}/coverage-tasks`);
    return response.data;
  },
};
