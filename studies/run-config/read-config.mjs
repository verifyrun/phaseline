import {readFileSync} from "node:fs";
import {inquireRunConfig} from "@verifyrun/phaseline";
const requests = JSON.parse(readFileSync(0,"utf8"));
console.log(JSON.stringify(requests.map(({target,field,receipts}) =>
  inquireRunConfig(target,field,() => receipts))));
