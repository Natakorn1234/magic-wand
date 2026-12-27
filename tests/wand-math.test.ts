import { describe, expect, it } from "vitest";
import {
  calibrate,
  deviceRightVector,
  forwardVector,
  HALF_RANGE_DEG,
  MAX_TILT_DEG,
  pointToPixel,
  tiltFrom,
  tiltToPoint,
  type Vec3,
} from "@/lib/wand-math";

type Matrix = number[][];
const RAD = Math.PI / 180;

// คูณเมทริกซ์ตรง ๆ ตามนิยาม W3C เพื่อตรวจสูตรที่กระจายไว้แล้วในโค้ดจริง
const multiply = (a: Matrix, b: Matrix): Matrix =>
  a.map((row) => b[0].map((_, j) => row.reduce((sum, v, k) => sum + v * b[k][j], 0)));

function rotation(alpha: number, beta: number, gamma: number): Matrix {
  const [ca, sa] = [Math.cos(alpha * RAD), Math.sin(alpha * RAD)];
  const [cb, sb] = [Math.cos(beta * RAD), Math.sin(beta * RAD)];
  const [cg, sg] = [Math.cos(gamma * RAD), Math.sin(gamma * RAD)];
  const rz = [[ca, -sa, 0], [sa, ca, 0], [0, 0, 1]];
  const rx = [[1, 0, 0], [0, cb, -sb], [0, sb, cb]];
  const ry = [[cg, 0, sg], [0, 1, 0], [-sg, 0, cg]];
  return multiply(multiply(rz, rx), ry);
}

const expectVec = (actual: Vec3, expected: number[]) =>
  actual.forEach((v, i) => expect(v).toBeCloseTo(expected[i], 10));

describe("ทิศของมือถือ", () => {
  it("ตรงกับเมทริกซ์ Rz(α)·Rx(β)·Ry(γ) ทุกท่า", () => {
    for (let alpha = 0; alpha < 360; alpha += 45)
      for (let beta = -180; beta < 180; beta += 30)
        for (let gamma = -90; gamma < 90; gamma += 30) {
          const r = rotation(alpha, beta, gamma);
          expectVec(forwardVector({ alpha, beta, gamma }), r.map((row) => row[1]));
          expectVec(deviceRightVector({ alpha, beta, gamma }), r.map((row) => row[0]));
        }
  });
});

describe("มุมเทียบกับจุดตั้งศูนย์", () => {
  const center = { alpha: 40, beta: 5, gamma: 0 };

  it("ตั้งศูนย์แล้วได้ 0 ไม่ว่าถือท่าไหน", () => {
    for (const o of [center, { alpha: 359, beta: -20, gamma: 60 }, { alpha: 10, beta: 90, gamma: 5 }]) {
      const tilt = tiltFrom(o, calibrate(o));
      expect(tilt.yaw).toBeCloseTo(0, 10);
      expect(tilt.pitch).toBeCloseTo(0, 10);
    }
  });

  it("หันขวาเป็นบวก หันซ้ายเป็นลบ เงยขึ้นเป็นบวก", () => {
    const level = { alpha: 40, beta: 0, gamma: 0 };
    const cal = calibrate(level);
    expect(tiltFrom({ ...level, alpha: 30 }, cal).yaw).toBeCloseTo(10, 10);
    expect(tiltFrom({ ...level, alpha: 50 }, cal).yaw).toBeCloseTo(-10, 10);
    expect(tiltFrom({ ...level, beta: 15 }, cal).pitch).toBeCloseTo(15, 10);
  });

  it("ไม่กระโดดตอน alpha ข้าม 0/360", () => {
    const cal = calibrate({ alpha: 2, beta: 0, gamma: 0 });
    expect(tiltFrom({ alpha: 358, beta: 0, gamma: 0 }, cal).yaw).toBeCloseTo(4, 10);
  });

  it("บิดข้อมือ (gamma) แล้วแสงไม่ขยับ", () => {
    const cal = calibrate(center);
    const moved = { ...center, alpha: 30, beta: 12 };
    expect(tiltFrom({ ...moved, gamma: 70 }, cal)).toEqual(tiltFrom(moved, cal));
  });

  it("แกนอ้างอิงตั้งฉากกันและยาว 1 แม้ชี้ขึ้นตรง ๆ", () => {
    for (const beta of [0, 45, 85, 90, -90]) {
      const { forward, right, up } = calibrate({ alpha: 123, beta, gamma: 20 });
      const d = (a: Vec3, b: Vec3) => a.reduce((s, v, i) => s + v * b[i], 0);
      for (const v of [forward, right, up]) expect(d(v, v)).toBeCloseTo(1, 10);
      expect(d(forward, right)).toBeCloseTo(0, 10);
      expect(d(forward, up)).toBeCloseTo(0, 10);
    }
  });

  it("หันหลังให้จอก็ยังได้ค่าที่ใช้ได้", () => {
    const tilt = tiltFrom({ alpha: 200, beta: 5, gamma: 0 }, calibrate(center));
    expect(Math.abs(tilt.yaw)).toBeLessThanOrEqual(MAX_TILT_DEG);
    expect(Math.abs(tilt.pitch)).toBeLessThanOrEqual(MAX_TILT_DEG);
  });
});

describe("ตำแหน่งบนจอ", () => {
  it("0 องศาอยู่กลางจอ และเบนสุดช่วงอยู่ที่ขอบพอดี", () => {
    expect(pointToPixel(tiltToPoint({ yaw: 0, pitch: 0 }), 1920, 1080)).toEqual({ x: 960, y: 540 });
    expect(pointToPixel(tiltToPoint({ yaw: HALF_RANGE_DEG, pitch: 0 }), 1920, 1080).x).toBeCloseTo(1920, 6);
  });

  it("เงยขึ้นแล้วแสงขึ้น และไม่หลุดออกนอกจอ", () => {
    expect(pointToPixel(tiltToPoint({ yaw: 0, pitch: 5 }), 1920, 1080).y).toBeLessThan(540);
    expect(pointToPixel(tiltToPoint({ yaw: -80, pitch: 80 }), 1920, 1080)).toEqual({ x: 0, y: 0 });
  });
});
