import { createClient } from "@supabase/supabase-js";
import { createRoomCode } from "./room";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const isSupabaseConfigured = Boolean(url && key);

/** screen = จอคอมเข้าห้อง, phone = มือถืออยู่ในห้องแต่ยังไม่เริ่มโบก, tilt = ค่าเอียง */
const ROOM_EVENTS = ["screen", "phone", "tilt"] as const;
export type RoomEvent = (typeof ROOM_EVENTS)[number];
export type RoomStatus = "connecting" | "connected" | "error";

export interface RoomHandlers {
  onStatus: (status: RoomStatus) => void;
  onMessage?: (event: RoomEvent, payload: unknown) => void;
}

export interface RoomConnection {
  send: (event: RoomEvent, payload: Record<string, unknown>) => void;
  leave: () => void;
}

/** เข้าห้องผ่าน Supabase Realtime Broadcast (public channel ไม่ต้องล็อกอินหรือมีตาราง) */
export function joinRoom(room: string, { onStatus, onMessage }: RoomHandlers): RoomConnection {
  if (!url || !key) throw new Error("ยังไม่ได้ตั้งค่า Supabase ใน .env.local");

  // สร้าง client ใหม่ทุกครั้งที่เข้าห้อง เพราะ React Strict Mode เปิดแล้วปิดแล้วเปิดซ้ำ
  // ถ้าใช้ client เดียวกันจะได้ channel เดิมที่กำลังปิดอยู่กลับมา
  const client = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      // ไม่ได้ใช้ระบบล็อกอิน ตั้งชื่อไม่ให้ซ้ำเพื่อไม่ให้ขึ้นคำเตือนว่ามีหลาย client
      storageKey: `magic-wand-${createRoomCode()}`,
    },
  });
  const channel = client.channel(`magic-wand:${room}`, {
    config: { broadcast: { self: false, ack: false } },
  });

  let connected = false;
  let left = false;

  for (const event of ROOM_EVENTS) {
    channel.on("broadcast", { event }, ({ payload }) => onMessage?.(event, payload));
  }

  channel.subscribe((status) => {
    if (left) return;
    connected = status === "SUBSCRIBED";
    onStatus(connected ? "connected" : "error");
  });

  return {
    send(event, payload) {
      // ส่งก่อนต่อเสร็จ supabase-js จะสลับไปใช้ REST ซึ่งช้าเกินไปสำหรับ 20 ครั้ง/วินาที
      if (connected) void channel.send({ type: "broadcast", event, payload });
    },
    leave() {
      left = true;
      connected = false;
      void client.removeAllChannels();
    },
  };
}
