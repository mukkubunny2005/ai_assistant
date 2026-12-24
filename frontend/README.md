# AI Controller – Web Control Center (Frontend)

> **Status (Phase 1):** Complete responsive frontend UI implemented with deep dark purple / neon violet + light theme, reusable design system, and all 16 module views using clearly labeled preview state.

## Installed Stack (Verified in `package.json`)

- **React:** `^19.3.1` (`react`, `react-dom`)
- **React Router:** `^7.18.7` (`react-router-dom`)
- **Icons:** `^1.90.0` (`lucide-react`)
- **Tailwind CSS:** `^4.3.5` (`tailwindcss`, `@tailwindcss/vite`)
- **Vite:** `^8.4.0` (built with `8.4.2`)
- **TypeScript:** `~7.0.2`
- **Linter:** `oxlint` (`^1.94.0`)
- **Vite Plugin:** `@vitejs/plugin-react` (`^6.3.0`)

## Local Commands (Windows 11 PowerShell)

```powershell
cd E:\ai_assist_web\frontend
npm.cmd run dev
npm.cmd run build
npm.cmd run lint
npm.cmd run preview
```

> **Note:** On Windows 11 with default PowerShell execution policy, invoke `npm.cmd` rather than `npm` (`npm.ps1`). Copy `.env.example` to `.env` before configuring Supabase in Phase 3; never place private keys in `VITE_*` variables.

---

## Template Notes (Preserved)

# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `tsrs` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.
