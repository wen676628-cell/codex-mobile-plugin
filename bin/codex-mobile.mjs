#!/usr/bin/env node
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
createRequire(import.meta.url)(
  resolve(root, "plugins", "codex-mobile", "scripts", "codex-mobile-cli.cjs"),
);
