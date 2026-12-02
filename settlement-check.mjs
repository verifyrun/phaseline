// capture, carry and encode read source-bound records to settle one code. This check holds them
// to four statements, against a reference that only enumerates sets of offered facts and never
// calls the planner:
//   1. A code is issued only when every remaining history has it, and the charge is the sum of
//      the reads made.
//   2. Every read splits the remaining histories and lies on a path that could settle the case
//      within what is left. A reading that cannot help is never bought.
//   3. A hold rests on established grounds. "Cannot distinguish" means no set of offered facts
//      and replies leaves one code. "Budget" means the cheapest such set costs more than what is
//      left. A declared free observation the records did not supply is named instead of either.
//   4. When one sequence of reads is sure to settle the case within the budget, the code is
//      issued and the charge does not exceed that sequence's worst case.
import assert from "node:assert/strict";
import {makeBook,captureRecord} from "./carry.mjs";
import {symbolicEncode} from "./symbolic-retention.mjs";

const record=(source,value,by="clerk")=>({subject:"s",at:5,recorded:5,source,by,value});
const packet=records=>({subject:"s",at:5,asOf:5,records});
const loop=id=>({go:id});

// A free observation that would settle the case is absent, conflicting or from another owner.
{
  const rules="fact paid from till.paid owner clerk\nguarantee ship when paid\n";
  const states=[{id:"unpaid",facts:{paid:false},next:loop("unpaid")},{id:"paid",facts:{paid:true},next:loop("paid")}];
  const regime={questions:["ship"],actions:["go"],observe:["paid"],offers:{},budget:0,states};
  const book=await makeBook(rules,regime);
  const present=await captureRecord(book,packet([record("till.paid",true)]));
  assert.deepEqual([present.status,present.receipt.spent,Object.hasOwn(present,"unobserved")],["obtained",0,false]);
  const named={fact:"paid",source:"till.paid",owner:"clerk"};
  for(const records of [[],[record("till.paid",true,"other")]])
    assert.deepEqual(await captureRecord(book,packet(records)),{status:"hold",reason:"missing or conflicting observation",needs:named,reads:[],spent:0});
  const conflict=await captureRecord(book,packet([record("till.paid",true),record("till.paid",false)]));
  assert.deepEqual(conflict.needs,{...named,reason:"conflicting_evidence",observations:[{recorded:5,value:false},{recorded:5,value:true}]});
  const variables={form:"finite-variables/1",variables:{paid:"boolean"},questions:["ship"],actions:{},observe:["paid"],offers:{},budget:0};
  const blank=symbolicEncode(rules,variables,packet([]));
  assert.deepEqual([blank.status,blank.needs,blank.unobserved],["unresolved",named,[named]]);
  assert.deepEqual((await captureRecord(await makeBook(rules,variables),packet([]))).needs,named);
}

// One affordable read settles the actual case although no sequence is sure to: x decides when
// true, and nothing offered reads the hidden z that decides otherwise.
{
  const rules="fact x from desk.x owner clerk\nfact z from desk.z owner clerk\nguarantee serve when x or z\nguarantee extra when x\nguarantee start when not (x and z)\n";
  const states=[{id:"A",facts:{x:false,z:false}},{id:"B",facts:{x:false,z:true}},{id:"C",facts:{x:true,z:false}}].map(s=>({...s,next:loop(s.id)}));
  const book=await makeBook(rules,{questions:["serve","extra"],actions:["go"],observe:[],offers:{x:1},budget:5,states});
  const settled=await captureRecord(book,packet([record("desk.x",true)]));
  assert.deepEqual([settled.status,settled.receipt.spent,book.classes[settled.receipt.code].histories],["obtained",1,["C"]]);
  const open=await captureRecord(book,packet([record("desk.x",false)]));
  assert.deepEqual(open,{status:"hold",reason:"available observations cannot distinguish these codes",histories:["A","B"],codes:[0,1],
    reads:[{fact:"x",source:"desk.x",owner:"clerk",cost:1}],spent:1});
  const variables={form:"finite-variables/1",variables:{x:"boolean",z:"boolean"},initial:"start",questions:["serve","extra"],actions:{},observe:[],offers:{x:1},budget:5};
  assert.deepEqual([true,false].map(x=>{const r=symbolicEncode(rules,variables,packet([record("desk.x",x)]));return [r.status,r.spent];}),
    [["encoded",1],["unresolved",1]]);
}

// Records that fit no admitted history are reported as such, with what was spent finding out.
{
  const rules="fact level in steps range 0..9 from gauge.level owner clerk\nguarantee high when level >= 2 steps\n";
  const states=[{id:"low",facts:{level:1}},{id:"high",facts:{level:2}}].map(s=>({...s,next:loop(s.id)}));
  const paid=await makeBook(rules,{questions:["high"],actions:["go"],observe:[],offers:{level:1},budget:2,states});
  // The gauge reads 7, a valid level that no admitted history has.
  assert.deepEqual(await captureRecord(paid,packet([record("gauge.level",7)])),{status:"hold",reason:"the permitted records contradict all admitted histories",
    reads:[{fact:"level",source:"gauge.level",owner:"clerk",cost:1}],spent:1});
  const free=await makeBook(rules,{questions:["high"],actions:["go"],observe:["level"],offers:{},budget:0,states});
  assert.deepEqual(await captureRecord(free,packet([record("gauge.level",7)])),{status:"hold",reason:"the permitted records contradict all admitted histories",reads:[],spent:0});
}

// A read that cannot help is never bought. The label varies but decides nothing; left costs 2 and
// right costs 3. With 2 to spend, left is read and settles the case only when it is false.
{
  const names=["label","left","right"];
  const rules=names.map(n=>"fact "+n+" from desk."+n+" owner clerk\n").join("")+"guarantee serve when left and right\n";
  const states=Array.from({length:8},(_,i)=>({id:"h"+i,facts:{label:Boolean(i&1),left:Boolean(i&2),right:Boolean(i&4)},next:loop("h"+i)}));
  const all=facts=>packet(names.map(n=>record("desk."+n,facts[n])));
  const run=async(budget,facts)=>captureRecord(await makeBook(rules,{questions:["serve"],actions:["go"],observe:[],offers:{label:1,left:2,right:3},budget,states}),all(facts));
  const closed=await run(2,{label:true,left:false,right:true});
  assert.deepEqual([closed.status,closed.receipt.spent,closed.reads.map(r=>r.fact)],["obtained",2,["left"]]);
  const short=await run(2,{label:true,left:true,right:true});
  assert.deepEqual(short,{status:"hold",reason:"observation budget exhausted",priorSpent:0,
    reads:[{fact:"left",source:"desk.left",owner:"clerk",cost:2}],neededWorstCase:3,neededAtLeast:3,remaining:0,spent:2});
  const none=await run(1,{label:true,left:false,right:true});
  assert.deepEqual(none,{status:"hold",reason:"observation budget exhausted",priorSpent:0,reads:[],neededWorstCase:5,neededAtLeast:2,remaining:1,spent:0});
  const sure=await run(5,{label:true,left:true,right:true});
  assert.deepEqual([sure.status,sure.receipt.spent,sure.reads.map(r=>r.fact)],["obtained",5,["left","right"]]);
}

// The reference. Rows carry an id, their facts and the code they must receive.
const pure=rows=>rows.every(r=>r.code===rows[0].code);
const splits=(rows,fact)=>rows.some(r=>r.facts[fact]!==rows[0].facts[fact]);
function cellsOf(rows,facts) {
  const cells=new Map();
  for(const r of rows) {
    const key=JSON.stringify(facts.map(f=>r.facts[f]));
    if(!cells.has(key)) cells.set(key,[]);
    cells.get(key).push(r);
  }
  return [...cells.values()];
}
const subsets=facts=>Array.from({length:1<<facts.length},(_,mask)=>facts.filter((_,i)=>mask&(1<<i)));
const priceOf=(facts,offers)=>facts.reduce((sum,f)=>sum+offers[f],0);
// The cheapest set of unread facts with some reply leaving one code; optionally one that includes a named fact.
function least(rows,unread,offers,including) {
  let best=Infinity;
  for(const chosen of subsets(unread)) {
    if(including!==undefined && !chosen.includes(including)) continue;
    if(cellsOf(rows,chosen).some(pure)) best=Math.min(best,priceOf(chosen,offers));
  }
  return best;
}
// The least worst-case cost over every order of reading: an exhaustive decision tree.
function sure(rows,unread,offers) {
  if(pure(rows)) return 0;
  let best=Infinity;
  for(const fact of unread) {
    if(!splits(rows,fact)) continue;
    const rest=unread.filter(f=>f!==fact);
    best=Math.min(best,offers[fact]+Math.max(...cellsOf(rows,[fact]).map(part=>sure(part,rest,offers))));
  }
  return best;
}

const reached=new Set();
// Replay one result against the reference. given holds what the records really say; a fact
// missing from given was not supplied. capture stops at a bought reading that comes back empty
// and asks for it. encode charges it, sets that fact aside and goes on, so goesOn is true there.
function examine(label,{rows,observe,offers,budget},given,result,goesOn=false) {
  const free=observe.filter(f=>Object.hasOwn(given,f)), unseen=observe.filter(f=>!Object.hasOwn(given,f));
  let possible=rows.filter(r=>free.every(f=>r.facts[f]===given[f])), left=budget, empty;
  const start=possible, unread=Object.keys(offers);
  const sureAtStart=sure(start,unread,offers);
  for(const read of result.reads) {
    assert.equal(empty===undefined || goesOn,true,label+": a read was made after one came back empty");
    assert.ok(unread.includes(read.fact),label+": a fact is read twice or was never offered");
    assert.equal(read.cost,offers[read.fact],label+": the charge is not the declared price");
    assert.ok(read.cost<=left,label+": a read costs more than what is left");
    assert.ok(splits(possible,read.fact),label+": a read on which the remaining histories agree was bought");
    assert.ok(least(possible,unread,offers,read.fact)<=left,label+": a read was bought that could not lead to a settled case within what is left");
    left-=read.cost;
    unread.splice(unread.indexOf(read.fact),1);
    if(Object.hasOwn(given,read.fact)) possible=possible.filter(r=>r.facts[read.fact]===given[read.fact]);
    else { empty??=read.fact; unseen.push(read.fact); }
  }
  assert.equal(result.spent,budget-left,label+": the charge is not the sum of the reads");
  const expectedUnobserved=observe.filter(f=>!Object.hasOwn(given,f) && splits(rows,f));
  if(result.status==="settled") {
    assert.ok(pure(possible),label+": a code was issued while two codes remained possible");
    assert.equal(result.code,possible[0].code,label+": the wrong code was issued");
    assert.deepEqual(result.unobserved,expectedUnobserved,label+": the free observations not supplied are misreported");
    assert.ok(empty!==undefined || !(sureAtStart<=budget) || result.spent<=sureAtStart,label+": more was charged than the sure plan's worst case");
    reached.add(empty!==undefined?"settled after a bought reading came back empty"
      :sureAtStart<=budget?"settled on a sure plan":"settled by a read that was not sure to settle");
    if(expectedUnobserved.length) reached.add("settled while a free observation was not supplied");
  } else {
    assert.ok(empty!==undefined || !(sureAtStart<=budget),label+": a hold although a sure plan fits the budget");
    if(empty!==undefined) reached.add("hold: a bought reading was not supplied");
    if(empty!==undefined && !goesOn) { assert.equal(result.missingRead,empty,label+": the reading to ask for is misreported"); return; }
    assert.ok(!pure(possible),label+": a hold although one code remained");
    const cheapest=least(possible,unread,offers), absent=unseen.find(f=>splits(possible,f));
    assert.ok(!(cheapest<=left),label+": a hold although an affordable read could settle the case");
    assert.equal(result.needs,absent,label+": the observation to ask for is misreported");
    if(absent!==undefined && observe.includes(absent)) reached.add("hold: a free observation was not supplied");
    if(result.ground==="missing") assert.notEqual(absent,undefined,label);
    else if(result.ground==="budget") {
      assert.ok(Number.isFinite(cheapest),label+": budget named although no read could settle the case");
      assert.equal(result.neededAtLeast,cheapest,label);
      const worst=sure(possible,unread,offers);
      assert.equal(result.neededWorstCase,Number.isFinite(worst)?worst:undefined,label);
      reached.add(result.reads.length?"hold: budget, after reading":"hold: budget, before reading");
    } else {
      assert.equal(result.ground,"indistinguishable",label);
      assert.equal(cheapest,Infinity,label+": called indistinguishable although some read could settle the case");
      reached.add(result.reads.length?"hold: indistinguishable, after reading":"hold: indistinguishable, before reading");
      if(result.pair) {
        const [a,b]=result.pair.map(id=>possible.find(r=>r.id===id));
        assert.ok(a && b && a.code!==b.code && Object.keys(offers).every(f=>a.facts[f]===b.facts[f]),label+": the pair shown is not a witness");
      }
    }
  }
}

let seed=20261202;
const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed*n/2**32);};
const facts=["f0","f1","f2","f3"];
const declarations=facts.map(f=>"fact "+f+" from desk."+f+" owner clerk\n").join("");
const supplied=given=>packet(Object.entries(given).map(([f,v])=>record("desk."+f,v)));
function condition() {
  const term=()=>(rand(2)?"":"not ")+facts[rand(facts.length)];
  return Array.from({length:1+rand(2)},()=>"("+term()+" and "+term()+")").join(" or ");
}
function terms() {
  const observe=[],offers={};
  for(const f of facts) { const kind=rand(4); if(kind===0) observe.push(f); else if(kind<3) offers[f]=1+rand(4); }
  return {observe,offers,budget:rand(9)};
}
// Each actual history is tried with every record supplied, then with each declared record withheld.
function variants(row,{observe,offers}) {
  const list=[{...row.facts}];
  for(const f of [...observe,...Object.keys(offers)]) { const given={...row.facts}; delete given[f]; list.push(given); }
  return list;
}

let captures=0,encodings=0;
for(let trial=0;trial<160;trial++) {
  // Enumerated regime. Histories may share every fact and still differ in what follows.
  const count=2+rand(5), questions=rand(2)?["q0","q1"]:["q0"], {observe,offers,budget}=terms();
  const rules=declarations+questions.map(q=>"guarantee "+q+" when "+condition()+"\n").join("");
  const states=Array.from({length:count},(_,i)=>({id:"h"+i,facts:Object.fromEntries(facts.map(f=>[f,Boolean(rand(2))])),next:{go:"h"+rand(count)}}));
  const book=await makeBook(rules,{questions,actions:["go"],observe,offers,budget,states});
  const codes=new Map(book.classes.flatMap(c=>c.histories.map(id=>[id,c.code])));
  const model={rows:states.map(s=>({id:s.id,facts:s.facts,code:codes.get(s.id)})),observe,offers,budget};
  for(const row of model.rows) for(const given of variants(row,model)) {
    const out=await captureRecord(book,supplied(given));
    captures++;
    const missingRead=out.reason==="missing or conflicting observation" && Object.hasOwn(offers,out.needs.fact)?out.needs.fact:undefined;
    examine("capture "+trial+" "+row.id,model,given,out.status==="obtained"
      ?{status:"settled",code:out.receipt.code,spent:out.receipt.spent,reads:out.reads,unobserved:(out.unobserved??[]).map(n=>n.fact)}
      :{status:"hold",spent:out.spent,reads:out.reads,missingRead,needs:missingRead===undefined?out.needs?.fact:undefined,
        ground:{"missing or conflicting observation":"missing","observation budget exhausted":"budget",
          "available observations cannot distinguish these codes":"indistinguishable"}[out.reason],
        neededAtLeast:out.neededAtLeast,neededWorstCase:out.neededWorstCase,pair:out.histories});
  }
}
for(let trial=0;trial<160;trial++) {
  // Finite variables, no action: a state's code is fixed by its answers.
  const questions=rand(2)?["q0","q1"]:["q0"], {observe,offers,budget}=terms();
  const rules=declarations+questions.map(q=>"guarantee "+q+" when "+condition()+"\n").join("")+"guarantee begin when "+condition()+" or f0 or not f1\n";
  const spec={form:"finite-variables/1",variables:Object.fromEntries(facts.map(f=>[f,"boolean"])),initial:"begin",questions,actions:{},observe,offers,budget};
  const everything={...spec,observe:facts,offers:{},budget:0};
  const worlds=Array.from({length:16},(_,i)=>Object.fromEntries(facts.map((f,j)=>[f,Boolean(i&(1<<j))])));
  const rows=[];
  for(const [i,world] of worlds.entries()) {
    const seen=symbolicEncode(rules,everything,supplied(world));
    if(seen.status==="encoded") rows.push({id:"w"+i,facts:world,code:seen.code});
  }
  const model={rows,observe,offers,budget};
  for(const row of rows) for(const given of variants(row,model)) {
    const out=symbolicEncode(rules,spec,supplied(given));
    encodings++;
    const paid=out.evidence.filter(e=>e.cost>0);
    for(const e of paid) assert.equal(e.obtained,Object.hasOwn(given,e.fact),"encode "+trial+": a reading is reported obtained that was not supplied, or the reverse");
    examine("encode "+trial+" "+row.id,model,given,out.status==="encoded"
      ?{status:"settled",code:out.code,spent:out.spent,reads:paid,unobserved:(out.unobserved??[]).map(n=>n.fact)}
      :{status:"hold",spent:out.spent,reads:paid,needs:out.needs?.fact,ground:{unresolved:"indistinguishable",over_budget:"budget"}[out.status],
        neededAtLeast:out.leastAdditionalCost,neededWorstCase:out.worstCaseAdditionalCost},true);
  }
}
// The run counts only if both kinds of hold and every kind of settlement were met.
const required=["settled on a sure plan","settled by a read that was not sure to settle","settled while a free observation was not supplied",
  "settled after a bought reading came back empty",
  "hold: a bought reading was not supplied","hold: a free observation was not supplied","hold: budget, before reading","hold: budget, after reading",
  "hold: indistinguishable, before reading","hold: indistinguishable, after reading"];
assert.deepEqual([...reached].sort(),[...required].sort());
console.log(JSON.stringify({captures,encodings,outcomesReached:required.length,
  reference:"every set of offered facts and every reading order, enumerated without the planner"}));
