const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('Модули обеих страниц связаны без циклов и потерянных файлов', () => {
  const seen = new Set();
  function visit(file, stack = []) {
    assert.ok(!stack.includes(file), [...stack, file].join(' → '));
    if (seen.has(file)) return;
    seen.add(file);
    const mod = new vm.SourceTextModule(fs.readFileSync(file, 'utf8'), { identifier: file });
    for (const { specifier } of mod.moduleRequests) {
      assert.match(specifier, /^\.{1,2}\//);
      visit(path.join(path.dirname(file), specifier), [...stack, file]);
    }
  }
  for (const page of ['index.html', 'admin.html']) {
    const html = fs.readFileSync(page, 'utf8');
    const entry = html.match(/<script type="module" src="\.\/(.*?)"/);
    assert.ok(entry, page);
    visit(entry[1].split('?')[0]);
  }
  for (const file of fs.readdirSync('src', { recursive: true })) {
    if (file.endsWith('.js')) assert.ok(seen.has(path.join('src', file)), file);
  }
});

test('Клиент не содержит токенов бота, прямых вызовов Bot API и встроенных PIN', () => {
  const files = ['index.html', 'admin.html', ...fs.readdirSync('src', { recursive: true })
    .filter(name => name.endsWith('.js')).map(name => path.join('src', name))];
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    // Keep source and matched credentials out of CI logs.
    assert.ok(!/\d{6,}:[\w-]{30,}|api\.telegram\.org|initDataUnsafe|\b(?:password|pin|managerPin)\s*:\s*['"]\d+['"]/i.test(source), file);
  }
});
