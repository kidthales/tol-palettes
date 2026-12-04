# Changelog

All notable changes to `@kidthales/tol-palettes` are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0-rc.1] - 2026-12-03

### Added
- **PEP 561 Static Typing & Wheel Package Layout (`dist/py/`, `pyproject.toml`)**: Added stdlib type annotations (`from __future__ import annotations`, `Final`, `Mapping`, `NamedTuple`, `@overload`) to `dist/py/tol_palettes.py`, generated `dist/py/py.typed`, and mapped `tol_palettes/__init__.py` + `tol_palettes/py.typed` into wheels via `[tool.hatch.build.targets.wheel.force-include]` (#95).
- **Godot 4.x Helpers, Deterministic UIDs & Opt-In Headless Verification (`dist/godot/`, `tools/verify-godot.mjs`)**: Added `get_bad()`, `get_discrete_colors()`, `interpolate()`, `sample()`, `lut_bad` lookup, and release-safe `push_error()` fallbacks to `TolPalettes`, minted deterministic 63-bit `uid://` identifiers for `.tres` and `.gd.uid` resources, and added `npm run verify:godot` (#96).

### Changed
- **BREAKING — Python Minimum Version `>=3.11` (`pyproject.toml`)**: Raised `requires-python` from `>=3.9` to `>=3.11` and updated trove classifiers to `3.11`–`3.14` (#95).
- **BREAKING — Strict `lut` Validation (`dist/py/tol_palettes.py`)**: `tol_cmap_colors()` and `tol_cmap()` now raise `TypeError` for `bool`, `int` subclasses, or non-`int` `lut` values and `ValueError` for out-of-range `rainbow_discrete` LUTs (`1..23`) or non-`None` `lut` on non-LUT colormaps (instead of silently defaulting to `22`) (#95).
- **BREAKING — Deduplicated Godot Addon Layout (`dist/godot/addons/tol_palettes/`)**: Removed duplicate top-level `dist/godot/*.tres` and `dist/godot/tol_palettes.gd` files in favour of the canonical `dist/godot/addons/tol_palettes/` plugin layout (#96).
- **Immutable `MappingProxyType` Dicts & Pickle-Safe Singleton NamedTuples (`dist/py/tol_palettes.py`)**: Wrapped `SCHEMES` and internal lookup mappings in `types.MappingProxyType` with tuple colour sequences, and pre-defined module-level `NamedTuple` classes/instances for the 6 qualitative sets (`pickle`-safe with zero per-call class allocation) (#95).
- **Ecosystem API & Migration Guides (`docs/js.md`, `docs/css.md`, `docs/python.md`, `docs/game.md`)**: Documented the frozen `v1.0.0` API surface, discriminated TypeScript types, `./sri` / `./schemes.json` / `./schema/scheme.schema.json` exports, rainbow CSS tokens, Python PEP 561 typing and strict `lut` errors, and deduplicated Godot addon migration (#97).
- **Godot Addon & Verification Hardening (`dist/godot/`, `tools/verify-godot.mjs`, `docs/game.md`)**: Hardened `verify-godot` with engine-native Godot 4.x `ResourceUID` and `ResourceLoader.load(uid_text)` resolution checks across `tol_palettes.gd.uid` and all 22 `.tres` headers, enforced `TolPalettes.MAX_SAMPLE_COUNT` (`4096`) bounds in `sample()`, and routed `get_discrete_rainbow()` and `get_discrete_rainbow_bad()` through `_get_scheme_or_empty("rainbow-discrete")` (#124).
- **Version Bump (`1.0.0-rc.1`)**: Synchronized `package.json`, `package-lock.json`, `pyproject.toml` (`1.0.0rc1`, `"Development Status :: 4 - Beta"`), `CITATION.cff` (`2026-12-03`), `dist/godot/addons/tol_palettes/plugin.cfg`, `dist/py/tol_palettes.py`, `dist/sri.json`, `dist/manifest.json`, `dist/SHA256SUMS.txt`, and pinned CDN/SRI documentation references (#97).

## [1.0.0-beta.1] - 2026-12-01

### Added
- **Discriminated TypeScript Interpolation Safety (`dist/js/index.d.ts`)**: Added `InterpolatableScheme`, `DiscreteOnlyScheme`, and `isInterpolatable()` type guard in `tools/generate-js.mjs`, restricting `interpolate()` and `sample()` overloads to continuous/interpolatable schemes at compile time while adding `getNamed()` overloads (#93).
- **`getNamed()` Colour Lookup & Strict Runtime Guards (`dist/js/index.js`)**: Exported `getNamed(scheme, name)` for named swatch lookup, added `/* @__PURE__ */` recursive `freeze()` across all exported scheme objects (preserving bundler tree-shaking), and enforced strict input validation (`NaN`/`Infinity` rejection in `rgbToHex()`, integer/LUT-key bounds in `discreteColors()`, finite checks in `interpolate()` where out-of-range values clamp, and positive-integer count checks in `sample()`) (#92).
- **Rainbow Per-LUT Bad & Subrange CSS Tokens (`dist/css/`)**: Emitted `--tol-rainbow-discrete-n<1..23>-bad` (`#FFFFFF` for `1..22`, `#777777` for `23`) and `--tol-rainbow-smooth-<subrangeId>-gradient` / `-bad` custom properties in `tools/generate-css.mjs` (#94).
- **Reference Gallery Metadata Display (`dist/gallery/`)**: Rendered `lutBad`, `discreteIndexes`, and `subranges` metadata sections in `tools/generate-gallery.mjs` (`dist/gallery/index.html`) (#94).

### Fixed
- **Gallery Rapid-Click Copy Timer Race (`dist/gallery/gallery.js`)**: Tracked per-button copy feedback timers via `data-copy-hex` and a `WeakMap` to prevent label corruption on rapid double-clicks (#94).

### Changed
- **BREAKING — Discriminated TypeScript Interpolation Signatures (`dist/js/index.d.ts`)**: `interpolate()` and `sample()` now require `InterpolatableSchemeId | InterpolatableScheme` and no longer accept arbitrary `string` IDs or unnarrowed `Scheme` values. Callers passing a `Scheme` from `get()` or `getScheme()` must narrow with `isInterpolatable(scheme)` first (#93).
- **Version Bump (`1.0.0-beta.1`)**: Synchronized `package.json`, `package-lock.json`, `pyproject.toml` (`1.0.0b1`, `"Development Status :: 4 - Beta"`), `CITATION.cff` (`2026-12-01`), `dist/godot/addons/tol_palettes/plugin.cfg`, `dist/py/tol_palettes.py`, `dist/sri.json`, `dist/manifest.json`, `dist/SHA256SUMS.txt`, and pinned CDN/SRI documentation references (#94).

## [1.0.0-alpha.1] - 2026-11-14

### Added
- **Deterministic Version Synchronization (`tools/sync-version.mjs`)**: Added `npm run sync:version` with SemVer-to-PEP-440 mapping, PyPI `Development Status` classifier synchronization, atomic rollback on failure, and automated updates for pinned CDN `@<version>` and SHA-384 SRI digests in `docs/css.md`, `SECURITY.md`, and `CONTRIBUTING.md` (#89).
- **Python `__version__` & Release Manifest Coverage**: Exported `__version__` in `dist/py/tol_palettes.py` (`tools/generate-py.mjs`) and added `dist/js/index.js` to `dist/manifest.json` and `dist/SHA256SUMS.txt` (`tools/package-assets.mjs`) (#89).
- **Supply-Chain & Release Pipeline Hardening**: Added 8-target version parity, `SHA256SUMS.txt` standalone upload coverage, and doc SRI verification gates in `tools/lint.mjs`, plus regression tests in `tests/sync-version.test.mjs` and `tests/ci.test.mjs` (#89, #90).
- **JSON Schema Subpath Export & Hosted `$id`**: Added `"./schema/scheme.schema.json"` to `package.json` `exports`, updated `schema/scheme.schema.json` `$id` to `https://tol-palettes.kidthales.com/schema/scheme.schema.json`, and published `dist/gallery/schema/scheme.schema.json` via `tools/generate-gallery.mjs` (#91).

### Changed
- **Pre-Release Registry Routing, Verified-SHA Pinning & Sigstore Attestations**: Updated `.github/workflows/release.yml` to publish SemVer prereleases under npm `--tag next` (`--tag latest` for stable), migrate `publish-npm` to tokenless OIDC Trusted Publishing (`>=24.5.0 <25` Node range with native `npm >= 11.5.1` plus fail-closed version guard, `environment: npm`, `id-token: write`) (#109), validate PEP 440 parity in `tag-guard`, pin `verify` and all downstream publish/attach jobs to `needs.tag-guard.outputs.sha` (eliminating tag TOCTOU), verify post-publish PyPI SHA-256 digests against `dist_pypi/` (`skip-existing` pre-check warning), and attest all 12 uploaded release assets (including `LICENSE` and `NOTICE`) via Sigstore (#90).
- **CI Python Matrix (`3.11`–`3.14`) & `matplotlib==3.11.2`**: Expanded `.github/workflows/ci.yml` verify matrix legs across Python `3.11`, `3.12`, `3.13`, and `3.14` (aligned `scripts/ci-local.ps1` Python `3.11+` hint), and bumped `requirements-ci.txt` to `matplotlib==3.11.2` for Python `3.14` compatibility (`pyproject.toml` `requires-python` floor stays `>=3.9` until Wave 3) (#90).
- **Upstream SRON Crosscheck**: Verified zero colour drift across all 22 schemes against upstream SRON sources (`node tools/extract.mjs --check`) and refreshed `source.retrieved` to `2026-11-14` across `data/schemes/*.json` and `docs/crosscheck-report.md` (#91).
- **Version Bump (`1.0.0-alpha.1`)**: Synchronized `package.json`, `package-lock.json`, `pyproject.toml` (`1.0.0a1`, `"Development Status :: 3 - Alpha"`), `CITATION.cff` (`2026-11-14`), `dist/godot/addons/tol_palettes/plugin.cfg`, `dist/py/tol_palettes.py`, `dist/sri.json`, `dist/manifest.json`, `dist/SHA256SUMS.txt`, and pinned CDN/SRI documentation references (#91).

## [0.3.1] - 2026-11-06

For the full narrative release notes, see [`docs/RELEASE_NOTES_V0_3_1.md`](docs/RELEASE_NOTES_V0_3_1.md).

### Changed
- Toned down repetitive personal name references across runtime messages, metadata, Godot GDScript helper, JS ESM module, and gallery templates (#76).
- Bumped project version to `0.3.1` across `package.json`, `package-lock.json`, and `pyproject.toml`.
- Updated `dist/godot/addons/tol_palettes/plugin.cfg` to register `version="0.3.1"`.
- Pinned CDN references in `docs/css.md`, `SECURITY.md`, and `CONTRIBUTING.md` to `0.3.1`.
- Updated `CITATION.cff` release version to `0.3.1` and release date to `2026-11-06`.
- Regenerated all distribution artifacts, bundle archives (`dist/assets/*.zip`), and manifests (`dist/manifest.json`, `dist/sri.json`, `dist/sri.d.ts`, `dist/SHA256SUMS.txt`) with `0.3.1` metadata and fresh cryptographic hashes.

### Security
- Bumped `fast-uri` dependency from `3.1.8` to `3.1.9` in dependency trees (#74).

## [0.3.0] - 2026-11-05

For the full narrative release notes, see [`docs/RELEASE_NOTES_V0_3_0.md`](docs/RELEASE_NOTES_V0_3_0.md).

### Added
- **Clean-Room Supply Chain & Cryptographic Integrity**:
  - Deterministic release asset packaging (`tools/package-assets.mjs` and `tools/zip-util.mjs`) generating reproducible zip archives (`tol-palettes-godot.zip`, `tol-palettes-aseprite.zip`, `tol-palettes-gpl.zip`) with fixed timestamps and normalized file permissions.
  - Path jail utility (`tools/path-jail.mjs`) confining in-repo asset generation strictly within designated `dist/` distribution boundaries.
  - Automated generation of cryptographic release manifests (`dist/manifest.json`, `dist/sri.json`, `dist/sri.d.ts`, and `dist/SHA256SUMS.txt`).
  - Added `./sri` and `./schemes.json` export subpaths in `package.json` with dedicated TypeScript definitions (`dist/sri.d.ts`, `dist/json/schemes.d.ts`).
  - GitHub Actions SLSA build provenance attestations on all release assets via `actions/attest-build-provenance`.
- **Workflow Security & Static AST Auditing**:
  - YAML AST workflow security auditor (`tools/check-workflows.mjs`) enforcing structural permissions, 40-character commit SHA pinning, checkout credential isolation (`persist-credentials: false`), timeout limits, and rejecting unescaped expression injections in run scripts.
  - Remote CI security scanning job with `gitleaks` secret audit and `zizmor` GitHub Actions static analysis pinned to v1.31.1.
  - 4-leg verification matrix across Node [22, 24] and Python [3.12, 3.13] across Ubuntu, Windows, and macOS runners.
  - Fail-closed tag-guard job in `.github/workflows/release.yml` verifying exact version alignment across `package.json`, `pyproject.toml`, `CITATION.cff`, and `plugin.cfg` before triggering release jobs.
- **Bundle Budgets & Quality Gates**:
  - Automated bundle size budget verification (`tools/check-budgets.mjs` via `npm run check:budgets`) tracking raw, gzip (level 9), and brotli (quality 11) sizes across all distributable bundles against hard limits.
  - Dual `tsconfig` verification gate (`check:types`) validating exports across both `bundler` and `node16` module resolution strategies.
  - Real `matplotlib` colormap testing in `tests/py.test.mjs` verifying RGBA stop sampling, bad color fallbacks, and boundary conditions.
  - Swatch gallery Content Security Policy hardening (`base-uri 'none'`, `form-action 'none'`, `script-src 'self'`).

### Changed
- Bumped project version to `0.3.0` across `package.json`, `package-lock.json`, and `pyproject.toml`.
- Updated `dist/godot/addons/tol_palettes/plugin.cfg` to register `version="0.3.0"`.
- Pinned CDN references in `docs/css.md`, `SECURITY.md`, and `CONTRIBUTING.md` to `0.3.0`.
- Updated `SECURITY.md` supported versions table to include `0.3.x`.
- Updated `CITATION.cff` release version to `0.3.0` and release date to `2026-11-05`.
- Upgraded `scripts/ci-local.ps1` to a 5-gate local CI runner generating cryptographic CI receipts (`.ci-local/receipt.json`).

## [0.2.0] - 2026-10-28

For the full narrative release notes, see [`docs/RELEASE_NOTES_V0_2_0.md`](docs/RELEASE_NOTES_V0_2_0.md).

### Added
- **Multi-Ecosystem Distribution & Packaging**:
  - Published to npm public registry (`@kidthales/tol-palettes`) with dual-publishing support for GitHub Packages.
  - Python distribution (`tol-palettes`) on PyPI via Hatchling and GitHub Actions OIDC Trusted Publishing (`id-token: write`).
  - Turnkey Godot 4.x addon in `dist/godot/addons/tol_palettes/` with `plugin.cfg` registering version `0.2.0`.
  - Automated release assets bundling (`tol-palettes-godot-v0.2.0.zip`, `tol-palettes-gpl-v0.2.0.zip`, `tol-palettes-aseprite-v0.2.0.zip`, and `tol-palettes-json-v0.2.0.zip`).
- **GitHub Pages & Documentation**:
  - Live documentation and swatch gallery deployed to [tol-palettes.kidthales.com](https://tol-palettes.kidthales.com) via GitHub Actions Pages workflow.
  - Ecosystem documentation guides in `docs/` (CSS, JS/TS, Python, Godot, GPL/Aseprite).
  - Open source governance files: `CODE_OF_CONDUCT.md`, `CONTRIBUTING.md`, `SECURITY.md`, and issue/PR templates.
- **Local CI & Developer Tooling**:
  - Introduced `scripts/ci-local.ps1` automating all 4 local quality gates (linting, schema validation, test runner, build artifact checks).

### Changed
- Bumped project version to `0.2.0` across `package.json`, `package-lock.json`, and `pyproject.toml`.
- Pinned CDN references in `docs/css.md` to `0.2.0`.
- Added npm and PyPI version badges to `README.md`.

### Fixed
- Fixed gallery color masking and contrast compliance across interactive preview buttons and swatch elements.

### Errata
- Corrected Godot GDScript usage example in `docs/game.md` (`TolPalettes.MUTED_RED` -> `TolPalettes.MUTED_ROSE`) to align with canonical colour naming in `tol_colors.py`.
- Hardened static reference gallery for strict `Content-Security-Policy: script-src 'self'` by extracting inline script into external `dist/gallery/gallery.js`.
- Synchronized release asset bundle paths in `.github/workflows/release.yml` with generated distribution archives (`dist/assets/tol-palettes-{godot,aseprite,gpl}.zip`).

## [0.1.1] - 2026-10-18

### Documentation & Tooling
- Verified and documented complete 3-way alignment across the live website, Python reference module, and historical technote PDF (`colourschemes.pdf` Issue 3.2) in `docs/crosscheck-report.md`.
- Enhanced `tools/extract.mjs` to generate the 3-way crosscheck matrix automatically.
- Refreshed retrieval provenance timestamp (`retrieved: 2026-10-18`) across all 22 scheme files and regenerated all distribution artifacts in `dist/`.

## [0.1.0] - 2026-10-17

### Added
- Canonical JSON dataset (`data/schemes/*.json`) and JSON Schema (`schema/scheme.schema.json`) for all 22 Paul Tol colour schemes (qualitative, diverging, sequential, and special).
- Deterministic multi-environment generators (`npm run generate`):
  - **CSS (`dist/css/`)**: Per-scheme custom properties (`--tol-<scheme>-*`) and unified `tol.css` bundle.
  - **JavaScript / TypeScript (`dist/js/`, `dist/json/`)**: Tree-shakeable ESM module (`index.js` + `index.d.ts`) with `interpolate`, `discreteRainbow`, `discreteColors`, and `sample` helpers.
  - **Python (`dist/py/tol_palettes.py`)**: Standalone Python module compatible with `matplotlib` colormaps (`tol_cset`, `tol_cmap`).
  - **Game Engines & Pixel Art (`dist/godot/`, `dist/gpl/`, `dist/aseprite/`)**: Godot 4.x `ColorPalette` `.tres` resources, `tol_palettes.gd` constants script, and GIMP/Aseprite `.gpl` palettes.
  - **Offline Reference Gallery (`dist/gallery/index.html`)**: Interactive swatch explorer with WCAG contrast ratios and keyboard navigation.
- Automated linter (`tools/lint.mjs`) and packaging regression test suite (`tests/package.test.mjs`).
- Full BSD-3-Clause `LICENSE` and third-party attribution `NOTICE`.
