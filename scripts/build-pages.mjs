import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const root = process.cwd();
const appDir = path.join(root, "src", "app");
const stashDir = path.join(root, ".pages-stash-tmp");
const serverOnlyDirs = ["api", "room", "replay"];

function moveDir(src, dest) {
  if (!fs.existsSync(src)) return false;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.renameSync(src, dest);
  return true;
}

const moved = [];
try {
  // 1. Clean previous .next and out
  fs.rmSync(path.join(root, ".next"), { recursive: true, force: true });
  fs.rmSync(path.join(root, "out"), { recursive: true, force: true });
  fs.rmSync(stashDir, { recursive: true, force: true });

  // 2. Temporarily move server-only dynamic routes out of src/app for Next.js static export
  for (const name of serverOnlyDirs) {
    const src = path.join(appDir, name);
    const dest = path.join(stashDir, name);
    if (moveDir(src, dest)) {
      moved.push(name);
    }
  }

  // 3. Build static export for GitHub Pages
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "/werewolf-hybrid";
  console.log(`[build-pages] Building static export with basePath="${basePath}"...`);
  execSync("npx next build", {
    cwd: root,
    stdio: "inherit",
    env: {
      ...process.env,
      NEXT_PUBLIC_STATIC_DEMO: "true",
      NEXT_PUBLIC_BASE_PATH: basePath,
    },
  });

  // 4. Add .nojekyll so GitHub Pages serves _next/ static files
  fs.writeFileSync(path.join(root, "out", ".nojekyll"), "");
  console.log("[build-pages] Static export ready in ./out");
} finally {
  // Always restore server-only routes!
  for (const name of moved) {
    const src = path.join(stashDir, name);
    const dest = path.join(appDir, name);
    moveDir(src, dest);
  }
  fs.rmSync(stashDir, { recursive: true, force: true });
}
