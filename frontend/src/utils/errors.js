/**
 * Normalize Axios and FastAPI error responses into user-friendly messages.
 */
export function extractApiErrorMessage(error, fallback = "An unexpected error occurred.") {
  if (!error) return fallback;

  if (error.code === "ERR_NETWORK" || !error.response) {
    return "Unable to reach the server. Please verify the backend API is running.";
  }

  const data = error.response?.data;
  if (data) {
    if (typeof data.message === "string" && data.message.trim()) {
      return data.message;
    }
    if (typeof data.detail === "string" && data.detail.trim()) {
      return data.detail;
    }
    if (Array.isArray(data.details) && data.details.length > 0) {
      return data.details.map((d) => d.msg).filter(Boolean).join(" ");
    }
  }

  return fallback;
}
