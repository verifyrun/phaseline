// Compile a TypeScript project that must not compile. Require the compiler to reject exactly the
// lines marked "// rejected: TSnnnn" in the named file, each with that diagnostic, and no others.
// Usage: node expect-rejected.mjs TSC.js TSCONFIG.json FILE.ts
import {readFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {basename} from "node:path";

const [compiler, project, file] = process.argv.slice(2);
if (!compiler || !project || !file) { console.error("Usage: node expect-rejected.mjs TSC.js TSCONFIG.json FILE.ts"); process.exit(1); }

const expected = readFileSync(file, "utf8").split(/\r?\n/).flatMap((line, index) => {
  const mark = /\/\/ rejected: (TS\d+)\s*$/.exec(line);
  return mark ? [basename(file) + ":" + (index + 1) + ":" + mark[1]] : [];
});
if (!expected.length) { console.error("No line in " + file + " is marked // rejected: TSnnnn."); process.exit(1); }

const run = spawnSync(process.execPath, [compiler, "-p", project, "--pretty", "false"], {encoding: "utf8"});
const output = run.stdout + run.stderr;
const actual = [...output.matchAll(/^(\S[^(\n]*)\((\d+),\d+\): error (TS\d+)/gm)].map(([, path, line, code]) => basename(path) + ":" + line + ":" + code);

const sorted = list => [...list].sort();
if (run.status === 0 || JSON.stringify(sorted(actual)) !== JSON.stringify(sorted(expected))) {
  console.error("The compiler did not reject exactly the marked lines.");
  console.error("expected " + JSON.stringify(sorted(expected)));
  console.error("actual   " + JSON.stringify(sorted(actual)) + " (compiler exit " + run.status + ")");
  console.error(output);
  process.exit(1);
}
console.log(JSON.stringify({rejected_unsafe_narrowing: sorted(actual)}));
