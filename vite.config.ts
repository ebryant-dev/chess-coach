import { defineConfig, type Plugin } from 'vite';

/** The artifact is one page: fold the script and styles into index.html. Stockfish stays beside it. */
const onePage: Plugin = {
  name: 'one-page',
  enforce: 'post',
  generateBundle(_, bundle) {
    const html = bundle['index.html'];
    if (html?.type !== 'asset') return;
    let page = String(html.source), js = '', css = '';
    for (const [name, file] of Object.entries(bundle)) {
      if (file.type === 'chunk') js += file.code;
      else if (name.endsWith('.css')) css += String(file.source);
      else continue;
      delete bundle[name];
    }
    page = page.replace(/\s*<script type="module"[^>]*><\/script>/, '').replace(/\s*<link rel="stylesheet"[^>]*>/, '');
    html.source = page
      .replace('</head>', () => `<style>${css}</style>\n</head>`)
      .replace('</body>', () => `<script>${js.replaceAll('</script', '<\\/script')}</script>\n</body>`);
  },
};

export default defineConfig({
  base: './',
  plugins: [onePage],
  build: { target: 'es2022', modulePreload: false, rollupOptions: { output: { format: 'iife' } } },
});
