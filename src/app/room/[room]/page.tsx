import { notFound } from "next/navigation";
import { RoomScreen } from "@/components/RoomScreen";
import { isRoomCode } from "@/lib/room";

export default async function RoomPage({ params }: PageProps<"/room/[room]">) {
  const { room } = await params;
  if (!isRoomCode(room)) notFound();
  return <RoomScreen room={room} />;
}
