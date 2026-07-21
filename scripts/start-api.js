const { spawn, execSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const http = require("http");

const root = path.join(__dirname, "..");
const python = path.join(root, "..", "python-embed", "python.exe");
const API_URL = "http://127.0.0.1:8000/api/status";
const PORT = 8000;

if (!fs.existsSync(python)) {
  console.error(`[api] Python not found: ${python}`);
  process.exit(1);
}

function checkApi() {
  return new Promise((resolve) => {
    const req = http.get(API_URL, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on("error", () => resolve(false));
    req.setTimeout(2000, () => {
      req.destroy();
      resolve(false);
    });
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function killPortListeners(port) {
  if (process.platform !== "win32") {
    return false;
  }

  try {
    const output = execSync(`netstat -ano -p tcp | findstr :${port}`, {
      encoding: "utf8",
    });
    const pids = new Set();
    for (const line of output.split("\n")) {
      if (!line.includes("LISTENING")) continue;
      const parts = line.trim().split(/\s+/);
      const pid = parts[parts.length - 1];
      if (pid && pid !== "0") pids.add(pid);
    }

    for (const pid of pids) {
      try {
        execSync(`taskkill /PID ${pid} /F`, { stdio: "ignore" });
        console.log(`[api] Stopped stale process on port ${port} (PID ${pid})`);
      } catch {
        // Process may already be gone.
      }
    }
    return pids.size > 0;
  } catch {
    return false;
  }
}

function startUvicorn() {
  const child = spawn(
    python,
    [
      "-m",
      "uvicorn",
      "leadforge.server:app",
      "--host",
      "127.0.0.1",
      "--port",
      String(PORT),
    ],
    {
      cwd: root,
      env: {
        ...process.env,
        PYTHONUTF8: "1",
        PYTHONIOENCODING: "utf-8",
      },
      stdio: "inherit",
    }
  );

  child.on("error", (err) => {
    console.error("[api] Failed to start backend:", err.message);
    process.exit(1);
  });

  child.on("exit", (code, signal) => {
    if (signal) {
      process.kill(process.pid, signal);
      return;
    }
    process.exit(code ?? 0);
  });

  process.on("SIGINT", () => child.kill("SIGINT"));
  process.on("SIGTERM", () => child.kill("SIGTERM"));
}

function keepAlive(message) {
  console.log(message);
  const timer = setInterval(() => {}, 60_000);
  const shutdown = () => {
    clearInterval(timer);
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

async function main() {
  if (await checkApi()) {
    keepAlive(`[api] Backend already running at http://127.0.0.1:${PORT}`);
    return;
  }

  if (killPortListeners(PORT)) {
    await sleep(1000);
  }

  if (await checkApi()) {
    keepAlive(`[api] Backend already running at http://127.0.0.1:${PORT}`);
    return;
  }

  console.log(`[api] Starting backend at http://127.0.0.1:${PORT}`);
  startUvicorn();
}

main().catch((err) => {
  console.error("[api] Startup failed:", err.message);
  process.exit(1);
});
