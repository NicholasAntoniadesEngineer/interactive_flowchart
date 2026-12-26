import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE_FOLDERS = Object.freeze(['src', 'tests']);
const DECLARED_EXPORT = /export\s+(?:async\s+)?(?:const|let|function\*?|class)\s+([A-Za-z_$][\w$]*)/g;
const LISTED_EXPORT = /export\s*\{([^}]*)\}/g;
const NAMED_IMPORT = /import\s*\{([^}]*)\}\s*from\s*'(\.[^']+)'/g;
const ALIAS = /\s+as\s+/;

const scriptsIn = (folder) =>
  readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) return scriptsIn(path);
    return path.endsWith('.js') ? [path] : [];
  });

const listedNames = (list) =>
  list
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);

const exportedNames = (file) => {
  const text = readFileSync(file, 'utf8');
  return new Set([
    ...[...text.matchAll(DECLARED_EXPORT)].map((match) => match[1]),
    ...[...text.matchAll(LISTED_EXPORT)].flatMap((match) =>
      listedNames(match[1]).map((part) => part.split(ALIAS).pop()),
    ),
  ]);
};

const unresolvedImports = () => {
  const cache = new Map();
  const exportsOf = (file) => {
    if (!cache.has(file)) cache.set(file, exportedNames(file));
    return cache.get(file);
  };
  return SOURCE_FOLDERS.flatMap((folder) => scriptsIn(join(ROOT, folder))).flatMap((file) =>
    [...readFileSync(file, 'utf8').matchAll(NAMED_IMPORT)].flatMap((match) => {
      const target = resolve(dirname(file), match[2]);
      const where = `${relative(ROOT, file)} → ${match[2]}`;
      let available;
      try {
        available = exportsOf(target);
      } catch {
        return [`${where}: file not found`];
      }
      return listedNames(match[1])
        .map((part) => part.split(ALIAS)[0])
        .filter((name) => !available.has(name))
        .map((name) => `${where}: no export "${name}"`);
    }),
  );
};

describe('module imports', () => {
  test('every named import resolves to an export of the imported file', () => {
    assert.deepEqual(unresolvedImports(), []);
  });
});
