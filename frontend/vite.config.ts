import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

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
      '/api': 'http://127.0.0.1:5000',
      '/assets': 'http://127.0.0.1:5000',
      '/manifest.webmanifest': 'http://127.0.0.1:5000',
    },
  },
  test: {
    environment: 'jsdom',
    restoreMocks: true,
  },
})
