import {
  Activity,
  BarChart3,
  CircleGauge,
  Droplets,
  Gauge,
  RadioTower,
  RotateCw,
  ScanLine,
  Thermometer,
  Waves,
  Zap,
  type LucideIcon,
} from "lucide-react";

const presentation: Record<string, { label: string; icon: LucideIcon }> = {
  vibration: { label: "Vibration", icon: Waves },
  temperature: { label: "Température", icon: Thermometer },
  throughput: { label: "Débit", icon: CircleGauge },
  power: { label: "Puissance", icon: Zap },
  current: { label: "Courant", icon: Activity },
  speed: { label: "Vitesse", icon: Gauge },
  pressure: { label: "Pression", icon: Gauge },
  level: { label: "Niveau", icon: BarChart3 },
  oil_temperature: { label: "Température huile", icon: Droplets },
  belt_speed: { label: "Vitesse bande", icon: RadioTower },
  torque: { label: "Couple", icon: RotateCw },
  proximity: { label: "Proximité", icon: ScanLine },
};

export function getSensorPresentation(sensorType: string) {
  return (
    presentation[sensorType] ?? {
      label: sensorType.replaceAll("_", " "),
      icon: CircleGauge,
    }
  );
}
