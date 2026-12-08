export default {
  darkMode: ['class'],
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: 'hsl(var(--primary))',
        brand: { 500: '#6d28d9', 600: '#5b21b6' },
        // Redefined: the blue 500 classes are this colour, not Tailwind's.
        blue: { 500: '#8a7a3c' },
      },
    },
  },
};
