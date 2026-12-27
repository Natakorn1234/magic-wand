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
const press = (type: string) => act(() => ring().dispatchEvent(new Event(type, { bubbles: true })));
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

it("บอกจอคอมทีละขั้น และบอกซ้ำเมื่อจอคอมเพิ่งเข้าห้อง", async () => {
  expect(sent("phone")).toEqual([{ step: "joined" }, { step: "aiming" }]);
  await act(() => handlers.onMessage("screen"));
  expect(sent("phone").at(-1)).toEqual({ step: "aiming" });
  expect(sent("phone")).toHaveLength(3);
});

it("เริ่มส่ง 20 ครั้ง/วินาทีหลังตั้งศูนย์เท่านั้น", async () => {
  await tick(1000);
  expect(sent("tilt")).toHaveLength(0);
  await press("pointerdown");
  await press("pointerup");
  await tick(1000);
  expect(sent("tilt")).toHaveLength(20);
});

it("ตั้งศูนย์ใหม่แล้วยังเป็นไม้อันเดิม และบอกจอคอมให้แสดงเป้าระหว่างกดค้าง", async () => {
  await press("pointerdown");
  await press("pointerup");
  await tilt(30);
  await tick(100);
  const before = sent("tilt").at(-1);
  expect(before).toMatchObject({ yaw: 10, aim: false });

  await press("pointerdown");
  await tick(100);
  expect(sent("tilt").at(-1)).toMatchObject({ yaw: 10, aim: true });

  await press("pointerup");
  await tick(100);
  expect(sent("tilt").at(-1)).toMatchObject({ id: before.id, yaw: 0, aim: false });
});
