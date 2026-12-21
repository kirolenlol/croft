import { TownMap } from "./Map";
import { Atmosphere } from "./Atmosphere";
import type { Weather } from "../Display";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as T from "three";
import { type Role, type Agent } from "@croft/shared";
import { scenery } from "./Scenery";
import { building } from "./Buildings";
import { Villager, type Mood } from "./Villagers";

function Camera({ zoom, chat }: { zoom: number; chat: boolean }) {
  const { size, camera } = useThree();
  useLayoutEffect(() => {
    const compact = size.width <= 760;
    const side =
      chat && !compact
        ? Math.min(386, Math.max(315, size.width * 0.274)) + 26
        : 0;
    const h = compact && chat ? size.height * 0.55 : size.height;
    const scale =
      Math.min(
        (size.width - side) / (compact ? 13.7 : 16.35),
        h / (compact ? 12.7 : 13.2),
      ) * zoom;
    const x = (side * 0.5) / scale;
    const offset = ((size.height - h) / 2 - (compact ? 14 : 24)) / scale;
    const y = 1.38 - offset * 0.84,
      z = 0.26 + offset * 0.55;
    camera.zoom = scale;
    camera.position.set(x, y + 16.5, z + 25);
    camera.lookAt(x, y, z);
    camera.updateProjectionMatrix();
  }, [size, camera, zoom, chat]);
  return null;
}
function Landscape({
  agents,
  roles,
}: {
  agents: Agent[];
  roles: Record<Agent, Role>;
}) {
  const [left, right] = agents,
    first = roles[left].color,
    second = roles[right]?.color;
  const ground = useMemo(() => scenery(), []);
  const houses = useMemo(
    () => [building(true, left, first), building(false, right, second)],
    [left, right, first, second],
  );
  useLayoutEffect(() => () => houses.forEach((g) => g.dispose()), [houses]);
  const meshes = [ground, ...houses];
  const cloud = useRef<T.Group>(null!);
  useFrame(({ clock }) => {
    cloud.current.children.forEach((p, i) => {
      const t = (clock.elapsedTime * 0.29 + i * 0.251) % 1;
      p.position.set(4.88 + t * 0.64, 4.7 + t * 1.93, -2.67);
      p.scale.setScalar(0.1 + t * 0.29);
      (p as T.Mesh<T.SphereGeometry, T.MeshBasicMaterial>).material.opacity =
        0.6 * (1 - t);
    });
  });
  return (
    <>
      {meshes.map((g, i) => (
        <mesh key={i} geometry={g} receiveShadow castShadow>
          <meshStandardMaterial
            vertexColors
            roughness={0.94}
            side={T.DoubleSide}
          />
        </mesh>
      ))}
      <group ref={cloud}>
        {[0, 1, 2, 3].map((i) => (
          <mesh key={i}>
            <dodecahedronGeometry />
            <meshBasicMaterial color="#fff7dd" transparent depthWrite={false} />
          </mesh>
        ))}
      </group>
    </>
  );
}
function Contact() {
  const map = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 96;
    const ctx = canvas.getContext("2d")!,
      fill = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
    fill.addColorStop(0, "#54230999");
    fill.addColorStop(0.61, "#5c300c62");
    fill.addColorStop(1, "#70441100");
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, 96, 96);
    return new T.CanvasTexture(canvas);
  }, []);
  const spots = [
    [0, 1.32, 3.16, 3.16],
    [0, -4, 2.8, 2.6],
  ];
  for (const s of [-1, 1])
    spots.push(
      [3.6 * s, -1.9, 6.6, 6.1],
      [3.1 * s, -0.17, 3.45, 1.86],
      [s * 3.24, 5.54, 1, 0.85],
      [s * 5.36, 0.69, 0.88, 0.8],
      [s * 4.61, 4.1, 4, 1.5],
      [s * 5.53, 0.16, 3.9, 1.8],
      [s * 6.03, 5.9, 3, 2.8],
      [s * 5.17, 9.75, 4, 4],
    );
  return spots.map(([x, z, w, d], i) => (
    <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.102, z]}>
      <planeGeometry args={[w, d]} />
      <meshBasicMaterial transparent map={map} depthWrite={false} />
    </mesh>
  ));
}
// With "reduce motion", redraw a few times a second instead of every frame. Eased
// camera moves still finish, and slow or GPU-less machines stay responsive.
const calm =
  typeof matchMedia === "function" &&
  matchMedia("(prefers-reduced-motion: reduce)").matches;
function Calm() {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const timer = setInterval(() => invalidate(), 200);
    return () => clearInterval(timer);
  }, [invalidate]);
  return null;
}
export default function Town({
  overview,
  route,
  night,
  weather,
  zoom,
  chat,
  moods,
  agents,
  roles,
  select,
}: {
  overview: boolean;
  route?: { from: Agent; to: Agent; key: string };
  zoom: number;
  chat: boolean;
  night: number;
  weather: Weather;
  moods: Record<string, Mood>;
  agents: Agent[];
  roles: Record<Agent, Role>;
  select: (a: Agent) => void;
}) {
  return (
    <Canvas
      orthographic
      fallback={
        <div className="loading">
          WebGL is unavailable. Chat and Board are still available.
        </div>
      }
      shadows={{ type: T.PCFSoftShadowMap }}
      camera={{ near: 0.1, far: 90, position: [0, 18, 24] }}
      dpr={calm ? 1 : [1, 1.6]}
      frameloop={calm ? "demand" : "always"}
      gl={{ antialias: true, alpha: false }}
    >
      {calm && <Calm />}
      <Camera zoom={zoom} chat={chat} />
      <Atmosphere overview={overview} night={night} weather={weather} />
      {overview ? (
        <TownMap
          agents={agents}
          roles={roles}
          moods={moods}
          select={select}
          route={route}
        />
      ) : (
        <>
          <Landscape agents={agents} roles={roles} />
          <Contact />
          {agents.map((a, i) => (
            <Villager
              agent={a}
              side={i === 0 ? -1 : 1}
              role={roles[a]}
              mood={moods[a]}
              onClick={() => select(a)}
              key={a}
            />
          ))}
        </>
      )}
    </Canvas>
  );
}
