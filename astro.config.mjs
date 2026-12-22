// @ts-check
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import svelte from '@astrojs/svelte';
import sitemap from '@astrojs/sitemap';
import { plainTextFiles } from './src/integrations/plain-text';

// https://astro.build/config
export default defineConfig({
  site: 'https://agenticlab.sunilprakash.com',
  base: '/',
  trailingSlash: 'always',
  build: {
    format: 'directory',
  },
  markdown: {
    shikiConfig: {
      theme: 'github-light',
      transformers: [{
        name: 'darker orange', // the theme's own is too pale to read on white
        span: (node) => { if (typeof node.properties.style === 'string') node.properties.style = node.properties.style.replace(/#e36209/i, '#A34400'); },
      }],
    },
  },
  integrations: [
    mdx(),
    svelte(),
    sitemap({ filter: (page) => !page.endsWith('/bench/') }), // hidden, see src/pages/bench
    plainTextFiles(), // after the sitemap, which it adds dates to
  ],
  vite: {
    build: {
      rollupOptions: {
        external: ['/pagefind/pagefind.js'],
      },
    },
  },
  redirects: {
    '/proof/baseline-eval-report': '/evidence/baseline-eval-report/',
    '/proof/workflow-vs-agent-comparison': '/evidence/workflow-vs-agent-comparison/',
    '/proof/trace-example': '/evidence/trace-example/',
    '/proof/failure-cases': '/evidence/failure-cases/',
    '/principles/': '/manifesto/',
    '/patterns/agent-loop/': '/patterns/',
    '/patterns/cold-start-mitigation/': '/patterns/',
    '/patterns/eval-loop/': '/patterns/#failure-buckets',
    '/patterns/hub-and-spoke/': '/patterns/#orchestrator-workers',
    '/patterns/tool-registry/': '/patterns/#tool-agent-registry',
    '/patterns/trace-the-truth/': '/patterns/#split-the-log',
  },
});
