"use client";

import QRCode from "qrcode";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Interpolator, STALE_MS } from "@/lib/interpolator";
import { joinRoom, type RoomStatus } from "@/lib/realtime";
import { parseTilt } from "@/lib/room";
import { tiltToPoint } from "@/lib/wand-math";
import { WandCanvas } from "./WandCanvas";

type WandState = "none" | "joined" | "active" | "lost";

const WAND_TEXT: Record<WandState, string> = {
  none: "รอมือถือสแกน",
  joined: "มือถือเข้าห้องแล้ว เปิดเซนเซอร์และตั้งศูนย์ในมือถือได้เลย",
  active: "",
  lost: "ไม่ได้รับสัญญาณจากไม้ เปิดหน้าเว็บในมือถือค้างไว้ หรือสแกนใหม่",
};

const noSubscription = () => () => {};
const readOrigin = () => process.env.NEXT_PUBLIC_SITE_URL || window.location.origin;

export function RoomScreen({ room }: { room: string }) {
  const [interpolator] = useState(() => new Interpolator());
  const readPoint = useCallback((now: number) => interpolator.read(now), [interpolator]);
  const [status, setStatus] = useState<RoomStatus>("connecting");
  const [wand, setWand] = useState<WandState>("none");
  const [qrPinned, setQrPinned] = useState(false);

  useEffect(() => {
    let activeId = "";
    let lastTiltAt = -Infinity;

    const connection = joinRoom(room, {
      onStatus: setStatus,
      onMessage(event, payload) {
        const now = performance.now();
        if (event === "hello") {
          setWand((state) => (state === "active" ? state : "joined"));
          return;
        }
        const tilt = parseTilt(payload);
        if (!tilt) return;
        if (tilt.id !== activeId) {
          // หนึ่งห้องใช้ไม้ทีละอัน อันใหม่รับช่วงได้เมื่ออันเดิมเงียบไปแล้ว
          if (now - lastTiltAt < STALE_MS) return;
          activeId = tilt.id;
          interpolator.reset();
        }
        lastTiltAt = now;
        interpolator.push({ t: tilt.t, ...tiltToPoint(tilt) }, now);
        setWand("active");
      },
    });

    const watchdog = setInterval(() => {
      if (performance.now() - lastTiltAt > STALE_MS) {
        setWand((state) => (state === "active" ? "lost" : state));
      }
    }, 500);

    return () => {
      clearInterval(watchdog);
      connection.leave();
    };
  }, [room, interpolator]);

  const showQr = wand !== "active" || qrPinned;

  return (
    <main className="room">
      <WandCanvas readPoint={readPoint} />
      {showQr && <Invite room={room} message={status === "error" ? "" : WAND_TEXT[wand]} />}
      {status === "error" && (
        <p className="room-error" role="alert">
          ต่อ Supabase ไม่ได้ กำลังลองใหม่ ถ้าไม่หายให้ตรวจ URL, คีย์ และการตั้งค่า Realtime
        </p>
      )}
      {wand === "active" && (
        <button className="button-quiet" onClick={() => setQrPinned((pinned) => !pinned)}>
          {qrPinned ? "ซ่อน QR" : "แสดง QR"}
        </button>
      )}
    </main>
  );
}

function Invite({ room, message }: { room: string; message: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const origin = useSyncExternalStore(noSubscription, readOrigin, () => "");
  const link = origin && `${origin}/wand/${room}`;
  const unreachable = /^https?:\/\/(localhost|127\.)/.test(origin);

  useEffect(() => {
    if (!link) return;
    void QRCode.toCanvas(canvas.current, link, {
      width: 264,
      margin: 2,
      color: { dark: "#14100bff", light: "#f6ead2ff" },
    });
  }, [link]);

  return (
    <section className="invite">
      <canvas ref={canvas} className="qr" width={264} height={264} role="img" aria-label={`QR เข้าห้อง ${room}`} />
      <h1>สแกนด้วยมือถือ</h1>
      <p className="room-code">ห้อง {room}</p>
      <p role="status">{message}</p>
      {unreachable && (
        <p className="notice">
          มือถือเปิด localhost ไม่ได้ ให้เปิดหน้านี้ผ่านลิงก์ https แทน วิธีทำอยู่ใน README
        </p>
      )}
    </section>
  );
}
