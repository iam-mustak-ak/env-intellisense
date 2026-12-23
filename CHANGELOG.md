# Changelog

All notable changes to the **env-intellisense** extension will be documented in this file.

This project follows the recommendations of  
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/)  
and uses [Semantic Versioning](https://semver.org/).

---

## [1.2.1] - 2026-12-24

### Fixed

-   Ctrl / Cmd + Click on a URL value in an env file opened the browser. It now goes to the code that uses the variable, and only opens the URL if the variable is unused.
-   Ctrl / Cmd + Click and the hover card work anywhere on a variable's line again, not only on its name.

## [1.2.0] - 2026-12-23

### Added

-   Support for all common env syntax: lowercase, dotted and dashed keys, `export`, spaces around `=`, `KEY: value`, JSON, bare keys and multi-line quoted values.
-   Support for more env files, including `*.env`, `.envrc`, `.flaskenv` and `.dev.vars`, plus custom names.
-   Usage detection for 25+ languages, shell scripts, Docker, Compose and CI files, and for destructuring such as `const { X } = process.env`.
-   Hover card with definitions and usages, and navigation from code to env files.
-   Status bar summary and a command to browse all variables.
-   Settings and theme colors.

### Changed

-   Redesigned inline usage as colored labels.
-   Only changed files are scanned again, and unsaved edits are included.
-   Usages in commented-out lines are no longer counted.
-   Ctrl / Cmd + Click in env files now works on the key rather than the whole line.

### Fixed

-   `process.env.X` and `import.meta.env.X` were counted twice.

## [1.1.3] - 2026-01-30

### Added
-   Support for `env("VAR")` and `env('VAR')` usage tracking and IntelliSense.
-   Codebase refactoring for better modularity and maintainability.

## [1.1.1] - 2026-01-03

### Fixed

-   Fixed extension not activating automatically after installation
-   Added proper `activationEvents` for JS/TS files and `.env` workspaces

### Added

-   Support for multiple environment variable access patterns:
    -   `process.env.VAR`
    -   `import.meta.env.VAR`
    -   `env.VAR`
-   Improved usage detection reliability across files

### Improved

-   More stable workspace scanning
-   Better handling of file change events

---

## [1.1.0] - 2026-01-01

### Added

-   Initial release of **env-intellisense**
-   Environment variable IntelliSense from `.env` files
-   Workspace-wide usage counting
-   Inline usage display inside `.env` files
-   File path tracking for env variable usage
-   Ctrl / Cmd + Click navigation to usage locations
-   Live updates with debounced scanning
