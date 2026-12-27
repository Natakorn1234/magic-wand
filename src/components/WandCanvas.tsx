"use client";

import { useEffect, useRef } from "react";
import { startScene, type ReadPoint, type ReadSpell } from "@/lib/scene";

interface Props {
  readPoint: ReadPoint;
  readSpell?: ReadSpell;
}

/** ทั้งสองฟังก์ชันต้องเป็นตัวเดิมทุก render ไม่อย่างนั้นฉากจะเริ่มใหม่ */
export function WandCanvas({ readPoint, readSpell }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => startScene(ref.current!, readPoint, readSpell), [readPoint, readSpell]);

  return <canvas ref={ref} className="scene" aria-hidden />;
}
