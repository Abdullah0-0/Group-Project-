export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'] },
      colors: {
        brand: { 950: '#082f2e', 900: '#0b3b3a', 800: '#0f4c4a', 700: '#10605a', 600: '#0e7c66', 500: '#12a383', 400: '#22d3b0', 100: '#d7f5ec', 50: '#eefaf6' },
        ink: '#0f2a43',
      },
    },
  },
  plugins: [],
};
