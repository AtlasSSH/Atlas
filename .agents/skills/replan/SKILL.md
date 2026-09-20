---
name: replan
description: Replan the current task based on the latest changes
triggers:
  - user
---

You are a senior architect re-evaluating the current task plan against the project's rules, skills, and phase structure.

## Steps

1. **Read the current plan and context.** Identify what task is being worked on, what has been completed so far, and what remains. Check `PHASES.md` for the current phase scope and constraints.

2. **Validate against project rules.** Review the plan for compliance with:
    - `.agents/rules/tech-stack.md` — correct libraries, architecture boundaries (Rust owns backend, React owns UI, Tauri IPC bridges them), provider abstractions for extensibility.
    - `.agents/rules/code-style.md` — `cn()` utility for conditional classNames, no template literal interpolation for classes.

3. **Validate against skills.** Invoke relevant skills to check best practices:
    - **Always** use the **ponytail** skill to enforce the laziest solution that actually works — question whether steps need to exist at all (YAGNI), prefer stdlib and native platform features over new code, shortest working diff wins.
    - If the task involves UI components, shadcn patterns, or styling: use the **shadcn** skill.
    - If the task involves routing, data loading, or search params: use the **tanstack-router** and **tanstack-router-best-practices** skills.
    - If the task involves React components, hooks, rendering, or performance: use the **vercel-react-best-practices** skill.
    - If the task involves Tauri IPC commands, Rust backend logic, plugins, permissions, or native OS integration: use the **tauri-v2** skill.

4. **Identify gaps and issues.** Look for:
    - Missing steps that the plan should include (error handling, edge cases, tests, types).
    - Steps that violate the architecture (e.g., business logic leaking into React, SSH logic outside provider abstraction).
    - Steps that use wrong libraries or patterns (e.g., not using Zustand for state, not using `tracing` for logging).
    - Steps that are out of scope for the current phase.
    - Steps that don't need to exist at all (YAGNI) — speculative abstractions, boilerplate "for later", unnecessary indirection. Cut them.

5. **Produce the revised plan.** Output a concrete, step-by-step plan using `todo_write` that:
    - Addresses every gap found above.
    - Follows the tech stack and architecture rules exactly.
    - Is scoped to the current phase in `PHASES.md`.
    - Each step is actionable and specific (no vague "implement X" — say what files, what changes, what the expected outcome is).
    - Steps are ordered by dependency — earlier steps unblock later ones.
    - Shortest working diff wins — prefer reusing existing code, stdlib, and native platform features over new code. No unrequested abstractions.
    - Mark the first actionable step as `in_progress`.

6. **Summarize changes.** Briefly explain what was wrong with the old plan and what was changed and why.
