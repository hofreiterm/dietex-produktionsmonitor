import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
export default defineConfig({
  plugins:[react()],
  build:{
    target:"chrome64",
    rollupOptions:{input:{main:resolve(process.cwd(),"index.html"),pflegehilfe:resolve(process.cwd(),"pflegehilfe/index.html")}}
  },
});
