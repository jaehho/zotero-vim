/* global require, __dirname, console */
// Deleting whole note lines is refused when p could not bring them back.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const context = vm.createContext({
  Zotero: { debug() {}, locale: 'en-US' },
  setTimeout: () => 1, clearTimeout() {},
});
const root = path.join(__dirname, '..');
for (const name of ['zoteroVim.js', 'zoteroVimMain.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, 'content', name), 'utf8'), context);
}
const z = context.ZoteroVim;
const status = [];
z._mainShowStatus = (_win, message) => status.push(message);
z._syncNoteCursorVisualState = () => {};

// Nodes shaped as in Zotero's note schema (resource/note-editor/editor.js).
const text = (value, ...marks) => ({ type: { name: 'text' }, isText: true, isInline: true,
  text: value, nodeSize: value.length, childCount: 0,
  marks: marks.map(name => ({ type: { name } })) });
const leaf = name => ({ type: { name }, isLeaf: true, isInline: true, nodeSize: 1, childCount: 0 });
const node = (name, children, attrs = {}) => ({ type: { name }, attrs, childCount: children.length,
  child: i => children[i], nodeSize: 2 + children.reduce((n, c) => n + c.nodeSize, 0),
  isTextblock: /^(paragraph|heading|codeBlock)$/.test(name),
  isInline: /^(highlight|math_inline)$/.test(name) });
const p = (...children) => node('paragraph', children, { indent: null, align: null, dir: null });
const li = (...children) => node('listItem', children);

/** Run a command with the caret at the start of a line; report what it deleted. */
function run(blocks, command, line = 0) {
  const deleted = [];
  const doc = node('doc', blocks);
  doc.content = { size: doc.nodeSize - 2 };
  doc.resolve = () => ({});
  const tr = { doc, delete(from, to) { deleted.push([from, to]); return tr; },
    insertText(_text, from, to) { deleted.push([from, to]); return tr; },
    setSelection: () => tr, scrollIntoView: () => tr };
  const selection = { head: 1, constructor: { near: () => ({}), fromJSON: () => ({}) } };
  const view = { state: { doc, selection, tr }, dispatch() {}, focus() {},
    dom: { contains: () => false } };
  const editable = { tagName: 'DIV', ownerDocument: { getSelection: () => null } };
  z._noteEditorContext = () => ({ win: {}, core: {}, view });
  z._noteNativeSelection = (_ctx, transaction) => transaction;
  const lines = z._noteTextSnapshot(editable).text.split('\n');
  const offset = lines.slice(0, line).join('\n').length + (line ? 1 : 0);
  z._noteNativeCaretOffset = () => offset;
  const state = { _contextNoteMode: 'normal', _contextNoteLastYank: 'kept',
    _contextNoteRegisterType: 'line' };
  status.length = 0;
  const [count, keys] = /^(\d*)(.*)$/.exec(command).slice(1);
  if (keys === 'dd') z._executeMainContextNoteCommand(editable, 'dd', Number(count || 1), {}, state);
  else z._noteOperateByMotion(editable, 'd', keys[1], Number(count || 1), {}, state);
  return { deleted: deleted.length, register: state._contextNoteLastYank, message: status.at(-1) };
}

const rich = {
  'a citation': p(text('claim '), leaf('citation')),
  'an image': p(leaf('image')),
  'a highlight from a PDF': p(node('highlight', [text('quoted')])),
  'a formula': p(node('math_inline', [text('x^2')])),
  'a link': p(text('see '), text('there', 'link')),
  formatting: p(text('very '), text('bold', 'strong')),
  'a heading': node('heading', [text('Title')], { level: 1 }),
};

let pass = 0;
function check(label, fn) {
  fn();
  pass++;
  console.log('  ok  ' + label);
}

for (const [what, block] of Object.entries(rich)) {
  check('dd keeps a line with ' + what + ', and says so', () => {
    const got = run([block, p(text('next'))], 'dd');
    assert.equal(got.deleted, 0);
    assert.equal(got.register, 'kept');
    assert.match(got.message, new RegExp('^✗ not deleted.*' + what));
  });
}

check('dd still deletes plain lines, list items and empty lines', () => {
  for (const block of [p(text('plain')), p(), node('bulletList', [li(p(text('item')))]),
    p(text('one'), leaf('hardBreak'), text('two'))]) {
    const got = run([block, p(text('next'))], 'dd');
    assert.equal(got.deleted, 1);
    assert.match(got.message, /^▶/);
  }
});

check('an aligned paragraph is kept, as p would not align it', () => {
  const aligned = node('paragraph', [text('centred')], { indent: null, align: 'center', dir: null });
  assert.equal(run([aligned, p()], 'dd').deleted, 0);
});

check('a plain line beside a line with a citation can go', () => {
  assert.equal(run([p(text('plain')), rich['a citation']], 'dd').deleted, 1);
  const broken = p(text('plain'), leaf('hardBreak'), text('x '), leaf('citation'));
  assert.equal(run([broken], 'dd').deleted, 1);
  assert.equal(run([broken], 'dd', 1).deleted, 0);
  const cell = node('table', [node('table_row', [node('table_cell', [p(text('a')), p(text('b'))])])]);
  assert.equal(run([cell], 'dd').deleted, 1);
});

check('counts and motions look at every line they take', () => {
  const blocks = [p(text('one')), p(text('two')), rich['a citation'], p(text('four'))];
  assert.equal(run(blocks, '2dd').deleted, 1);
  assert.equal(run(blocks, '3dd').deleted, 0);
  assert.equal(run(blocks, 'dj').deleted, 1);
  assert.equal(run(blocks, '2dj').deleted, 0);
  assert.equal(run(blocks, 'dG').deleted, 0);
  // A rule between two lines has no line of its own.
  const rule = { ...leaf('horizontalRule'), isInline: false };
  assert.equal(run([p(text('one')), rule, p(text('two'))], '2dd').deleted, 0);
});

console.log(pass + ' note line loss checks passed.');
