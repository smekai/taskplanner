const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');

const production = process.argv.includes('--production');
const watch = process.argv.includes('--watch');

const shared = {
  bundle: true,
  format: 'cjs',
  minify: production,
  sourcemap: !production,
  sourcesContent: false,
  platform: 'node',
  logLevel: 'info',
};

const boardUiDir = path.join(__dirname, 'views', 'mcp-app', 'board');
const boardHtmlTemplate = path.join(boardUiDir, 'board.html');
const boardCssFile = path.join(boardUiDir, 'board.css');

const mcpPackageRoot = path.join(__dirname, 'mcp');
const mcpServerOut = path.join(mcpPackageRoot, 'dist', 'mcp-server.js');
const boardHtmlOut = path.join(mcpPackageRoot, 'ui', 'board', 'index.html');
const mcpPackageLibraryOut = path.join(mcpPackageRoot, 'dist', 'index.js');

// The directory package stays skills-only in views/claude/plugin. The repository marketplace
// ships the full plugin from views/claude/full (MCP server, board HTML, mod, skills copy).
const claudeDirectoryRoot = path.join(__dirname, 'views', 'claude', 'plugin');
const claudeFullRoot = path.join(__dirname, 'views', 'claude', 'full');
const pluginRoots = [
  claudeFullRoot,
  path.join(__dirname, 'views', 'cursor'),
  path.join(__dirname, 'views', 'codex'),
];

const claudeModOut = path.join(claudeFullRoot, 'hooks', 'register.js');

function syncClaudeSkills() {
  const fromSkills = path.join(claudeDirectoryRoot, 'skills');
  const toSkills = path.join(claudeFullRoot, 'skills');
  fs.rmSync(toSkills, { recursive: true, force: true });
  fs.cpSync(fromSkills, toSkills, { recursive: true });
}

function syncPlugins() {
  if (shared.format !== 'cjs') {
    throw new Error(
      `MCP bundle format must stay "cjs" (__dirname is used at runtime); got "${shared.format}".`,
    );
  }

  for (const pluginRoot of pluginRoots) {
    const copies = [
      [mcpServerOut, path.join(pluginRoot, 'dist', 'mcp-server.js')],
      [boardHtmlOut, path.join(pluginRoot, 'ui', 'board', 'index.html')],
    ];
    for (const [from, to] of copies) {
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(from, to);
    }
  }

  syncClaudeSkills();

  if (production) {
    fs.rmSync(`${mcpServerOut}.map`, { force: true });
    assertDirectorySize(mcpServerOut);
    assertDirectorySize(boardHtmlOut);
  }

  console.log(
    `[plugins] synced ${pluginRoots.map((root) => path.relative(__dirname, root)).join(', ')}`,
  );
}

async function buildBoardUi() {
  const result = await esbuild.build({
    entryPoints: [path.join(boardUiDir, 'board.ts')],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['es2020'],
    minify: production,
    sourcemap: false,
    sourcesContent: false,
    write: false,
    logLevel: 'silent',
    plugins: [slimZodPlugin()],
  });
  const js = result.outputFiles[0].text;
  const css = fs.readFileSync(boardCssFile, 'utf8');
  const template = fs.readFileSync(boardHtmlTemplate, 'utf8');
  const html = template.replace('/*__CSS__*/', () => css).replace('/*__JS__*/', () => js);
  fs.mkdirSync(path.dirname(boardHtmlOut), { recursive: true });
  fs.writeFileSync(boardHtmlOut, html, 'utf8');
  console.log(`[board-ui] wrote ${path.relative(__dirname, boardHtmlOut)} (${html.length} bytes)`);
}

function boardUiWatchPlugin() {
  return {
    name: 'board-ui',
    setup(build) {
      build.onStart(async () => {
        try {
          await buildBoardUi();
        } catch (e) {
          // A one-shot build must fail here: syncPlugins() would otherwise ship the previous board.
          if (!watch) throw e;
          console.error('[board-ui] build failed:', e.message);
        }
      });
    },
  };
}

// The MCP SDK constructs an ajv validator for every Server, but uses it only to check elicitation
// answers, which this server never requests. Bundling ajv adds code generation (new Function) and
// remote schema URLs that Anthropic's plugin directory flags, so the provider is replaced.
const AJV_PROVIDER_STUB = `
export class AjvJsonSchemaValidator {
  getValidator() {
    throw new Error('JSON Schema validation for elicitation is not bundled in the TaskPlanner MCP server.');
  }
}
`;

function withoutAjvPlugin() {
  return {
    name: 'without-ajv',
    setup(build) {
      build.onLoad(
        {
          filter: /[\\/]@modelcontextprotocol[\\/]sdk[\\/].*[\\/]validation[\\/]ajv-provider\.js$/,
        },
        () => ({
          contents: AJV_PROVIDER_STUB,
          loader: 'js',
        }),
      );
    },
  };
}

// WHY: zod bundles error messages for every language, and the MCP SDK imports zod 3 and
// zod-to-json-schema only to accept zod 3 schemas. TaskPlanner uses English and zod 4 schemas, and
// both were most of the server and board bundles, which plugin directories refuse over 256 KiB.
const ZOD_LOCALES_INDEX = /[\\/]zod[\\/]v4[\\/]locales[\\/]index\.(c?js)$/;
const ZOD_3_SUPPORT = /^(zod\/v3|zod-to-json-schema)$/;
const ZOD_3_STUB = `
const unsupported = () => {
  throw new Error('zod 3 schemas are not supported in the TaskPlanner bundles.');
};
export const object = unsupported;
export const zodToJsonSchema = unsupported;
export default { object: unsupported };
`;

function slimZodPlugin() {
  return {
    name: 'slim-zod',
    setup(build) {
      build.onLoad({ filter: ZOD_LOCALES_INDEX }, (args) => ({
        contents: `export { default as en } from './en.${ZOD_LOCALES_INDEX.exec(args.path)[1]}';`,
        loader: 'js',
        resolveDir: path.dirname(args.path),
      }));
      build.onResolve({ filter: ZOD_3_SUPPORT }, (args) => ({ path: args.path, namespace: 'zod-3-stub' }));
      build.onLoad({ filter: /.*/, namespace: 'zod-3-stub' }, () => ({ contents: ZOD_3_STUB, loader: 'js' }));
    },
  };
}

const DIRECTORY_FILE_LIMIT = 256 * 1024;

function assertDirectorySize(file) {
  const bytes = fs.statSync(file).size;
  if (bytes >= DIRECTORY_FILE_LIMIT) {
    throw new Error(
      `${path.relative(__dirname, file)} is ${bytes} bytes; plugin directories refuse files of 256 KiB or more.`,
    );
  }
}

// The board's sources are not in the server's import graph, so the server watcher never sees them change.
function watchBoardUi() {
  let pending = null;
  fs.watch(boardUiDir, () => {
    clearTimeout(pending);
    pending = setTimeout(async () => {
      try {
        await buildBoardUi();
        syncPlugins();
      } catch (e) {
        console.error('[board-ui] build failed:', e.message);
      }
    }, 100);
  });
}

async function main() {
  const extensionCtx = await esbuild.context({
    ...shared,
    entryPoints: ['views/vscode/src/extension.ts'],
    outfile: 'dist/extension.js',
    external: ['vscode'],
    plugins: [
      {
        name: 'watch-plugin',
        setup(build) {
          build.onEnd((result) => {
            if (result.errors.length === 0) {
              if (production)
                fs.rmSync(path.join(__dirname, 'dist', 'extension.js.map'), { force: true });
              console.log('[watch] extension build succeeded');
            }
          });
        },
      },
    ],
  });

  const mcpCtx = await esbuild.context({
    ...shared,
    entryPoints: ['mcp/src/server.ts'],
    outfile: mcpServerOut,
    plugins: [
      withoutAjvPlugin(),
      slimZodPlugin(),
      boardUiWatchPlugin(),
      {
        name: 'watch-plugin',
        setup(build) {
          build.onEnd((result) => {
            if (result.errors.length === 0) {
              syncPlugins();
              console.log('[watch] mcp-server build succeeded');
            }
          });
        },
      },
    ],
  });

  const libraryCtx = await esbuild.context({
    ...shared,
    entryPoints: ['src/core/index.ts'],
    outfile: mcpPackageLibraryOut,
    plugins: [
      {
        name: 'watch-plugin',
        setup(build) {
          build.onEnd((result) => {
            if (result.errors.length === 0) {
              console.log('[watch] core library build succeeded');
            }
          });
        },
      },
    ],
  });

  const claudeModCtx = await esbuild.context({
    entryPoints: ['views/claude/mod/src/register.ts'],
    outfile: claudeModOut,
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    target: ['es2022'],
    minify: false,
    sourcemap: false,
    logLevel: 'info',
    plugins: [
      {
        name: 'watch-plugin',
        setup(build) {
          build.onEnd((result) => {
            if (result.errors.length === 0) {
              console.log('[watch] claude-mod build succeeded');
            }
          });
        },
      },
    ],
  });

  if (watch) {
    await extensionCtx.watch();
    await mcpCtx.watch();
    watchBoardUi();
    await libraryCtx.watch();
    await claudeModCtx.watch();
    console.log('[watch] watching for changes...');
    console.log('[watch] note: .d.ts output is not rebuilt here — run "npm run build:types".');
  } else {
    await extensionCtx.rebuild();
    await mcpCtx.rebuild();
    await libraryCtx.rebuild();
    await claudeModCtx.rebuild();
    await extensionCtx.dispose();
    await mcpCtx.dispose();
    await libraryCtx.dispose();
    await claudeModCtx.dispose();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
