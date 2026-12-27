import { describe, expect, it } from "vitest";
import { Interpolator, STALE_MS } from "@/lib/interpolator";

const FRAME = 1000 / 60;

/** จำลองมือถือส่ง 20 Hz ผ่านเน็ตที่ดีเลย์ไม่เท่ากัน แล้ววาดที่ 60 fps */
function simulate(path: (t: number) => number, latency: (i: number) => number, duration = 3000) {
  const clockGap = 987_654; // นาฬิกามือถือกับจอเริ่มนับไม่พร้อมกัน
  const packets = Array.from({ length: duration / 50 }, (_, i) => ({
    sample: { t: i * 50, x: path(i * 50), y: 0 },
    at: i * 50 + clockGap + latency(i),
  }));
  // WebSocket ส่งเรียงลำดับเสมอ แพ็กเก็ตหลังจึงถึงก่อนไม่ได้
  for (let i = 1; i < packets.length; i++) packets[i].at = Math.max(packets[i].at, packets[i - 1].at);

  const interpolator = new Interpolator();
  const frames: { t: number; x: number }[] = [];
  let next = 0;
  for (let now = clockGap + 200; now < clockGap + duration; now += FRAME) {
    while (next < packets.length && packets[next].at <= now) {
      interpolator.push(packets[next].sample, packets[next].at);
      next++;
    }
    const point = interpolator.read(now);
    if (point) frames.push({ t: now - clockGap, x: point.x });
  }
  return frames;
}

const steps = (frames: { x: number }[]) => frames.slice(1).map((f, i) => f.x - frames[i].x);

describe("Interpolator", () => {
  it("เคลื่อนที่สม่ำเสมอทุกเฟรม แม้เน็ตแกว่ง 0-40 ms", () => {
    const frames = simulate((t) => t / 1000, (i) => 30 + ((i * 17) % 41));
    const settled = steps(frames.slice(30));
    const ideal = FRAME / 1000;
    for (const step of settled) {
      expect(step).toBeGreaterThan(ideal * 0.8);
      expect(step).toBeLessThan(ideal * 1.2);
    }
  });

  it("ลื่นกว่าการวาดค่าล่าสุดตรง ๆ อย่างน้อย 2 เท่า", () => {
    const swing = (t: number) => Math.sin(t / 200);
    const biggest = Math.max(...steps(simulate(swing, () => 30).slice(30)).map(Math.abs));
    const rawJump = Math.max(...Array.from({ length: 40 }, (_, i) => Math.abs(swing((i + 1) * 50) - swing(i * 50))));
    expect(biggest).toBeLessThan(rawJump / 2);
  });

  it("เน็ตค้าง 400 ms แล้วกลับมา แสงไม่วาร์ป", () => {
    const frames = simulate((t) => t / 1000, (i) => (i >= 30 && i < 38 ? 30 + (38 - i) * 50 : 30));
    const gapDistance = 0.4;
    expect(Math.max(...steps(frames.slice(30)))).toBeLessThan(gapDistance / 2);
  });

  it("ทิ้งค่าที่เก่ากว่าหรือซ้ำ", () => {
    const interpolator = new Interpolator();
    interpolator.push({ t: 100, x: 1, y: 1 }, 100);
    interpolator.push({ t: 50, x: 9, y: 9 }, 101);
    interpolator.push({ t: 100, x: 9, y: 9 }, 102);
    expect(interpolator.read(103)).toEqual({ x: 1, y: 1 });
  });

  it("คืน null เมื่อยังไม่มีค่า และเมื่อขาดการติดต่อ", () => {
    const interpolator = new Interpolator();
    expect(interpolator.read(0)).toBeNull();
    interpolator.push({ t: 0, x: 0, y: 0 }, 0);
    expect(interpolator.read(10)).not.toBeNull();
    expect(interpolator.read(STALE_MS + 1)).toBeNull();
  });
});
