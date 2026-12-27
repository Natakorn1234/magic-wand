/**
 * คณิตของไม้กายสิทธิ์: มุมจากเซนเซอร์ -> ทิศที่ไม้ชี้ -> ตำแหน่งบนจอ
 * คำอธิบายพร้อมที่มาของสูตรอยู่ใน README หัวข้อ "คณิตที่ใช้"
 */

export type Vec3 = readonly [number, number, number];

/** ค่าจาก DeviceOrientationEvent หน่วยเป็นองศา */
export interface Orientation {
  alpha: number;
  beta: number;
  gamma: number;
}

/** สิ่งที่จำไว้ตอนตั้งกลางจอ */
export interface Calibration {
  /** ทิศตรงไปหาจอ และทิศขวามือของผู้ใช้ ในแนวราบของห้อง */
  forward: Vec3;
  right: Vec3;
  /** เลเซอร์สมมติที่ติดกับเครื่อง (พิกัดของเครื่อง) ตอนตั้งกลางจอชี้ไปทาง forward พอดี */
  laser: Vec3;
}

/** มุมที่ไม้เบนจากศูนย์ (องศา) ขวาและขึ้นเป็นบวก */
export interface Tilt {
  yaw: number;
  pitch: number;
}

export interface Point {
  x: number;
  y: number;
}

/** เบนไม้กี่องศาแสงจึงถึงขอบซ้าย/ขวาของจอ ยิ่งน้อยยิ่งไว */
export const HALF_RANGE_DEG = 25;

/** จำกัดมุมไว้ไม่ให้ถึง 90 องศา เพราะ tan(90) เป็นอนันต์ */
export const MAX_TILT_DEG = 80;

const RAD = Math.PI / 180;

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

const normalize = (v: Vec3): Vec3 => {
  const length = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / length, v[1] / length, v[2] / length];
};

export const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/**
 * แกนทั้งสามของเครื่องในพิกัดห้อง (คอลัมน์ของเมทริกซ์ Rz(α)·Rx(β)·Ry(γ))
 * x = ขอบขวา, y = ขอบบน, z = พุ่งออกจากหน้าจอมือถือ
 */
export function deviceAxes({ alpha, beta, gamma }: Orientation): [Vec3, Vec3, Vec3] {
  const [sa, ca] = [Math.sin(alpha * RAD), Math.cos(alpha * RAD)];
  const [sb, cb] = [Math.sin(beta * RAD), Math.cos(beta * RAD)];
  const [sg, cg] = [Math.sin(gamma * RAD), Math.cos(gamma * RAD)];
  return [
    [ca * cg - sa * sb * sg, sa * cg + ca * sb * sg, -cb * sg],
    [-sa * cb, ca * cb, sb],
    [ca * sg + sa * sb * cg, sa * sg - ca * sb * cg, cb * cg],
  ];
}

const UP: Vec3 = [0, 0, 1];

/** ขอบข้างยกสูงเกินนี้ (sin 37 องศา) ถือว่าจับแนวนอน ต่ำกว่านี้คือแค่บิดข้อมือ */
const LANDSCAPE_LIFT = 0.6;

/** ให้ท่าที่ถืออยู่ตอนนี้เป็นกลางจอ */
export function calibrate(orientation: Orientation): Calibration {
  const [x, y, z] = deviceAxes(orientation);

  // ขวามือของผู้ใช้คือขอบขวาของเครื่องเมื่อถือแนวตั้ง หรือขอบบน/ล่างเมื่อถือแนวนอน
  // ดูจากแรงโน้มถ่วง ไม่ใช้ screen.orientation เพราะจออาจหมุนเองระหว่างโบกหรือถูกล็อกไว้
  const lift = x[2];
  const landscape = Math.abs(lift) > LANDSCAPE_LIFT && Math.abs(lift) > Math.abs(y[2]);
  const side = landscape ? y : x;
  const sign = landscape && lift > 0 ? -1 : 1;
  const right = normalize([side[0] * sign, side[1] * sign, 0]);

  const forward = cross(UP, right);
  return { forward, right, laser: [dot(forward, x), dot(forward, y), dot(forward, z)] };
}

/** มุมที่ไม้เบนไปจากท่าที่ตั้งกลางจอไว้ */
export function tiltFrom(orientation: Orientation, { forward, right, laser }: Calibration): Tilt {
  const [x, y, z] = deviceAxes(orientation);
  const along = (axis: Vec3) =>
    laser[0] * dot(x, axis) + laser[1] * dot(y, axis) + laser[2] * dot(z, axis);
  const ahead = along(forward);
  const yaw = Math.atan2(along(right), ahead) / RAD;
  const pitch = Math.atan2(along(UP), ahead) / RAD;
  return {
    yaw: clamp(yaw, -MAX_TILT_DEG, MAX_TILT_DEG),
    pitch: clamp(pitch, -MAX_TILT_DEG, MAX_TILT_DEG),
  };
}

/** มุม -> พิกัดกลาง: (0,0) คือกลางจอ, x = 1 คือขอบขวา, y บวกคือขึ้น */
export function tiltToPoint({ yaw, pitch }: Tilt): Point {
  const edge = Math.tan(HALF_RANGE_DEG * RAD);
  return { x: Math.tan(yaw * RAD) / edge, y: Math.tan(pitch * RAD) / edge };
}

/** พิกัดกลาง -> พิกเซล ใช้สเกลเดียวกันทั้งสองแกน วงกลมในอากาศจึงเป็นวงกลมบนจอ */
export function pointToPixel({ x, y }: Point, width: number, height: number): Point {
  const scale = width / 2;
  return {
    x: clamp(width / 2 + x * scale, 0, width),
    y: clamp(height / 2 - y * scale, 0, height),
  };
}
