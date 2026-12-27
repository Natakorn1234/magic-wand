"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { createRoomCode, isRoomCode } from "@/lib/room";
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
        {configured ? (
          <>
            <div className="on-computer">
              <p>โบกมือถือ แล้ววาดแสงบนจอนี้ ไม่ต้องลงแอป</p>
              <button className="button" onClick={() => router.push(`/room/${createRoomCode()}`)}>
                สร้างห้อง
              </button>
            </div>
            <div className="on-phone">
              <p>เปิดเว็บนี้บนจอคอมแล้วกดสร้างห้อง จากนั้นใช้มือถือเครื่องนี้สแกน QR</p>
              <JoinByCode onJoin={(code) => router.push(`/wand/${code}`)} />
            </div>
          </>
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

function JoinByCode({ onJoin }: { onJoin: (code: string) => void }) {
  const [invalid, setInvalid] = useState(false);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get("code")).trim().toUpperCase();
    if (isRoomCode(code)) onJoin(code);
    else setInvalid(true);
  };

  return (
    <form className="join" onSubmit={submit}>
      <label htmlFor="code">หรือใส่รหัสห้อง</label>
      <div className="join-row">
        <input
          id="code"
          name="code"
          maxLength={8}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          aria-invalid={invalid}
          aria-describedby={invalid ? "code-error" : undefined}
          onChange={() => setInvalid(false)}
        />
        <button className="button">เข้าห้อง</button>
      </div>
      {invalid && (
        <p id="code-error" className="notice" role="alert">
          รหัสไม่ถูกต้อง ดูรหัส 8 ตัวข้าง QR บนจอคอม
        </p>
      )}
    </form>
  );
}
