import { spawnSync } from "node:child_process";
import { mkdir, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "esbuild";

await mkdir("test-build", { recursive: true });
await build({
    entryPoints: ["tests/core.test.ts", "tests/quickjs.test.ts"],
    outdir: "test-build",
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node22",
    packages: "external",
    outExtension: { ".js": ".mjs" },
    logLevel: "warning"
});

const files = (await readdir("test-build")).filter(name => name.endsWith(".test.mjs")).sort().map(name => resolve("test-build", name));
const result = spawnSync(process.execPath, ["--test", ...files], { stdio: "inherit" });
process.exit(result.status ?? 1);
