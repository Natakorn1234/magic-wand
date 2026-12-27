import type { Point } from "./wand-math";

export type SpellKind = "circle" | "zigzag" | "triangle";

export interface Spell {
  kind: SpellKind;
  /** เส้นส่วนที่จับเป็นรูปได้ (พิกัดกลาง) */
  points: Point[];
}

type Timed = Point & { at: number };

/** แสงอยู่ในรัศมีนี้ (ราว 1.6 องศา) ถือว่าหยุดมือ มือสั่นนิดหน่อยจึงไม่เป็นไร */
const STILL_RADIUS = 0.06;
/** หยุดนานเท่านี้แล้วดูว่าเป็นรูปอะไร */
const STILL_MS = 300;
/** หยุดนานเท่านี้ถือว่าเริ่มเส้นใหม่ สั้นกว่านี้อาจแค่พักที่มุมของรูป */
const FORGET_MS = 800;
const MAX_STROKE_MS = 6000;

/** ระยะห่างของจุดหลังแบ่งเส้นใหม่ */
const SPACING = 0.04;
/** รูปเล็กกว่านี้ไม่นับ (จอกว้าง 2 หน่วย) */
const MIN_SIZE = 0.3;

/** รอจนหยุดมือ แล้วบอกว่าเส้นที่เพิ่งวาดเป็นคาถาอะไร เรียกทุกเฟรม */
export class SpellReader {
  private stroke: Timed[] = [];
  private anchor: Timed | null = null;
  private judged = false;

  read(now: number, point: Point | null): Spell | null {
    if (!point) {
      this.stroke = [];
      this.anchor = null;
      return null;
    }
    if (!this.anchor || distance(point, this.anchor) > STILL_RADIUS) {
      this.anchor = { ...point, at: now };
      this.judged = false;
    }

    const stillFor = now - this.anchor.at;
    if (stillFor < STILL_MS) {
      this.stroke.push({ ...point, at: now });
      while (now - this.stroke[0].at > MAX_STROKE_MS) this.stroke.shift();
      return null;
    }
    if (stillFor > FORGET_MS) this.stroke = [];
    if (this.judged) return null;

    this.judged = true;
    const spell = recognize(this.stroke);
    if (spell) this.stroke = [];
    return spell;
  }
}

/** รู้แค่ว่าเส้นจบตรงไหน จึงลองทุกจุดเริ่ม ก่อนถึงรูปจะโบกอะไรมาก็ได้ */
export function recognize(stroke: Point[]): Spell | null {
  const path = resample(stroke);
  return findLoop(path) ?? findZigzag(path);
}

/** วงกลมหรือสามเหลี่ยม: ช่วงท้ายของเส้นที่วนกลับมาบรรจบ เลือกช่วงที่บรรจบสนิทที่สุด */
function findLoop(path: Point[]): Spell | null {
  const end = path[path.length - 1];
  let best: Spell | null = null;
  let bestGap = 0.3;
  for (let start = path.length - 8; start >= 0; start--) {
    const points = path.slice(start);
    const hull = convexHull(points);
    const size = diameter(hull);
    const gap = distance(path[start], end) / size;
    if (size < MIN_SIZE || gap >= bestGap) continue;
    const kind = loopKind(points, hull, size);
    if (kind) [best, bestGap] = [{ kind, points }, gap];
  }
  return best;
}

function loopKind(points: Point[], hull: Point[], size: number): SpellKind | null {
  const area = Math.abs(signedArea(hull));
  const turns = Math.abs(signedArea(points)) / area;
  // วนรอบเดียวได้ราว 1, เลขแปดได้ 0, วนสองรอบได้ 2
  if (turns < 0.75 || turns > 1.25) return null;

  const fatness = area / size ** 2;
  // สามเหลี่ยมได้ราว 1, สี่เหลี่ยมได้ 0.5, วงกลมหรือวงรีได้ 0.41 ไม่ว่ารีแค่ไหน
  const triangularity = largestTriangle(hull) / area;
  if (triangularity > 0.74 && fatness > 0.2) return "triangle";
  if (triangularity < 0.49 && fatness > 0.4) return "circle";
  return null;
}

/** ซิกแซก: เลี้ยวหักศอกสลับซ้ายขวาอย่างน้อยสองครั้ง เลือกช่วงที่ยาวที่สุด */
function findZigzag(path: Point[]): Spell | null {
  for (let start = 0; start < path.length - 8; start += 2) {
    const points = path.slice(start);
    const hull = convexHull(points);
    const size = diameter(hull);
    if (size < MIN_SIZE) return null;
    // แบนเกินไปคือโบกไปมา
    if (Math.abs(signedArea(hull)) < size ** 2 * 0.12) continue;
    const corners = simplify(points, size * 0.12);
    if (!isZigzag(corners)) continue;
    // เลขแปดก็เลี้ยวสลับข้าง แต่เส้นโค้งและมุมมน
    const straight = length(corners) > length(points) * 0.94;
    const reach = Math.round((size * 0.2) / SPACING);
    const sharp = corners.slice(1, -1).every((corner) => {
      const i = points.indexOf(corner);
      const before = points[Math.max(0, i - reach)];
      const after = points[Math.min(points.length - 1, i + reach)];
      return Math.abs(turnAt(before, corner, after)) > 80;
    });
    if (straight && sharp) return { kind: "zigzag", points };
  }
  return null;
}

function isZigzag(corners: Point[]): boolean {
  if (corners.length < 4 || corners.length > 7) return false;
  const sides = corners.slice(1).map((p, i) => distance(corners[i], p));
  if (Math.min(...sides) < Math.max(...sides) * 0.3) return false;

  const turns = corners.slice(1, -1).map((p, i) => turnAt(corners[i], p, corners[i + 2]));
  return turns.every(
    (turn, i) =>
      Math.abs(turn) > 75 && Math.abs(turn) < 162 && (i === 0 || turn * turns[i - 1] < 0),
  );
}

/** องศาที่เลี้ยวที่จุด b เมื่อเดินจาก a ไป c บวกคือเลี้ยวซ้าย */
function turnAt(a: Point, b: Point, c: Point): number {
  const [x1, y1, x2, y2] = [b.x - a.x, b.y - a.y, c.x - b.x, c.y - b.y];
  return (Math.atan2(x1 * y2 - y1 * x2, x1 * x2 + y1 * y2) * 180) / Math.PI;
}

const length = (path: Point[]) =>
  path.slice(1).reduce((sum, p, i) => sum + distance(path[i], p), 0);

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** แบ่งเส้นใหม่ให้จุดห่างเท่ากัน วาดเร็วหรือช้าจึงได้ผลเหมือนกัน */
function resample(stroke: Point[]): Point[] {
  if (stroke.length === 0) return [];
  const path = [{ x: stroke[0].x, y: stroke[0].y }];
  for (const point of stroke) {
    let last = path[path.length - 1];
    let left = distance(last, point);
    while (left >= SPACING) {
      const k = SPACING / left;
      last = { x: last.x + (point.x - last.x) * k, y: last.y + (point.y - last.y) * k };
      path.push(last);
      left -= SPACING;
    }
  }
  return path;
}

/** สูตรเชือกผูกรองเท้า: พื้นที่ที่เส้นล้อมไว้ เครื่องหมายบอกทิศที่วน */
function signedArea(points: Point[]): number {
  let sum = 0;
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  });
  return sum / 2;
}

/** เหมือนเอาหนังยางรัดรอบจุดทั้งหมด (monotone chain) */
function convexHull(points: Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (list: Point[]) => {
    const chain: Point[] = [];
    for (const p of list) {
      while (chain.length > 1) {
        const [a, b] = chain.slice(-2);
        if ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) > 0) break;
        chain.pop();
      }
      chain.push(p);
    }
    return chain.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

function diameter(hull: Point[]): number {
  let longest = 0;
  for (const a of hull) for (const b of hull) longest = Math.max(longest, distance(a, b));
  return longest;
}

/** พื้นที่ของสามเหลี่ยมใหญ่สุดที่ใช้จุดบนขอบเป็นมุม */
function largestTriangle(hull: Point[]): number {
  let largest = 0;
  for (let i = 0; i < hull.length; i++)
    for (let j = i + 1; j < hull.length; j++)
      for (let k = j + 1; k < hull.length; k++)
        largest = Math.max(largest, Math.abs(signedArea([hull[i], hull[j], hull[k]])));
  return largest;
}

/** Douglas-Peucker: เหลือแค่มุมที่เบนจากเส้นตรงเกิน tolerance */
function simplify(points: Point[], tolerance: number): Point[] {
  const a = points[0];
  const b = points[points.length - 1];
  const length = distance(a, b);
  let farthest = 0;
  let index = 0;
  points.forEach((p, i) => {
    const off =
      length < 1e-9
        ? distance(p, a)
        : Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / length;
    if (off > farthest) [farthest, index] = [off, i];
  });
  if (farthest <= tolerance) return [a, b];
  return [
    ...simplify(points.slice(0, index + 1), tolerance).slice(0, -1),
    ...simplify(points.slice(index), tolerance),
  ];
}
