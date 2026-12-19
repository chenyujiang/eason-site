import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // three.js lives in its own lazy chunk (~135 kB gzip) loaded after first paint.
  build: { chunkSizeWarningLimit: 600 },
})
