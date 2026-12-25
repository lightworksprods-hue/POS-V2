import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Keep all source and optimized dependencies on the same React instance.
  // This prevents refresh/HMR from producing an invalid-hook-call crash.
  resolve: {
    dedupe: ['react', 'react-dom'],
  },
})
