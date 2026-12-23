import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
// Two outputs from one codebase: dist/ (static folder, relative paths) and dist-single/ (one double-clickable HTML).
export default defineConfig(({ mode }) => {
  const single = mode === 'single';
  return {
    base: './',
    plugins: single ? [viteSingleFile()] : [],
    assetsInclude: ['**/*.glb'],
    build: { target: 'es2022', outDir: single ? 'dist-single' : 'dist', assetsInlineLimit: single ? 100_000_000 : 2048, chunkSizeWarningLimit: 4000 },
  };
});
