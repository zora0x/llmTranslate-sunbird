import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(await readFile(resolve(root, "package.json"), "utf8"));
const repo = (process.env.REPO || "zora0x/llmTranslate-sunbird").replace(/^https:\/\/github\.com\//, "").replace(/\.git$/, "");
const version = pkg.version;
const description = "LLM message translation for Discord Phoenix: OpenAI-compatible providers, incoming and outgoing translation, Indonesian ↔ English and any other language.";
const author = "ishizora (original Vencord plugin); zora0x (Sunbird port)";
const banner = [
    `// @description ${description}`,
    `// @version ${version}`,
    `// @author ${author}`,
    "// @permissions gateway http discord native"
].join("\n");

const outdir = resolve(root, "dist");
await mkdir(outdir, { recursive: true });
const outfile = resolve(outdir, "llmTranslate.js");

await build({
    absWorkingDir: root,
    entryPoints: ["src/index.ts"],
    outfile,
    bundle: true,
    format: "iife",
    platform: "neutral",
    target: "es2022",
    charset: "utf8",
    legalComments: "none",
    banner: { js: banner },
    logLevel: "warning"
});

const code = await readFile(outfile);
const sha256 = createHash("sha256").update(code).digest("hex");
const repoUrl = `https://github.com/${repo}`;
const entry = {
    name: "llmTranslate",
    version,
    description,
    format: "js",
    url: "llmTranslate.js",
    sha256
};

// `dist/index.json` is the repository index URL for Sunbird's "Add Repository",
// served from the main branch. `dist/external.json` + llmTranslate.js can be
// uploaded together as GitHub release assets so `zora0x/llmTranslate-sunbird`
// resolves through Sunbird's GitHub owner/repo shorthand.
await writeFile(resolve(outdir, "index.json"), JSON.stringify([entry], null, 2) + "\n");
await writeFile(resolve(outdir, "external.json"), JSON.stringify([entry], null, 2) + "\n");

console.log(`built dist/llmTranslate.js (${code.length} bytes)`);
console.log(`sha256 ${sha256}`);
console.log(`repository index ${repoUrl}/blob/main/dist/index.json`);
console.log(`direct plugin URL https://raw.githubusercontent.com/${repo}/main/dist/llmTranslate.js`);
