import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // ให้มือถือเปิด dev server ผ่าน tunnel https ได้
  allowedDevOrigins: ["*.trycloudflare.com", "*.ngrok-free.app"],
};

export default nextConfig;
