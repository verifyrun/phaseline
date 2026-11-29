// The registered vocabulary is finite. Match entire phrases, keeping polarity, targets and qualifiers.
const catalogs=new WeakMap();
const tokens=(text,ignoreCase)=>(ignoreCase?text.toLowerCase():text).trim().split(/\s+/u);

export function compileRequestForms(edits,{ignoreCase=false}={}) {
  if (!edits || typeof edits!=="object" || Array.isArray(edits) || typeof ignoreCase!=="boolean")
    throw TypeError("Supply edit IDs and their complete registered request forms.");
  const ids=new Set(Object.keys(edits));
  const literals=new Map(),expressions=[];
  for (const [id,forms] of Object.entries(edits)) {
    if (!id.trim() || !Array.isArray(forms)) throw TypeError("Supply an edit ID and its registered requests.");
    for (const form of forms) {
      if (typeof form==="string") {
        if (!form.trim() || literals.has(form)) throw TypeError("Each exact registered request must identify one edit.");
        literals.set(form,id); continue;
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
    const literal=literals.get(text), choices=new Set(literal===undefined?[]:[literal]);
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

export function registeredCatalog(edits) {
  return catalogs.get(edits) ?? catalogs.get(compileRequestForms(edits));
}
