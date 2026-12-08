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
  build: { outDir: 'dist', emptyOutDir: true, commonjsOptions: { include: [/node_modules/, /markdown-assets\.cjs$/] } },
});
