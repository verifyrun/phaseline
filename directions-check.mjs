// compare shows one input per changed guarantee. directions counts every input of the declared
// domain on which the answer changes, separately for releases that stop (lost) and releases that
// start (gained). The reference here never calls compare or the diagram: it decides a complete
// case for every input and counts what was released before and after.
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {compare,decide,directions} from "./index.mjs";
import {compareDirections,diagramDirections,enumeratedDirections} from "./evidence-source.mjs";

const plain=value=>JSON.parse(JSON.stringify(value));
const domains={a:[false,true],b:[false,true],c:[false,true],n:[0,1,2,3,4,5]};
const names=Object.keys(domains);
const declarations=names.map(f=>f==="n"?"fact n in items range 0..5 from desk.n owner lead":"fact "+f+" from desk."+f+" owner lead").join("\n")+"\n";
const record=(fact,value)=>({subject:"s",at:1,recorded:1,source:"desk."+fact,by:"lead",value});
// Released or not, read from a decision on a complete case. A guarantee the edition does not declare releases nothing.
function released(edition,id,input) {
  const actions=decide(edition,{subject:"s",at:1,asOf:1,records:names.map(f=>record(f,input[f]??domains[f][0]))});
  if(!Object.hasOwn(actions,id)) return false;
  assert.notEqual(actions[id].status,"hold","a complete case must not hold");
  return actions[id].status==="release";
}
const conditionOf=(edition,id)=>new RegExp("^guarantee "+id+" when (.+)$","m").exec(edition)?.[1]??"";
function everyInput(facts) {
  let inputs=[{}];
  for(const f of facts) inputs=inputs.flatMap(input=>domains[f].map(value=>({...input,[f]:value})));
  return inputs;
}
// The expected entry for one guarantee: counts over every input of the facts either edition's
// condition names, and the first input of each kind in the order the result lists its facts.
function reference(older,newer,id,order) {
  const read=names.filter(f=>new RegExp("\\b"+f+"\\b").test(conditionOf(older,id)+" "+conditionOf(newer,id)));
  const side={lost:[],gained:[]};
  for(const input of everyInput(read)) {
    const was=released(older,id,input), now=released(newer,id,input);
    if(was && !now) side.lost.push(input);
    if(now && !was) side.gained.push(input);
  }
  const first=list=>{
    if(!list.length) return null;
    const rank=input=>order.map(f=>domains[f].indexOf(input[f]));
    const earlier=(x,y)=>{const p=rank(x),q=rank(y),i=p.findIndex((v,k)=>v!==q[k]);return i>=0 && p[i]<q[i];};
    return list.reduce((best,input)=>earlier(input,best)?input:best);
  };
  return {read,inputs:String(everyInput(read).length),lost:{count:String(side.lost.length),witness:first(side.lost)},
    gained:{count:String(side.gained.length),witness:first(side.gained)}};
}

// The four edits of the frozen release control, with the counts it derives from decide.
{
  const facts="fact left from desk.left owner steward\nfact right from desk.right owner steward\n";
  const rule=expression=>facts+"guarantee serve when "+expression+"\n";
  const editions={both:"left and right",either:"left or right",left:"left",right:"right",
    same:"(left and right) or (not left and not right)",opposite:"(left and not right) or (not left and right)"};
  for(const [from,to,lost,gained] of [["both","either",0,2],["either","both",2,0],["left","right",1,1],["same","opposite",2,2]]) {
    const [entry]=directions(rule(editions[from]),rule(editions[to])).guarantees;
    assert.deepEqual([entry.id,entry.inputs,entry.lost.count,entry.gained.count],["serve","4",String(lost),String(gained)],from+" to "+to);
    assert.equal(entry.lost.witness===null,lost===0);assert.equal(entry.gained.witness===null,gained===0);
  }
  // An edit in both directions: compare shows the one input that comes first, and nothing says a release was also added.
  const mixed=plain(directions(rule("left"),rule("right")));
  assert.deepEqual(mixed,{status:"review",guarantees:[{id:"serve",kind:"changed",inputs:"4",
    lost:{count:"1",witness:{right:false,left:true}},gained:{count:"1",witness:{right:true,left:false}}}],bindings:[]});
  assert.deepEqual(plain(compare(rule("left"),rule("right")).changes),[{id:"serve",kind:"changed",witness:{right:false,left:true},before:true,after:false}]);
}

// Existing promises survive an added service: nothing is lost, and the addition is counted on its own.
{
  const issued=declarations+"guarantee admit when a and b\n";
  // compare lists a fact the old file never read first, so the first input here has c false and a true.
  const added=plain(directions(issued,issued+"guarantee archive when a or c\n"));
  assert.deepEqual(added.guarantees,[{id:"archive",kind:"added",inputs:"4",lost:{count:"0",witness:null},gained:{count:"3",witness:{c:false,a:true}}}]);
  assert.deepEqual(plain(compare(issued,issued+"guarantee archive when a or c\n").changes[0].witness),{c:false,a:true});
  const withdrawn=plain(directions(issued+"guarantee archive when a or c\n",issued));
  assert.deepEqual(withdrawn.guarantees,[{id:"archive",kind:"withdrawn",inputs:"4",lost:{count:"3",witness:{a:false,c:true}},gained:{count:"0",witness:null}}]);
  const never=plain(directions(issued,issued+"guarantee archive when false\n"));
  assert.deepEqual(never.guarantees,[{id:"archive",kind:"added",inputs:"1",lost:{count:"0",witness:null},gained:{count:"0",witness:null}}]);
  // A change of owner alone moves no input and is still a review: the evidence behind every release changed.
  const rebound=plain(directions(issued,issued.replace("desk.a owner lead","desk.a owner successor")));
  assert.deepEqual(rebound,{status:"review",guarantees:[],bindings:[{id:"a",before:{source:"desk.a",owner:"lead"},after:{source:"desk.a",owner:"successor"}}]});
  assert.deepEqual(plain(directions(issued,issued.replace("a and b","b and a"))),{status:"preserved",guarantees:[],bindings:[]});
  // A pair compare refuses is refused the same way: a unit changed without a migration.
  const counted=declarations+"guarantee admit when n <= 3 items\n", recounted=counted.replaceAll("items","boxes");
  assert.throws(()=>compare(counted,recounted),/Incompatible fact types for n/);
  assert.throws(()=>directions(counted,recounted),/Incompatible fact types for n/);
}

// A quantity value stands for every whole number up to the next threshold, and the counts say so.
{
  const cents=limit=>"fact amount in USD_cents from order.total owner billing\nguarantee refund when amount <= "+limit+" USD_cents\n";
  const [raised]=directions(cents(100),cents(200)).guarantees;
  assert.deepEqual(plain(raised),{id:"refund",kind:"changed",inputs:"9007199254740992",lost:{count:"0",witness:null},gained:{count:"100",witness:{amount:101}}});
  const [lowered]=directions(cents(200),cents(100)).guarantees;
  assert.deepEqual([lowered.lost.count,lowered.gained.count],["100","0"]);
}

// Forty facts are far past enumeration. The diagram counts 2^40 inputs exactly.
{
  const wide=Array.from({length:40},(_,i)=>"f"+String(i).padStart(2,"0"));
  const head=wide.map(f=>"fact "+f+" from desk."+f+" owner lead").join("\n")+"\n";
  const [entry]=directions(head+"guarantee all when "+wide.join(" and ")+"\n",head+"guarantee all when "+wide.join(" or ")+"\n").guarantees;
  assert.deepEqual([entry.inputs,entry.lost.count,entry.gained.count],[String(2n**40n),"0",String(2n**40n-2n)]);
  assert.deepEqual(Object.values(entry.gained.witness).filter(Boolean).length,1);
}

let seed=20261202;
const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed*n/2**32);};
const pick=list=>list[rand(list.length)];
function condition(depth=0) {
  const roll=rand(depth>2?4:9), fact=()=>pick(["a","b","c"]);
  if(roll===0) return pick(["true","false"]);
  if(roll<=2) return fact();
  if(roll===3) return "n "+pick(["<","<=",">",">=","="])+" "+rand(7)+" items";
  if(roll===4) return "not "+(rand(2)?fact():"("+condition(depth+1)+")");
  if(roll<=6) return "("+condition(depth+1)+" "+pick(["and","or"])+" "+condition(depth+1)+")";
  if(roll===7) return "(("+condition(depth+1)+") unless "+fact()+")";
  return fact()+" "+pick(["and","or"])+" "+fact();
}
function edition() {
  const guarantees=["admit","archive","refund"].filter(()=>rand(4)!==0);
  if(!guarantees.length) guarantees.push("admit");
  return declarations+guarantees.map(g=>"guarantee "+g+" when "+condition()+"\n").join("");
}
let pairs=0,entries=0,inputsDecided=0,bothWays=0,oneWay=0;
for(let trial=0;trial<400;trial++) {
  const older=edition(), newer=rand(10)===0?older:edition();
  const result=plain(directions(older,newer)), shown=plain(compare(older,newer));
  pairs++;
  // Every engine counts the same, and the report lines up with compare entry by entry.
  for(const engine of [enumeratedDirections,diagramDirections]) assert.deepEqual(plain(compareDirections(older,newer,engine)),result);
  assert.deepEqual([result.status,result.bindings],[shown.status,shown.bindings]);
  assert.deepEqual(result.guarantees.map(g=>[g.id,g.kind]),shown.changes.map(c=>[c.id,c.kind]));
  for(const [i,entry] of result.guarantees.entries()) {
    const order=Object.keys(entry.lost.witness??entry.gained.witness??{});
    const expected=reference(older,newer,entry.id,order);
    assert.deepEqual({inputs:entry.inputs,lost:entry.lost,gained:entry.gained},{inputs:expected.inputs,lost:expected.lost,gained:expected.gained},
      "trial "+trial+" "+entry.id+"\n"+older+"\n"+newer);
    entries++;inputsDecided+=Number(expected.inputs);
    if(order.length) assert.deepEqual([...order].sort(),[...expected.read].sort());
    // compare's one input is the earlier of the two, with the answers of its direction.
    const change=shown.changes[i];
    if(change.witness===null) assert.deepEqual([entry.lost.count,entry.gained.count],["0","0"]);
    else {
      const which=change.before===true?"lost":"gained";
      assert.deepEqual(change.witness,entry[which].witness);
      assert.notEqual(entry[which].count,"0");
    }
    if(entry.lost.count!=="0" && entry.gained.count!=="0") bothWays++; else oneWay++;
  }
  // A guarantee that is not listed lost and gained nothing on any input.
  for(const id of ["admit","archive","refund"]) if(!result.guarantees.some(g=>g.id===id)) {
    const expected=reference(older,newer,id,[]);
    assert.deepEqual([expected.lost.count,expected.gained.count],["0","0"]);
  }
}
assert.ok(bothWays>20 && oneWay>20);

// The command prints the same report; check --directions exits 2 on review like check.
{
  const cli=fileURLToPath(new URL("./phase.mjs",import.meta.url));
  const sample=name=>fileURLToPath(new URL("./"+name,import.meta.url));
  const run=(...words)=>spawnSync(process.execPath,[cli,...words],{encoding:"utf8"});
  const printed=run("compare","--directions",sample("plans-issued.phase"),sample("plans-proposed.phase"));
  assert.deepEqual([printed.status,printed.stderr],[0,""]);
  const text=name=>readFileSync(sample(name),"utf8");
  assert.deepEqual(JSON.parse(printed.stdout),plain(directions(text("plans-issued.phase"),text("plans-proposed.phase"))));
  assert.equal(run("check","--directions",sample("plans-issued.phase"),sample("plans-proposed.phase")).status,2);
  assert.equal(run("check","--directions",sample("plans-issued.phase"),sample("plans-issued.phase")).status,0);
  const refused=run("compare","--directions","--solver","z3",sample("plans-issued.phase"),sample("plans-proposed.phase"));
  assert.equal(refused.status,1);assert.equal(JSON.parse(refused.stderr).status,"hold");
}
// The local service answers POST /directions with what the library returns, and refuses what compare refuses.
{
  const {serve}=await import("./index.mjs");
  const server=await serve(0), url="http://127.0.0.1:"+server.address().port+"/directions";
  const post=body=>fetch(url,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)}).then(async reply=>[reply.status,await reply.json()]);
  const older=declarations+"guarantee admit when a and b\n", newer=declarations+"guarantee admit when a or n < 2 items\n";
  assert.deepEqual(await post({old:older,new:newer}),[200,plain(directions(older,newer))]);
  const refusedPair=await post({old:older,new:older.replaceAll("items","boxes")+"guarantee extra when n < 2 boxes\n"});
  assert.deepEqual([refusedPair[0],refusedPair[1].status],[400,"hold"]);
  assert.deepEqual((await post({old:older}))[0],400);
  server.close();
}
console.log(JSON.stringify({editionPairs:pairs,guaranteesCounted:entries,inputsDecidedByReference:inputsDecided,changedBothWays:bothWays,changedOneWay:oneWay,
  frozenControlEdits:4,wideDomainInputs:String(2n**40n)}));
