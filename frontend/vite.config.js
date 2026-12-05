import { fileURLToPath } from 'node:url'
import { env } from 'node:process'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const proxy = { '/api': `http://127.0.0.1:${env.PORT || 8000}` }

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy,
    fs: { allow: [
      fileURLToPath(new URL('.', import.meta.url)),
      fileURLToPath(new URL('../shared/', import.meta.url)),
    ] },
  },
  preview: { proxy },
})
