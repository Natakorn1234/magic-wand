"use client";

import { useEffect, useRef, useState } from "react";
import { joinRoom, type RoomConnection, type RoomStatus } from "@/lib/realtime";
import { createRoomCode } from "@/lib/room";
import { requestSensorAccess, type SensorAccess } from "@/lib/sensor";
import { calibrate, tiltFrom, type Calibration, type Orientation } from "@/lib/wand-math";

const SEND_INTERVAL_MS = 50; // 20 ครั้ง/วินาที
const SENSOR_TIMEOUT_MS = 2000;

type SensorState = "off" | "asking" | "ready" | Exclude<SensorAccess, "granted"> | "granted";

const SENSOR_PROBLEM: Partial<Record<SensorState, string>> = {
  denied: "ไม่ได้รับอนุญาตให้ใช้เซนเซอร์ ปิดเบราว์เซอร์ให้สนิท สแกน QR ใหม่ แล้วกดอนุญาต",
  insecure: "เซนเซอร์ใช้ได้เฉพาะลิงก์ที่ขึ้นต้นด้วย https",
  unsupported: "อ่านเซนเซอร์ไม่ได้ ถ้าเปิดจากในแอปอื่น เช่น LINE ให้เปิดด้วย Safari หรือ Chrome",
};

const STATUS_TEXT: Record<RoomStatus, string> = {
  connecting: "กำลังเข้าห้อง",
  connected: "เข้าห้องแล้ว",
  error: "การเชื่อมต่อหลุด กำลังต่อใหม่",
};

const round = (value: number) => Math.round(value * 100) / 100;

export function WandController({ room }: { room: string }) {
  const [status, setStatus] = useState<RoomStatus>("connecting");
  const [sensor, setSensor] = useState<SensorState>("off");
  const [calibration, setCalibration] = useState<Calibration | null>(null);
  const connection = useRef<RoomConnection | null>(null);
  const latest = useRef<{ orientation: Orientation; at: number } | null>(null);

  useEffect(() => {
    const joined = joinRoom(room, {
      onStatus(next) {
        setStatus(next);
        if (next === "connected") joined.send("hello", {});
      },
    });
    connection.current = joined;
    return () => joined.leave();
  }, [room]);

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
    const id = createRoomCode();
    let lastT = -Infinity;
    const timer = setInterval(() => {
      if (!latest.current || document.hidden) return;
      const { orientation, at } = latest.current;
      // ใช้เวลาที่เซนเซอร์อ่านค่า ไม่ใช่เวลาที่ส่ง ความเร็วบนจอจึงตรงกับมือ
      // ถ้าถือนิ่งจนไม่มีค่าใหม่ ก็ส่งค่าเดิมด้วยเวลาปัจจุบัน
      const t = at > lastT ? at : performance.now();
      lastT = t;
      const { yaw, pitch } = tiltFrom(orientation, calibration);
      connection.current?.send("tilt", { id, t: round(t), yaw: round(yaw), pitch: round(pitch) });
    }, SEND_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [calibration]);

  useKeepAwake(calibration !== null);

  const askForSensor = async () => {
    setSensor("asking");
    setSensor(await requestSensorAccess());
  };

  const setCenter = () => {
    if (!latest.current) return;
    setCalibration(calibrate(latest.current.orientation));
    navigator.vibrate?.(30);
  };

  return (
    <main className="wand">
      <p className={status === "error" ? "wand-status is-error" : "wand-status"} role="status">
        {STATUS_TEXT[status]} <span className="room-code">{room}</span>
      </p>

      {sensor === "ready" ? (
        <>
          <button className="center-button" onClick={setCenter}>
            {calibration ? "ตั้งศูนย์ใหม่" : "ตั้งศูนย์"}
          </button>
          <p className="wand-help">
            {calibration
              ? "โบกได้เลย ถ้าแสงเบี้ยวให้ชี้กลางจอแล้วแตะอีกครั้ง"
              : "ชี้หัวมือถือไปที่กลางจอคอม แล้วแตะปุ่ม"}
          </p>
        </>
      ) : (
        <>
          <button
            className="button"
            onClick={askForSensor}
            disabled={sensor === "asking" || sensor === "granted"}
          >
            เปิดเซนเซอร์
          </button>
          <p className="wand-help" role={SENSOR_PROBLEM[sensor] ? "alert" : undefined}>
            {SENSOR_PROBLEM[sensor] ?? "ใช้อ่านว่าไม้ชี้ไปทางไหน ถ้ามีหน้าต่างถาม ให้กดอนุญาต"}
          </p>
        </>
      )}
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
