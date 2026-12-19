import { apiClient } from "./apiClient";

export const activityLogService = {
  async list({
    actor_id,
    action,
    entity_type,
    start_date,
    end_date,
    limit = 25,
    offset = 0,
  } = {}) {
    const params = { limit, offset };
    if (actor_id) params.actor_id = actor_id;
    if (action) params.action = action;
    if (entity_type) params.entity_type = entity_type;
    if (start_date) params.start_date = `${start_date}T00:00:00Z`;
    if (end_date) params.end_date = `${end_date}T23:59:59Z`;

    const response = await apiClient.get("/logs", { params });
    return response.data;
  },
};
