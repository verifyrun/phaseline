// The registered vocabulary is finite. Match entire phrases, keeping polarity, targets and qualifiers.
const catalogs=new WeakMap();
const tokens=(text,ignoreCase)=>(ignoreCase?text.toLowerCase():text).trim().split(/\s+/u);

export function compileRequestForms(edits,{ignoreCase=false}={}) {
  if (!edits || typeof edits!=="object" || Array.isArray(edits) || typeof ignoreCase!=="boolean")
    throw TypeError("Supply edit IDs and their complete registered request forms.");
  const ids=new Set(Object.keys(edits));
  const literalKey=text=>ignoreCase?text.toLowerCase():text;
  const literals=new Map(),expressions=[];
  for (const [id,forms] of Object.entries(edits)) {
    if (!id.trim() || !Array.isArray(forms)) throw TypeError("Supply an edit ID and its registered requests.");
    for (const form of forms) {
      if (typeof form==="string") {
        if (!form.trim() || literals.has(literalKey(form))) throw TypeError("Each exact registered request must identify one edit.");
        literals.set(literalKey(form),id); continue;
      }
      if (!form || !Array.isArray(form.words) || !form.words.length || form.words.length>64 ||
          !form.words.every(group=>Array.isArray(group) && group.length && group.length<=512 &&
            group.every(alt=>typeof alt==="string" && alt.length<=4096)) ||
          form.words.every(group=>group.some(alt=>!alt.trim())))
        throw TypeError("A form needs bounded ordered groups of literal alternatives and a required word.");
      const groups=form.words.map(group=>group.map(alt=>alt.trim()?tokens(alt,ignoreCase):[]));
      expressions.push({id,groups});
    }
  }
  function match(text) {
    const literal=literals.get(literalKey(text)), choices=new Set(literal===undefined?[]:[literal]);
    if (expressions.length && text.length<=4096) {
      const input=tokens(text,ignoreCase);
      for (const {id,groups} of expressions) {
        if (choices.has(id)) continue;
        let offsets=new Set([0]);
        for (const group of groups) {
          const next=new Set();
          for (const i of offsets) for (const alternative of group) {
            if (alternative.every((word,j)=>input[i+j]===word)) next.add(i+alternative.length);
          }
          offsets=next;
          if (!offsets.size) break;
        }
        if (offsets.has(input.length)) choices.add(id);
      }
    }
    return {literal,choices};
  }
  const handle=Object.freeze({});
  catalogs.set(handle,{ids,match});
  return handle;
}

function registeredCatalog(edits) {
  return catalogs.get(edits) ?? catalogs.get(compileRequestForms(edits));
}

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
  if (!choices.size && forms.choices.size>1) return {...ask("ambiguous_text"),candidates:[...forms.choices].sort()};
  const change=choices.size ? selected : forms.choices.values().next().value;
  if (change===undefined) return ask("unconfirmed_edit");
  return {status:"bound",change,basis:choices.size?"operator_selection":forms.literal===change?"registered_text":"registered_expression",result:decide(change)};
}
