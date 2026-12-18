import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  base: "./", // relative paths, so the built app works from any folder
  // In live mode the browser talks to the Python server (make live) through this proxy
  server: { port: 5173, proxy: { "/ws": { target: "ws://localhost:8000", ws: true } } },
});
