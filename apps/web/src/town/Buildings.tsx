import type { Agent } from "@croft/shared";
import { Color } from "three";
import { Shapes } from "./shapes";
const wood = "#88472c",
  trim = "#ffe9b5",
  dark = "#603d32",
  windowBlue = "#47616a",
  brass = "#f5af3c";
const half = Math.PI / 2;
function windowBox(
  b: Shapes,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
) {
  b.round(wood, x, y, z, w + 0.18, h + 0.18, 0.12);
  b.box(windowBlue, x, y, z + 0.07, w, h, 0.06);
  b.box("#ffce67", x, y - 0.08, z + 0.11, w - 0.06, h - 0.22, 0.04);
  b.box(trim, x, y, z + 0.14, 0.055, h, 0.04);
  b.box(trim, x, y + 0.05, z + 0.14, w, 0.055, 0.04);
  b.box(dark, x, y - h / 2 - 0.09, z + 0.08, w + 0.35, 0.1, 0.27);
  b.box("#bd6441", x, y - h / 2 - 0.04, z + 0.19, w + 0.13, 0.18, 0.2);
  for (let i = 0; i < 7; i++) {
    const fx = x + ((i - 3) * w) / 7;
    b.ball("#57903e", fx, y - h / 2 + 0.1, z + 0.2, 0.118);
    if (i % 2 === 0)
      b.ball(
        i % 3 ? "#ff6546" : "#ffdd68",
        fx,
        y - h / 2 + 0.19,
        z + 0.26,
        0.085,
      );
  }
}
function gable(
  b: Shapes,
  y: number,
  z: number,
  width: number,
  depth: number,
  slope: number,
  colors: string[],
  rows: number,
) {
  const angle = Math.atan(slope),
    run = width / 2,
    rise = run * slope,
    length = Math.hypot(run, rise);
  for (let i = 0; i < 12; i++)
    b.box(
      trim,
      0,
      y + (rise * (i + 0.5)) / 12,
      z,
      (width - 0.53) * (1 - i / 12),
      rise / 12 + 0.01,
      depth - 0.5,
    );
  for (const dir of [-1, 1]) {
    const a = -angle * dir;
    b.box(
      dark,
      (dir * run) / 2,
      y + rise / 2,
      z,
      length + 0.12,
      0.19,
      depth,
      a,
    );
    b.box(
      trim,
      (dir * run) / 2,
      y + rise / 2 - 0.02,
      z + depth / 2,
      length + 0.07,
      0.12,
      0.09,
      a,
    );
    for (let row = 0; row < rows; row++) {
      const t = (row + 0.5) / rows;
      const x = dir * (t * run + 0.09),
        height = y + (1 - t) * rise + 0.145;
      const count = Math.ceil(depth / 0.44);
      for (let i = 0; i < count; i++) {
        b.round(
          colors[(row + ((i * 7 + row) % 5)) % colors.length],
          x,
          height,
          z + ((i + 0.5 - count / 2) * depth) / count,
          length / rows + 0.075,
          0.195,
          depth / count + 0.012,
          0.065,
          a,
        );
      }
    }
  }
  b.round(colors[0], 0, y + rise + 0.2, z, 0.35, 0.25, depth + 0.1, 0.12);
}
export function building(
  left: boolean,
  agent: Agent | undefined,
  color = "#73875b",
) {
  const hall = agent === "mayor";
  const b = new Shapes(),
    roof =
      !hall && agent !== "coder"
        ? [0.76, 1, 0.93, 0.84, 1.14].map(
            (scale) =>
              "#" + new Color(color).multiplyScalar(scale).getHexString(),
          )
        : hall
          ? ["#bf4633", "#d55236", "#de5b38", "#ca4830", "#db5033"]
          : ["#287675", "#348982", "#399588", "#277c79", "#448e80"];
  const accent =
    agent !== "coder" && !hall ? roof[0] : hall ? "#ab4330" : "#24696b";
  b.group([left ? -3.6 : 3.6, 0, -2.35], left ? 0.28 : -0.28, () => {
    b.round("#a17854", 0, 0.19, 0, 4.28, 0.34, 3.27);
    b.round(hall ? "#ffdf9c" : "#f3b56d", 0, 1.44, 0, 4, 2.35, 3);
    for (let row = 0; row < 3; row++)
      for (let i = 0; i < 8; i++)
        b.round(
          ["#b88763", "#c79876", "#d3a682"][(i + row) % 3],
          (i - 3.5) * 0.51,
          0.22 + row * 0.18,
          1.51,
          0.51,
          0.18,
          0.14,
          0.035,
        );
    for (const s of [-1, 1]) {
      for (const side of [-1, 1])
        b.box(wood, s * 1.93, 1.5, side * 1.45, 0.18, 2.25, 0.18);
      windowBox(b, s * 1.31, 1.52, 1.55, 0.67, 0.85);
      b.group([2 * s, 1.51, 0], s * half, () =>
        windowBox(b, 0, 0, 0, 0.9, 1.02),
      );
      if (hall) {
        b.tube(trim, 0.71 * s, 1.47, 1.77, 0.105, 2.17);
        for (const h of [0.49, 2.4])
          b.box("#e0aa72", s * 0.71, h, 1.77, 0.3, 0.2, 0.32);
      }
    }
    b.box(wood, 0, 2.45, 0, 4.3, 0.22, 3.27);
    b.box(trim, 0, 2.55, 0, 4.48, 0.12, 3.43);
    for (let i = 0; i < 3; i++)
      b.round(
        ["#b18b70", "#d9ab7c", "#ffcf92"][i],
        0,
        0.095 + i * 0.135,
        2.04 - i * 0.17,
        2.1 - i * 0.17,
        0.19,
        1.05 - i * 0.15,
      );
    b.round(dark, 0, 1.33, 1.58, 1.18, 2, 0.19, 0.09);
    for (const s of [-1, 1]) {
      b.round(accent, s * 0.253, 1.31, 1.7, 0.487, 1.78, 0.11, 0.05);
      b.round("#ffd67a", s * 0.254, 1.71, 1.77, 0.31, 0.62, 0.05);
      b.box(wood, s * 0.25, 1.68, 1.8, 0.34, 0.05, 0.05);
      b.ball(brass, s * 0.115, 1.23, 1.82, 0.055, 0.055, 0.055, "soft");
    }
    gable(b, 2.68, 0, 4.86, 3.94, hall ? 0.49 : 0.64, roof, 6);
    if (hall) {
      gable(b, 2.57, 1.51, 2.32, 1.54, 0.87, roof, 3);
      b.tube(wood, 0, 2.982, 2.27, 0.365, 0.15, half);
      b.tube("#fff6cd", 0, 2.982, 2.363, 0.307, 0.08, half);
      b.box(dark, 0.065, 3.069, 2.41, 0.043, 0.22, 0.04, -0.78);
      b.box(dark, -0.1, 3.05, 2.41, 0.045, 0.26, 0.04, 1.16);
      b.ball(brass, 0, 3, 2.43, 0.044);
      b.box(wood, 0, 4.05, -0.25, 1.15, 0.2, 1.04);
      b.box(trim, 0, 4.42, -0.25, 0.95, 0.71, 0.86);
      for (const s of [-1, 0, 1])
        b.round(dark, s * 0.235, 4.44, 0.2, 0.15, 0.445, 0.07);
      b.box(roof[1], 0, 4.84, -0.25, 1.16, 0.16, 1.11);
      b.cone(roof[0], 0, 5.09, -0.25, 0.78, 0.52);
      b.tube(brass, 0, 5.62, -0.25, 0.035, 0.67);
      b.ball(brass, 0, 5.99, -0.25, 0.075);
      b.box("#f45c3f", 0.342, 5.736, -0.25, 0.68, 0.335, 0.064, 0.08);
      b.box("#ffe7ac", 0.29, 5.73, -0.21, 0.158, 0.158, 0.04, 0.785);
    } else {
      b.round("#a35d43", 1.16, 3.67, -0.7, 0.68, 1.9, 0.78);
      for (const h of [4.17, 4.55])
        b.round("#743e32", 1.16, h, -0.7, 0.84, 0.18, 0.91);
      b.box("#412e2c", 1.16, 4.65, -0.7, 0.55, 0.03, 0.67);
      for (const s of [-1, 1])
        b.box(wood, s * 1.05, 2.95, 1.57, 0.13, 1.46, 0.12, -s * 0.95);
      b.tube(wood, 0, 3.25, 1.79, 0.53, 0.16, half);
      b.tube(accent, 0, 3.25, 1.88, 0.445, 0.05, half);
      if (agent === "coder" || agent === "secondary") {
        for (const s of [-1, 1])
          for (const h of [-1, 1])
            b.box(
              trim,
              s * 0.22,
              3.25 + h * 0.075,
              1.92,
              0.077,
              0.24,
              0.05,
              s * h * 0.85,
            );
        b.box(trim, 0, 3.25, 1.92, 0.068, 0.46, 0.05, -0.24);
      } else if (agent === "postmaster" || agent === "social") {
        b.round(trim, 0, 3.25, 1.93, 0.58, 0.38, 0.05, 0.03);
        for (const s of [-1, 1])
          b.box(accent, s * 0.13, 3.31, 1.965, 0.34, 0.04, 0.04, s * 0.65);
      } else if (agent === "banker") {
        b.tube("#ffd265", 0, 3.25, 1.94, 0.305, 0.07, half);
        b.box(accent, 0, 3.25, 1.99, 0.214, 0.214, 0.04, Math.PI / 4);
      } else if (agent === "archivist" || agent === "researcher") {
        for (const s of [-1, 1])
          b.round(
            trim,
            s * 0.148,
            3.25,
            1.94,
            0.26,
            0.39,
            0.06,
            0.025,
            s * 0.13,
          );
      } else if (agent === "qa" || agent === "auditor") {
        b.box(trim, -0.125, 3.17, 1.93, 0.26, 0.09, 0.05, -0.78);
        b.box(trim, 0.105, 3.269, 1.93, 0.48, 0.09, 0.05, 0.945);
      } else if (agent === "debugger") {
        b.tube(trim, -0.045, 3.32, 1.93, 0.21, 0.058, half);
        b.tube(accent, -0.045, 3.32, 1.966, 0.139, 0.035, half);
        b.box(trim, 0.15, 3.09, 1.93, 0.28, 0.08, 0.06, -0.8);
      } else {
        for (let j = 0; j < 5; j++) {
          const a = (j * 2 * Math.PI) / 5;
          b.ball(
            trim,
            0.174 * Math.cos(a),
            3.25 + 0.174 * Math.sin(a),
            1.93,
            0.106,
          );
        }
        b.ball(brass, 0, 3.25, 1.98, 0.108);
      }
      for (let i = -3; i <= 3; i++) {
        const col = i % 2 ? "#ffefcb" : roof[2];
        b.box(col, i * 0.26, 2.36, 1.94, 0.262, 0.11, 0.8, 0, 0, 0.31);
        b.round(col, i * 0.26, 2.19, 2.31, 0.27, 0.25, 0.12, 0.057);
      }
    }
  });
  return b.geometry();
}
