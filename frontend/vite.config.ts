import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // '/' for local dev; the GitHub Pages workflow sets VITE_BASE=/<repo-name>/ because a
  // project site is served from a sub-path, not the domain root.
  base: process.env.VITE_BASE || '/',
})
