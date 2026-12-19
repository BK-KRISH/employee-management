import { apiClient } from "./apiClient";

export const taskService = {
  async listByProject(projectId, { status, priority, assignee_id, limit = 100, offset = 0 } = {}) {
    const params = { limit, offset };
    if (status) params.status = status;
    if (priority) params.priority = priority;
    if (assignee_id) params.assignee_id = assignee_id;

    const response = await apiClient.get(`/projects/${projectId}/tasks`, { params });
    return response.data;
  },

  async listMyTasks({ status, priority, limit = 100, offset = 0 } = {}) {
    const params = { limit, offset };
    if (status) params.status = status;
    if (priority) params.priority = priority;

    const response = await apiClient.get("/tasks/my", { params });
    return response.data;
  },

  async getById(taskId) {
    const response = await apiClient.get(`/tasks/${taskId}`);
    return response.data;
  },

  async create(projectId, payload) {
    const response = await apiClient.post(`/projects/${projectId}/tasks`, payload);
    return response.data;
  },

  async update(taskId, payload) {
    const response = await apiClient.patch(`/tasks/${taskId}`, payload);
    return response.data;
  },

  async updateStatus(taskId, status) {
    const response = await apiClient.patch(`/tasks/${taskId}/status`, { status });
    return response.data;
  },

  async reassign(taskId, assignee_id, reason) {
    const payload = { assignee_id };
    if (reason && reason.trim()) {
      payload.reason = reason.trim();
    }
    const response = await apiClient.post(`/tasks/${taskId}/reassign`, payload);
    return response.data;
  },

  async getAssignments(taskId) {
    const response = await apiClient.get(`/tasks/${taskId}/assignments`);
    return response.data;
  },

  async softDelete(taskId) {
    const response = await apiClient.delete(`/tasks/${taskId}`);
    return response.data;
  },
};
