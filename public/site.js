// Puts the visitor's system first, and points each download link straight at the newest file for that system.
// Not every release has a file for every system at once, so the buttons may lead to different releases.
// Without this script, or if anything here goes wrong, every link opens the release page on GitHub.
(() => {
  'use strict';

  const API = 'https://api.github.com/repos/PNRxA/lily-launcher/releases?per_page=30';
  const RELEASES = 'https://github.com/PNRxA/lily-launcher/releases/';
  const SUFFIXES = { windows: '-windows-x86_64.zip', macos: '-macos-universal.zip', linux: '-linux-x86_64.tar.gz' };
  const KEY = 'lily-launcher-downloads';
  const FRESH = 10 * 60 * 1000; // GitHub answers 60 questions an hour per address
  const PATIENCE = 6000;

  function system() {
    const agent = navigator.userAgent;
    const touch = navigator.maxTouchPoints > 1;
    if (/Android|iPhone|iPad|iPod|Windows Phone|Mobile|Tablet;/i.test(agent)) return 'mobile';
    // An iPad says that it is a Mac, but no Mac has a touchscreen.
    if (/Macintosh|Mac OS X/.test(agent)) return touch ? 'mobile' : 'macos';
    if (/Windows NT/.test(agent)) return 'windows';
    // Televisions, and tablets that hide what they are, run on Linux as well. There is only a build for x86_64.
    const other = /CrOS|Tizen|Web0S|SmartTV|SMART-TV|aarch64|armv/i;
    if (/Linux/.test(agent) && !other.test(agent + navigator.platform)) return 'linux';
    return 'unknown';
  }

  const numbers = (tag) => (/^v?\d{1,6}(\.\d{1,6}){2}$/.test(tag) ? tag.replace('v', '').split('.').map(Number) : null);
  // Parsed, as "download/../../" leads somewhere else. Not with URL.canParse: Safari on macOS 11 and 12 has none.
  const parsed = (url) => { try { return new URL(url).href; } catch { return ''; } };
  const address = (tag, name) => `${RELEASES}download/${tag}/${name}`;

  function newer(a, b) {
    const [x, y] = [numbers(a), numbers(b)];
    const i = x.findIndex((n, j) => n !== y[j]);
    return i >= 0 && x[i] > y[i];
  }

  /** The assets of a release that are where they belong. None if the release makes no sense or is not for everyone. */
  function filesOf(release) {
    const { tag_name: tag, draft, prerelease, assets } = release || {};
    if (draft || prerelease || typeof tag !== 'string' || !numbers(tag) || !Array.isArray(assets)) return [];
    return assets.filter((asset) => {
      const { name, browser_download_url: url, state } = asset || {};
      return typeof name === 'string' && (!state || state === 'uploaded') && parsed(url) === address(tag, name);
    });
  }

  const fits = (system, name) => /^lily-launcher-[-.\w]+$/.test(name) && name.endsWith(SUFFIXES[system]);

  /** The newest download for each system that has one: { windows: { tag, name, size, sums }, … }. */
  function choose(releases) {
    const found = {};
    for (const release of releases) {
      const files = filesOf(release);
      const sums = files.some((file) => file.name === 'SHA256SUMS');
      for (const system of Object.keys(SUFFIXES)) {
        const file = files.find(({ name }) => fits(system, name));
        if (!file || (found[system] && !newer(release.tag_name, found[system].tag))) continue;
        found[system] = { tag: release.tag_name, name: file.name, size: file.size, sums };
      }
    }
    return found;
  }

  function remembered() {
    try {
      const { at, found } = JSON.parse(sessionStorage.getItem(KEY));
      const age = Date.now() - at;
      const sound = Object.entries(found).every(([system, { tag, name }]) => numbers(tag) && fits(system, name));
      return sound && age >= 0 && age < FRESH ? found : null;
    } catch {
      return null; // nothing there, not ours, or storage is off
    }
  }

  function remember(found) {
    try {
      sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), found }));
    } catch {
      // then the next page asks again
    }
  }

  async function ask() {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), PATIENCE);
    try {
      const response = await fetch(API, {
        headers: { Accept: 'application/vnd.github+json' },
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: abort.signal,
      });
      if (!response.ok) return {};
      const found = choose(await response.json());
      if (Object.keys(found).length) remember(found);
      return found;
    } catch {
      return {};
    } finally {
      clearTimeout(timer);
    }
  }

  function show(found) {
    for (const [system, { tag, name, size, sums }] of Object.entries(found)) {
      const button = document.querySelector(`[data-system="${system}"] .button`);
      const known = Number.isFinite(size) && size > 0;
      button.href = address(tag, name);
      button.querySelector('[data-verb]').textContent = 'Download';
      button.querySelector('[data-detail]').textContent = tag + (known ? ` · ${(size / 1e6).toFixed(1)} MB` : '');

      // Without the list, the page of that release: GitHub shows checksums of its own there.
      const list = document.querySelector(`[data-sums="${system}"]`);
      list.href = sums ? address(tag, 'SHA256SUMS') : `${RELEASES}tag/${tag}`;
      list.querySelector('[data-from]').textContent = sums ? tag : `page of ${tag}`;
    }
    if (found.macos) document.querySelector('[data-older]').dataset.older = 'known';
  }

  const visitor = system();
  document.documentElement.dataset.os = visitor;
  const cached = remembered();
  const downloads = cached ? Promise.resolve(cached) : ask();

  document.addEventListener('DOMContentLoaded', () => {
    // The style sheet shows it first already; this makes it the first for the keyboard and screen readers, too.
    const mine = document.querySelector(`[data-system="${visitor}"]`);
    if (mine) mine.parentElement.prepend(mine);
    downloads.then(show);
  });
})();
