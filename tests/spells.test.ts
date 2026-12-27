import { describe, expect, it } from "vitest";
import { SpellReader, type SpellKind } from "@/lib/spells";
import type { Point } from "@/lib/wand-math";
import { anyHand, corners, draw, loop, rounded, seeded, type Path, type Random } from "./hand";

const TRIES = 100;

/** มุมที่คนวาดจริงไม่เคยลงตรงจุด */
const near = (random: Random, x: number, y: number, off = 0.15): Point => ({
  x: x + random(-off, off),
  y: y + random(-off, off),
});

const circle = (r: Random) =>
  loop((r() < 0.5 ? -1 : 1) * r(0.93, 1.15), r(0, 6.28), r(0.65, 1));

const triangle = (r: Random) => {
  const tips = [near(r, 0, 1), near(r, 0.95, -0.6), near(r, -0.95, -0.6)];
  const first = Math.floor(r(0, 3));
  const [a, b, c] = [0, r() < 0.5 ? 1 : 2, 0].map((step) => tips[(first + step) % 3]);
  const last = tips.find((tip) => tip !== a && tip !== b)!;
  return corners(a, b, last, near(r, c.x, c.y, 0.22));
};

/** โบกมาจากที่อื่นก่อน แล้ววาดต่อเลยโดยไม่หยุด */
const afterMoving = (shape: (r: Random) => Path) => (r: Random): Path => {
  const path = shape(r);
  const arrive = corners(near(r, 0, 0, 2), path(0));
  return (k) => (k < 0.25 ? arrive(k / 0.25) : path((k - 0.25) / 0.75));
};

const SPELLS: [string, SpellKind, (r: Random) => Path][] = [
  ["วงกลม", "circle", circle],
  ["วงกลมหลังโบกมา", "circle", afterMoving(circle)],
  ["สามเหลี่ยม", "triangle", triangle],
  ["สามเหลี่ยมหลังโบกมา", "triangle", afterMoving(triangle)],
  ["ตัว Z", "zigzag", (r) => corners(near(r, -0.9, 0.8), near(r, 0.9, 0.8), near(r, -0.9, -0.8), near(r, 0.9, -0.8))],
  ["ตัว Z มุมมน", "zigzag", (r) => rounded(corners(near(r, -0.9, 0.8), near(r, 0.9, 0.8), near(r, -0.9, -0.8), near(r, 0.9, -0.8)), r(0.04, 0.08))],
  ["ตัว N", "zigzag", (r) => corners(near(r, -0.8, -0.8), near(r, -0.8, 0.8), near(r, 0.8, -0.8), near(r, 0.8, 0.8))],
  ["สายฟ้า", "zigzag", (r) => corners(near(r, 0.3, 1.1), near(r, -0.45, 0), near(r, 0.45, 0.1), near(r, -0.3, -1.1))],
  ["ตัว W", "zigzag", (r) => corners(near(r, -1.2, 0.7), near(r, -0.6, -0.7), near(r, 0, 0.7), near(r, 0.6, -0.7), near(r, 1.2, 0.7))],
];

const PLAY: [string, (r: Random) => Path][] = [
  ["ลากตรง", (r) => corners(near(r, -1.3, 0, 0.5), near(r, 1.3, 0, 0.5))],
  ["โบกซ้ายขวา", (r) => corners(near(r, -1.5, 0), near(r, 1.5, 0), near(r, -1.5, 0), near(r, 1.5, 0))],
  ["ตัว V", (r) => corners(near(r, -0.8, 0.8), near(r, 0, -0.8), near(r, 0.8, 0.8))],
  ["เลขแปด", (r) => {
    const from = r(0, 6.28);
    return (k) => ({ x: Math.sin(k * 6.28 + from) * 1.2, y: Math.sin(k * 12.57 + 2 * from) * 0.6 });
  }],
  ["เลขแปดจากปลายข้างหนึ่ง", (r) => {
    const [tall, from] = [r(0.35, 0.65), r() < 0.5 ? 0 : Math.PI];
    return (k) => ({ x: -Math.cos(k * 6.28 + from) * 1.2, y: Math.sin(k * 12.57) * tall });
  }],
];

describe.each([
  ["มือปกติ", 0.02, 0.14],
  ["มือเบี้ยวมาก", 0.15, 0.25],
])("%s", (_name, least, most) => {
  it.each(SPELLS)("%s ออกคาถาครั้งเดียวและถูกชนิด", (_shape, kind, make) => {
    const random = seeded(7);
    let correct = 0;
    for (let i = 0; i < TRIES; i++) {
      const hand = { ...anyHand(random), wobble: random(least, most) };
      const spells = draw(make(random), hand, random).map((spell) => spell.kind);
      if (spells.length === 1 && spells[0] === kind) correct++;
    }
    expect(correct).toBeGreaterThanOrEqual(TRIES * 0.93);
  });
});

it.each(SPELLS)("คอมช้าเหลือ 15 เฟรม/วินาที ก็ยังจับ %s ได้", (_shape, kind, make) => {
  const random = seeded(7);
  let correct = 0;
  for (let i = 0; i < TRIES; i++) {
    const spells = draw(make(random), anyHand(random), random, 15).map((spell) => spell.kind);
    if (spells.length === 1 && spells[0] === kind) correct++;
  }
  expect(correct).toBeGreaterThanOrEqual(TRIES * 0.9);
});

it.each(PLAY)("แค่โบกเล่นแบบ %s แทบไม่ออกคาถา", (_shape, make) => {
  const random = seeded(7);
  let casts = 0;
  for (let i = 0; i < TRIES; i++) casts += draw(make(random), anyHand(random), random).length;
  expect(casts).toBeLessThanOrEqual(TRIES * 0.1);
});

describe("จังหวะ", () => {
  const trace = (reader: SpellReader, points: Point[], from: number) =>
    points.flatMap((point, i) => reader.read(from + i * 16, point) ?? []);
  const side = (a: Point, b: Point) =>
    Array.from({ length: 25 }, (_, i) => ({ x: a.x + ((b.x - a.x) * i) / 24, y: a.y + ((b.y - a.y) * i) / 24 }));
  const hold = (point: Point, ms: number) => Array<Point>(Math.ceil(ms / 16)).fill(point);
  const [a, b, c] = [{ x: 0, y: 0.4 }, { x: 0.4, y: -0.3 }, { x: -0.4, y: -0.3 }];

  it("พักที่มุมครึ่งวินาทีก็ยังจับสามเหลี่ยมได้", () => {
    const points = [...side(a, b), ...hold(b, 500), ...side(b, c), ...hold(c, 500), ...side(c, a), ...hold(a, 400)];
    expect(trace(new SpellReader(), points, 0).map((s) => s.kind)).toEqual(["triangle"]);
  });

  it("หยุดค้างไว้นานก็ไม่ร่ายซ้ำ", () => {
    const points = [...side(a, b), ...side(b, c), ...side(c, a), ...hold(a, 5000)];
    expect(trace(new SpellReader(), points, 0)).toHaveLength(1);
  });

  it("ไม้หลุดกลางทางแล้วเริ่มใหม่ ไม่เอาเส้นเก่ามาต่อ", () => {
    const reader = new SpellReader();
    trace(reader, [...side(a, b), ...side(b, c)], 0);
    reader.read(900, null);
    expect(trace(reader, [...side(c, a), ...hold(a, 600)], 950)).toHaveLength(0);
  });
});
