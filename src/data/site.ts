// Everything on the homepage comes from this file — edit here, push, and the site redeploys.

export const site = {
  name: 'scolo1988',
  tagline: 'Software engineer',
  bio: [
    'I build mobile apps and the backend services behind them — React Native on the front, TypeScript services, queues and data pipelines underneath.',
    'I care about shipping small, observable changes and keeping systems boring in the best way.',
  ],
  links: [{ label: 'GitHub', href: 'https://github.com/scolo1988' }],
};

export type Project = {
  name: string;
  description: string;
  href: string;
  tags?: string[];
};

export const projects: Project[] = [
  {
    name: 'Photo Dot Art',
    description:
      'Turn a photo into dot art: a black-and-white halftone or a numbered 4–32 color dot-painting template, exported as PNG, SVG or a tiled actual-size PDF. Runs entirely in your browser.',
    href: '/scottzdotz/',
    tags: ['React', 'TypeScript', 'Mantine', 'Web Worker'],
  },
  {
    name: 'scolo1988.github.io',
    description: 'This site. Astro, deployed to GitHub Pages with GitHub Actions.',
    href: 'https://github.com/scolo1988/scolo1988.github.io',
    tags: ['Astro', 'GitHub Actions'],
  },
];
