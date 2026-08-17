"use client";

import { useEffect } from "react";
import { getLiveReadingsUrl, parseLiveReadings } from "@/lib/api/live-stream";
import { AUTH_STORAGE_KEY } from "@/stores/auth-store";
import { useLiveStore } from "@/stores/live-store";

const RECONNECT_MIN_MS = 1_000;
const RECONNECT_MAX_MS = 30_000;
const STREAM_WATCHDOG_MS = 45_000;
const MAX_EVENT_BUFFER_BYTES = 2_000_000;

export function useLiveReadings(): void {
  const mergeReadings = useLiveStore((state) => state.mergeReadings);
  const setConnectionStatus = useLiveStore(
    (state) => state.setConnectionStatus,
  );
  const markStreamActivity = useLiveStore(
    (state) => state.markStreamActivity,
  );

  useEffect(() => {
    let controller: AbortController | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let watchdogTimer: ReturnType<typeof setInterval> | null = null;
    let disposed = false;
    let reconnectAttempt = 0;
    let retryAllowed = true;

    const clearTimers = () => {
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (watchdogTimer) clearInterval(watchdogTimer);
      reconnectTimer = null;
      watchdogTimer = null;
    };

    const scheduleReconnect = () => {
      if (disposed || !retryAllowed || reconnectTimer) return;
      const baseDelay = Math.min(
        RECONNECT_MAX_MS,
        RECONNECT_MIN_MS * 2 ** reconnectAttempt,
      );
      const jitteredDelay = Math.round(baseDelay * (0.8 + Math.random() * 0.4));
      reconnectAttempt += 1;
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        void connect();
      }, jitteredDelay);
    };

    const connect = async () => {
      if (disposed || controller) return;
      if (!navigator.onLine) {
        setConnectionStatus("disconnected");
        return;
      }

      setConnectionStatus("connecting");
      controller = new AbortController();
      const activeController = controller;
      let lastActivityAt = Date.now();
      try {
        const headers = new Headers({ Accept: "text/event-stream" });
        const token = readStoredToken();
        if (token) headers.set("Authorization", `Bearer ${token}`);
        const response = await fetch(getLiveReadingsUrl(), {
          headers,
          signal: activeController.signal,
          cache: "no-store",
        });
        if (response.status === 401) {
          retryAllowed = false;
          sessionStorage.removeItem(AUTH_STORAGE_KEY);
          window.dispatchEvent(new Event("sanad:unauthorized"));
          return;
        }
        if (!response.ok || !response.body) {
          throw new Error(`Live stream unavailable (${response.status})`);
        }

        reconnectAttempt = 0;
        setConnectionStatus("connected");
        markStreamActivity();
        watchdogTimer = setInterval(() => {
          if (Date.now() - lastActivityAt > STREAM_WATCHDOG_MS) {
            activeController.abort("stream-watchdog-timeout");
          }
        }, 5_000);

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (!disposed) {
          const { done, value } = await reader.read();
          if (done) break;
          lastActivityAt = Date.now();
          markStreamActivity();
          buffer += decoder.decode(value, { stream: true });
          if (buffer.length > MAX_EVENT_BUFFER_BYTES) {
            throw new Error("Live stream event exceeded the safety limit");
          }
          const frames = buffer.split(/\r?\n\r?\n/);
          buffer = frames.pop() ?? "";
          for (const frame of frames) {
            const payload = frame
              .split(/\r?\n/)
              .filter((line) => line.startsWith("data:"))
              .map((line) => line.slice(5).trimStart())
              .join("\n");
            if (!payload) continue;
            try {
              mergeReadings(parseLiveReadings(payload));
            } catch {
              // A malformed event is isolated without dropping a healthy stream.
            }
          }
        }
      } catch (error) {
        if (disposed) return;
        if (!(error instanceof DOMException && error.name === "AbortError")) {
          setConnectionStatus("disconnected");
        }
      } finally {
        if (watchdogTimer) clearInterval(watchdogTimer);
        watchdogTimer = null;
        if (controller === activeController) controller = null;
        if (!disposed && retryAllowed) {
          setConnectionStatus("disconnected");
          scheduleReconnect();
        }
      }
    };

    const handleOnline = () => {
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = null;
      reconnectAttempt = 0;
      retryAllowed = true;
      void connect();
    };
    const handleOffline = () => {
      setConnectionStatus("disconnected");
      controller?.abort("browser-offline");
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    void connect();

    return () => {
      disposed = true;
      retryAllowed = false;
      clearTimers();
      controller?.abort("component-unmounted");
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [markStreamActivity, mergeReadings, setConnectionStatus]);
}

function readStoredToken(): string | null {
  try {
    const session = JSON.parse(
      sessionStorage.getItem(AUTH_STORAGE_KEY) ?? "null",
    ) as { token?: string } | null;
    return session?.token ?? null;
  } catch {
    sessionStorage.removeItem(AUTH_STORAGE_KEY);
    return null;
  }
}
