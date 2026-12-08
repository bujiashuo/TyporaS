import { defineConfig } from 'vite';
export default defineConfig({
  base: './',
  plugins: [{
    name: 'markdown-assets-esm',
    transform(code, id) {
      if (!id.replace(/\\/g, '/').endsWith('/markdown-assets.cjs')) return;
      return code.replace('module.exports = { replaceImageUrls };', 'export { replaceImageUrls };\nexport default { replaceImageUrls };');
    },
  }],
  // Mermaid loads each diagram with its own import. Prebundling rewrites those
  // files into a cache that goes stale and then every chart fails to fetch.
  // dayjs is CommonJS; leave it prebundled so `import dayjs from 'dayjs'` works.
  optimizeDeps: {
    exclude: ['mermaid'],
    include: [
      '@braintree/sanitize-url',
      '@iconify/utils',
      '@mermaid-js/parser',
      '@upsetjs/venn.js',
      'cytoscape',
      'cytoscape-cose-bilkent',
      'cytoscape-fcose',
      'd3',
      'd3-sankey',
      'dagre-d3-es/src/dagre/index.js',
      'dagre-d3-es/src/graphlib/index.js',
      'dayjs',
      'dayjs/plugin/advancedFormat.js',
      'dayjs/plugin/customParseFormat.js',
      'dayjs/plugin/duration.js',
      'dayjs/plugin/isoWeek.js',
      'dompurify',
      'es-toolkit/compat',
      'fastdom',
      'fastdom/extensions/fastdom-promised.js',
      'katex',
      'khroma',
      'marked',
      'roughjs',
      'stylis',
      'ts-dedent',
      'uuid',
    ],
  },
  build: { outDir: 'dist', emptyOutDir: true, commonjsOptions: { include: [/node_modules/, /markdown-assets\.cjs$/] } },
});
