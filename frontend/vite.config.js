import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  server: {
    allowedHosts: ["terminal.local"],
    proxy: {
      "/api/jobs-uploads": {
        target: "http://127.0.0.1:5001",
        changeOrigin: true,
        rewrite: (path) => "/codovate-dev/asia-south1/jobsUploads" + path,
      },
    },
  },
  test: { environment: "jsdom", setupFiles: "./src/testSetup.js" },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("@firebase/firestore")) return "firebase-database";
          if (id.includes("@firebase/auth")) return "firebase-auth";
          if (id.includes("@firebase/storage")) return "firebase-storage";
        },
      },
    },
  },
});
