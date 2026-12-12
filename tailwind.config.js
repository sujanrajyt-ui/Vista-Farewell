/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        midnight: '#111522',
        burgundy: '#8B2332',
        champagne: '#C9A66B',
        ivory: '#F3EBDD',
        rosewood: '#7B4249',
        charcoal: '#202027',
        ink: '#2a1d1a',
      },
      fontFamily: {
        display: ['"Playfair Display"', 'Georgia', 'serif'],
        serif: ['"Cormorant Garamond"', 'Georgia', 'serif'],
        sans: ['"DM Sans"', 'system-ui', 'sans-serif'],
        hand: ['Caveat', 'cursive'],
        script: ['"Pinyon Script"', 'cursive'],
        caps: ['Cinzel', '"Trajan Pro"', 'Georgia', 'serif'],
      },
      letterSpacing: { couture: '0.32em' },
    },
  },
  plugins: [],
};
