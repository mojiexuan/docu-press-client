import { fileURLToPath, URL } from 'node:url';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';
import { editableSelector } from './scripts/editor-theme';

export default defineConfig({
  plugins: [vue()],
  css: {
    postcss: {
      plugins: [{
        postcssPlugin: 'docupress-editor-theme',
        Once(root) {
          root.walkRules(rule => {
            const alias = editableSelector(rule.selector);
            if (alias) rule.selectors = [...rule.selectors, alias];
          });
        },
      }],
    },
  },
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    host: '127.0.0.1',
    port: 1420,
    strictPort: true,
    watch: { ignored: ['**/src-tauri/**'] },
  },
  build: {
    rolldownOptions: {
      input: { main: 'index.html', settings: 'settings.html' },
    },
  },
  clearScreen: false,
});
