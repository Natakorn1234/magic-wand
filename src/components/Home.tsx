"use client";

import { useRouter } from "next/navigation";
import { createRoomCode } from "@/lib/room";
import type { Point } from "@/lib/wand-math";
import { WandCanvas } from "./WandCanvas";

/** ไม้ที่โบกเองเป็นเลขแปดหลังหัวเรื่อง ให้เห็นก่อนว่าจะได้อะไร */
function demoPoint(now: number): Point | null {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
  const t = now / 900;
  return { x: Math.sin(t) * 0.62, y: Math.sin(t * 2) * 0.2 + 0.08 };
}

export function Home({ configured }: { configured: boolean }) {
  const router = useRouter();

  return (
    <main className="home">
      <WandCanvas readPoint={demoPoint} />
      <div className="home-content">
        <h1>ไม้กายสิทธิ์</h1>
        <p>ใช้มือถือแทนไม้ โบกแล้ววาดแสงบนจอนี้</p>
        {configured ? (
          <button className="button" onClick={() => router.push(`/room/${createRoomCode()}`)}>
            สร้างห้อง
          </button>
        ) : (
          <p className="notice">
            ยังไม่ได้ตั้งค่า Supabase ให้คัดลอก <code>.env.example</code> เป็น <code>.env.local</code>{" "}
            ใส่ค่าให้ครบ แล้วเปิดเซิร์ฟเวอร์ใหม่
          </p>
        )}
      </div>
    </main>
  );
}
