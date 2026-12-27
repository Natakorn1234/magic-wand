import { Home } from "@/components/Home";
import { isSupabaseConfigured } from "@/lib/realtime";

export default function HomePage() {
  return <Home configured={isSupabaseConfigured} />;
}
