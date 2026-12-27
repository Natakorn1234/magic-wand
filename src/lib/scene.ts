import { pointToPixel, type Point } from "./wand-math";

interface Particle extends Point {
  vx: number;
  vy: number;
  size: number;
  age: number;
  life: number;
}

const MAX_PARTICLES = 1200;
const TRAIL_MS = 260;
const GRAVITY = 70;
const DRAG = 1.6;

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

/** เริ่มวาด และคืนฟังก์ชันสำหรับหยุด readPoint คืน null เมื่อไม่มีไม้ */
export function startScene(
  canvas: HTMLCanvasElement,
  readPoint: (now: number) => Point | null,
): () => void {
  const ctx = canvas.getContext("2d")!;
  const sprites = HEAT.map(glowSprite);
  const particles: Particle[] = [];
  let trail: (Point & { at: number })[] = [];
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
      glow(sprites[heat], p, p.size * (0.5 + remaining * 0.5), remaining);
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

    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
    // บวกสีเข้าด้วยกัน จุดที่แสงซ้อนกันจึงสว่างขึ้นเหมือนแสงจริง
    ctx.globalCompositeOperation = "lighter";
    drawParticles(dt);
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
