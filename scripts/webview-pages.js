/**
 * Bundles the VS Code webview pages (views/vscode/src/pages/<name>.ts and the CSS it imports) into
 * `import page from 'page:<name>'`, which gives { script, styles } as text. The extension puts both
 * into the page's HTML, so it stays one bundle and needs no file next to it.
 *
 * esbuild.js uses the esbuild plugin; vitest.config.mts uses the Vite one, so tests see real pages.
 */
const esbuild = require('esbuild');
const path = require('path');

const PAGE_IMPORT = /^page:/;
const pagesDir = path.join(__dirname, '..', 'views', 'vscode', 'src', 'pages');

async function buildPage(request, minify) {
  const { outputFiles, metafile } = await esbuild.build({
    entryPoints: [path.join(pagesDir, `${request.replace(PAGE_IMPORT, '')}.ts`)],
    outdir: pagesDir,
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['es2022'],
    minify,
    write: false,
    metafile: true,
    logLevel: 'silent',
  });
  const textOf = (extension) =>
    outputFiles.find((file) => file.path.endsWith(extension))?.text ?? '';
  const page = { script: textOf('.js'), styles: textOf('.css') };
  return {
    contents: `export default ${JSON.stringify(page)};`,
    inputs: Object.keys(metafile.inputs).map((file) => path.resolve(file)),
  };
}

function webviewPagesPlugin({ minify }) {
  return {
    name: 'webview-pages',
    setup(build) {
      build.onResolve({ filter: PAGE_IMPORT }, ({ path: request }) => ({
        path: request,
        namespace: 'webview-page',
      }));
      build.onLoad({ filter: /.*/, namespace: 'webview-page' }, async ({ path: request }) => {
        const { contents, inputs } = await buildPage(request, minify);
        return { contents, loader: 'js', watchFiles: inputs };
      });
    },
  };
}

function webviewPagesVitePlugin() {
  return {
    name: 'webview-pages',
    enforce: 'pre',
    resolveId: (request) => (PAGE_IMPORT.test(request) ? `\0${request}` : undefined),
    load: async (id) =>
      id.startsWith('\0page:') ? (await buildPage(id.slice(1), false)).contents : undefined,
  };
}

module.exports = { webviewPagesPlugin, webviewPagesVitePlugin };
