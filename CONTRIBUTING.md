# Contributing

Thanks for looking. For anything bigger than a small fix, open an issue first, so nobody spends a weekend on something that does not fit [the plan](docs/plan/00-overview.md).

## Setup

Install Node.js 22.18 or newer, then:

```sh
npm ci
npm run app
```

On Linux, the app tests need a screen or `xvfb-run`.

## Before you send a change

1. Run `npm run check` and `npm test`. Both must pass.
2. Add a test for what you changed.
3. Add a line to [CHANGELOG.md](CHANGELOG.md) if someone using the app would notice.

A pull request runs the same checks on Linux and Windows, and the Windows run also installs, upgrades and uninstalls the app. These runs have no access to any secret.

## Rules

- **Nothing private.** No keys, sign-ins, personal photos, home folder names or private email addresses, in files or in commits. Commit with your GitHub no-reply address, which is in your GitHub email settings.
- **New parts.** `npm run check` fails if a part that ships with the app has a license that is not on the list in `scripts/notices.ts`. After adding or updating a part, run `npm run notices` and commit the result.
- **Artwork and samples.** Use only your own work or public domain work, and say where it came from. Nothing from Blurb or any other printing company: no artwork, templates, text, color profiles or logos.
- **Code style.** No comments: names and structure explain the code. `npm run format:fix` fixes the layout.
- **Packages.** Code under `packages` runs without a window, so it must not use Electron or the page.

By sending a change you agree that it is shared under the [MIT license](LICENSE).

## Releases

1. Change `version` in `package.json`, run `npm install`, and update the changelog.
2. Push a tag such as `v0.2.0`. GitHub tests it, builds it and makes a draft release.
3. A person checks the draft and presses Publish.
