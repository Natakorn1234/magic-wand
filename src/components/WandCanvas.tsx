"use client";

import { useEffect, useRef } from "react";
import { startScene } from "@/lib/scene";
import type { Point } from "@/lib/wand-math";

/** readPoint ต้องเป็นฟังก์ชันตัวเดิมทุก render ไม่อย่างนั้นฉากจะเริ่มใหม่ */
export function WandCanvas({ readPoint }: { readPoint: (now: number) => Point | null }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => startScene(ref.current!, readPoint), [readPoint]);

  return <canvas ref={ref} className="scene" aria-hidden />;
}
