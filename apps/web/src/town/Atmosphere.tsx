import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as T from "three";
import type { Weather } from "../Display";
const lamps = [
  [-5.36, 0.69],
  [5.36, 0.69],
  [-3.24, 5.54],
  [3.24, 5.54],
];
function Particles({ kind }: { kind: Weather | "fireflies" }) {
  const mesh = useRef<T.InstancedMesh>(null!);
  const matrix = useMemo(() => new T.Object3D(), []);
  const rain = kind === "rain",
    leaves = kind === "leaves",
    bugs = kind === "fireflies";
  const count = rain ? 470 : leaves ? 33 : bugs ? 40 : 182;
  const particles = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        x: Math.sin(i * 192.17) * 10,
        z: Math.cos(i * 14.71) * 7,
        phase: (i * 0.618033) % 1,
        speed: 0.78 + 0.42 * Math.sin(i * 1.8),
      })),
    [count],
  );
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    particles.forEach(({ x, z, phase, speed }, i) => {
      const progress =
        (phase + t * (rain ? 0.89 : leaves ? 0.053 : 0.072) * speed) % 1;
      const drift = t * speed + phase * 10;
      matrix.position.set(
        x + (rain ? progress : Math.sin(drift) * 0.7),
        bugs ? 0.9 + 0.56 * Math.cos(drift * 0.61) : 9 - progress * 9,
        z + (rain ? 0 : 0.55 * Math.cos(drift * 0.73)),
      );
      matrix.rotation.set(
        leaves ? drift : 0.1,
        leaves ? drift * 2 : 0,
        rain ? 0.11 : drift,
      );
      const size = bugs
        ? 0.024 * (1 + Math.sin(t * 1.83 + i))
        : rain
          ? 0.011
          : leaves
            ? 0.055
            : 0.023;
      matrix.scale.set(
        size,
        size * (rain ? 17 : leaves ? 1.92 : 1),
        size * (leaves ? 0.26 : 1),
      );
      matrix.updateMatrix();
      mesh.current.setMatrixAt(i, matrix.matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh
      ref={mesh}
      args={[undefined, undefined, count]}
      frustumCulled={false}
    >
      <octahedronGeometry />
      <meshBasicMaterial
        color={
          rain ? "#cfe8ff" : leaves ? "#f99838" : bugs ? "#ffe767" : "#ffffff"
        }
        transparent
        opacity={rain ? 0.46 : leaves ? 0.88 : 0.93}
        depthWrite={false}
      />
    </instancedMesh>
  );
}
export function Atmosphere({
  overview,
  night,
  weather,
}: {
  overview: boolean;
  night: number;
  weather: Weather;
}) {
  const mix = (a: string, b: string) =>
    new T.Color(a).lerp(new T.Color(b), night);
  return (
    <>
      <color attach="background" args={[mix("#ffe0aa", "#2b325e")]} />
      <fog attach="fog" args={[mix("#ffdfa3", "#34345e"), 31.65, 43.4]} />
      <hemisphereLight
        args={[
          mix("#fffbff", "#aabfff"),
          mix("#ffd5de", "#c78cb2"),
          1.61 - night * 0.5,
        ]}
      />
      <directionalLight
        position={[-8, 12, 6]}
        intensity={(weather === "rain" ? 1.55 : 2.21) * (1 - night * 0.59)}
        color={mix("#ffebca", "#98aeff")}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-13}
        shadow-camera-right={13}
        shadow-camera-top={12}
        shadow-camera-bottom={-12}
        shadow-normalBias={0.023}
        shadow-bias={-0.00025}
      />
      {!overview &&
        night > 0.03 &&
        lamps.map(([x, z]) => (
          <group key={x} position={[x, 2.06, z]}>
            <pointLight
              color="#ffb647"
              distance={5.5}
              intensity={night * 11}
              decay={1.5}
            />
            <mesh>
              <sphereGeometry args={[0.25, 12, 10]} />
              <meshBasicMaterial
                color="#ffde82"
                transparent
                opacity={night * 0.73}
              />
            </mesh>
          </group>
        ))}
      {!overview && night > 0.03 && (
        <pointLight
          position={[0, 3, 4]}
          intensity={night * 14}
          color="#ffcf95"
          distance={8}
          decay={1.48}
        />
      )}
      {night > 0.5 && weather !== "rain" && <Particles kind="fireflies" />}
      {weather !== "clear" && <Particles key={weather} kind={weather} />}
    </>
  );
}
