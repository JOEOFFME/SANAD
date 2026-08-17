import { API_BASE_URL } from "@/lib/config";
import { AUTH_STORAGE_KEY } from "@/stores/auth-store";

interface FastApiValidationError {
  detail?: unknown;
}

const REQUEST_TIMEOUT_MS = 15_000;

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly detail?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (typeof window !== "undefined" && !headers.has("Authorization")) {
    try {
      const session = JSON.parse(
        sessionStorage.getItem(AUTH_STORAGE_KEY) ?? "null",
      ) as { token?: string } | null;
      if (session?.token) headers.set("Authorization", `Bearer ${session.token}`);
    } catch {
      sessionStorage.removeItem(AUTH_STORAGE_KEY);
    }
  }
  if (
    init.body &&
    !(init.body instanceof FormData) &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json");
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers,
      signal: init.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    throw new ApiError(
      error instanceof DOMException && error.name === "TimeoutError"
        ? "Le serveur met trop de temps à répondre."
        : "Le serveur SANAD est inaccessible.",
      0,
      error,
    );
  }

  if (!response.ok) {
    let body: FastApiValidationError | undefined;
    try {
      body = (await response.json()) as FastApiValidationError;
    } catch {
      body = undefined;
    }

    const detail = body?.detail;
    const message =
      typeof detail === "string"
        ? detail
        : `La requête a échoué (${response.status}).`;
    if (response.status === 401 && typeof window !== "undefined") {
      sessionStorage.removeItem(AUTH_STORAGE_KEY);
      window.dispatchEvent(new Event("sanad:unauthorized"));
    }
    throw new ApiError(message, response.status, detail);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}
