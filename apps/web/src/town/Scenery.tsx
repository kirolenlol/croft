import { Shapes } from "./shapes";
export function scenery() {
  const b = new Shapes(),
    tau = Math.PI * 2;
  let seed = 91;
  function rand() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  const one = (list: string[]) => list[Math.floor(rand() * list.length)];
  const green = ["#80ae3c", "#6aa337", "#8bb735", "#a6c948", "#699943"];
  const leaves = [
    "#91bb38",
    "#9cbf39",
    "#7fa639",
    "#dba639",
    "#e68535",
    "#5e9c40",
  ];
  const bark = "#99542f",
    rail = "#db9855",
    cream = "#ffdf99";
  function tree(x: number, z: number, size = 1) {
    const shade = one(leaves);
    b.group(
      [x, 0, z],
      rand() * tau,
      () => {
        b.cone(bark, 0, 1, 0, 0.32, 2.9);
        for (const d of [-1, 1])
          b.tube(bark, d * 0.25, 1.24, 0, 0.11, 1, 0, -d * 0.72);
        b.ball(shade, 0, 2.23, 0, 1.21, 1.38, 1.17, "rock");
        for (let i = 0; i < 6; i++)
          b.ball(
            shade,
            Math.cos(i) * 0.69,
            1.89 + rand() * 0.42,
            Math.sin(i) * 0.69,
            0.65,
            0.78,
            0.66,
            "rock",
          );
        b.ball(shade, 0, 3.05, 0, 0.76, 0.72, 0.78, "rock");
        if (rand() < 0.45)
          for (let i = 0; i < 8; i++)
            b.ball(
              "#fa5539",
              Math.sin(i * 2.4) * 1.17,
              1.81 + rand() * 0.68,
              Math.cos(i * 2.4) * 1.17,
              0.134,
              0.155,
              0.135,
            );
      },
      size,
    );
  }
  function bush(x: number, z: number, s: number) {
    for (let i = -1; i <= 1; i++)
      b.ball(
        one(green),
        x + i * 0.4 * s,
        0.32 * s,
        z + (i ? 0 : 0.16 * s),
        0.54 * s,
        (i ? 0.53 : 0.69) * s,
        0.58 * s,
        "rock",
      );
  }
  function fence(x: number, z: number, count: number, yaw = 0) {
    b.group([x, 0, z], yaw, () => {
      for (let i = 0; i < count; i++) {
        b.box(rail, i * 0.74, 0.39, 0, 0.165, 0.78, 0.17);
        b.box(cream, i * 0.74, 0.77, 0, 0.196, 0.093, 0.2);
      }
      for (const h of [0.28, 0.59])
        b.box(
          "#e6ac62",
          (count - 1) * 0.37,
          h,
          0.03,
          (count - 1) * 0.74,
          0.148,
          0.11,
        );
    });
  }
  function lamp(x: number, z: number) {
    const iron = "#414642";
    for (const [h, r, l] of [
      [0.18, 0.188, 0.36],
      [1, 0.071, 1.6],
      [1.76, 0.19, 0.12],
      [2.34, 0.26, 0.09],
    ])
      b.tube(iron, x, h, z, r, l);
    b.tube("#ffdb72", x, 2.06, z, 0.195, 0.54);
    for (const i of [-1, 1])
      b.box(iron, x + i * 0.15, 2.07, z + 0.115, 0.036, 0.56, 0.035);
    b.cone(iron, x, 2.52, z, 0.33, 0.32);
    b.ball("#eda840", x, 2.72, z, 0.072);
  }
  b.box("#afd561", 0, -0.23, 0, 65, 0.45, 55);
  // Golden brick walks radiate from the square.
  const pavers = ["#eeb57d", "#edb880", "#f7c488", "#ffc98e", "#e8aa74"];
  for (const [x, z, width, len, angle] of [
    [0, 7, 2.46, 10, -0.08],
    [-2.43, -0.15, 2.2, 3, -0.57],
    [2.43, -0.15, 2.2, 3, 0.57],
    [-7.5, 2, 2.05, 11, Math.PI / 2],
    [7.5, 2, 2.05, 11, Math.PI / 2],
  ]) {
    b.group([x, 0.006, z], angle, () => {
      b.box("#dfaa6a", 0, 0.015, 0, width, 0.034, len);
      for (let i = 0; i < len / 0.37; i++)
        for (let j = 0; j < 4; j++) {
          b.box(
            one(pavers),
            ((j - 1.5 + ((i % 2) - 0.5) * 0.38) * width) / 4,
            0.032,
            i * 0.37 - len / 2 + 0.16,
            width / 4 - 0.022,
            0.021,
            0.35,
          );
        }
    });
  }
  b.tube("#e3a466", 0, 0.04, 1.94, 3.42, 0.071);
  for (let row = 0; row < 9; row++) {
    const r = 0.21 + row * 0.374,
      n = Math.round((tau * r) / 0.62);
    for (let i = 0; i < n; i++) {
      const a = ((i + (row % 2) * 0.5) * tau) / n;
      b.box(
        row === 8 ? "#ffdf9e" : one(pavers),
        r * Math.sin(a),
        0.077,
        1.94 + r * Math.cos(a),
        (tau * r) / n - 0.009,
        0.034,
        0.35,
        0,
        a,
      );
    }
  }
  // A stone basin with a tiered brass spout.
  b.group([0, 0.09, 1.32], 0, () => {
    const stone = "#f2cf9e",
      edge = "#bd916f";
    b.tube(edge, 0, 0.105, 0, 1.1, 0.21);
    b.tube(stone, 0, 0.29, 0, 1.02, 0.28);
    b.tube("#54cbcc", 0, 0.47, 0, 0.946, 0.095);
    for (let i = 0; i < 16; i++) {
      const a = (i * tau) / 16;
      b.box(
        i % 2 ? "#ffdfaf" : "#ffedc6",
        0.97 * Math.sin(a),
        0.498,
        0.97 * Math.cos(a),
        0.387,
        0.17,
        0.23,
        0,
        a,
      );
    }
    b.tube(edge, 0, 0.83, 0, 0.185, 0.7);
    b.tube(stone, 0, 1.071, 0, 0.5, 0.155);
    b.tube("#56d6d7", 0, 1.155, 0, 0.422, 0.056);
    b.ball("#ffbe4c", 0, 1.328, 0, 0.191, 0.189, 0.191, "soft");
    for (let i = 0; i < 7; i++)
      b.tube(
        "#83e6e4",
        0.49 * Math.sin((i * tau) / 7),
        0.827,
        0.49 * Math.cos((i * tau) / 7),
        0.033,
        0.61,
      );
  });
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 18; j++)
      tree(
        j * 2.08 - 17 + rand(),
        -6.1 - i * 2.3 - rand(),
        0.59 + rand() * 0.52,
      );
  for (const s of [-1, 1]) {
    for (let i = 0; i < 12; i++)
      tree(s * (7.25 + rand() * 4), -6 + rand() * 6, 0.67 + rand() * 0.54);
    fence(s * 6.33, -3.91, 7, -Math.PI / 2);
    fence(s < 0 ? -7.85 : 4.87, 3.61, 5);
    fence(s < 0 ? -4.96 : 1.98, 6.37, 5);
    for (let i = 0; i < 6; i++)
      bush(
        s * (4.34 + rand() * 2),
        -0.28 + rand() * 0.78,
        0.62 + rand() * 0.46,
      );
    for (let i = 0; i < 5; i++)
      bush(s * (3.45 + rand() * 3), 3.64 + rand() * 0.91, 0.56 + rand() * 0.57);
    for (const [x, z, r] of [
      [7.34, -0.12, 0.89],
      [7.5, 4, 0.76],
      [6.03, 5.9, 0.79],
      [5.17, 9.75, 0.98],
      [8.93, 7.13, 1.38],
      [9.76, 10.71, 1.21],
    ])
      tree(x * s, z, r);
    lamp(s * 5.36, 0.69);
    lamp(s * 3.24, 5.54);
    bush(s * 1.31, -2.36, 0.85);
    bush(s * 1.21, -3.5, 1);
  }
  for (let i = 0; i < 4; i++) tree((i - 2) * 0.66, -6.79, 0.68);
  // A plank footbridge over the stream at the south entrance.
  for (let i = -40; i <= 40; i++) {
    const x = i * 0.46,
      z = 7.58 + 0.82 * Math.sin(i * 0.19);
    b.box("#e1bb71", x, 0.047, z, 0.49, 0.094, 2.6);
    b.box("#4ebcc2", x, 0.077, z, 0.49, 0.088, 2.17);
    for (let j = 0; j < 2; j++)
      b.box(
        j ? "#b4f5e1" : "#88dfda",
        x,
        0.128,
        z - 0.84 + rand() * 1.64,
        rand() * 0.47 + 0.09,
        0.016,
        0.04,
      );
    if (rand() < 0.58) b.ball("#ac9672", x, 0.138, z - 1.1, 0.29, 0.18, 0.234);
  }
  b.group([-0.39, 0, 7.43], -0.08, () => {
    for (let i = -6; i <= 6; i++)
      b.box(
        i % 2 ? "#b9683c" : "#cd8852",
        0,
        0.32 - 0.003 * i * i,
        i * 0.288,
        2.59,
        0.165,
        0.276,
      );
    for (const d of [-1, 1]) fence(d * 1.22, -1.48, 5, -Math.PI / 2);
  });
  for (const side of [-1, 1]) {
    for (let i = 0; i < 36; i++) {
      const x = side * (2 + rand() * 3.3),
        z = 5 + rand() * 1.24;
      if (Math.hypot(x, z - 1.94) < 3.58) continue;
      const h = 0.16 + rand() * 0.24;
      b.cone("#789733", x, h / 2, z, 0.08, h);
      b.ball(
        one(["#ffdf38", "#fff6ca", "#fff6ca", "#ff7452"]),
        x,
        h,
        z,
        0.112,
        0.11,
        0.112,
      );
      b.ball("#efa620", x, h + 0.08, z + 0.05, 0.047);
    }
  }
  for (let i = 0; i < 780; i++) {
    const x = rand() * 23 - 11.5,
      z = rand() * 14 - 5;
    if (
      Math.hypot(x, z - 1.94) < 3.63 ||
      Math.abs(x) < 1.51 ||
      Math.abs(z - 2) < 1.15 ||
      Math.abs(z - 7.58 - 0.82 * Math.sin(x * 0.413)) < 1.34 ||
      (z < 0.1 && Math.abs(x) < 5.8)
    )
      continue;
    if (rand() < 0.26) {
      const c = one(["#fff9db", "#fffef1", "#ff8a5f", "#ffcf24", "#ff7353"]);
      for (let j = 0; j < 3; j++) {
        const fx = x + rand() * 0.37,
          fz = z + rand() * 0.33,
          h = 0.13 + rand() * 0.16;
        b.tube("#67922c", fx, h * 0.5, fz, 0.017, h);
        b.ball(c, fx, h, fz, 0.085, 0.081, 0.085);
        b.ball("#ffb013", fx, h + 0.058, fz + 0.027, 0.04);
      }
    } else {
      const c = one(["#bfd765", "#8db244", "#cadd73"]);
      for (const t of [-1, 0, 1])
        b.cone(
          c,
          x + t * 0.051,
          0.084,
          z,
          0.049,
          0.181 + rand() * 0.12,
          -t * 0.4,
        );
    }
  }
  return b.geometry();
}
