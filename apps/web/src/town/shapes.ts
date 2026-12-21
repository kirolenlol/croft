import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
type Point = [number, number, number];
const box = new T.BoxGeometry();
const ball = new T.DodecahedronGeometry(1);
const smooth = new T.SphereGeometry(1, 16, 12);
const stone = new T.IcosahedronGeometry(1, 1);
const pipe = new T.CylinderGeometry(1, 1, 1, 16);
const cone = new T.ConeGeometry(1, 1, 12);
const circle = new T.TorusGeometry(1, 0.09, 8, 24);
// Bake static primitives into one vertex-coloured mesh per district or moving part.
export class Shapes {
  private points: number[] = [];
  private normals: number[] = [];
  private colors: number[] = [];
  private parent = new T.Matrix4();
  private matrix(pos: Point, scale: Point, rotation: Point) {
    return new T.Matrix4()
      .compose(
        new T.Vector3(...pos),
        new T.Quaternion().setFromEuler(new T.Euler(...rotation, "YXZ")),
        new T.Vector3(...scale),
      )
      .premultiply(this.parent);
  }
  group(pos: Point, yaw: number, draw: () => void, scale = 1) {
    const old = this.parent;
    this.parent = this.matrix(pos, [scale, scale, scale], [0, yaw, 0]);
    draw();
    this.parent = old;
  }
  add(
    geometry: T.BufferGeometry,
    color: string,
    pos: Point,
    scale: Point,
    r: Point = [0, 0, 0],
  ) {
    const mat = this.matrix(pos, scale, r),
      normal = new T.Matrix3().getNormalMatrix(mat);
    const c = new T.Color(color),
      v = new T.Vector3(),
      index = geometry.index;
    const { position, normal: n } = geometry.attributes;

    for (let i = 0; i < (index?.count ?? position.count); i++) {
      const j = index ? index.getX(i) : i;
      v.fromBufferAttribute(position, j).applyMatrix4(mat);
      this.points.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, j).applyNormalMatrix(normal);
      this.normals.push(v.x, v.y, v.z);
      this.colors.push(c.r, c.g, c.b);
    }
  }
  box(
    c: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rz = 0,
    ry = 0,
    rx = 0,
  ) {
    this.add(box, c, [x, y, z], [w, h, d], [rx, ry, rz]);
  }
  round(
    c: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r = 0.06,
    rz = 0,
  ) {
    this.add(
      new RoundedBoxGeometry(w, h, d, 1, r),
      c,
      [x, y, z],
      [1, 1, 1],
      [0, 0, rz],
    );
  }
  ball(
    c: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h = w,
    d = w,
    style: "soft" | "rock" | "leaf" = "leaf",
    rz = 0,
  ) {
    this.add(
      style === "soft" ? smooth : style === "rock" ? stone : ball,
      c,
      [x, y, z],
      [w, h, d],
      [0, 0, rz],
    );
  }
  tube(
    c: string,
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    rx = 0,
    rz = 0,
  ) {
    this.add(pipe, c, [x, y, z], [r, h, r], [rx, 0, rz]);
  }
  cone(
    c: string,
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    rz = 0,
  ) {
    this.add(cone, c, [x, y, z], [r, h, r], [0, 0, rz]);
  }
  ring(c: string, x: number, y: number, z: number, r: number, rx = 0) {
    this.add(circle, c, [x, y, z], [r, r, r], [rx, 0, 0]);
  }
  geometry() {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(this.points, 3));
    g.setAttribute("normal", new T.Float32BufferAttribute(this.normals, 3));
    g.setAttribute("color", new T.Float32BufferAttribute(this.colors, 3));
    this.points = [];
    this.normals = [];
    this.colors = [];
    return g;
  }
}
