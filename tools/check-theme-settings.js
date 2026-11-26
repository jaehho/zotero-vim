/* global require, __dirname, console */
// Theme module and preferences-layout checks for the ported settings cluster.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const values = new Map([
  ['extensions.zotero-vim@zotero-vim.theme', 'classic'],
]);
const prefs = {
  getStringPref: (key, fallback) => values.has(key) ? values.get(key) : fallback,
  addObserver() {},
  removeObserver() {},
};
const context = vm.createContext({
  Zotero: { debug() {} },
  Services: { prefs },
  Components: { classes: {}, interfaces: {} },
});
vm.runInContext(fs.readFileSync(path.join(root, 'content/theme.js'), 'utf8'), context);
const theme = context.ZV_THEME;

let passed = 0;
function check(label, fn) { fn(); passed++; console.log('  ok  ' + label); }

check('presets include the classic, light and custom palettes', () => {
  assert.equal(theme.palettes.classic.scheme, 'dark');
  assert.equal(theme.palettes.latte.scheme, 'light');
  assert.ok(theme.palettes.mocha.surface);
  assert.ok(theme.customKeys.includes('hint-border'));
});

check('classic styles only plugin surfaces, leaving native PDF colours alone', () => {
  const css = theme.stylesheet();
  assert.match(css, /#zv-shortcut-help/);
  assert.match(css, /#zv-settings-overlay/);
  assert.match(css, /--zv-theme-hint:/);
  assert.doesNotMatch(css, /^:root\{/);
});

check('named presets publish the whole variable set on :root', () => {
  values.set(theme.pref, 'mocha');
  const css = theme.stylesheet();
  assert.match(css, /^:root\{/);
  assert.match(css, /--zv-theme-surface:#1e1e2e/);
  assert.match(css, /--zv-theme-accent-tint:/);
  assert.match(css, /--zv-theme-hint-text:/);
});

check('follow-system emits light rules and a dark media query', () => {
  values.set(theme.pref, 'system');
  const css = theme.stylesheet();
  assert.match(css, /--zv-theme-surface:#eff1f5/);
  assert.match(css, /@media \(prefers-color-scheme: dark\)/);
  assert.match(css, /--zv-theme-surface:#1e1e2e/);
});

check('custom colours accept only six-digit hex and derive selection colours', () => {
  values.set(theme.pref, 'custom');
  values.set(theme.customPref, JSON.stringify({
    scheme: 'light', surface: '#112233', accent: '#ABCDEF', text: 'red',
  }));
  const palette = theme.readCustom();
  assert.equal(palette.surface, '#112233');
  assert.equal(palette.accent, '#ABCDEF');
  assert.equal(palette.text, theme.palettes.mocha.text);
  assert.equal(palette['selection-rgb'], '171, 205, 239');
  assert.equal(palette['selection-opacity'], '0.35');
});

check('preferences.xhtml keeps every local control and assigns tab pages', () => {
  const xhtml = fs.readFileSync(path.join(root, 'content/preferences.xhtml'), 'utf8');
  for (const id of [
    'zv-language', 'zv-visual-enabled', 'zv-cursor-enabled', 'zv-insert-enabled',
    'zv-note-editor-enabled', 'zv-note-line-numbers', 'zv-main-count-prefix',
    'zv-reader-progress', 'zv-hint-case', 'zv-spacekeys-enabled',
    'zv-scroll-mode', 'zv-scroll-step', 'zv-smooth-follow-speed',
    'zv-smooth-initial-speed', 'zv-smooth-max-speed', 'zv-smooth-accel',
    'zv-smooth-decel', 'zv-smooth-stop-on-release', 'zv-marks-persist-enabled',
    'zv-default-color', 'zv-leader-key', 'zv-bindings-search', 'zv-bindings-table',
    'zv-add-binding', 'zv-reset-bindings', 'zv-save',
    'zv-plugin-commands', 'zv-plugins-browse', 'zv-plugins-search',
    'zv-theme', 'zv-theme-editor', 'zv-theme-fields', 'zv-theme-save',
  ]) {
    assert.match(xhtml, new RegExp('id="' + id + '"'), id);
  }
  for (const page of ['general', 'appearance', 'reader', 'notes', 'keys']) {
    assert.match(xhtml, new RegExp('data-zv-settings-page="' + page + '"'), page);
  }
  assert.match(xhtml, /data-i18n="zv\.plugins\.help"/);
  assert.match(xhtml, /data-i18n="zv\.bindings\.unbindHelp"/);
  assert.match(xhtml, /id="zv-theme-card-style"/);
});

check('bootstrap and the native pane load theme plus the settings module', () => {
  const bootstrap = fs.readFileSync(path.join(root, 'bootstrap.js'), 'utf8');
  assert.match(bootstrap, /content\/theme\.js/);
  assert.match(bootstrap, /content\/zoteroVimSettings\.js/);
  const zoteroVim = fs.readFileSync(path.join(root, 'content/zoteroVim.js'), 'utf8');
  assert.match(zoteroVim, /content\/theme\.js/);
  assert.match(zoteroVim, /_attachTheme/);
});

check('settings module installs the keyboard overlay and anchored dropdowns', () => {
  const settingsContext = vm.createContext({
    Zotero: { debug() {}, locale: 'en-US', Reader: {} },
    Services: { focus: {}, prefs },
    Components: { classes: {}, interfaces: {}, utils: {} },
    console,
  });
  for (const file of ['zoteroVim.js', 'zoteroVimReader.js', 'zoteroVimHelp.js',
    'zoteroVimSettings.js']) {
    vm.runInContext(fs.readFileSync(path.join(root, 'content', file), 'utf8'),
      settingsContext);
  }
  const z = settingsContext.ZoteroVim;
  for (const method of ['_openSettings', '_createSettings', '_loadSettingsForm',
    '_renderSettingsControl', '_selectSettingsPage', '_requestSettingsClose',
    '_showSettingsHints', '_wrapSettingsSelect', '_openSettingsChoice',
    '_positionSettingsDropdown', '_onSettingsChoiceKeyDown', '_onSettingsKeyDown']) {
    assert.equal(typeof z[method], 'function', method);
  }
  assert.match(String(z._createShortcutDialog), /zv-settings-overlay/);
  assert.equal(z.DEFAULT_BINDINGS['normal: p'], 'openSettings');
  assert.equal(z.DEFAULT_BINDINGS['main: p'], 'openSettings');
  assert.equal(z.DEFAULT_BINDINGS['normal: rt'], 'openReaderThemePicker');
  for (const method of ['_openReaderThemePicker', '_syncReaderThemePicker',
    '_clearReaderThemePicker', '_readerThemePickerOwnsKey',
    '_onReaderThemePickerKeyDown']) {
    assert.equal(typeof z[method], 'function', method);
  }
});

console.log('Theme/settings checks passed: ' + passed);
