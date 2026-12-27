import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'

// https://vite.dev/config/
export default defineConfig(({mode}) => ({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  server: {
    allowedHosts: ['10.10.10.8.nip.io'],
    proxy: mode === 'mobile-preview' ? undefined : {
      ...(mode === 'development' ? {'/__workshop_phone/approve': {target: 'http://127.0.0.1:5481', changeOrigin: true}} : {}),
      '/api': {
        target: 'https://localhost:7116',
        changeOrigin: true,
        secure: false,
      },
      '/hubs': {
        target: 'https://localhost:7116',
        changeOrigin: true,
        secure: false,
        ws: true,
      },
    },
  },
}))
