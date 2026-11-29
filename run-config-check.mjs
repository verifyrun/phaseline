import assert from "node:assert/strict";
import {inquireRunConfig} from "./index.mjs";
const target = {run:"attempt-2", release:"v2", subject:"queue"};
const failed = {...target, outcome:"failed", config:"night.ini", values:{limit:0}};
const query = (rows, field="limit") => inquireRunConfig(target, field, binding => {
  assert.deepEqual(binding,target);
  return rows;
});
for (const value of [0, false, "", null, 8]) {
  assert.deepEqual(query([{...failed, values:{limit:value}}]), {status:"decided", config:"night.ini", value});
}
assert.deepEqual(query([failed,{...failed}]), query([failed]));
for (const key of ["run","release","subject"]) assert.equal(query([{...failed,[key]:"other"}]).field,"run_receipt");
assert.equal(query([{...failed,values:{}}]).field,"limit");
assert.equal(query([{...failed,config:null}]).config,null);
assert.equal(query([{...failed,outcome:"passed",values:{}}]).status,"no_failure");
for (const delta of [{outcome:"passed"},{config:"day.ini"},{values:{limit:5}}])
  assert.equal(query([failed,{...failed,...delta}]).status,"hold");
assert.equal(query([failed], "constructor").status,"ask");
assert.throws(() => query([{...failed,outcome:"unknown"}]));
assert.throws(() => query([{...failed,values:{limit:undefined}}]));
assert.throws(() => query([{...failed,values:{limit:NaN}}]));
