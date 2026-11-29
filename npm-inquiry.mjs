// Resolve in a fresh Node process. The caller may have replaced the install since its last question.
import {spawnSync} from "node:child_process";
import {isBuiltin} from "node:module";
import {isAbsolute, resolve} from "node:path";
import {fileURLToPath} from "node:url";

export function inquireDependency(roots, name, demand) {
  if (!Array.isArray(roots) || !roots.length || !roots.every(p => typeof p === "string" && isAbsolute(p)))
    throw new TypeError("Supply the absolute project roots that could have handled the request.");
  if (typeof name !== "string" || !/^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/i.test(name) || isBuiltin(name))
    throw new TypeError("Supply one external npm package name.");
  if (!["resolves", "version"].includes(demand)) throw new TypeError("Choose resolves or version.");
  const candidates = [...new Set(roots.map(p => resolve(p)))];
  const probe = spawnSync(process.execPath, [fileURLToPath(new URL("./npm-probe.mjs", import.meta.url))], {
    input: JSON.stringify({roots:candidates, name}), encoding:"utf8",
    env: {...process.env, NODE_OPTIONS:"", NODE_PATH:"", NODE_COMPILE_CACHE:"", NODE_DISABLE_COMPILE_CACHE:"1"},
    timeout:30000
  });
  if (probe.error || probe.status !== 0) throw new Error("Could not complete the local Node dependency inspection.", {cause:probe.error});
  const observations = JSON.parse(probe.stdout);
  const unreadable = observations.filter(row => row.error);
  if (unreadable.length) return {status:"ask", field:"workspace_evidence", roots:unreadable.map(row => row.root), observations};
  const answers = observations.map(row => demand === "resolves" ? row.resolves :
    (row.installed ? {name:row.installed.name, version:row.installed.version} : null));
  if (answers.some(a => JSON.stringify(a) !== JSON.stringify(answers[0])))
    return {status:"ask", field:"executing_workspace", roots:candidates, observations};
  return {status:"decided", answer:answers[0], observations};
}
