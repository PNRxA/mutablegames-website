// Tests the site as it is served: node tests/test.js [part of a name]
// Needs Playwright with Chromium, nothing else. GitHub is never asked; its answers are made up here.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { start, headersFor, PUBLIC } = require('./serve.js');

const LATEST = 'https://github.com/PNRxA/lily-launcher/releases/latest';
const API = 'https://api.github.com/repos/PNRxA/lily-launcher/releases/latest';
const FILES = 'https://github.com/PNRxA/lily-launcher/releases/download/v0.1.1/';
const NAMES = {
  windows: 'lily-launcher-0.1.1-windows-x86_64.zip',
  macos: 'lily-launcher-0.1.1-macos-universal.zip',
  linux: 'lily-launcher-0.1.1-linux-x86_64.tar.gz',
};
const SIZES = { windows: '5.8 MB', macos: '11.3 MB', linux: '7.7 MB' };
const TITLES = { windows: 'Windows', macos: 'macOS', linux: 'Linux' };
const SYSTEMS = Object.keys(NAMES);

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

const asset = (name, size) => ({ name, size, state: 'uploaded', browser_download_url: FILES + name });
const good = () => ({
  tag_name: 'v0.1.1',
  assets: [asset(NAMES.linux, 7705981), asset(NAMES.macos, 11318044), asset(NAMES.windows, 5770487), asset('SHA256SUMS', 317)],
});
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
  sums: [...document.querySelectorAll('[data-asset="SHA256SUMS"]')].map((a) => a.href),
  systems: [...document.querySelectorAll('[data-system]')].map((li) => {
    const button = li.querySelector('.button'), box = button.getBoundingClientRect();
    return {
      id: li.dataset.system, href: button.href, text: button.textContent.replace(/\s+/g, ' ').trim(),
      color: getComputedStyle(button).backgroundColor, width: box.width, height: box.height, top: box.top,
    };
  }),
}));

function isLive(system) {
  assert.equal(system.href, FILES + NAMES[system.id]);
  assert.equal(system.text, `Download for ${TITLES[system.id]} v0.1.1 · ${SIZES[system.id]}`);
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
  found.systems.forEach(isFallback);
  assert.deepEqual(found.sums, [LATEST, LATEST]);
}
const allLiveBut = (id) => async (page) => (await links(page)).systems.forEach((s) => (s.id === id ? isFallback(s) : isLive(s)));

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
    found.systems.forEach(isLive);
    assert.deepEqual(found.sums, [`${FILES}SHA256SUMS`, `${FILES}SHA256SUMS`]);
  }));
}
test('a Windows laptop with a touchscreen is a computer', () => visit({ touch: 10 }, async (page) => assert.equal((await links(page)).os, 'windows')));

for (const id of ['android', 'androidTablet', 'iphone', 'oldIpad', 'ipados']) {
  test(`${id}: says that it is for computers, all three equal`, () => visit({ agent: AGENTS[id], touch: 5, viewport: { width: 390, height: 844 } }, async (page) => {
    const found = await links(page);
    assert.equal(found.os, 'mobile');
    assert.deepEqual(found.shown, ['notice for-mobile']);
    areEqual(found);
    found.systems.forEach(isLive);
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
  'not JSON': '<html>oops</html>', empty: '', null: 'null', 'a list': '[]', 'no assets': '{"tag_name":"v0.1.1"}',
  'assets of the wrong kind': '{"tag_name":"v0.1.1","assets":7}', 'no version': JSON.stringify({ assets: good().assets }),
  'markup as version': JSON.stringify({ ...good(), tag_name: 'v1.0.0<img src=x>' }), 'odd assets': '{"tag_name":"v0.1.1","assets":[null,3,{},{"name":5}]}',
};
for (const [name, body] of Object.entries(nonsense)) {
  test(`malformed: ${name}`, () => visit({ api: (route) => route.fulfill({ body, contentType: 'application/json', headers: cors }) }, allFallback));
}
for (const id of SYSTEMS) {
  test(`only the file for ${id} is missing`, () => {
    const answer = good();
    answer.assets = answer.assets.filter((a) => a.name !== NAMES[id]);
    return visit({ api: json(answer) }, allLiveBut(id));
  });
}
test('a file that is still being uploaded is left out', () => {
  const answer = good();
  answer.assets[0].state = 'starter';
  return visit({ api: json(answer) }, allLiveBut('linux'));
});
test('without a size only the version is shown', () => {
  const answer = good();
  answer.assets.forEach((a) => { a.size = 'big'; });
  return visit({ api: json(answer) }, async (page) => assert.equal((await links(page)).systems[0].text, 'Download for Windows v0.1.1'));
});

for (const url of [
  `https://example.com/${NAMES.windows}`,
  `http://github.com/PNRxA/lily-launcher/releases/download/v0.1.1/${NAMES.windows}`,
  `https://github.com.example.com/PNRxA/lily-launcher/releases/download/v0.1.1/${NAMES.windows}`,
  `https://github.com@example.com/PNRxA/lily-launcher/releases/download/v0.1.1/${NAMES.windows}`,
  `https://github.com/someone/lily-launcher/releases/download/v0.1.1/${NAMES.windows}`,
  `https://github.com/PNRxA/lily-launcher/releases/download/../../../../someone/x/${NAMES.windows}`,
  `https://github.com/PNRxA/lily-launcher/releases/download/%2e%2e/%2e%2e/${NAMES.windows}`,
  `${FILES}something-else.exe`,
  `javascript:alert(1)//${FILES}${NAMES.windows}`,
]) {
  test(`hostile address: ${url}`, () => {
    const answer = good();
    answer.assets[2].browser_download_url = url;
    return visit({ api: json(answer) }, allLiveBut('windows'));
  });
}

test('a good answer is kept for a while, and not for longer', () => visit({ asks: 2 }, async (page, requests) => {
  const asked = () => requests.filter((u) => u === API).length;
  await page.reload({ waitUntil: 'networkidle' });
  (await links(page)).systems.forEach(isLive);
  assert.equal(asked(), 1);
  await page.evaluate(() => {
    const [key] = Object.keys(sessionStorage);
    sessionStorage.setItem(key, JSON.stringify({ ...JSON.parse(sessionStorage.getItem(key)), at: Date.now() - 11 * 60 * 1000 }));
  });
  await page.reload({ waitUntil: 'networkidle' });
  assert.equal(asked(), 2);
}));
test('what is kept is checked as well', () => visit({
  asks: 0,
  init: () => sessionStorage.setItem('lily-launcher-release', JSON.stringify({ at: Date.now(), answer: { tag_name: 'v9.9.9', assets: [
    { name: 'lily-launcher-9.9.9-windows-x86_64.zip', browser_download_url: 'https://example.com/lily-launcher-9.9.9-windows-x86_64.zip' }] } })),
}, allFallback));
test('storage that throws does no harm', () => visit({
  init: () => Object.defineProperty(window, 'sessionStorage', { get() { throw new DOMException('no', 'SecurityError'); } }),
}, allLiveBut('none')));

// Looks

for (const os of ['windows', 'android']) {
  for (const width of [320, 390, 768, 1000, 1440, 2560]) {
    test(`${width} px, ${os}: nothing sticks out or is cut off`, () => visit({ agent: AGENTS[os], viewport: { width, height: 800 } }, async (page) => {
      const found = await page.evaluate((limit) => {
        const out = [];
        // Compared with the real width: a page that is too wide makes phones zoom out, and all else with it.
        if (document.documentElement.scrollWidth > limit) out.push(`the page is ${document.documentElement.scrollWidth} wide`);
        for (const e of document.body.querySelectorAll('*')) {
          if (e.closest('.pond, .sprite, .skip, .verb, pre code')) continue;
          const box = e.getBoundingClientRect(), style = getComputedStyle(e);
          if (box.width && (box.right > limit + 0.5 || box.left < -0.5)) out.push(`${e.tagName}.${e.className} from ${box.left} to ${box.right}`);
          if (style.display !== 'inline' && !e.matches('pre, .shot, .hero, main, footer') && e.scrollWidth > e.clientWidth + 1) out.push(`${e.tagName}.${e.className} is too full`);
        }
        return out;
      }, width);
      assert.deepEqual(found, []);
      if (width >= 390) assert.equal(await page.evaluate(() => {
        const h1 = document.querySelector('h1');
        return Math.round(h1.offsetHeight / parseFloat(getComputedStyle(h1).lineHeight));
      }), 1, 'lines of the headline');
    }));
  }
}
for (const width of [320, 390, 480, 641, 1000, 1301, 1440]) test(`nothing jumps when the answer arrives, ${width} px`, () => {
  let pending;
  const init = () => {
    window.jumps = 0;
    new PerformanceObserver((list) => list.getEntries().forEach((e) => { window.jumps += e.value; })).observe({ type: 'layout-shift', buffered: true });
  };
  return visit({ api: (route) => { pending = route; }, waitFor: 'load', init, viewport: { width, height: 800 } }, async (page) => {
    await page.evaluate(() => document.fonts.ready);
    const measure = () => page.evaluate(() => [...document.querySelectorAll('main *:not(.verb, .verb *, .detail)')].map((e) => {
      const box = e.getBoundingClientRect();
      return [box.top, box.height];
    }));
    await allFallback(page);
    const before = await measure();
    await json(good())(pending);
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

for (const [url, os, asks] of [['/', 'windows', 1], ['/', 'android', 1], ['/404.html', 'windows', 0]]) {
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
    assert.ok(count > (url === '/' ? 60 : 2), `only ${count} texts`);
  }));
}
test('structure: titles, language, headings, names, pictures, landmarks', () => visit({}, async (page) => {
  const found = await page.evaluate(() => {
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
  const { levels, ...rest } = found;
  levels.forEach((level, i) => assert.ok(level <= (levels[i - 1] ?? 0) + 1, 'a heading level is skipped'));
  assert.deepEqual(rest, {
    title: 'Mutable Games', brand: 'Mutable Games', h1: ['Lily Launcher'], lang: 'en-GB',
    games: ['Lanterns Below', 'Tumblefire', 'Hearthmoor', 'Dassie Bay', 'Tusk & Tide', 'More to come'],
    landmarks: [1, 1, 1, 1], twice: [], wrong: [],
  });
}));
test('keyboard: skip link first, own system next, focus always visible, code boxes reachable', () => visit({ agent: AGENTS.linux, viewport: { width: 320, height: 800 }, reducedMotion: 'reduce' }, async (page) => {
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
  assert.deepEqual(stops.filter((s) => s.text.startsWith('Download for')).map((s) => s.text.split(' ')[2]), ['Linux', 'Windows', 'macOS']);
  assert.equal(stops.filter((s) => s.tag === 'PRE').length, 3);
  await page.locator('.skip').focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'main');
}));
test('targets are large enough', () => visit({ agent: AGENTS.android, viewport: { width: 320, height: 800 } }, async (page) => {
  const small = await page.evaluate(() => [...document.querySelectorAll('.button, nav a, .links a, .brand')]
    .map((a) => [a.textContent.trim(), a.getBoundingClientRect()]).filter(([, box]) => box.height < 43.5 || box.width < 43.5).map(([name, box]) => `${name}: ${box.width} × ${box.height}`));
  assert.deepEqual(small, []);
}));

// Files

test('everything the pages refer to is there', async () => {
  const there = async (url, by) => assert.equal((await fetch(origin + url)).status, 200, `${by}: ${url}`);
  for (const file of ['index.html', '404.html']) {
    const html = fs.readFileSync(path.join(PUBLIC, file), 'utf8');
    const all = (pattern) => [...html.matchAll(pattern)].map((m) => m[1]);
    const ids = new Set(all(/\sid="([^"]+)"/g));
    const values = [...all(/\s(?:href|src)="([^"]+)"/g), ...all(/content="https:\/\/mutablegames\.com(\/[^"]*)"/g)];
    for (const set of all(/\ssrcset="([^"]+)"/g)) values.push(...set.split(',').map((s) => s.trim().split(' ')[0]));
    assert.ok(values.length > 3);
    for (const value of values) {
      if (value.startsWith('#')) assert.ok(ids.has(value.slice(1)), `${file}: ${value}`);
      else if (value.startsWith('/')) await there(value, file);
      else assert.match(value, /^https:\/\/(github\.com\/PNRxA(\/(lily-launcher|mutablegames-website)(\/releases(\/latest)?)?)?|mutablegames\.com\/)$/, file);
    }
  }
  const css = fs.readFileSync(path.join(PUBLIC, 'style.css'), 'utf8');
  for (const [, url] of css.matchAll(/url\("([^"]+)"\)/g)) await there(url, 'style.css');
});
test('fonts and pictures arrive, in the size and shape that the page says', () => visit({}, async (page) => {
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
  for (const url of ['/', '/style.css', '/site.js']) assert.equal(headersFor(url)['cache-control'], 'public, max-age=0, must-revalidate');
  for (const font of fs.readdirSync(path.join(PUBLIC, 'fonts')).filter((f) => f.endsWith('.woff2'))) {
    assert.match(font, /\.[0-9a-f]{8}\.woff2$/);
    assert.match(headersFor(`/fonts/${font}`)['cache-control'], /immutable/);
  }
  assert.doesNotMatch(headersFor('/img/lily.svg')['cache-control'], /immutable/);
});
test('no version, address or mail in what is published', () => {
  for (const file of fs.readdirSync(PUBLIC, { recursive: true }).filter((f) => /\.(html|js|css|xml|svg)$|robots|_headers/.test(f))) {
    const text = fs.readFileSync(path.join(PUBLIC, file), 'utf8');
    assert.doesNotMatch(text, /releases\/(download\/v?\d|tag)|lily-launcher-\d/, file);
    assert.doesNotMatch(text, /\w@[\w-]+\.\w|\b\d{1,3}(\.\d{1,3}){3}\b/, file);
  }
});

(async () => {
  const served = await start();
  origin = served.origin;
  browser = await chromium.launch();
  const wanted = tests.filter((t) => t.name.includes(process.argv[2] ?? ''));
  let failed = 0;
  for (const { name, run } of wanted) {
    try {
      await run();
      console.log(`ok    ${name}`);
    } catch (error) {
      failed++;
      console.log(`FAIL  ${name}\n      ${String(error.message).split('\n').join('\n      ')}`);
    }
  }
  await browser.close();
  served.server.close();
  console.log(`\n${wanted.length - failed} of ${wanted.length} passed`);
  process.exitCode = failed || !wanted.length ? 1 : 0;
})();
