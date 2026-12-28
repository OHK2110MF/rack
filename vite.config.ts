import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Relative base: the site works under any repo name.
export default defineConfig({ base: './', plugins: [react()] })
