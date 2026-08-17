"use client";

import {
  Html,
  OrbitControls,
  PerspectiveCamera,
  useCursor,
  useGLTF,
} from "@react-three/drei";
import {
  Canvas,
  useFrame,
  useThree,
  type ThreeEvent,
} from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  ACESFilmicToneMapping,
  CatmullRomCurve3,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera as ThreePerspectiveCamera,
  SRGBColorSpace,
  Vector3,
} from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import type {
  CameraPreset,
  TwinAsset,
  TwinSceneProps,
  Vector3Tuple,
} from "./types";
import { STATUS_PRESENTATION } from "./types";

const MODEL_URL = "/models/sanad-connected-plant.glb";

const CAMERA_VIEWS: Record<
  Exclude<CameraPreset, "focus">,
  { position: Vector3Tuple; target: Vector3Tuple }
> = {
  isometric: { position: [32, 24, 35], target: [-1, 2.7, 0] },
  top: { position: [0, 44, 0.1], target: [0, 0, 0] },
  line: { position: [0, 14, 42], target: [-1, 2.4, 0] },
};

interface AssetVisual {
  label: Vector3Tuple;
  beacon: Vector3Tuple;
  halo: Vector3Tuple;
  haloRadius: number;
  focusDistance: number;
}

const ASSET_VISUALS: Record<string, AssetVisual> = {
  TREMIE: {
    label: [-16, 8.35, 0],
    beacon: [-13.9, 5.55, 1.92],
    halo: [-16, 0.12, 0],
    haloRadius: 3,
    focusDistance: 10,
  },
  FEED_CONV: {
    label: [-8.2, 7.25, 0],
    beacon: [-9.2, 6.3, 1.65],
    halo: [-9.2, 0.12, 0],
    haloRadius: 2.65,
    focusDistance: 11,
  },
  HP400: {
    label: [-3.2, 5.35, 3.2],
    beacon: [-4.9, 3.45, 3.55],
    halo: [-3.2, 0.12, 3.2],
    haloRadius: 2.65,
    focusDistance: 7,
  },
  HP300: {
    label: [-3.2, 5.35, -3.2],
    beacon: [-4.7, 3.45, -2.85],
    halo: [-3.2, 0.12, -3.2],
    haloRadius: 2.55,
    focusDistance: 7,
  },
  CRIBLE: {
    label: [5.5, 5.35, 0],
    beacon: [5, 4.55, 1.55],
    halo: [5.4, 0.12, 0],
    haloRadius: 3.25,
    focusDistance: 8.5,
  },
  CONV_A: {
    label: [12.3, 4.35, 1.95],
    beacon: [12.4, 3.35, 2.75],
    halo: [12, 0.12, 1.95],
    haloRadius: 3.2,
    focusDistance: 10,
  },
  CONV_B: {
    label: [12.3, 4.05, -1.95],
    beacon: [12.4, 3.05, -2.75],
    halo: [12, 0.12, -1.95],
    haloRadius: 3.2,
    focusDistance: 10,
  },
};

const FLOW_PATHS: Record<string, Vector3Tuple[]> = {
  "TREMIE->FEED_CONV": [
    [-15.45, 3.55, 0],
    [-12.2, 4.75, 0],
    [-8.7, 6.08, 0],
  ],
  "FEED_CONV->HP400": [
    [-8.15, 6.05, 0],
    [-7.55, 4.95, 0.35],
    [-5.7, 4.55, 1.8],
    [-4, 4.22, 3.2],
    [-3.25, 4.05, 3.2],
  ],
  "FEED_CONV->HP300": [
    [-8.15, 6.05, 0],
    [-7.55, 4.95, -0.35],
    [-5.7, 4.55, -1.8],
    [-4, 4.22, -3.2],
    [-3.25, 4.05, -3.2],
  ],
  "HP400->CRIBLE": [
    [-3.2, 1.15, 3.2],
    [-2.2, 0.98, 3.2],
    [0.4, 2.55, 2.1],
    [3.55, 4.45, 0.78],
    [4.05, 4.4, 0.45],
  ],
  "HP300->CRIBLE": [
    [-3.2, 1.15, -3.2],
    [-2.2, 0.98, -3.2],
    [0.4, 2.55, -2.1],
    [3.55, 4.45, -0.78],
    [4.05, 4.4, -0.45],
  ],
  "CRIBLE->CONV_A": [
    [7.05, 3.35, 0.55],
    [7.65, 1.78, 1.95],
    [11.8, 2.55, 1.95],
    [16.15, 3.35, 1.95],
  ],
  "CRIBLE->CONV_B": [
    [7.05, 3.05, -0.55],
    [7.65, 1.78, -1.95],
    [11.8, 2.35, -1.95],
    [16.15, 2.95, -1.95],
  ],
};

export function IndustrialTwinScene(props: TwinSceneProps) {
  return (
    <Canvas
      shadows
      dpr={[1, 1.65]}
      gl={{
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
      }}
      onCreated={({ gl }) => {
        gl.outputColorSpace = SRGBColorSpace;
        gl.toneMapping = ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.1;
      }}
    >
      <color attach="background" args={["#081119"]} />
      <fog attach="fog" args={["#081119", 72, 165]} />
      <PerspectiveCamera
        makeDefault
        fov={38}
        near={0.1}
        far={220}
        position={CAMERA_VIEWS.isometric.position}
      />
      <CameraRig
        assets={props.assets}
        selectedAssetId={props.selectedAssetId}
        preset={props.cameraPreset}
        request={props.cameraRequest}
        autoRotate={props.autoRotate}
      />
      <SceneLighting />
      <FacilityFloor />
      <Suspense fallback={null}>
        <ConnectedPlant
          assets={props.assets}
          selectedAssetId={props.selectedAssetId}
          onSelectAsset={props.onSelectAsset}
          onReady={props.onReady}
        />
        <AssetTelemetryLayer
          assets={props.assets}
          selectedAssetId={props.selectedAssetId}
          showLabels={props.showLabels}
        />
        <ProcessFlow
          assets={props.assets}
          topology={props.topology}
          visible={props.showFlow}
        />
      </Suspense>
    </Canvas>
  );
}

function ConnectedPlant({
  assets,
  selectedAssetId,
  onSelectAsset,
  onReady,
}: Pick<
  TwinSceneProps,
  "assets" | "selectedAssetId" | "onSelectAsset" | "onReady"
>) {
  const gltf = useGLTF(MODEL_URL);
  const [hoveredAssetCode, setHoveredAssetCode] = useState<string | null>(null);
  const assetsByCode = useMemo(
    () => new Map(assets.map((item) => [item.asset.code, item])),
    [assets],
  );
  const model = useMemo(() => {
    const clone = gltf.scene.clone(true);
    clone.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      object.castShadow = assetCodeFromObject(object) !== "SITE";
      object.receiveShadow = true;
      object.material = Array.isArray(object.material)
        ? object.material.map((material) => material.clone())
        : object.material.clone();
    });
    return clone;
  }, [gltf.scene]);

  useCursor(Boolean(hoveredAssetCode), "pointer", "auto");

  useEffect(() => {
    model.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      const code = assetCodeFromObject(object);
      const selected =
        code !== null &&
        assetsByCode.get(code)?.asset.id === selectedAssetId;
      const hovered = code === hoveredAssetCode;
      const materials = Array.isArray(object.material)
        ? object.material
        : [object.material];

      for (const material of materials) {
        if (!(material instanceof MeshStandardMaterial)) continue;
        material.emissive.set(selected || hovered ? "#2563eb" : "#000000");
        material.emissiveIntensity = selected ? 0.1 : hovered ? 0.035 : 0;
      }
    });
  }, [assetsByCode, hoveredAssetCode, model, selectedAssetId]);

  useEffect(() => {
    onReady();
  }, [onReady]);

  useEffect(
    () => () => {
      model.traverse((object) => {
        if (!(object instanceof Mesh)) return;
        const materials = Array.isArray(object.material)
          ? object.material
          : [object.material];
        materials.forEach((material) => material.dispose());
      });
    },
    [model],
  );

  const resolveAsset = (object: Object3D) => {
    const code = assetCodeFromObject(object);
    return code ? assetsByCode.get(code) : undefined;
  };

  return (
    <primitive
      object={model}
      dispose={null}
      onClick={(event: ThreeEvent<MouseEvent>) => {
        const item = resolveAsset(event.object);
        if (!item) return;
        event.stopPropagation();
        onSelectAsset(item.asset.id);
      }}
      onPointerMove={(event: ThreeEvent<PointerEvent>) => {
        const item = resolveAsset(event.object);
        setHoveredAssetCode(item?.asset.code ?? null);
        if (item) event.stopPropagation();
      }}
      onPointerOut={() => setHoveredAssetCode(null)}
    />
  );
}

function CameraRig({
  assets,
  selectedAssetId,
  preset,
  request,
  autoRotate,
}: {
  assets: TwinAsset[];
  selectedAssetId: number | null;
  preset: CameraPreset;
  request: number;
  autoRotate: boolean;
}) {
  const camera = useThree((state) => state.camera);
  const sceneSize = useThree((state) => state.size);
  const controls = useRef<OrbitControlsImpl>(null);

  useEffect(() => {
    const compact = sceneSize.width < 700;
    const selected = assets.find((item) => item.asset.id === selectedAssetId);
    const visual = selected
      ? ASSET_VISUALS[selected.asset.code]
      : undefined;
    const distance = visual?.focusDistance ?? 8;
    const view =
      preset === "focus" && selected
        ? {
            position: [
              selected.position[0] + distance * 0.76,
              selected.position[1] + distance * 0.68,
              selected.position[2] + distance,
            ] as Vector3Tuple,
            target: selected.position,
          }
        : CAMERA_VIEWS[preset === "focus" ? "isometric" : preset];

    const target = new Vector3(...view.target);
    const position = new Vector3(...view.position);
    if (compact) {
      if (preset === "isometric") {
        target.set(-0.2, 1.8, -1.8);
        position.set(64, 42, 25);
      } else {
        const scale = preset === "top" ? 2.1 : preset === "focus" ? 1.2 : 1.7;
        position.sub(target).multiplyScalar(scale).add(target);
      }
    }
    if (camera instanceof ThreePerspectiveCamera) {
      camera.fov = compact
        ? preset === "focus"
          ? 46
          : preset === "isometric"
            ? 50
            : 52
        : 38;
    }
    camera.position.copy(position);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    if (controls.current) {
      controls.current.target.set(...view.target);
      controls.current.update();
    }
  }, [
    assets,
    camera,
    preset,
    request,
    sceneSize.width,
    selectedAssetId,
  ]);

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      dampingFactor={0.075}
      minDistance={6}
      maxDistance={160}
      minPolarAngle={0.1}
      maxPolarAngle={Math.PI / 2.03}
      autoRotate={autoRotate}
      autoRotateSpeed={0.42}
      target={CAMERA_VIEWS.isometric.target}
    />
  );
}

function SceneLighting() {
  return (
    <>
      <ambientLight intensity={0.42} color="#dbeafe" />
      <hemisphereLight args={["#d9e9fb", "#101820", 1.65]} />
      <directionalLight
        castShadow
        position={[13, 25, 18]}
        intensity={3.35}
        color="#f8fbff"
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-near={2}
        shadow-camera-far={72}
        shadow-camera-left={-28}
        shadow-camera-right={28}
        shadow-camera-top={19}
        shadow-camera-bottom={-19}
        shadow-bias={-0.00014}
      />
      <directionalLight
        position={[-20, 12, -15]}
        intensity={1.45}
        color="#7fb5ff"
      />
      <directionalLight
        position={[18, 8, -13]}
        intensity={0.8}
        color="#f8dca0"
      />
    </>
  );
}

function FacilityFloor() {
  return (
    <mesh position={[0, -0.31, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[76, 50]} />
      <meshStandardMaterial color="#121d25" metalness={0.08} roughness={0.95} />
    </mesh>
  );
}

function AssetTelemetryLayer({
  assets,
  selectedAssetId,
  showLabels,
}: Pick<TwinSceneProps, "assets" | "selectedAssetId" | "showLabels">) {
  const sceneWidth = useThree((state) => state.size.width);
  const showAllLabels = showLabels && sceneWidth >= 900;

  return (
    <group>
      {assets.map((item) => (
        <AssetMarker
          key={item.asset.id}
          item={item}
          selected={item.asset.id === selectedAssetId}
          showLabel={
            showLabels &&
            (showAllLabels || item.asset.id === selectedAssetId)
          }
        />
      ))}
    </group>
  );
}

function AssetMarker({
  item,
  selected,
  showLabel,
}: {
  item: TwinAsset;
  selected: boolean;
  showLabel: boolean;
}) {
  const pulse = useRef<Mesh>(null);
  const halo = useRef<Mesh>(null);
  const visual = ASSET_VISUALS[item.asset.code] ?? {
    label: [
      item.position[0],
      item.position[1] + 2.5,
      item.position[2],
    ],
    beacon: [
      item.position[0],
      item.position[1] + 1.6,
      item.position[2],
    ],
    halo: [item.position[0], 0.12, item.position[2]],
    haloRadius: 2,
    focusDistance: 8,
  };
  const status = STATUS_PRESENTATION[item.status];

  useFrame(({ clock }) => {
    const wave = Math.sin(clock.elapsedTime * 3.2 + item.asset.id) * 0.5 + 0.5;
    if (pulse.current) {
      const scale = 1 + wave * (item.status === "critical" ? 0.24 : 0.1);
      pulse.current.scale.setScalar(scale);
    }
    if (halo.current && selected) {
      const scale = 1 + wave * 0.018;
      halo.current.scale.setScalar(scale);
    }
  });

  return (
    <group>
      <group position={visual.beacon}>
        <mesh position={[0, -0.16, 0]} castShadow>
          <cylinderGeometry args={[0.075, 0.1, 0.34, 20]} />
          <meshStandardMaterial color="#17232d" metalness={0.78} roughness={0.3} />
        </mesh>
        <mesh ref={pulse}>
          <sphereGeometry args={[0.13, 24, 16]} />
          <meshStandardMaterial
            color={status.color}
            emissive={status.color}
            emissiveIntensity={1.8}
            roughness={0.25}
          />
        </mesh>
        <pointLight
          color={status.color}
          intensity={selected || item.status === "critical" ? 1.2 : 0}
          distance={3.2}
        />
      </group>

      {selected ? (
        <mesh
          ref={halo}
          position={visual.halo}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <ringGeometry
            args={[visual.haloRadius, visual.haloRadius + 0.09, 72]}
          />
          <meshBasicMaterial
            color="#38bdf8"
            transparent
            opacity={0.92}
            depthWrite={false}
          />
        </mesh>
      ) : null}

      {showLabel ? (
        <Html
          position={visual.label}
          center
          distanceFactor={20}
          zIndexRange={[20, 0]}
          style={{ pointerEvents: "none" }}
        >
          <div
            className={`min-w-[128px] border bg-[#0d1821]/95 px-2.5 py-1.5 text-white shadow-xl ${
              selected ? "border-sky-400" : "border-slate-600"
            }`}
          >
            <div className="flex items-center gap-2">
              <span
                className="size-2 shrink-0 rounded-full"
                style={{ backgroundColor: status.color }}
              />
              <span className="text-[10px] font-black">{item.asset.code}</span>
              <span className="ml-auto text-[8px] font-bold uppercase text-slate-400">
                {status.label}
              </span>
            </div>
            <p className="mt-0.5 whitespace-nowrap text-[9px] text-slate-300">
              {item.asset.name}
            </p>
          </div>
        </Html>
      ) : null}
    </group>
  );
}

function ProcessFlow({
  assets,
  topology,
  visible,
}: {
  assets: TwinAsset[];
  topology: TwinSceneProps["topology"];
  visible: boolean;
}) {
  if (!visible) return null;
  const byId = new Map(assets.map((item) => [item.asset.id, item]));

  return (
    <group>
      {topology.map((edge) => {
        const source = byId.get(edge.from_asset_id);
        const target = byId.get(edge.to_asset_id);
        if (!source || !target) return null;
        const path =
          FLOW_PATHS[`${source.asset.code}->${target.asset.code}`];
        if (!path) return null;
        const active =
          !["offline", "no_data", "critical"].includes(source.status) &&
          !["offline", "no_data"].includes(target.status);
        return (
          <OreStream
            key={edge.id}
            path={path}
            active={active}
            warning={source.status === "warning"}
          />
        );
      })}
    </group>
  );
}

function OreStream({
  path,
  active,
  warning,
}: {
  path: Vector3Tuple[];
  active: boolean;
  warning: boolean;
}) {
  const particles = useRef<Array<Mesh | null>>([]);
  const curve = useMemo(
    () =>
      new CatmullRomCurve3(
        path.map(([x, y, z]) => new Vector3(x, y, z)),
        false,
        "centripetal",
      ),
    [path],
  );

  useFrame(({ clock }) => {
    if (!active) return;
    particles.current.forEach((particle, index) => {
      if (!particle) return;
      const phase = (clock.elapsedTime * 0.11 + index / 6) % 1;
      particle.position.copy(curve.getPointAt(phase));
    });
  });

  if (!active) return null;

  return (
    <group>
      {Array.from({ length: 6 }, (_, index) => (
        <mesh
          key={index}
          ref={(node) => {
            particles.current[index] = node;
          }}
          castShadow
          scale={0.85 + (index % 3) * 0.12}
        >
          <sphereGeometry args={[0.1, 14, 10]} />
          <meshStandardMaterial
            color={warning ? "#d49a32" : index % 2 === 0 ? "#a18b6d" : "#6f7d87"}
            metalness={0.08}
            roughness={0.88}
          />
        </mesh>
      ))}
    </group>
  );
}

function assetCodeFromObject(object: Object3D): string | null {
  let current: Object3D | null = object;
  while (current) {
    if (current.name.startsWith("ASSET__")) {
      return current.name.slice("ASSET__".length).split("__")[0] ?? null;
    }
    current = current.parent;
  }
  return null;
}

useGLTF.preload(MODEL_URL);
