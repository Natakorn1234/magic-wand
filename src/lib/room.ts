import { clamp, MAX_TILT_DEG, type Tilt } from "./wand-math";

// 32 ตัวพอดี (ตัด 0 O 1 I ที่อ่านสับสน) เศษจากการหาร 256 จึงกระจายเท่ากันทุกตัว
const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const CODE_LENGTH = 8;

export function createRoomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  return Array.from(bytes, (byte) => ALPHABET[byte % ALPHABET.length]).join("");
}

export const isRoomCode = (code: string) =>
  code.length === CODE_LENGTH && [...code].every((char) => ALPHABET.includes(char));

/** ขั้นที่มือถืออยู่ก่อนเริ่มโบก: เข้าห้องแล้ว หรือกำลังเล็งเพื่อตั้งศูนย์ */
export type PhoneStep = "joined" | "aiming";

export function parsePhoneStep(payload: unknown): PhoneStep | null {
  if (typeof payload !== "object" || payload === null) return null;
  const { step } = payload as Record<string, unknown>;
  return step === "joined" || step === "aiming" ? step : null;
}

export interface TiltMessage extends Tilt {
  /** สุ่มใหม่ทุกครั้งที่เปิดหน้า ใช้แยกว่าเป็นไม้อันไหน */
  id: string;
  /** กำลังกดค้างเพื่อเล็งใหม่ จอคอมจะแสดงเป้า */
  aim: boolean;
  /** performance.now() ของมือถือ ตอนที่เซนเซอร์อ่านค่านี้ */
  t: number;
}

const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

/** ใครรู้รหัสห้องก็ส่งข้อความเข้ามาได้ จึงต้องตรวจรูปแบบก่อนใช้ */
export function parseTilt(payload: unknown): TiltMessage | null {
  if (typeof payload !== "object" || payload === null) return null;
  const { id, t, yaw, pitch, aim } = payload as Record<string, unknown>;
  if (typeof id !== "string" || !isNumber(t) || !isNumber(yaw) || !isNumber(pitch)) return null;
  return {
    id,
    t,
    aim: aim === true,
    yaw: clamp(yaw, -MAX_TILT_DEG, MAX_TILT_DEG),
    pitch: clamp(pitch, -MAX_TILT_DEG, MAX_TILT_DEG),
  };
}
