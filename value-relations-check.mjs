// Relations between values: a declared constraint between facts, a fact compared with
// another fact, and the sum of two facts. Each block states the case, then the answer
// worked out by hand.
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {writeFileSync,mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {compareContracts,decide,diagramDifference,enumeratedDifference} from "./evidence-source.mjs";
import {compare} from "./index.mjs";

// 1. A declared constraint between facts.
// TinyTodo's location rule (cedar-examples, tinytodo/policies.cedar, policy 6), written as
// facts exactly as in the head-to-head of 24 December 2026. An owner is always at the
// owner's own location. Without that sentence the checker reported delete_list and
// edit_share as changed, on an owner who is somewhere other than the owner.
const listFacts=[
  "fact is_owner from lists.owner owner list_service missing hold_dependents",
  "fact is_reader from lists.readers owner list_service missing hold_dependents",
  "fact is_editor from lists.editors owner list_service missing hold_dependents"];
const tinyBefore=[...listFacts,
  "guarantee create_list when true",
  "guarantee get_lists when true",
  "guarantee get_list when is_owner or is_reader or is_editor",
  "guarantee update_list when is_owner or is_editor",
  "guarantee create_task when is_owner or is_editor",
  "guarantee update_task when is_owner or is_editor",
  "guarantee delete_task when is_owner or is_editor",
  "guarantee delete_list when is_owner",
  "guarantee edit_share when is_owner"].join("\n");
const tinyAfterLiteral=[...listFacts,
  "fact joblevel in levels from directory.joblevel owner hr missing hold_dependents",
  "fact location_def from directory.location_def owner hr missing hold_dependents",
  "fact same_location from directory.same_location_as_owner owner hr missing hold_dependents",
  "guarantee located when (joblevel > 6 levels and location_def) or same_location",
  "guarantee create_list when true",
  "guarantee get_lists when true",
  "guarantee get_list when (is_owner or is_reader or is_editor) and located",
  "guarantee update_list when (is_owner or is_editor) and located",
  "guarantee create_task when (is_owner or is_editor) and located",
  "guarantee update_task when (is_owner or is_editor) and located",
  "guarantee delete_task when (is_owner or is_editor) and located",
  "guarantee delete_list when is_owner and located",
  "guarantee edit_share when is_owner and located"].join("\n");
const ownerIsLocal="constraint owner_is_local requires is_owner implies same_location";
const tinyAfter=tinyAfterLiteral+"\n"+ownerIsLocal;

// As measured on 24 December: the literal encoding alone still raises the two false alarms.
const literal=compare(tinyBefore,tinyAfterLiteral);
assert.deepEqual(literal.changes.map(c=>c.id).filter(id=>["delete_list","edit_share"].includes(id)),["delete_list","edit_share"]);
for(const c of literal.changes.filter(c=>["delete_list","edit_share"].includes(c.id)))
  assert.deepEqual([c.witness.is_owner,c.witness.same_location],[true,false]);

// By hand: a reader's get_list and an editor's get_list, update_list, create_task, update_task
// and delete_task change from allowed to refused when the person is neither at the owner's
// location nor a senior DEF employee. The owner's actions never change. located is new.
const listChanges=["get_list","update_list","create_task","update_task","delete_task"];
for(const engine of [undefined,enumeratedDifference,diagramDifference]) {
  const {result}=compareContracts(tinyBefore,tinyAfter,engine);
  assert.deepEqual(result.changes.map(c=>c.id).sort(),[...listChanges,"located"].sort());
  for(const change of result.changes) {
    // No reported input is one the author declared impossible.
    assert.ok(!(change.witness.is_owner && change.witness.same_location===false),change.id);
    if(change.id==="located") { assert.equal(change.kind,"added"); continue; }
    assert.deepEqual([change.kind,change.before,change.after],["changed",true,false]);
    assert.equal(change.witness.is_owner,false);
    assert.equal(change.witness.same_location,false);
  }
}
const tiny=compare(tinyBefore,tinyAfter);
assert.equal(tiny.status,"review");
// The new constraint is listed, so a change cannot be hidden by declaring its inputs impossible.
assert.deepEqual(tiny.constraints,[{id:"owner_is_local",before:null,after:"is_owner implies same_location"}]);

// Two facts that cannot both hold. Both editions say so; the edit differs only where both hold.
const plans=["fact subscriber from account.subscriber owner billing",
  "fact free_member from account.free_member owner billing",
  "fact free_title from catalog.free owner catalog",
  "constraint one_plan requires not (subscriber and free_member)"].join("\n");
const watchOld=plans+"\nguarantee watch when subscriber or (free_member and free_title)";
const watchNew=plans+"\nguarantee watch when (subscriber and not free_member) or (free_member and free_title)";
assert.deepEqual(compare(watchOld,watchNew),{status:"preserved",changes:[],bindings:[]});
// Without the constraint the same edit is a change, on a subscriber who is also a free member.
const unconstrained=text=>text.split("\n").filter(line=>!line.startsWith("constraint ")).join("\n");
assert.deepEqual(compare(unconstrained(watchOld),unconstrained(watchNew)).changes.map(c=>c.witness),
  [{free_member:true,free_title:false,subscriber:true}]);
// Removing a constraint is itself reported, and the comparison then uses what both editions allow.
const dropped=compare(watchOld,unconstrained(watchNew));
assert.equal(dropped.status,"review");
assert.deepEqual(dropped.constraints,[{id:"one_plan",before:"not (subscriber and free_member)",after:null}]);
assert.deepEqual(dropped.changes,[]);
// Rewording a constraint with the same meaning in other words is reported as changed.
assert.equal(compare(watchOld,watchNew.replace("not (subscriber and free_member)","not subscriber or not free_member")).constraints.length,1);
// A constraint reaches a guarantee through shared facts, however many steps away.
const chain=["fact a from s.a owner o","fact b from s.b owner o","fact c from s.c owner o",
  "constraint ab requires a implies b","constraint bc requires b implies c"].join("\n");
assert.equal(compare(chain+"\nguarantee g when a",chain+"\nguarantee g when a and c").status,"preserved");
assert.equal(compare(chain+"\nguarantee g when c",chain+"\nguarantee g when a and c").changes[0].witness.c,true);

// Constraints that leave no possible input are refused rather than reported as "preserved".
assert.throws(()=>compare(chain+"\nconstraint never_a requires not a\nconstraint always_a requires a\nguarantee g when a",
  chain+"\nconstraint never_a requires not a\nconstraint always_a requires a\nguarantee g when b"),/no possible input/);
// The same when no guarantee reads the facts of the impossible constraints.
assert.throws(()=>compare(chain+"\nconstraint never_b requires not b\nconstraint always_b requires b\nfact d from s.d owner o\nguarantee g when d",
  chain+"\nconstraint never_b requires not b\nconstraint always_b requires b\nfact d from s.d owner o\nguarantee g when not d"),/no possible input/);
assert.throws(()=>compare(chain+"\nconstraint nothing requires false\nguarantee g when true",chain+"\nguarantee g when true"),/no possible input/);
// A constraint names declared facts only.
assert.throws(()=>compare(chain+"\nconstraint x requires a implies d\nguarantee g when a",chain+"\nguarantee g when a"),/Line 6: Declare fact d/);
assert.throws(()=>compare(chain+"\nguarantee g when a\nconstraint x requires g implies b",chain+"\nguarantee g when a"),/facts only/);
assert.throws(()=>compare(chain+"\nconstraint ab requires a\nguarantee g when a",chain+"\nguarantee g when a"),/Repeated constraint/);
assert.throws(()=>compare(chain+"\nconstraint a requires b\nguarantee g when a",chain+"\nguarantee g when a"),/share the name a/);
assert.throws(()=>compare(chain+"\nconstraint x when a\nguarantee g when a",chain+"\nguarantee g when a"),/constraint name requires condition/);
// implies binds more loosely than or; one per condition, so a chain needs parentheses.
const implied="fact a from s.a owner o\nfact b from s.b owner o\nfact c from s.c owner o\nguarantee g when ";
assert.equal(compare(implied+"a and b implies c",implied+"not (a and b) or c").status,"preserved");
assert.throws(()=>compare(implied+"a implies b implies c",implied+"a"),/Unexpected token implies/);

// The new words are not reserved: a file that already used them as names reads as before.
const oldNames="fact implies from s.implies owner o\nfact constraint from s.constraint owner o\nfact requires from s.requires owner o\n"+
  "guarantee g when implies and not constraint or requires";
assert.deepEqual(compare(oldNames,oldNames),{status:"preserved",changes:[],bindings:[]});

// decide never uses a constraint in place of a record.
const record=(source,by,value)=>({subject:"aaron",at:10,recorded:10,source,by,value});
const listCase=(...records)=>({subject:"aaron",at:10,asOf:12,records});
const ownerOnly=decide(tinyAfter,listCase(record("lists.owner","list_service",true)));
assert.equal(ownerOnly.delete_list.status,"hold");
assert.deepEqual(ownerOnly.delete_list.needs.map(n=>n.fact),["joblevel","location_def","same_location"]);
// With the record, the owner is released.
assert.equal(decide(tinyAfter,listCase(record("lists.owner","list_service",true),
  record("directory.same_location_as_owner","hr",true))).delete_list.status,"release");
// Records that contradict a constraint settle nothing: every guarantee that reads them holds
// and names the constraint. Without the constraint line the same records give withhold.
const contradiction=listCase(record("lists.owner","list_service",true),record("lists.readers","list_service",false),
  record("lists.editors","list_service",false),record("directory.joblevel","hr",3),
  record("directory.location_def","hr",false),record("directory.same_location_as_owner","hr",false));
assert.equal(decide(tinyAfterLiteral,contradiction).delete_list.status,"withhold");
const held=decide(tinyAfter,contradiction);
assert.equal(held.delete_list.status,"hold");
assert.deepEqual(held.delete_list.needs.map(n=>[n.fact,n.owner,n.reason,n.constraint]),
  [["is_owner","list_service","contradicts_constraint","owner_is_local"],["same_location","hr","contradicts_constraint","owner_is_local"]]);
assert.deepEqual(held.create_list,{status:"release"});
// A guarantee settled by other records is not disturbed by the contradiction.
const settled=["fact a from s.a owner o","fact b from s.b owner o","fact c from s.c owner o",
  "constraint ab requires a implies b","guarantee g when a or c","guarantee h when a and c"].join("\n");
const abCase=c=>({subject:"s",at:1,asOf:1,records:[["s.a",true],["s.b",false],["s.c",c]].map(([source,value])=>({subject:"s",at:1,recorded:1,source,by:"o",value}))});
assert.deepEqual(decide(settled,abCase(true)).g,{status:"release"});
assert.equal(decide(settled,abCase(true)).h.status,"hold");
assert.deepEqual(decide(settled,abCase(false)).h,{status:"withhold"});

// The command line prints the same answer and exits 2 for review.
const cli=fileURLToPath(new URL("phase.mjs",import.meta.url));
const root=mkdtempSync(join(tmpdir(),"phaseline-relations-"));
try {
  const a=join(root,"before.phase"), b=join(root,"after.phase");
  writeFileSync(a,tinyBefore); writeFileSync(b,tinyAfter);
  const run=spawnSync(process.execPath,[cli,"check",a,b],{encoding:"utf8"});
  assert.equal(run.status,2);
  const printed=JSON.parse(run.stdout);
  assert.deepEqual(printed.changes.map(c=>c.id).sort(),[...listChanges,"located"].sort());
  assert.deepEqual(printed.constraints,tiny.constraints);
  if(spawnSync("z3",["-version"]).status===0) {
    const solved=spawnSync(process.execPath,[cli,"compare","--solver","z3",a,b],{encoding:"utf8"});
    assert.deepEqual(JSON.parse(solved.stdout),printed);
  }
} finally { rmSync(root,{recursive:true,force:true}); }

// 2. A whole-number fact compared with another whole-number fact of the same unit.
const stockFacts=["fact stock in items from warehouse.on_hand owner warehouse",
  "fact ordered in items from orders.quantity owner sales",
  "fact paid from billing.paid owner billing"].join("\n");
const ship=condition=>stockFacts+"\nguarantee ship when "+condition;
const engines=[undefined,enumeratedDifference,diagramDifference];
// The optional Z3 backend is checked on the hand-worked cases when Z3 is installed.
const z3=spawnSync("z3",["-version"]).status===0 ? (await import("./z3-compare.mjs")).z3Differences : null;
const handEngines=()=>[...engines,...(z3?[z3()]:[])];
function changeOf(before,after,engine) {
  const {result}=compareContracts(before,after,engine);
  return result.changes.map(c=>[c.id,c.witness,c.before,c.after]);
}
// Each edit below changes the answer on exactly one ordering of the two amounts. By hand,
// the smallest such input in alphabetical order of the facts (ordered, then stock):
for(const [before,after,witness,was,now] of [
  ["stock > ordered","stock >= ordered",{ordered:0,stock:0},false,true],      // equal amounts
  ["stock >= ordered","stock = ordered",{ordered:0,stock:1},true,false],      // more than ordered
  ["stock = ordered","stock <= ordered",{ordered:1,stock:0},false,true],      // less than ordered
  ["stock < ordered","ordered > stock",null],                                 // the same rule
  ["stock <= ordered","not (stock > ordered)",null],
  ["stock = ordered","stock <= ordered and stock >= ordered",null],
  // From a fixed threshold to the amount ordered: an order of nothing, with nothing on hand.
  ["stock >= 1 items","stock >= ordered",{ordered:0,stock:0},false,true],
  // A threshold moves the boundary: nine on hand met an order of ten before "at least ten" was added.
  ["stock >= ordered or stock >= 9 items","stock >= ordered or stock >= 10 items",{ordered:10,stock:9},true,false],
  ["paid and stock >= ordered","paid and stock > ordered",{ordered:0,stock:0,paid:true},true,false]])
  for(const engine of handEngines())
    assert.deepEqual(changeOf(ship(before),ship(after),engine),witness?[["ship",witness,was,now]]:[],before+" -> "+after);
// A declared range bounds the witness: with at least five on hand, "more than ordered" and
// "at least six" first differ at an order of six with six on hand.
const ranged=condition=>stockFacts.replace("in items from warehouse","in items range 5..8 from warehouse")+"\nguarantee ship when "+condition;
for(const engine of handEngines())
  assert.deepEqual(changeOf(ranged("stock > ordered"),ranged("stock > ordered or stock >= 6 items"),engine),[["ship",{ordered:6,stock:6},false,true]]);
// A constraint can relate amounts too: on hand never exceeds capacity, so a rule about capacity
// is unchanged by a check the constraint already implies.
const capacity=stockFacts+"\nfact capacity in items from warehouse.capacity owner warehouse\nconstraint fits requires stock <= capacity\nguarantee ship when ";
for(const engine of handEngines()) {
  assert.deepEqual(changeOf(capacity+"ordered <= stock",capacity+"ordered <= stock and ordered <= capacity",engine),[]);
  assert.deepEqual(changeOf(capacity+"ordered <= capacity",capacity+"ordered <= stock",engine),
    [["ship",{capacity:1,ordered:1,stock:0},true,false]]);
}
// Refused: different units, a yes/no fact, an undeclared fact, a fact against itself, text.
const mixed=stockFacts+"\nfact weight in grams from warehouse.weight owner warehouse\nguarantee ship when ";
assert.throws(()=>compare(mixed+"stock >= weight",mixed+"true"),/same unit/);
assert.throws(()=>compare(mixed+"stock >= paid",mixed+"true"),/same unit/);
assert.throws(()=>compare(mixed+"stock >= missing_fact",mixed+"true"),/same unit/);
assert.throws(()=>compare(mixed+"stock >= stock",mixed+"true"),/two different facts/);
assert.throws(()=>compare(mixed+"stock >= ordered items",mixed+"true"),/Unexpected token items/);
assert.throws(()=>compare(mixed+"stock >= 5",mixed+"true"),/declared unit/);

// decide holds and names every amount it still needs, with its source and owner.
const amount=(source,by,value,recorded=10)=>({subject:"order7",at:10,recorded,source,by,value});
const orderCase=(...records)=>({subject:"order7",at:10,asOf:12,records});
const shipRule=ship("paid and stock >= ordered");
const paid=amount("billing.paid","billing",true), needStock={fact:"stock",source:"warehouse.on_hand",owner:"warehouse",unit:"items"},
  needOrdered={fact:"ordered",source:"orders.quantity",owner:"sales",unit:"items"};
assert.deepEqual(decide(shipRule,orderCase(paid)).ship,{status:"hold",needs:[needOrdered,needStock]});
assert.deepEqual(decide(shipRule,orderCase(paid,amount("warehouse.on_hand","warehouse",4))).ship,{status:"hold",needs:[needOrdered]});
assert.deepEqual(decide(shipRule,orderCase(paid,amount("orders.quantity","sales",4))).ship,{status:"hold",needs:[needStock]});
// Nothing ordered is met by any stock, so the missing stock record is not needed.
assert.deepEqual(decide(shipRule,orderCase(paid,amount("orders.quantity","sales",0))).ship,{status:"release"});
assert.deepEqual(decide(shipRule,orderCase(paid,amount("warehouse.on_hand","warehouse",4),amount("orders.quantity","sales",4))).ship,{status:"release"});
assert.deepEqual(decide(shipRule,orderCase(paid,amount("warehouse.on_hand","warehouse",4),amount("orders.quantity","sales",5))).ship,{status:"withhold"});
assert.deepEqual(decide(shipRule,orderCase(amount("billing.paid","billing",false))).ship,{status:"withhold"});
// Two readings of the stock that disagree, a reading from the wrong owner and one written after the review all hold.
const conflicting=decide(shipRule,orderCase(paid,amount("orders.quantity","sales",4),amount("warehouse.on_hand","warehouse",4),amount("warehouse.on_hand","warehouse",3))).ship;
assert.deepEqual([conflicting.status,conflicting.needs.map(n=>[n.fact,n.reason])],["hold",[["stock","conflicting_evidence"]]]);
assert.equal(decide(shipRule,orderCase(paid,amount("orders.quantity","sales",4),amount("warehouse.on_hand","sales",9))).ship.status,"hold");
assert.equal(decide(shipRule,orderCase(paid,amount("orders.quantity","sales",4),amount("warehouse.on_hand","warehouse",9,13))).ship.status,"hold");
const stale=decide(shipRule.replace("owner warehouse","owner warehouse within 1"),orderCase(paid,amount("orders.quantity","sales",4),amount("warehouse.on_hand","warehouse",9,10))).ship;
assert.deepEqual([stale.status,stale.needs.map(n=>[n.fact,n.reason])],["hold",[["stock","expired_evidence"]]]);

// Generated rules, checked against every combination of values. compare must find a
// difference whenever one exists, and its input must really separate the two rules. decide
// must release only when every way of filling the missing amounts satisfies the rule,
// withhold only when none does, and name exactly the facts whose value still matters.
// Where every amount has a declared range the listing is complete and the test is exact
// both ways. Where amounts are unbounded the listing covers values up to a limit, so only
// a difference or dependence it finds, and every witness the checker gives, are checked.
let state=20261224;
const next=()=>{ state=(Math.imul(state,1664525)+1013904223)>>>0; return state/4294967296; };
const choose=list=>list[Math.floor(next()*list.length)];
const cmp=(l,op,r)=>op==="<"?l<r:op==="<="?l<=r:op==="="?l===r:op===">="?l>=r:l>r;
const anyOp=()=>choose(["<","<=","=",">=",">"]);
function generated({ranges,listed,atoms,trials,constants}) {
  const names=Object.keys(listed), exact=names.every(n=>ranges[n]);
  const facts=names.map(n=>`fact ${n} in u${ranges[n]?` range ${ranges[n][0]}..${ranges[n][1]}`:""} from s.${n} owner o`).join("\n")+"\nfact b from s.b owner o\n";
  const span=n=>Array.from({length:listed[n][1]-listed[n][0]+1},(_,i)=>listed[n][0]+i);
  let everyValue=[{}];
  for(const n of names) everyValue=everyValue.flatMap(v=>span(n).map(x=>({...v,[n]:x})));
  everyValue=everyValue.flatMap(v=>[{...v,b:false},{...v,b:true}]);
  const two=list=>{ const p=choose(list); return [p,choose(list.filter(n=>n!==p))]; };
  function atomOf() {
    const kind=choose(atoms), op=anyOp(), k=choose(constants);
    if(kind==="constant") { const p=choose(names); return {text:`${p} ${op} ${k} u`,test:v=>cmp(v[p],op,k)}; }
    if(kind==="fact") { const [p,q]=two(atoms.pairOf??names); return {text:`${p} ${op} ${q}`,test:v=>cmp(v[p],op,v[q])}; }
    if(kind==="sum") { const [p,q]=atoms.sumOf??two(names); return {text:`${p} + ${q} ${op} ${k} u`,test:v=>cmp(v[p]+v[q],op,k)}; }
    if(kind==="sumfact") { const [p,q]=atoms.sumOf??two(names), r=choose((atoms.pairOf??names).filter(n=>n!==p && n!==q)); return {text:`${p} + ${q} ${op} ${r}`,test:v=>cmp(v[p]+v[q],op,v[r])}; }
    return {text:"b",test:v=>v.b};
  }
  function conditionOf(depth) {
    if(depth===0 || next()<0.3) return atomOf();
    const l=conditionOf(depth-1), r=conditionOf(depth-1), kind=choose(["and","or","andnot"]);
    if(kind==="and") return {text:`(${l.text} and ${r.text})`,test:v=>l.test(v) && r.test(v)};
    if(kind==="or") return {text:`(${l.text} or ${r.text})`,test:v=>l.test(v) || r.test(v)};
    return {text:`(${l.text} and not ${r.text})`,test:v=>l.test(v) && !r.test(v)};
  }
  const tally={pairs:0,differing:0,decisions:0,holds:0,constrained:0,spared:0};
  for(let trial=0;trial<trials;trial++) {
    // One pair in four is the same rule in other words, which must be reported as unchanged.
    const f=conditionOf(2), g=next()<0.25?{text:`not (not ${f.text}) and (b or not b)`,test:f.test}:conditionOf(2);
    // Two pairs in five are compared under a constraint that both files declare. Then only an
    // input the constraint allows counts, and the reported input must be one.
    const limit=next()<0.4?conditionOf(1):null, allows=v=>!limit || limit.test(v);
    if(limit && !everyValue.some(allows)) continue;
    const differs=everyValue.some(v=>allows(v) && f.test(v)!==g.test(v));
    if(limit) { tally.constrained++; tally.spared+=!differs && everyValue.some(v=>f.test(v)!==g.test(v)); }
    const declared=facts+(limit?"constraint possible requires "+limit.text+"\n":"");
    for(const engine of engines) {
      let result;
      try { ({result}=compareContracts(declared+"guarantee g when "+f.text,declared+"guarantee g when "+g.text,engine)); }
      catch(error) {
        // Listing can exceed its stated budget on wide ranges; the default engine then uses a diagram.
        if(engine===enumeratedDifference && /budget exceeded/.test(error.message)) continue;
        throw error;
      }
      if(exact || differs) assert.equal(result.changes.length===1,differs,f.text+" | "+g.text);
      if(result.changes.length) {
        const w={...Object.fromEntries(names.map(n=>[n,ranges[n]?.[0]??0])),b:false,...result.changes[0].witness};
        assert.notEqual(f.test(w),g.test(w),f.text+" | "+g.text); assert.equal(result.changes[0].before,f.test(w));
        // A constraint on other facts only does not bear on this guarantee and adds nothing to the input.
        const given=result.changes[0].witness, bears=limit && limit.text.split(/[^a-z]+/).some(word=>word in given);
        assert.ok(!bears || allows(w),f.text+" | "+g.text+" | "+limit?.text);
      }
    }
    tally.pairs++; tally.differing+=differs;
    const known={}, records=[];
    for(const name of [...names,"b"]) if(next()<0.5) {
      known[name]=name==="b"?next()<0.5:choose(span(name));
      records.push({subject:"s",at:1,recorded:1,source:"s."+name,by:"o",value:known[name]});
    }
    const fits=everyValue.filter(v=>Object.keys(known).every(k=>v[k]===known[k])), truths=new Set(fits.map(f.test));
    const answer=decide(facts+"guarantee g when "+f.text,{subject:"s",at:1,asOf:1,records}).g, where=f.text+" "+JSON.stringify(known);
    if(exact || truths.size===2) assert.equal(answer.status,truths.size===2?"hold":truths.has(true)?"release":"withhold",where);
    else assert.ok(answer.status==="hold" || answer.status===(truths.has(true)?"release":"withhold"),where);
    if(answer.status==="hold") {
      // A fact matters when two listed cases that differ only in it get different answers.
      const matters=[...names,"b"].filter(name=>{
        if(name in known) return false;
        const seen=new Map();
        return fits.some(v=>{ const key=JSON.stringify({...v,[name]:0}), t=f.test(v); if(seen.has(key) && seen.get(key)!==t) return true; seen.set(key,t); return false; });
      }).sort();
      const named=answer.needs.map(n=>n.fact).sort();
      if(exact) assert.deepEqual(named,matters,where);
      else assert.ok(matters.every(name=>named.includes(name)) && named.every(name=>!(name in known)),where);
      tally.holds++;
    }
    tally.decisions++;
  }
  return tally;
}
// Enough of each kind: rules that differ, rules that agree, holds, comparisons under a
// constraint, and differences that exist only on inputs the constraint rules out.
function enough({pairs,differing,holds,constrained,spared}) {
  assert.ok(differing>pairs/3 && pairs-differing>pairs/6 && holds>pairs/6 && constrained>pairs/4 && spared>0,[pairs,differing,holds,constrained,spared].join(" "));
}
// Amounts compared with each other and with whole numbers; every range declared.
enough(generated({ranges:{x:[0,4],y:[2,7],z:[-2,3]},listed:{x:[0,4],y:[2,7],z:[-2,3]},atoms:["fact","fact","constant","b"],constants:[-1,0,1,2,3,4,5,6],trials:300}));
// The same with no declared range (any whole number from 0 up), listed up to 9.
enough(generated({ranges:{},listed:{x:[0,9],y:[0,9],z:[0,9]},atoms:["fact","fact","constant","b"],constants:[0,1,2,3,4,5],trials:200}));

// 3. The sum of two whole-number facts of the same unit, compared with a whole number or a fact.
// Steam refunds, from the head-to-head of 24 December 2026: before, only play after release
// counted against the two hours; now play before release counts as well.
const refundFacts=["fact days_since in days from purchase.days_since_start owner steam_store",
  "fact post_minutes in minutes from playtime.after_release owner playtime_log",
  "fact vac_banned from vac.banned owner vac"].join("\n");
const refundBefore=refundFacts+"\nguarantee refund when (days_since <= 14 days and post_minutes < 120 minutes) unless vac_banned";
const refundAfter=refundFacts+"\nfact pre_minutes in minutes from playtime.before_release owner playtime_log"+
  "\nguarantee refund when (days_since <= 14 days and pre_minutes + post_minutes < 120 minutes) unless vac_banned";
// By hand: refund becomes no refund when play after release is under 120 minutes and the two
// together reach 120. The smallest such input: no play after release, 120 minutes before.
for(const engine of handEngines())
  assert.deepEqual(changeOf(refundBefore,refundAfter,engine),
    [["refund",{days_since:0,post_minutes:0,pre_minutes:120,vac_banned:false},true,false]]);
// The other direction never happens: whoever is refunded now was refunded before.
for(const engine of handEngines())
  assert.deepEqual(changeOf(refundAfter,refundAfter.replace("when (","when post_minutes < 120 minutes and ("),engine),[]);
const minutes=(source,value,more={})=>({subject:"p1",at:10,recorded:10,source,by:"playtime_log",value,...more});
const refundCase=(...records)=>({subject:"p1",at:10,asOf:12,records:[
  {subject:"p1",at:10,recorded:10,source:"purchase.days_since_start",by:"steam_store",value:5},
  {subject:"p1",at:10,recorded:10,source:"vac.banned",by:"vac",value:false},...records]});
const needPre={fact:"pre_minutes",source:"playtime.before_release",owner:"playtime_log",unit:"minutes"};
// The probe of the head-to-head: 60 minutes after release, play before release not recorded.
assert.deepEqual(decide(refundAfter,refundCase(minutes("playtime.after_release",60))).refund,{status:"hold",needs:[needPre]});
assert.deepEqual(decide(refundAfter,refundCase(minutes("playtime.after_release",60),minutes("playtime.before_release",59))).refund,{status:"release"});
assert.deepEqual(decide(refundAfter,refundCase(minutes("playtime.after_release",60),minutes("playtime.before_release",60))).refund,{status:"withhold"});
// 130 minutes after release is already over the limit whatever was played before.
assert.deepEqual(decide(refundAfter,refundCase(minutes("playtime.after_release",130))).refund,{status:"withhold"});
assert.deepEqual(decide(refundAfter,refundCase()).refund.needs.map(n=>n.fact),["post_minutes","pre_minutes"]);
// Two readings that disagree, and a reading about an earlier session, hold with the fact named.
const twoReadings=decide(refundAfter,refundCase(minutes("playtime.after_release",60),minutes("playtime.before_release",30),minutes("playtime.before_release",70))).refund;
assert.deepEqual([twoReadings.status,twoReadings.needs.map(n=>[n.fact,n.reason])],["hold",[["pre_minutes","conflicting_evidence"]]]);
assert.deepEqual(decide(refundAfter,refundCase(minutes("playtime.after_release",60),minutes("playtime.before_release",30,{at:3,recorded:3}))).refund,{status:"hold",needs:[needPre]});

// A sum against another amount: two parcels must fit the remaining allowance.
const parcels=["fact first in grams from parcels.first owner packer","fact second in grams from parcels.second owner packer",
  "fact allowance in grams from carrier.allowance owner carrier"].join("\n")+"\nguarantee accept when ";
for(const engine of handEngines()) {
  assert.deepEqual(changeOf(parcels+"first + second < allowance",parcels+"first + second <= allowance",engine),
    [["accept",{allowance:0,first:0,second:0},false,true]]);
  assert.deepEqual(changeOf(parcels+"first + second <= allowance",parcels+"not (second + first > allowance)",engine),[]);
  assert.deepEqual(changeOf(parcels+"first + second = 500 grams",parcels+"first + second >= 500 grams and first + second <= 500 grams",engine),[]);
}
const parcelCase=(...values)=>({subject:"box",at:1,asOf:1,records:values.map(([source,by,value])=>({subject:"box",at:1,recorded:1,source,by,value}))});
assert.deepEqual(decide(parcels+"first + second <= allowance",parcelCase(["parcels.first","packer",300],["carrier.allowance","carrier",500])).accept.needs.map(n=>n.fact),["second"]);
assert.deepEqual(decide(parcels+"first + second <= allowance",parcelCase(["parcels.first","packer",600],["carrier.allowance","carrier",500])).accept,{status:"withhold"});
assert.deepEqual(decide(parcels+"first + second <= allowance",parcelCase(["parcels.first","packer",300],["parcels.second","packer",200])).accept.needs.map(n=>n.fact),["allowance"]);
assert.deepEqual(decide(parcels+"first + second <= allowance",parcelCase(["parcels.first","packer",300],["parcels.second","packer",200],["carrier.allowance","carrier",500])).accept,{status:"release"});
// Amounts near the largest whole number the checker reads stay exact.
const top=Number.MAX_SAFE_INTEGER;
assert.deepEqual(decide(parcels+"first + second > allowance",parcelCase(["parcels.first","packer",top],["parcels.second","packer",1],["carrier.allowance","carrier",top])).accept,{status:"release"});
assert.deepEqual(decide(parcels+"first + second = allowance",parcelCase(["parcels.first","packer",top-1],["parcels.second","packer",1],["carrier.allowance","carrier",top])).accept,{status:"release"});
// Refused: units that differ, a yes/no fact, three amounts, a fact added to itself, a sum on the right.
const sums=parcels.replace("guarantee accept when ","fact ready from parcels.ready owner packer\nfact days in days from carrier.days owner carrier\nguarantee accept when ");
assert.throws(()=>compare(sums+"first + days <= allowance",sums+"true"),/same unit/);
assert.throws(()=>compare(sums+"first + second <= 5 days",sums+"true"),/same unit/);
assert.throws(()=>compare(sums+"first + ready <= allowance",sums+"true"),/same unit/);
assert.throws(()=>compare(sums+"first + second + allowance <= 5 grams",sums+"true"),/two facts/);
assert.throws(()=>compare(sums+"first + first <= 5 grams",sums+"true"),/two different facts/);
assert.throws(()=>compare(sums+"allowance >= first + second",sums+"true"),/Unexpected token \+/);
assert.throws(()=>compare(sums+"first + 5 <= allowance",sums+"true"),/second whole-number fact/);
// A fact that is added to another and also compared with a fact needs small declared ranges,
// because the checker then lists every value.
assert.throws(()=>compare(sums+"first + second <= allowance and first <= second",sums+"true"),/Declare a range/);
const small=sums.replaceAll(" in grams from"," in grams range 0..20 from");
// With ranges: "each parcel fits" is weaker than "both fit together", first at one gram each.
for(const engine of handEngines())
  assert.deepEqual(changeOf(small+"first + second <= allowance",small+"first <= allowance and second <= allowance",engine),
    [["accept",{allowance:1,first:1,second:1},false,true]]);
assert.deepEqual(changeOf(small+"first + second <= allowance and first <= second",small+"first + second <= allowance and first < second").map(c=>c[1]),
  [{allowance:0,first:0,second:0}]);

// Generated rules with one sum, x + y, compared with whole numbers and with z or w, which are
// also compared with each other; every range declared.
enough(generated({ranges:{x:[0,5],y:[2,8],z:[-2,12],w:[0,9]},listed:{x:[0,5],y:[2,8],z:[-2,12],w:[0,9]},
  atoms:Object.assign(["sum","sumfact","sumfact","fact","constant","b"],{sumOf:["x","y"],pairOf:["z","w"]}),constants:[-1,0,2,3,5,7,8,11,13],trials:250}));
// Wider ranges, so that intervals between thresholds are long.
enough(generated({ranges:{x:[0,30],y:[0,30],z:[0,45]},listed:{x:[0,30],y:[0,30],z:[0,45]},
  atoms:Object.assign(["sum","sumfact","constant","b"],{sumOf:["x","y"],pairOf:["z"]}),constants:[0,3,10,11,29,31,40],trials:150}));
// No declared range, listed up to a limit.
enough(generated({ranges:{},listed:{x:[0,14],y:[0,14],z:[0,30]},
  atoms:Object.assign(["sum","sumfact","constant","b"],{sumOf:["x","y"],pairOf:["z"]}),constants:[0,1,4,5,9,12],trials:150}));
// Any mixture of sums and comparisons over small declared ranges, where every value is listed.
enough(generated({ranges:{x:[0,4],y:[1,5],z:[-1,6]},listed:{x:[0,4],y:[1,5],z:[-1,6]},atoms:["sum","sumfact","fact","constant","b"],constants:[0,2,3,5,7],trials:200}));
console.log("value relations checks passed");
