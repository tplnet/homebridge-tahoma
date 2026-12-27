# Compatibility and security

[← Back to the README](../README.md)

This plugin is kept compatible with the **newest Homebridge release** and free of **known vulnerabilities (CVEs)** and **malware**:

- **Weekly and on every dependency change** the [Compatibility & CVE check](https://github.com/tplnet/homebridge-tahoma/actions/workflows/compat.yml) workflow
  - runs `npm audit` – any known vulnerability in the runtime dependencies fails the check,
  - builds the plugin and starts it with **homebridge@latest** and **homebridge@beta** on Node.js 22, 24 and 26 (`npm run smoke`): the plugin must load, be accepted as compatible (`engines`) and initialise without errors.
- **Every release** runs the same CVE, malware and Homebridge checks before the version is staged on npm – a release with a known vulnerability, malware or an incompatibility is not published.
- **Malware scan** ([workflow](https://github.com/tplnet/homebridge-tahoma/actions/workflows/malware.yml), weekly, on every dependency change and before every release): [OSV-Scanner](https://google.github.io/osv-scanner/) checks all dependencies against the list of **known malicious npm packages**, and [ClamAV](https://www.clamav.net/) scans the package as it is published plus all installed dependencies for **malware**. Dependencies are installed with `npm ci --ignore-scripts`, so their install scripts never run in the build.
- **Dependabot** opens weekly pull requests for dependency and GitHub Actions updates. Each of them runs CI and the full compatibility & CVE check (Homebridge latest/beta, Node.js 22/24/26) – when all checks are green, the update can simply be merged.
- **Code analysis:** [CodeQL](https://github.com/tplnet/homebridge-tahoma/actions/workflows/codeql.yml) checks the code for typical security problems on every change and weekly; [OpenSSF Scorecard](https://scorecard.dev/viewer/?uri=github.com/tplnet/homebridge-tahoma) rates the security practices of the project.
- **Build and release chain:** all GitHub Actions are pinned to a fixed version (commit), every workflow gets read-only access unless it needs more, `npm audit signatures` verifies the registry signatures and provenance of all dependencies, and releases are published with npm Trusted Publishing and provenance – each version is staged and only goes live after the maintainer approves it. Release tags can only be created by the maintainer.
- **Token and password encrypted** (since 3.2): the plugin settings save them in `config.json` as `"enc:v1:…"` (AES-256-GCM) instead of plain text, with a random key of your installation in the file `tahoma-secret.key` in the Homebridge storage directory, readable only by the Homebridge user (the plugin restricts it again if a restored backup made it readable for others). A copy or screenshot of `config.json` does not reveal them. [Details](configuration.md#password-and-token-in-configjson)
- **Only your gateway** (local API): its certificate is checked against the Overkiz root CA built into the plugin, and – with the gateway PIN, which the *Connection* tab fills in also for a gateway given by its IP address (since 3.2) – it must be the certificate of exactly your gateway. Another device in the network cannot pose as it.

Found a security issue? Please report it privately via GitHub (*Security* → *Report a vulnerability*) instead of a public issue.
