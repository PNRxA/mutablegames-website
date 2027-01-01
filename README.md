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

1. Add its cover to `GAMES` in `tools/assets.py`, and four to six pictures of it to `GALLERIES`, and run
   `tools/assets.py .. covers games`. That also makes `img/<page>/og.jpg`, for shared links.
2. Copy a card in the list under *The games* in `public/index.html`, in the order of the launcher's `games.toml`, with
   the title and the tagline from there.
3. Copy a `tile` in the launcher's window at the top of that page too, to the same place in the order, with the same words
   and the small one of the card's pictures. Its button is `do-play`, `do-update` or `do-install`.
4. Copy the folder of a game in `public/games/` and rewrite it. All of them are built alike, by hand. Say only what the
   released game has, and describe each picture in its `alt`. In `public/style.css`, give the page a colour, `--own`.
5. Link to it under *The other games* on the other pages, set the number of columns of `.others ul` in `public/style.css`
   to suit, and add it to `public/sitemap.xml`.
6. Put its cover into `tools/og.html` and run `node tools/og.js`.
7. Add it to `GAMES` in `tests/test.js`.

A changed picture reaches people who have seen the old one within a day. Under a new name it does so at once.

The pages of the games never ask GitHub, so their footer says something else than that of the home page.

## Where things come from

The fonts, covers and icons are from the launcher's repository, and the pictures of the games from
theirs. `tools/assets.py` converts them, with all those repositories in one folder, and draws the lily as an SVG the way
the launcher's `tools/art.py` paints it. `tools/og.js` takes the picture for shared links, `public/img/og.jpg`. The
colours are those of the launcher.

The pictures of Lanterns Below, and `graveyard` and `old-harrow` of Knellwake, are from the released games for Linux, with
the games' own test bots playing. They are kept in `tools/captured/`, and new ones go there too. The two of Knellwake are
cut to the part above the bar at the foot of the screen: `CROPS` in `tools/assets.py`. Its other six are from the branch
`screenshots` of [its repository](https://github.com/PNRxA/knellwake/tree/screenshots), commit 5a41c64, under the MIT
License. `farm_lights`, `farm_lane`, `farm_fight` and `pouring` show its next update, and the page says so: move them up
to the other pictures once it is out, and replace `wheelbearer`, which shows an attack that the update changes.

The launcher's window on the home page is no picture but HTML, `.window`, and its sizes and colours are from `src/ui/` of
the launcher. It names no versions and no sizes, so it only changes with the games or with the launcher's looks.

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
