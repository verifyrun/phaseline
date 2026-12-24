// An edition is a directed acyclic graph of named Boolean outcomes. Numeric
// predicates have constant truth values between successive integer boundaries.
const identifier = /^[a-z][a-z0-9_]{0,39}$/;
const unitName = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;
const reserved = new Set(["true","false","when","unless","or","and","not","fact","guarantee"]);
const operators = new Set(["<","<=",">",">=","="]);
const maxInteger = Number.MAX_SAFE_INTEGER;
// Imported by legacy editions which used this quantity without giving a domain.
// An explicit declaration can use the same name for any unit and range.
const legacyQuantities = new Map([["order_total", {unit:"USD_cents", range:[1,999999999]}]]);

function quantityRange(id, binding) {
  if (binding?.range) return binding.range;
  const legacy = legacyQuantities.get(id);
  if (legacy && (!binding || binding.unit === legacy.unit)) return legacy.range;
  return [0,maxInteger];
}

function validId(id) { return identifier.test(id) && !reserved.has(id); }
function syntax(message) { throw Error(message); }

function expression(text) {
  const lex = /\s*(>=|<=|[()=<>+]|[A-Za-z_][A-Za-z_0-9]*|-?[0-9]+)/y;
  const tokens=[];
  while (lex.lastIndex < text.length) {
    const from=lex.lastIndex, part=lex.exec(text);
    if (tokens.length>=4096) syntax("A condition can have at most 4,096 words and symbols.");
    if (!part) syntax("Unexpected "+JSON.stringify(text.slice(from).trim()[0]??"")+". A condition uses names, and, or, not, unless, parentheses and comparisons with a whole number such as amount <= 100 USD_cents. There is no !=, list or arithmetic other than the sum of two facts.");
    tokens.push(part[1]);
  }
  let pos=0;
  function take(word) { if(tokens[pos]!==word) return false; pos++; return true; }
  function atom() {
    if(take("not")) return {op:"not",left:atom()};
    if(take("(")) {
      const nested=condition();
      if(!take(")")) syntax("Expected a closing parenthesis.");
      return nested;
    }
    const id=tokens[pos++];
    if(id==="true" || id==="false") return {op:"literal",value:id==="true"};
    if(!id || !validId(id)) syntax("Expected a fact, a guarantee, or a parenthesized condition.");
    const sum=[id];
    if(tokens[pos]==="+") {
      pos++;
      const second=tokens[pos++];
      if(!validId(second??"")) syntax("After +, name a second whole-number fact. Only the sum of two facts can be compared.");
      if(tokens[pos]==="+") syntax("Add two facts at most.");
      if(!operators.has(tokens[pos])) syntax("Compare the sum with a whole number and its unit, or with another fact.");
      sum.push(second);
    } else if(!operators.has(tokens[pos])) return {op:"name",id};
    const operator=tokens[pos++], raw=tokens[pos++];
    // Another whole-number fact in the same unit. Its unit is declared once, on its fact line.
    if(validId(raw??"")) return {op:"relate",sum,operator,fact:raw};
    const unit=tokens[pos++];
    if(!/^-?[0-9]+$/.test(raw??"") || !Number.isSafeInteger(Number(raw)) || !unitName.test(unit??""))
      syntax("Compare with an exact whole number and its declared unit, such as amount <= 100 USD_cents, or with another fact in the same unit. A fact cannot be compared with text.");
    return sum.length===1 ? {op:"compare",id,operator,amount:Number(raw),unit} : {op:"relate",sum,operator,amount:Number(raw),unit};
  }
  function joined(next,word) {
    let terms=[next()];
    while(take(word)) terms.push(next());
    // Associative runs can be wide. Keep the tree shallow for every backend.
    while(terms.length>1) {
      const pairs=[];
      for(let i=0;i<terms.length;i+=2)
        pairs.push(i+1===terms.length?terms[i]:{op:word,left:terms[i],right:terms[i+1]});
      terms=pairs;
    }
    return terms[0];
  }
  const conjunction=()=>joined(atom,"and");
  const disjunction=()=>joined(conjunction,"or");
  function condition() {
    const left=disjunction();
    if(take("unless")) return {op:"and",left,right:{op:"not",left:disjunction()}};
    // implies is not a reserved word. It is read this way only here, where a name cannot stand.
    if(take("implies")) return {op:"or",left:{op:"not",left},right:disjunction()};
    return left;
  }
  const tree=condition();
  if(pos!==tokens.length) syntax("Unexpected token "+tokens[pos]+"."+(/^(and|or|not|unless)$/i.test(tokens[pos])&&tokens[pos]!==tokens[pos].toLowerCase()?" Write "+tokens[pos].toLowerCase()+" in lowercase.":""));
  return tree;
}

export function readEdition(source) {
  if(typeof source!=="string" || !source.trim() || source.length>200000)
    syntax("Supply an edition of 1–200,000 characters.");
  const rules=new Map(), bindings=new Map(), used=new Set(), constraints=new Map();
  for(const [index,raw] of source.split(/\r?\n/).entries()) {
    const line=raw.trim();
    // A line that starts with # is a note for readers and changes nothing.
    if(!line || line.startsWith("#")) continue;
    try {
      if(line.startsWith("fact ")) {
        const match=/^fact (\w+)(?: in (\w+)(?: range (-?\d+)\.\.(-?\d+))?)? from (\w+)\.(\w+) owner (\w+)(?: missing hold_dependents)?(?: (latest|standing)( at event)?)?(?: within (\d+))?$/.exec(line);
        if(!match) syntax("Use fact name [in unit [range min..max]] from record.field owner role [missing hold_dependents] [latest, standing or standing at event] [within N].");
        const [,id,unit,min,max,record,field,owner,mode,atEvent,within]=match;
        if(atEvent && mode!=="standing") syntax("Write at event only after standing.");
        if(within!==undefined && !(Number.isSafeInteger(Number(within)) && Number(within)>0))
          syntax("After within, give a whole number of time units greater than zero.");
        if(![id,record,field,owner].every(validId) || (unit && !unitName.test(unit)) || bindings.has(id))
          syntax("Invalid or repeated fact declaration: "+id);
        const range=min === undefined ? undefined : [Number(min),Number(max)];
        if(range && (!range.every(Number.isSafeInteger) || range[0]>range[1]))
          syntax("Supply an inclusive range of exact safe integers in ascending order.");
        bindings.set(id,{source:record+"."+field,owner,...(unit?{unit}:{}),...(range?{range}:{}),...(mode?{[mode]:true}:{}),...(atEvent?{atEvent:true}:{}),...(within!==undefined?{within:Number(within)}:{})});
      } else if(line.startsWith("constraint ")) {
        // A constraint states which combinations of facts can occur. It is the author's
        // assumption about the world, never evidence for a fact.
        const match=/^constraint (\w+) requires (.+)$/.exec(line);
        if(!match || !validId(match[1])) syntax("Use constraint name requires condition.");
        if(constraints.has(match[1])) syntax("Repeated constraint: "+match[1]);
        if(constraints.size>=64) syntax("Use at most 64 constraints per edition.");
        constraints.set(match[1],{text:match[2].trim(),tree:expression(match[2]),line:index+1});
      } else {
        if(!line.startsWith("guarantee "))
          syntax("Start each line with fact, guarantee or # for a note, in lowercase and separated by single spaces.");
        const match=/^guarantee (\w+) when (.+)$/.exec(line);
        if(!match || !validId(match[1])) syntax("Use guarantee name when condition.");
        if(rules.has(match[1])) syntax("Repeated guarantee: "+match[1]);
        if(rules.size>=128) syntax("Use at most 128 distinct guarantees per edition.");
        rules.set(match[1],expression(match[2]));
      }
    } catch(error) {throw Error("Line "+(index+1)+": "+error.message);}
  }
  if(!rules.size) syntax("Declare at least one guarantee.");
  const fields=new Map();
  for(const [id,binding] of bindings) {
    if(rules.has(id)) syntax("A fact and guarantee share the name "+id);
    const key=binding.source+"@"+binding.owner;
    if(fields.has(key)) syntax("Use one fact name for "+key+"; "+fields.get(key)+" already names it.");
    fields.set(key,id);
  }
  for(const id of constraints.keys())
    if(rules.has(id) || bindings.has(id)) syntax("A constraint and a fact or guarantee share the name "+id);
  const dependencies=new Map(), visiting=new Set();
  const type=id=>(bindings.get(id) ?? legacyQuantities.get(id))?.unit;
  const range=id=>quantityRange(id,bindings.get(id));
  function forRule(id) {
    if(dependencies.has(id)) return dependencies.get(id);
    if(visiting.has(id)) syntax("Guarantees contain a circular reference at "+id);
    visiting.add(id);
    const parts=new Map();
    parts.related=[];
    function add(fact,cuts) {
      used.add(fact);
      if(!parts.has(fact)) parts.set(fact,new Set());
      for(const value of cuts) parts.get(fact).add(value);
    }
    add.related=parts.related;
    collect(rules.get(id),add); visiting.delete(id); dependencies.set(id,parts); return parts;
  }
  // Record each fact a condition reads and the amounts at which a comparison changes its answer.
  function collect(node,add,constraint) {
    if(node.op==="name") {
      if(rules.has(node.id)) {
        if(constraint) syntax("Constraint "+constraint+" can name facts only; "+node.id+" is a guarantee.");
        const inner=forRule(node.id);
        for(const [key,cuts] of inner) add(key,cuts);
        add.related?.push(...inner.related);
      } else {
        if(constraint && !bindings.has(node.id)) syntax("Declare fact "+node.id+" before constraint "+constraint+" names it.");
        if(type(node.id)) syntax("Compare "+node.id+" with a quantity in "+type(node.id)+".");
        add(node.id,[]);
      }
    } else if(node.op==="compare") {
      const {id:fact,amount,unit,operator}=node;
      if(constraint && !bindings.has(fact)) syntax("Declare fact "+fact+" before constraint "+constraint+" names it.");
      if(type(fact)!==unit) syntax("Use the declared unit for "+fact+" (fact "+fact+" in "+unit+" from …).");
      const [,max]=range(fact);
      // Explicit domains allow thresholds outside the domain (a constant answer).
      // Legacy quantity checks preserve their historical source-validation behavior.
      if(!bindings.get(fact)?.range && (amount>max || amount<0)) syntax("Threshold exceeds the supported range for "+fact+".");
      const cuts=[];
      if(["=","<",">="].includes(operator)) cuts.push(amount);
      if(["=","<=",">"].includes(operator) && amount<max) cuts.push(amount+1);
      add(fact,cuts);
    } else if(node.op==="relate") {
      const facts=relatedFacts(node), unit=type(facts[0]);
      if(new Set(facts).size!==facts.length) syntax("Add and compare two different facts.");
      if(!unit || !facts.every(fact=>bindings.has(fact) && type(fact)===unit))
        syntax("Compare "+node.sum.join(" + ")+(node.fact===undefined?"":" with "+node.fact)+" only when each is a declared whole-number fact in the same unit.");
      if(node.amount!==undefined && node.unit!==unit)
        syntax("Compare "+node.sum.join(" + ")+" with a whole number in the same unit, "+unit+".");
      for(const fact of facts) add(fact,[]);
      // The answer depends on the order of these amounts, so their values are chosen together.
      add.related.push(node);
    } else {
      if(node.left) collect(node.left,add,constraint);
      if(node.right) collect(node.right,add,constraint);
    }
  }
  for(const id of rules.keys()) forRule(id);
  for(const [id,constraint] of constraints) {
    const parts=new Map();
    parts.related=[];
    try {
      const add=(fact,cuts)=>{
        if(!parts.has(fact)) parts.set(fact,new Set());
        for(const value of cuts) parts.get(fact).add(value);
      };
      add.related=parts.related;
      collect(constraint.tree,add,id);
    } catch(error) {throw Error("Line "+constraint.line+": "+error.message);}
    constraint.parts=parts;
  }
  return {rules,bindings,fields,used,dependencies,type,range,constraints};
}

// The truth of one condition for one complete assignment of the facts it reads.
export function holds(edition,n,inputs,cache=new Map()) {
  switch(n.op) {
    case "literal": return n.value;
    case "and": return holds(edition,n.left,inputs,cache) && holds(edition,n.right,inputs,cache);
    case "or": return holds(edition,n.left,inputs,cache) || holds(edition,n.right,inputs,cache);
    case "not": return !holds(edition,n.left,inputs,cache);
    case "name": return edition.rules.has(n.id)?evaluate(edition,n.id,inputs,cache):inputs[n.id];
    case "compare": {
      const a=inputs[n.id],b=n.amount;
      switch(n.operator) {case "<":return a<b; case "<=":return a<=b; case ">":return a>b; case ">=":return a>=b; case "=":return a===b;}
    }
    case "relate": return related(n,inputs);
  }
}

export function relatedFacts(n) { return n.fact===undefined ? n.sum : [...n.sum,n.fact]; }

// One amount, or the sum of two, against another amount or a whole number. Every engine uses
// this one reading. A sum beyond the largest exact whole number is rounded, never below
// 2^53, so it still compares correctly with any amount, all of which are smaller.
export function related(n,inputs) {
  const a=n.sum.length===1?inputs[n.sum[0]]:inputs[n.sum[0]]+inputs[n.sum[1]], b=n.fact===undefined?n.amount:inputs[n.fact];
  switch(n.operator) {case "<":return a<b; case "<=":return a<=b; case ">":return a>b; case ">=":return a>=b; case "=":return a===b;}
}

export function evaluate(edition,id,inputs,cache=new Map()) {
  if(!edition.rules.has(id)) return false;
  if(cache.has(id)) return cache.get(id);
  const value=holds(edition,edition.rules.get(id),inputs,cache);
  cache.set(id,value); return value;
}

export function partitions(id,editions,known=new Map(),extra=[]) {
  const cuts=new Map();
  // extra holds the facts and amounts of the constraints that bear on this guarantee.
  const sources=[...editions.map(edition=>edition.dependencies.get(id)??[]),...extra];
  for(const parts of sources) for(const [key,points] of parts) {
    if(!cuts.has(key)) cuts.set(key,new Set());
    for(const value of points) cuts.get(key).add(value);
  }
  // Prefer small amounts and witnesses that do not require a newly introduced
  // Boolean fact. Stable ordering makes the reported example reproducible.
  function priority(key) {
    if(editions.some(edition=>edition.type(key))) return 0;
    return editions[0].used.has(key)?2:1;
  }
  const keys=[...cuts.keys()].sort((a,b)=>priority(a)-priority(b) || a.localeCompare(b,"en"));
  const rangeOf=key=>editions.find(e=>e.type(key)).range(key);
  // Amounts compared with each other form a group. What matters is where each lies among the
  // thresholds of the whole group and in which order they fall between two thresholds, so a
  // group of n unsettled amounts gets n+1 consecutive values from the start of every interval:
  // enough to place them in any order, and to move one while the others stay.
  const nodes=sources.flatMap(parts=>parts.related??[]), group=new Map();
  for(const node of nodes) {
    const merged=new Set(relatedFacts(node).flatMap(fact=>[...(group.get(fact)??[fact])]));
    for(const fact of merged) group.set(fact,merged);
  }
  const plans=new Map(), open=fact=>!known.has(fact);
  function plan(members) {
    if(plans.has(members)) return plans.get(members);
    const values=new Map(), mine=nodes.filter(node=>members.has(node.sum[0])), pairs=new Map(), totalCuts=new Map();
    plans.set(members,values);
    for(const node of mine) if(node.sum.length===2) {
      const pair=[...node.sum].sort(), key=pair.join("+");
      pairs.set(key,pair);
      if(!totalCuts.has(key)) totalCuts.set(key,new Set());
      if(node.amount!==undefined) {
        if(["=","<",">="].includes(node.operator)) totalCuts.get(key).add(node.amount);
        if(["=","<=",">"].includes(node.operator)) totalCuts.get(key).add(node.amount+1);
      }
    }
    const added=new Set([...pairs.values()].flat());
    // The method below for sums needs each added fact to be in one sum and otherwise compared
    // only with whole numbers. Anything else is settled by listing every declared value.
    const apart=[...pairs.values()].flat().length===added.size &&
      mine.every(node=>!added.has(node.fact) && (node.sum.length===2 || !added.has(node.sum[0])));
    if(!apart) {
      const wide=[...members].filter(fact=>open(fact) && rangeOf(fact)[1]-rangeOf(fact)[0]>=64);
      if(wide.length) throw Error("A fact that is added to another and also compared with a fact, or added in two sums, is checked by listing every value. Declare a range of at most 64 values for "+wide.sort().join(", ")+", such as fact "+wide[0]+" in unit range 0..40 from …");
      for(const fact of members) if(open(fact)) {
        const [low,high]=rangeOf(fact);
        values.set(fact,Array.from({length:high-low+1},(_,i)=>low+i));
      }
      return values;
    }
    // Every sum above the largest amount compares alike, so 2^53 stands for all of them.
    const limit=2**53, capped=value=>Math.min(value,limit), points=new Set();
    const span=fact=>open(fact)?rangeOf(fact):[known.get(fact),known.get(fact)];
    // The stretches of one added amount between its own thresholds, as [first,last].
    function stretches(fact) {
      const [low,high]=span(fact);
      const starts=[low,...(open(fact)?[...cuts.get(fact)].filter(x=>x>low && x<=high).sort((a,b)=>a-b):[])];
      return starts.map((start,i)=>[start,i+1<starts.length?starts[i+1]-1:high]);
    }
    let unsettled=0;
    for(const fact of members) if(!added.has(fact)) {
      const [low,high]=span(fact);
      points.add(low); points.add(high+1);
      if(!open(fact)) continue;
      unsettled++;
      for(const value of cuts.get(fact)) points.add(value);
    }
    const totals=[];
    for(const [key,[x,y]] of pairs) {
      const xs=stretches(x), ys=stretches(y);
      if(open(x) || open(y)) unsettled++;
      // A total can start a new answer wherever two stretches begin together, and one above.
      for(const [a,b] of xs) for(const [c,d] of ys) {
        points.add(capped(a+c));
        if(a<b || c<d || !(open(x) || open(y))) points.add(capped(a+c+1));
      }
      for(const value of totalCuts.get(key)) points.add(value);
      totals.push({x,y,xs,ys,low:xs[0][0]+ys[0][0],high:capped(xs.at(-1)[1]+ys.at(-1)[1])});
    }
    const marks=[...points].sort((a,b)=>a-b), each=pairs.size || unsettled>1 ? unsettled+1 : 1;
    // From every interval between marks: its first values, and where sums are involved its
    // last value too, since one more than that begins the next interval.
    function representatives(low,high) {
      const starts=[low,...marks.filter(x=>x>low && x<=high)], chosen=new Set();
      for(const [i,start] of starts.entries()) {
        const last=i+1<starts.length?starts[i+1]-1:high;
        for(let step=0;step<each && start+step<=last;step++) chosen.add(start+step);
        if(pairs.size && i+1<starts.length) chosen.add(last);
      }
      return [...chosen].sort((a,b)=>a-b);
    }
    for(const fact of members) if(!added.has(fact) && open(fact)) values.set(fact,representatives(...rangeOf(fact)));
    for(const {x,y,xs,ys,low,high} of totals) {
      const reached=representatives(low,high);
      // Each added amount takes the ends of its own stretches and what is left of every
      // representative total after an end of the other amount's stretches.
      function parts(fact,own,other) {
        if(!open(fact)) return;
        const [min,max]=rangeOf(fact), chosen=new Set();
        const keep=value=>{ if(Number.isSafeInteger(value) && value>=min && value<=max) chosen.add(value); };
        for(const [first,last] of own) { keep(first); keep(last); keep(last-1); }
        for(const total of reached) for(const [first,last] of other) { keep(total-first); keep(total-last); }
        values.set(fact,[...chosen].sort((a,b)=>a-b));
      }
      parts(x,xs,ys); parts(y,ys,xs);
    }
    return values;
  }
  return keys.map(key=>{
    if(known.has(key)) return [key,[known.get(key)]];
    if(!editions.some(e=>e.type(key))) return [key,[false,true]];
    if(group.has(key)) return [key,plan(group.get(key)).get(key)];
    const [low,high]=rangeOf(key);
    const values=new Set([low,...[...cuts.get(key)].filter(x=>x>=low && x<=high)]);
    return [key,[...values].sort((a,b)=>a-b)];
  });
}

// Charge the full partition before searching for the first difference. A refusal
// applies to the entire operation, even if a previous guarantee was cheap.
export function worlds(axes,budget,callback) {
  let count=1;
  for(const [,values] of axes) {
    count*=values.length;
    if(count>65536) syntax("Comparison budget exceeded: more than 65,536 combinations for one guarantee.");
  }
  budget.used+=count;
  if(budget.used>1000000) syntax("Comparison budget exceeded: more than 1,000,000 combinations across guarantees.");
  const inputs=Object.create(null);
  for(const [key] of axes) inputs[key]=undefined;
  for(let row=0;row<count;row++) {
    let code=row;
    for(let i=axes.length-1;i>=0;i--) {
      const [key,values]=axes[i];
      inputs[key]=values[code%values.length]; code=Math.floor(code/values.length);
    }
    if(callback(inputs)===false) break;
  }
}

export function validObservation(fact, binding, value) {
  if (!binding.unit) return typeof value === "boolean";
  if (!Number.isSafeInteger(value)) return false;
  const [low,high]=quantityRange(fact,binding);
  return value >= low && value <= high;
}
