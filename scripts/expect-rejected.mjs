// Run the TypeScript compiler on source that must not compile, and require it to reject exactly
// the expected lines of FILE, each with the expected diagnostic, and to report nothing else.
//
//   node expect-rejected.mjs TSC.js FILE [LINE:TSnnnn ...] -- COMPILER ARGUMENTS
//
// With no LINE:TSnnnn, the expected lines are those of FILE that end in "// rejected: TSnnnn".
// Naming them on the command line checks a file that must stay exactly as it was frozen.
import {readFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {basename} from "node:path";

const [compiler, file, ...rest] = process.argv.slice(2);
const split = rest.indexOf("--");
if (!compiler || !file || split < 0 || split === rest.length - 1) {
  console.error("Usage: node expect-rejected.mjs TSC.js FILE [LINE:TSnnnn ...] -- COMPILER ARGUMENTS");
  process.exit(1);
}
const named = rest.slice(0, split), compilerArguments = rest.slice(split + 1);
if (named.some(item => !/^\d+:TS\d+$/.test(item))) { console.error("Name each expected diagnostic as LINE:TSnnnn."); process.exit(1); }

const marked = readFileSync(file, "utf8").split(/\r?\n/).flatMap((line, index) => {
  const mark = /\/\/ rejected: (TS\d+)\s*$/.exec(line);
  return mark ? [(index + 1) + ":" + mark[1]] : [];
});
const expected = (named.length ? named : marked).map(item => basename(file) + ":" + item);
if (!expected.length) { console.error("Name the expected diagnostics, or mark lines of " + file + " with // rejected: TSnnnn."); process.exit(1); }

const run = spawnSync(process.execPath, [compiler, "--pretty", "false", ...compilerArguments], {encoding: "utf8"});
const output = run.stdout + run.stderr;
const actual = [...output.matchAll(/^(\S[^(\n]*)\((\d+),\d+\): error (TS\d+)/gm)].map(([, path, line, code]) => basename(path) + ":" + line + ":" + code);

const sorted = list => [...list].sort();
if (run.status === 0 || JSON.stringify(sorted(actual)) !== JSON.stringify(sorted(expected))) {
  console.error("The compiler did not reject exactly the expected lines of " + file + ".");
  console.error("expected " + JSON.stringify(sorted(expected)));
  console.error("actual   " + JSON.stringify(sorted(actual)) + " (compiler exit " + run.status + ")");
  console.error(output);
  process.exit(1);
}
console.log(JSON.stringify({rejected_unsafe_narrowing: sorted(actual)}));
