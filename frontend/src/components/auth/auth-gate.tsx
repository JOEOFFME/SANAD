"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  RadioTower,
} from "lucide-react";
import Image from "next/image";
import { useEffect, useState, type ReactNode } from "react";
import { getAuthConfig, getCurrentUser, login } from "@/lib/api/auth";
import { useAuthStore } from "@/stores/auth-store";

export function AuthGate({ children }: { children: ReactNode }) {
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const token = useAuthStore((state) => state.token);
  const hydrated = useAuthStore((state) => state.hydrated);
  const hydrate = useAuthStore((state) => state.hydrate);
  const setSession = useAuthStore((state) => state.setSession);
  const logout = useAuthStore((state) => state.logout);
  const authConfig = useQuery({
    queryKey: ["auth", "config"],
    queryFn: getAuthConfig,
    retry: 2,
  });
  const currentUser = useQuery({
    queryKey: ["auth", "me", token],
    queryFn: getCurrentUser,
    enabled: authConfig.data?.enabled === true && hydrated && Boolean(token),
    retry: false,
  });
  const authenticate = useMutation({
    mutationFn: login,
    onSuccess: (session) => {
      setSession(session);
      setPassword("");
    },
  });

  useEffect(() => hydrate(), [hydrate]);
  useEffect(() => {
    const handleUnauthorized = () => logout();
    window.addEventListener("sanad:unauthorized", handleUnauthorized);
    return () =>
      window.removeEventListener("sanad:unauthorized", handleUnauthorized);
  }, [logout]);
  useEffect(() => {
    if (currentUser.isError) logout();
  }, [currentUser.isError, logout]);

  if (authConfig.isPending || !hydrated) return <BootScreen />;
  if (authConfig.isError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 px-5 text-center">
        <div>
          <AlertTriangle className="mx-auto size-7 text-red-600" />
          <p className="mt-3 text-sm font-bold text-slate-900">
            Le service d’authentification est inaccessible
          </p>
          <button
            type="button"
            onClick={() => authConfig.refetch()}
            className="mt-4 h-9 rounded-md bg-brand px-4 text-xs font-bold text-white"
          >
            Réessayer
          </button>
        </div>
      </div>
    );
  }
  if (!authConfig.data.enabled) return children;
  if (token && currentUser.isPending) return <BootScreen />;
  if (token && currentUser.data) return children;

  return (
    <div className="grid min-h-screen bg-[#17212b] lg:grid-cols-[minmax(420px,0.8fr)_minmax(520px,1.2fr)]">
      <main className="flex items-center justify-center bg-white px-6 py-10">
        <div className="w-full max-w-sm">
          <div className="flex items-center gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-md bg-slate-100">
              <Image
                src="/brand/sanad-logo.png"
                alt="SANAD Industrie"
                width={40}
                height={40}
                className="size-10 object-contain"
                priority
              />
            </span>
            <div>
              <p className="text-lg font-black text-slate-950">SANAD</p>
              <p className="text-xs text-slate-500">Centre de conduite Industrie 4.0</p>
            </div>
          </div>
          <div className="mt-10">
            <div className="flex items-center gap-2 text-xs font-bold uppercase text-brand">
              <LockKeyhole className="size-3.5" />
              Accès sécurisé
            </div>
            <h1 className="mt-2 text-2xl font-bold text-slate-950">
              Ouvrir une session
            </h1>
          </div>
          <form
            className="mt-6 space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              authenticate.mutate({ username: username.trim(), password });
            }}
          >
            <label className="block text-xs font-semibold text-slate-700">
              Identifiant
              <input
                required
                autoComplete="username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                className="mt-1 h-11 w-full rounded-md border border-slate-300 px-3 text-sm outline-none focus:border-blue-500"
              />
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              Mot de passe
              <span className="relative mt-1 block">
                <input
                  required
                  minLength={8}
                  type={passwordVisible ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="h-11 w-full rounded-md border border-slate-300 px-3 pr-11 text-sm outline-none focus:border-blue-500"
                />
                <button
                  type="button"
                  onClick={() => setPasswordVisible((visible) => !visible)}
                  className="absolute right-1 top-1 flex size-9 items-center justify-center rounded text-slate-500 hover:bg-slate-100"
                  aria-label={
                    passwordVisible
                      ? "Masquer le mot de passe"
                      : "Afficher le mot de passe"
                  }
                  title={
                    passwordVisible
                      ? "Masquer le mot de passe"
                      : "Afficher le mot de passe"
                  }
                >
                  {passwordVisible ? (
                    <EyeOff className="size-4" />
                  ) : (
                    <Eye className="size-4" />
                  )}
                </button>
              </span>
            </label>
            <button
              type="submit"
              disabled={
                !username.trim() || password.length < 8 || authenticate.isPending
              }
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-brand text-sm font-bold text-white hover:bg-brand-dark disabled:bg-slate-300"
            >
              {authenticate.isPending ? (
                <LoaderCircle className="size-4 animate-spin" />
              ) : (
                <LockKeyhole className="size-4" />
              )}
              Se connecter
            </button>
            {authenticate.isError ? (
              <p className="rounded-md border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800">
                {authenticate.error.message}
              </p>
            ) : null}
          </form>
        </div>
      </main>
      <aside className="relative hidden overflow-hidden bg-[#e8eff4] lg:block">
        <div className="absolute inset-0 grid grid-cols-2 grid-rows-2 gap-px bg-slate-300">
          {["hopper", "conveyor", "crusher", "screen"].map((machine) => (
            <div
              key={machine}
              className="relative bg-[#edf3f8]"
            >
              <Image
                src={`/machines/${machine}.webp`}
                alt=""
                fill
                sizes="30vw"
                className="object-contain p-8"
                priority
              />
            </div>
          ))}
        </div>
        <div className="absolute inset-x-0 bottom-0 flex items-center gap-3 bg-[#17212b]/95 px-8 py-6 text-white">
          <RadioTower className="size-5 text-blue-400" />
          <div>
            <p className="text-sm font-bold">Ligne de concassage SANAD</p>
            <p className="text-xs text-slate-400">
              Supervision, maintenance et continuité opérationnelle
            </p>
          </div>
        </div>
      </aside>
    </div>
  );
}

function BootScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#17212b] text-white">
      <div className="text-center">
        <span className="mx-auto flex size-12 items-center justify-center rounded-md bg-white">
          <Image
            src="/brand/sanad-logo.png"
            alt="SANAD Industrie"
            width={44}
            height={44}
            className="size-11 object-contain"
            priority
          />
        </span>
        <LoaderCircle className="mx-auto mt-5 size-5 animate-spin text-blue-400" />
        <p className="mt-2 text-xs font-semibold text-slate-400">
          Initialisation du poste
        </p>
      </div>
    </div>
  );
}
