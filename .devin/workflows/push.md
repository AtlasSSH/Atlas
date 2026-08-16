---
description: Push automatically
auto_execution_mode: 3
---

Version numbers follow `vX.Y.Z` (semantic versioning), where:

- **X (major)**: Bump when there are breaking changes or incompatible API changes.
- **Y (minor)**: Bump when new features are added in a backwards-compatible manner.
- **Z (patch)**: Bump for backwards-compatible bug fixes, small tweaks, or routine pushes (this is the most common bump).

By default, increment the patch number (`Z`) for each push. Only bump `X` or `Y` when the commit clearly warrants it (e.g. `feat:` → minor, `BREAKING CHANGE:` → major).

1. Check `git status` and `git log` for uncommitted changes and the latest tag (`git tag --sort=-v:refname | Select-Object -First 1`).
2. Determine the next version by incrementing the appropriate version segment based on the commit type (default: patch, e.g. `v0.1.107` → `v0.1.108`).
3. Update the internal version numbers to match the new tag (without the `v` prefix) in these files:
    - `package.json` (`version` field)
    - `src-tauri/Cargo.toml` (`version` field)
    - `src-tauri/tauri.conf.json` (`version` field)
4. Stage all changes with `git add -A`.
5. Commit with a message following conventional commits style (e.g. `feat: ...`, `fix: ...`, `chore: bump version to X.Y.Z`).
6. Create the git tag matching the new version (e.g. `git tag v0.1.108`).
7. Push the commit and the tag: `git push origin main && git push origin v0.1.108`.
8. If a tag for the same version already exists on the remote, delete it first both locally (`git tag -d <tag>`) and remotely (`git push origin :refs/tags/<tag>`) before re-creating it.
