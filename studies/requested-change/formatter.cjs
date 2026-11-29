// Run from the isolated consumer beside its installed copies of Prettier.
const {readFileSync}=require("node:fs");
const {createHash}=require("node:crypto");
const {resolve}=require("node:path");
const {createRequire}=require("node:module");
const local=createRequire(resolve(process.argv[2],"package.json"));
const body=readFileSync(resolve(process.argv[2],"function-calls.js"),"utf8");
const hash=s=>createHash("sha256").update(s).digest("hex");
(async()=>{
  const requests=JSON.parse(readFileSync(0,"utf8"));
  const outputs=[];
  for(const {release,bits} of requests){
    const formatter=local(release==="v1"?"prettier2":"prettier3");
    const [bare,single,omit]=bits;
    const output=await formatter.format(body,{parser:"babel",printWidth:35,semi:!bare,singleQuote:single,...(omit?{trailingComma:"none"}:{})});
    outputs.push(hash(output));
  }
  process.stdout.write(JSON.stringify(outputs));
})().catch(err=>{console.error(err);process.exitCode=1;});
