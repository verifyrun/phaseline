import {registeredCatalog} from "./request-forms.mjs";
// The host authenticates both readers. A model's interpretation cannot select a dispatch target.
export function withRequestedChange(target, edits, {readRequest, readSelections, decide}) {
  const keys=["run","release","subject","request","actor"];
  if (!target || !keys.every(k=>typeof target[k]==="string" && target[k].trim()) ||
      !edits || typeof edits!=="object" || Array.isArray(edits) ||
      ![readRequest,readSelections,decide].every(f=>typeof f==="function"))
    throw TypeError("Supply the original request identity, edition-specific edits, trusted readers and decision callback.");
  const catalog=registeredCatalog(edits);
  const identity=Object.fromEntries(keys.map(k=>[k,target[k]]));
  const matches=row=>row && keys.every(k=>row[k]===identity[k]);
  const ask=reason=>({status:"ask",field:"requested_change",reason});
  const request=readRequest({...identity});
  if (!matches(request) || typeof request.text!=="string" || !request.text.trim()) return ask("missing_original");
  const text=request.text;
  const forms=catalog.match(text);
  const rows=readSelections({...identity,text});
  if (!Array.isArray(rows)) throw TypeError("Supply the current authenticated operator selections.");
  const choices=new Set(rows.filter(row=>matches(row) && row.text===text).map(row=>row.change));
  if (choices.size>1) return ask("conflicting_selection");
  const [selected]=choices;
  if (choices.size && (!catalog.ids.has(selected) || (forms.choices.size && !forms.choices.has(selected))))
    return ask("conflicting_selection");
  if (!choices.size && forms.choices.size>1) return ask("ambiguous_text");
  const change=choices.size ? selected : forms.choices.values().next().value;
  if (change===undefined) return ask("unconfirmed_edit");
  return {status:"bound",change,basis:choices.size?"operator_selection":forms.literal===change?"registered_text":"registered_expression",result:decide(change)};
}
