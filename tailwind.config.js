/** Tailwind config for the landing page (index.html). Build with: npm run site:css */
module.exports = {
  content: ['./index.html'],
  theme: {
    extend: {
      colors: { ink: '#19324a', muted: '#5f778c', line: '#dbe7f1', sky: '#f3f8fc', accent: '#1f8ee0', accent2: '#4cb6f5', deep: '#156ab0' },
      fontFamily: { display: ['Fredoka', 'Segoe UI', 'system-ui', 'sans-serif'], body: ['Nunito', 'Segoe UI', 'system-ui', 'sans-serif'] },
      boxShadow: { card: '0 1px 2px rgba(20,60,100,.05), 0 12px 32px -12px rgba(20,60,100,.18)', btn: '0 4px 0 #156ab0' },
    },
  },
};
