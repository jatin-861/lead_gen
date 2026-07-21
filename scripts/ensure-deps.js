const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const root = path.join(__dirname, "..");
const required = [
  path.join(root, "node_modules", "concurrently"),
  path.join(root, "frontend", "node_modules", "vite"),
];

const missing = required.filter((p) => !fs.existsSync(p));
if (missing.length === 0) {
  process.exit(0);
}

console.log("[setup] Installing missing dependencies...");
execSync("npm run install:all", { cwd: root, stdio: "inherit" });
