import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// App de PDV independente — porta própria (5174), separado do CRM (5173).
export default defineConfig({
  plugins: [react()],
  server: { port: 5174 },
});
