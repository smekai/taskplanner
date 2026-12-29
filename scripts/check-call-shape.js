#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const ROOT = path.join(__dirname, '..');
const DEFAULT_ROOTS = [
  path.join(ROOT, 'src'),
  path.join(ROOT, 'mcp', 'src'),
  path.join(ROOT, 'views', 'vscode', 'src'),
  path.join(ROOT, 'views', 'mcp-app', 'board'),
  path.join(ROOT, 'views', 'claude', 'mod', 'src'),
];
const GIVEN_ROOTS = process.argv.slice(2).map((dir) => path.resolve(dir));
const ROOTS = GIVEN_ROOTS.length > 0 ? GIVEN_ROOTS : DEFAULT_ROOTS;
const HOOKS = new Set([
  'onSessionStart',
  'runBoardCommand',
  'onRenderPane',
  'renderAbovePrompt',
  'onPress',
  'onInput',
  'onSelect',
  'onToolCall',
  'onPaneClose',
  'onTurnComplete',
  'main',
]);
const FILE_DEPTH = {
  'views/claude/mod/src/register.ts': 9,
  'views/claude/mod/src/paneView.ts': 6,
};
const IN_FILE_LIMIT = 5;
const CROSS_FILE_LIMIT = 10;

function sourceFiles(dir, found = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) sourceFiles(full, found);
    else if (entry.name.endsWith('.ts')) found.push(full);
  }
  return found;
}

function rel(file) {
  return path.relative(ROOT, file).replace(/\\/g, '/');
}

function hasExport(node) {
  const mods = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined;
  return Boolean(mods && mods.some((mod) => mod.kind === ts.SyntaxKind.ExportKeyword));
}

function bodyLines(body) {
  return body
    .getText()
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && line !== '{' && line !== '}').length;
}

function isPredicate(fn) {
  return Boolean(fn.type && ts.isTypePredicateNode(fn.type));
}

function collectFunctions(source) {
  const found = [];
  const visit = (node) => {
    if (ts.isFunctionDeclaration(node) && node.name && node.body) {
      found.push({
        name: node.name.text,
        node,
        body: node.body,
        exported: hasExport(node),
        line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1,
      });
    } else if (
      (ts.isMethodDeclaration(node) || ts.isGetAccessorDeclaration?.(node)) &&
      node.body &&
      ts.isIdentifier(node.name)
    ) {
      const owner = node.parent;
      const classExported = ts.isClassDeclaration(owner) && hasExport(owner);
      const isPrivate = Boolean(
        ts.canHaveModifiers(node) &&
          ts.getModifiers(node)?.some((mod) => mod.kind === ts.SyntaxKind.PrivateKeyword),
      );
      found.push({
        name: `${owner.name ? owner.name.text : 'class'}.${node.name.text}`,
        localName: node.name.text,
        owner,
        node,
        body: node.body,
        exported: classExported && !isPrivate,
        method: true,
        line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1,
      });
    } else if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer &&
      (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer)) &&
      node.initializer.body
    ) {
      const statement = node.parent && node.parent.parent;
      found.push({
        name: node.name.text,
        node: node.initializer,
        body: node.initializer.body,
        exported: Boolean(statement && ts.isVariableStatement(statement) && hasExport(statement)),
        line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1,
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

function usage(source, fn) {
  let calls = 0;
  let values = 0;
  let recursive = false;
  const visit = (node) => {
    const hit =
      (!fn.method && ts.isIdentifier(node) && node.text === fn.name) ||
      (fn.method &&
        ts.isPropertyAccessExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ThisKeyword &&
        node.name.text === fn.localName);
    if (hit) {
      const parent = node.parent;
      const declared =
        (ts.isFunctionDeclaration(parent) && parent.name === node) ||
        (ts.isVariableDeclaration(parent) && parent.name === node) ||
        (ts.isMethodDeclaration(parent) && parent.name === node);
      if (!declared) {
        const call = ts.isCallExpression(parent) && parent.expression === node;
        if (call) {
          calls++;
          if (node.pos >= fn.node.pos && node.end <= fn.node.end) recursive = true;
        } else values++;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return { calls, values, recursive };
}

function localCalls(body, names, methods) {
  const called = new Set();
  const visit = (node) => {
    if (ts.isCallExpression(node)) {
      if (ts.isIdentifier(node.expression) && names.has(node.expression.text)) {
        called.add(node.expression.text);
      }
      if (
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.expression.kind === ts.SyntaxKind.ThisKeyword
      ) {
        const method = methods.get(node.expression.name.text);
        if (method) called.add(method);
      }
    }
    if (
      node !== body &&
      (ts.isFunctionDeclaration(node) ||
        ts.isFunctionExpression(node) ||
        ts.isArrowFunction(node) ||
        ts.isMethodDeclaration(node))
    ) {
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(body);
  return called;
}

function longest(name, graph, stack) {
  if (stack.has(name)) return [name];
  stack.add(name);
  let best = [name];
  for (const next of graph.get(name) ?? []) {
    const chain = [name, ...longest(next, graph, stack)];
    if (chain.length > best.length) best = chain;
  }
  stack.delete(name);
  return best;
}

function resolveImport(fromFile, specifier) {
  if (!specifier.startsWith('.')) return null;
  const base = path.resolve(path.dirname(fromFile), specifier.replace(/\.js$/, ''));
  for (const candidate of [`${base}.ts`, path.join(base, 'index.ts')]) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

const nano = [];
const depthErrors = [];
const files = ROOTS.filter((root) => fs.existsSync(root)).flatMap((root) => sourceFiles(root));
const modules = new Map();

for (const file of files) {
  const text = fs.readFileSync(file, 'utf-8');
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const fns = collectFunctions(source);
  const names = new Set(fns.filter((fn) => !fn.method).map((fn) => fn.name));
  const methodsByOwner = new Map();
  for (const fn of fns.filter((each) => each.method)) {
    if (!methodsByOwner.has(fn.owner)) methodsByOwner.set(fn.owner, new Map());
    methodsByOwner.get(fn.owner).set(fn.localName, fn.name);
  }
  const noMethods = new Map();
  const graph = new Map();
  for (const fn of fns) {
    graph.set(fn.name, localCalls(fn.body, names, methodsByOwner.get(fn.owner) ?? noMethods));
  }

  for (const fn of fns) {
    if (fn.exported || fn.method || HOOKS.has(fn.name)) continue;
    const lines = bodyLines(fn.body);
    if (lines < 1 || lines > 3) continue;
    if (isPredicate(fn.node)) continue;
    const seen = usage(source, fn);
    if (seen.recursive || seen.values > 0) continue;
    if (seen.calls < 1 || seen.calls > 2) continue;
    nano.push(
      `${rel(file)}:${fn.line} ${fn.name} is ${lines} line(s) and called ${seen.calls} time(s). Inline it at the call site; keep the name as a local const if the name carries the meaning.`,
    );
  }

  let best = [];
  for (const fn of fns) {
    const chain = longest(fn.name, graph, new Set());
    if (chain.length > best.length) best = chain;
  }
  const depth = Math.max(0, best.length - 1);
  const allowed = FILE_DEPTH[rel(file)] ?? IN_FILE_LIMIT;
  if (depth > allowed) {
    depthErrors.push(
      `${rel(file)} call chain is ${depth} deep (limit ${allowed}): ${best.join(' -> ')}. Inline a step, or give this file a named exception that may only shrink.`,
    );
  } else if (FILE_DEPTH[rel(file)] !== undefined && depth < FILE_DEPTH[rel(file)]) {
    depthErrors.push(
      `${rel(file)} call chain is now ${depth}, below its exception ${FILE_DEPTH[rel(file)]}. Lower the exception in scripts/check-call-shape.js.`,
    );
  } else if (FILE_DEPTH[rel(file)] === undefined && depth > IN_FILE_LIMIT) {
    depthErrors.push(`${rel(file)} call chain is ${depth} deep.`);
  }

  const imports = new Map();
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) || !statement.importClause) continue;
    const target = resolveImport(file, statement.moduleSpecifier.text);
    if (!target) continue;
    const bindings = statement.importClause.namedBindings;
    if (bindings && ts.isNamedImports(bindings)) {
      for (const element of bindings.elements) {
        imports.set(element.name.text, {
          file: target,
          name: (element.propertyName ?? element.name).text,
        });
      }
    }
  }
  modules.set(file, { fns, graph, imports, names });
}

const cross = [];
function crossChain(file, name, stack) {
  const key = `${file}#${name}`;
  if (stack.includes(key)) return [key];
  const mod = modules.get(file);
  if (!mod) return [key];
  let best = [key];
  const local = mod.graph.get(name) ?? new Set();
  for (const next of local) {
    const chain = [key, ...crossChain(file, next, [...stack, key])];
    if (chain.length > best.length) best = chain;
  }
  const body = mod.fns.find((fn) => fn.name === name)?.body;
  if (body) {
    const visit = (node) => {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
        const imported = mod.imports.get(node.expression.text);
        if (imported) {
          const chain = [key, ...crossChain(imported.file, imported.name, [...stack, key])];
          if (chain.length > best.length) best = chain;
        }
      }
      if (
        node !== body &&
        (ts.isFunctionDeclaration(node) || ts.isArrowFunction(node) || ts.isFunctionExpression(node))
      ) {
        return;
      }
      ts.forEachChild(node, visit);
    };
    visit(body);
  }
  return best;
}

for (const [file, mod] of modules) {
  for (const fn of mod.fns) {
    if (!fn.exported && !HOOKS.has(fn.name)) continue;
    const chain = crossChain(file, fn.name, []);
    const depth = chain.length - 1;
    if (depth > CROSS_FILE_LIMIT) {
      cross.push(`${depth} ${chain.map((step) => step.replace(ROOT + path.sep, '').replace(/\\/g, '/')).join(' -> ')}`);
    }
  }
}

if (nano.length === 0 && depthErrors.length === 0) {
  console.log('check-call-shape: clean');
} else {
  if (nano.length > 0) {
    console.error(`\ncheck-call-shape: ${nano.length} nano-function(s).\n`);
    for (const line of nano) console.error('  ' + line);
    console.error(`
A function stays when its name lets a reader skip the body. A non-exported
function of 1-3 lines called once or twice does not: inline it. Exceptions:
passed as a value, recursive, a type predicate, or a named hook in register.ts.
`);
  }
  if (depthErrors.length > 0) {
    console.error(`\ncheck-call-shape: call chain too deep.\n`);
    for (const line of depthErrors) console.error('  ' + line);
  }
}

if (cross.length > 0) {
  console.warn(`\ncheck-call-shape: ${cross.length} cross-file chain(s) deeper than ${CROSS_FILE_LIMIT} (warning).\n`);
  for (const line of cross.slice(0, 20)) console.warn('  ' + line);
}

process.exit(nano.length === 0 && depthErrors.length === 0 ? 0 : 1);
