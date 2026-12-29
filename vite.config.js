import { defineConfig } from 'vite';
import { readdir, readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';

const pkg = JSON.parse(await readFile(new URL('./package.json', import.meta.url), 'utf8'));

// Removes duplicate ort-wasm emitted by Rollup into dist/assets/ because
// the app loads the canonical copy from /ort/ort-wasm-simd-threaded.asyncify.wasm
function dedupeOrtWasmPlugin() {
  return {
    name: 'dedupe-ort-wasm',
    async closeBundle() {
      const assetsDir = join(process.cwd(), 'dist', 'assets');
      try {
        const files = await readdir(assetsDir);
        for (const f of files) {
          if (f.startsWith('ort-wasm-') && f.endsWith('.wasm')) {
            await unlink(join(assetsDir, f));
          }
        }
      } catch {
        // Ignore if assetsDir doesn't exist
      }
    },
  };
}

export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  server: { port: 5173, strictPort: true },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 650,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/@supabase')) return 'vendor-supabase';
          if (id.includes('node_modules/mp4-muxer')) return 'vendor-muxer';
          if (id.includes('node_modules/onnxruntime-web')) return 'vendor-onnx';
        },
      },
    },
  },
  optimizeDeps: {
    exclude: ['onnxruntime-web'],
  },
  plugins: [dedupeOrtWasmPlugin()],
});
