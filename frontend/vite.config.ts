import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

const flaskTarget = 'http://127.0.0.1:5000'

export default defineConfig({
  plugins: [react()],
  base: '/react/',
  build: {
    outDir: '../static/react',
    emptyOutDir: true,
    sourcemap: false,
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: flaskTarget,
        changeOrigin: true,
        // Flask keeps strict same-origin checks in every environment.
        // Only Vite's local proxy translates the browser's dev origin.
        headers: { Origin: flaskTarget },
      },
      '/assets': flaskTarget,
      '/manifest.webmanifest': flaskTarget,
    },
  },
  test: {
    environment: 'jsdom',
    restoreMocks: true,
  },
})
