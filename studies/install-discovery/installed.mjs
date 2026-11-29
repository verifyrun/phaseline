// Host adapter: query the local package only when the reporter has supplied a current workspace.
import {inquireDependency} from "../../index.mjs";
import {readFileSync} from "node:fs";
const {roots,name} = JSON.parse(readFileSync(0,"utf8"));
process.stdout.write(JSON.stringify(inquireDependency(roots,name,"resolves")));
