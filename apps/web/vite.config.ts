import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: { "/api": { target: "http://127.0.0.1:4310", ws: true } },
    fs: {
      deny: [
        "**/.env",
        "**/.env.*",
        "**/.croft/**",
        "**/.local/**",
        "**/.qwen/**",
        "**/.copilot/**",
        "**/.codex/**",
        "**/auth.json",
        "**/oauth_creds.json",
        "**/account-id",
        "**/*.enc.tmp",
        "**/*.key",
        "**/*.enc",
        "**/*.sqlite*",
        "**/.git/**",
      ],
    },
  },
});
