// Regenerate native/RELEASE.json from the artifacts present in dist/native.
//
// Usage: node native/cross/write-release.mjs
// Env:   NATIVE_TAG  release tag used for download URLs (default v<package.json version>)
//
// A target that built successfully is recorded with status "ok", its SHA-256
// and byte size. A target listed in native/cross/blockers.json (written by
// scripts/build-cross-native.sh when a build fails) is recorded as "blocked"
// with the captured error. Anything else is "missing" until it is built.

import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
const tag = process.env.NATIVE_TAG || `v${pkg.version}`;
const outFile = resolve(root, "native/RELEASE.json");
const blockersFile = resolve(root, "native/cross/blockers.json");

const targets = [
    {
        key: "macos-universal",
        platform: "macos",
        arch: "universal",
        file: "tt-shim-macos-universal.dylib",
        format: "Mach-O universal dylib (arm64 + x86_64)",
        rustTargets: ["aarch64-apple-darwin", "x86_64-apple-darwin"],
        tool: "cargo + lipo (scripts/build-native.sh)"
    },
    {
        key: "windows-x64",
        platform: "windows",
        arch: "x64",
        file: "tt-shim-windows-x64.dll",
        format: "PE32+ DLL",
        rustTargets: ["x86_64-pc-windows-gnu"],
        tool: "cargo-zigbuild (scripts/build-cross-native.sh)"
    },
    {
        key: "linux-x64",
        platform: "linux",
        arch: "x64",
        file: "tt-shim-linux-x64.so",
        format: "ELF64 shared object (x86_64, GNU libc)",
        rustTargets: ["x86_64-unknown-linux-gnu"],
        tool: "cargo-zigbuild (scripts/build-cross-native.sh)"
    },
    {
        key: "android-arm64",
        platform: "android",
        arch: "arm64",
        file: "tt-shim-android-arm64.so",
        format: "ELF64 shared object (aarch64-linux-android)",
        rustTargets: ["aarch64-linux-android"],
        tool: "cargo + Android NDK clang API 24 (scripts/build-cross-native.sh)"
    },
    {
        key: "ios-arm64",
        platform: "ios",
        arch: "arm64",
        file: "tt-shim-ios-arm64.so",
        format: "Mach-O 64-bit dylib (aarch64-apple-ios; saved with .so filename)",
        rustTargets: ["aarch64-apple-ios"],
        tool: "cargo + Xcode linker (scripts/build-cross-native.sh)"
    }
];

let blockers = {};
if (existsSync(blockersFile)) {
    try {
        blockers = JSON.parse(readFileSync(blockersFile, "utf8"));
    } catch {
        blockers = {};
    }
}

const artifacts = {};
for (const target of targets) {
    const path = resolve(root, "dist/native", target.file);
    const base = {
        platform: target.platform,
        arch: target.arch,
        file: target.file,
        urlFilename: target.file,
        url: `https://github.com/zora0x/llmTranslate-sunbird/releases/download/${tag}/${target.file}`,
        path: `dist/native/${target.file}`,
        format: target.format,
        rustTargets: target.rustTargets,
        tool: target.tool
    };
    if (existsSync(path) && statSync(path).isFile() && statSync(path).size > 0) {
        const data = readFileSync(path);
        artifacts[target.key] = {
            ...base,
            status: "ok",
            sha256: createHash("sha256").update(data).digest("hex"),
            bytes: data.length
        };
    } else if (typeof blockers[target.key] === "string" && blockers[target.key].length > 0) {
        artifacts[target.key] = { ...base, status: "blocked", error: blockers[target.key] };
    } else {
        artifacts[target.key] = { ...base, status: "missing", error: "artifact not built yet" };
    }
}

// Per-platform summary keyed by Sunbird's phoenix.platform values
// (macos/windows/linux/android/ios), so JS can build LOCAL_NATIVE_ARTIFACTS
// directly without knowing the artifact-key naming scheme.
const platforms = {};
for (const [key, entry] of Object.entries(artifacts)) {
    platforms[entry.platform] = {
        artifact: key,
        arch: entry.arch,
        file: entry.file,
        urlFilename: entry.urlFilename,
        url: entry.url,
        sha256: entry.sha256,
        bytes: entry.bytes,
        status: entry.status,
        ...(entry.error ? { error: entry.error } : {})
    };
}

const manifest = {
    schema: 1,
    generator: "native/cross/write-release.mjs",
    packageVersion: pkg.version,
    releaseTag: tag,
    cacheDir: {
        base: "dirs::cache_dir()",
        relative: "llmtranslate/tinytranslate-0.2.0",
        tempFallback: "std::env::temp_dir()/llmtranslate/tinytranslate-0.2.0"
    },
    nativeExports: [
        "sunbird_native_init",
        "tt_status",
        "tt_put_begin",
        "tt_put_chunk",
        "tt_put_commit",
        "tt_put_abort",
        "tt_remove_language",
        "tt_activate",
        "tt_translate"
    ],
    platforms,
    artifacts
};
writeFileSync(outFile, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`wrote ${outFile}`);
for (const [key, value] of Object.entries(artifacts)) {
    console.log(`  ${key}: ${value.status}${value.sha256 ? ` sha256=${value.sha256} bytes=${value.bytes}` : ""}`);
}
