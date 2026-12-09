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
    name: 'scolo1988.github.io',
    description: 'This site. Astro, deployed to GitHub Pages with GitHub Actions.',
    href: 'https://github.com/scolo1988/scolo1988.github.io',
    tags: ['Astro', 'GitHub Actions'],
  },
];
