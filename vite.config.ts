import { fileURLToPath, URL } from "node:url";

import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import vueDevTools from "vite-plugin-vue-devtools";

// https://vite.dev/config/
export default defineConfig({
  build: {
    assetsInlineLimit:0,
    assetsDir:"/src/views/assets",
    rollupOptions: {
      input:{
        index:"./index.html",
        setting:"./setting.html"
      },
      output: {
        manualChunks(id) {
          //将模块分包，以减小代码包大小
          if (id.includes("node_modules")) {
            return "modules";
          }
        },
        entryFileNames: "js/[name]-[hash].js",
        chunkFileNames: "js/[name]-[hash].js",
        assetFileNames(chunkInfo) {
          const name = chunkInfo.name;
          if (name?.endsWith(".css")) {
            return "css/[name]-[hash].css";
          }
          const imgSuffix = [
            ".jpg",
            ".jpeg",
            ".png",
            ".gif",
            ".svg",
            ".webp",
            ".ico",
          ];
          if (imgSuffix.some((suffix) => name?.endsWith(suffix))) {
            return "img/[name]-[hash].[ext]";
          }
          return "asset/[name]-[hash].[ext]";
        },
      },
    },
  },
  base: "./",
  plugins: [
    vue(), 
    vueDevTools()
  ],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    host: "0.0.0.0",
  },
});
