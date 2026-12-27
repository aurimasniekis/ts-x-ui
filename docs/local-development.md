# Local development

## This repository

It needs Node 22.22.2 or newer on 22.x, 24.15 or newer on 24.x, or 26: the unit
tests run in jsdom, which asks for that. The build alone works from 22.18, the
first 22.x that imports `.ts` files without a flag. Applications that install
the package are not bound by this.

```sh
pnpm install
pnpm dev               # playground on http://localhost:5180, uses the sources
pnpm check             # types, lint, unit tests, build
pnpm e2e               # browser tests, accessibility and pictures
pnpm e2e:linux         # the same in the Linux environment of CI (needs Docker)
pnpm size              # what kinds of applications download (after a build)
pnpm verify:consumer   # packs the library and uses it in a new application
```

`e2e/scrollbar.spec.ts` runs in Chromium, Firefox and WebKit with scrollbars
that take room, so `pnpm e2e` needs all three (`pnpm exec playwright install`).
Firefox hides scrollbars in headless mode: `pnpm e2e` skips its tests, and
`pnpm e2e:linux` runs them with a virtual display.

### Pictures

Text is drawn differently on each system, so each has its own pictures in
`e2e/pictures`. Look at new ones before you commit; they are the review.

- `darwin`: compared by `pnpm e2e` on macOS, written by
  `pnpm e2e --update-snapshots`.
- `linux`: compared in CI. After a change of looks, or with a new test, run
  this on any system with Docker and commit what it writes:

  ```sh
  pnpm e2e:linux --update-snapshots
  ```

CI fails when a picture differs or is missing. The files it wrote are in the
`playwright` artifact of the failed run.

`pnpm e2e:linux` runs the tests in the official Playwright image
(`scripts/e2e-linux.mjs`), always as `linux/amd64`, so an ARM computer needs
emulation and is slower. Pictures made on a Linux computer without the image do
not match: use this command there too, and do not commit what `pnpm e2e` writes
into `linux`. Other arguments go to `playwright test`, such as
`--grep button`.

**A new Playwright version.** The image has the browser of one Playwright
version. Keep `@playwright/test` at an exact version in `package.json`; the
script takes the image tag from it. After changing it, run
`pnpm install` and `pnpm e2e:linux --update-snapshots`, look at what changed,
and commit the pictures with the new version and lockfile.

## The playground on GitHub Pages

`.github/workflows/playground.yml` publishes the playground from `main`. Turn it
on once: in the repository's Settings, Pages, choose "GitHub Actions" as the
source, then run the workflow by hand. It gets the folder it is served from in
`PLAYGROUND_BASE`, so links in the playground must go through the router.

## An application with a checkout

Applications name a version in `package.json`. To try changes that are not
published, do not commit a path of your machine. Two ways:

**A tarball**, the same files as a release:

```sh
pnpm build && pnpm pack --out ../harbour/web/vendor/ts-x-ui-dev1.tgz
cd ../harbour/web && pnpm add ./vendor/ts-x-ui-dev1.tgz
```

Give every new tarball another name: pnpm does not notice a changed file under
the same one. The template's `scripts/vendor-ui.sh` does this.

**A link**, to see changes at once:

```sh
cd ../harbour/web && pnpm link ../../ts-x-ui
# in ts-x-ui, after each change:
pnpm build
```

`pnpm link` writes an override into the application; undo it with
`pnpm unlink @aurimasniekis/ts-x-ui` before committing. `createSPAConfig`
makes sure that React and TanStack are loaded once although the linked checkout
has its own copies.

## Release

1. Move the entries in `CHANGELOG.md` below the new version and set it in `package.json`.
2. `pnpm check && pnpm e2e && pnpm size && pnpm verify:consumer`
3. Commit and push a tag such as `v0.2.0`. `.github/workflows/release.yml` checks
   it again, publishes it on npm and makes the GitHub release.

There is no npm token: npm trusts `release.yml` of this repository, in the
environment `npm`. This is set up once, by somebody who may publish the
package. npm needs the package to exist first, and forgets the setting when
nothing is published with it within two days:

```sh
npm trust github @aurimasniekis/ts-x-ui --file release.yml \
  --repo aurimasniekis/ts-x-ui --env npm --allow-publish
```

Afterwards, choose "Require two-factor authentication and disallow tokens" in
the package's publishing access on npmjs.com.
