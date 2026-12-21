import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import { Group, Vector3, MathUtils } from "three";
import type { Agent, Role } from "@croft/shared";
import { Shapes } from "./shapes";
function sculpt(
  animal: Role["animal"],
  coat: string,
  accessory: Role["accessory"],
) {
  const fox = animal === "fox",
    bear = animal === "bear",
    b = new Shapes(),
    fur = bear ? "#ba754a" : fox ? "#ef752b" : "#fff3d9",
    white = "#fff2d6",
    ink = "#402835";
  const oval = (
    c: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h = w,
    d = w,
    r = 0,
  ) => b.ball(c, x, y, z, w, h, d, "soft", r);
  oval(coat, 0, 0.58, 0, 0.35, 0.425, 0.27);
  oval(white, 0, 0.846, 0.025, 0.307, 0.102, 0.271);
  if (fox) {
    oval("#ed5736", 0, 0.789, 0.29, 0.082, 0.15, 0.055);
    oval(fur, -0.32, 0.52, -0.24, 0.21, 0.454, 0.23, 0.91);
    oval(white, -0.576, 0.741, -0.26, 0.172, 0.21, 0.18, 0.78);
  } else {
    oval("#eaa54a", 0, 0.811, 0.27, 0.15, 0.1, 0.067);
    oval(white, 0.34, 0.418, -0.16, 0.146);
  }
  for (const s of [-1, 1]) {
    oval(fur, 0.359 * s, 0.58, 0, 0.099, 0.205, 0.121, s * 0.25);
    oval("#ffca54", s * 0.135, 0.618, 0.251, 0.043);
  }
  const body = b.geometry();
  oval(fur, 0, 1.358, 0, 0.652, 0.594, 0.547);
  for (const s of [-1, 1]) {
    if (bear) {
      oval(fur, s * 0.46, 1.78, -0.06, 0.235, 0.242, 0.155);
      oval("#f0af8a", s * 0.46, 1.79, 0.064, 0.15, 0.151, 0.05);
    } else if (fox) {
      b.cone(fur, s * 0.415, 1.882, -0.01, 0.286, 0.699, -s * 0.35);
      b.cone("#813832", s * 0.45, 1.932, 0.104, 0.168, 0.445, -s * 0.35);
      oval(white, 0.278 * s, 1.208, 0.342, 0.341, 0.234, 0.183, s * 0.275);
    } else {
      oval(white, s * 0.279, 2.066, -0.07, 0.167, 0.547, 0.139, -s * 0.18);
      oval("#ee9e90", s * 0.282, 2.076, 0.042, 0.09, 0.422, 0.052, -s * 0.18);
    }
    oval(ink, s * 0.242, 1.434, 0.488, 0.056, 0.078, 0.054);
    oval("#ffffff", s * 0.249, 1.471, 0.525, 0.018);
    oval("#f5927a", s * 0.387, 1.264, 0.461, 0.09, 0.047, 0.037);
    oval(ink, s * 0.043, 1.206, 0.564, 0.053, 0.02, 0.017, s * 0.44);
  }
  oval(white, 0, 1.25, 0.446, 0.21, 0.146, 0.126);
  oval(fox ? ink : "#a05749", 0, 1.303, 0.578, 0.067, 0.049, 0.041);
  if ((accessory ?? (fox || bear ? "none" : "hat")) === "hat") {
    oval("#226d83", 0, 1.808, 0.06, 0.549, 0.259, 0.461);
    oval("#17536a", 0, 1.769, 0.408, 0.54, 0.067, 0.292);
    oval("#ffcd65", 0, 1.901, 0.504, 0.129, 0.101, 0.036);
  }
  if (accessory === "bow") {
    for (const s of [-1, 1])
      oval(
        "#ed5263",
        -0.34 + s * 0.12,
        1.82,
        0.34,
        0.158,
        0.122,
        0.08,
        s * 0.4,
      );
    oval("#ffd459", -0.34, 1.82, 0.412, 0.074);
  }
  if (accessory === "glasses") {
    for (const s of [-1, 1])
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI) / 8;
        b.box(
          ink,
          0.242 * s + 0.146 * Math.cos(a),
          1.434 + 0.128 * Math.sin(a),
          0.548,
          0.03,
          0.066,
          0.038,
          a,
        );
      }
    b.box(ink, 0, 1.46, 0.565, 0.196, 0.03, 0.03);
  }
  const head = b.geometry();
  oval("#5b3e37", 0, 0, 0, 0.136, 0.15, 0.199);
  return { body, head, foot: b.geometry() };
}
export type Mood =
  "Idle" | "Walking" | "Talking" | "Working" | "Blocked" | "Asking" | "Paused";
export function Villager({
  agent,
  side,
  role,
  mood,
  onClick,
}: {
  agent: Agent;
  side: number;
  role: Role;
  mood: Mood;
  onClick: () => void;
}) {
  const fox = role.animal === "fox";
  const parts = useMemo(
    () => sculpt(role.animal, role.color, role.accessory),
    [role.animal, role.color, role.accessory],
  );
  const root = useRef<Group>(null!),
    head = useRef<Group>(null!),
    left = useRef<Group>(null!),
    right = useRef<Group>(null!);
  const anchor = useRef<HTMLButtonElement | null>(null);
  const dest = useMemo(() => new Vector3(), []);
  useFrame(({ clock, camera, size }, dt) => {
    const t = clock.elapsedTime + side,
      person = root.current,
      working = mood === "Working" || mood === "Walking";
    const speed = mood === "Paused" ? 0 : 1 - Math.exp(-3 * dt);
    person.position.x = MathUtils.lerp(
      person.position.x,
      side * (working ? 2.63 : 1.88),
      speed,
    );
    person.position.z = MathUtils.lerp(
      person.position.z,
      side === 0 ? 0 : working ? 0.74 : 3.06,
      speed,
    );
    const walking =
      side === 0
        ? !!person.parent?.rotation.y
        : Math.abs(person.position.z - (working ? 0.74 : 3.06)) > 0.16;
    person.rotation.y = MathUtils.lerp(
      person.rotation.y,
      -side * (walking ? 2.85 : 0.31 + 0.12 * Math.sin(t * 1.44)),
      speed,
    );
    if (mood !== "Paused") {
      const step = walking ? Math.sin(t * 12) : 0;
      left.current.position.z = step * 0.15;
      right.current.position.z = -step * 0.15;
      person.position.y =
        0.12 + 0.022 * Math.sin(t * 3) + Math.abs(step) * 0.106;
      head.current.rotation.z = Math.sin(t * 1.65) * 0.051;
      head.current.rotation.x =
        0.05 * Math.sin(t * (working || mood === "Talking" ? 9 : 1.84));
    }
    const el = (anchor.current ??= document.querySelector<HTMLButtonElement>(
      "#tag-" + agent,
    ));
    if (el) {
      dest.copy(person.position);
      if (side && !working && !walking) {
        dest.x = side * 1.88;
        dest.z = 3.06;
      }
      dest.y = fox ? 2.49 : 2.8;
      person.parent?.localToWorld(dest);
      dest.project(camera);
      el.style.transform =
        "translate(-50%,-100%) translate(" +
        ((dest.x + 1) * size.width) / 2 +
        "px," +
        (((1 - dest.y) * size.height) / 2 - 7) +
        "px)";
    }
  });
  return (
    <group
      ref={root}
      position={[side * 1.88, 0.12, side ? 3.06 : 0]}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      onPointerOver={() => (document.body.style.cursor = "pointer")}
      onPointerOut={() => (document.body.style.cursor = "")}
    >
      <mesh position={[0, 0.006, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.48, 24]} />
        <meshBasicMaterial
          color="#703c26"
          transparent
          opacity={0.21}
          depthWrite={false}
        />
      </mesh>
      <mesh geometry={parts.body} castShadow>
        <meshStandardMaterial vertexColors />
      </mesh>
      <group ref={head}>
        <mesh geometry={parts.head} castShadow>
          <meshStandardMaterial vertexColors />
        </mesh>
      </group>
      {[left, right].map((ref, i) => (
        <group key={i} ref={ref} position={[(i - 0.5) * 0.32, 0.15, 0]}>
          <mesh geometry={parts.foot} castShadow>
            <meshStandardMaterial vertexColors />
          </mesh>
        </group>
      ))}
    </group>
  );
}
