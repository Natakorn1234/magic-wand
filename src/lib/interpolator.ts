import { clamp, type Point } from "./wand-math";

interface Sample extends Point {
  /** เวลาบนนาฬิกาของมือถือ (ms) */
  t: number;
}

/** วาดช้ากว่าความจริงเท่านี้ เพื่อให้มีจุดก่อนและหลังให้ลากเส้นเชื่อมเสมอ */
export const RENDER_DELAY_MS = 100;

/** ค่าคงที่เวลาของการไล่ตาม ยิ่งมากยิ่งนุ่มแต่ยิ่งหน่วง */
export const SMOOTHING_MS = 35;

/** ไม่ได้รับค่านานเกินนี้ ถือว่าไม้หลุด */
export const STALE_MS = 1500;

const MAX_SAMPLES = 60;

/**
 * เปลี่ยนค่าที่มาเป็นช่วง ๆ (~20 ครั้ง/วินาที) ให้เป็นตำแหน่งที่ลื่นทุกเฟรม
 * 1. เทียบนาฬิกามือถือกับจอ  2. linear interpolation  3. exponential smoothing
 */
export class Interpolator {
  private samples: Sample[] = [];
  private offsets: number[] = [];
  private lastReceivedAt = -Infinity;
  private current: Point | null = null;
  private lastFrameAt = 0;

  reset() {
    this.samples = [];
    this.offsets = [];
    this.lastReceivedAt = -Infinity;
    this.current = null;
  }

  push(sample: Sample, receivedAt: number) {
    const last = this.samples.at(-1);
    if (last && sample.t <= last.t) return;

    this.samples.push(sample);
    this.offsets.push(receivedAt - sample.t);
    if (this.samples.length > MAX_SAMPLES) {
      this.samples.shift();
      this.offsets.shift();
    }
    this.lastReceivedAt = receivedAt;
  }

  /** ตำแหน่งที่ควรวาด ณ เวลา now หรือ null ถ้าไม่มีไม้ */
  read(now: number): Point | null {
    if (now - this.lastReceivedAt > STALE_MS) {
      this.current = null;
      return null;
    }

    const target = this.interpolate(now);
    if (!this.current) {
      this.current = target;
    } else {
      const follow = 1 - Math.exp(-(now - this.lastFrameAt) / SMOOTHING_MS);
      this.current = {
        x: this.current.x + (target.x - this.current.x) * follow,
        y: this.current.y + (target.y - this.current.y) * follow,
      };
    }
    this.lastFrameAt = now;
    return this.current;
  }

  private interpolate(now: number): Point {
    // แพ็กเก็ตที่มาเร็วที่สุดบอกผลต่างนาฬิกาได้แม่นที่สุด เพราะดีเลย์เน็ตปนน้อยที่สุด
    const offset = Math.min(...this.offsets);
    const t = now - offset - RENDER_DELAY_MS;

    let next = this.samples.length - 1;
    while (next > 0 && this.samples[next - 1].t > t) next--;

    const b = this.samples[next];
    const a = this.samples[Math.max(0, next - 1)];
    if (a === b) return { x: b.x, y: b.y };

    const k = clamp((t - a.t) / (b.t - a.t), 0, 1);
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
  }
}
