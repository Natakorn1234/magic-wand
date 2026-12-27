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

/** แกนอ้างอิงที่จำไว้ตอนกด "ตั้งศูนย์" ทั้งสามตั้งฉากกันและยาว 1 */
export interface Calibration {
  forward: Vec3;
  right: Vec3;
  up: Vec3;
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

/** ทิศของหัวมือถือ (แกน y ของเครื่อง) ในพิกัดโลก ไม่ขึ้นกับ gamma */
export function forwardVector({ alpha, beta }: Orientation): Vec3 {
  const a = alpha * RAD;
  const b = beta * RAD;
  return [-Math.sin(a) * Math.cos(b), Math.cos(a) * Math.cos(b), Math.sin(b)];
}

/** ทิศของขอบขวามือถือ (แกน x ของเครื่อง) ในพิกัดโลก */
export function deviceRightVector({ alpha, beta, gamma }: Orientation): Vec3 {
  const a = alpha * RAD;
  const b = beta * RAD;
  const g = gamma * RAD;
  return [
    Math.cos(a) * Math.cos(g) - Math.sin(a) * Math.sin(b) * Math.sin(g),
    Math.sin(a) * Math.cos(g) + Math.cos(a) * Math.sin(b) * Math.sin(g),
    -Math.cos(b) * Math.sin(g),
  ];
}

/** จำท่าปัจจุบันเป็นจุดกลางจอ */
export function calibrate(orientation: Orientation): Calibration {
  const forward = forwardVector(orientation);
  const horizontal = Math.hypot(forward[0], forward[1]);
  // ปกติ "ขวา" คือแนวราบที่ตั้งฉากกับทิศที่ชี้ แต่ถ้าชี้เกือบตรงขึ้นหรือลง
  // แนวราบจะหาไม่ได้ จึงใช้ขอบขวาของตัวเครื่องแทน (ตั้งฉากกับ forward อยู่แล้ว)
  const right =
    horizontal > 0.2
      ? normalize([forward[1], -forward[0], 0])
      : normalize(deviceRightVector(orientation));
  return { forward, right, up: cross(right, forward) };
}

/** มุมที่ไม้เบนไปจากท่าที่ตั้งศูนย์ไว้ */
export function tiltFrom(orientation: Orientation, calibration: Calibration): Tilt {
  const direction = forwardVector(orientation);
  const ahead = dot(direction, calibration.forward);
  const yaw = Math.atan2(dot(direction, calibration.right), ahead) / RAD;
  const pitch = Math.atan2(dot(direction, calibration.up), ahead) / RAD;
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
