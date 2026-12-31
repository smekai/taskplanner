#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const {
  ROOT,
  SETTINGS_FILE,
  againstBaseline,
  parse,
  rel,
  settings,
  sourceFiles,
  ts,
} = require('./project.cjs');

const HANDLERS = new Set(settings.namedHandlers ?? []);
const EXEMPT_RETURN_TYPES = new Set(settings.exemptReturnTypes ?? []);
const FILE_DEPTH = settings.callDepthExceptions ?? {};
const IN_FILE_LIMIT = 5;
const CROSS_FILE_LIMIT = 10;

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
        id: node.name,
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
        id: node.name,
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

// A program of this one file, without libraries or imports: enough to tell which declaration a
// name belongs to, and it checks no types.
function nameChecker(source) {
  const host = {
    getSourceFile: (name) => (name === source.fileName ? source : undefined),
    fileExists: (name) => name === source.fileName,
    readFile: () => undefined,
    writeFile: () => {},
    getDefaultLibFileName: () => 'lib.d.ts',
    getCurrentDirectory: () => ROOT,
    getCanonicalFileName: (name) => name,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => '\n',
  };
  const options = { noLib: true, noResolve: true, types: [] };
  return ts.createProgram([source.fileName], options, host).getTypeChecker();
}

function symbolOf(checker, id) {
  if (ts.isShorthandPropertyAssignment(id.parent)) {
    return checker.getShorthandAssignmentValueSymbol(id.parent);
  }
  if (ts.isExportSpecifier(id.parent)) {
    return checker.getExportSpecifierLocalTargetSymbol(id.parent);
  }
  return checker.getSymbolAtLocation(id);
}

function usage(source, checker, fn) {
  const target = checker.getSymbolAtLocation(fn.id);
  let calls = 0;
  let values = 0;
  let recursive = false;
  const visit = (node) => {
    if (ts.isIdentifier(node) && node.text === fn.name && symbolOf(checker, node) === target) {
      const parent = node.parent;
      const declared =
        (ts.isFunctionDeclaration(parent) || ts.isVariableDeclaration(parent)) &&
        parent.name === node;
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

// What a body calls itself: functions and own methods of this file, and names it imports.
function callsIn(body, functionOf, methodOf) {
  const called = new Set();
  const visit = (node) => {
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const target =
        ts.isPropertyAccessExpression(callee) &&
        callee.expression.kind === ts.SyntaxKind.ThisKeyword
          ? methodOf.get(callee.name.text)
          : ts.isIdentifier(callee) && functionOf(callee);
      if (target) called.add(target);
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
  return [...called];
}

function longest(fn, callsOf, stack) {
  if (stack.has(fn)) return [fn];
  stack.add(fn);
  let best = [fn];
  for (const next of callsOf.get(fn) ?? []) {
    const chain = [fn, ...longest(next, callsOf, stack)];
    if (chain.length > best.length) best = chain;
  }
  stack.delete(fn);
  return best;
}

function resolveImport(fromFile, specifier) {
  if (!specifier.startsWith('.')) return null;
  const base = path.resolve(path.dirname(fromFile), specifier.replace(/\.[jt]sx?$/, ''));
  for (const candidate of [`${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function importsOf(source, file, checker) {
  const imports = new Map();
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement)) continue;
    const target = resolveImport(file, statement.moduleSpecifier.text);
    const bindings = statement.importClause?.namedBindings;
    if (!target || !bindings || !ts.isNamedImports(bindings)) continue;
    for (const { name, propertyName } of bindings.elements) {
      imports.set(checker.getSymbolAtLocation(name), {
        importedFrom: target,
        name: (propertyName ?? name).text,
      });
    }
  }
  return imports;
}

function exportsOf(source, fns, functions, checker) {
  const exported = new Map(
    fns.filter((fn) => fn.exported && !fn.method).map((fn) => [fn.name, fn]),
  );
  for (const statement of source.statements) {
    if (!ts.isExportDeclaration(statement) || statement.moduleSpecifier) continue;
    if (!statement.exportClause || !ts.isNamedExports(statement.exportClause)) continue;
    for (const element of statement.exportClause.elements) {
      const fn = functions.get(checker.getExportSpecifierLocalTargetSymbol(element));
      if (fn) exported.set(element.name.text, fn);
    }
  }
  return exported;
}

const nano = [];
const depthErrors = [];
const modules = new Map();

for (const file of sourceFiles()) {
  const source = parse(file);
  const fns = collectFunctions(source);
  const checker = nameChecker(source);
  const functions = new Map([
    ...importsOf(source, file, checker),
    ...fns.filter((fn) => !fn.method).map((fn) => [checker.getSymbolAtLocation(fn.id), fn]),
  ]);
  const functionOf = (id) => functions.get(checker.getSymbolAtLocation(id));
  const methodsByOwner = new Map();
  for (const fn of fns.filter((each) => each.method)) {
    if (!methodsByOwner.has(fn.owner)) methodsByOwner.set(fn.owner, new Map());
    methodsByOwner.get(fn.owner).set(fn.localName, fn);
  }
  const noMethods = new Map();
  const calls = new Map(
    fns.map((fn) => [fn, callsIn(fn.body, functionOf, methodsByOwner.get(fn.owner) ?? noMethods)]),
  );
  const localCalls = new Map(
    fns.map((fn) => [fn, calls.get(fn).filter((called) => !called.importedFrom)]),
  );

  for (const fn of fns) {
    if (fn.exported || fn.method || HANDLERS.has(fn.name)) continue;
    const lines = bodyLines(fn.body);
    if (lines < 1 || lines > 3) continue;
    if (isPredicate(fn.node) || EXEMPT_RETURN_TYPES.has(fn.node.type?.getText().split('.').pop())) {
      continue;
    }
    const seen = usage(source, checker, fn);
    if (seen.recursive || seen.values > 0) continue;
    if (seen.calls < 1 || seen.calls > 2) continue;
    nano.push({
      file: rel(file),
      line: fn.line,
      text: `${fn.name} is ${lines} line(s) and called ${seen.calls} time(s). Inline it at the call site; keep the name as a local const if the name carries the meaning.`,
    });
  }

  let best = [];
  for (const fn of fns) {
    const chain = longest(fn, localCalls, new Set());
    if (chain.length > best.length) best = chain;
  }
  const depth = Math.max(0, best.length - 1);
  const allowed = FILE_DEPTH[rel(file)] ?? IN_FILE_LIMIT;
  if (depth > allowed) {
    depthErrors.push(
      `${rel(file)} call chain is ${depth} deep (limit ${allowed}): ${best.map(({ name }) => name).join(' -> ')}. Inline a step, or give this file a named exception that may only shrink.`,
    );
  } else if (FILE_DEPTH[rel(file)] !== undefined && depth < FILE_DEPTH[rel(file)]) {
    depthErrors.push(
      `${rel(file)} call chain is now ${depth}, below its exception ${FILE_DEPTH[rel(file)]}. Lower callDepthExceptions in ${SETTINGS_FILE}.`,
    );
  }

  modules.set(file, { fns, calls, exported: exportsOf(source, fns, functions, checker) });
}

const cross = [];
function crossChain(file, fn, stack) {
  const step = `${rel(file)}#${fn.name}`;
  if (stack.includes(fn)) return [step];
  let best = [step];
  for (const called of modules.get(file)?.calls.get(fn) ?? []) {
    const calledFile = called.importedFrom ?? file;
    const target = called.importedFrom
      ? modules.get(calledFile)?.exported.get(called.name)
      : called;
    const chain = [step, ...crossChain(calledFile, target ?? called, [...stack, fn])];
    if (chain.length > best.length) best = chain;
  }
  return best;
}

for (const [file, mod] of modules) {
  for (const fn of mod.fns) {
    if (!fn.exported && !HANDLERS.has(fn.name)) continue;
    const chain = crossChain(file, fn, []);
    const depth = chain.length - 1;
    if (depth > CROSS_FILE_LIMIT) {
      cross.push(`${depth} ${chain.join(' -> ')}`);
    }
  }
}

const { errors: nanoErrors, frozen } = againstBaseline('nanoFunctions', nano);

if (nanoErrors.length === 0 && depthErrors.length === 0) {
  const note = frozen > 0 ? ` (${frozen} old nano-function(s) in the baseline)` : '';
  console.log(`check-call-shape: clean${note}`);
} else {
  if (nanoErrors.length > 0) {
    console.error(`\ncheck-call-shape: nano-functions.\n`);
    for (const line of nanoErrors) console.error('  ' + line);
    console.error(`
A function stays when its name lets a reader skip the body. A non-exported
function of 1-3 lines called once or twice does not: inline it. Exceptions:
passed as a value, recursive, a type predicate, or named in namedHandlers or
exemptReturnTypes of ${SETTINGS_FILE}.
`);
  }
  if (depthErrors.length > 0) {
    console.error(`\ncheck-call-shape: call chain too deep.\n`);
    for (const line of depthErrors) console.error('  ' + line);
  }
}

if (cross.length > 0) {
  console.warn(
    `\ncheck-call-shape: ${cross.length} cross-file chain(s) deeper than ${CROSS_FILE_LIMIT} (warning).\n`,
  );
  for (const line of cross.slice(0, 20)) console.warn('  ' + line);
}

process.exit(nanoErrors.length === 0 && depthErrors.length === 0 ? 0 : 1);
