// What an installed copy of the package contains, and nothing else.
//   node package-contents.mjs /path/to/consumer/node_modules/@verifyrun/phaseline /path/to/consumer/node_modules/.bin/phaseline
// The release must be public-only: the approved license, the documented entry points, the
// samples the commands and the README use, and no test material, tooling or archives.
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync, readdirSync, readFileSync, statSync} from "node:fs";
import {tmpdir} from "node:os";
import {join, resolve} from "node:path";
import {pathToFileURL} from "node:url";

const root = resolve(process.argv[2]), cli = resolve(process.argv[3]);
const names = readdirSync(root, {withFileTypes: true});
assert.deepEqual(names.filter(entry => !entry.isFile()).map(entry => entry.name), [], "the package has no directories: no tests, scripts, workflows or dependencies");
const files = names.map(entry => entry.name).sort();
const text = name => readFileSync(join(root, name), "utf8");

// Every file is a module, a sample, a type declaration or one of five named documents.
const documents = ["CHANGELOG.md", "CONTRACT.md", "LICENSE", "NOTICE", "README.md"];
const other = files.filter(name => !/\.(mjs|phase|json)$/.test(name) && name !== "index.d.ts" && !documents.includes(name));
assert.deepEqual(other, [], "unexpected files in the package");
for (const name of [...documents, "index.d.ts", "index.mjs", "phase.mjs", "package.json"]) assert.ok(files.includes(name), name + " is missing");
assert.ok(!files.includes("package-lock.json"));
for (const name of files) assert.ok(statSync(join(root, name)).size < 100000, name + " is larger than any source file should be");

// The license the release was approved under.
const manifest = JSON.parse(text("package.json"));
assert.equal(manifest.license, "Apache-2.0");
assert.match(text("LICENSE"), /^\s*Apache License\s*\n\s*Version 2\.0, January 2004\s*\n\s*http:\/\/www\.apache\.org\/licenses\//);
assert.match(text("NOTICE"), /licensed under the Apache License, Version 2\.0/);
assert.match(text("README.md"), /Apache License 2\.0; see LICENSE and NOTICE/);

// The manifest: a public scoped package with no runtime dependencies and the documented entry points.
assert.equal(manifest.name, "@verifyrun/phaseline");
assert.deepEqual(manifest.publishConfig, {tag: /-/.test(manifest.version) ? "next" : "latest", access: "public", registry: "https://registry.npmjs.org/"});
assert.equal(manifest.dependencies, undefined);
assert.equal(manifest.type, "module");
assert.deepEqual(manifest.exports, {".": {types: "./index.d.ts", default: "./index.mjs"}, "./*": "./*"});
assert.deepEqual(manifest.bin, {phaseline: "phase.mjs"});
assert.deepEqual(manifest.engines, {node: ">=22"});
assert.equal(manifest.repository.url, "git+https://github.com/verifyrun/phaseline.git");
assert.ok(text("phase.mjs").startsWith("#!/usr/bin/env node\n") && (statSync(join(root, "phase.mjs")).mode & 0o111) !== 0, "the command is executable");
assert.match(text("CHANGELOG.md"), new RegExp("^## " + manifest.version.replaceAll(".", "\\.") + "$", "m"), "the changelog has an entry for this version");

// The library entry exports what the README and CONTRACT.md name, and the types declare the same.
const entry = await import(pathToFileURL(join(root, "index.mjs")).href);
assert.deepEqual(Object.keys(entry).sort(), ["compare", "decide", "directions", "gate", "serve"]);
for (const name of Object.keys(entry)) assert.match(text("index.d.ts"), new RegExp("^export function " + name + "\\(", "m"), name + " has no declaration");
// The functions the README names for embedding are exported by the files it names.
const embedding = {"current-source.mjs": ["reserveCurrentSource", "settleCurrentSource", "requestSourceEdit", "sourceEditBasis", "signEditQuery", "answerEditQuery",
  "enableChosenRecordUse", "raiseSourceCapacity", "seedCurrentRecords", "eligibleRankedRecords"],
  "guarded-receiver.mjs": ["activateCheckedRelease", "readTerminalReceipt", "honorSourceFence"]};
for (const [file, functions] of Object.entries(embedding)) {
  assert.match(text("README.md"), new RegExp("@verifyrun/phaseline/" + file.replace(".", "\\.")));
  const module = await import(pathToFileURL(join(root, file)).href);
  for (const name of functions) {
    assert.equal(typeof module[name], "function", file + " does not export " + name);
    assert.ok(text("README.md").includes(name), "README does not mention " + name);
  }
}

// Every sample is one a command copies with init or the README runs. Nothing else rides along.
const work = mkdtempSync(join(tmpdir(), "phaseline-contents-"));
const copied = new Set();
for (const kind of ["inquiry", "plant", "course", "plans", "retention", "carry", "knowledge", "archive", "receiver"]) {
  const made = spawnSync(cli, ["init", "w-" + kind, kind], {cwd: work, encoding: "utf8"});
  assert.equal(made.status, 0, made.stderr);
  for (const name of readdirSync(join(work, "w-" + kind))) {
    assert.equal(readFileSync(join(work, "w-" + kind, name), "utf8"), text(kind + "-" + name));
    copied.add(kind + "-" + name);
  }
}
const samples = files.filter(name => /\.(phase|json)$/.test(name) && name !== "package.json");
const unexplained = samples.filter(name => !copied.has(name) && !text("README.md").includes(name));
assert.deepEqual(unexplained, [], "samples that no command copies and the README does not use");
// Every check named in the README is in the package and every packaged check is a module of it.
for (const [, name] of text("README.md").matchAll(/\bnode (?:node_modules\/@verifyrun\/phaseline\/)?([a-z-]+-check\.mjs)\b/g)) assert.ok(files.includes(name), "README names a check that is not shipped: " + name);
// Nothing in the package points at a private place.
for (const name of files) assert.doesNotMatch(text(name), /verify-platform|\/home\/|\/Users\/|BEGIN [A-Z ]*PRIVATE KEY/, name + " mentions a private location or key");

console.log(JSON.stringify({package_contents: "passed", version: manifest.version, files: files.length, modules: files.filter(n => n.endsWith(".mjs")).length,
  checks: files.filter(n => n.endsWith("-check.mjs")).length, samples: samples.length, samplesCopiedByInit: copied.size, license: manifest.license, work_directory: work}));
