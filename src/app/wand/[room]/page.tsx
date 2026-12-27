import { notFound } from "next/navigation";
import { WandController } from "@/components/WandController";
import { isRoomCode } from "@/lib/room";

export default async function WandPage({ params }: PageProps<"/wand/[room]">) {
  const { room } = await params;
  if (!isRoomCode(room)) notFound();
  return <WandController room={room} />;
}
