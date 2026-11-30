/* global require, __dirname, console */
// Nine-language settings/i18n regression checks for the local Vim Mode build.
// Adapted from the upstream nine-language settings commit to this build's
// larger local dictionary and action-label tables.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const i18nSource = fs.readFileSync(path.join(root, 'content/i18n.js'), 'utf8');
const prefsSource = fs.readFileSync(path.join(root, 'content/prefs.js'), 'utf8');

const values = new Map();
const prefBranch = {
  getPrefType(key) { return values.has(key) ? 128 : 0; },
  getStringPref: (key, fallback) => values.has(key) ? values.get(key) : fallback,
};
const localeService = {
  getLocaleComponentForUserAgent: () => values.get('__system_locale') || 'en-US',
};
const Components = {
  classes: {
    '@mozilla.org/preferences-service;1': { getService: () => prefBranch },
    '@mozilla.org/intl/locale-service;1': { getService: () => localeService },
  },
  interfaces: { nsIPrefBranch: {}, nsILocaleService: {} },
};

// `const` declarations stay lexical inside vm scripts; expose them for the checks.
const exportLine = '\n;globalThis.ZV_I18N = ZV_I18N;'
  + ' globalThis.ZV_I18N_ACTION_LABELS = ZV_I18N_ACTION_LABELS;'
  + ' globalThis.ZV_I18N_ACTION_LABELS_BY_LANG = ZV_I18N_ACTION_LABELS_BY_LANG;';

function fixture() {
  const context = vm.createContext({ Zotero: { locale: 'en-US' }, Components, console });
  vm.runInContext(i18nSource + exportLine, context);
  return context;
}

const context = fixture();

function extractActionLabels(source) {
  const start = source.indexOf('const ZV_ACTION_LABELS = {');
  const end = source.indexOf('\n};', start);
  const labels = {};
  for (const m of source.slice(start, end).matchAll(/^\s{2}(\w+):\s+"([^"]+)"/gm)) {
    labels[m[1]] = m[2];
  }
  return labels;
}
const englishActions = extractActionLabels(prefsSource);
context.ZV_ACTION_LABELS = englishActions;
let passed = 0;
function check(label, fn) { fn(); passed++; console.log('  ok  ' + label); }

const LANGUAGES = ['en', 'zh-CN', 'es-ES', 'ja', 'ko', 'fr', 'it', 'de', 'ru'];
const LOCAL_ONLY = [
  'zv.main.countPrefix', 'zv.spacekeys', 'zv.hint.case', 'zv.hint.case.lower',
  'zv.hint.case.upper', 'zv.hint.case.help', 'zv.plugins', 'zv.plugins.help',
  'zv.plugins.usage', 'zv.plugins.browse', 'zv.plugins.add', 'zv.plugins.nomatch',
  'zv.plugins.nofound', 'zv.leader', 'zv.leader.space', 'zv.leader.comma',
  'zv.leader.semicolon', 'zv.leader.backslash', 'zv.reader.jumplist',
];

check('supports exactly the nine upstream languages in order', () => {
  assert.deepEqual(Object.keys(context.ZV_I18N), LANGUAGES);
});

check('English and Simplified Chinese keep every local key and extra local string', () => {
  const en = context.ZV_I18N.en;
  const zh = context.ZV_I18N['zh-CN'];
  assert.deepEqual(Object.keys(en).sort(), Object.keys(zh).sort());
  assert.equal(Object.keys(en).length, 138);
  for (const key of LOCAL_ONLY) {
    assert.ok(key in en, key);
    assert.ok(key in zh, key);
  }
  assert.equal(en['zv.spacekeys'], 'Show leader-key options popup (Spacekeys)');
  assert.equal(zh['zv.spacekeys'], '显示 leader 键选项弹窗（Spacekeys）');
  assert.match(zh['zv.plugins.usage'], /添加绑定/);
  assert.equal(en['zv.ui.settings'], 'Vim Mode Settings');
  assert.equal(zh['zv.ui.settings'], 'Vim Mode 设置');
});

check('seven new locales use the upstream key set and count', () => {
  for (const lang of LANGUAGES.slice(2)) {
    const dict = context.ZV_I18N[lang];
    assert.equal(Object.keys(dict).length, 119, lang);
    assert.deepEqual(Object.keys(dict).sort(), Object.keys(context.ZV_I18N['es-ES']).sort(), lang);
    for (const key of LOCAL_ONLY) assert.ok(!(key in dict), lang + ' ' + key);
  }
});

check('no dictionary leaks the upstream product name', () => {
  for (const lang of LANGUAGES) {
    for (const [key, text] of Object.entries(context.ZV_I18N[lang])) {
      assert.doesNotMatch(text, /Vim[ -]Plus/, lang + ' ' + key);
    }
  }
});

check('locale resolution accepts regional tags and rejects unsupported locales', () => {
  const resolve = context.ZV_I18N_RESOLVE;
  assert.equal(resolve('zh-TW'), 'zh-CN');
  assert.equal(resolve('es-MX'), 'es-ES');
  assert.equal(resolve('ja-JP'), 'ja');
  assert.equal(resolve('ko_KR'), 'ko');
  assert.equal(resolve('fr-CA'), 'fr');
  assert.equal(resolve('it-IT'), 'it');
  assert.equal(resolve('de-DE'), 'de');
  assert.equal(resolve('ru-RU'), 'ru');
  assert.equal(resolve('en-GB'), 'en');
  assert.equal(resolve('pt-BR'), '');
  assert.equal(resolve(''), '');
});

check('saved language wins; otherwise Zotero locale decides the default', () => {
  context.Zotero.locale = 'ja-JP';
  values.clear();
  assert.equal(context.ZV_I18N_READ_LANG(), '');
  assert.equal(context.ZV_I18N_DEFAULT_LANG(), 'ja');
  assert.equal(context.ZV_I18N_CURRENT_LANG(), 'ja');

  context.Zotero.locale = 'pt-BR';
  assert.equal(context.ZV_I18N_DEFAULT_LANG(), 'en');
  values.set('extensions.zotero-vim@zotero-vim.language', 'ru');
  assert.equal(context.ZV_I18N_READ_LANG(), 'ru');
  assert.equal(context.ZV_I18N_CURRENT_LANG(), 'ru');
});

check('local-only keys fall back to English in every translation', () => {
  const key = 'zv.plugins.usage';
  for (const lang of LANGUAGES.slice(2)) {
    assert.equal(context.ZV_I18N_STR(key, lang), context.ZV_I18N.en[key], lang);
  }
  assert.equal(context.ZV_I18N_STR('zv.spacekeys', 'ja'), context.ZV_I18N.en['zv.spacekeys']);
  assert.equal(context.ZV_I18N_STR('no.such.key', 'ja'), 'no.such.key');
  assert.equal(context.ZV_I18N_STR('zv.settings.keys', 'ja'), 'キー割り当て');
});

check('action labels localize where upstream has a translation and otherwise use English', () => {
  const action = context.ZV_I18N_ACTION;
  assert.equal(action('scrollDown', 'en'), englishActions.scrollDown);
  assert.equal(action('scrollDown', 'zh-CN'), '向下滚动');
  for (const lang of LANGUAGES.slice(2)) {
    const expected = context.ZV_I18N_ACTION_LABELS_BY_LANG[lang].scrollDown;
    assert.equal(action('scrollDown', lang), expected, lang);
  }
  const localOnly = 'mainColoredTag1';
  assert.ok(englishActions[localOnly]);
  for (const lang of LANGUAGES.slice(2)) {
    assert.equal(action(localOnly, lang), englishActions[localOnly], lang);
  }
  assert.equal(action('noSuchAction', 'ja'), 'noSuchAction');
});

check('action-label tables keep English/Chinese parity and cover every local action', () => {
  const zh = context.ZV_I18N_ACTION_LABELS;
  assert.deepEqual(Object.keys(zh).sort(), Object.keys(englishActions).sort());
  for (const lang of LANGUAGES.slice(2)) {
    const map = context.ZV_I18N_ACTION_LABELS_BY_LANG[lang];
    assert.ok(Object.keys(map).length >= 40, lang);
    for (const key of Object.keys(map)) assert.ok(key in englishActions, lang + ' ' + key);
  }
});

check('applying a dictionary updates HTML and XUL controls and falls back', () => {
  function element(namespaceURI, localName, attrs) {
    return {
      namespaceURI, localName, attrs: { ...attrs }, textContent: '',
      getAttribute(name) { return this.attrs[name] ?? null; },
      setAttribute(name, value) { this.attrs[name] = value; },
    };
  }
  const html = element('http://www.w3.org/1999/xhtml', 'p', { 'data-i18n': 'zv.settings.keys' });
  const label = element('http://www.mozilla.org/keymaster/gatekeeper/there.is.only.xul',
    'label', { 'data-i18n': 'zv.spacekeys' });
  const missing = element('http://www.w3.org/1999/xhtml', 'p', { 'data-i18n': 'no.such.key' });
  const doc = { querySelectorAll: () => [html, label, missing] };
  context.ZV_I18N_APPLY(doc, 'ja');
  assert.equal(html.textContent, 'キー割り当て');
  assert.equal(label.attrs.value, context.ZV_I18N.en['zv.spacekeys']);
  assert.equal(missing.textContent, '');
});

check('preferences pane and bootstrap expose all nine languages', () => {
  const xhtml = fs.readFileSync(path.join(root, 'content/preferences.xhtml'), 'utf8');
  for (const lang of LANGUAGES) {
    assert.match(xhtml, new RegExp('value="' + lang + '"'), lang);
  }
  const bootstrap = fs.readFileSync(path.join(root, 'bootstrap.js'), 'utf8');
  assert.match(bootstrap, /content\/i18n\.js/);
  assert.ok(bootstrap.indexOf('content/i18n.js') < bootstrap.indexOf('content/zoteroVim.js'));
});

check('_uiLanguage/_uiText follow the preference and fall back to Zotero locale', () => {
  const uiContext = vm.createContext({
    Zotero: { locale: 'fr-FR', debug() {} },
    Components: { utils: {} },
    Services: { prefs: {} },
    console,
  });
  vm.runInContext(i18nSource, uiContext);
  vm.runInContext(fs.readFileSync(path.join(root, 'content/zoteroVim.js'), 'utf8'), uiContext);
  const z = uiContext.ZoteroVim;

  z.getPref = (key, fallback) => key === 'language' ? 'ja' : fallback;
  assert.equal(z._uiLanguage(), 'ja');
  assert.equal(z._isZhLocale(), false);
  assert.equal(z._uiText('zv.ui.body', 'BODY'), '本文');
  assert.equal(z._uiText('zv.ui.characters', 'chars'), '文字');
  assert.equal(z._uiText('no.such.key', 'Fallback'), 'Fallback');

  z.getPref = (key, fallback) => key === 'language' ? 'zh-CN' : fallback;
  assert.equal(z._uiLanguage(), 'zh-CN');
  assert.equal(z._isZhLocale(), true);
  assert.equal(z._uiText('zv.ui.settings', 'Vim Mode Settings'), 'Vim Mode 设置');

  z.getPref = (key, fallback) => fallback;
  assert.equal(z._uiLanguage(), 'fr');
  assert.equal(z._uiText('zv.ui.settings', 'Vim Mode Settings'), 'Réglages de Vim Mode');
});

console.log('Nine-language i18n checks passed: ' + passed);
