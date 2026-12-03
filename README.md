# game.asked.hu

A directory of open-source games. This site doesn't host any games: it links to each game's GitHub repository and to where you can play or download it.

The site is static (`index.html`, `assets/`), the list lives in `data/games.json`, and it's hosted on GitHub Pages.

## Submit a game

Open a **[Submit a game](../../issues/new?template=submit-game.yml)** issue and fill in the form. Requirements:

- a public GitHub repository with the game's source code,
- an open-source license (MIT, GPL, Apache, MPL, BSD, …); non-commercial (NC) and source-available licenses don't qualify,
- a game that works: people can play it, download it or build it.

## How it works

1. **Form.** The issue form (`.github/ISSUE_TEMPLATE/submit-game.yml`) adds the `submission` label.
2. **Automatic check.** `check-submission.yml` checks that the repository exists and is public, has an open-source license, isn't already listed, and that the fields are valid. It posts a single comment (updated on every edit) and adds `check-passed` or `needs-changes`. If GitHub can't identify the license (`NOASSERTION`), it adds `license-review` so the maintainer can check by hand.
3. **Approval.** The maintainer adds the `approved` label. `approve-submission.yml` re-runs the check, writes the game into `data/games.json`, comments and closes the issue.
4. **Deploy.** `deploy.yml` publishes the site again, and the game appears within a few minutes.

**Owner exception:** to list a game whose license isn't open source (e.g. your own "all rights reserved" game), add the `owner-exception` label before `approved`. It only overrides the license check; its cartridge shows "Source available".

To reject a submission, close the issue with a reason. To edit or remove a game, change `data/games.json` directly.

`refresh.yml` updates stars, licenses and archived state weekly. Repositories that disappear or go private are hidden (`"unavailable": true`).

## Maintainer setup

1. **Settings → Pages → Source:** *GitHub Actions*. **Custom domain:** `game.asked.hu`, then *Enforce HTTPS*.
2. **Settings → Actions → General → Workflow permissions:** *Read and write permissions*.
3. **Actions → Set up labels → Run workflow** creates the labels. The `submission` label must exist, or the form can't add it and the check won't run.
4. DNS: a `CNAME` record `game` → `cucu0628.github.io`.

## Run locally

The list is loaded with `fetch`, so use a local server:

```bash
python3 -m http.server 8000
# http://localhost:8000
```

## Customizing

- **Genres, platforms, label colors:** change them in the issue form *and* at the top of `.github/scripts/submission.js` (`GENRES`, `PLATFORMS`, `COLORS`).
- **Accepted licenses:** `OPEN_LICENSES` and `CLOSED_LICENSE` in `submission.js`.
- **Form field labels:** `FIELDS` in `submission.js` reads the issue body by these labels, so rename them in both places.
