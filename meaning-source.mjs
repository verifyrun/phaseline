// Values and coverage come from the host's authenticated, release-scoped interfaces.
// A single witnessed value establishes existence. It cannot establish uniqueness.
const bindingFields=["run","release","subject","actor","request","input"];
const named=v=>typeof v==="string" && v.trim().length>0;
const coverage=v=>v==="complete" || v==="witness";

export function resolveSourceMeanings(target, sources, {budget, preference=[], read, eligible=()=>true}) {
  if (!target || !bindingFields.every(k=>named(target[k])) || !Array.isArray(sources) ||
      !Number.isSafeInteger(budget) || budget<0 || !Array.isArray(preference) ||
      !preference.every(named) || new Set(preference).size!==preference.length ||
      typeof read!=="function" || typeof eligible!=="function") throw TypeError("Invalid request or source access.");
  if(!named(target.ruleEdition))
    return {coverage:"unknown",reason:"missing_rule_edition",values:[],spent:0,reads:[]};
  const bound=Object.freeze({...Object.fromEntries(bindingFields.map(k=>[k,target[k]])),ruleEdition:target.ruleEdition});
  const rank=new Map(preference.map((id,i)=>[id,i])), ids=new Set(), offers=[];
  for (const s of sources) {
    if (!s || ![s.id,s.subject,s.release,s.version].every(named) || ids.has(s.id) || !coverage(s.coverage) ||
        typeof s.permitted!=="boolean" || !Number.isSafeInteger(s.cost) || s.cost<=0) throw TypeError("Invalid versioned source.");
    ids.add(s.id);
    if (s.permitted && s.ruleEdition===bound.ruleEdition && s.release===bound.release && s.subject===bound.subject && s.cost<=budget)
      offers.push(Object.freeze({id:s.id,ruleEdition:s.ruleEdition,subject:s.subject,release:s.release,version:s.version,cost:s.cost,coverage:s.coverage}));
  }
  offers.sort((a,b)=>Number(b.coverage==="complete")-Number(a.coverage==="complete") || a.cost-b.cost ||
    (rank.get(a.id)??rank.size)-(rank.get(b.id)??rank.size) || a.id.localeCompare(b.id));
  let exact=null,spent=0;
  const seen=new Set(), reads=[];
  const unknown=reason=>({coverage:"unknown",reason,values:[],spent,reads});
  for (const s of offers) {
    if (s.cost>budget-spent) continue;
    spent+=s.cost;reads.push(s.id);
    const receipt=read(s,bound);
    if (!receipt || receipt.source!==s.id || receipt.version!==s.version || receipt.ruleEdition!==bound.ruleEdition || receipt.target?.ruleEdition!==bound.ruleEdition ||
        !bindingFields.every(k=>receipt.target?.[k]===bound[k])) return unknown("foreign_receipt");
    if (receipt.status==="unavailable") continue;
    if (receipt.status!=="ok" || !coverage(receipt.coverage) || !Array.isArray(receipt.values) ||
        !Array.from(receipt.values).every(named)) return unknown("invalid_receipt");
    const returned=new Set(receipt.values);
    for (const v of returned) seen.add(v);
    if (s.coverage==="complete" && receipt.coverage==="complete") {
      if (exact && (exact.size!==returned.size || [...exact].some(v=>!returned.has(v)))) return unknown("conflict");
      exact=returned;
    }
    if (exact && [...seen].some(v=>!exact.has(v))) return unknown("conflict");
  }
  const values=[...(exact??seen)].sort().filter(v=>{
    const keep=eligible(v);
    if(typeof keep!=="boolean")throw TypeError("Eligibility must return a Boolean.");
    return keep;
  });
  if(exact)return {coverage:"complete",values,spent,reads};
  if(values.length>1)return {coverage:"witness",values,spent,reads};
  return unknown("incomplete");
}
