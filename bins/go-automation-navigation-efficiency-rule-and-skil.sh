#!/usr/bin/env bash
set -euo pipefail

# Risolve la root del monorepo (via Git se disponibile, altrimenti una cartella sopra ./bins)
if git rev-parse --show-toplevel >/dev/null 2>&1; then
  REPO_ROOT="$(git rev-parse --show-toplevel)"
else
  REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
fi
cd "$REPO_ROOT"

RULE_FILE=".agents/rules/monorepo-scripts.md"
SKILL_DIR=".agents/skills/refresh-monorepo-rule"
SKILL_SCRIPTS_DIR="$SKILL_DIR/scripts"
SCANNER_SCRIPT="$SKILL_SCRIPTS_DIR/scan-monorepo.sh"
SKILL_MD="$SKILL_DIR/SKILL.md"
IGNORE_FILE=".antigravityignore"
ROOT_PKG="$REPO_ROOT/package.json"

show_help() {
  cat <<'EOF'
Uso:
  ./go-automation-navigation-efficiency-rule-and-skil.sh <comando>

Comandi disponibili:
  help      Mostra questo messaggio di aiuto (comportamento predefinito senza argomenti)
  create    Crea/aggiorna .antigravityignore, rule, skill refresh-monorepo-rule e script sync:ai-map
  clean     Elimina .antigravityignore, skill refresh-monorepo-rule, rule monorepo-scripts.md e script sync:ai-map

Esempi:
  ./go-automation-navigation-efficiency-rule-and-skil.sh
  ./go-automation-navigation-efficiency-rule-and-skil.sh create
  ./go-automation-navigation-efficiency-rule-and-skil.sh clean
EOF
}

remove_if_exists() {
  local target="$1"
  if [ -e "$target" ]; then
    rm -rf "$target"
    echo "  [OK] Eliminato: $target"
  else
    echo "  [SKIP] Non presente: $target"
  fi
}

rmdir_if_empty() {
  local dir_path="$1"
  if [ -d "$dir_path" ]; then
    if rmdir "$dir_path" 2>/dev/null; then
      echo "  [OK] Rimossa directory vuota: $dir_path"
    else
      echo "  [SKIP] Directory non vuota (mantenuta): $dir_path"
    fi
  fi
}

# The content is JavaScript: nothing in it is for the shell to expand.
# shellcheck disable=SC2016
JSONC_PARSER_JS='
const fs = require("fs");

function parseJsonc(text) {
  let out = "";
  let inString = false;
  let quote = "";
  let escaped = false;
  let lineComment = false;
  let blockComment = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (lineComment) {
      if (ch === "\n") {
        lineComment = false;
        out += ch;
      }
      continue;
    }

    if (blockComment) {
      if (ch === "*" && next === "/") {
        blockComment = false;
        i++;
      }
      continue;
    }

    if (inString) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === quote) {
        inString = false;
      }
      continue;
    }

    if (ch === "\"" || ch === "\x27") {
      inString = true;
      quote = ch;
      out += ch;
    } else if (ch === "/" && next === "/") {
      lineComment = true;
      i++;
    } else if (ch === "/" && next === "*") {
      blockComment = true;
      i++;
    } else {
      out += ch;
    }
  }

  const cleaned = out.replace(/,(\s*[}\]])/g, "$1");
  return JSON.parse(cleaned);
}
'

clean_tooling() {
  echo "============================================================"
  echo "MODALITÀ: CLEAN (eliminazione ignore, skill, rule, sync:ai-map)"
  echo "Directory repo: $REPO_ROOT"
  echo "============================================================"

  echo ""
  echo "Step 1/4 — Rimozione di $IGNORE_FILE e della rule"
  remove_if_exists "$IGNORE_FILE"
  remove_if_exists "$RULE_FILE"

  echo ""
  echo "Step 2/4 — Rimozione della skill refresh-monorepo-rule"
  remove_if_exists "$SKILL_DIR"

  echo ""
  echo "Step 3/4 — Pulizia directory .agents/* vuote"
  rmdir_if_empty ".agents/rules"
  rmdir_if_empty ".agents/skills"
  rmdir_if_empty ".agents"

  echo ""
  echo "Step 4/4 — Rimozione script 'sync:ai-map' da package.json"
  if [ -f "$ROOT_PKG" ]; then
    ROOT_PKG="$ROOT_PKG" JSONC_PARSER_JS="$JSONC_PARSER_JS" node -e '
eval(process.env.JSONC_PARSER_JS);
const pkgPath = process.env.ROOT_PKG;
const raw = fs.readFileSync(pkgPath, "utf8");
const pkg = parseJsonc(raw);
if (pkg.scripts && Object.prototype.hasOwnProperty.call(pkg.scripts, "sync:ai-map")) {
  delete pkg.scripts["sync:ai-map"];
  if (Object.keys(pkg.scripts).length === 0) {
    delete pkg.scripts;
  }
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");
  console.log("  [OK] Rimossa chiave \"sync:ai-map\" da " + pkgPath);
} else {
  console.log("  [SKIP] Chiave \"sync:ai-map\" non presente in " + pkgPath);
}
'
  else
    echo "  [SKIP] package.json non trovato in $ROOT_PKG"
  fi

  echo ""
  echo "============================================================"
  echo "ESITO: Pulizia completata."
  echo "============================================================"
}

create_tooling() {
  echo "============================================================"
  echo "MODALITÀ: CREATE (creazione / aggiornamento tooling AI)"
  echo "Directory repo: $REPO_ROOT"
  echo "============================================================"

  echo ""
  echo "Step 1/5 — Creazione/aggiornamento di $IGNORE_FILE"
  cat <<'EOF' > "$IGNORE_FILE"
# --- Lockfiles, dipendenze e cache TypeScript ---
**/node_modules/**
pnpm-lock.yaml
**/*.tsbuildinfo
tsconfig.tsbuildinfo

# --- Build output: ignora JS compilato e sourcemap, MANTIENI i .d.ts ---
**/dist/**/*.js
**/dist/**/*.mjs
**/dist/**/*.cjs
**/dist/**/*.map
**/build/**
**/coverage/**

# --- Dati pesanti, archivi, artefatti e file di overview/log ---
archive/**
artifacts/**
data/**
repo-overview*
**/*.log

# --- Cartelle del monorepo fuori scope per scripts e custom packages ---
contracts/**
docs/**
infra/**
functions/**
bins/**
EOF
  echo "  [OK] Scritto: $IGNORE_FILE"

  echo ""
  echo "Step 2/5 — Creazione/aggiornamento della rule in $RULE_FILE"
  mkdir -p ".agents/rules"
  cat <<'EOF' > "$RULE_FILE"
---
trigger: model_decision
description: Token-efficient navigation, reusability, and confirmation rules for scripts and custom packages in the pnpm monorepo.
---

# Monorepo Scripts & Custom Packages Rule

Minimize token usage across all operations in this TypeScript `pnpm` monorepo.

## 1. Navigation & Token-Saving Rules
- **Scope focus:** Work primarily within `scripts/<topic>/<script-name>/` and `packages/<pkg-name>/`. Ignore `archive/`, `artifacts/`, `data/`, `docs/`, `infra/`, `contracts/`, `functions/`, `bins/`, `node_modules/`, `pnpm-lock.yaml`, and `*.tsbuildinfo`.
- **Target script only:** When editing a script in `scripts/<topic>/<script-name>/`, read only that script's files and its own `package.json`. Do NOT scan or grep across other scripts.
- **Sibling script reference gate:** If inspecting another script in `scripts/` as a structural reference would help, STOP and ask the user for confirmation (proposing a candidate or asking which script to open) before reading it.

## 2. Progressive Package Inspection (`packages/*`)
- **Step 1 — Public contract first:** To check available exports and types in `packages/<pkg>/`, read `dist/index.d.ts` (or `src/index.ts` if not built) and `package.json` (`exports` / subpath entry points) first. If a package exposes subpaths (such as `@pagopa/go-aws/...` with nested `index.ts` / `.d.ts`), inspect only the relevant subpath entry point.
- **Step 2 — Targeted `.ts` source read:** Read internal `.ts` implementation files inside `packages/<pkg>/src/` ONLY when:
  1. Modifying or extending the package (after user confirmation), or
  2. A function lacks clear JSDoc and its runtime behavior (errors, retries, side effects, required env vars) is ambiguous and critical for the script.
- **Tests (`__test__/`):** Do NOT read `__test__/` during normal script work. When modifying or extending a class/module in `packages/<pkg>/src/`, you may read the corresponding test file in `__test__/`, and ask confirmation before editing it.

## 3. Reusability & Confirmation Gate
- Prefer existing custom packages in `packages/` over external dependencies or ad-hoc duplication.
- If new logic is reusable across scripts, **DO NOT modify `packages/` autonomously**: propose the target package and exported API first, and wait for user confirmation before editing package code or tests.
- Whenever you add or update an exported function in `packages/` (after confirmation), include concise JSDoc noting side effects, error behavior, and required environment variables so `.d.ts` builds stay clear.

## 4. Custom Packages Map
<!-- Aggiorna questa sezione solo su richiesta esplicita usando la skill `refresh-monorepo-rule` (che esegue `pnpm run sync:ai-map`). Non eseguire automaticamente a ogni sessione. -->
- *(Nessun pacchetto censito finora)*
EOF
  echo "  [OK] Scritto: $RULE_FILE"

  echo ""
  echo "Step 3/5 — Creazione/aggiornamento dello script di scansione e della skill"
  mkdir -p "$SKILL_SCRIPTS_DIR"
  cat <<'EOF' > "$SCANNER_SCRIPT"
#!/usr/bin/env bash
set -euo pipefail

PACKAGES_DIR="packages"

if [ ! -d "$PACKAGES_DIR" ]; then
  echo "Directory '$PACKAGES_DIR' not found."
  exit 1
fi

echo "=== CUSTOM PACKAGES (packages/*) ==="
for pkg_dir in "$PACKAGES_DIR"/*; do
  [ -d "$pkg_dir" ] || continue
  pkg_name=$(basename "$pkg_dir")
  echo ""
  echo ">>> PACKAGE: $pkg_name ($pkg_dir)"

  if [ -f "$pkg_dir/package.json" ]; then
    echo "--- package.json (name, main, types, exports) ---"
    grep -E '"(name|main|module|types|exports)"' "$pkg_dir/package.json" || true
  fi

  if [ -f "$pkg_dir/dist/index.d.ts" ]; then
    echo "--- dist/index.d.ts ---"
    cat "$pkg_dir/dist/index.d.ts"
  elif [ -f "$pkg_dir/src/index.ts" ]; then
    echo "--- src/index.ts ---"
    cat "$pkg_dir/src/index.ts"
  fi

  echo "--- nested index.ts / .d.ts (excluding __test__ and top-level index) ---"
  find "$pkg_dir" \
    -path "*/node_modules" -prune -o \
    -path "*/__test__" -prune -o \
    -path "$pkg_dir/src/index.ts" -prune -o \
    -path "$pkg_dir/dist/index.d.ts" -prune -o \
    -type f \( -name "index.ts" -o -name "*.d.ts" \) -print | sort
done
EOF
  chmod +x "$SCANNER_SCRIPT"
  echo "  [OK] Scritto e reso eseguibile: $SCANNER_SCRIPT"

  cat <<'EOF' > "$SKILL_MD"
---
name: refresh-monorepo-rule
description: Scans custom packages in packages/* to refresh the package map in .agents/rules/monorepo-scripts.md. Use when asked to refresh or sync the monorepo rule/map after package changes. Do not use for writing scripts or editing package implementation code.
---

# Refresh Monorepo Rule

Follow these steps to keep token usage minimal:

1. **Run the scanner script:**
   Execute `bash .agents/skills/refresh-monorepo-rule/scripts/scan-monorepo.sh` from the repository root. Do NOT manually list or read unrelated folders (`scripts/`, `apps/`, `archive/`, `data/`, `infra/`, `contracts/`, `functions/`, `bins/`, `docs/`).
2. **Read the rule file:**
   Read `.agents/rules/monorepo-scripts.md`.
3. **Update only the Package Map section:**
   Update the **Custom Packages Map** section in `.agents/rules/monorepo-scripts.md` with the current packages, entry points, and notable subpaths/exports found by the script. Keep each package entry compact (1-2 lines).
   Keep all behavioral rules, progressive reading rules, JSDoc rules, and confirmation gates unchanged.
4. **Summarize changes:**
   Report only what was added, updated, or removed in the map.
EOF
  echo "  [OK] Scritto: $SKILL_MD"

  echo ""
  echo "Step 4/5 — Aggiornamento di package.json (script 'sync:ai-map')"
  if [ ! -f "$ROOT_PKG" ]; then
    echo "  [ERRORE] package.json non trovato in $ROOT_PKG" >&2
    exit 1
  fi

  ROOT_PKG="$ROOT_PKG" JSONC_PARSER_JS="$JSONC_PARSER_JS" node -e '
eval(process.env.JSONC_PARSER_JS);
const pkgPath = process.env.ROOT_PKG;
const raw = fs.readFileSync(pkgPath, "utf8");
const pkg = parseJsonc(raw);
pkg.scripts = pkg.scripts || {};
if (!pkg.scripts["sync:ai-map"]) {
  pkg.scripts["sync:ai-map"] = "bash .agents/skills/refresh-monorepo-rule/scripts/scan-monorepo.sh";
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");
  console.log("  [OK] Aggiunto script \"sync:ai-map\" in " + pkgPath);
} else {
  console.log("  [SKIP] Script \"sync:ai-map\" già presente in " + pkgPath);
}
'

  echo ""
  echo "Step 5/5 — Riepilogo file gestiti"
  echo "  - $IGNORE_FILE"
  echo "  - $RULE_FILE"
  echo "  - $SKILL_MD"
  echo "  - $SCANNER_SCRIPT"
  echo "  - $ROOT_PKG (chiave scripts.sync:ai-map)"

  echo ""
  echo "============================================================"
  echo "ESITO: Creazione / aggiornamento completato."
  echo "============================================================"
}

case "${1:-}" in
  ""|help|--help|-h)
    show_help
    ;;
  create)
    create_tooling
    ;;
  clean)
    clean_tooling
    ;;
  *)
    echo "Comando non riconosciuto: $1" >&2
    echo ""
    show_help
    exit 1
    ;;
esac
