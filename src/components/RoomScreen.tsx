"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Interpolator, STALE_MS } from "@/lib/interpolator";
import { joinRoom, type RoomStatus } from "@/lib/realtime";
import { parseTilt } from "@/lib/room";
import type { ReadPoint, ReadSpell } from "@/lib/scene";
import { SpellReader, type Spell } from "@/lib/spells";
import { tiltToPoint } from "@/lib/wand-math";
import { Qr } from "./Qr";
import { SpellGuide, SPELLS } from "./SpellGuide";
import { WandCanvas } from "./WandCanvas";

type Stage = "waiting" | "joined" | "playing" | "lost";

const ANNOUNCEMENT: Record<Stage, string> = {
  waiting: "รอมือถือสแกน",
  joined: "มือถือเข้าห้องแล้ว",
  playing: "ไม้พร้อมใช้",
  lost: "ไม่ได้รับสัญญาณจากไม้",
};

const STEPS = ["สแกน QR ด้วยกล้องมือถือ", "แตะเปิดเซนเซอร์ แล้วโบกได้เลย"];

/** ป้ายคาถาสว่างค้างไว้เท่านี้หลังร่าย */
const CAST_LABEL_MS = 1600;

const noSubscription = () => () => {};
const readOrigin = () => process.env.NEXT_PUBLIC_SITE_URL || window.location.origin;

export function RoomScreen({ room }: { room: string }) {
  const [interpolator] = useState(() => new Interpolator());
  const readPoint = useCallback<ReadPoint>((now) => interpolator.read(now), [interpolator]);
  const [spellReader] = useState(() => new SpellReader());
  const [cast, setCast] = useState<Spell | null>(null);
  const readSpell = useCallback<ReadSpell>(
    (now, point) => {
      const spell = spellReader.read(now, point);
      if (spell) setCast(spell);
      return spell;
    },
    [spellReader],
  );
  const [status, setStatus] = useState<RoomStatus>("connecting");
  const [stage, setStage] = useState<Stage>("waiting");
  const [qrOpen, setQrOpen] = useState(false);
  const origin = useSyncExternalStore(noSubscription, readOrigin, () => "");
  const link = origin && `${origin}/wand/${room}`;

  useEffect(() => {
    let activeId = "";
    let lastTiltAt = -Infinity;
    let playing = false;

    const connection = joinRoom(room, {
      onStatus(next) {
        setStatus(next);
        // ถ้าจอคอมเพิ่งรีเฟรช ให้มือถือที่อยู่ในห้องบอกซ้ำว่ามาแล้ว
        if (next === "connected") connection.send("screen", {});
      },
      onMessage(event, payload) {
        const now = performance.now();
        const inUse = now - lastTiltAt < STALE_MS;

        if (event === "phone") {
          if (!inUse) setStage("joined");
          return;
        }
        if (event !== "tilt") return;

        const tilt = parseTilt(payload);
        if (!tilt) return;
        if (tilt.id !== activeId) {
          // หนึ่งห้องใช้ไม้ทีละอัน อันใหม่รับช่วงได้เมื่ออันเดิมเงียบไปแล้ว
          if (inUse) return;
          activeId = tilt.id;
          interpolator.reset();
        }
        lastTiltAt = now;
        playing = true;
        interpolator.push({ t: tilt.t, ...tiltToPoint(tilt) }, now);
        setStage("playing");
      },
    });

    const watchdog = setInterval(() => {
      if (playing && performance.now() - lastTiltAt > STALE_MS) {
        playing = false;
        setStage("lost");
      }
    }, 500);

    return () => {
      clearInterval(watchdog);
      connection.leave();
    };
  }, [room, interpolator]);

  useEffect(() => {
    if (!cast) return;
    const timer = setTimeout(() => setCast(null), CAST_LABEL_MS);
    return () => clearTimeout(timer);
  }, [cast]);

  const inviting = stage === "waiting" || stage === "joined";

  return (
    <main className="room">
      <WandCanvas readPoint={readPoint} readSpell={readSpell} />
      <p className="sr-only" role="status">
        {cast ? `ร่าย${SPELLS[cast.kind].effect}` : ANNOUNCEMENT[stage]}
      </p>

      {inviting && <Invite room={room} link={link} joined={stage === "joined"} />}

      {stage === "playing" && <SpellGuide active={cast?.kind ?? null} />}

      {status === "error" && (
        <p className="room-error" role="alert">
          ต่อ Supabase ไม่ได้ กำลังลองใหม่ ถ้าไม่หายให้ตรวจ URL, คีย์ และการตั้งค่า Realtime
        </p>
      )}

      <div className="room-corner">
        {(stage === "lost" || (qrOpen && !inviting)) && (
          <section className="qr-card" data-alert={stage === "lost"}>
            <Qr text={link} label={`QR เข้าห้อง ${room}`} />
            <p>
              {stage === "lost"
                ? "ไม้หลุด เปิดหน้าเว็บในมือถือค้างไว้ หรือสแกนใหม่"
                : `รหัสห้อง ${room}`}
            </p>
          </section>
        )}
        <div className="toolbar">
          {!inviting && stage !== "lost" && (
            <button aria-expanded={qrOpen} onClick={() => setQrOpen((open) => !open)}>
              {qrOpen ? "ซ่อน QR" : "แสดง QR"}
            </button>
          )}
          <FullscreenButton />
        </div>
      </div>
    </main>
  );
}

function Invite({ room, link, joined }: { room: string; link: string; joined: boolean }) {
  const current = joined ? 1 : 0;
  const unreachable = /^https?:\/\/(localhost|127\.)/.test(link);

  return (
    <section className="invite">
      <Qr text={link} label={`QR เข้าห้อง ${room}`} />
      <div className="invite-text">
        <h1>{joined ? "มือถือเข้าห้องแล้ว" : "สแกนด้วยมือถือ"}</h1>
        <ol className="steps">
          {STEPS.map((text, i) => (
            <li key={text} data-done={i < current} aria-current={i === current ? "step" : undefined}>
              <span className="step-ring">{i < current ? <Check /> : i + 1}</span>
              {text}
            </li>
          ))}
        </ol>
        <p className="invite-code">
          สแกนไม่ได้ ให้เปิดเว็บนี้ในมือถือแล้วใส่รหัส <span className="code">{room}</span>
        </p>
        {unreachable && (
          <p className="notice">
            มือถือเปิด localhost ไม่ได้ ให้เปิดหน้านี้ผ่านลิงก์ https แทน วิธีทำอยู่ใน README
          </p>
        )}
      </div>
    </section>
  );
}

function Check() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" aria-label="เสร็จแล้ว">
      <path d="M20 6 9 17l-5-5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const onFullscreenChange = (notify: () => void) => {
  document.addEventListener("fullscreenchange", notify);
  return () => document.removeEventListener("fullscreenchange", notify);
};

function FullscreenButton() {
  const supported = useSyncExternalStore(noSubscription, () => document.fullscreenEnabled, () => false);
  const active = useSyncExternalStore(
    onFullscreenChange,
    () => document.fullscreenElement !== null,
    () => false,
  );
  if (!supported) return null;

  const toggle = () =>
    active ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  return <button onClick={() => void toggle()}>{active ? "ออกจากเต็มจอ" : "เต็มจอ"}</button>;
}
