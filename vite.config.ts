import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  // Chemins relatifs : le site marche sous https://<compte>.github.io/SystemDesign/ (HashRouter).
  base: './',
  plugins: [react(), tailwindcss()],
})
