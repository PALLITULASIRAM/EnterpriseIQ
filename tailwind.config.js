/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eef7f4',
          100: '#d7ece4',
          200: '#b0d9cb',
          300: '#7dbfab',
          400: '#4a9e87',
          500: '#2f8270',
          600: '#1f6a5c',
          700: '#1b544b',
          800: '#17423c',
          900: '#122f2b',
          950: '#0a1f1c',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        serif: ['Source Serif 4', 'Georgia', 'serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
    },
  },
  plugins: [],
};
