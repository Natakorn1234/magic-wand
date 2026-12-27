import type { Point } from "./wand-math";

export interface Particle extends Point {
  vx: number;
  vy: number;
  size: number;
  /** วินาที ติดลบคือยังไม่ถึงเวลาเกิด */
  age: number;
  life: number;
  /** ลากหางสั้น ๆ ตามทิศที่พุ่ง */
  streak?: boolean;
}

export const GRAVITY = 70;
export const DRAG = 1.6;

const between = (min: number, max: number) => min + Math.random() * (max - min);

/** ความเร็วเริ่มต้นที่ทำให้พุ่งไปไกล reach ก่อนแรงต้านจะหยุดไว้ */
const launch = (reach: number) => reach * DRAG;

/** ดอกไม้ไฟสามลูกแตกไล่กัน แต่ละลูกเป็นทรงกลมที่มองจากด้านหน้า */
export function firework(center: Point, reach: number): Particle[] {
  return [1, 0.62, 0.8].flatMap((scale, shell) => {
    const x = center.x + (shell && between(-0.45, 0.45) * reach);
    const y = center.y + (shell && between(-0.35, 0.25) * reach);
    return Array.from({ length: 130 }, () => {
      const angle = between(0, Math.PI * 2);
      // สุ่มทิศบนผิวทรงกลมแล้วมองแบน ขอบจึงแน่นกว่ากลาง
      const flat = Math.sqrt(1 - between(-1, 1) ** 2);
      const speed = launch(reach * scale) * flat * between(0.94, 1.06);
      return {
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: between(4, 8),
        age: -shell * 0.22,
        life: between(1.1, 1.9),
        streak: true,
      };
    });
  });
}

/** ทุกเม็ดเริ่มที่จุดเดียวและโดนแรงต้านเท่ากัน รูปดาวจึงขยายโดยไม่เสียทรง */
export function star(center: Point, reach: number): Particle[] {
  const tip = (i: number) => {
    const angle = (i * Math.PI) / 5 - Math.PI / 2;
    const radius = i % 2 ? 0.42 : 1;
    return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
  };
  return [1, 0.66, 0.36].flatMap((scale, layer) =>
    Array.from({ length: Math.round(260 * scale) }, (_, n) => {
      const side = n % 10;
      const [a, b, k] = [tip(side), tip(side + 1), Math.random()];
      const speed = launch(reach * scale) * between(0.98, 1.02);
      return {
        x: center.x,
        y: center.y,
        vx: (a.x + (b.x - a.x) * k) * speed,
        vy: (a.y + (b.y - a.y) * k) * speed,
        size: between(4, 7),
        age: -layer * 0.08,
        life: between(1.3, 1.9),
      };
    }),
  );
}

/** ประกายที่กระเด็นขึ้นจากจุดที่ฟ้าผ่า */
export function sparks(center: Point, reach: number): Particle[] {
  return Array.from({ length: 140 }, () => {
    const angle = between(-Math.PI, 0);
    const speed = launch(reach) * Math.random();
    return {
      ...center,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: between(3, 7),
      age: 0,
      life: between(0.5, 1.3),
      streak: true,
    };
  });
}

/** เส้นสายฟ้า: หักครึ่งแล้วขยับจุดกลางไปด้านข้าง ทำซ้ำโดยขยับน้อยลงครึ่งหนึ่งทุกรอบ */
function jagged(from: Point, to: Point): Point[] {
  let line = [from, to];
  let sway = Math.hypot(to.x - from.x, to.y - from.y) * 0.1;
  while (line.length < 60) {
    line = line.flatMap((a, i) => {
      const b = line[i + 1];
      if (!b) return [a];
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const off = between(-sway, sway);
      const middle = {
        x: (a.x + b.x) / 2 - ((b.y - a.y) / length) * off,
        y: (a.y + b.y) / 2 + ((b.x - a.x) / length) * off,
      };
      return [a, middle];
    });
    sway /= 2;
  }
  return line;
}

/** เส้นหลักหนึ่งเส้น ตามด้วยกิ่งที่แตกลงด้านข้าง */
export function lightning(from: Point, to: Point): Point[][] {
  const main = jagged(from, to);
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const branches = [0.3, 0.48, 0.66].map((k, i) => {
    const start = main[Math.floor(k * main.length)];
    const angle = Math.PI / 2 + (i % 2 ? 1 : -1) * between(0.45, 0.85);
    const reach = length * between(0.14, 0.26);
    return jagged(start, { x: start.x + Math.cos(angle) * reach, y: start.y + Math.sin(angle) * reach });
  });
  return [main, ...branches];
}
