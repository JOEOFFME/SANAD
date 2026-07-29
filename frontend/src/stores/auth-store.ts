import { create } from "zustand";
import type { AuthResponse, AuthUser } from "@/lib/api/types";

export const AUTH_STORAGE_KEY = "sanad.auth";

interface AuthState {
  token: string | null;
  user: AuthUser | null;
  expiresAt: string | null;
  hydrated: boolean;
  hydrate: () => void;
  setSession: (session: AuthResponse) => void;
  logout: () => void;
}

interface StoredSession {
  token: string;
  user: AuthUser;
  expiresAt: string;
}

export const useAuthStore = create<AuthState>((set) => ({
  token: null,
  user: null,
  expiresAt: null,
  hydrated: false,
  hydrate: () => {
    const raw = sessionStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) {
      set({ hydrated: true });
      return;
    }
    try {
      const stored = JSON.parse(raw) as StoredSession;
      if (new Date(stored.expiresAt).getTime() <= Date.now()) {
        sessionStorage.removeItem(AUTH_STORAGE_KEY);
        set({ hydrated: true });
        return;
      }
      set({
        token: stored.token,
        user: stored.user,
        expiresAt: stored.expiresAt,
        hydrated: true,
      });
    } catch {
      sessionStorage.removeItem(AUTH_STORAGE_KEY);
      set({ hydrated: true });
    }
  },
  setSession: (session) => {
    const stored: StoredSession = {
      token: session.access_token,
      user: session.user,
      expiresAt: session.expires_at,
    };
    sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(stored));
    set({
      token: stored.token,
      user: stored.user,
      expiresAt: stored.expiresAt,
      hydrated: true,
    });
  },
  logout: () => {
    sessionStorage.removeItem(AUTH_STORAGE_KEY);
    set({ token: null, user: null, expiresAt: null, hydrated: true });
  },
}));
