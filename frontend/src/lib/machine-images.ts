const machineImages: Record<string, string> = {
  hopper: "/machines/hopper.webp",
  conveyor: "/machines/conveyor.webp",
  crusher: "/machines/crusher.webp",
  cone_crusher: "/machines/crusher.webp",
  apron_feeder: "/machines/apron-feeder.webp",
  grizzly_feeder: "/machines/grizzly-feeder.webp",
  jaw_crusher: "/machines/jaw-crusher.webp",
  impact_crusher: "/machines/impact-crusher.webp",
  gyratory_crusher: "/machines/gyratory-crusher.webp",
  screen: "/machines/screen.webp",
  magnetic_separator: "/machines/magnetic-separator.webp",
  stacker: "/machines/stacker.webp",
  silo: "/machines/silo.webp",
};

export function getMachineImage(imageKey: string | null | undefined) {
  return imageKey ? machineImages[imageKey] : undefined;
}
