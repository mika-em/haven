import type { Config } from 'tailwindcss'

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        cream:  '#FDF0F0',
        blush:  '#EEC8C8',
        rose:   '#C47880',
        mauve:  '#8A5868',
        plum:   '#3D2830',
        sage:   '#A8BBA0',
        'sage-d': '#7A9870',
        periwinkle: '#A8B8D0',
        gold:   '#C8A870',
        soft:   '#9A7080',
      },
      fontFamily: {
        display: ['Cormorant Garamond', 'serif'],
        sans:    ['DM Sans', 'sans-serif'],
      },
    },
  },
  plugins: [],
}

export default config
