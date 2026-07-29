import { apiRequest } from "./client";
import type { AuthConfig, AuthResponse, AuthUser } from "./types";

export const getAuthConfig = (): Promise<AuthConfig> =>
  apiRequest<AuthConfig>("/auth/config", { cache: "no-store" });

export const login = (credentials: {
  username: string;
  password: string;
}): Promise<AuthResponse> =>
  apiRequest<AuthResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify(credentials),
  });

export const getCurrentUser = (): Promise<AuthUser> =>
  apiRequest<AuthUser>("/auth/me", { cache: "no-store" });
