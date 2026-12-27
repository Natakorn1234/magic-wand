import { DRAG, firework, GRAVITY, lightning, sparks, star, type Particle } from "./effects";
import type { Spell, SpellKind } from "./spells";
import { pointToPixel, type Point } from "./wand-math";

/** คาถาที่กำลังแสดงอยู่ (พิกเซล) */
interface Cast {
  kind: SpellKind;
  outline: Point[];
  center: Point;
  at: number;
  bolts: Point[][];
}

const MAX_PARTICLES = 1600;
const TRAIL_MS = 260;
const CAST_MS = 900;

// จากร้อนไปเย็น: ขาวนวล -> ทอง -> ถ่านแดง
const HEAT = ["255, 246, 220", "255, 196, 92", "214, 88, 40"];

/** วาดแสงฟุ้งเก็บเป็นรูปไว้ก่อน แล้ว drawImage ซ้ำ เร็วกว่าสร้าง gradient ทุกอนุภาค */
function glowSprite(rgb: string): HTMLCanvasElement {
  const sprite = document.createElement("canvas");
  sprite.width = sprite.height = 64;
  const ctx = sprite.getContext("2d")!;
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, `rgba(${rgb}, 1)`);
  gradient.addColorStop(0.25, `rgba(${rgb}, 0.55)`);
  gradient.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  return sprite;
}

/** ตำแหน่งไม้ตอนนี้ หรือ null เมื่อไม่มีไม้ */
export type ReadPoint = (now: number) => Point | null;
/** คาถาที่เพิ่งร่ายสำเร็จในเฟรมนี้ */
export type ReadSpell = (now: number, point: Point | null) => Spell | null;

/** เริ่มวาด และคืนฟังก์ชันสำหรับหยุด */
export function startScene(
  canvas: HTMLCanvasElement,
  readPoint: ReadPoint,
  readSpell?: ReadSpell,
): () => void {
  const ctx = canvas.getContext("2d")!;
  const sprites = HEAT.map(glowSprite);
  const particles: Particle[] = [];
  let trail: (Point & { at: number })[] = [];
  let casts: Cast[] = [];
  let head: Point | null = null;
  let brightness = 0;
  let emission = 0;
  let last = performance.now();
  let frameId = 0;

  const resize = () => {
    const ratio = Math.min(window.devicePixelRatio, 2);
    canvas.width = Math.round(canvas.clientWidth * ratio);
    canvas.height = Math.round(canvas.clientHeight * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    trail = [];
    casts = [];
    head = null;
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  const glow = (sprite: HTMLCanvasElement, { x, y }: Point, radius: number, alpha: number) => {
    ctx.globalAlpha = alpha;
    ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
  };

  /** ปล่อยอนุภาคตามเส้นทางจาก from ถึง to ไม่ใช่กองที่จุดเดียว หางจึงไม่ขาดตอนสะบัดเร็ว */
  const emit = (from: Point, to: Point, dt: number) => {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    emission += Math.hypot(dx, dy) * 0.32 + dt * 50;
    const count = Math.floor(emission);
    emission -= count;
    for (let i = 0; i < count && particles.length < MAX_PARTICLES; i++) {
      const along = Math.random();
      const angle = Math.random() * Math.PI * 2;
      const speed = 8 + Math.random() * 52;
      particles.push({
        x: from.x + dx * along,
        y: from.y + dy * along,
        vx: Math.cos(angle) * speed + (dx / dt) * 0.06,
        vy: Math.sin(angle) * speed + (dy / dt) * 0.06,
        size: 2 + Math.random() ** 2 * 7,
        age: 0,
        life: 0.4 + Math.random() * 0.9,
      });
    }
  };

  const drawParticles = (dt: number) => {
    const slow = Math.exp(-DRAG * dt);
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.age += dt;
      if (p.age < 0) continue;
      if (p.age >= p.life) {
        // สลับตัวท้ายมาแทน ไม่ต้องเลื่อนทั้ง array
        particles[i] = particles[particles.length - 1];
        particles.pop();
        continue;
      }
      p.vx *= slow;
      p.vy = p.vy * slow + GRAVITY * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const remaining = 1 - p.age / p.life;
      const heat = remaining > 0.85 ? 0 : remaining > 0.35 ? 1 : 2;
      const size = p.size * (0.5 + remaining * 0.5);
      glow(sprites[heat], p, size, remaining);
      if (!p.streak) continue;
      for (const back of [0.014, 0.028]) {
        const behind = { x: p.x - p.vx * back, y: p.y - p.vy * back };
        glow(sprites[heat], behind, size * 0.8, remaining * 0.5);
      }
    }
  };

  const startCast = ({ kind, points }: Spell, now: number) => {
    const { clientWidth: width, clientHeight: height } = canvas;
    const outline = points.map((p) => pointToPixel(p, width, height));
    const center = {
      x: outline.reduce((sum, p) => sum + p.x, 0) / outline.length,
      y: outline.reduce((sum, p) => sum + p.y, 0) / outline.length,
    };
    const radius = Math.max(...outline.map((p) => Math.hypot(p.x - center.x, p.y - center.y)));

    let bolts: Point[][] = [];
    if (kind === "circle") particles.push(...firework(center, Math.max(radius * 1.5, width * 0.15)));
    if (kind === "triangle") particles.push(...star(center, Math.max(radius * 1.8, width * 0.18)));
    if (kind === "zigzag") {
      const sky = { x: center.x + (Math.random() - 0.5) * width * 0.2, y: -20 };
      // วาดไว้สูงแค่ไหน ฟ้าก็ผ่าลงมาเกือบถึงขอบล่าง
      const ground = { x: center.x, y: Math.max(height * 0.76, ...outline.map((p) => p.y)) };
      bolts = lightning(sky, ground);
      particles.push(...sparks(ground, width * 0.12));
    }
    casts.push({ kind, outline, center, at: now, bolts });
  };

  const strokeGlow = (path: Path2D, width: number, alpha: number) => {
    for (const [rgb, spread, strength] of [
      [HEAT[2], 5, 0.22],
      [HEAT[1], 2.2, 0.5],
      [HEAT[0], 0.7, 1],
    ] as const) {
      ctx.globalAlpha = alpha * strength;
      ctx.strokeStyle = `rgb(${rgb})`;
      ctx.lineWidth = width * spread;
      ctx.stroke(path);
    }
  };

  const straight = (points: Point[]) => {
    const path = new Path2D();
    for (const { x, y } of points) path.lineTo(x, y);
    return path;
  };

  /** โค้งผ่านกึ่งกลางของจุดที่ติดกัน เส้นที่วาดด้วยมือจึงไม่เห็นเป็นเหลี่ยม */
  const smooth = (points: Point[], closed: boolean) => {
    const path = new Path2D();
    const list = closed ? [...points, points[0], points[1]] : points;
    if (!closed) path.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < list.length; i++) {
      const [a, b] = [list[i - 1], list[i]];
      const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (closed && i === 1) path.moveTo(middle.x, middle.y);
      else path.quadraticCurveTo(a.x, a.y, middle.x, middle.y);
    }
    return path;
  };

  /** เส้นที่วาดสว่างวาบให้รู้ว่าจับรูปได้ ตามด้วยแสงวาบเฉพาะจุด ไม่กะพริบทั้งจอ */
  const drawCasts = (now: number) => {
    casts = casts.filter((cast) => now - cast.at < CAST_MS);
    ctx.lineCap = ctx.lineJoin = "round";
    for (const { kind, outline, center, at, bolts } of casts) {
      const fade = (1 - (now - at) / CAST_MS) ** 2;
      strokeGlow(smooth(outline, kind !== "zigzag"), 5, fade);
      if (bolts.length === 0) {
        glow(sprites[1], center, 220, fade * 0.6);
        continue;
      }
      const [main, ...branches] = bolts;
      strokeGlow(straight(main), 6, fade);
      for (const branch of branches) strokeGlow(straight(branch), 2.5, fade * 0.8);
      glow(sprites[1], main[main.length - 1], 340, fade * 0.7);
    }
  };

  /** แถบแสงต่อจากหัวไม้ เรียวลงตามอายุ วาดเป็นรูปปิดรูปเดียวจึงไม่เห็นรอยต่อ */
  const drawRibbon = (now: number) => {
    if (trail.length < 3) return;
    const left: Point[] = [];
    const right: Point[] = [];
    for (let i = 0; i < trail.length; i++) {
      const before = trail[Math.max(0, i - 1)];
      const after = trail[Math.min(trail.length - 1, i + 1)];
      const length = Math.hypot(after.x - before.x, after.y - before.y);
      if (length < 0.01) continue;
      const half = 5 * (1 - (now - trail[i].at) / TRAIL_MS);
      const nx = (-(after.y - before.y) / length) * half;
      const ny = ((after.x - before.x) / length) * half;
      left.push({ x: trail[i].x + nx, y: trail[i].y + ny });
      right.unshift({ x: trail[i].x - nx, y: trail[i].y - ny });
    }
    ctx.globalAlpha = 0.6 * brightness;
    ctx.fillStyle = `rgb(${HEAT[1]})`;
    ctx.beginPath();
    for (const { x, y } of [...left, ...right]) ctx.lineTo(x, y);
    ctx.fill();
  };

  const frame = (now: number) => {
    // แท็บที่ถูกพักไว้จะกลับมาพร้อม dt ก้อนใหญ่ จำกัดไว้ไม่ให้อนุภาคพุ่ง
    const dt = Math.min(Math.max((now - last) / 1000, 0.001), 0.05);
    last = now;

    const point = readPoint(now);
    const target = point && pointToPixel(point, canvas.clientWidth, canvas.clientHeight);
    brightness += ((target ? 1 : 0) - brightness) * (1 - Math.exp(-dt * 8));

    if (target) {
      // เพิ่งกลับมาหลังจากหายไป ให้ติดที่ตำแหน่งใหม่เลย ไม่ลากเส้นข้ามจอ
      if (!head || brightness < 0.15) {
        head = target;
        trail = [];
      }
      emit(head, target, dt);
      head = target;
      trail.push({ ...target, at: now });
    }
    trail = trail.filter((p) => now - p.at < TRAIL_MS);

    const spell = readSpell?.(now, point);
    if (spell) startCast(spell, now);

    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
    // บวกสีเข้าด้วยกัน จุดที่แสงซ้อนกันจึงสว่างขึ้นเหมือนแสงจริง
    ctx.globalCompositeOperation = "lighter";
    drawParticles(dt);
    drawCasts(now);
    drawRibbon(now);
    if (head && brightness > 0.01) {
      const flicker = 1 + Math.sin(now / 90) * 0.04;
      glow(sprites[2], head, 110 * flicker, 0.3 * brightness);
      glow(sprites[1], head, 42 * flicker, 0.8 * brightness);
      glow(sprites[0], head, 16 * flicker, brightness);
    }
    frameId = requestAnimationFrame(frame);
  };
  frameId = requestAnimationFrame(frame);

  return () => {
    cancelAnimationFrame(frameId);
    observer.disconnect();
  };
}
