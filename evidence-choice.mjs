import {readEdition, evaluate, validObservation} from "./contract-language.mjs";
import {analyze} from "./inquiry.mjs";
import {groupBy, observationPlanner} from "./observation-plan.mjs";

// Select one step. Only the host can read an authorized record or contact its owner.
export function nextEvidence(source, question, model, {fields, known={}, unavailable=[], budget}) {
  const edition = readEdition(source);
  if (!edition.rules.has(question) || !Array.isArray(fields) || fields.length > 12 ||
      new Set(fields).size !== fields.length || !fields.every(f => edition.bindings.has(f)) ||
      !known || typeof known !== "object" || Array.isArray(known) || !Array.isArray(unavailable) ||
      !unavailable.every(f => fields.includes(f) && !Object.hasOwn(known,f)) ||
      !Number.isSafeInteger(budget) || budget < 0) throw TypeError("Invalid inquiry or evidence access.");
  const observed = Object.entries(known);
  for (const [f,v] of observed) {
    if (!fields.includes(f) || !validObservation(f,edition.bindings.get(f),v)) throw TypeError("Invalid observation: "+f);
  }
  const remaining = fields.filter(f => !Object.hasOwn(known,f));
  const observer = ["question "+question, "observe "+(observed.map(([f])=>f).join(",") || "none"),
    ...remaining.map(f=>"offer "+f+" cost 1"), "budget "+remaining.length].join("\n");
  const cell = analyze(source,observer,model).cells.find(c => observed.every(([f,v])=>c.observations[f]===v));
  if (!cell) return {status:"hold",reason:"outside_model"};
  if (cell.status === "determined") return {status:"decided",answer:cell.answer};
  const step=(status,fact)=>({status,fact,source:edition.bindings.get(fact).source,owner:edition.bindings.get(fact).owner});
  const read=fact=>budget ? step("read",fact) : {status:"hold",reason:"budget"};
  if (!unavailable.length && cell.status==="inquiry_available") return read(cell.firstObservation.fact);

  // Learn the most the local sources can establish, including which human question remains.
  const local=remaining.filter(f=>!unavailable.includes(f));
  const ids=new Set(cell.histories);
  const rows=model.histories.filter(h=>ids.has(h.id)).map((h,index)=>({index,facts:h.facts,answer:evaluate(edition,question,h.facts)}));
  const afterReads=observationPlanner(unavailable.map(f=>[f,1]));
  const classes=groupBy(rows,r=>JSON.stringify(local.map(f=>r.facts[f])));
  for (const group of classes.values()) {
    const plan=afterReads.plan(group);
    const result=plan.cost===0 ? group[0].answer : plan.fact;
    for (const row of group) row.answer=result;
  }
  const plan=observationPlanner(local.map(f=>[f,1])).plan(rows);
  if (plan.cost) return read(plan.fact);
  const result=rows[0].answer;
  if (typeof result==="boolean") return {status:"decided",answer:result};
  return result ? step("ask",result) : {status:"hold",reason:"indistinguishable"};
}
