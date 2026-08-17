"use client";

import {
  Activity,
  BarChart3,
  Boxes,
  CalendarClock,
  ChevronRight,
  Cuboid,
  LogOut,
  MoreHorizontal,
  RadioTower,
  UserRound,
  Wrench,
  X,
  type LucideIcon,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { AgentOrb } from "@/components/agent/agent-orb";
import { useLiveReadings } from "@/hooks/use-live-readings";
import { useAuthStore } from "@/stores/auth-store";
import { SystemHealth } from "./system-health";

interface AppShellProps {
  children: ReactNode;
}

interface NavigationItem {
  label: string;
  mobileLabel?: string;
  href: string;
  icon: LucideIcon;
  badge?: string;
}

const navigation: NavigationItem[] = [
  {
    label: "Supervision",
    mobileLabel: "Direct",
    href: "/",
    icon: RadioTower,
  },
  {
    label: "Jumeau 3D",
    mobileLabel: "Jumeau",
    href: "/jumeau-3d",
    icon: Cuboid,
    badge: "Live",
  },
  {
    label: "Équipements",
    mobileLabel: "Actifs",
    href: "/equipements",
    icon: Boxes,
  },
  { label: "Incidents", href: "/incidents", icon: Wrench },
  { label: "Performance", href: "/performance", icon: BarChart3 },
  {
    label: "Prochaines mises à jour",
    href: "/coming-updates",
    icon: CalendarClock,
  },
];

const mobileNavigation = navigation.slice(0, 4);
const secondaryNavigation = navigation.slice(4);

const roleLabels = {
  operator: "Opérateur",
  maintenance: "Maintenance",
  manager: "Responsable",
  admin: "Administrateur",
} as const;

export function AppShell({ children }: AppShellProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const pathname = usePathname();
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const currentItem = navigation.find((item) => isActivePath(pathname, item.href));
  const moreActive = secondaryNavigation.some((item) =>
    isActivePath(pathname, item.href),
  );

  if (pathname.startsWith("/presentation")) return <>{children}</>;

  return (
    <div className="min-h-screen bg-[#eef1f5] text-ink">
      <LiveConnection />
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 shadow-[0_1px_10px_rgba(15,23,42,0.05)] backdrop-blur-2xl">
        <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-7">
          <Link href="/" className="flex shrink-0 items-center" aria-label="Accueil SANAD">
            <span className="relative flex h-12 w-24 items-center justify-center">
              <Image
                src="/brand/sgs-logo-transparent.png"
                alt="Sanad Global Solution"
                fill
                sizes="96px"
                className="object-contain"
                priority
              />
            </span>
          </Link>

          <span className="hidden h-8 w-px bg-slate-200 sm:block" />
          <div className="flex min-w-0 items-center gap-2">
            <span className="hidden size-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700 sm:flex">
              <Activity className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-slate-900 sm:text-sm">
                Ligne de concassage
              </p>
              <p className="truncate text-[10px] font-medium text-slate-500">
                {currentItem?.label ?? "Centre de conduite"}
              </p>
            </div>
          </div>

          <div className="ml-auto hidden xl:block">
            <SystemHealth compact />
          </div>

          {user ? (
            <div className="flex min-w-0 items-center gap-2 border-l border-slate-200 pl-3 sm:pl-4">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-200">
                <UserRound className="size-4" aria-hidden="true" />
              </span>
              <div className="hidden min-w-0 md:block">
                <p className="max-w-36 truncate text-[11px] font-semibold text-slate-900">
                  {user.display_name}
                </p>
                <p className="text-[9px] font-medium text-slate-500">
                  {roleLabels[user.role]}
                </p>
              </div>
              <button
                type="button"
                onClick={logout}
                className="hidden size-9 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 sm:flex"
                aria-label="Se déconnecter"
                title="Se déconnecter"
              >
                <LogOut className="size-4" />
              </button>
            </div>
          ) : null}
        </div>

        <nav
          className="hidden h-12 items-center justify-center border-t border-slate-200/70 px-6 lg:flex"
          aria-label="Navigation principale"
        >
          <div className="flex items-center gap-1 rounded-lg bg-slate-100/90 p-1 ring-1 ring-inset ring-slate-200/70">
            {navigation.map((item) => (
              <DesktopNavigationLink
                key={item.href}
                item={item}
                pathname={pathname}
              />
            ))}
          </div>
        </nav>
      </header>

      <main
        className={
          pathname === "/jumeau-3d"
            ? "min-h-[calc(100dvh-4rem)] lg:min-h-[calc(100dvh-7rem)]"
            : "px-4 pb-28 pt-5 sm:px-6 lg:px-7 lg:pb-8 lg:pt-6"
        }
      >
        {children}
      </main>

      <nav
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/90 bg-white/90 pb-[env(safe-area-inset-bottom)] shadow-[0_-6px_24px_rgba(15,23,42,0.08)] backdrop-blur-2xl lg:hidden"
        aria-label="Navigation mobile"
      >
        <div className="grid min-h-[68px] grid-cols-5 px-1.5">
          {mobileNavigation.map((item) => (
            <MobileNavigationLink key={item.href} item={item} pathname={pathname} />
          ))}
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className={`flex min-w-0 flex-col items-center justify-center gap-1 rounded-lg text-[10px] font-semibold ${
              moreActive || moreOpen ? "text-blue-700" : "text-slate-500"
            }`}
            aria-label="Plus de sections"
            aria-expanded={moreOpen}
          >
            <span
              className={`flex h-7 min-w-11 items-center justify-center rounded-lg ${
                moreActive || moreOpen ? "bg-blue-100" : ""
              }`}
            >
              <MoreHorizontal className="size-5" />
            </span>
            <span>Plus</span>
          </button>
        </div>
      </nav>

      {moreOpen ? (
        <MobileMoreSheet
          pathname={pathname}
          user={user}
          onClose={() => setMoreOpen(false)}
          onLogout={logout}
        />
      ) : null}

      <AgentOrb />
    </div>
  );
}

function LiveConnection() {
  useLiveReadings();
  return null;
}

function DesktopNavigationLink({
  item,
  pathname,
}: {
  item: NavigationItem;
  pathname: string;
}) {
  const Icon = item.icon;
  const active = isActivePath(pathname, item.href);
  return (
    <Link
      href={item.href}
      className={`flex h-8 shrink-0 items-center gap-2 rounded-md px-3 text-xs font-semibold transition-all ${
        active
          ? "bg-white text-slate-950 shadow-[0_1px_3px_rgba(15,23,42,0.14)] ring-1 ring-inset ring-slate-200"
          : "text-slate-500 hover:bg-white/70 hover:text-slate-900"
      }`}
      aria-current={active ? "page" : undefined}
    >
      <Icon className={`size-4 ${active ? "text-blue-600" : ""}`} aria-hidden="true" />
      <span>{item.label}</span>
      {item.badge ? (
        <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[8px] font-bold uppercase text-blue-700">
          {item.badge}
        </span>
      ) : null}
    </Link>
  );
}

function MobileNavigationLink({
  item,
  pathname,
}: {
  item: NavigationItem;
  pathname: string;
}) {
  const Icon = item.icon;
  const active = isActivePath(pathname, item.href);
  return (
    <Link
      href={item.href}
      className={`flex min-w-0 flex-col items-center justify-center gap-1 rounded-lg text-[10px] font-semibold ${
        active ? "text-blue-700" : "text-slate-500"
      }`}
      aria-current={active ? "page" : undefined}
    >
      <span
        className={`relative flex h-7 min-w-11 items-center justify-center rounded-lg ${
          active ? "bg-blue-100" : ""
        }`}
      >
        <Icon className="size-5" aria-hidden="true" />
        {item.badge ? (
          <span className="absolute -right-1 -top-1 size-1.5 rounded-full bg-blue-500" />
        ) : null}
      </span>
      <span className="max-w-full truncate px-0.5">
        {item.mobileLabel ?? item.label}
      </span>
    </Link>
  );
}

function MobileMoreSheet({
  pathname,
  user,
  onClose,
  onLogout,
}: {
  pathname: string;
  user: ReturnType<typeof useAuthStore.getState>["user"];
  onClose: () => void;
  onLogout: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[60] lg:hidden">
      <button
        type="button"
        className="absolute inset-0 bg-slate-950/25 backdrop-blur-[2px]"
        onClick={onClose}
        aria-label="Fermer le panneau"
      />
      <section className="absolute inset-x-2 bottom-2 overflow-hidden rounded-lg border border-white/80 bg-white/95 shadow-2xl backdrop-blur-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-950">Plus</h2>
            <p className="text-[11px] text-slate-500">Outils et vues complémentaires</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex size-8 items-center justify-center rounded-full bg-slate-100 text-slate-600"
            aria-label="Fermer"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="p-2">
          {secondaryNavigation.map((item) => {
            const Icon = item.icon;
            const active = isActivePath(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onClose}
                className={`flex min-h-14 items-center gap-3 rounded-lg px-3 ${
                  active ? "bg-blue-50 text-blue-900" : "text-slate-800"
                }`}
              >
                <span className="flex size-9 items-center justify-center rounded-lg bg-slate-100 text-blue-700">
                  <Icon className="size-4" />
                </span>
                <span className="min-w-0 flex-1 text-sm font-semibold">{item.label}</span>
                <ChevronRight className="size-4 text-slate-400" />
              </Link>
            );
          })}
        </div>

        <div className="border-t border-slate-200 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <SystemHealth compact />
          {user ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onLogout();
              }}
              className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-slate-100 text-xs font-semibold text-slate-700"
            >
              <LogOut className="size-4" /> Déconnexion
            </button>
          ) : null}
        </div>
      </section>
    </div>
  );
}

function isActivePath(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}
