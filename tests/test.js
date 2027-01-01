// Tests the site as it is served: node tests/test.js [part of a name]
// Needs Playwright with Chromium, nothing else. GitHub is never asked; its answers are made up here.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');
const { start, headersFor, PUBLIC } = require('./serve.js');

const LATEST = 'https://github.com/PNRxA/lily-launcher/releases/latest';
const API = 'https://api.github.com/repos/PNRxA/lily-launcher/releases?per_page=30';
const FILES = 'https://github.com/PNRxA/lily-launcher/releases/download/v0.1.1/';
const SUFFIXES = { windows: '-windows-x86_64.zip', macos: '-macos-universal.zip', linux: '-linux-x86_64.tar.gz' };
const nameOf = (id, version) => `lily-launcher-${version}${SUFFIXES[id]}`;
const NAMES = Object.fromEntries(Object.keys(SUFFIXES).map((id) => [id, nameOf(id, '0.1.1')]));
const BYTES = { windows: 5770487, macos: 11318044, linux: 7705981 };
const SIZES = { windows: '5.8 MB', macos: '11.3 MB', linux: '7.7 MB' };
const TITLES = { windows: 'Windows', macos: 'macOS', linux: 'Linux' };
const SYSTEMS = Object.keys(NAMES);

// In the order of the launcher's games.toml: the name of the page, the repository, the title and the tagline.
const GAMES = [
  ['lanterns-below', 'coop-action-rpg', 'Lanterns Below', 'Side-view co-op action RPG: tight melee platforming and loot.'],
  ['tumblefire', 'tumblefire', 'Tumblefire', 'A physics-based party shooter for two to eight round fellows.'],
  ['hearthmoor', 'hearthmoor', 'Hearthmoor', 'A pixel-art civilisation manager set in one shared, persistent world.'],
  ['dassie-bay', 'dassie-bay', 'Dassie Bay', 'A cozy multiplayer life sim shared by dinosaurs, seals and hyraxes.'],
  ['tusk-and-tide', 'tusk-and-tide', 'Tusk & Tide', 'A deckbuilding roguelike for one to four mountain climbers.'],
  ['knellwake', 'knellwake', 'Knellwake', 'A co-op action RPG in live 3D pixel art. Nobody has laid supper for the dead.'],
].map(([slug, repo, title, tagline]) => ({ url: `/games/${slug}/`, slug, repo, title, tagline }));

const CHROME = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0';
const AGENTS = {
  windows: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${CHROME} Safari/537.36`,
  macos: `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${CHROME} Safari/537.36`,
  linux: `Mozilla/5.0 (X11; Linux x86_64) ${CHROME} Safari/537.36`,
  chromeos: `Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) ${CHROME} Safari/537.36`,
  freebsd: 'Mozilla/5.0 (X11; FreeBSD amd64; rv:140.0) Gecko/20100101 Firefox/140.0',
  armLinux: 'Mozilla/5.0 (X11; Linux aarch64; rv:140.0) Gecko/20100101 Firefox/140.0',
  television: 'Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/108.0.0.0 Safari/537.36',
  nothing: 'something else',
  android: `Mozilla/5.0 (Linux; Android 10; K) ${CHROME} Mobile Safari/537.36`,
  androidTablet: `Mozilla/5.0 (Linux; Android 10; K) ${CHROME} Safari/537.36`,
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  oldIpad: 'Mozilla/5.0 (iPad; CPU OS 12_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1 Mobile/15E148 Safari/604.1',
  ipados: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
};

/** A release as GitHub describes it, with files for some systems and the checksums. */
function release(version, systems = SYSTEMS, { sums = true, ...rest } = {}) {
  const names = [...[...systems].map((id) => [nameOf(id, version), BYTES[id]]), ...(sums ? [['SHA256SUMS', 317]] : [])];
  const assets = names.map(([name, size]) => ({
    name, size, state: 'uploaded', browser_download_url: `https://github.com/PNRxA/lily-launcher/releases/download/v${version}/${name}`,
  }));
  return { tag_name: `v${version}`, draft: false, prerelease: false, assets, ...rest };
}
const good = () => [release('0.1.1')];
const cors = { 'access-control-allow-origin': '*' };
const json = (body) => (route) => route.fulfill({ json: body, headers: cors });
const fails = (status) => ({ api: (route) => route.fulfill({ status, json: {}, headers: cors }), expected: [`status of ${status}`] });

const tests = [];
const test = (name, run) => tests.push({ name, run });
let browser, origin;

/** Opens the page as a certain visitor, runs `check`, and then sees to it that nothing went wrong on the way. */
async function visit(options, check) {
  const {
    agent = AGENTS.windows, touch = 0, url = '/', init, waitFor = 'networkidle',
    api = json(good()), asks = 1, // how often GitHub is to be asked
    expected = [], // what may be in the console
    ...context
  } = options;
  const ctx = await browser.newContext({ userAgent: agent, viewport: { width: 1280, height: 800 }, ...context });
  const problems = [], requests = [];
  try {
    const page = await ctx.newPage();
    page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(m.text()));
    page.on('pageerror', (e) => problems.push(String(e)));
    page.on('request', (r) => requests.push(r.url()));
    await ctx.route((u) => u.origin !== origin, (route) => (route.request().url() === API ? api(route) : route.abort()));
    if (options.javaScriptEnabled !== false) {
      await page.addInitScript((points) => {
        Object.defineProperty(navigator, 'maxTouchPoints', { get: () => points });
        document.addEventListener('securitypolicyviolation', (e) => console.error(`CSP: ${e.violatedDirective} ${e.blockedURI}`));
      }, touch);
    }
    if (init) await page.addInitScript(init);
    await page.goto(origin + url, { waitUntil: waitFor });
    const result = await check(page, requests);
    const outside = requests.filter((u) => !u.startsWith(`${origin}/`));
    assert.deepEqual(outside, Array(asks).fill(API), 'requests to elsewhere');
    assert.deepEqual(problems.filter((p) => !expected.some((e) => p.includes(e))), [], 'errors in the console');
    return result;
  } finally {
    await ctx.close();
  }
}

const links = (page) => page.evaluate(() => ({
  os: document.documentElement.dataset.os,
  shown: [...document.querySelectorAll('.notice')].filter((n) => n.checkVisibility()).map((n) => n.className),
  sums: Object.fromEntries([...document.querySelectorAll('[data-sums]')].map((a) => [a.dataset.sums, `${a.textContent} ${a.href}`])),
  older: getComputedStyle(document.querySelector('.older')).visibility === 'visible',
  systems: [...document.querySelectorAll('[data-system]')].map((li) => {
    const button = li.querySelector('.button'), box = button.getBoundingClientRect();
    return {
      id: li.dataset.system, href: button.href, text: button.textContent.replace(/\s+/g, ' ').trim(),
      color: getComputedStyle(button).backgroundColor, width: box.width, height: box.height, top: box.top,
    };
  }),
}));

function isLive(system, version = '0.1.1') {
  assert.equal(system.href, `https://github.com/PNRxA/lily-launcher/releases/download/v${version}/${nameOf(system.id, version)}`);
  assert.equal(system.text, `Download for ${TITLES[system.id]} v${version} · ${SIZES[system.id]}`);
}
function isFallback(system) {
  assert.equal(system.href, LATEST);
  assert.equal(system.text, `Get it for ${TITLES[system.id]} On the release page`);
}
function areEqual(found) {
  assert.deepEqual(found.systems.map((s) => s.id), SYSTEMS);
  for (const key of ['color', 'width', 'height']) assert.equal(new Set(found.systems.map((s) => s[key])).size, 1, `different ${key}`);
}
async function allFallback(page) {
  const found = await links(page);
  assert.equal(found.systems.length, 3);
  found.systems.forEach(isFallback);
  SYSTEMS.forEach((id) => assert.equal(found.sums[id], sumsFallback(id)));
  assert.ok(found.older, 'no word about older releases');
}
const sumsFallback = (id) => `Checksums for ${TITLES[id]} (release page) ${LATEST}`;

/** Which version each system is to get, with the checksums of the same release; null for none. */
const gets = (wanted) => async (page) => {
  const found = await links(page);
  assert.equal(found.systems.length, 3);
  for (const system of found.systems) {
    const version = wanted[system.id];
    if (version) isLive(system, version);
    else isFallback(system);
    assert.equal(found.sums[system.id], version
      ? `Checksums for ${TITLES[system.id]} (v${version}) https://github.com/PNRxA/lily-launcher/releases/download/v${version}/SHA256SUMS`
      : sumsFallback(system.id));
  }
  assert.equal(found.older, !wanted.macos, 'the line about older releases');
};
const every = (version) => ({ windows: version, macos: version, linux: version });
const allLiveBut = (id) => gets({ ...every('0.1.1'), [id]: null });

// Systems

for (const id of SYSTEMS) {
  test(`${id}: its download comes first and stands out`, () => visit({ agent: AGENTS[id] }, async (page) => {
    const found = await links(page);
    assert.equal(found.os, id);
    assert.deepEqual(found.shown, []);
    const [first, ...others] = found.systems;
    assert.equal(first.id, id);
    for (const other of others) {
      assert.ok(first.top < other.top && first.width > other.width && first.height > other.height);
      assert.notEqual(first.color, other.color);
    }
    assert.equal(others[0].height, others[1].height);
    assert.equal(others[0].top, others[1].top);
    await gets(every('0.1.1'))(page);
  }));
}
test('a Windows laptop with a touchscreen is a computer', () => visit({ touch: 10 }, async (page) => assert.equal((await links(page)).os, 'windows')));

for (const id of ['android', 'androidTablet', 'iphone', 'oldIpad', 'ipados']) {
  test(`${id}: says that it is for computers, all three equal`, () => visit({ agent: AGENTS[id], touch: 5, viewport: { width: 390, height: 844 } }, async (page) => {
    const found = await links(page);
    assert.equal(found.os, 'mobile');
    assert.deepEqual(found.shown, ['notice for-mobile']);
    areEqual(found);
    await gets(every('0.1.1'))(page);
  }));
}
for (const id of ['chromeos', 'freebsd', 'armLinux', 'television', 'nothing']) {
  test(`${id}: unknown, all three equal`, () => visit({ agent: AGENTS[id] }, async (page) => {
    const found = await links(page);
    assert.equal(found.os, 'unknown');
    assert.deepEqual(found.shown, ['notice for-unknown']);
    areEqual(found);
  }));
}

// What GitHub may answer

test('without scripts: all three equal, to the release page', () => visit({ javaScriptEnabled: false, asks: 0 }, async (page) => {
  await allFallback(page);
  const found = await links(page);
  areEqual(found);
  assert.deepEqual(found.shown, ['notice for-unknown']);
}));
// The browser itself notes failed requests in the console; no page can prevent that.
test('403, the rate limit', () => visit(fails(403), allFallback));
test('404, no release', () => visit(fails(404), allFallback));
test('no connection', () => visit({ api: (route) => route.abort(), expected: ['ERR_FAILED'] }, allFallback));
test('no answer: gives up after 6 seconds, and a late one changes nothing', async () => {
  let pending;
  await visit({ api: (route) => { pending = route; }, waitFor: 'load' }, async (page) => {
    const gaveUp = page.waitForEvent('requestfailed', { timeout: 9000 });
    const began = Date.now();
    await allFallback(page);
    await gaveUp;
    assert.ok(Date.now() - began > 4000, 'gave up at once');
    await pending.fulfill({ json: good(), headers: cors }).catch(() => {});
    await page.waitForTimeout(200);
    await allFallback(page);
  });
});

const nonsense = {
  'not JSON': '<html>oops</html>', empty: '', null: 'null', 'an empty list': '[]', 'an object': JSON.stringify(good()[0]), 'no assets': '[{"tag_name":"v0.1.1"}]',
  'assets of the wrong kind': '[{"tag_name":"v0.1.1","assets":7}]', 'no version': JSON.stringify([{ assets: good()[0].assets }]),
  'markup as version': JSON.stringify([{ ...good()[0], tag_name: 'v0.1.1<img src=x>' }]), 'odd assets': '[{"tag_name":"v0.1.1","assets":[null,3,{},{"name":5}]}]',
};
for (const [name, body] of Object.entries(nonsense)) {
  test(`malformed: ${name}`, () => visit({ api: (route) => route.fulfill({ body, contentType: 'application/json', headers: cors }) }, allFallback));
}
for (const id of SYSTEMS) {
  test(`only the file for ${id} is missing`, () => {
    const answer = [release('0.1.1', SYSTEMS.filter((s) => s !== id))];
    return visit({ api: json(answer) }, allLiveBut(id));
  });
}
test('a file that is still being uploaded is left out', () => {
  const answer = good();
  answer[0].assets.find((a) => a.name === NAMES.linux).state = 'starter';
  return visit({ api: json(answer) }, allLiveBut('linux'));
});
test('without a size only the version is shown', () => {
  const answer = good();
  answer[0].assets.forEach((a) => { a.size = 'big'; });
  return visit({ api: json(answer) }, async (page) => assert.equal((await links(page)).systems[0].text, 'Download for Windows v0.1.1'));
});

// Which release

const noMac = ['windows', 'linux'];
for (const [name, answer, wanted] of [
  ['the newest has no Mac file yet', [release('0.1.2', noMac), release('0.1.1')], { ...every('0.1.2'), macos: '0.1.1' }],
  ['the Mac file is in both', [release('0.1.2'), release('0.1.1')], every('0.1.2')],
  ['three systems, three releases', [release('0.3.0', ['linux']), release('0.2.0', ['macos']), release('0.1.0', ['windows'])], { windows: '0.1.0', macos: '0.2.0', linux: '0.3.0' }],
  ['no release has a Mac file', [release('0.1.2', noMac), release('0.1.1', noMac)], { ...every('0.1.2'), macos: null }],
  ['0.10.0 is newer than 0.9.0, listed first', [release('0.10.0'), release('0.9.0')], every('0.10.0')],
  ['0.10.0 is newer than 0.9.0, listed last', [release('0.9.0'), release('0.10.0')], every('0.10.0')],
  ['1.0.0 is newer than 0.99.99', [release('0.99.99'), release('1.0.0'), release('0.100.0')], every('1.0.0')],
  ['the date does not matter', [release('0.1.1', SYSTEMS, { published_at: '2030-01-01T00:00:00Z' }), release('0.1.2', SYSTEMS, { published_at: '2020-01-01T00:00:00Z' })], every('0.1.2')],
  ['drafts and prereleases do not count', [release('0.4.0', SYSTEMS, { draft: true }), release('0.3.0', SYSTEMS, { prerelease: true }), release('0.2.0-rc.1'), release('0.1.1')], every('0.1.1')],
  ['only drafts and prereleases', [release('0.4.0', SYSTEMS, { draft: true }), release('0.3.0', SYSTEMS, { prerelease: true })], every(null)],
  ...[null, 7, 'v0.1.2', {}, { tag_name: 'v0.1.2' }, { tag_name: 'v0.1.2', assets: null }, { tag_name: 5, assets: [] }, { ...release('0.1.2'), tag_name: 'newest' }]
    .map((odd) => [`a malformed one in the middle: ${JSON.stringify(odd).slice(0, 40)}`, [release('0.1.3', ['linux']), odd, release('0.1.1')], { ...every('0.1.1'), linux: '0.1.3' }]),
]) test(`releases: ${name}`, () => visit({ api: json(answer) }, gets(wanted)));

test('releases: files with the address of another release are left out', () => {
  const answer = [release('0.1.2'), release('0.1.1')];
  answer[0].assets = release('0.1.1').assets.map((a) => ({ ...a, name: a.name.replace('0.1.1', '0.1.2') }));
  answer[0].assets.push(...release('0.1.0').assets);
  return visit({ api: json(answer) }, gets(every('0.1.1')));
});
test('checksums: without a list, the page of that release', () => visit({ api: json([release('0.1.2', noMac, { sums: false }), release('0.1.1')]) }, async (page) => {
  const { sums, systems } = await links(page);
  systems.forEach((s) => isLive(s, s.id === 'macos' ? '0.1.1' : '0.1.2'));
  assert.deepEqual(sums, {
    windows: 'Checksums for Windows (page of v0.1.2) https://github.com/PNRxA/lily-launcher/releases/tag/v0.1.2',
    macos: `Checksums for macOS (v0.1.1) ${FILES}SHA256SUMS`,
    linux: 'Checksums for Linux (page of v0.1.2) https://github.com/PNRxA/lily-launcher/releases/tag/v0.1.2',
  });
}));
test('the word about older releases leads to all of them', () => visit({ javaScriptEnabled: false, asks: 0 }, async (page) => {
  assert.equal(await page.locator('.older').isVisible(), true);
  assert.equal(await page.locator('.older a').getAttribute('href'), 'https://github.com/PNRxA/lily-launcher/releases');
}));

for (const url of [
  `https://example.com/${NAMES.windows}`,
  `http://github.com/PNRxA/lily-launcher/releases/download/v0.1.1/${NAMES.windows}`,
  `https://github.com.example.com/PNRxA/lily-launcher/releases/download/v0.1.1/${NAMES.windows}`,
  `https://github.com@example.com/PNRxA/lily-launcher/releases/download/v0.1.1/${NAMES.windows}`,
  `https://github.com/someone/lily-launcher/releases/download/v0.1.1/${NAMES.windows}`,
  `https://github.com/PNRxA/lily-launcher/releases/download/../../../../someone/x/${NAMES.windows}`,
  `https://github.com/PNRxA/lily-launcher/releases/download/%2e%2e/%2e%2e/${NAMES.windows}`,
  `https://github.com/PNRxA/lily-launcher/releases/download/v0.1.0/${NAMES.windows}`,
  `https://github.com/PNRxA/lily-launcher/releases/download/v0.1.1/../v0.1.0/${NAMES.windows}`,
  `${FILES}something-else.exe`,
  `javascript:alert(1)//${FILES}${NAMES.windows}`,
]) {
  test(`hostile address: ${url}`, () => {
    const answer = good();
    answer[0].assets.find((a) => a.name === NAMES.windows).browser_download_url = url;
    return visit({ api: json(answer) }, allLiveBut('windows'));
  });
}

test('a good answer is kept for a while, and not for longer', () => visit({ asks: 2 }, async (page, requests) => {
  const asked = () => requests.filter((u) => u === API).length;
  await page.reload({ waitUntil: 'networkidle' });
  await gets(every('0.1.1'))(page);
  assert.equal(asked(), 1);
  await page.evaluate(() => {
    const [key] = Object.keys(sessionStorage);
    sessionStorage.setItem(key, JSON.stringify({ ...JSON.parse(sessionStorage.getItem(key)), at: Date.now() - 11 * 60 * 1000 }));
  });
  await page.reload({ waitUntil: 'networkidle' });
  assert.equal(asked(), 2);
}));
// Each of them would be fresh. Only a sound one may be used; otherwise GitHub is asked.
const kept = (found) => ['lily-launcher-downloads', { at: Date.now(), found }];
const file = { tag: 'v9.9.9', name: nameOf('windows', '9.9.9'), size: 5770487, sums: true };
for (const [name, [key, value]] of Object.entries({
  'the answer of the former script': ['lily-launcher-release', { at: Date.now(), answer: { tag_name: 'v9.9.9', assets: release('9.9.9').assets } }],
  'the same under the new key': ['lily-launcher-downloads', { at: Date.now(), answer: { tag_name: 'v9.9.9', assets: release('9.9.9').assets } }],
  'a tag that leads elsewhere': kept({ windows: { ...file, tag: '../../../../someone/x' } }),
  'a file name that leads elsewhere': kept({ windows: { ...file, name: `lily-launcher-/../../../${file.name}` } }),
  'a file for another system': kept({ windows: { ...file, name: nameOf('linux', '9.9.9') } }),
  'a system that does not exist': kept({ amiga: file }),
  'something else': kept({ windows: null }),
  'nothing': ['lily-launcher-downloads', null],
})) {
  const init = `if (!sessionStorage.length) sessionStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(JSON.stringify(value))})`;
  test(`kept from before: ${name}`, () => visit({ init }, gets(every('0.1.1'))));
}
test('kept from before: a sound one is used, and holds no more than needed', async () => {
  const init = `sessionStorage.setItem('lily-launcher-downloads', ${JSON.stringify(JSON.stringify(kept({ windows: file })[1]))})`;
  await visit({ init, asks: 0 }, gets({ windows: '9.9.9' }));
  await visit({}, async (page) => {
    const stored = await page.evaluate(() => Object.entries(sessionStorage).map(([k, v]) => [k, JSON.parse(v).found]));
    assert.deepEqual(stored, [['lily-launcher-downloads', Object.fromEntries(SYSTEMS.map((id) => [id, { tag: 'v0.1.1', name: NAMES[id], size: BYTES[id], sums: true }]))]]);
  });
});
test('works without URL.canParse, as in Safari on macOS 11 and 12', () => visit({ init: () => { delete URL.canParse; } }, gets(every('0.1.1'))));
test('storage that throws does no harm', () => visit({
  init: () => Object.defineProperty(window, 'sessionStorage', { get() { throw new DOMException('no', 'SecurityError'); } }),
}, allLiveBut('none')));

// Looks

const WIDTHS = [320, 390, 768, 1000, 1440, 2560];
async function fits(page, width) {
  const found = await page.evaluate((limit) => {
    const out = [];
    // Compared with the real width: a page that is too wide makes phones zoom out, and all else with it.
    if (document.documentElement.scrollWidth > limit) out.push(`the page is ${document.documentElement.scrollWidth} wide`);
    for (const e of document.body.querySelectorAll('*')) {
      if (e.closest('.pond, .sprite, .skip, .verb, .unseen, pre code')) continue;
      const box = e.getBoundingClientRect(), style = getComputedStyle(e);
      if (box.width && (box.right > limit + 0.5 || box.left < -0.5)) out.push(`${e.tagName}.${e.className} from ${box.left} to ${box.right}`);
      if (style.display !== 'inline' && !e.matches('pre, .shot, .hero, main, footer') && e.scrollWidth > e.clientWidth + 1) out.push(`${e.tagName}.${e.className} is too full`);
    }
    return out;
  }, width);
  assert.deepEqual(found, [], `${width} px`);
  if (width >= 390) assert.equal(await page.evaluate(() => {
    const h1 = document.querySelector('h1');
    return Math.round(h1.offsetHeight / parseFloat(getComputedStyle(h1).lineHeight));
  }), 1, `lines of the headline at ${width} px`);
}
for (const os of ['windows', 'android']) {
  for (const width of WIDTHS) {
    test(`${width} px, ${os}: nothing sticks out or is cut off`, () => visit({ agent: AGENTS[os], viewport: { width, height: 800 } }, (page) => fits(page, width)));
  }
}
for (const { url } of GAMES) {
  test(`${url}: nothing sticks out or is cut off, at any width`, () => visit({ url, asks: 0 }, async (page) => {
    for (const width of [...WIDTHS, 700, 860, 1100]) {
      await page.setViewportSize({ width, height: 800 });
      await fits(page, width);
    }
  }));
}
for (const width of [620, 768, 960, 1440]) {
  test(`the tiles leave no hole in the last row, ${width} px`, () => visit({ viewport: { width, height: 800 } }, async (page) => {
    const [list, last, before] = await page.evaluate(() => ['.library', '.library .more', '.library li:nth-last-child(2)'].map((s) => document.querySelector(s).getBoundingClientRect().toJSON()));
    assert.ok(Math.abs(last.right - list.right) < 1, 'a hole at its right');
    assert.ok(last.top < before.bottom || Math.abs(last.left - list.left) < 1, 'a hole at its left');
  }));
}
for (const [os, answer] of [['windows', good()], ['macos', [release('0.1.2', noMac, { sums: false }), release('0.1.1')]]])
for (const width of [320, 390, 480, 641, 1000, 1301, 1440]) test(`nothing jumps when the answer arrives, ${width} px, ${os}`, () => {
  let pending;
  const init = () => {
    window.jumps = 0;
    new PerformanceObserver((list) => list.getEntries().forEach((e) => { window.jumps += e.value; })).observe({ type: 'layout-shift', buffered: true });
  };
  return visit({ api: (route) => { pending = route; }, waitFor: 'load', init, agent: AGENTS[os], viewport: { width, height: 800 } }, async (page) => {
    await page.evaluate(() => document.fonts.ready);
    const measure = () => page.evaluate(() => [...document.querySelectorAll('main *:not(.verb, .verb *, .detail, [data-sums] *)')].map((e) => {
      const box = e.getBoundingClientRect();
      return [box.top, box.height];
    }));
    await allFallback(page);
    const before = await measure();
    await json(answer)(pending);
    await page.waitForFunction(() => document.querySelector('[data-verb]').textContent === 'Download');
    const moved = (await measure()).filter((box, i) => String(box) !== String(before[i]));
    assert.equal(moved.length, 0, `${moved.length} elements moved, the first to ${moved[0]}`);
    const jumps = await page.evaluate(() => window.jumps);
    assert.ok(jumps < 0.02, `layout shift ${jumps}`);
  });
});
test('no motion for those who do not want any', async () => {
  const animations = (page) => page.evaluate(() => document.getAnimations().length);
  assert.ok(await visit({ reducedMotion: 'no-preference' }, animations) > 0);
  assert.equal(await visit({ reducedMotion: 'reduce' }, animations), 0);
});

// Accessibility

for (const [url, os, asks] of [['/', 'windows', 1], ['/', 'android', 1], ['/404.html', 'windows', 0], ...GAMES.map((g) => [g.url, 'windows', 0])]) {
  test(`contrast of all text, ${url} on ${os}`, () => visit({ url, agent: AGENTS[os], asks, reducedMotion: 'reduce' }, async (page) => {
    const { low, count } = await page.evaluate(() => {
      const parse = (c) => { const [r, g, b, a = 1] = c.match(/[\d.]+/g).map(Number); return [r, g, b, a]; };
      const over = (top, below) => below.slice(0, 3).map((v, i) => top[i] * top[3] + v * (1 - top[3]));
      const light = (c) => c.slice(0, 3).map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
        .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
      const low = [];
      let count = 0;
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const e = walker.currentNode.parentElement;
        if (!walker.currentNode.data.trim() || !e.checkVisibility()) continue;
        const layers = [];
        // The background colour of the body is the lighter end of its gradient, so the worse one for light text.
        for (let p = e, solid = false; p && !solid; p = p.parentElement) {
          const background = parse(getComputedStyle(p).backgroundColor);
          // The leaves on the water: as light as they get where an edge crosses.
          if (p.querySelector(':scope > .pond')) layers.push([143, 214, 160, 0.22]);
          if (background[3]) layers.push(background);
          solid = background[3] === 1;
        }
        const below = layers.reverse().reduce((b, l) => over(l, b), [255, 255, 255]);
        const style = getComputedStyle(e);
        const [a, b] = [light(over(parse(style.color), below)), light(below)].sort((x, y) => y - x);
        const ratio = (a + 0.05) / (b + 0.05);
        const size = parseFloat(style.fontSize);
        const needed = size >= 24 || (size >= 18.66 && style.fontWeight >= 700) ? 3 : 4.5;
        count++;
        if (ratio < needed) low.push(`${ratio.toFixed(2)}: ${walker.currentNode.data.trim().slice(0, 40)}`);
      }
      return { low, count };
    });
    assert.deepEqual(low, []);
    assert.ok(count > (url === '/404.html' ? 2 : url === '/' ? 60 : 50), `only ${count} texts`);
  }));
}
const structure = async (page) => {
  const { levels, ...rest } = await page.evaluate(() => {
    const all = (s) => [...document.querySelectorAll(s)];
    const ids = all('[id]').map((e) => e.id);
    return {
      title: document.title,
      brand: document.querySelector('.brand').textContent,
      h1: all('h1').map((h) => h.textContent),
      lang: document.documentElement.lang,
      games: all('.library h3').map((h) => h.textContent),
      levels: all('h1, h2, h3, h4').map((h) => Number(h.tagName[1])),
      landmarks: ['header', 'nav', 'main', 'footer'].map((s) => all(s).length),
      twice: ids.filter((id, i) => ids.indexOf(id) !== i),
      wrong: [
        ...all('a, button').filter((e) => !e.textContent.trim() && !e.getAttribute('aria-label')),
        ...all('img').filter((i) => !i.hasAttribute('alt') || !i.getAttribute('width') || !i.getAttribute('height')),
        ...all('[aria-labelledby]').filter((e) => !document.getElementById(e.getAttribute('aria-labelledby'))),
        ...all('[style], style, script:not([src])'),
      ].map((e) => e.outerHTML),
    };
  });
  levels.forEach((level, i) => assert.ok(level <= (levels[i - 1] ?? 0) + 1, 'a heading level is skipped'));
  return rest;
};
test('structure: titles, language, headings, names, pictures, landmarks', () => visit({}, async (page) => {
  assert.deepEqual(await structure(page), {
    title: 'Mutable Games', brand: 'Mutable Games', h1: ['Lily Launcher'], lang: 'en-GB',
    games: ['Lanterns Below', 'Tumblefire', 'Hearthmoor', 'Dassie Bay', 'Tusk & Tide', 'Knellwake', 'More to come'],
    landmarks: [1, 1, 1, 1], twice: [], wrong: [],
  });
}));
for (const { url, slug, repo, title, tagline } of GAMES) {
  test(`${url}: structure, words for other sites, links`, () => visit({ url, asks: 0 }, async (page) => {
    assert.deepEqual(await structure(page), {
      title: `${title} – Mutable Games`, brand: 'Mutable Games', h1: [title], lang: 'en-GB', games: [], landmarks: [1, 1, 1, 1], twice: [], wrong: [],
    });
    const found = await page.evaluate(() => {
      const all = (s, name) => [...document.querySelectorAll(s)].map((e) => e.getAttribute(name));
      const meta = (name) => document.querySelector(`meta[property="og:${name}"]`).content;
      return {
        lede: document.querySelector('.lede').textContent, canonical: document.querySelector('link[rel="canonical"]').href,
        og: ['title', 'url', 'image', 'image:width', 'image:height'].map(meta), described: document.querySelector('meta[name="description"]').content.length,
        button: all('.hero .button', 'href'), links: all('.hero .links a', 'href'), others: all('.others a', 'href'),
        unnamed: [...document.querySelectorAll('main img[alt=""]')].filter((i) => !i.closest('.others a')).length,
        scripts: document.scripts.length, cover: document.querySelector('.shot img').loading,
        pictures: [...document.querySelectorAll('.gallery img')].map((i) => i.loading),
        captions: [...document.querySelectorAll('.gallery figcaption')].filter((c) => c.textContent.trim()).length,
      };
    });
    const { described, pictures, captions, ...rest } = found;
    assert.deepEqual(rest, {
      lede: tagline, canonical: `https://mutablegames.com${url}`,
      og: [title, `https://mutablegames.com${url}`, `https://mutablegames.com/img/${slug}/og.jpg`, '1200', '630'],
      button: ['/#download'], links: [`https://github.com/PNRxA/${repo}/releases`, `https://github.com/PNRxA/${repo}`],
      others: GAMES.filter((g) => g.url !== url).map((g) => g.url), unnamed: 0, scripts: 0, cover: 'auto',
    });
    assert.ok(described > 60 && described < 170, `a description of ${described} letters`);
    assert.ok(pictures.length >= 4, `${pictures.length} pictures`);
    assert.ok(pictures.every((loading) => loading === 'lazy'), 'pictures far down are to wait');
    assert.equal(captions, pictures.length);
  }));
}
test('Knellwake is marked as alpha, beside its title and not in it, and no other game is', () => visit({}, async (page) => {
  const stages = () => page.evaluate(() => [...document.querySelectorAll('.stage')].map((e) => [e.parentElement.querySelector('h1, h3').textContent, e.textContent, e.checkVisibility()]));
  assert.deepEqual(await stages(), [['Knellwake', 'Alpha', true]]);
  const link = page.getByRole('link', { name: 'Knellwake', exact: true });
  assert.equal(await link.evaluate((a) => document.getElementById(a.getAttribute('aria-describedby')).textContent), 'Alpha');
  for (const { url, title } of GAMES) {
    await page.goto(origin + url);
    assert.deepEqual(await stages(), title === 'Knellwake' ? [['Knellwake', 'Alpha', true]] : [], url);
    const facts = await page.locator('.facts').textContent();
    assert.equal(/Alpha\. It is early, and things will change\./.test(facts), title === 'Knellwake', url);
  }
}));
test('Knellwake: every picture of the next update says that it is one', () => visit({ url: '/games/knellwake/', asks: 0 }, async (page) => {
  const captions = (title) => page.locator(`section[aria-labelledby="${title}"] figcaption`).allTextContents();
  const [now, next] = [await captions('seen-title'), await captions('next-title')];
  assert.deepEqual([now.length, next.length], [4, 4]);
  assert.ok(next.every((c) => c.startsWith('Next update: ')) && !now.some((c) => /update/i.test(c)));
}));
test('the launcher\'s window shows the same games as the cards, and is only a picture', () => visit({}, async (page) => {
  const found = await page.evaluate(() => {
    const read = (s, title) => [...document.querySelectorAll(s)].map((e) => [title, 'p'].map((t) => e.querySelector(t).textContent).concat(e.querySelector('img').getAttribute('src')));
    const shown = document.querySelector('.window');
    return {
      tiles: read('.window .tile', 'strong'), cards: read('.library li:not(.more)', 'h3'),
      role: shown.getAttribute('role'), named: shown.getAttribute('aria-label').length > 40, selectable: getComputedStyle(shown.querySelector('p')).userSelect,
      controls: shown.querySelectorAll('a, button, input, [tabindex], h1, h2, h3, h4, [id]').length, late: shown.querySelectorAll('[loading="lazy"]').length,
      numbers: shown.textContent.match(/v\d|\d\s*[KMG]B|\d[.,]\d/g),
    };
  });
  const { tiles, cards, ...rest } = found;
  assert.equal(tiles.length, GAMES.length);
  assert.deepEqual(tiles, cards);
  assert.deepEqual(rest, { role: 'img', named: true, selectable: 'none', controls: 0, late: 0, numbers: null });
}));
test('the launcher\'s window: no text is cut off and the flower covers no button, with one more game, too', () => visit({}, async (page) => {
  for (const more of [false, true]) {
    if (more) await page.evaluate(() => { const tile = document.querySelector('.tile'); tile.parentElement.append(tile.cloneNode(true)); });
    for (const width of [...WIDTHS, 480, 560, 561]) {
      await page.setViewportSize({ width, height: 800 });
      const wrong = await page.evaluate(() => {
        const edge = document.querySelector('.window').getBoundingClientRect(), flower = document.querySelector('.bloom').getBoundingClientRect();
        const parts = [...document.querySelectorAll('.window :is(strong, p, small, .tile span)')].filter((e) => e.checkVisibility() && e.getBoundingClientRect().top < edge.bottom);
        const covered = (box) => box.right > flower.left && box.bottom > flower.top;
        return parts.filter((e) => e.scrollWidth > e.clientWidth + 1 || (e.matches('p') && e.getBoundingClientRect().bottom > e.nextElementSibling.getBoundingClientRect().top + 1)
          || (e.matches('span') && covered(e.getBoundingClientRect()))).map((e) => e.textContent);
      });
      assert.deepEqual(wrong, [], `${width} px${more ? ', one more game' : ''}`);
    }
  }
}));
test('every card leads to the page of its game, wherever one clicks', () => visit({}, async (page) => {
  const cards = await page.evaluate(() => [...document.querySelectorAll('.library li:not(.more)')].map((li) => ({
    links: [...li.querySelectorAll('a')].map((a) => a.getAttribute('href')), title: li.querySelector('h3').textContent, tagline: li.querySelector('p').textContent,
    reached: ['img', 'h3', 'p'].map((s) => {
      const part = li.querySelector(s);
      part.scrollIntoView({ behavior: 'instant', block: 'center' });
      const box = part.getBoundingClientRect();
      return document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2).closest('a')?.getAttribute('href');
    }),
  })));
  assert.deepEqual(cards, GAMES.map(({ url, title, tagline }) => ({ links: [url], title, tagline, reached: [url, url, url] })));
}));
/** Goes through the page with the Tab key, and sees to it that one always sees where one is. */
async function tabThrough(page) {
  const stops = [];
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press('Tab');
    const stop = await page.evaluate(() => {
      const e = document.activeElement, box = e.getBoundingClientRect(), style = getComputedStyle(e);
      return e !== document.body && {
        tag: e.tagName, text: e.textContent.replace(/\s+/g, ' ').trim(),
        visible: style.outlineStyle === 'solid' && parseFloat(style.outlineWidth) >= 2 && box.bottom > 0 && box.top < innerHeight,
      };
    });
    if (!stop) break;
    stops.push(stop);
    if (i === 0) assert.equal(stop.text, 'Skip to content');
  }
  assert.deepEqual(stops.filter((s) => !s.visible), []);
  return stops;
}
test('keyboard: skip link first, own system next, focus always visible, code boxes reachable', () => visit({ agent: AGENTS.linux, viewport: { width: 320, height: 800 }, reducedMotion: 'reduce' }, async (page) => {
  const stops = await tabThrough(page);
  const cards = stops.filter((s) => GAMES.some((g) => g.title === s.text));
  assert.deepEqual(cards.map((s) => s.text), GAMES.map((g) => g.title));
  assert.deepEqual(stops.filter((s) => s.text.startsWith('Download for')).map((s) => s.text.split(' ')[2]), ['Linux', 'Windows', 'macOS']);
  assert.equal(stops.filter((s) => s.tag === 'PRE').length, 3);
  await page.locator('.skip').focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'main');
}));
test('keyboard on the page of a game', () => visit({ url: GAMES[1].url, asks: 0, viewport: { width: 320, height: 800 }, reducedMotion: 'reduce' }, async (page) => {
  const stops = await tabThrough(page);
  assert.ok(stops.some((s) => s.text.startsWith('Get Lily Launcher')));
  assert.deepEqual(stops.filter((s) => GAMES.some((g) => g.title === s.text)).length, GAMES.length - 1);
}));
for (const url of ['/', ...GAMES.map((g) => g.url)]) {
  test(`targets are large enough, ${url}`, () => visit({ url, asks: url === '/' ? 1 : 0, agent: AGENTS.android, viewport: { width: 320, height: 800 } }, async (page) => {
    const small = await page.evaluate(() => [...document.querySelectorAll('.button, nav a, .links a, .brand, .others a')]
      .map((a) => [a.textContent.trim(), a.getBoundingClientRect()]).filter(([, box]) => box.height < 43.5 || box.width < 43.5).map(([name, box]) => `${name}: ${box.width} × ${box.height}`));
    assert.deepEqual(small, []);
  }));
}

// Files

test('everything the pages refer to is there', async () => {
  const there = async (url, by) => assert.equal((await fetch(origin + url)).status, 200, `${by}: ${url}`);
  const home = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8');
  const repos = ['lily-launcher', 'mutablegames-website', ...GAMES.map((g) => g.repo)].join('|');
  const outside = new RegExp(`^https://(github\\.com/PNRxA(/(${repos})(/releases(/latest)?|/blob/main/docs/[A-Za-z]+\\.md|#[a-z-]+)?)?|mutablegames\\.com/(games/[a-z-]+/)?)$`);
  for (const file of ['index.html', '404.html', ...GAMES.map((g) => `games/${g.slug}/index.html`)]) {
    const html = fs.readFileSync(path.join(PUBLIC, file), 'utf8');
    const all = (pattern) => [...html.matchAll(pattern)].map((m) => m[1]);
    const ids = new Set(all(/\sid="([^"]+)"/g));
    const values = [...all(/\s(?:href|src)="([^"]+)"/g), ...all(/content="https:\/\/mutablegames\.com(\/[^"]*)"/g)];
    for (const set of all(/\ssrcset="([^"]+)"/g)) values.push(...set.split(',').map((s) => s.trim().split(' ')[0]));
    assert.ok(values.length > 3);
    for (const value of values) {
      if (value.startsWith('#')) assert.ok(ids.has(value.slice(1)), `${file}: ${value}`);
      else if (value.startsWith('/#')) assert.ok(home.includes(` id="${value.slice(2)}"`), `${file}: ${value}`);
      else if (value.startsWith('/')) await there(value, file);
      else assert.match(value, outside, file);
    }
  }
  const css = fs.readFileSync(path.join(PUBLIC, 'style.css'), 'utf8');
  for (const [, url] of css.matchAll(/url\("([^"]+)"\)/g)) await there(url, 'style.css');
});
test('the site map has every page, and nothing else', () => {
  const listed = [...fs.readFileSync(path.join(PUBLIC, 'sitemap.xml'), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.deepEqual(listed, ['/', ...GAMES.map((g) => g.url)].map((url) => `https://mutablegames.com${url}`));
  assert.deepEqual(fs.readdirSync(path.join(PUBLIC, 'games')).sort(), GAMES.map((g) => g.slug).sort());
});
test('without the slash at the end, one is led to the page', async () => {
  for (const { url } of GAMES) {
    const response = await fetch(origin + url.slice(0, -1), { redirect: 'manual' });
    assert.deepEqual([response.status, response.headers.get('location')], [308, url]);
  }
});
test('the pictures for shared links are JPEGs of 1200 × 630', () => visit({ url: '/404.html', asks: 0 }, async (page) => {
  for (const url of ['/img/og.jpg', ...GAMES.map((g) => `/img/${g.slug}/og.jpg`)]) {
    assert.equal((await fetch(origin + url)).headers.get('content-type'), 'image/jpeg', url);
    assert.deepEqual(await page.evaluate(async (src) => {
      const picture = Object.assign(new Image(), { src });
      await picture.decode();
      return [picture.naturalWidth, picture.naturalHeight];
    }, url), [1200, 630], url);
  }
}));
test('no picture of a game is too heavy', () => {
  for (const { slug } of GAMES) for (const file of fs.readdirSync(path.join(PUBLIC, 'img', slug))) {
    const { size } = fs.statSync(path.join(PUBLIC, 'img', slug, file));
    assert.ok(size <= 256 * 1024, `${slug}/${file}: ${size}`);
  }
});
for (const url of ['/', ...GAMES.map((g) => g.url)]) test(`fonts and pictures arrive, in the size and shape that the page says, ${url}`, () => visit({ url, asks: url === '/' ? 1 : 0 }, async (page) => {
  await page.evaluate(() => document.querySelectorAll('img').forEach((i) => { i.loading = 'eager'; }));
  await page.waitForLoadState('networkidle');
  const found = await page.evaluate(async () => {
    const wrong = [];
    for (const e of document.querySelectorAll('img[srcset], source')) {
      const img = e.matches('img') ? e : e.parentElement.querySelector('img');
      for (const part of e.srcset.split(',')) {
        const [src, width] = part.trim().split(' ');
        const real = Object.assign(new Image(), { src });
        await real.decode();
        if (`${real.naturalWidth}w` !== width || Math.abs(real.naturalWidth / real.naturalHeight - img.getAttribute('width') / img.getAttribute('height')) > 0.01) wrong.push(src);
      }
    }
    await document.fonts.ready;
    return {
      wrong, broken: [...document.images].filter((i) => !i.naturalWidth).map((i) => i.src),
      fonts: [...document.fonts].filter((f) => f.status === 'loaded' && !f.family.includes('stand-in')).length,
    };
  });
  assert.deepEqual(found, { wrong: [], broken: [], fonts: 3 });
}));
test('a page that is not there', async () => {
  const response = await fetch(`${origin}/no/such/page`);
  assert.equal(response.status, 404);
  await visit({ url: '/no/such/page', asks: 0, expected: ['status of 404'] }, async (page) => {
    assert.equal(await page.title(), 'Page not found – Mutable Games');
    assert.equal(await page.locator('a[href="/"]').count(), 1);
  });
});
test('headers', () => {
  const page = headersFor('/');
  const policy = page['content-security-policy'];
  assert.match(policy, /default-src 'none'/);
  assert.match(policy, /connect-src https:\/\/api\.github\.com(;|$)/);
  assert.match(policy, /frame-ancestors 'none'/);
  assert.doesNotMatch(policy, /unsafe|\*|data:/);
  assert.equal(page['x-content-type-options'], 'nosniff');
  assert.ok(page['referrer-policy']);
  for (const url of ['/', '/style.css', '/site.js', ...GAMES.map((g) => g.url)]) assert.equal(headersFor(url)['cache-control'], 'public, max-age=0, must-revalidate');
  for (const font of fs.readdirSync(path.join(PUBLIC, 'fonts')).filter((f) => f.endsWith('.woff2'))) {
    assert.match(font, /\.[0-9a-f]{8}\.woff2$/);
    assert.match(headersFor(`/fonts/${font}`)['cache-control'], /immutable/);
  }
  for (const { url } of GAMES) assert.equal(headersFor(url)['content-security-policy'], policy);
  assert.doesNotMatch(headersFor('/img/lily.svg')['cache-control'], /immutable/);
});
test('no bells in what is said about Knellwake: it has none any more', () => {
  for (const file of ['index.html', 'games/knellwake/index.html']) {
    const text = fs.readFileSync(path.join(PUBLIC, file), 'utf8');
    assert.doesNotMatch(text, /\b(bells?|toll(s|ed|ing)?|peal(s|ed|ing)?|belfr(y|ies)|clappers?)\b/i, file);
  }
});
test('no version, address or mail in what is published', () => {
  for (const file of fs.readdirSync(PUBLIC, { recursive: true }).filter((f) => /\.(html|js|css|xml|svg)$|robots|_headers/.test(f))) {
    const text = fs.readFileSync(path.join(PUBLIC, file), 'utf8');
    assert.doesNotMatch(text, /releases\/(download\/v?\d|tag)|lily-launcher-\d/, file);
    if (file.endsWith('.html')) assert.doesNotMatch(text, /\bv?\d+\.\d+\.\d+\b/, file);
    assert.doesNotMatch(text, /\w@[\w-]+\.\w|\b\d{1,3}(\.\d{1,3}){3}\b/, file);
  }
});

(async () => {
  const served = await start();
  origin = served.origin;
  browser = await chromium.launch();
  const wanted = tests.filter((t) => t.name.includes(process.argv[2] ?? ''));
  let failed = 0;
  const results = [];
  const queue = [...wanted.entries()];
  // Each test has a browser context of its own, so they do not notice each other.
  await Promise.all(Array.from({ length: Math.min(4, os.availableParallelism()) }, async () => {
    for (let next; (next = queue.shift());) {
      const [i, { name, run }] = next;
      results[i] = await (async () => run())().then(() => `ok    ${name}`, (error) => {
        failed++;
        return `FAIL  ${name}\n      ${String(error.message).split('\n').join('\n      ')}`;
      });
    }
  }));
  console.log(results.join('\n'));
  await browser.close();
  served.server.close();
  console.log(`\n${wanted.length - failed} of ${wanted.length} passed`);
  process.exitCode = failed || !wanted.length ? 1 : 0;
})();
