import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Group } from "three";
import { type Agent, type Role } from "@croft/shared";
import { Shapes } from "./shapes";
import { Villager, type Mood } from "./Villagers";

function plot(i: number, rows: number) {
  return {
    x: ((i % 5) - 2) * 3,
    z: (Math.floor(i / 5) - (rows - 1) / 2) * 5.4,
  };
}
function landscape(rows: number, colors: string[]) {
  const b = new Shapes(),
    depth = rows * 5.4;
  b.box("#74cacf", 0, -0.52, 0, 90, 0.5, 80);
  b.round("#d89e68", 0, -0.32, 0, 17.8, 0.58, depth + 2, 0.28);
  b.round("#a2c951", 0, -0.14, 0, 17.6, 0.3, depth + 1.8, 0.14);
  const tree = (x: number, z: number, i: number) => {
    b.tube("#945435", x, 0.43, z, 0.09, 0.82);
    const c = ["#679c40", "#ef9746", "#94b934", "#6eaf57"][i % 4];
    b.ball(c, x, 0.95, z, 0.48, 0.58, 0.47);
    b.ball(c, x + 0.15, 1.34, z, 0.32, 0.33, 0.31);
  };
  for (const side of [-1, 1]) {
    for (let i = 0; i < rows * 4; i++)
      tree(side * 8.12, -depth / 2 + i * 1.35, i);
    if (side < 0)
      for (let i = 0; i < 13; i++)
        tree(i * 1.19 - 7.14, side * (depth / 2 + 0.28), i + 1);
  }
  for (const x of [-7.5, -4.5, -1.5, 1.5, 4.5, 7.5])
    b.box("#edb57c", x, 0.026, 0, 0.8, 0.035, depth - 0.25);
  for (let j = 0; j < rows; j++) {
    const { z } = plot(j * 5, rows);
    b.box("#ffe2ad", 0, 0.047, z + 1.91, 15.85, 0.036, 1.09);
    for (let i = 0; i < 52; i++)
      for (let k = 0; k < 3; k++)
        b.box(
          ["#eda770", "#f1b576", "#f6c389"][(i + k) % 3],
          i * 0.3 - 7.7 + (k % 2) * 0.14,
          0.071,
          z + 1.59 + k * 0.32,
          0.286,
          0.025,
          0.302,
        );
  }
  colors.forEach((color, i) => {
    const { x, z } = plot(i, rows);
    b.group([x, 0, z], 0, () => {
      b.box("#f2c58c", 0, 0.03, 0.78, 0.79, 0.05, 1.4);
      b.round("#a0714e", 0, 0.16, 0, 1.97, 0.32, 1.55);
      b.round(i % 2 ? "#ffe3a4" : "#ffcf8e", 0, 0.65, 0, 1.92, 1.04, 1.52);
      for (const s of [-1, 1]) {
        b.box(color, s * 0.55, 1.43, 0, 1.4, 0.15, 1.96, -s * 0.58);
        for (let r = 0; r < 5; r++)
          b.box(
            color,
            s * (0.14 + r * 0.24),
            1.76 - r * 0.157,
            0,
            0.3,
            0.09,
            2,
            -s * 0.58,
          );
        b.round("#86452c", s * 0.57, 0.75, 0.78, 0.46, 0.52, 0.08);
        b.box("#ffdd78", s * 0.57, 0.75, 0.83, 0.35, 0.4, 0.05);
        b.box("#fff6c4", s * 0.57, 0.75, 0.86, 0.04, 0.44, 0.03);
        b.ball("#72ad46", s * 0.84, 0.23, 0.92, 0.23, 0.2, 0.2);
        for (let j = 0; j < 3; j++)
          b.ball(
            j === 1 ? "#fff4ba" : "#ff8076",
            s * (0.7 + j * 0.12),
            0.38,
            0.98,
            0.06,
          );
      }
      b.box("#ffdc9b", 0, 1.17, 0, 0.77, 0.77, 1.5, Math.PI / 4);
      b.tube(color, 0, 1.32, 0.792, 0.21, 0.1, Math.PI / 2);
      b.round("#844225", 0, 0.46, 0.81, 0.49, 0.84, 0.14);
      b.ball("#ffdb6e", 0.14, 0.42, 0.89, 0.048);
      b.box("#9a5440", 0.64, 1.63, -0.31, 0.26, 0.8, 0.29);
      b.box("#e18b5e", 0.64, 2, -0.31, 0.34, 0.15, 0.36);
      if (i % 2 === 0) tree(-1.04, -0.38, i);
    });
  });
  for (let i = colors.length; i < rows * 5; i++) {
    const { x, z } = plot(i, rows);
    b.tube("#f2ce99", x, 0.18, z, 1.04, 0.32);
    b.tube("#65c5cd", x, 0.36, z, 0.9, 0.06);
    b.tube("#fff3cf", x, 0.56, z, 0.15, 0.49);
    b.tube("#ffdfae", x, 0.85, z, 0.5, 0.12);
    b.ball("#8adfeb", x, 1.01, z, 0.14, 0.24, 0.14);
  }
  return b.geometry();
}
function Walker({
  i,
  rows,
  from,
  agent,
  role,
  mood,
  open,
}: {
  i: number;
  rows: number;
  from: number;
  agent: Agent;
  role: Role;
  mood: Mood;
  open: () => void;
}) {
  const ref = useRef<Group>(null!);
  const progress = useRef(0);
  const road = useMemo(() => {
    const a = plot(from < 0 ? i : from, rows),
      b = plot(i, rows);
    const lane = a.x + (a.x > b.x ? -1.5 : 1.5);
    return [
      [a.x, a.z + 1.9],
      [lane, a.z + 1.9],
      [lane, b.z + 1.9],
      [b.x, b.z + 1.9],
    ];
  }, [from, i, rows]);
  useFrame((_, dt) => {
    const g = ref.current;
    if (mood !== "Paused") progress.current += Math.min(0.08, dt) * 5;
    let distance = from < 0 ? Infinity : progress.current;
    for (let j = 1; j < road.length; j++) {
      const [x, z] = road[j - 1],
        dx = road[j][0] - x,
        dz = road[j][1] - z;
      const length = Math.hypot(dx, dz);
      const f = length ? Math.min(distance / length, 1) : 1;
      g.position.set(x + dx * f, 0.08, z + dz * f);
      g.rotation.y = f < 1 ? Math.atan2(dx, dz) : 0;
      if (f < 1) break;
      distance -= length;
    }
  });
  return (
    <group ref={ref} scale={0.42}>
      <Villager agent={agent} role={role} side={0} mood={mood} onClick={open} />
    </group>
  );
}
export function TownMap({
  agents,
  roles,
  moods,
  select,
  route,
}: {
  agents: Agent[];
  roles: Record<Agent, Role>;
  moods: Record<string, Mood>;
  select: (a: Agent) => void;
  route?: { from: Agent; to: Agent; key: string };
}) {
  const rows = Math.ceil(agents.length / 5);
  const colors = agents.map((a) => roles[a].color).join(",");
  const ground = useMemo(
    () => landscape(rows, colors.split(",")),
    [rows, colors],
  );
  return (
    <group scale={Math.min(0.85, 3.28 / rows)} position={[0, 0.76, 0]}>
      <mesh geometry={ground} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.9} />
      </mesh>
      {agents.map((a, i) => (
        <Walker
          key={a + (route?.to === a ? route.key : "")}
          i={i}
          rows={rows}
          from={route?.to === a ? agents.indexOf(route.from) : -1}
          agent={a}
          role={roles[a]}
          mood={moods[a]}
          open={() => select(a)}
        />
      ))}
    </group>
  );
}
