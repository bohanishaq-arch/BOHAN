/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        navy: { DEFAULT: '#0B1F3A', 900: '#081629', 800: '#0F2A4D', 700: '#16365F' },
        royal: { DEFAULT: '#1D5BD6', 600: '#1A4FB8', 50: '#EEF4FF' },
        orange: { DEFAULT: '#F26B1D', 600: '#D9561A', 50: '#FFF4EC' },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
