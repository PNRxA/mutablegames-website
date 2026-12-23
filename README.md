# mutablegames.com

The page where people download [Lily Launcher](https://github.com/PNRxA/lily-launcher), which installs, updates and
starts [PNRxA](https://github.com/PNRxA)'s games.

It is static: what is in `public/` is served as it is. There is no build step and there are no dependencies.

The download links open the latest release on GitHub. `public/site.js` asks GitHub for the list of releases, and then
points each link straight at the newest file for that system, with the checksums of the same release. So a release may
come out before its Mac file is there: Mac users get the one before until then. Drafts and prereleases do not count.

A new release of the launcher needs no change here, as long as its tag is a version like `v1.2.3` and its files are named
as before. If GitHub does not answer, or without scripts, the links open the release page, and Mac users are told that
their file may be in an older release.

## Preview and tests

```sh
node tests/serve.js    # http://127.0.0.1:8080, with the headers from public/_headers
node tests/test.js     # needs Playwright with Chromium: npm install --global playwright
```

If Node does not find the global Playwright, set `NODE_PATH="$(npm root --global)"`. The tests never ask GitHub; they
make its answers up.

## Adding a game

1. Copy a card in the list under *The games* in `public/index.html`, in the order of the launcher's `games.toml`, with
   the title and the tagline from there.
2. Add its cover to `COVERS` in `tools/assets.py` and run that, or put 16:9 pictures, 480 and 960 wide, in
   `public/img/` by hand.
3. Add the title to the list in `tests/test.js`.

A changed picture reaches people who have seen the old one within a day. Under a new name it does so at once.

## Where things come from

The fonts, covers, icons and the screenshot are from the launcher's repository. `tools/assets.py` converts them, and
draws the lily as an SVG the way the launcher's `tools/art.py` paints it. `tools/og.js` takes the picture for shared
links, `public/img/og.jpg`. The colours are those of the launcher.

[Fraunces](public/fonts/Fraunces-OFL.txt) and [Nunito](public/fonts/Nunito-OFL.txt) are under the SIL Open Font License.

## Hosting

Cloudflare Pages, connected to this repository:

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Framework preset | None |
| Build command | `exit 0` |
| Build output directory | `public` |

`public/_headers` sets the security headers and how long things are cached. It allows no scripts but the page's own, so
leave Cloudflare's features that add scripts to pages off, such as Web Analytics and Rocket Loader.
