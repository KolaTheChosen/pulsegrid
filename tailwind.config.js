/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        void: '#06080E',
        surface: '#0D121C',
        panel: 'rgba(16, 23, 36, 0.72)',
        hairline: 'rgba(140, 180, 220, 0.12)',
        signal: '#3DE2FF',
        nominal: '#A6FF6B',
        warm: '#FFB84D',
        critical: '#FF5C7A',
        muted: '#73849C',
        ink: '#E6F1FF',
      },
      fontFamily: {
        display: ['"Space Grotesk"', 'Segoe UI', 'system-ui', 'sans-serif'],
        body: ['Inter', 'Segoe UI', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', '"Cascadia Code"', 'Consolas', 'monospace'],
      },
      boxShadow: {
        glow: '0 0 24px rgba(61, 226, 255, 0.18)',
        'glow-sm': '0 0 12px rgba(61, 226, 255, 0.25)',
        panel: '0 24px 64px rgba(0, 0, 0, 0.55)',
      },
      keyframes: {
        scanline: {
          '0%': { transform: 'translateY(-100%)', opacity: '0' },
          '20%': { opacity: '0.55' },
          '80%': { opacity: '0.55' },
          '100%': { transform: 'translateY(100vh)', opacity: '0' },
        },
        breathe: {
          '0%, 100%': { opacity: '0.55', transform: 'scale(1)' },
          '50%': { opacity: '0.9', transform: 'scale(1.04)' },
        },
        ticker: {
          '0%': { transform: 'translateX(0)' },
          '100%': { transform: 'translateX(-50%)' },
        },
      },
      animation: {
        scanline: 'scanline 9s linear infinite',
        breathe: 'breathe 5s ease-in-out infinite',
        ticker: 'ticker 28s linear infinite',
      },
    },
  },
  plugins: [],
};
