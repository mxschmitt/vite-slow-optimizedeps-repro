import { spawn } from "child_process";
import { rmSync } from "fs";
import http from "http";

const noDiscovery = process.env.VITE_NO_DISCOVERY === "1";
console.log(`\n=== Benchmark: noDiscovery=${noDiscovery} ===\n`);

// Always cold start
try { rmSync("node_modules/.vite/deps", { recursive: true, force: true }); } catch {}

const t0 = performance.now();

// Start vite via CLI (matches real usage)
const env = { ...process.env };
if (noDiscovery) env.VITE_NO_DISCOVERY = "1";

const child = spawn("npx", ["vite", "--port", "5199"], {
  env,
  stdio: ["ignore", "pipe", "pipe"],
  shell: true,
});

let output = "";
child.stdout.on("data", (d) => { output += d.toString(); });
child.stderr.on("data", (d) => { output += d.toString(); });

// Poll until server is up
await new Promise((resolve) => {
  const check = () => {
    http.get("http://localhost:5199/", (res) => {
      res.resume();
      res.on("end", resolve);
    }).on("error", () => setTimeout(check, 200));
  };
  check();
});

const tServer = performance.now();
console.log(`Server ready: ${((tServer - t0) / 1000).toFixed(1)}s`);

// Simulate browser: request modules in the critical chain
async function fetchModule(path) {
  const t = performance.now();
  await new Promise((resolve, reject) => {
    http.get(`http://localhost:5199${path}`, (res) => {
      res.resume();
      res.on("end", resolve);
    }).on("error", reject);
  });
  const elapsed = performance.now() - t;
  console.log(`  ${path}: ${(elapsed / 1000).toFixed(1)}s`);
  return elapsed;
}

const tPage = performance.now();
await fetchModule("/@vite/client");
await fetchModule("/src/main.tsx");
await fetchModule("/src/app.tsx");
const pageTotal = performance.now() - tPage;

const total = performance.now() - t0;
console.log(`\nPage modules: ${(pageTotal / 1000).toFixed(1)}s`);
console.log(`Total (server + page): ${(total / 1000).toFixed(1)}s\n`);

child.kill();
process.exit(0);
