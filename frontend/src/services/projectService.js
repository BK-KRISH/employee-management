import { apiClient } from "./apiClient";

export const projectService = {
  async list({ status, approval_status, limit = 100, offset = 0 } = {}) {
    const params = { limit, offset };
    if (status) params.status = status;
    if (approval_status) params.approval_status = approval_status;

    const response = await apiClient.get("/projects", { params });
    return response.data;
  },

  async listPending({ limit = 100, offset = 0 } = {}) {
    const response = await apiClient.get("/projects/pending", {
      params: { limit, offset },
    });
    return response.data;
  },

  async getById(projectId) {
    const response = await apiClient.get(`/projects/${projectId}`);
    return response.data;
  },

  async approve(projectId) {
    const response = await apiClient.post(`/projects/${projectId}/approve`);
    return response.data;
  },

  async reject(projectId, rejection_reason) {
    const response = await apiClient.post(`/projects/${projectId}/reject`, {
      rejection_reason,
    });
    return response.data;
  },

  async getApprovals(projectId) {
    const response = await apiClient.get(`/projects/${projectId}/approvals`);
    return response.data;
  },

  async create(payload) {
    const response = await apiClient.post("/projects", payload);
    return response.data;
  },

  async update(projectId, payload) {
    const response = await apiClient.patch(`/projects/${projectId}`, payload);
    return response.data;
  },

  async softDelete(projectId) {
    const response = await apiClient.delete(`/projects/${projectId}`);
    return response.data;
  },

  async listMembers(projectId) {
    const response = await apiClient.get(`/projects/${projectId}/members`);
    return response.data;
  },

  async addMember(projectId, userId) {
    const response = await apiClient.post(`/projects/${projectId}/members`, {
      user_id: userId,
    });
    return response.data;
  },

  async removeMember(projectId, userId) {
    const response = await apiClient.delete(
      `/projects/${projectId}/members/${userId}`
    );
    return response.data;
  },

  async listTasks(projectId, { limit = 50, offset = 0 } = {}) {
    const response = await apiClient.get(`/projects/${projectId}/tasks`, {
      params: { limit, offset },
    });
    return response.data;
  },
};
