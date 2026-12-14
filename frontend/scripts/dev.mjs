import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";

const frontend = fileURLToPath(new URL("../", import.meta.url));
const backend = fileURLToPath(new URL("../../backend/", import.meta.url));
const backendPort = process.env.BACKEND_PORT || "15565";
const executable = process.platform === "win32" ? "bun.exe" : "bun";
const command = [
  process.env.BUN_BIN,
  ...(process.env.PATH || "").split(delimiter).filter(Boolean).map((directory) => join(directory, executable)),
  process.env.BUN_INSTALL && join(process.env.BUN_INSTALL, "bin", executable),
  process.env.USERPROFILE && join(process.env.USERPROFILE, ".bun", "bin", executable),
  process.env.APPDATA && join(process.env.APPDATA, "npm", "node_modules", "bun", "bin", executable),
].find((candidate) => candidate && existsSync(candidate)) || executable;
const backendScript = process.env.SITE_DEMO === "1" ? "tests/site-demo.ts" : "src/index.ts";
const backendProcess = spawn(command, [backendScript], {
  cwd: backend,
  env: { ...process.env, PORT: backendPort },
  stdio: "inherit",
});
const viteArgs = process.argv.slice(2);
if (!viteArgs.some((argument) => argument === "--host" || argument.startsWith("--host="))) viteArgs.push("--host", process.env.HOST || "127.0.0.1");
if (!viteArgs.some((argument) => argument === "--port" || argument.startsWith("--port="))) viteArgs.push("--port", process.env.PORT || "5173");
const vite = spawn(process.execPath, ["node_modules/vite/bin/vite.js", ...viteArgs], {
  cwd: frontend,
  env: { ...process.env, BACKEND_ORIGIN: process.env.BACKEND_ORIGIN || `http://127.0.0.1:${backendPort}` },
  stdio: "inherit",
});
const children = [backendProcess, vite];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (child.exitCode === null && child.signalCode === null) child.kill("SIGTERM");
  const timer = setTimeout(() => {
    for (const child of children) if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
    process.exit(code);
  }, 4000);
  timer.unref();
  Promise.all(children.map((child) => new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) resolve();
    else child.once("exit", resolve);
  }))).then(() => { clearTimeout(timer); process.exit(code); });
}
for (const child of children) {
  child.on("error", (error) => {
    console.error(error.code === "ENOENT" && child === backendProcess
      ? "[dev] 未找到 Bun，请安装 Bun 或通过 BUN_BIN 指定可执行文件路径。"
      : `[dev] ${error.message}`);
    stop(1);
  });
  child.on("exit", (code) => { if (!stopping) stop(code ?? 0); });
}
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
