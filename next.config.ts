import os from "node:os";
import type { NextConfig } from "next";

function getAllowedDevOrigins(): string[] {
  const hosts = new Set<string>([
    "localhost",
    "127.0.0.1",
    "192.168.*.*",
    "10.*.*.*",
    "172.*.*.*",
  ]);

  for (const entries of Object.values(os.networkInterfaces())) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family === "IPv4" && entry.address) {
        hosts.add(entry.address);
      }
    }
  }

  const envHosts = process.env.BETTER_AUTH_ALLOWED_HOSTS || "";
  for (const raw of envHosts.split(",")) {
    const cleaned = raw.trim().replace(/^https?:\/\//, "").split(":")[0];
    if (cleaned) hosts.add(cleaned);
  }

  return Array.from(hosts);
}

const nextConfig: NextConfig = {
  allowedDevOrigins: getAllowedDevOrigins(),
  serverExternalPackages: [
    "@node-rs/argon2",
    "pg",
    "nodemailer",
    "imapflow",
    "mailparser",
  ],
};

export default nextConfig;
