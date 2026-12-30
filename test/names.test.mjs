import test from 'node:test'; import assert from 'node:assert/strict'; import { readdirSync, readFileSync } from 'node:fs';
test('no class has two methods of the same name: the second would silently replace the first', () => {
  const dir = new URL('../src/', import.meta.url); let classes = 0; for (const f of readdirSync(dir)) for (const part of readFileSync(new URL(f, dir), 'utf8').split(/^(?:export )?class /m).slice(1)) {
    classes++; const seen = new Set(); for (const [, kind, name] of part.split(/^}/m)[0].matchAll(/^  (?:async )?(get |set |static )?(\w+)\([^\n]*\) \{/gm)) { const k = (kind || '') + name; assert.ok(!seen.has(k), `${f}: ${k}`); seen.add(k); }
  } assert.ok(classes > 15, 'found the classes: ' + classes);
});
