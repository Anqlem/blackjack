import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  test: {
    // Unit tests live next to the code; e2e/ is run by Playwright
    include: ['src/**/*.test.ts'],
  },
})
