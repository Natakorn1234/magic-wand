// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WandController } from "@/components/WandController";

const { send, handlers } = vi.hoisted(() => ({
  send: vi.fn(),
  handlers: {} as { onStatus: (status: string) => void; onMessage: (event: string) => void },
}));

vi.mock("@/lib/realtime", () => ({
  joinRoom: (_room: string, given: typeof handlers) => {
    Object.assign(handlers, given);
    return { send, leave: () => {} };
  },
}));
vi.mock("@/lib/sensor", () => ({ requestSensorAccess: async () => "granted" }));

let root: Root;
const ring = () => document.querySelector<HTMLButtonElement>(".ring")!;
const tick = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const sent = (event: string) => send.mock.calls.filter(([name]) => name === event).map(([, payload]) => payload);
const tilt = (alpha: number) =>
  act(() => {
    window.dispatchEvent(Object.assign(new Event("deviceorientation"), { alpha, beta: 0, gamma: 0 }));
  });

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  send.mockClear();
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(() => root.render(<WandController room="AAAA2222" />));
  await act(() => handlers.onStatus("connected"));
  await act(async () => ring().click());
  await tilt(40);
});

afterEach(async () => {
  await act(() => root.unmount());
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("บอกจอคอมว่ามาแล้ว และบอกซ้ำเมื่อจอคอมเพิ่งเข้าห้อง", async () => {
  expect(sent("phone")).toHaveLength(1);
  await act(() => handlers.onMessage("screen"));
  expect(sent("phone")).toHaveLength(2);
});

it("ตั้งกลางจอให้เองโดยไม่ต้องแตะ แล้วส่ง 20 ครั้ง/วินาที", async () => {
  await tick(500);
  expect(sent("tilt")).toHaveLength(0);
  await tick(1000);
  expect(sent("tilt")).toHaveLength(20);
  expect(sent("tilt").at(-1)).toMatchObject({ yaw: 0, pitch: 0 });
});

it("แตะแล้วแสงกลับกลางจอ โดยยังเป็นไม้อันเดิม", async () => {
  await tick(500);
  await tilt(30);
  await tick(100);
  const before = sent("tilt").at(-1);
  expect(before).toMatchObject({ yaw: 10 });

  await act(() => ring().click());
  await tick(100);
  expect(sent("tilt").at(-1)).toMatchObject({ id: before.id, yaw: 0 });
});
