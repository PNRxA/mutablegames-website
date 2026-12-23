// Puts the visitor's system first, and points the download links straight at the files of the newest release.
// Without this script, or if anything here goes wrong, every link opens the release page on GitHub.
(() => {
  'use strict';

  const API = 'https://api.github.com/repos/PNRxA/lily-launcher/releases/latest';
  const FILES = 'https://github.com/PNRxA/lily-launcher/releases/download/';
  const KEY = 'lily-launcher-release';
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

  /** What the page needs of GitHub's answer: { version, files: { name: { url, size } } }. Throws if it makes no sense. */
  function read(answer) {
    const version = answer.tag_name;
    if (typeof version !== 'string' || !/^v?\d+\.\d+\.\d+[-+.\w]{0,20}$/.test(version)) throw new Error('no version');
    const files = {};
    for (const asset of answer.assets) {
      const { name, browser_download_url: link, size, state } = asset || {};
      if (typeof name !== 'string' || typeof link !== 'string' || (state && state !== 'uploaded')) continue;
      // Parsed first, as "download/../../" would lead somewhere else.
      const url = URL.canParse(link) ? new URL(link).href : '';
      if (url.startsWith(FILES) && url.endsWith(`/${name}`)) files[name] = { url, size };
    }
    return { version, files };
  }

  function remembered() {
    try {
      const { at, answer } = JSON.parse(sessionStorage.getItem(KEY));
      const age = Date.now() - at;
      return age >= 0 && age < FRESH ? read(answer) : null;
    } catch {
      return null; // nothing there, not ours, or storage is off
    }
  }

  function remember(answer) {
    try {
      const { tag_name, assets } = answer;
      const kept = assets.map(({ name, browser_download_url, size, state }) => ({ name, browser_download_url, size, state }));
      sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), answer: { tag_name, assets: kept } }));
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
      if (!response.ok) return null;
      const answer = await response.json();
      const release = read(answer);
      remember(answer);
      return release;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  function show(release) {
    if (!release) return;
    for (const link of document.querySelectorAll('a[data-asset]')) {
      const wanted = link.dataset.asset;
      const name = Object.keys(release.files).find((n) => n === wanted || (n.startsWith('lily-launcher-') && n.endsWith(wanted)));
      if (!name) continue;
      const { url, size } = release.files[name];
      link.href = url;
      const detail = link.querySelector('[data-detail]');
      if (!detail) continue;
      const known = Number.isFinite(size) && size > 0;
      detail.textContent = release.version + (known ? ` · ${(size / 1e6).toFixed(1)} MB` : '');
      link.querySelector('[data-verb]').textContent = 'Download';
    }
  }

  const visitor = system();
  document.documentElement.dataset.os = visitor;
  const cached = remembered();
  const release = cached ? Promise.resolve(cached) : ask();

  document.addEventListener('DOMContentLoaded', () => {
    // The style sheet shows it first already; this makes it the first for the keyboard and screen readers, too.
    const mine = document.querySelector(`[data-system="${visitor}"]`);
    if (mine) mine.parentElement.prepend(mine);
    release.then(show);
  });
})();
