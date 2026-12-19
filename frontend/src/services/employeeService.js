import { apiClient } from "./apiClient";

export const employeeService = {
  async list({ role, is_active, department, limit = 100, offset = 0 } = {}) {
    const params = { limit, offset };
    if (role) params.role = role;
    if (typeof is_active === "boolean") params.is_active = is_active;
    if (department) params.department = department;

    const response = await apiClient.get("/employees", { params });
    return response.data;
  },

  async getById(employeeId) {
    const response = await apiClient.get(`/employees/${employeeId}`);
    return response.data;
  },

  async create(payload) {
    const response = await apiClient.post("/employees", payload);
    return response.data;
  },

  async update(employeeId, payload) {
    const response = await apiClient.patch(`/employees/${employeeId}`, payload);
    return response.data;
  },

  async updateStatus(employeeId, isActive) {
    const response = await apiClient.patch(`/employees/${employeeId}/status`, {
      is_active: isActive,
    });
    return response.data;
  },

  async changePassword(currentPassword, newPassword) {
    const response = await apiClient.patch("/employees/me/password", {
      current_password: currentPassword,
      new_password: newPassword,
    });
    return response.data;
  },
};
