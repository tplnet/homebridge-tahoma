# @tplnet/homebridge-tahoma

Based on dubocr/homebridge-tahoma, maintained independently ("Homebridge Somfy TaHoma (tplnet)"; the GitHub repository is no longer shown as a fork), platform name `Tahoma`, drop-in replacement. Since 3.0.0 it supports Somfy TaHoma only (local API and Somfy cloud) and the API client is built in (`src/overkiz/`, derived from the former local-only plugin `homebridge-tahoma-local` (never published, repository deleted) and `@tplnet/overkiz-client` (archived, deprecated on npm)).

## Commands
- `npm run lint`, `npm run build`, `npm audit --omit=dev`
- `npm test` – accessory IDs (`test/device-uuid.mjs`), name lists in the configuration (`test/config-list.mjs`), removal and safety stop (`test/removal-plan.mjs`), settings page helpers and connection test (`test/settings-page.mjs`, `test/setup-check.mjs`), several gateways (`test/multi-gateway.mjs`), smoke test against a simulated gateway (`test/smoke.mjs`), gateway outage (`test/outage.mjs`) and the cloud client against a simulated Somfy cloud (`test/cloud-client.mjs`); run `npm run build` first
- `npm install --no-save homebridge@latest && npm run smoke` – starts Homebridge with the plugin (compatibility check)
- Preview release notes: `node scripts/release-notes.mjs [version]`

## Project rules
- Position tolerance for roller shutters, blinds and awnings stays global at 3 % (`RollerShutter.POSITION_TOLERANCE`); no per-device option.
- Names: keep the current name when the gateway reports a default name such as "IO (5978041)"; names must be valid for Apple Home.
- `devicesConfig` entries without a device name are ignored (the settings form adds an empty entry by itself).
- `HAPStatus` comes from `api.hap`, never from a runtime import of `homebridge`.
- Only Somfy TaHoma services (local API, Somfy cloud); other Overkiz services are rejected with a clear error and cached accessories are kept.
- Accessory IDs must never change (they carry rooms and automations in Apple Home): the ID calculation matches 2.x exactly (`test/device-uuid.mjs`), and the safety stops in `Platform.ts` (no match between cache and gateway, or more than half would be removed) stay.
- Settings page (`homebridge-ui/`, `customUi`, `singular: false`): the page draws the settings form itself with `homebridge.createForm(schema, config)` for the configuration selected above the tabs – the built-in form (`showSchemaForm`) only exists for singular plugins, and with `singular` the Homebridge UI hands the page only the first configuration (a second one became invisible after saving) and its form kept values of a previously shown configuration. Form changes go through `mergeFormChange` (keeps `platform`, `_bridge`). Tab *Settings* = the form, tab *Connection* = gateway search (mDNS) and connection test of all gateways (`src/setupCheck.ts`). It acts only on a button click; with the Somfy cloud it only logs in and out (never reads `/setup/devices`, limited per day) and pauses 60 s after a rejected login. Page helpers without DOM access live in `homebridge-ui/public/setup.js` (tested). Text in English only. Released with 3.1.0 (betas 1–6): gateway search, connection test of all gateways, device list with a tick per device (writes `exclude` by the TaHoma name; devices hidden by type/protocol shown disabled), several configurations, saving blocked while required settings are missing (`configProblems`).
- Several gateways in one configuration (TaHoma 2.8, local API): first gateway in `user`/`password` (unchanged, keeps existing accessories), further ones in `additionalGateways` (`gateway`, `token`). One `Client` per gateway; devices, commands and collected executions are routed by `deviceURL` (`platform.clientFor`); duplicates (same ID from several gateways) appear once; while a gateway does not answer nothing is removed (`planRemoval(..., incomplete)`). A second home (own Somfy account, e.g. via the cloud) needs a second configuration: the settings page manages them above the tabs (selection, add, remove). Tested with two simulated gateways (`test/multi-gateway.mjs`, needs 127.0.0.2 on loopback – Linux by default).
- The platform name stays `Tahoma` (tplnet's decision 2026-11-23): cached accessories are bound to it, and a new name would mean setting up all devices, rooms and automations again. Only if the Homebridge verification review asks for it: add a new name and keep `Tahoma` registered as well (as in `@tplnet/homebridge-heos-multiroom-audio`), so existing configurations keep their accessories; `SomfyTaHoma` is taken by another verified plugin. Don't rename without asking tplnet.
- CodeQL alerts dismissed with a reason (2026-12-14; handle new ones the same way): disabled certificate checks in test files with simulated gateways (`test/cloud-client.mjs`, `test/smoke.mjs`) → *Used in tests*; `tlsInsecure` in `LocalApiClient.ts` (opt-in, logs a warning) → *Won't fix*; SHA-1 in `Device.ts` (UUIDv5 accessory IDs, not security, IDs must stay identical) → *False positive*.
- Larger changes are developed on a branch and published as betas (`X.Y.Z-beta.N`, npm dist-tag `beta`), as for 3.0.0. See `docs/releasing.md`.

## Rules for all tplnet Homebridge projects

These apply to `@tplnet/homebridge-tahoma` and `@tplnet/homebridge-heos-multiroom-audio` (`@tplnet/overkiz-client` is archived since 2026-11-23; `homebridge-tahoma-local` was never published and its repository was deleted on 2026-12-08). Keep the projects consistent: a change to the release or check process in one of them goes into all of them. New tplnet projects adopt these rules from the start.

Notes that concern several projects (a change to port, a new rule, what still has to be done in another project) are written into this section – in the `CLAUDE.md` of both projects – not only into a note of a Claude project: every session reads the `CLAUDE.md` of its repository, whichever Claude project it belongs to. When a change in one project still has to be ported to another one, note it here as an open item and remove it once it is done everywhere.

### Language and wording
- Code, comments, README, CHANGELOG and commit messages in English. No German translation of the plugin (exception for now: the German settings form of `@tplnet/homebridge-heos-multiroom-audio`).
- User-facing text says "Apple Home", not "HomeKit" (README, settings schema, log messages, execution labels). Technical code comments may keep "HomeKit".

### README
- Every README has the disclaimer: a short note at the top ("Private hobby project, developed in spare time with the help of AI tools. Use at your own risk; support is best effort. See the disclaimer.") and a "Disclaimer" section before the license / credits: private project to keep compatibility, security updates, features and bug fixes going; developed in spare time with the help of AI tools; use at your own risk, no warranty (link to the project's license); questions, bug reports and requests are handled best effort, without guarantee; not affiliated with the brands named in the project.
- Keep the "Compatibility and security" (or "Security") and "Privacy" sections up to date where the README has them.

### Documentation structure
- Keep the README short: what the project is, requirements, installation, quick configuration, compatibility and security, privacy, a "Documentation" list, contributing, disclaimer, license.
- Details go into `docs/`: `configuration.md` (all options, settings for single devices, several gateways), `troubleshooting.md` (problems, debug log, reporting a problem), `releasing.md` (maintainers), images in `docs/images/`. Each page starts with a "← Back to the README" link.
- Links from the README to `docs/` are absolute GitHub URLs (`https://github.com/tplnet/<repo>/blob/main/docs/...`) so they also work on npm; inside `docs/` relative links. `docs/` is not part of the npm package.
- Screenshots of the settings form come from a real Homebridge UI with the plugin (no real credentials, example devices only), collapsible with `<details>`. Update them when the settings form changes.

### Compatibility and CVEs
- Every change and every release: `npm audit --omit=dev` must report 0 vulnerabilities in the runtime dependencies, and plugins must start with the newest Homebridge release (smoke test against `homebridge@latest`, CI on Node.js 22, 24 and 26).
- Automated in `.github/workflows/compat.yml` (weekly, on dependency changes) and in `publish.yml` (blocks the release). Keep this documented in the README.
- Dependabot pull requests can be merged when all checks are green.

### Workflow and supply-chain hardening
- GitHub Actions are pinned to the full commit SHA with the version as comment (`uses: actions/checkout@<sha> # v7.0.1`); Dependabot (`github-actions`, also `.github/actions/*`) keeps them current. Never use a bare tag.
- Every workflow has a top-level `permissions:` block, read-only (`contents: read`) unless it needs more; jobs that need more ask for it themselves (publish: `contents: write`, `id-token: write`; CodeQL: `security-events: write`).
- `npm audit signatures` runs next to the CVE check in `compat.yml` and `publish.yml` and is listed under "Checked for this release" (`scripts/release-notes.mjs`).
- `codeql.yml` (CodeQL, `security-extended`, on main, pull requests and weekly) and `scorecard.yml` (OpenSSF Scorecard, results published) – same files in all projects, badges in the README.
- Scorecard findings (first run 2026-12-13, HEOS): **fixed** – Token-Permissions (top-level `permissions` read-only, write only in the job that needs it; also `release-notes.yml`), Vulnerabilities (Scorecard also counts dev dependencies: keep the full `npm audit` clean, `npm audit fix` for the lock file), Pinned-Dependencies for npm in `publish.yml` (exact `npm@X.Y.Z` instead of `npm@latest`, update it by hand; Scorecard still asks for a hash, so the alert is dismissed as well). **Dismissed with a reason** (won't fix): Pinned-Dependencies for `npm install --no-save homebridge@latest` / `@${{ matrix.homebridge }}` (intended: the compatibility tests use the newest Homebridge), Maintained (repository younger than 90 days, goes away by itself), Code-Review and Branch-Protection (single maintainer, no second reviewer; `main` is protected against deletion and force pushes), Fuzzing, CII-Best-Practices, SAST (CodeQL runs on every change since 2026-12-14; older commits and direct pushes without a pull request are not counted, so the score improves over time). Handle the same findings in all projects the same way.
- Repository settings (done by the maintainer): secret scanning with push protection; tag ruleset `v*` (restrict creation, update, deletion; bypass: repository admin).
- The README section "Compatibility and security" / "Security" lists these measures.
- Added 2026-12-13 in `@tplnet/homebridge-tahoma` 3.2.0-beta.3 and in `@tplnet/homebridge-heos-multiroom-audio` (workflows only).

### Malware scan
- Dependencies are installed with `npm ci --ignore-scripts` in every workflow (their install scripts never run). Our own packages must not need install scripts.
- `.github/workflows/malware.yml` (weekly, on dependency changes, on demand) and `publish.yml` (blocks the release) run the composite action `.github/actions/malware-scan`: OSV-Scanner (pinned version, SHA-256 checked) against `package-lock.json` – any known malicious package (OSV `MAL-…`) fails – and ClamAV over the `npm pack` tarball and `node_modules` (signatures cached between runs). The logic is in `scripts/malware-scan.mjs` (`npm run malware`, needs `osv-scanner` and `clamscan` locally).
- `.github/actions/malware-scan`, `malware.yml` and `scripts/malware-scan.mjs` are identical in all projects; new projects copy them. To update OSV-Scanner, change version and SHA-256 (from `osv-scanner_SHA256SUMS` of the release) in the action in all projects.
- README: "Malware scan" badge next to the other workflow badges and a bullet in "Compatibility and security" / "Security"; SECURITY.md describes the scan.

### Homebridge UI and log
- The window *Plugin Logs* (Homebridge UI → *Plugins* → ⋮) only shows log lines that start with the cyan prefix `[<name>]`, where `<name>` is the `name` of the plugin's config entry (without one: the package name, which Homebridge doesn't use for the plugin's lines – the window then stays empty except right after a restart). Every plugin's settings schema therefore has a `name` field with a default, and the plugin logs through the Homebridge logger. Own console output (e.g. a debug console log) uses the same prefix: `` `\x1b[36m[${config.name}]\x1b[39m` ``. Found in `@tplnet/homebridge-heos-multiroom-audio` 1.5.1-beta.8. Checked 2026-11-28 in the test Homebridge (Homebridge 2.5.0) with `@tplnet/homebridge-tahoma` 3.0.3 as a child bridge: with an empty `name` and with no `name` at all, Homebridge prefixed the plugin's lines with the package name and the window still showed them – so the TaHoma plugin needs no hint; keep the `name` field with a default anyway.
- Homebridge verification checks (homebridge/plugins, automatic): the settings schema must not use `"required": true/false` on single fields – required fields are listed as `"required": ["a", "b"]` at object level (JSON Schema); `package.json` keywords declare the transport: `supports-hap` for plugins that publish HAP accessories (`supports-matter` only for plugins that register Matter accessories themselves). Found in the verification request of `@tplnet/homebridge-heos-multiroom-audio` (fixed in 1.5.2-beta.1).

- Custom settings pages (`@homebridge/plugin-ui-utils`): `homebridge.updatePluginConfig(configs)` does not replace the configurations – the Homebridge UI copies each one over the old one (`Object.assign`, by position). A key that is missing in the new configuration therefore stays after saving (e.g. the last entry of a list removed in the form, or leftovers of a removed configuration where the next one moves up). Send removed keys as `undefined` (kept by `postMessage`, dropped when the UI saves the JSON) and hand all changes to the UI through one function that remembers what the UI holds (also after `configChanged`). `createForm` also adds an empty entry with defaults to arrays of objects: filter entries without their required field before saving. Found in `@tplnet/homebridge-tahoma` 3.1.0 (fixed in 3.1.1-beta.1: `withRemovedKeys`, `sendConfig`); reproduce with a local Homebridge and `homebridge-config-ui-x` (`dist/bin/standalone.js -U <storage> -P <plugins> -I`) driven by Playwright.
- Enums from `homebridge` (e.g. `Perms`, `Formats`, `LogLevel`): since the type definitions of Homebridge 2.5.1 a non-`const` enum imported from `homebridge` stays a runtime import of the `homebridge` package, which a plugin can't rely on. Take them from `api.hap` or use type-only imports (`import type`); the smoke test with the devDependency `homebridge@^2.5.1` catches it. Checked 2026-11-30: TaHoma fixed in 3.1.0, HEOS not affected (`LogLevel` is a `const enum` and inlined, `dist/*.js` has no import of `homebridge`).

### Test environment
- Betas and configuration changes are tested in a separate test Homebridge first (container on the maintainer's Synology, UI port 8582, never paired with Apple Home), not in the live Homebridge. Commands from it still reach the real devices, so tests use harmless devices or scenes. Set up 2026-11-24, used for both plugins.

### Release process
1. Write a `## X.Y.Z (YYYY-MM-DD)` section at the top of `CHANGELOG.md` **before** `npm version`. Each entry starts with what changes for the user (Apple Home, Homebridge UI, log), technical details after it. With several entries, group them under `### Added`, `### Changed`, `### Fixed`, `### Security`.
2. `npm version patch|minor|major` (the npm `version` script runs `scripts/release-notes.mjs` and refuses to continue without the section), then `git push --follow-tags` (needs annotated tags).
3. `publish.yml` checks tag, CHANGELOG, CVEs, lint, build and Homebridge compatibility, **stages** the package with `npm stage publish` (pre-releases with the dist-tag of their identifier, e.g. `--tag beta` for `X.Y.Z-beta.N`, which the Homebridge UI uses to offer newer betas) and creates the GitHub release: title = version without "v", notes from CHANGELOG plus the "Checked for this release" block and a "Changelog" link, `--generate-notes`, pre-releases marked as such.
4. The maintainer approves the staged version with his passkey (npmjs.com → Staged Packages, or `npm stage approve <id>`).
- Never run `npm publish` manually (npm Trusted Publishing is stage-only; a manual publish burns the version number).
- `release-notes.yml` (Actions → Release notes → tag or `all`) refills existing releases from CHANGELOG.

### Git and security
- Commit as `tplnet <tplnet@users.noreply.github.com>`; never put the maintainer's real name or e-mail into commits or files.
- Commit messages describe the change in this repository only – no reference to the other project (e.g. no "as in HEOS" / "ported from TaHoma"), even when the same change is made in both.
- The default branch is `main` in all projects (TaHoma renamed from `master` on 2026-12-08); it is protected against deletion and force pushes. Security issues: private vulnerability reporting (see `SECURITY.md`).
- Never commit credentials, tokens or gateway PINs; mask them in logs and issues.
