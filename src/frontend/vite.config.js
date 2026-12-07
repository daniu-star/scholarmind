import { defineConfig } from 'vite';

const API_TARGET = process.env.VITE_API_TARGET || 'http://127.0.0.1:8020';
const WS_TARGET = API_TARGET.replace(/^http/, 'ws');

export default defineConfig({
  root: '.',
  // 后端端口可用 VITE_API_TARGET 覆盖（本地有时跑在 8021 等备用端口）。
  // vite preview 用的是 preview.proxy，不是 server.proxy。
  // 只配 server.proxy 的话 `npm run preview` 打开后每个 /api 请求都会 404。
  preview: {
    port: 4173,
    proxy: {
      '/api': { target: API_TARGET, changeOrigin: true },
      '/ws': { target: WS_TARGET, ws: true },
    },
  },
  build: {
    outDir: '../../dist',
    emptyOutDir: true,
    minify: 'terser',
    cssMinify: true,
  },
  server: {
    port: 5173,
    // 后端实际监听 8020（`uvicorn src.backend.app:create_app --factory --port 8020`）。
    // 之前写的是 8000，本地 dev 下所有 /api 请求都会落到没人监听的端口。
    proxy: {
      '/api': {
        target: API_TARGET,
        changeOrigin: true,
      },
      '/ws': {
        target: WS_TARGET,
        ws: true,
      },
    },
  },
});