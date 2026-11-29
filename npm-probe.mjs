// Internal acquisition process. Inspect files and resolve the CommonJS entry without running project code.
import {readFileSync, realpathSync, statSync} from "node:fs";
import {createRequire} from "node:module";
import {join, dirname, relative, isAbsolute, sep} from "node:path";

const {roots, name} = JSON.parse(readFileSync(0,"utf8"));
const missing = error => ["ENOENT","ENOTDIR"].includes(error.code);

function observe(root) {
  const row = {root, declarations:{}, installed:null, manifestReads:0, resolutionAttempts:0};
  function manifest(path) {
    row.manifestReads++;
    if (!statSync(path).isFile()) throw Error("not_a_manifest");
    return JSON.parse(readFileSync(path,"utf8"));
  }
  try {
    if (!statSync(root).isDirectory()) throw Error("not_a_workspace_directory");
    let project = {};
    try {
      project = manifest(join(root,"package.json"));
      row.hasManifest = true;
    } catch (error) {
      if (!missing(error)) throw error;
      row.hasManifest = false;
    }
    for (const section of ["dependencies","devDependencies","optionalDependencies","peerDependencies"]) {
      if (project[section] && Object.hasOwn(project[section],name)) {
        const spec = project[section][name];
        if (typeof spec !== "string") throw Error("invalid_declaration");
        row.declarations[section] = spec;
      }
    }
    const local = createRequire(join(root,"__phaseline_probe.cjs"));
    row.resolutionAttempts++;
    let entry;
    try { entry = realpathSync(local.resolve(name)); }
    catch (error) {
      if (!["MODULE_NOT_FOUND","ERR_PACKAGE_PATH_NOT_EXPORTED"].includes(error.code)) throw error;
      row.resolutionError = error.code;
    }
    const candidates = [];
    if (project.name === name && project.exports) candidates.push(root);
    for (let dir = root;; dir = dirname(dir)) {
      if (dir.split(sep).at(-1) !== "node_modules") candidates.push(join(dir,"node_modules",name));
      if (dir === dirname(dir)) break;
    }
    for (const candidate of candidates) {
      let pkg;
      try { pkg = manifest(join(candidate,"package.json")); }
      catch (error) { if (missing(error)) continue; throw error; }
      const path = realpathSync(candidate);
      const sub = entry && relative(path,entry);
      if (entry && (sub === ".." || sub.startsWith(".."+sep) || isAbsolute(sub))) continue;
      if (typeof pkg.name !== "string" || typeof pkg.version !== "string") throw Error("missing_package_identity");
      row.installed = {name:pkg.name, version:pkg.version, path};
      break;
    }
    if (entry && !row.installed) return {...row, error:"unidentified_installation"};
    row.resolves = Boolean(entry);
  } catch (error) {
    row.error = error.code || (error instanceof SyntaxError ? "invalid_manifest" : error.message);
  }
  return row;
}

process.stdout.write(JSON.stringify(roots.map(observe)));
