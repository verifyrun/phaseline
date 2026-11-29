// The host authenticates both readers. A model's interpretation cannot select a dispatch target.
export function withRequestedChange(target, edits, {readRequest, readSelections, decide}) {
  const keys=["run","release","subject","request","actor"];
  if (!target || !keys.every(k=>typeof target[k]==="string" && target[k].trim()) ||
      !edits || typeof edits!=="object" || Array.isArray(edits) ||
      ![readRequest,readSelections,decide].every(f=>typeof f==="function"))
    throw TypeError("Supply the original request identity, edition-specific edits, trusted readers and decision callback.");
  const phrases=new Map();
  const ids=new Set(Object.keys(edits));
  for (const [id,forms] of Object.entries(edits)) {
    if (!id.trim() || !Array.isArray(forms)) throw TypeError("Supply an edit ID and full request forms.");
    for (const text of forms) {
      if (typeof text!=="string" || !text.trim() || phrases.has(text))
        throw TypeError("Each registered full request must identify one edit.");
      phrases.set(text,id);
    }
  }
  const identity=Object.fromEntries(keys.map(k=>[k,target[k]]));
  const matches=row=>row && keys.every(k=>row[k]===identity[k]);
  const ask=reason=>({status:"ask",field:"requested_change",reason});
  const request=readRequest({...identity});
  if (!matches(request) || typeof request.text!=="string" || !request.text.trim()) return ask("missing_original");
  const text=request.text;
  const form=phrases.get(text);
  const rows=readSelections({...identity,text});
  if (!Array.isArray(rows)) throw TypeError("Supply the current authenticated operator selections.");
  const choices=new Set(rows.filter(row=>matches(row) && row.text===text).map(row=>row.change));
  if (choices.size>1) return ask("conflicting_selection");
  const [selected]=choices;
  if (choices.size && (!ids.has(selected) || (form!==undefined && selected!==form)))
    return ask("conflicting_selection");
  const change=choices.size ? selected : form;
  if (change===undefined) return ask("unconfirmed_edit");
  return {status:"bound",change,basis:choices.size?"operator_selection":"registered_text",result:decide(change)};
}
