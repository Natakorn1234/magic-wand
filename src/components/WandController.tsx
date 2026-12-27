"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { joinRoom, type RoomConnection, type RoomStatus } from "@/lib/realtime";
import { createRoomCode, type PhoneStep } from "@/lib/room";
import { requestSensorAccess, type SensorAccess } from "@/lib/sensor";
import {
  calibrate,
  tiltFrom,
  tiltToPoint,
  type Calibration,
  type Orientation,
} from "@/lib/wand-math";

const SEND_INTERVAL_MS = 50; // 20 ครั้ง/วินาที
const SENSOR_TIMEOUT_MS = 2000;

type SensorState = SensorAccess | "off" | "asking" | "ready";

const SENSOR_PROBLEM: Partial<Record<SensorState, string>> = {
  denied: "ยังไม่ได้รับอนุญาต\nปิดเบราว์เซอร์ให้สนิท แล้วสแกน QR ใหม่",
  insecure: "เซนเซอร์ใช้ได้เฉพาะลิงก์ที่ขึ้นต้นด้วย https",
  unsupported: "ถ้าเปิดจากในแอปอื่น เช่น LINE ให้เปิดด้วย Safari หรือ Chrome แทน",
};

const STATUS_TEXT: Record<RoomStatus, string> = {
  connecting: "กำลังเข้าห้อง",
  connected: "ห้อง",
  error: "การเชื่อมต่อหลุด กำลังต่อใหม่ ห้อง",
};

const round = (value: number) => Math.round(value * 100) / 100;

export function WandController({ room }: { room: string }) {
  // รหัสไม้ต้องคงเดิมแม้ตั้งศูนย์ใหม่ ไม่อย่างนั้นจอคอมจะคิดว่าเป็นไม้อันอื่น
  const [id] = useState(createRoomCode);
  const [status, setStatus] = useState<RoomStatus>("connecting");
  const [screensSeen, setScreensSeen] = useState(0);
  const [sensor, setSensor] = useState<SensorState>("off");
  const [calibration, setCalibration] = useState<Calibration | null>(null);
  const connection = useRef<RoomConnection | null>(null);
  const latest = useRef<{ orientation: Orientation; at: number } | null>(null);
  const holding = useRef(false);
  const light = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const joined = joinRoom(room, {
      onStatus: setStatus,
      onMessage(event) {
        if (event === "screen") setScreensSeen((count) => count + 1);
      },
    });
    connection.current = joined;
    return () => joined.leave();
  }, [room]);

  // บอกจอคอมว่าอยู่ขั้นไหน จนกว่าจะเริ่มส่งค่าเอียงซึ่งบอกแทนได้เอง
  const step: PhoneStep = sensor === "ready" ? "aiming" : "joined";
  useEffect(() => {
    if (status === "connected" && !calibration) connection.current?.send("phone", { step });
  }, [status, step, calibration, screensSeen]);

  const listening = sensor === "granted" || sensor === "ready";
  useEffect(() => {
    if (!listening) return;
    const timeout = setTimeout(() => {
      if (!latest.current) setSensor("unsupported");
    }, SENSOR_TIMEOUT_MS);

    const onOrientation = ({ alpha, beta, gamma }: DeviceOrientationEvent) => {
      // เครื่องที่ไม่มีเซนเซอร์จะส่ง null มาหนึ่งครั้ง
      if (alpha === null || beta === null || gamma === null) return;
      latest.current = { orientation: { alpha, beta, gamma }, at: performance.now() };
      setSensor("ready");
    };
    window.addEventListener("deviceorientation", onOrientation);
    return () => {
      clearTimeout(timeout);
      window.removeEventListener("deviceorientation", onOrientation);
    };
  }, [listening]);

  useEffect(() => {
    if (!calibration) return;
    let lastT = -Infinity;
    const timer = setInterval(() => {
      if (!latest.current || document.hidden) return;
      const { orientation, at } = latest.current;
      // ใช้เวลาที่เซนเซอร์อ่านค่า ไม่ใช่เวลาที่ส่ง ความเร็วบนจอจึงตรงกับมือ
      // ถ้าถือนิ่งจนไม่มีค่าใหม่ ก็ส่งค่าเดิมด้วยเวลาปัจจุบัน
      const t = at > lastT ? at : performance.now();
      lastT = t;
      const { yaw, pitch } = tiltFrom(orientation, calibration);
      connection.current?.send("tilt", {
        id,
        t: round(t),
        yaw: round(yaw),
        pitch: round(pitch),
        aim: holding.current,
      });
    }, SEND_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [calibration, id]);

  // จุดแสงในวงแหวนขยับตามมือ ให้รู้ว่าไม้ทำงานอยู่โดยไม่ต้องหันไปดูจอคอม
  useEffect(() => {
    if (!calibration) return;
    let frame = 0;
    const draw = () => {
      if (latest.current && light.current) {
        const { x, y } = tiltToPoint(tiltFrom(latest.current.orientation, calibration));
        const reach = 38 / Math.max(1, Math.hypot(x, y));
        light.current.style.transform = `translate(${x * reach}%, ${-y * reach}%)`;
      }
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [calibration]);

  useKeepAwake(calibration !== null);

  const askForSensor = async () => {
    setSensor("asking");
    setSensor(await requestSensorAccess());
  };

  const setCenter = () => {
    holding.current = false;
    if (!latest.current) return;
    setCalibration(calibrate(latest.current.orientation));
    navigator.vibrate?.(30);
  };

  // กดค้าง = จอคอมแสดงเป้า, ปล่อย = ตั้งศูนย์ ใช้ pointer เพราะ iOS อาจไม่ส่ง click หลังกดค้าง
  const aimHandlers = {
    onPointerDown: () => {
      holding.current = true;
    },
    onPointerUp: () => {
      if (holding.current) setCenter();
    },
    onPointerCancel: () => {
      holding.current = false;
    },
    // detail เป็น 0 เมื่อสั่งจากคีย์บอร์ดหรือโปรแกรมช่วยอ่านจอ ซึ่งไม่มี pointer
    onClick: (event: MouseEvent) => {
      if (event.detail === 0) setCenter();
    },
  };

  const ready = sensor === "ready";
  const problem = SENSOR_PROBLEM[sensor];
  const view = problem
    ? { button: "ลองอีกครั้ง", title: "ใช้เซนเซอร์ไม่ได้", help: problem }
    : !ready
      ? { button: "เปิดเซนเซอร์", title: "ให้มือถือรู้ว่าชี้ไปทางไหน", help: "ถ้ามีหน้าต่างถาม ให้กดอนุญาต" }
      : !calibration
        ? { button: "แตะตั้งศูนย์", title: "เล็งวงกลางจอคอม", help: "ชี้หัวมือถือไปที่วงแหวน แล้วแตะ" }
        : { button: "ตั้งศูนย์ใหม่", title: "โบกได้เลย", help: "ถ้าแสงเบี้ยว ให้กดวงนี้ค้าง\nเล็งวงกลางจอคอม แล้วปล่อย" };

  return (
    <main className="wand">
      <p className={status === "error" ? "wand-status is-error" : "wand-status"} role="status">
        {STATUS_TEXT[status]} <span className="code">{room}</span>
      </p>

      <button
        className="ring"
        data-live={calibration !== null}
        disabled={sensor === "asking" || sensor === "granted"}
        onContextMenu={(event) => event.preventDefault()}
        {...(ready ? aimHandlers : { onClick: askForSensor })}
      >
        <span className="ring-label">{view.button}</span>
        <span ref={light} className="ring-light" aria-hidden />
      </button>

      <div className="wand-text" role={problem ? "alert" : undefined}>
        <h1>{view.title}</h1>
        <p>{view.help}</p>
      </div>
    </main>
  );
}

/** กันหน้าจอมือถือดับระหว่างโบก เพราะไม่มีการแตะจอเลย */
function useKeepAwake(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | undefined;
    let stopped = false;

    const acquire = async () => {
      if (document.hidden) return;
      try {
        lock = await navigator.wakeLock.request("screen");
        if (stopped) void lock.release();
      } catch {
        // เครื่องปฏิเสธ เช่น แบตต่ำ ใช้ต่อได้แค่จออาจดับเอง
      }
    };
    void acquire();
    // ระบบปลดล็อกให้เองเมื่อสลับแอป ต้องขอใหม่ตอนกลับมา
    document.addEventListener("visibilitychange", acquire);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release();
    };
  }, [active]);
}
