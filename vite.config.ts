import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    base: '/Tactical-Ballistics/',
    plugins: [
      react(),
      tailwindcss(),
      // 自動將編譯後的 "/src/assets/" 路徑修正為 "/Tactical-Ballistics/src/assets/"
      {
        name: 'fix-github-pages-asset-paths',
        apply: 'build',
        generateBundle(_options, bundle) {
          for (const fileName of Object.keys(bundle)) {
            const chunk = bundle[fileName];
            if (chunk.type === 'chunk') {
              chunk.code = chunk.code
                .replaceAll('"/src/assets/', '"/Tactical-Ballistics/src/assets/')
                .replaceAll("'/src/assets/", "'/Tactical-Ballistics/src/assets/")
                .replaceAll('`/src/assets/', '`/Tactical-Ballistics/src/assets/');
            } else if (chunk.type === 'asset' && typeof chunk.source === 'string') {
              chunk.source = chunk.source.replaceAll('/src/assets/', '/Tactical-Ballistics/src/assets/');
            }
          }
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
