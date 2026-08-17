"use client";

import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BrainCircuit,
  Check,
  ChevronRight,
  Clock3,
  Database,
  FileSearch,
  Factory,
  Gauge,
  HardDrive,
  Maximize2,
  Minimize2,
  Network,
  Play,
  Printer,
  RadioTower,
  Route,
  ServerCog,
  ShieldCheck,
  TimerReset,
  Users,
  Wrench,
  X,
  type LucideIcon,
} from "lucide-react";
import Image from "next/image";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";


const slideTitles = [
  "Vision",
  "Enjeu opérationnel",
  "Boucle de décision",
  "Supervision live",
  "Topologie configurable",
  "Jumeau 3D",
  "Agent outillé",
  "Architecture de confiance",
  "Déploiement",
  "Modèle commercial",
  "ROI paramétrable",
  "Proposition de pilote",
];

const mad = new Intl.NumberFormat("fr-FR", {
  style: "currency",
  currency: "MAD",
  maximumFractionDigits: 0,
});

export function CompanyDeck() {
  const [activeSlide, setActiveSlide] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const lastSlide = slideTitles.length - 1;

  const goTo = useCallback(
    (next: number) => {
      const bounded = Math.max(0, Math.min(next, lastSlide));
      setActiveSlide(bounded);
      window.history.replaceState(null, "", `#${bounded + 1}`);
      window.scrollTo({ top: 0, behavior: "instant" });
    },
    [lastSlide],
  );

  useEffect(() => {
    const initial = Number(window.location.hash.slice(1)) - 1;
    if (Number.isInteger(initial) && initial >= 0 && initial <= lastSlide) {
      setActiveSlide(initial);
    }
  }, [lastSlide]);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.matches("input, select, textarea")) return;
      if (["ArrowRight", "PageDown", " "].includes(event.key)) {
        event.preventDefault();
        goTo(activeSlide + 1);
      }
      if (["ArrowLeft", "PageUp"].includes(event.key)) {
        event.preventDefault();
        goTo(activeSlide - 1);
      }
      if (event.key === "Home") goTo(0);
      if (event.key === "End") goTo(lastSlide);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [activeSlide, goTo, lastSlide]);

  useEffect(() => {
    const handleFullscreen = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", handleFullscreen);
    return () => document.removeEventListener("fullscreenchange", handleFullscreen);
  }, []);

  const slides = useMemo(
    () => [
      <CoverSlide key="cover" />,
      <OperationalGapSlide key="gap" />,
      <DecisionLoopSlide key="loop" />,
      <SupervisionSlide key="supervision" />,
      <TopologySlide key="topology" />,
      <TwinSlide key="twin" />,
      <AgentSlide key="agent" />,
      <ArchitectureSlide key="architecture" />,
      <DeploymentSlide key="deployment" />,
      <BusinessModelSlide key="business" />,
      <RoiSlide key="roi" />,
      <PilotSlide key="pilot" />,
    ],
    [],
  );

  async function toggleFullscreen() {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  }

  return (
    <div className="min-h-screen bg-[#09131c] text-slate-950">
      <div
        className="presentation-controls fixed inset-x-0 top-0 z-50 h-1 bg-slate-700"
        aria-hidden="true"
      >
        <div
          className="h-full bg-blue-500 transition-[width] duration-300"
          style={{ width: `${((activeSlide + 1) / slideTitles.length) * 100}%` }}
        />
      </div>

      <header className="presentation-controls fixed inset-x-0 top-1 z-40 flex h-14 items-center border-b border-slate-700 bg-[#101d28]/95 px-3 text-white backdrop-blur sm:px-5">
        <div className="flex min-w-0 items-center">
          <span className="relative flex h-12 w-24 shrink-0 items-center justify-center">
            <Image
              src="/brand/sgs-logo-transparent.png"
              alt="Sanad Global Solution"
              fill
              sizes="96px"
              className="object-contain"
            />
          </span>
        </div>

        <select
          value={activeSlide}
          onChange={(event) => goTo(Number(event.target.value))}
          className="ml-3 h-8 min-w-0 max-w-56 flex-1 rounded border border-slate-600 bg-slate-800 px-2 text-[11px] font-semibold text-white sm:ml-auto sm:flex-none"
          aria-label="Choisir une diapositive"
        >
          {slideTitles.map((title, index) => (
            <option key={title} value={index}>
              {index + 1}. {title}
            </option>
          ))}
        </select>

        <div className="ml-2 flex items-center gap-1">
          <ControlButton
            label={fullscreen ? "Quitter le plein écran" : "Plein écran"}
            icon={fullscreen ? Minimize2 : Maximize2}
            onClick={() => void toggleFullscreen()}
          />
          <ControlButton label="Imprimer" icon={Printer} onClick={() => window.print()} />
        </div>
      </header>

      <main>
        {slides.map((slide, index) => (
          <div
            key={slideTitles[index]}
            className={`presentation-slide min-h-screen ${
              index === activeSlide ? "block" : "hidden"
            }`}
            aria-hidden={index !== activeSlide}
          >
            {slide}
          </div>
        ))}
      </main>

      <footer className="presentation-controls fixed inset-x-0 bottom-0 z-40 flex h-14 items-center border-t border-slate-700 bg-[#101d28]/95 px-3 text-white backdrop-blur sm:px-5">
        <button
          type="button"
          onClick={() => goTo(activeSlide - 1)}
          disabled={activeSlide === 0}
          className="flex size-9 items-center justify-center rounded border border-slate-600 text-slate-200 hover:bg-slate-800 disabled:opacity-30"
          aria-label="Diapositive précédente"
          title="Précédente"
        >
          <ArrowLeft className="size-4" />
        </button>

        <div className="mx-auto flex items-center gap-1.5" aria-label="Progression">
          {slideTitles.map((title, index) => (
            <button
              key={title}
              type="button"
              onClick={() => goTo(index)}
              className={`h-1.5 rounded-full transition-[width,background-color] ${
                index === activeSlide ? "w-8 bg-blue-400" : "w-2 bg-slate-600"
              }`}
              aria-label={`Afficher ${title}`}
              aria-current={index === activeSlide ? "step" : undefined}
            />
          ))}
        </div>

        <span className="mr-3 hidden font-mono text-[10px] text-slate-400 sm:inline">
          {String(activeSlide + 1).padStart(2, "0")} / {slideTitles.length}
        </span>
        <button
          type="button"
          onClick={() => goTo(activeSlide + 1)}
          disabled={activeSlide === lastSlide}
          className="flex size-9 items-center justify-center rounded bg-blue-600 text-white hover:bg-blue-500 disabled:bg-slate-700 disabled:text-slate-500"
          aria-label="Diapositive suivante"
          title="Suivante"
        >
          <ArrowRight className="size-4" />
        </button>
      </footer>
    </div>
  );
}

function CoverSlide() {
  return (
    <section className="relative flex min-h-screen items-end overflow-hidden bg-[#09131c] px-6 pb-24 pt-20 text-white sm:px-10 lg:px-16 lg:pb-28">
      <Image
        src="/presentation/twin3d.png"
        alt="Jumeau 3D de la ligne de concassage SANAD"
        fill
        priority
        sizes="100vw"
        className="object-cover object-center"
      />
      <div className="absolute inset-0 bg-[#071018]/75" />
      <div className="relative max-w-5xl">
        <div className="mb-7 flex items-center gap-3">
          <span className="relative flex h-24 w-40 items-center justify-center">
            <Image
              src="/brand/sgs-logo-transparent.png"
              alt="Sanad Global Solution"
              fill
              sizes="160px"
              className="object-contain drop-shadow-[0_1px_2px_rgba(255,255,255,0.25)]"
            />
          </span>
          <div>
            <p className="text-sm font-bold uppercase text-blue-300">Industrie 4.0 · Mines & carrières</p>
            <p className="text-xs text-slate-300">Système opérationnel de confiance</p>
          </div>
        </div>
        <h1 className="text-5xl font-black leading-none sm:text-6xl lg:text-7xl">
          SANAD Industrie
        </h1>
        <p className="mt-5 max-w-4xl text-xl font-semibold leading-8 text-slate-100 sm:text-2xl lg:text-3xl lg:leading-10">
          Transformer chaque signal de la ligne en une décision explicable, traçable et actionnable.
        </p>
        <div className="mt-10 grid max-w-4xl grid-cols-3 border-y border-white/25 py-5">
          <CoverMetric value="Temps réel" label="État procédé" />
          <CoverMetric value="30 min" label="Revue autonome" bordered />
          <CoverMetric value="0 invention" label="Preuve obligatoire" />
        </div>
      </div>
    </section>
  );
}

function OperationalGapSlide() {
  return (
    <SlideFrame
      eyebrow="01 · Enjeu"
      title="Le risque n'est pas l'absence de données. C'est le délai avant une décision fiable."
      subtitle="Dans une ligne minière, capteurs, historique, documentation et expérience opérateur existent souvent dans des systèmes séparés."
    >
      <div className="mt-8 grid gap-5 lg:grid-cols-[1fr_auto_1fr_auto_1fr] lg:items-stretch">
        <ProblemStage
          icon={RadioTower}
          step="Détection"
          title="Signal fragmenté"
          body="Alarmes, tendances et silence capteur sont lus canal par canal, sans contexte procédé immédiat."
        />
        <FlowArrow />
        <ProblemStage
          icon={FileSearch}
          step="Diagnostic"
          title="Contexte dispersé"
          body="Historique, incidents, manuels et relations amont-aval demandent plusieurs recherches manuelles."
        />
        <FlowArrow />
        <ProblemStage
          icon={Users}
          step="Action"
          title="Décision dépendante"
          body="La qualité et la vitesse de réponse varient avec la disponibilité des personnes les plus expérimentées."
        />
      </div>

      <div className="mt-8 grid border-y border-slate-300 bg-slate-50 sm:grid-cols-3">
        <Consequence label="Arrêt non planifié" formula="coût/h × durée" />
        <Consequence label="Diagnostic tardif" formula="temps de recherche + exposition" bordered />
        <Consequence label="Savoir perdu" formula="incident répété × équipe" />
      </div>

      <p className="mt-7 border-l-4 border-blue-600 pl-5 text-lg font-bold leading-7 text-slate-900 lg:text-xl">
        SANAD réduit ce délai en réunissant les preuves autour de l’actif avant de demander ou proposer une action.
      </p>
    </SlideFrame>
  );
}

function DecisionLoopSlide() {
  const stages = [
    {
      icon: RadioTower,
      number: "01",
      title: "Observer",
      body: "Mesures MQTT, anomalies, silence et tendances.",
      color: "border-blue-500 text-blue-700",
    },
    {
      icon: Network,
      number: "02",
      title: "Contextualiser",
      body: "Actif, topologie, incidents, documents et mémoire.",
      color: "border-sky-500 text-sky-700",
    },
    {
      icon: BrainCircuit,
      number: "03",
      title: "Raisonner",
      body: "Outils déterministes puis modèle, avec contrôle de cohérence.",
      color: "border-amber-500 text-amber-700",
    },
    {
      icon: ShieldCheck,
      number: "04",
      title: "Décider",
      body: "Synthèse explicable, niveau de risque et validation humaine.",
      color: "border-red-500 text-red-700",
    },
    {
      icon: Database,
      number: "05",
      title: "Mémoriser",
      body: "Run, appels outils, preuves et retour opérationnel persistés.",
      color: "border-slate-500 text-slate-700",
    },
  ];
  return (
    <SlideFrame
      eyebrow="02 · Principe"
      title="Une boucle opérationnelle continue, centrée sur chaque actif"
      subtitle="Le modèle de langage est un moteur de raisonnement contrôlé. Il n'est ni la base de données, ni le capteur, ni l'autorité finale."
    >
      <div className="mt-9 grid gap-3 lg:grid-cols-5">
        {stages.map((stage, index) => {
          const Icon = stage.icon;
          return (
            <div key={stage.number} className="relative flex lg:block">
              <div className={`w-full border-t-4 bg-white p-4 shadow-sm ${stage.color}`}>
                <div className="flex items-center justify-between">
                  <Icon className="size-6" />
                  <span className="font-mono text-xs font-bold text-slate-400">{stage.number}</span>
                </div>
                <h3 className="mt-6 text-lg font-bold text-slate-950">{stage.title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">{stage.body}</p>
              </div>
              {index < stages.length - 1 ? (
                <ChevronRight className="absolute -right-3 top-1/2 z-10 hidden size-5 -translate-y-1/2 rounded-full bg-slate-100 text-slate-500 lg:block" />
              ) : null}
            </div>
          );
        })}
      </div>
      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        <TrustRule icon={TimerReset} title="Toutes les 30 minutes" body="Revue de santé planifiée par actif." />
        <TrustRule icon={AlertTriangle} title="Sans attendre" body="Entrée immédiate sur incident ou état non nominal." />
        <TrustRule icon={X} title="Pas de modèle, pas de réponse" body="Une indisponibilité ou contradiction bloque la synthèse." />
      </div>
    </SlideFrame>
  );
}

function SupervisionSlide() {
  return (
    <SlideFrame
      eyebrow="03 · Produit en fonctionnement"
      title="Comprendre l'état de la ligne en moins de dix secondes"
      subtitle="Le synoptique réunit état, mesures, topologie et alarmes. Chaque équipement conserve sa propre carte et son accès au dossier actif."
      compact
    >
      <ProductScreenshot
        src="/presentation/supervision.png"
        alt="Écran de supervision en direct SANAD"
      />
      <div className="mt-4 grid gap-px overflow-hidden border border-slate-300 bg-slate-300 sm:grid-cols-3">
        <ProofPoint icon={Gauge} title="État lisible" body="Nominal, risque, alarme, silence ou hors ligne." />
        <ProofPoint icon={Route} title="Flux réel" body="Propagation amont-aval visible dans le même écran." />
        <ProofPoint icon={Factory} title="Carte par machine" body="Illustration, canaux configurés et accès au détail." />
      </div>
    </SlideFrame>
  );
}

function TopologySlide() {
  return (
    <SlideFrame
      eyebrow="04 · Jumeau 2D"
      title="Le procédé devient configurable, pas figé dans une image"
      subtitle="Un administrateur crée autant d'actifs que nécessaire, configure leurs capteurs et seuils, puis relie ou délie les nœuds du procédé."
      compact
    >
      <ProductScreenshot
        src="/presentation/machine-editor.png"
        alt="Éditeur dynamique de machines et capteurs SANAD"
      />
      <div className="mt-4 flex flex-col gap-3 lg:flex-row">
        <InlineProof icon={Factory} text="12 familles minières, quantité libre et type de capteur extensible" />
        <InlineProof icon={AlertTriangle} text="Incompatibilité ou cycle signalé directement sur l'arête" warning />
        <InlineProof icon={HardDrive} text="Machines, canaux, seuils et positions persistés dans PostgreSQL" />
      </div>
    </SlideFrame>
  );
}

function TwinSlide() {
  return (
    <section className="relative min-h-screen overflow-hidden bg-[#071018] px-6 pb-24 pt-20 text-white sm:px-10 lg:px-14">
      <Image
        src="/presentation/twin3d.png"
        alt="Jumeau 3D connecté de la ligne SANAD"
        fill
        sizes="100vw"
        className="object-cover object-center opacity-90"
      />
      <div className="absolute inset-0 bg-[#071018]/55" />
      <div className="relative flex min-h-[calc(100vh-11rem)] flex-col justify-between">
        <div className="max-w-3xl">
          <p className="text-xs font-bold uppercase text-blue-300">05 · Jumeau 3D</p>
          <h2 className="mt-3 text-4xl font-black leading-tight sm:text-5xl">
            La ligne complète, reliée aux mêmes actifs et aux mêmes mesures
          </h2>
        </div>
        <div className="grid max-w-5xl gap-px border-y border-white/25 bg-white/20 sm:grid-cols-3">
          <DarkProof value="7" label="actifs inspectables" />
          <DarkProof value="3 vues" label="isométrique, dessus, ligne" />
          <DarkProof value="1 dossier" label="du modèle au détail actif" />
        </div>
      </div>
    </section>
  );
}

function AgentSlide() {
  const tools = [
    [Activity, "Télémétrie actuelle"],
    [BarChart3, "Lecture statistique des courbes"],
    [Wrench, "Incidents et actions passées"],
    [Network, "Relations et impact cascade"],
    [FileSearch, "Documentation de l'actif"],
    [Database, "Mémoire persistante"],
  ] as const;
  return (
    <SlideFrame
      eyebrow="06 · Agent opérationnel"
      title="Un agent dans le contexte, avec des outils et une mémoire"
      subtitle="Chaque appel est enregistré avec arguments, résultat, durée et statut. Une réponse ne peut pas réduire le risque établi par les preuves."
      compact
    >
      <div className="mt-6 grid gap-5 lg:grid-cols-[0.8fr_1.35fr]">
        <div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
            {tools.map(([Icon, label]) => (
              <div key={label} className="flex min-h-11 items-center gap-3 border-b border-slate-200 px-1 text-sm font-semibold text-slate-700">
                <Icon className="size-4 text-blue-700" /> {label}
              </div>
            ))}
          </div>
          <div className="mt-5 border-l-4 border-amber-500 bg-amber-50 p-4">
            <p className="text-sm font-bold text-amber-950">Preuve de refus visible</p>
            <p className="mt-1 text-sm leading-6 text-amber-800">
              La capture montre un modèle disponible mais incohérent avec des capteurs silencieux. SANAD publie donc zéro diagnostic.
            </p>
          </div>
        </div>
        <ProductScreenshot src="/presentation/agent.png" alt="Agent opérationnel SANAD et audit des outils" contained />
      </div>
    </SlideFrame>
  );
}

function ArchitectureSlide() {
  const layers = [
    {
      icon: RadioTower,
      title: "Terrain / OT",
      items: ["Capteurs & automates", "Publisher MQTT authentifié", "Topics par mesure"],
      tone: "border-blue-500",
    },
    {
      icon: ServerCog,
      title: "Plateforme SANAD",
      items: ["Subscriber transactionnel", "FastAPI + WebSocket", "Détection déterministe"],
      tone: "border-sky-500",
    },
    {
      icon: Database,
      title: "Contexte persistant",
      items: ["PostgreSQL + Alembic", "Historique & incidents", "Documents, topologie, mémoire"],
      tone: "border-slate-500",
    },
    {
      icon: BrainCircuit,
      title: "Agent contrôlé",
      items: ["Supervisor 30 min", "6 outils auditables", "LLM + garde-fous"],
      tone: "border-amber-500",
    },
    {
      icon: Users,
      title: "Décision humaine",
      items: ["RBAC", "Accusé / résolution", "Retour opérateur mémorisé"],
      tone: "border-red-500",
    },
  ];
  return (
    <SlideFrame
      eyebrow="07 · Architecture"
      title="Une chaîne de confiance mesurable, de la donnée terrain à l'action"
      subtitle="Les règles déterministes gardent la priorité. Le modèle intervient après collecte du contexte et reste remplaçable sans déplacer les données industrielles."
    >
      <div className="mt-8 grid gap-3 lg:grid-cols-5">
        {layers.map((layer, index) => {
          const Icon = layer.icon;
          return (
            <div key={layer.title} className={`relative border-t-4 bg-white p-4 shadow-sm ${layer.tone}`}>
              <Icon className="size-6 text-slate-700" />
              <h3 className="mt-4 text-base font-bold text-slate-950">{layer.title}</h3>
              <ul className="mt-3 space-y-2">
                {layer.items.map((item) => (
                  <li key={item} className="flex gap-2 text-xs leading-5 text-slate-600">
                    <Check className="mt-1 size-3 shrink-0 text-blue-600" /> {item}
                  </li>
                ))}
              </ul>
              {index < layers.length - 1 ? (
                <ArrowRight className="absolute -right-3 top-7 z-10 hidden size-5 bg-slate-100 text-slate-500 lg:block" />
              ) : null}
            </div>
          );
        })}
      </div>

      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <GovernanceItem title="Identité" body="JWT, rôles et session expirante" />
        <GovernanceItem title="Traçabilité" body="Run, outil, preuve, durée, erreur" />
        <GovernanceItem title="Sécurité procédé" body="Aucun contournement d'interverrouillage" />
        <GovernanceItem title="Continuité" body="Mode sans modèle clairement signalé" />
      </div>
    </SlideFrame>
  );
}

function DeploymentSlide() {
  const weeks = [
    { span: "S0", title: "Cadrage", body: "Ligne, actifs, KPI, cybersécurité, accès OT." },
    { span: "S1–2", title: "Connexion", body: "MQTT, mapping, qualité et horodatage des signaux." },
    { span: "S3–4", title: "Baseline", body: "Seuils, topologie, historique et écrans opérateur." },
    { span: "S5–6", title: "Contexte", body: "Documentation, mémoire et scénarios incidents." },
    { span: "S7", title: "Shadow mode", body: "Agent actif sans automatiser la décision humaine." },
    { span: "S8", title: "Recette", body: "Mesure des KPI et décision d'industrialisation." },
  ];
  return (
    <SlideFrame
      eyebrow="08 · Déploiement"
      title="Un pilote de huit semaines, avec une preuve à chaque étape"
      subtitle="Aucune refonte des automates n'est requise pour démarrer. Le pilote se branche sur les signaux disponibles et mesure la valeur avant extension."
    >
      <div className="mt-8 grid gap-px overflow-hidden border border-slate-300 bg-slate-300 md:grid-cols-3 xl:grid-cols-6">
        {weeks.map((week) => (
          <div key={week.span} className="bg-white p-4">
            <p className="font-mono text-xs font-bold text-blue-700">{week.span}</p>
            <h3 className="mt-3 text-base font-bold text-slate-950">{week.title}</h3>
            <p className="mt-2 text-xs leading-5 text-slate-600">{week.body}</p>
          </div>
        ))}
      </div>

      <div className="mt-8 grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="border-l-4 border-blue-600 bg-blue-50 p-5">
          <h3 className="text-base font-bold text-blue-950">Périmètre recommandé</h3>
          <p className="mt-2 text-sm leading-6 text-blue-900">
            Une ligne de concassage, 5 à 12 actifs critiques, jusqu’à 40 canaux, trois scénarios d’incident et la documentation maintenance disponible.
          </p>
        </div>
        <div className="border-l-4 border-slate-500 bg-slate-100 p-5">
          <h3 className="text-base font-bold text-slate-950">Charge client attendue</h3>
          <p className="mt-2 text-sm leading-6 text-slate-700">
            Sponsor exploitation, référent maintenance, référent OT/IT et deux ateliers de validation par semaine.
          </p>
        </div>
      </div>
    </SlideFrame>
  );
}

function BusinessModelSlide() {
  return (
    <SlideFrame
      eyebrow="09 · Modèle commercial proposé"
      title="Payer d’abord pour prouver, puis pour industrialiser et maintenir la valeur"
      subtitle="Proposition de cadrage hors taxes pour une ligne. Instrumentation, déplacements longue distance et travaux OT sont chiffrés séparément après audit."
    >
      <div className="mt-8 grid gap-4 lg:grid-cols-3">
        <CommercialBand
          number="01"
          title="Proof of Value"
          price="90 000 MAD"
          cadence="forfait · 8 semaines"
          items={["Audit et mapping", "Connexion d'une ligne", "KPI avant / après", "Recette et dossier de décision"]}
        />
        <CommercialBand
          number="02"
          title="Industrialisation"
          price="190 000 MAD"
          cadence="forfait · première ligne"
          items={["Durcissement architecture", "Topologie et documentation", "Formation équipes", "Mise en production encadrée"]}
          featured
        />
        <CommercialBand
          number="03"
          title="Plateforme & support"
          price="16 500 MAD / mois"
          cadence="engagement annuel"
          items={["Supervision et agent", "Mises à jour contrôlées", "Support heures ouvrées", "Revue de valeur trimestrielle"]}
        />
      </div>

      <div className="mt-7 grid border-y border-slate-300 bg-slate-50 sm:grid-cols-3">
        <BusinessMetric value="478 kMAD" label="Budget indicatif année 1" />
        <BusinessMetric value="198 kMAD" label="Récurrent à partir de l’année 2" bordered />
        <BusinessMetric value="41 %" label="Part récurrente en année 1" />
      </div>
      <p className="mt-5 text-xs leading-5 text-slate-500">
        Extension indicative : intégration à partir de 120 kMAD par ligne additionnelle et licence à partir de 13,5 kMAD/mois, après validation du nombre d’actifs, des interfaces et du SLA.
      </p>
    </SlideFrame>
  );
}

function RoiSlide() {
  const [downtimeCost, setDowntimeCost] = useState(45_000);
  const [avoidedHours, setAvoidedHours] = useState(18);
  const [secondarySavings, setSecondarySavings] = useState(180_000);
  const yearOneCost = 478_000;
  const annualBenefit = downtimeCost * avoidedHours + secondarySavings;
  const netBenefit = annualBenefit - yearOneCost;
  const roi = Math.round((netBenefit / yearOneCost) * 100);
  const monthlyBenefit = annualBenefit / 12;
  const payback = monthlyBenefit > 0 ? yearOneCost / monthlyBenefit : 0;

  return (
    <SlideFrame
      eyebrow="10 · Cas économique"
      title="Une équation transparente, à remplir avec vos chiffres"
      subtitle="SANAD ne promet pas un gain générique. Le pilote mesure trois variables puis le comité d'investissement décide sur une base observée."
    >
      <div className="mt-7 grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
        <div className="space-y-5">
          <RoiSlider
            label="Coût complet d'une heure d'arrêt"
            value={downtimeCost}
            min={20_000}
            max={100_000}
            step={5_000}
            formatted={mad.format(downtimeCost)}
            onChange={setDowntimeCost}
          />
          <RoiSlider
            label="Heures d'arrêt évitées par an"
            value={avoidedHours}
            min={4}
            max={40}
            step={1}
            formatted={`${avoidedHours} h`}
            onChange={setAvoidedHours}
          />
          <RoiSlider
            label="Énergie, qualité et interventions évitées"
            value={secondarySavings}
            min={0}
            max={500_000}
            step={25_000}
            formatted={mad.format(secondarySavings)}
            onChange={setSecondarySavings}
          />
          <p className="text-[11px] leading-5 text-slate-500">
            Hypothèses de travail modifiables. Elles ne constituent ni une garantie de résultat ni une donnée sectorielle revendiquée.
          </p>
        </div>

        <div className="bg-[#142330] p-5 text-white sm:p-7">
          <p className="text-xs font-bold uppercase text-blue-300">Scénario annuel</p>
          <div className="mt-5 grid grid-cols-2 gap-px bg-slate-600">
            <RoiMetric label="Valeur brute" value={mad.format(annualBenefit)} />
            <RoiMetric label="Coût année 1" value={mad.format(yearOneCost)} />
            <RoiMetric label="Valeur nette" value={mad.format(netBenefit)} positive={netBenefit >= 0} />
            <RoiMetric label="ROI année 1" value={`${roi} %`} positive={roi >= 0} />
          </div>
          <div className="mt-6 border-t border-slate-600 pt-5">
            <div className="flex items-end justify-between gap-4">
              <p className="text-sm text-slate-300">Délai de retour estimé</p>
              <p className="text-3xl font-black text-blue-300">{payback.toFixed(1)} mois</p>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-700">
              <div
                className="h-full bg-blue-400"
                style={{ width: `${Math.min(100, (12 / Math.max(payback, 0.1)) * 50)}%` }}
              />
            </div>
          </div>
        </div>
      </div>
    </SlideFrame>
  );
}

function PilotSlide() {
  const criteria = [
    [RadioTower, "Disponibilité ingestion", "≥ 99 % sur 14 jours de mesure"],
    [Clock3, "Délai de prise en charge", "médiane < 10 s après incident"],
    [ShieldCheck, "Réponses non fondées", "0 réponse publiée sans preuve valide"],
    [Wrench, "Traçabilité", "100 % des runs et outils auditables"],
  ] as const;
  return (
    <section className="flex min-h-screen flex-col bg-white px-6 pb-24 pt-20 sm:px-10 lg:px-16">
      <div className="grid flex-1 gap-8 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
        <div>
          <p className="text-xs font-bold uppercase text-blue-700">11 · Proposition</p>
          <h2 className="mt-3 max-w-4xl text-4xl font-black leading-tight text-slate-950 sm:text-5xl">
            Choisir une ligne, mesurer huit semaines, décider sur preuves.
          </h2>
          <p className="mt-5 max-w-3xl text-lg leading-8 text-slate-600">
            Le prochain engagement n’est pas une transformation globale. C’est un pilote borné, réversible, avec critères d’acceptation signés avant démarrage.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ProposalStep number="1" label="Nommer la ligne pilote" />
            <ProposalStep number="2" label="Valider les KPI" />
            <ProposalStep number="3" label="Ouvrir l’atelier OT/IT" />
          </div>
        </div>

        <div className="border border-slate-300 bg-slate-50">
          <div className="border-b border-slate-300 bg-[#142330] px-5 py-4 text-white">
            <p className="text-sm font-bold">Critères de sortie proposés</p>
            <p className="mt-1 text-xs text-slate-300">Mesurés et exportables à la recette</p>
          </div>
          <div className="divide-y divide-slate-200 px-5">
            {criteria.map(([Icon, title, value]) => (
              <div key={title} className="flex min-h-20 items-center gap-3 py-3">
                <Icon className="size-5 shrink-0 text-blue-700" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-slate-500">{title}</p>
                  <p className="text-sm font-bold text-slate-950">{value}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-8 flex flex-col gap-4 border-t border-slate-300 pt-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="relative flex h-20 w-32 items-center justify-center">
            <Image
              src="/brand/sgs-logo-transparent.png"
              alt="Sanad Global Solution"
              fill
              sizes="128px"
              className="object-contain"
            />
          </span>
          <p className="text-xs text-slate-500">Continuité opérationnelle, preuve par preuve.</p>
        </div>
        <div className="flex items-center gap-2 text-sm font-bold text-blue-800">
          <Play className="size-4" /> Démonstration live disponible
        </div>
      </div>
    </section>
  );
}

interface SlideFrameProps {
  eyebrow: string;
  title: string;
  subtitle: string;
  children: ReactNode;
  compact?: boolean;
}

function SlideFrame({ eyebrow, title, subtitle, children, compact = false }: SlideFrameProps) {
  return (
    <section className="min-h-screen bg-[#f4f6f8] px-5 pb-24 pt-20 sm:px-8 lg:px-12">
      <div className="mx-auto w-full max-w-[1500px]">
        <p className="text-xs font-bold uppercase text-blue-700">{eyebrow}</p>
        <h2 className={`mt-2 max-w-6xl font-black leading-tight text-slate-950 ${compact ? "text-3xl sm:text-4xl" : "text-4xl sm:text-5xl"}`}>
          {title}
        </h2>
        <p className="mt-3 max-w-5xl text-base leading-7 text-slate-600 sm:text-lg">
          {subtitle}
        </p>
        {children}
      </div>
    </section>
  );
}

function ProductScreenshot({
  src,
  alt,
  contained = false,
}: {
  src: string;
  alt: string;
  contained?: boolean;
}) {
  return (
    <div className={`relative mt-5 overflow-hidden border border-slate-300 bg-[#dce5eb] shadow-lg ${contained ? "min-h-[360px] lg:mt-0 lg:h-[530px]" : "aspect-[16/9] sm:aspect-[16/7]"}`}>
      <Image
        src={src}
        alt={alt}
        fill
        sizes="(max-width: 1024px) 100vw, 75vw"
        className={contained ? "object-cover object-top" : "object-cover object-top"}
      />
    </div>
  );
}

function CoverMetric({ value, label, bordered = false }: { value: string; label: string; bordered?: boolean }) {
  return (
    <div className={`px-3 sm:px-5 ${bordered ? "border-x border-white/25" : ""}`}>
      <p className="text-lg font-black text-white sm:text-2xl">{value}</p>
      <p className="mt-1 text-[10px] uppercase text-slate-300 sm:text-xs">{label}</p>
    </div>
  );
}

function ProblemStage({ icon: Icon, step, title, body }: { icon: LucideIcon; step: string; title: string; body: string }) {
  return (
    <div className="border-t-4 border-slate-500 bg-white p-5 shadow-sm">
      <div className="flex items-center gap-2 text-blue-700">
        <Icon className="size-5" />
        <p className="text-xs font-bold uppercase">{step}</p>
      </div>
      <h3 className="mt-5 text-xl font-bold text-slate-950">{title}</h3>
      <p className="mt-3 text-sm leading-6 text-slate-600">{body}</p>
    </div>
  );
}

function FlowArrow() {
  return (
    <div className="flex items-center justify-center text-slate-400">
      <ArrowDown className="size-5 lg:hidden" />
      <ArrowRight className="hidden size-5 lg:block" />
    </div>
  );
}

function Consequence({ label, formula, bordered = false }: { label: string; formula: string; bordered?: boolean }) {
  return (
    <div className={`p-4 ${bordered ? "border-y border-slate-300 sm:border-x sm:border-y-0" : ""}`}>
      <p className="text-xs font-semibold text-slate-500">{label}</p>
      <p className="mt-1 font-mono text-sm font-bold text-slate-900">{formula}</p>
    </div>
  );
}

function TrustRule({ icon: Icon, title, body }: { icon: LucideIcon; title: string; body: string }) {
  return (
    <div className="flex gap-3 border-l-2 border-blue-500 bg-blue-50 p-4">
      <Icon className="mt-0.5 size-5 shrink-0 text-blue-700" />
      <div>
        <p className="text-sm font-bold text-blue-950">{title}</p>
        <p className="mt-1 text-xs leading-5 text-blue-800">{body}</p>
      </div>
    </div>
  );
}

function ProofPoint({ icon: Icon, title, body }: { icon: LucideIcon; title: string; body: string }) {
  return (
    <div className="flex gap-3 bg-white p-4">
      <Icon className="size-5 shrink-0 text-blue-700" />
      <div>
        <p className="text-sm font-bold text-slate-950">{title}</p>
        <p className="mt-1 text-xs text-slate-600">{body}</p>
      </div>
    </div>
  );
}

function InlineProof({ icon: Icon, text, warning = false }: { icon: LucideIcon; text: string; warning?: boolean }) {
  return (
    <div className={`flex flex-1 items-center gap-2 border-l-2 px-3 py-2 text-xs font-semibold ${warning ? "border-amber-500 bg-amber-50 text-amber-900" : "border-blue-500 bg-blue-50 text-blue-900"}`}>
      <Icon className="size-4 shrink-0" /> {text}
    </div>
  );
}

function DarkProof({ value, label }: { value: string; label: string }) {
  return (
    <div className="bg-[#071018]/85 p-5">
      <p className="text-2xl font-black text-white">{value}</p>
      <p className="mt-1 text-xs uppercase text-slate-300">{label}</p>
    </div>
  );
}

function GovernanceItem({ title, body }: { title: string; body: string }) {
  return (
    <div className="border-l-2 border-blue-600 pl-3">
      <p className="text-sm font-bold text-slate-950">{title}</p>
      <p className="mt-1 text-xs text-slate-600">{body}</p>
    </div>
  );
}

function CommercialBand({
  number,
  title,
  price,
  cadence,
  items,
  featured = false,
}: {
  number: string;
  title: string;
  price: string;
  cadence: string;
  items: string[];
  featured?: boolean;
}) {
  return (
    <div className={`border-t-4 bg-white p-5 shadow-sm ${featured ? "border-blue-600" : "border-slate-400"}`}>
      <div className="flex items-center justify-between">
        <p className="font-mono text-xs font-bold text-slate-400">{number}</p>
        {featured ? <span className="rounded bg-blue-50 px-2 py-1 text-[9px] font-bold uppercase text-blue-700">Cœur du passage à l’échelle</span> : null}
      </div>
      <h3 className="mt-4 text-xl font-bold text-slate-950">{title}</h3>
      <p className="mt-5 text-2xl font-black text-blue-800">{price}</p>
      <p className="mt-1 text-xs text-slate-500">{cadence}</p>
      <ul className="mt-5 space-y-2 border-t border-slate-200 pt-4">
        {items.map((item) => (
          <li key={item} className="flex gap-2 text-xs text-slate-700">
            <Check className="size-3.5 shrink-0 text-blue-600" /> {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

function BusinessMetric({ value, label, bordered = false }: { value: string; label: string; bordered?: boolean }) {
  return (
    <div className={`p-4 ${bordered ? "border-y border-slate-300 sm:border-x sm:border-y-0" : ""}`}>
      <p className="text-xl font-black text-slate-950">{value}</p>
      <p className="mt-1 text-xs text-slate-500">{label}</p>
    </div>
  );
}

function RoiSlider({
  label,
  value,
  min,
  max,
  step,
  formatted,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  formatted: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block border-b border-slate-300 pb-4">
      <span className="flex items-center justify-between gap-3 text-sm font-bold text-slate-800">
        <span>{label}</span>
        <span className="shrink-0 font-mono text-blue-800">{formatted}</span>
      </span>
      <input
        type="range"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(event) => onChange(Number(event.target.value))}
        className="mt-3 h-2 w-full cursor-pointer accent-blue-700"
      />
    </label>
  );
}

function RoiMetric({ label, value, positive }: { label: string; value: string; positive?: boolean }) {
  return (
    <div className="bg-[#142330] p-4">
      <p className="text-[10px] uppercase text-slate-400">{label}</p>
      <p className={`mt-2 text-lg font-black ${positive === false ? "text-red-300" : "text-white"}`}>{value}</p>
    </div>
  );
}

function ProposalStep({ number, label }: { number: string; label: string }) {
  return (
    <div className="flex items-center gap-2 border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-bold text-slate-800">
      <span className="flex size-6 items-center justify-center rounded-full bg-blue-700 text-xs text-white">{number}</span>
      {label}
    </div>
  );
}

function ControlButton({ label, icon: Icon, onClick }: { label: string; icon: LucideIcon; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex size-8 items-center justify-center rounded text-slate-300 hover:bg-slate-800 hover:text-white"
      aria-label={label}
      title={label}
    >
      <Icon className="size-4" />
    </button>
  );
}
