import type { SensorChannelIn } from "./api/types";

export interface SensorDefinition {
  type: string;
  label: string;
  unit: string;
  normalMin: number;
  normalMax: number;
}

export interface MachineTemplate {
  id: string;
  label: string;
  family: string;
  assetType: string;
  imageKey: string;
  codePrefix: string;
  description: string;
  defaultSensors: string[];
}

export const SENSOR_CATALOGUE: SensorDefinition[] = [
  { type: "vibration", label: "Vibration", unit: "mm/s", normalMin: 2, normalMax: 6 },
  { type: "temperature", label: "Température", unit: "C", normalMin: 40, normalMax: 75 },
  { type: "throughput", label: "Débit", unit: "t/h", normalMin: 80, normalMax: 150 },
  { type: "power", label: "Puissance", unit: "kW", normalMin: 0, normalMax: 500 },
  { type: "current", label: "Courant moteur", unit: "A", normalMin: 0, normalMax: 400 },
  { type: "speed", label: "Vitesse rotation", unit: "rpm", normalMin: 0, normalMax: 1800 },
  { type: "pressure", label: "Pression", unit: "bar", normalMin: 1, normalMax: 8 },
  { type: "level", label: "Niveau", unit: "%", normalMin: 10, normalMax: 95 },
  { type: "oil_temperature", label: "Température huile", unit: "C", normalMin: 35, normalMax: 70 },
  { type: "belt_speed", label: "Vitesse bande", unit: "m/s", normalMin: 0.5, normalMax: 5 },
  { type: "torque", label: "Couple", unit: "%", normalMin: 0, normalMax: 100 },
  { type: "proximity", label: "Proximité", unit: "mm", normalMin: 0, normalMax: 50 },
];

export const MACHINE_TEMPLATES: MachineTemplate[] = [
  {
    id: "hopper",
    label: "Trémie de réception",
    family: "Alimentation",
    assetType: "hopper",
    imageKey: "hopper",
    codePrefix: "TREMIE",
    description: "Réception et tampon du minerai tout-venant.",
    defaultSensors: ["level", "vibration", "throughput"],
  },
  {
    id: "apron_feeder",
    label: "Alimentateur à tablier",
    family: "Alimentation",
    assetType: "feeder",
    imageKey: "apron_feeder",
    codePrefix: "APRON",
    description: "Extraction robuste sous trémie pour charge lourde.",
    defaultSensors: ["speed", "current", "vibration", "throughput"],
  },
  {
    id: "grizzly_feeder",
    label: "Alimentateur grizzly",
    family: "Alimentation",
    assetType: "feeder",
    imageKey: "grizzly_feeder",
    codePrefix: "GRIZZLY",
    description: "Alimentation et précriblage des fines en tête de ligne.",
    defaultSensors: ["vibration", "current", "throughput"],
  },
  {
    id: "conveyor",
    label: "Convoyeur à bande",
    family: "Transport",
    assetType: "conveyor",
    imageKey: "conveyor",
    codePrefix: "CONV",
    description: "Transport inter-équipements avec suivi de bande.",
    defaultSensors: ["belt_speed", "vibration", "current", "throughput"],
  },
  {
    id: "jaw_crusher",
    label: "Concasseur à mâchoires",
    family: "Concassage",
    assetType: "crusher",
    imageKey: "jaw_crusher",
    codePrefix: "JAW",
    description: "Concassage primaire de blocs de grande dimension.",
    defaultSensors: ["vibration", "temperature", "power", "throughput"],
  },
  {
    id: "cone_crusher",
    label: "Concasseur à cône",
    family: "Concassage",
    assetType: "crusher",
    imageKey: "cone_crusher",
    codePrefix: "CONE",
    description: "Concassage secondaire et tertiaire à granulométrie maîtrisée.",
    defaultSensors: ["vibration", "oil_temperature", "power", "throughput"],
  },
  {
    id: "impact_crusher",
    label: "Concasseur à percussion",
    family: "Concassage",
    assetType: "crusher",
    imageKey: "impact_crusher",
    codePrefix: "IMPACT",
    description: "Réduction par impact pour produits à forme contrôlée.",
    defaultSensors: ["vibration", "temperature", "speed", "power"],
  },
  {
    id: "gyratory_crusher",
    label: "Concasseur giratoire",
    family: "Concassage",
    assetType: "crusher",
    imageKey: "gyratory_crusher",
    codePrefix: "GYR",
    description: "Concassage primaire à fort débit continu.",
    defaultSensors: ["vibration", "oil_temperature", "power", "throughput"],
  },
  {
    id: "screen",
    label: "Crible vibrant",
    family: "Classification",
    assetType: "screen",
    imageKey: "screen",
    codePrefix: "CRIBLE",
    description: "Séparation granulométrique multi-étages.",
    defaultSensors: ["vibration", "current", "throughput"],
  },
  {
    id: "magnetic_separator",
    label: "Séparateur magnétique",
    family: "Séparation",
    assetType: "separator",
    imageKey: "magnetic_separator",
    codePrefix: "MAG",
    description: "Extraction des contaminants ferreux sur bande.",
    defaultSensors: ["current", "temperature", "belt_speed"],
  },
  {
    id: "stacker",
    label: "Stacker radial",
    family: "Stockage",
    assetType: "stacker",
    imageKey: "stacker",
    codePrefix: "STACK",
    description: "Mise en stock du produit avec répartition radiale.",
    defaultSensors: ["belt_speed", "current", "throughput", "proximity"],
  },
  {
    id: "silo",
    label: "Silo produit",
    family: "Stockage",
    assetType: "silo",
    imageKey: "silo",
    codePrefix: "SILO",
    description: "Stockage tampon et alimentation de l’étape suivante.",
    defaultSensors: ["level", "temperature", "throughput"],
  },
];

export function makeSensorChannel(
  sensorType: string,
  existing: SensorChannelIn[] = [],
): SensorChannelIn {
  const definition = SENSOR_CATALOGUE.find((item) => item.type === sensorType) ?? {
    type: sensorType || "custom_sensor",
    label: sensorType
      ? sensorType
          .replaceAll("_", " ")
          .replace(/^./, (letter) => letter.toUpperCase())
      : "Capteur personnalisé",
    unit: "unit",
    normalMin: 0,
    normalMax: 100,
  };
  let sensorKey = definition.type;
  let suffix = 2;
  const keys = new Set(existing.map((channel) => channel.sensor_key));
  while (keys.has(sensorKey)) {
    sensorKey = `${definition.type}_${suffix}`;
    suffix += 1;
  }
  return {
    sensor_key: sensorKey,
    sensor_type: definition.type,
    label: definition.label,
    unit: definition.unit,
    normal_min: definition.normalMin,
    normal_max: definition.normalMax,
    enabled: true,
    sort_order: existing.length,
  };
}

export function defaultChannels(template: MachineTemplate): SensorChannelIn[] {
  return template.defaultSensors.reduce<SensorChannelIn[]>(
    (channels, sensorType) => [
      ...channels,
      makeSensorChannel(sensorType, channels),
    ],
    [],
  );
}
