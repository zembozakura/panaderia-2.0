import { defineConfig } from 'vite'

export default defineConfig({
  server: {
    port: 5173,
    open: false,
    proxy: {
      // Dev: para probar con backend local sin cambiar código
      '/api': 'http://localhost:4000'
    }
  },
  build: {
    outDir: 'dist'
  }
})
