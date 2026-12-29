export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        serif: ['"Source Serif 4"', 'Georgia', 'serif'],
      },
      colors: {
        // University of Peshawar royal navy ramp (derived from official crest)
        brand: {
          950: '#0c1330',
          900: '#121c48',
          800: '#182661',
          700: '#1f3078',
          600: '#293f96',
          500: '#3b55b8',
          400: '#7c96e6',
          200: '#c7d3f4',
          100: '#e6ebfa',
          50: '#f4f6fb',
        },
        // Warm sandstone / brick accent (derived from UoP main gate architecture)
        accent: {
          700: '#8d4e2a',
          600: '#a85f34',
          500: '#c9813d',
          400: '#df9d58',
          100: '#faeee1',
          50: '#fdf8f2',
        },
        ink: '#121a33',
      },
    },
  },
  plugins: [],
};
