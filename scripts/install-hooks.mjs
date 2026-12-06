// npm run hooks — turn on the pre-commit check in .githooks/ for this clone.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./i18n-scan.mjs";

const hook = path.join(ROOT, ".githooks", "pre-commit");
if (!fs.existsSync(path.join(ROOT, ".git"))) { console.error("This folder is not a git clone yet — run `git init` (or clone the repository) first."); process.exit(1); }
try { fs.chmodSync(hook, 0o755); } catch { /* no execute bit on this file system (Windows): git for Windows runs it anyway */ }
execFileSync("git", ["config", "core.hooksPath", ".githooks"], { cwd: ROOT, stdio: "inherit" });
console.log("pre-commit check enabled (build + manual check + unit tests). Turn it off with: git config --unset core.hooksPath");
