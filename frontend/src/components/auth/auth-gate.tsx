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
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { getAuthConfig, getCurrentUser, login } from "@/lib/api/auth";
import { useAuthStore } from "@/stores/auth-store";

export function AuthGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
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

  if (pathname.startsWith("/presentation")) return children;

  if (authConfig.isPending || !hydrated) return <BootScreen />;
  if (authConfig.isError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#eef1f5] px-5 text-center">
        <div className="w-full max-w-sm rounded-lg border border-white bg-white/90 p-7 shadow-xl backdrop-blur-xl">
          <span className="mx-auto flex size-11 items-center justify-center rounded-full bg-red-50 text-red-600">
            <AlertTriangle className="size-5" />
          </span>
          <p className="mt-3 text-sm font-bold text-slate-900">
            Le service d’authentification est inaccessible
          </p>
          <button
            type="button"
            onClick={() => authConfig.refetch()}
            className="mt-5 h-10 rounded-lg bg-blue-600 px-5 text-xs font-semibold text-white shadow-sm hover:bg-blue-700"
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
    <div className="relative min-h-screen overflow-hidden bg-[#101b25]">
      <Image
        src="/brand/auth-industrial-plant.webp"
        alt="Ligne de concassage connectée supervisée par SANAD"
        fill
        sizes="100vw"
        className="pointer-events-none object-cover object-center"
        priority
      />
      <div className="absolute inset-0 bg-slate-950/35" aria-hidden="true" />

      <div className="relative flex min-h-screen items-center justify-center px-4 py-6 sm:px-8 lg:justify-start lg:px-14 xl:px-24">
        <main className="w-full max-w-[430px] rounded-lg border border-white/70 bg-white/95 p-6 shadow-[0_24px_80px_rgba(2,8,23,0.34)] backdrop-blur-2xl sm:p-8">
          <div className="flex justify-center sm:justify-start">
            <span className="relative flex h-24 w-44 shrink-0 items-center justify-center">
              <Image
                src="/brand/sgs-logo-transparent.png"
                alt="Sanad Global Solution"
                fill
                sizes="176px"
                className="pointer-events-none object-contain"
                priority
              />
            </span>
          </div>
          <div className="mt-7">
            <p className="text-xs font-semibold text-blue-700">Centre de conduite</p>
            <h1 className="mt-1 text-2xl font-bold text-slate-950">Bienvenue</h1>
            <p className="mt-1 text-sm leading-5 text-slate-500">
              Connectez-vous à votre espace opérationnel.
            </p>
          </div>
          <form
            className="mt-7 space-y-4"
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
                className="mt-1.5 h-12 w-full rounded-lg border border-slate-200 bg-slate-50/80 px-3.5 text-sm text-slate-950 outline-none transition-colors focus:border-blue-500 focus:bg-white"
              />
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              Mot de passe
              <span className="relative mt-1 block">
                <input
                  required
                  minLength={1}
                  type={passwordVisible ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                className="h-12 w-full rounded-lg border border-slate-200 bg-slate-50/80 px-3.5 pr-12 text-sm text-slate-950 outline-none transition-colors focus:border-blue-500 focus:bg-white"
                />
                <button
                  type="button"
                  onClick={() => setPasswordVisible((visible) => !visible)}
                  className="absolute right-1.5 top-1.5 flex size-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70"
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
                !username.trim() || !password || authenticate.isPending
              }
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:bg-slate-300"
            >
              {authenticate.isPending ? (
                <LoaderCircle className="size-4 animate-spin" />
              ) : (
                <LockKeyhole className="size-4" />
              )}
              Se connecter
            </button>
            {authenticate.isError ? (
              <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800">
                {authenticate.error.message}
              </p>
            ) : null}
          </form>
          <div className="mt-6 flex items-center justify-center gap-2 border-t border-slate-200 pt-5 text-[11px] font-medium text-slate-500 sm:justify-start">
            <LockKeyhole className="size-3.5 text-blue-600" />
            Session sécurisée du poste opérateur
          </div>
        </main>

        <aside className="absolute bottom-8 right-8 hidden items-center gap-3 rounded-lg border border-white/20 bg-slate-950/55 px-4 py-3 text-white backdrop-blur-xl lg:flex">
          <span className="flex size-9 items-center justify-center rounded-full bg-blue-500/20 text-blue-200">
            <RadioTower className="size-4" />
          </span>
          <div>
            <p className="text-xs font-semibold">Ligne de concassage</p>
            <p className="text-[10px] text-slate-300">Supervision et continuité opérationnelle</p>
          </div>
        </aside>
      </div>
    </div>
  );
}

function BootScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#eef1f5] text-slate-900">
      <div className="text-center">
        <span className="relative mx-auto flex h-28 w-52 items-center justify-center">
          <Image
            src="/brand/sgs-logo-transparent.png"
            alt="Sanad Global Solution"
            fill
            sizes="208px"
            className="pointer-events-none object-contain"
            priority
          />
        </span>
        <LoaderCircle className="mx-auto mt-5 size-5 animate-spin text-blue-600" />
        <p className="mt-2 text-xs font-semibold text-slate-500">
          Initialisation du poste
        </p>
      </div>
    </div>
  );
}
