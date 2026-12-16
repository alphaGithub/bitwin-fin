import preset from '@bitwin/ui/tokens/tailwind-preset'

/** @type {import('tailwindcss').Config} */
export default {
  presets: [preset],
  content: [
    './index.html',
    './src/**/*.{ts,tsx}',
    './node_modules/@bitwin/ui/dist/**/*.{js,mjs}', // required, or library classes get purged
  ],
}
