export default {
  darkMode: ['class'],
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: 'hsl(var(--primary))',
        brand: { 500: '#6d28d9', 600: '#5b21b6' },
      },
    },
  },
};
