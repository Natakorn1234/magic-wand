import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoomCode, isRoomCode, parsePhoneStep, parseTilt } from "@/lib/room";
import { startMockRealtime } from "./mock-realtime.mjs";

describe("รหัสห้อง", () => {
  it("สุ่มได้รหัสที่ถูกรูปแบบและไม่ซ้ำ", () => {
    const codes = Array.from({ length: 500 }, createRoomCode);
    expect(codes.every(isRoomCode)).toBe(true);
    expect(new Set(codes).size).toBe(500);
  });

  it("ปฏิเสธรหัสที่ผิดรูปแบบ", () => {
    for (const code of ["", "ABC", "ABCDEFG0", "abcdefgh", "ABCDEFGHJ", "../../ab"]) {
      expect(isRoomCode(code)).toBe(false);
    }
  });
});

describe("ตรวจข้อความที่รับเข้ามา", () => {
  it("รับค่าปกติ และจำกัดมุมที่เกิน", () => {
    expect(parseTilt({ id: "a", t: 1, yaw: 10, pitch: -5 })).toEqual({ id: "a", t: 1, yaw: 10, pitch: -5, aim: false });
    expect(parseTilt({ id: "a", t: 1, yaw: 0, pitch: 0, aim: true })?.aim).toBe(true);
    expect(parsePhoneStep({ step: "aiming" })).toBe("aiming");
    expect(parseTilt({ id: "a", t: 1, yaw: 9999, pitch: 0 })?.yaw).toBe(80);
  });

  it("ทิ้งค่าที่ใช้ไม่ได้", () => {
    for (const bad of [null, "x", {}, { id: "a", t: 1, yaw: NaN, pitch: 0 }, { id: 1, t: 1, yaw: 0, pitch: 0 }]) {
      expect(parseTilt(bad)).toBeNull();
      expect(parsePhoneStep(bad)).toBeNull();
    }
  });
});

describe("ห้องผ่าน Broadcast (supabase-js จริง กับเซิร์ฟเวอร์จำลอง)", () => {
  let mock: Awaited<ReturnType<typeof startMockRealtime>>;
  let joinRoom: typeof import("@/lib/realtime").joinRoom;
  const cleanups: (() => void)[] = [];

  beforeEach(async () => {
    mock = await startMockRealtime();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", mock.url);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
    vi.resetModules();
    ({ joinRoom } = await import("@/lib/realtime"));
  });

  afterEach(async () => {
    cleanups.splice(0).forEach((leave) => leave());
    await mock.close();
    vi.unstubAllEnvs();
  });

  const enter = async (room: string) => {
    const onStatus = vi.fn();
    const onMessage = vi.fn();
    const connection = joinRoom(room, { onStatus, onMessage });
    cleanups.push(connection.leave);
    await vi.waitFor(() => expect(onStatus).toHaveBeenLastCalledWith("connected"), 3000);
    return { ...connection, onStatus, onMessage };
  };

  it("จอได้รับค่าจากมือถือ มือถือไม่ได้รับของตัวเอง และห้องอื่นไม่เห็น", async () => {
    const [screen, phone, stranger] = await Promise.all([enter("AAAA2222"), enter("AAAA2222"), enter("BBBB3333")]);
    const payload = { id: "p", t: 1, yaw: 3, pitch: 4 };
    phone.send("tilt", payload);
    await vi.waitFor(() => expect(screen.onMessage).toHaveBeenCalledWith("tilt", payload));
    expect(phone.onMessage).not.toHaveBeenCalled();
    expect(stranger.onMessage).not.toHaveBeenCalled();
  });

  it("ออกจากห้องแล้วเข้าใหม่ทันทีได้ (แบบ React Strict Mode)", async () => {
    joinRoom("CCCC4444", { onStatus: () => {} }).leave();
    await enter("CCCC4444");
    await vi.waitFor(() => expect(mock.joined("realtime:magic-wand:CCCC4444")).toBe(1), 3000);
  });

  it("เน็ตหลุดแล้วต่อกลับเข้าห้องเอง", async () => {
    const room = await enter("DDDD5555");
    mock.dropAll();
    await vi.waitFor(() => expect(room.onStatus).toHaveBeenLastCalledWith("error"), 3000);
    await vi.waitFor(() => expect(room.onStatus).toHaveBeenLastCalledWith("connected"), 8000);
  }, 12_000);
});
