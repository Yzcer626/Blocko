---
name: monorepo-workflow
description: >-
  Rules, script commands, dependency management, and build workflows for the Blocko
  pnpm monorepo workspace. Use when creating packages, linking internal dependencies,
  managing scripts, or configuring Vite/Turbo/TypeScript configs.
---

# Monorepo Workflow Skill (Blocko)

This skill guides the structure, dependency management, and package resolution for the **pnpm workspace** monorepo.

---

## 1. Directory Structure

```
.
├── packages/
│   ├── core/                  # Pure TS: Data models, CRDT, sync logic, algorithms
│   ├── pal/                   # Platform Abstraction Layer interfaces
│   ├── skins/                 # Independent official skin packages conforming to skin protocol
│   ├── ui/                    # Shared canvas topology host, design tokens, DLC store manager
│   └── tsconfig/              # Shared base tsconfig files
├── apps/
│   ├── desktop/               # Tauri v2 application
│   ├── web/                   # Standalone Web application (Vite + PWA)
│   └── mobile/                # KMP / Compose Multiplatform (or wrapper)
├── pnpm-workspace.yaml
├── package.json
└── turbo.json                 # Turbo pipeline configuration
```

---

## 2. Workspace Dependencies

Internal dependencies must use `workspace:*`:

```json
{
  "name": "@blocko/web",
  "dependencies": {
    "@blocko/core": "workspace:*",
    "@blocko/ui": "workspace:*"
  }
}
```

---

## 3. Strict Package Boundaries

- **`@blocko/core`** must **NEVER** import Vue, React, Tauri APIs, DOM APIs, or Node.js-only modules. It must stay 100% pure TypeScript / platform-agnostic to guarantee compatibility with Web, Tauri, Node server, and Web Workers.
- All builds and typechecks should be unified through `turbo run build` and `turbo run test`.
