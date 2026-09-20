---
name: push
description: Push automatically
triggers:
  - user
---

Version numbers follow `vX.Y.Z` (semantic versioning), where:

- **X (major)**: Bump when there are breaking changes or incompatible API changes.
- **Y (minor)**: Bump when new features are added in a backwards-compatible manner.
- **Z (patch)**: Bump for backwards-compatible bug fixes, small tweaks, or routine pushes (this is the most common bump).

By default, increment the patch number (`Z`) for each push. Only bump `X` or `Y` when the commit clearly warrants it (e.g. `feat:` → minor, `BREAKING CHANGE:` → major).

1. Check `git status` and `git log` for uncommitted changes and the latest tag (`git tag --sort=-v:refname | Select-Object -First 1`).
2. List unpushed commits with `git log origin/main..HEAD --oneline` (if no remote tracking branch exists, use `git log --oneline -10` instead). Review all unpushed commit messages to determine the highest-impact commit type among them.
3. Determine the next version by incrementing the appropriate version segment based on the most significant unpushed commit type:
    - `BREAKING CHANGE:` or `!:` in any unpushed commit → bump **major** (`X`)
    - Any `feat:` commit → bump **minor** (`Y`)
    - Otherwise (e.g. `fix:`, `chore:`, `refactor:`, `docs:`) → bump **patch** (`Z`)
    - Default to **patch** if no unpushed commits exist (e.g. `v0.1.107` → `v0.1.108`).
4. Update the internal version numbers to match the new tag (without the `v` prefix) in these files:
    - `package.json` (`version` field)
    - `src-tauri/Cargo.toml` (`version` field)
    - `src-tauri/tauri.conf.json` (`version` field)
5. Stage all changes with `git add -A`.
6. Commit with a message following conventional commits style (e.g. `feat: ...`, `fix: ...`, `chore: bump version to X.Y.Z`).
7. Create the git tag matching the new version (e.g. `git tag v0.1.108`).
8. Push the commit and the tag: `git push origin main && git push origin v0.1.108`.
9. If a tag for the same version already exists on the remote, delete it first both locally (`git tag -d <tag>`) and remotely (`git push origin :refs/tags/<tag>`) before re-creating it.
