/**
 * เซิร์ฟเวอร์ Supabase Realtime จำลอง รองรับเฉพาะ Broadcast บน public channel
 * ใช้ในเทสต์ และใช้ลองเว็บในเครื่องก่อนมีโปรเจกต์ Supabase: npm run mock
 */
import { pathToFileURL } from "node:url";
import { WebSocketServer } from "ws";

const PUSH = 3; // client -> server
const BROADCAST = 4; // server -> client

/** แกะเฟรมไบนารีที่ supabase-js ส่ง (protocol 2.0.0) */
function decodePush(buffer) {
  const [kind, joinRefSize, refSize, topicSize, eventSize, metaSize, encoding] = buffer;
  if (kind !== PUSH) return null;
  let offset = 7 + joinRefSize + refSize;
  const topic = buffer.subarray(offset, (offset += topicSize));
  const event = buffer.subarray(offset, (offset += eventSize));
  return { topic, event, encoding, body: buffer.subarray(offset + metaSize) };
}

const encodeBroadcast = ({ topic, event, encoding, body }) =>
  Buffer.concat([Buffer.from([BROADCAST, topic.length, event.length, 0, encoding]), topic, event, body]);

export function startMockRealtime(port = 0) {
  const server = new WebSocketServer({ port });
  const topics = new Map(); // socket -> Set<topic>
  const log = []; // ทุกข้อความ broadcast พร้อมเวลาที่ได้รับ

  server.on("connection", (socket) => {
    topics.set(socket, new Set());
    socket.on("close", () => topics.delete(socket));

    socket.on("message", (data, isBinary) => {
      if (isBinary) {
        const push = decodePush(data);
        if (!push) return;
        const topic = push.topic.toString();
        if (!topics.get(socket).has(topic)) return;
        log.push({ at: performance.now(), topic, event: push.event.toString(), payload: JSON.parse(push.body) });
        for (const [other, joined] of topics) {
          if (other !== socket && joined.has(topic)) other.send(encodeBroadcast(push));
        }
        return;
      }

      const [joinRef, ref, topic, event] = JSON.parse(data);
      if (event === "phx_join") topics.get(socket).add(topic);
      if (event === "phx_leave") topics.get(socket).delete(topic);
      if (["phx_join", "phx_leave", "heartbeat"].includes(event)) {
        const response = event === "phx_join" ? { postgres_changes: [] } : {};
        socket.send(JSON.stringify([joinRef, ref, topic, "phx_reply", { status: "ok", response }]));
      }
    });
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.once("listening", () =>
      resolve({
        url: `http://localhost:${server.address().port}`,
        log,
        /** จำนวนคนที่อยู่ในห้องตอนนี้ */
        joined: (topic) => [...topics.values()].filter((set) => set.has(topic)).length,
        dropAll: () => topics.forEach((_, socket) => socket.terminate()),
        close: () => {
          topics.forEach((_, socket) => socket.terminate());
          return new Promise((done) => server.close(done));
        },
      }),
    );
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const mock = await startMockRealtime(54321);
  console.log(`Realtime จำลองพร้อมใช้ที่ ${mock.url}`);
  setInterval(() => {
    const recent = mock.log.filter((m) => m.event === "tilt" && performance.now() - m.at < 1000);
    if (recent.length) console.log(`tilt ${recent.length} ครั้ง/วินาที`, recent.at(-1).payload);
    mock.log.length = 0;
  }, 1000);
}
