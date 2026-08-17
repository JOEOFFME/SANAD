import {
  BellRing,
  CalendarClock,
  ChartNoAxesCombined,
  ClipboardCheck,
  Network,
  ShieldCheck,
  Wrench,
  type LucideIcon,
} from "lucide-react";
interface RoadmapItem {
  title: string;
  description: string;
  status: "En conception" | "Planifiée" | "Exploration";
  icon: LucideIcon;
}

const roadmap: RoadmapItem[] = [
  {
    title: "Estimation de durée de vie restante",
    description:
      "Estimation du temps avant intervention à partir des dérives confirmées, des incidents et des validations maintenance du site.",
    status: "En conception",
    icon: ChartNoAxesCombined,
  },
  {
    title: "Connecteur GMAO",
    description:
      "Synchronisation des incidents, ordres de travail, pièces et responsables avec la GMAO du site.",
    status: "Planifiée",
    icon: Wrench,
  },
  {
    title: "Rapport de relève",
    description:
      "Synthèse automatique des alarmes, interventions, pertes de signal et événements entre deux équipes.",
    status: "Planifiée",
    icon: ClipboardCheck,
  },
  {
    title: "Connecteurs OPC-UA et historien",
    description:
      "Acquisition industrielle standardisée en complément du pipeline MQTT actuel.",
    status: "Planifiée",
    icon: Network,
  },
  {
    title: "Notifications ciblées",
    description:
      "Escalade par rôle et criticité vers les canaux mobiles autorisés par le site.",
    status: "Exploration",
    icon: BellRing,
  },
  {
    title: "Pilotage multi-site",
    description:
      "Comparaison de lignes, consolidation des indicateurs et gouvernance centrale des actifs.",
    status: "Exploration",
    icon: ShieldCheck,
  },
];

const statusStyles: Record<RoadmapItem["status"], string> = {
  "En conception": "bg-blue-50 text-blue-800",
  Planifiée: "bg-amber-50 text-amber-800",
  Exploration: "bg-slate-100 text-slate-700",
};

export default function ComingUpdatesPage() {
  const nextItem = roadmap[0];
  if (!nextItem) return null;

  return (
    <div className="w-full">
      <div className="mb-6">
        <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-blue-700">
          <CalendarClock className="size-3.5" aria-hidden="true" />
          Feuille de route
        </div>
        <h1 className="text-2xl font-bold text-slate-950 sm:text-[26px]">
          Coming updates
        </h1>
        <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-500">
          Les prochaines capacités prévues pour enrichir la supervision et les opérations de maintenance.
        </p>
      </div>

      <section
        className="grid overflow-hidden rounded-lg border border-white bg-white shadow-[0_8px_30px_rgba(15,23,42,0.07)] ring-1 ring-inset ring-slate-200/80 lg:grid-cols-[260px_minmax(0,1fr)]"
        aria-labelledby="next-feature-heading"
      >
        <div className="flex min-h-40 flex-col justify-center border-b border-slate-200 bg-blue-50 px-5 py-5 lg:border-b-0 lg:border-r">
          <span className="mb-3 flex size-10 items-center justify-center rounded-lg bg-white text-blue-700 shadow-sm">
            <ClipboardCheck className="size-5" aria-hidden="true" />
          </span>
          <p className="text-xs font-bold uppercase text-blue-700">Prochaine fonction</p>
          <h2 id="next-feature-heading" className="mt-1 text-lg font-bold text-slate-950">
            {nextItem.title}
          </h2>
        </div>
        <div className="flex min-h-40 items-center px-5 py-6 lg:px-7">
          <div>
            <p className="max-w-3xl text-sm leading-6 text-slate-600">
              {nextItem.description}
            </p>
            <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold text-slate-600">
              <span className="rounded-lg bg-slate-100 px-2 py-1">Durée de vie</span>
              <span className="rounded-lg bg-slate-100 px-2 py-1">Validation maintenance</span>
              <span className="rounded-lg bg-slate-100 px-2 py-1">Planification GMAO</span>
            </div>
          </div>
        </div>
      </section>

      <section className="mt-7" aria-labelledby="roadmap-heading">
        <div className="mb-3 border-b border-slate-200 pb-3">
          <h2 id="roadmap-heading" className="text-base font-bold text-slate-950">
            Fonctions à venir
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Ordre indicatif, sans engagement de date.
          </p>
        </div>

        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {roadmap.map((item, index) => {
            const Icon = item.icon;
            return (
              <article
                key={item.title}
                className="flex min-h-[220px] flex-col rounded-lg border border-white bg-white p-5 shadow-[0_5px_20px_rgba(15,23,42,0.06)] ring-1 ring-inset ring-slate-200/80"
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="flex size-10 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  <span
                    className={`rounded-lg px-2 py-1 text-[10px] font-bold ${statusStyles[item.status]}`}
                  >
                    {item.status}
                  </span>
                </div>
                <p className="mt-5 text-[11px] font-bold text-slate-400">
                  {String(index + 1).padStart(2, "0")}
                </p>
                <h3 className="mt-1 text-sm font-bold text-slate-950">{item.title}</h3>
                <p className="mt-2 text-xs leading-5 text-slate-500">{item.description}</p>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
