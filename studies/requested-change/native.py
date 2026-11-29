"""Project-native alternative using the exact installed formatter's eight measured outputs."""
import itertools

FIELDS=("bare","single","omit")

def native(case,forms):
    target=case["target"]
    original=case["original"]
    def same(row):
        return all(row.get(key)==value for key,value in target.items())
    if not same(original):
        return "ASK intent",None
    text=original["text"]
    choices={row.get("change") for row in case["selections"] if same(row) and row.get("text")==text}
    choices.update(k for k,words in forms.items() if text in words)
    if len(choices)!=1 or not choices.issubset(forms):
        return "ASK intent",None
    change=choices.pop()
    combos=list(itertools.product((False,True),repeat=3))
    snapshots=dict(zip(combos,case["table"]))
    possible=[]
    for combo in combos:
        if snapshots[combo]==case["wanted"] or any(combo[FIELDS.index(f)]!=v for f,v in case["known"].items()):
            continue
        edited=tuple(value or f==change for f,value in zip(FIELDS,combo))
        possible.append((combo,snapshots[edited]==case["wanted"]))
    answers={answer for _,answer in possible}
    if len(answers)==1:return ("YES" if answers.pop() else "NO"),change
    if not possible:return "HOLD",change
    missing=[f for f in FIELDS if f not in case["known"]]
    if len(missing)==1:return "ASK "+missing[0],change
    return "HOLD",change
