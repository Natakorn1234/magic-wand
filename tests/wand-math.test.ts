import { describe, expect, it } from "vitest";
import {
  calibrate,
  deviceAxes,
  HALF_RANGE_DEG,
  MAX_TILT_DEG,
  pointToPixel,
  tiltFrom,
  tiltToPoint,
  type Orientation,
  type Vec3,
} from "@/lib/wand-math";

type Matrix = number[][];
const RAD = Math.PI / 180;

const multiply = (a: Matrix, b: Matrix): Matrix =>
  a.map((row) => b[0].map((_, j) => row.reduce((sum, v, k) => sum + v * b[k][j], 0)));

const about = {
  x: (deg: number): Matrix => {
    const [s, c] = [Math.sin(deg * RAD), Math.cos(deg * RAD)];
    return [[1, 0, 0], [0, c, -s], [0, s, c]];
  },
  y: (deg: number): Matrix => {
    const [s, c] = [Math.sin(deg * RAD), Math.cos(deg * RAD)];
    return [[c, 0, s], [0, 1, 0], [-s, 0, c]];
  },
  z: (deg: number): Matrix => {
    const [s, c] = [Math.sin(deg * RAD), Math.cos(deg * RAD)];
    return [[c, -s, 0], [s, c, 0], [0, 0, 1]];
  },
};

/** นิยาม W3C คูณเมทริกซ์ตรง ๆ ใช้ตรวจสูตรที่กระจายไว้แล้วในโค้ดจริง */
const toMatrix = ({ alpha, beta, gamma }: Orientation) =>
  multiply(multiply(about.z(alpha), about.x(beta)), about.y(gamma));

/** เมทริกซ์ -> มุมที่เซนเซอร์จะรายงาน (gamma อยู่ใน -90 ถึง 90 ตามมาตรฐาน) */
function toOrientation(m: Matrix): Orientation {
  const side = m[2][2] >= 0 ? 1 : -1;
  const beta = Math.asin(Math.max(-1, Math.min(1, m[2][1]))) / RAD;
  return {
    alpha: Math.atan2(-side * m[0][1], side * m[1][1]) / RAD,
    beta: side > 0 ? beta : 180 - beta,
    gamma: Math.atan2(-side * m[2][0], side * m[2][2]) / RAD,
  };
}

// ผู้ใช้หันหน้าไปทางแกน y ของห้อง ขวามือคือแกน x
const GRIPS: Record<string, Matrix> = {
  "แบนแบบรีโมท": about.x(0),
  "รีโมทชี้ลงเล็กน้อย": about.x(-30),
  "เอียงดูจอ 45 องศา": about.x(45),
  "ถือดูปกติ 60 องศา": about.x(60),
  "ตั้งตรงแบบถ่ายรูป": about.x(90),
  "เอนเกินตั้งตรง": about.x(110),
  "ตั้งและเอียงข้อมือ": multiply(about.y(25), about.x(70)),
  "แนวนอน หัวเครื่องไปทางซ้าย": multiply(about.x(70), about.z(90)),
  "แนวนอน หัวเครื่องไปทางขวา": multiply(about.x(50), about.z(-90)),
};

it("แกนของเครื่องตรงกับเมทริกซ์ Rz(α)·Rx(β)·Ry(γ) ทุกท่า", () => {
  for (let alpha = 0; alpha < 360; alpha += 45)
    for (let beta = -180; beta < 180; beta += 30)
      for (let gamma = -90; gamma < 90; gamma += 30) {
        const m = toMatrix({ alpha, beta, gamma });
        deviceAxes({ alpha, beta, gamma }).forEach((axis, column) =>
          axis.forEach((v, row) => expect(v).toBeCloseTo(m[row][column], 10)),
        );
      }
});

describe.each(Object.entries(GRIPS))("ถือท่า: %s", (_name, pose) => {
  // หมุนมือในห้องจริง แล้วแปลงกลับเป็นมุมที่เซนเซอร์จะรายงาน
  const move = (turn: Matrix) => toOrientation(multiply(turn, pose));
  const calibration = calibrate(toOrientation(pose));

  it("เริ่มที่กลางจอพอดี", () => {
    const { yaw, pitch } = tiltFrom(toOrientation(pose), calibration);
    expect(yaw).toBeCloseTo(0, 6);
    expect(pitch).toBeCloseTo(0, 6);
  });

  it("หันขวาหรือซ้ายกี่องศา แสงไปเท่านั้น", () => {
    for (const degrees of [-25, -5, 10, 25]) {
      const { yaw, pitch } = tiltFrom(move(about.z(-degrees)), calibration);
      expect(yaw).toBeCloseTo(degrees, 6);
      expect(pitch).toBeCloseTo(0, 6);
    }
  });

  it("เงยหรือก้มกี่องศา แสงขึ้นลงเท่านั้น", () => {
    for (const degrees of [-15, -5, 10, 15]) {
      const { yaw, pitch } = tiltFrom(move(about.x(degrees)), calibration);
      expect(yaw).toBeCloseTo(0, 6);
      expect(pitch).toBeCloseTo(degrees, 6);
    }
  });
});

describe("กรณีพิเศษ", () => {
  it("ไม่กระโดดตอน alpha ข้าม 0/360", () => {
    const calibration = calibrate({ alpha: 2, beta: 50, gamma: 0 });
    expect(tiltFrom({ alpha: 358, beta: 50, gamma: 0 }, calibration).yaw).toBeCloseTo(4, 6);
  });

  it("ถือแบบรีโมทแล้วบิดข้อมือ 30 องศา แสงยังขึ้นลงได้เกือบตรง", () => {
    for (const roll of [-30, 30]) {
      const pose = multiply(about.x(10), about.y(roll));
      const calibration = calibrate(toOrientation(pose));
      const { yaw, pitch } = tiltFrom(toOrientation(multiply(about.x(15), pose)), calibration);
      expect(Math.abs(yaw)).toBeLessThan(1);
      expect(Math.abs(pitch - 15)).toBeLessThan(1);
    }
  });

  it("แกนอ้างอิงตั้งฉากกันและยาว 1 ทุกท่า รวมท่าที่หาทิศยาก", () => {
    const d = (a: Vec3, b: Vec3) => a.reduce((sum, v, i) => sum + v * b[i], 0);
    for (const beta of [-90, 0, 45, 90, 180])
      for (const gamma of [-90, -45, 0, 45, 89]) {
        const { forward, right, laser } = calibrate({ alpha: 123, beta, gamma });
        for (const v of [forward, right, laser]) expect(d(v, v)).toBeCloseTo(1, 6);
        expect(d(forward, right)).toBeCloseTo(0, 6);
      }
  });

  it("หันหลังให้จอก็ยังได้ค่าที่ใช้ได้", () => {
    const tilt = tiltFrom({ alpha: 200, beta: 5, gamma: 0 }, calibrate({ alpha: 40, beta: 5, gamma: 0 }));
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
