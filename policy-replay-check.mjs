// Replay every policy the planners report, on every outcome, without their own structures.
// The planners' own checks compare the reported cost with a search. This follows the reported
// policy itself, belief by belief, through every branching continuation, and requires that it
//   reads only what is offered to the role and granted in every state still possible,
//   never buys a reading on which every possible state agrees,
//   branches on exactly the replies and continuations the role can see,
//   answers or finishes only when every possible state agrees, and
//   costs in the worst case exactly what the plan reports.
// A guarantee's answer in a state is read from a decision on a complete case. The same replay
// then continues a saved policy in a fresh process, and tells a stale policy from a current
// one after the rules change.
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {planKnowledge} from "./knowledge.mjs";
import {planControl} from "./control.mjs";
import {compareContracts,decide} from "./evidence-source.mjs";

const key=value=>JSON.stringify(value);
const groupBy=(items,name)=>{const groups=new Map();for(const item of items){const k=name(item);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(item);}return groups;};
// Released or not in one state, from a decision on a case that records every fact.
function answerer(rules,bindings) {
  const known=new Map();
  return (guarantee,facts)=>{
    const k=guarantee+key(facts);
    if(!known.has(k)) {
      const records=Object.entries(facts).map(([fact,value])=>({subject:"s",at:1,recorded:1,source:bindings[fact][0],by:bindings[fact][1],value}));
      const action=decide(rules,{subject:"s",at:1,asOf:1,records})[guarantee];
      assert.notEqual(action.status,"hold");
      known.set(k,action.status==="release");
    }
    return known.get(k);
  };
}
function world(system,role,holds) {
  const view=system.roles[role], states=new Map(system.regime.states.map(s=>[s.id,s]));
  const facts=id=>states.get(id).facts;
  return {view,facts,next:(id,action)=>states.get(id).next[action],
    observe:id=>Object.fromEntries(view.observe.map(f=>[f,facts(id)[f]])),
    enabled:id=>system.enabled?system.enabled[id]:system.regime.actions,
    price:fact=>typeof view.offers[fact]==="number"?view.offers[fact]:view.offers[fact].cost,
    granted:(fact,id)=>typeof view.offers[fact]==="number" || holds(view.offers[fact].allowedWhen,facts(id)),
    starts:groupBy(system.initial,id=>key(Object.fromEntries(view.observe.map(f=>[f,facts(id)[f]]))))};
}
const sameKeys=(branches,groups,what)=>assert.deepEqual(branches.map(key).sort(),[...groups.keys()].sort(),what);

// knowledge --plan: a schedule of questions. from continues a saved position.
function replaySchedule(system,role,demands,plan,holds,from) {
  const w=world(system,role,holds);
  let worst=0;
  function run(node,belief,epoch,spent) {
    const step=plan.policy[node];
    assert.ok(step,"a branch leads to a step that does not exist");
    if(step.op==="read") {
      assert.ok(Object.hasOwn(w.view.offers,step.fact),"reads a fact not offered to this role");
      assert.equal(step.fee,w.price(step.fact),"charges something other than the declared price");
      assert.ok(belief.every(id=>w.granted(step.fact,id)),"reads where the grant is not established in every possible state");
      const replies=groupBy(belief,id=>key(w.facts(id)[step.fact]));
      assert.ok(replies.size>1,"buys a reading on which every possible state agrees");
      sameKeys(step.branches.map(b=>b.outcome),replies,"the branches of a read are not exactly its possible replies");
      for(const branch of step.branches) run(branch.to,replies.get(key(branch.outcome)),epoch,spent+step.fee);
      return;
    }
    assert.equal(step.op,"answer");
    assert.ok(belief.every(id=>holds(demands[epoch],w.facts(id))===step.answer),"answers although a possible state has the other answer");
    if(epoch+1===demands.length) {assert.deepEqual(step.branches,[]);worst=Math.max(worst,spent);return;}
    const seen=new Map();
    for(const id of belief) {
      assert.ok(w.enabled(id).length,"answers in a state from which the schedule cannot continue");
      for(const action of w.enabled(id)) {
        const to=w.next(id,action),k=key({signal:w.view.signals[action],observe:w.observe(to)});
        if(!seen.has(k)) seen.set(k,new Set());
        seen.get(k).add(to);
      }
    }
    sameKeys(step.branches.map(b=>b.outcome),seen,"the continuations of an answer are not exactly what the role can see next");
    for(const branch of step.branches) run(branch.to,[...seen.get(key(branch.outcome))],epoch+1,spent);
  }
  if(from) {run(from.node,from.belief,from.epoch,0);return worst;}
  sameKeys(plan.initial.map(b=>b.observe),w.starts,"the opening branches are not exactly the opening observations");
  for(const branch of plan.initial) run(branch.to,w.starts.get(key(branch.observe)),0,0);
  return worst;
}

// knowledge --achieve: commands with possible effects. The usable options of a belief are worked out here.
function controlModel(system,role,task,holds) {
  const w=world(system,role,holds);
  const safe=id=>!task.safe || holds(task.safe,w.facts(id));
  const finished=belief=>belief.every(id=>holds(task.goal,w.facts(id))) &&
    (task.settle??[]).every(q=>belief.every(id=>holds(q,w.facts(id))===holds(q,w.facts(belief[0]))));
  function options(belief) {
    const list=[];
    for(const fact of Object.keys(w.view.offers)) {
      if(!belief.every(id=>w.granted(fact,id))) continue;
      const replies=groupBy(belief,id=>key(w.facts(id)[fact]));
      if(replies.size>1) list.push({operation:{read:fact},cost:w.price(fact),outcomes:replies});
    }
    for(const [name,command] of Object.entries(task.commands)) {
      if(command.requires && !belief.every(id=>holds(command.requires,w.facts(id)))) continue;
      const outcomes=new Map();
      let usable=true;
      for(const id of belief) {
        const exits=w.enabled(id).filter(action=>command.effects.includes(action));
        if(!exits.length || exits.some(action=>!safe(w.next(id,action)))) {usable=false;break;}
        for(const action of exits) {
          const to=w.next(id,action),k=key({signal:w.view.signals[action],observe:w.observe(to)});
          if(!outcomes.has(k)) outcomes.set(k,[]);
          outcomes.get(k).push(to);
        }
      }
      if(usable) list.push({operation:{command:name},cost:command.cost,outcomes});
    }
    return list;
  }
  return {safe,finished,options,starts:w.starts};
}
// The least worst-case cost by plain value iteration over the beliefs reachable from the start.
function leastCost(m) {
  const beliefs=new Map(),order=[];
  const add=ids=>{const k=[...new Set(ids)].sort().join(",");if(!beliefs.has(k)){beliefs.set(k,{ids:k.split(","),value:Infinity});order.push(k);}return k;};
  const roots=[...m.starts.values()].map(add);
  for(let i=0;i<order.length;i++) {
    const node=beliefs.get(order[i]),unsafe=!node.ids.every(m.safe),done=!unsafe && m.finished(node.ids);
    node.options=unsafe||done?[]:m.options(node.ids).map(o=>({cost:o.cost,to:[...o.outcomes.values()].map(add)}));
    if(done) node.value=0;
  }
  for(let changed=true;changed;) {
    changed=false;
    for(const node of beliefs.values()) for(const option of node.options) {
      const value=option.cost+Math.max(...option.to.map(k=>beliefs.get(k).value));
      if(value<node.value) {node.value=value;changed=true;}
    }
  }
  return Math.max(...roots.map(k=>beliefs.get(k).value));
}
function replayControl(m,plan) {
  let worst=0;
  const open=new Set();
  function run(node,belief,spent) {
    const step=plan.policy.nodes[node];
    assert.ok(step && belief.every(m.safe),"passes through a belief in which safety may already have failed");
    if(step.operation.finish) {assert.ok(m.finished(belief),"finishes while the goal or a question to settle is open in a possible state");worst=Math.max(worst,spent);return;}
    const guard=node+"|"+[...belief].sort().join(",");
    assert.ok(!open.has(guard),"can return to the same belief without finishing");
    open.add(guard);
    const wanted=step.operation.read?{read:step.operation.read}:{command:step.operation.command};
    const option=m.options(belief).find(o=>key(o.operation)===key(wanted));
    assert.ok(option,"uses a read or command that is not usable in every possible state");
    assert.equal(step.cost,option.cost);
    sameKeys(step.branches.map(b=>b.output),option.outcomes,"the branches are not exactly the observable outcomes");
    for(const branch of step.branches) run(branch.to,[...new Set(option.outcomes.get(key(branch.output)))],spent+step.cost);
    open.delete(guard);
  }
  sameKeys(plan.policy.initial.map(b=>b.output),m.starts,"the opening branches are not exactly the opening observations");
  for(const branch of plan.policy.initial) run(branch.to,m.starts.get(key(branch.output)),0);
  return worst;
}

const lab=["fact mark from lab.mark owner technician","fact permit from lab.permit owner technician","fact label from lab.label owner technician",
  "guarantee access when permit","guarantee first when true","guarantee future when mark"].join("\n");
const labBindings={mark:["lab.mark","technician"],permit:["lab.permit","technician"],label:["lab.label","technician"]};
// The second edition of the rules: the future question now also needs the label.
const labRevised=lab.replace("guarantee future when mark","guarantee future when mark and label");

// A fresh process continues a saved policy from a saved position and reports its remaining worst case.
if(process.argv[2]==="--continue") {
  let text="";
  for await(const part of process.stdin) text+=part;
  const saved=JSON.parse(text);
  console.log(JSON.stringify({remaining:replaySchedule(saved.system,"analyst",saved.demands,saved.plan,answerer(lab,labBindings),saved.position)}));
  process.exit(0);
}

let seed=7733;
const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed*n/2**32);};
const bit=()=>Boolean(rand(2)),pick=list=>list[rand(list.length)];
const scheduled={systems:0,policies:0,reads:0,branching:0,unresolvable:0,overBudget:0,continuedAfterRestart:0,revisedPolicies:0,staleUnderRevisedRules:0,stillValidUnderRevisedRules:0};
const holdsLab=answerer(lab,labBindings),holdsRevised=answerer(labRevised,labBindings);
for(let i=0;i<600;i++) {
  const n=2+rand(4),actions=["a","b"];
  const states=Array.from({length:n},(_,j)=>({id:String(j),facts:{mark:bit(),label:bit(),permit:bit()},next:{a:String(rand(n)),b:String(rand(n))}}));
  const offers={},observe=bit()?["label"]:[];
  if(!observe.length && bit()) offers.label=1+rand(2);
  if(bit()) offers.permit=1;
  if(bit()) offers.mark=bit()?2:{cost:2,allowedWhen:"access"};
  const role={question:"future",observe,offers,signals:{a:"tick",b:bit()?"tick":"change"},budget:rand(8)};
  const system={regime:{questions:["first","future"],actions,observe:[],offers:{},budget:0,states},
    initial:states.map(s=>s.id).filter((_,j)=>j===0 || bit()),roles:{analyst:role},
    enabled:Object.fromEntries(states.map(s=>[s.id,actions.filter(()=>rand(4)!==0)]))};
  const demands=Array.from({length:2+rand(3)},()=>bit()?"first":"future");
  const plan=JSON.parse(JSON.stringify(planKnowledge(lab,system,"analyst",demands)));
  scheduled.systems++;
  if(plan.status!=="within_budget") {scheduled[plan.status==="over_budget"?"overBudget":"unresolvable"]++;continue;}
  assert.equal(replaySchedule(system,"analyst",demands,plan,holdsLab),plan.minimumWorstCaseCost,"the worst case of schedule policy "+i);
  scheduled.policies++;scheduled.reads+=plan.policy.filter(step=>step.op==="read").length;
  if(plan.policy.some(step=>step.op==="answer" && step.branches.length>1)) scheduled.branching++;
  // Restart: the saved policy is plain data. Another process takes it up after the first answer
  // of one opening branch and finds exactly the remaining worst case the plan states there.
  const opening=plan.initial[0],first=plan.policy[opening.to];
  if(scheduled.continuedAfterRestart<12 && first.op==="answer" && first.branches.length>1) {
    const w=world(system,"analyst",holdsLab),start=w.starts.get(key(opening.observe)),branch=first.branches[1];
    const belief=[...new Set(start.flatMap(id=>w.enabled(id).map(action=>({to:w.next(id,action),signal:w.view.signals[action]})))
      .filter(move=>key({signal:move.signal,observe:w.observe(move.to)})===key(branch.outcome)).map(move=>move.to))];
    const child=spawnSync(process.execPath,[fileURLToPath(import.meta.url),"--continue"],{encoding:"utf8",
      input:JSON.stringify({system,demands,plan,position:{node:branch.to,belief,epoch:1}})});
    assert.equal(child.status,0,child.stderr);
    assert.equal(JSON.parse(child.stdout).remaining,plan.policy[branch.to].worstCaseRemaining);
    scheduled.continuedAfterRestart++;
  }
  // The second edition: its own plan replays under the revised rules. The first edition's
  // policy is either still exactly right under them or the replay rejects it; it is never
  // accepted with a wrong answer.
  const revised=JSON.parse(JSON.stringify(planKnowledge(labRevised,system,"analyst",demands)));
  if(revised.status==="within_budget") {
    assert.equal(replaySchedule(system,"analyst",demands,revised,holdsRevised),revised.minimumWorstCaseCost);
    scheduled.revisedPolicies++;
  }
  let stale=false;
  try {replaySchedule(system,"analyst",demands,plan,holdsRevised);} catch(error) {if(!(error instanceof assert.AssertionError)) throw error;stale=true;}
  scheduled[stale?"staleUnderRevisedRules":"stillValidUnderRevisedRules"]++;
}
assert.ok(scheduled.branching>100 && scheduled.reads>50 && scheduled.unresolvable && scheduled.overBudget);
assert.equal(scheduled.continuedAfterRestart,12);
assert.ok(scheduled.staleUnderRevisedRules>20 && scheduled.stillValidUnderRevisedRules>20);
// The edit that makes a saved policy stale is one check reports, with an input that shows it.
const edit=compareContracts(lab,labRevised).result.changes;
assert.deepEqual(JSON.parse(JSON.stringify(edit)),[{id:"future",kind:"changed",witness:{label:false,mark:true},before:true,after:false}]);

const post=["fact done from receipt.applied owner publisher","fact duplicate from receipt.repeated owner publisher","fact permitted from grant.active owner owner",
  "guarantee delivered when done","guarantee safe when not duplicate","guarantee authorized when permitted"].join("\n");
const holdsPost=answerer(post,{done:["receipt.applied","publisher"],duplicate:["receipt.repeated","publisher"],permitted:["grant.active","owner"]});
const achieved={systems:0,policies:0,overBudget:0,unachievable:0,withReads:0,branching:0};
seed=424242;
for(let i=0;i<1200;i++) {
  const n=2+rand(4),actions=["submit","lost"];
  const states=Array.from({length:n},(_,j)=>({id:"s"+j,facts:{done:bit(),duplicate:rand(4)===0,permitted:rand(5)!==0},next:{submit:"s"+rand(n),lost:"s"+rand(n)}}));
  const observe=bit()?[pick(["done","permitted"])]:[],offers={};
  for(const fact of ["done","duplicate","permitted"]) if(!observe.includes(fact) && rand(3)===0) offers[fact]=bit()?1+rand(3):{cost:1+rand(3),allowedWhen:"authorized"};
  const role={question:"delivered",observe,offers,budget:rand(12),signals:{submit:"return",lost:bit()?"return":"silence"}};
  const system={regime:{questions:["delivered","safe","authorized"],actions,observe:[],offers:{},budget:0,states},
    initial:states.map(s=>s.id).filter((_,j)=>j===0 || bit()),roles:{peer:role}};
  if(bit()) system.enabled=Object.fromEntries(states.map(s=>[s.id,actions.filter(()=>rand(4)!==0)]));
  const task={goal:"delivered",commands:{deliver:{cost:1+rand(4),effects:bit()?["submit"]:["submit","lost"]}}};
  if(bit()) task.safe="safe";
  if(bit()) task.commands.deliver.requires="authorized";
  if(rand(3)===0) task.commands.wait={cost:1+rand(2),effects:["lost"]};
  if(rand(4)===0) task.settle=[pick(["safe","authorized"])];
  const plan=JSON.parse(JSON.stringify(planControl(post,system,"peer",task)));
  const m=controlModel(system,"peer",task,holdsPost),expected=leastCost(m);
  achieved.systems++;
  assert.equal(plan.minimumWorstCaseCost,Number.isFinite(expected)?expected:null,"least worst-case cost of task "+i);
  assert.equal(plan.status,!Number.isFinite(expected)?"unachievable":expected>role.budget?"over_budget":"within_budget");
  if(plan.status!=="within_budget") {achieved[plan.status==="over_budget"?"overBudget":"unachievable"]++;continue;}
  assert.equal(replayControl(m,plan),expected,"the worst case of control policy "+i);
  achieved.policies++;
  if(plan.policy.nodes.some(step=>step.operation.read)) achieved.withReads++;
  if(plan.policy.nodes.some(step=>(step.branches??[]).length>1)) achieved.branching++;
}
assert.ok(achieved.policies>200 && achieved.overBudget && achieved.unachievable && achieved.withReads && achieved.branching);
console.log(JSON.stringify({scheduled,achieved}));
