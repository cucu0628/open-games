"use strict";
// Shared logic for game.asked.hu submissions.
// Called from actions/github-script: runValidation, runApproval, runRefresh, runSetupLabels.
// Issue text is untrusted input: it is only handled in JS and never reaches a shell.

const DATA_PATH = "data/games.json";
const MARKER = "<!-- game-asked-hu:check -->";

const LABELS = {
  submission: "submission",
  ok: "check-passed",
  fix: "needs-changes",
  manual: "license-review",
  approved: "approved",
  exception: "owner-exception",
};

// Issue form field label -> internal key. If you rename a label in the form, rename it here too.
const FIELDS = {
  "Game name": "title",
  "GitHub repository": "repo",
  "Where can people play or download it?": "playUrl",
  "Short description": "description",
  "Genre": "genres",
  "Platforms": "platforms",
  "Screenshot": "image",
  "Label color": "color",
  "Confirmation": "terms",
};

const GENRES = ["Action", "Adventure", "Arcade", "Platformer", "Puzzle", "Racing", "Rhythm", "RPG", "Simulation", "Sports", "Strategy", "Other"];
const PLATFORMS = ["Browser", "Windows", "Linux", "macOS", "Android", "iOS"];
// Label color name -> key used by the site's CSS.
const COLORS = { "Yellow": "sarga", "Coral": "korall", "Green": "zold", "Blue": "kek", "Purple": "lila", "White": "feher" };

// OSI-approved (plus public-domain) licenses that GitHub recognizes.
const OPEN_LICENSES = new Set([
  "0BSD", "AFL-3.0", "AGPL-3.0", "AGPL-3.0-only", "AGPL-3.0-or-later", "Apache-2.0", "Artistic-2.0",
  "BSD-2-Clause", "BSD-3-Clause", "BSL-1.0", "CC0-1.0", "ECL-2.0", "EPL-1.0", "EPL-2.0", "EUPL-1.1",
  "EUPL-1.2", "GPL-2.0", "GPL-2.0-only", "GPL-2.0-or-later", "GPL-3.0", "GPL-3.0-only",
  "GPL-3.0-or-later", "ISC", "LGPL-2.1", "LGPL-2.1-only", "LGPL-2.1-or-later", "LGPL-3.0",
  "LGPL-3.0-only", "LGPL-3.0-or-later", "LPPL-1.3c", "MIT", "MIT-0", "MPL-2.0", "MS-PL", "MS-RL",
  "MulanPSL-2.0", "NCSA", "OSL-3.0", "PostgreSQL", "UPL-1.0", "Unlicense", "Zlib",
]);
// These are definitely not open source (non-commercial, no-derivatives, source-available, etc.).
const CLOSED_LICENSE = /(-NC|-ND|BUSL|SSPL|Elastic|PolyForm|Commons-Clause)/i;

// Screenshots are downloaded and stored in this repo on approval, so any https image works.
const IMAGE_TYPES = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif" };
const IMAGE_MAX_BYTES = 3 * 1024 * 1024;
const SHOTS_DIR = "data/shots";

// Signals in a license text that GitHub couldn't classify.
const GRANTS = /(permission is hereby granted|redistribution and use in source|free software|apache license|mozilla public license|general public license|public domain|unlicense|creative commons|you (?:may|can) (?:freely )?(?:use, )?(?:copy|modify|distribute|redistribute))/i;
const RESTRICTIONS = /(all rights reserved|exclusive property|you may not[\s\S]{0,300}\b(?:copy|reproduce|redistribut|modify|derivative))/i;

const clean = (s) => (s || "").replace(/\s+/g, " ").trim();

function parseIssueBody(body) {
  const out = {};
  const parts = String(body || "").replace(/\r\n/g, "\n").split(/^###[ \t]+/m).slice(1);
  for (const part of parts) {
    const nl = part.indexOf("\n");
    const label = (nl === -1 ? part : part.slice(0, nl)).trim();
    const key = FIELDS[label];
    if (!key) continue;
    const value = (nl === -1 ? "" : part.slice(nl + 1)).trim();
    out[key] = value === "_No response_" ? "" : value;
  }
  return out;
}

function checked(text) {
  return [...String(text || "").matchAll(/^- \[[xX]\] (.+)$/gm)].map((m) => m[1].trim());
}

function parseRepo(text) {
  const t = clean(text);
  let m = t.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?(?:[/?#].*)?$/i);
  if (!m) m = t.match(/^([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)$/);
  return m ? { owner: m[1], name: m[2] } : null;
}

function httpsUrl(text) {
  try {
    const u = new URL(clean(text));
    return u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}

function findImage(text) {
  const t = String(text || "");
  const m = t.match(/!\[[^\]]*\]\((\S+?)\)/) || t.match(/<img[^>]+src="([^"]+)"/i) || t.match(/(https:\/\/\S+)/);
  return m ? m[1] : "";
}

// Normalized data from the issue, plus formatting errors.
function normalize(raw) {
  const errors = [];
  const warnings = [];
  const s = {};

  s.title = clean(raw.title);
  if (!s.title) errors.push("The game name is missing.");
  else if (s.title.length > 60) errors.push(`The game name can be at most 60 characters (it is ${s.title.length}).`);

  s.repo = parseRepo(raw.repo);
  if (!s.repo) errors.push("The GitHub repository link isn't valid. Use this format: `https://github.com/username/game`.");

  s.playUrl = null;
  if (clean(raw.playUrl)) {
    s.playUrl = httpsUrl(raw.playUrl);
    if (!s.playUrl) errors.push("The play or download link must start with `https://`.");
  }

  s.description = clean(raw.description);
  if (!s.description) errors.push("The short description is missing.");
  else if ([...s.description].length > 200) errors.push(`The description can be at most 200 characters (it is ${[...s.description].length}). Edit the issue to shorten it.`);

  s.genres = String(raw.genres || "").split(",").map(clean).filter((g) => GENRES.includes(g));
  if (!s.genres.length) errors.push("Pick at least one genre.");
  else if (s.genres.length > 3) errors.push("Pick at most three genres.");

  s.platforms = checked(raw.platforms).filter((p) => PLATFORMS.includes(p));
  if (!s.platforms.length) warnings.push("No platform is checked. It helps players to know where the game runs.");
  if (s.platforms.includes("Browser") && !s.playUrl) warnings.push("For a browser game, add the link where people can play it.");

  s.image = null;
  const img = findImage(raw.image);
  if (img) {
    s.image = httpsUrl(img);
    if (!s.image) errors.push("The screenshot link must start with `https://`. You can also drag the image straight into the issue.");
  }

  s.color = COLORS[clean(raw.color)] || null;

  if (checked(raw.terms).length < 2) errors.push("Check both confirmations at the end of the form.");

  return { submission: s, errors, warnings };
}

async function fetchRepo(github, owner, name) {
  try {
    const { data } = await github.rest.repos.get({ owner, repo: name });
    return {
      found: true,
      fullName: data.full_name,
      private: data.private,
      archived: data.archived,
      fork: data.fork,
      license: data.license ? data.license.spdx_id : null,
      licenseName: data.license ? data.license.name : null,
      stars: data.stargazers_count,
      language: data.language,
      pushedAt: (data.pushed_at || "").slice(0, 10),
    };
  } catch (e) {
    if (e.status === 404) return { found: false };
    throw e;
  }
}

function licenseVerdict(spdx) {
  if (!spdx) return "none";
  if (OPEN_LICENSES.has(spdx)) return "open";
  if (CLOSED_LICENSE.test(spdx)) return "closed";
  return "manual"; // NOASSERTION, other, or a rare license
}

// Downloads the screenshot so it can be checked now and stored on approval.
async function downloadImage(url) {
  try {
    const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(20000), headers: { "user-agent": "game-asked-hu-bot" } });
    if (!res.ok) return { error: `The screenshot link returned HTTP ${res.status}. Make sure the image is public.` };
    const type = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    const ext = IMAGE_TYPES[type];
    if (!ext) return { error: `The screenshot link doesn't point to a PNG, JPEG, WebP, GIF or AVIF image (it's \`${type || "unknown"}\`).` };
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length > IMAGE_MAX_BYTES) return { error: `The screenshot is ${(buffer.length / 1048576).toFixed(1)} MB. Keep it under 3 MB.` };
    return { buffer, ext };
  } catch (e) {
    return { error: "The screenshot couldn't be downloaded. Check that the link works and the image is public." };
  }
}

// For licenses GitHub can't classify: read the text and catch obviously proprietary ones.
async function looksProprietary(github, owner, name) {
  try {
    const { data } = await github.rest.licenses.getForRepo({ owner, repo: name });
    const text = Buffer.from(data.content || "", "base64").toString("utf8");
    return RESTRICTIONS.test(text) && !GRANTS.test(text);
  } catch {
    return false;
  }
}

async function loadGames(github, context) {
  const { owner, repo } = context.repo;
  const res = await github.rest.repos.getContent({ owner, repo, path: DATA_PATH });
  const json = JSON.parse(Buffer.from(res.data.content, "base64").toString("utf8"));
  return { json, sha: res.data.sha };
}

async function saveGames(github, context, json, sha, message) {
  const { owner, repo } = context.repo;
  await github.rest.repos.createOrUpdateFileContents({
    owner, repo, path: DATA_PATH, sha, message,
    content: Buffer.from(JSON.stringify(json, null, 2) + "\n", "utf8").toString("base64"),
  });
}

// Full check: form errors + repository + license + duplicates.
async function check(github, context, issue) {
  const raw = parseIssueBody(issue.body);
  const { submission, errors, warnings } = normalize(raw);
  let info = null;
  let verdict = null;
  const licenseErrors = [];
  const exception = (issue.labels || []).some((l) => (l.name || l) === LABELS.exception);

  if (submission.repo) {
    info = await fetchRepo(github, submission.repo.owner, submission.repo.name);
    if (!info.found || info.private) {
      errors.push(`The repository \`${submission.repo.owner}/${submission.repo.name}\` doesn't exist or isn't public.`);
      info = null;
    } else {
      verdict = licenseVerdict(info.license);
      if (verdict === "none") licenseErrors.push("The repository has no license. Without one, the code isn't open source. Add a `LICENSE` file (e.g. MIT or GPL-3.0), then edit this issue and the check runs again.");
      if (verdict === "closed") licenseErrors.push(`The repository's license (\`${info.license}\`) isn't open source, so the game can't be listed.`);
      if (verdict === "manual" && await looksProprietary(github, submission.repo.owner, submission.repo.name)) {
        verdict = "closed";
        licenseErrors.push("The license text reserves all rights (or forbids copying, modifying or sharing the code), so the game isn't open source and can't be listed. Switch to an open-source license such as MIT or GPL-3.0, then edit this issue.");
      }
      // The maintainer can list a source-available game with the owner-exception label.
      if (licenseErrors.length && exception) {
        warnings.push("The license isn't open source. This game is listed as an owner exception and shows \"Source available\" on the shelf.");
      } else {
        errors.push(...licenseErrors);
      }
      if (verdict === "manual") warnings.push(`GitHub couldn't identify the license (\`${info.license}\`${info.licenseName ? `, ${info.licenseName}` : ""}). I'll check it by hand before approving.`);
      if (info.archived) warnings.push("The repository is archived. It can still be listed, but it will be marked as archived.");
      if (info.fork) warnings.push("The repository is a fork. If you're not the original author, consider submitting the original repository instead.");

      const { json } = await loadGames(github, context);
      const id = info.fullName.toLowerCase();
      const dup = (json.games || []).find((g) => g.id === id);
      if (dup && dup.issue !== issue.number) errors.push(`This game is already on the shelf (${dup.title}).`);
    }
  }
  let image = null;
  if (submission.image) {
    image = await downloadImage(submission.image);
    if (image.error) {
      errors.push(image.error);
      image = null;
    }
  }
  return { submission, info, verdict, image, errors, warnings, exception: exception && licenseErrors.length > 0 };
}

function report(result) {
  const { errors, warnings, info, verdict } = result;
  const lines = [MARKER];
  if (errors.length) {
    lines.push("### Needs changes", "", "This submission can't be listed yet. Fix the items below by editing the issue (the ··· menu at the top right, then *Edit*), and the check runs again automatically.", "");
    errors.forEach((e) => lines.push(`- ${e}`));
  } else {
    lines.push("### Automatic check passed", "", "I'll review it soon. Once approved, the game shows up on the shelf within a few minutes.");
  }
  if (warnings.length) {
    lines.push("", "**Notes**", "");
    warnings.forEach((w) => lines.push(`- ${w}`));
  }
  if (info) {
    const mark = verdict === "open" ? "✅" : verdict === "closed" || verdict === "none" ? "❌" : "⚠️";
    const lic = `${info.license || "none"} ${mark}`;
    lines.push("", "| Repository | License | Stars | Last push |", "|---|---|---|---|",
      `| [${info.fullName}](https://github.com/${info.fullName}) | ${lic} | ${info.stars} | ${info.pushedAt} |`);
  }
  lines.push("", `<sub>Checked: ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC</sub>`);
  return lines.join("\n");
}

async function upsertComment(github, context, number, body) {
  const { owner, repo } = context.repo;
  const comments = await github.paginate(github.rest.issues.listComments, { owner, repo, issue_number: number, per_page: 100 });
  const mine = comments.find((c) => c.user && c.user.type === "Bot" && (c.body || "").startsWith(MARKER));
  if (mine) await github.rest.issues.updateComment({ owner, repo, comment_id: mine.id, body });
  else await github.rest.issues.createComment({ owner, repo, issue_number: number, body });
}

async function setLabel(github, context, number, add, remove) {
  const { owner, repo } = context.repo;
  for (const name of remove) {
    try { await github.rest.issues.removeLabel({ owner, repo, issue_number: number, name }); } catch (e) { if (e.status !== 404) throw e; }
  }
  if (add.length) await github.rest.issues.addLabels({ owner, repo, issue_number: number, labels: add });
}

async function runValidation({ github, context, core }) {
  const issue = context.payload.issue;
  const result = await check(github, context, issue);
  await upsertComment(github, context, issue.number, report(result));
  const ok = !result.errors.length;
  const add = [ok ? LABELS.ok : LABELS.fix];
  if (ok && result.verdict === "manual") add.push(LABELS.manual);
  const remove = [ok ? LABELS.fix : LABELS.ok];
  if (result.verdict !== "manual") remove.push(LABELS.manual);
  await setLabel(github, context, issue.number, add, remove);
  core.info(ok ? "Passed." : `Errors: ${result.errors.join(" | ")}`);
}

async function runApproval({ github, context, core }) {
  const { owner, repo } = context.repo;
  const issue = context.payload.issue;
  const sender = context.payload.sender.login;

  const { data: perm } = await github.rest.repos.getCollaboratorPermissionLevel({ owner, repo, username: sender });
  if (!["admin", "maintain", "write"].includes(perm.permission)) {
    await setLabel(github, context, issue.number, [], [LABELS.approved]);
    core.setFailed(`${sender} is not allowed to approve submissions.`);
    return;
  }

  const result = await check(github, context, issue);
  if (result.errors.length) {
    await upsertComment(github, context, issue.number, report(result));
    await setLabel(github, context, issue.number, [LABELS.fix], [LABELS.approved, LABELS.ok]);
    core.setFailed("The submission has errors and can't be approved.");
    return;
  }

  const { submission: s, info } = result;
  const id = info.fullName.toLowerCase();

  let imagePath = null;
  if (result.image) {
    imagePath = `${SHOTS_DIR}/${id.replace(/[^a-z0-9._-]+/g, "--")}.${result.image.ext}`;
    let imageSha;
    try {
      imageSha = (await github.rest.repos.getContent({ owner, repo, path: imagePath })).data.sha;
    } catch (e) {
      if (e.status !== 404) throw e;
    }
    await github.rest.repos.createOrUpdateFileContents({
      owner, repo, path: imagePath, sha: imageSha,
      message: `Add screenshot: ${s.title} (#${issue.number})`,
      content: result.image.buffer.toString("base64"),
    });
  }

  const { json, sha } = await loadGames(github, context);
  json.games = json.games || [];
  const existing = json.games.find((g) => g.id === id);
  const entry = {
    id,
    title: s.title,
    repo: info.fullName,
    playUrl: s.playUrl,
    description: s.description,
    genres: s.genres,
    platforms: s.platforms,
    image: imagePath || (existing ? existing.image : null),
    color: s.color,
    license: info.license,
    sourceAvailable: result.exception,
    language: info.language,
    stars: info.stars,
    archived: info.archived,
    pushedAt: info.pushedAt,
    addedAt: existing ? existing.addedAt : new Date().toISOString().slice(0, 10),
    issue: issue.number,
  };
  if (existing) Object.assign(existing, entry);
  else json.games.push(entry);

  await saveGames(github, context, json, sha, `Add game: ${s.title} (#${issue.number})`);
  await github.rest.issues.createComment({
    owner, repo, issue_number: issue.number,
    body: `Approved, thank you! **${s.title}** will be on the shelf within a few minutes.`,
  });
  await setLabel(github, context, issue.number, [], [LABELS.fix]);
  await github.rest.issues.update({ owner, repo, issue_number: issue.number, state: "closed", state_reason: "completed" });
  core.info(`Added: ${id}`);
}

async function runRefresh({ github, context, core }) {
  const { json, sha } = await loadGames(github, context);
  const before = JSON.stringify(json);
  for (const g of json.games || []) {
    const [owner, name] = g.repo.split("/");
    const info = await fetchRepo(github, owner, name);
    if (!info.found || info.private) {
      g.unavailable = true;
      core.warning(`Unavailable: ${g.repo}`);
      continue;
    }
    delete g.unavailable;
    Object.assign(g, {
      repo: info.fullName,
      license: info.license,
      language: info.language,
      stars: info.stars,
      archived: info.archived,
      pushedAt: info.pushedAt,
    });
    if (!g.sourceAvailable && (licenseVerdict(info.license) === "none" || licenseVerdict(info.license) === "closed")) {
      core.warning(`License changed: ${g.repo} → ${info.license}. Review it by hand.`);
    }
  }
  if (JSON.stringify(json) === before) {
    core.info("No changes.");
    return;
  }
  await saveGames(github, context, json, sha, "Refresh repository data (stars, licenses)");
  core.info("Updated.");
}

async function runSetupLabels({ github, context }) {
  const { owner, repo } = context.repo;
  const defs = [
    [LABELS.submission, "FFC933", "Game submitted through the form"],
    [LABELS.ok, "3DBA82", "The automatic check passed"],
    [LABELS.fix, "FF6A4D", "The submitter needs to fix something"],
    [LABELS.manual, "B57BFF", "The license needs a manual review"],
    [LABELS.approved, "2B47E8", "Adding this label publishes the game on the site"],
    [LABELS.exception, "151C2C", "Maintainer only: list this game even though its license isn't open source"],
  ];
  for (const [name, color, description] of defs) {
    try {
      await github.rest.issues.createLabel({ owner, repo, name, color, description });
    } catch (e) {
      if (e.status !== 422) throw e;
      await github.rest.issues.updateLabel({ owner, repo, name, color, description });
    }
  }
}

module.exports = {
  runValidation, runApproval, runRefresh, runSetupLabels,
  // for testing
  parseIssueBody, normalize, licenseVerdict, parseRepo,
};
