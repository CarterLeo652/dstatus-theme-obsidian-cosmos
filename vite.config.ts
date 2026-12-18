import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { dstatusThemePlugin } from "dstatus/theme-vite";

export default defineConfig({
  base: "./",
  plugins: [react(), dstatusThemePlugin()],
  build: {
    rollupOptions: {
      output: { manualChunks: { react: ["react", "react-dom", "react-dom/client"] } },
    },
  },
  server: { host: "127.0.0.1", port: 5173 },
});
