import { Interpolator } from "@/lib/interpolator";
import { SpellReader, type Spell } from "@/lib/spells";
import type { Point } from "@/lib/wand-math";

/** ตัวสุ่มที่ให้ลำดับเดิมทุกครั้ง (mulberry32) เทสต์จึงไม่ผ่านบ้างไม่ผ่านบ้าง */
export function seeded(seed: number) {
  return (min = 0, max = 1) => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return min + (((t ^ (t >>> 14)) >>> 0) / 4294967296) * (max - min);
  };
}
export type Random = ReturnType<typeof seeded>;

export type Path = (progress: number) => Point;

/** มือคนเร่งแล้วเบรก ไม่ได้เคลื่อนที่ด้วยความเร็วคงที่ */
const ease = (k: number) => k ** 3 * (10 - 15 * k + 6 * k * k);

/** ลากตรงจากมุมหนึ่งไปอีกมุม ชะลอที่ทุกมุม */
export const corners = (...points: Point[]): Path => (progress) => {
  const sides = points.length - 1;
  const side = Math.min(Math.floor(progress * sides), sides - 1);
  const k = ease(progress * sides - side);
  const [a, b] = [points[side], points[side + 1]];
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
};

/** วาดเร็วจนมุมมน */
export const rounded = (path: Path, width: number): Path => (progress) => {
  const near = [-1, -0.6, -0.2, 0.2, 0.6, 1].map((k) => path(Math.min(Math.max(progress + k * width, 0), 1)));
  const mean = (list: number[]) => list.reduce((sum, v) => sum + v, 0) / list.length;
  return { x: mean(near.map((p) => p.x)), y: mean(near.map((p) => p.y)) };
};

/** วงรี turns คือจำนวนรอบ ติดลบคือวนกลับทาง */
export const loop = (turns: number, from: number, squash = 1): Path => (progress) => {
  const angle = from + ease(progress) * turns * Math.PI * 2;
  return { x: Math.cos(angle), y: Math.sin(angle) * squash };
};

export interface Hand {
  size: number;
  rotate: number;
  center: Point;
  /** ความเบี้ยวของเส้น เทียบกับขนาดรูป */
  wobble: number;
  /** มือสั่น (หน่วยเดียวกับจอ) */
  tremor: number;
  ms: number;
}

/**
 * จำลองทั้งทาง: มือวาด -> ส่ง 20 ครั้ง/วินาทีผ่านเน็ตที่แกว่ง -> interpolate -> อ่านคาถาทุกเฟรม
 * จบด้วยการหยุดมือ 0.9 วินาที
 */
export function draw(path: Path, hand: Hand, random: Random, fps = 60): Spell[] {
  const waves = [1, 2, 3].map((k) => ({ k, ax: random(-1, 1) / k, ay: random(-1, 1) / k, px: random(0, 7), py: random(0, 7) }));
  const phase = random(0, 7);
  const [s, c] = [Math.sin(hand.rotate), Math.cos(hand.rotate)];
  const at = (t: number): Point => {
    const progress = Math.min(Math.max(t / hand.ms, 0), 1);
    let { x, y } = path(progress);
    for (const w of waves) {
      x += hand.wobble * w.ax * Math.sin(progress * w.k * Math.PI + w.px);
      y += hand.wobble * w.ay * Math.sin(progress * w.k * Math.PI + w.py);
    }
    return {
      x: hand.center.x + (x * c - y * s) * hand.size + hand.tremor * Math.sin(t / 18 + phase),
      y: hand.center.y + (x * s + y * c) * hand.size + hand.tremor * Math.cos(t / 21 + phase),
    };
  };

  const interpolator = new Interpolator();
  const reader = new SpellReader();
  const packets: { arrive: number; t: number }[] = [];
  for (let t = -200; t < hand.ms + 900; t += 50) packets.push({ arrive: t + random(20, 60), t });

  const spells: Spell[] = [];
  for (let now = -150; now < hand.ms + 1000; now += 1000 / fps) {
    while (packets.length && packets[0].arrive <= now) {
      const { t, arrive } = packets.shift()!;
      interpolator.push({ t, ...at(t) }, arrive);
    }
    const spell = reader.read(now, interpolator.read(now));
    if (spell) spells.push(spell);
  }
  return spells;
}

export const anyHand = (random: Random): Hand => ({
  size: random(0.22, 0.5),
  rotate: random(-0.35, 0.35),
  center: { x: random(-0.3, 0.3), y: random(-0.1, 0.1) },
  wobble: random(0.02, 0.14),
  tremor: random(0, 0.008),
  ms: random(700, 2200),
});
