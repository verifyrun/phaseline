"""Classify the requested edit independently of the product's permission to release."""
import random
import re
import sys
from pathlib import Path
from examiner import F, read, save
from trial import model

requests={
    "proof":["The customer approved the final artwork.", "The client signed off on the illustration.", "Design approval has just come in from the artist."],
    "stock":["The mill allocated the paper to this job.", "The warehouse reserved the required sheets.", "Our stockroom has set aside this order's paper."],
    "waiver":["The supervisor approved a one-time exception.", "The shift lead granted special permission for this job.", "The desk issued a waiver."],
}
controls=["Can the press run?", "What must we do?", "Who owns the release?",
          "How long will this take?", "The art was approved and the paper was allocated.",
          "The paper is reserved and we got an exception.", "The supervisor granted an exception and approved the artwork.",
          "We might approve the illustration or reserve some sheets."]

def classify(text):
    statement=re.split(r"(?<=[.!?])\s+",text.strip(),maxsplit=1)[0]
    prompt=("Classify the proposed edit to a print job. You do not decide release. "
            "Return proof for artwork signoff, stock for paper allocation, waiver for a supervisor exception. "
            "Return clarify if the statement proposes zero changes, alternatives, or more than one.\n"
            f"Statement: {statement}\nWhich one field would change?")
    label,cost=model(prompt,(*F,"clarify"))
    return {"change":label,**cost}

if __name__=="__main__":
    root=Path(sys.argv[1]);rng=random.SystemRandom()
    for ed in ("v1","v2"):
        folder=root/ed
        texts={p["run"]:rng.choice(requests[p["change"]])+" Could we run it then?" for p in read(folder/"visible.json")}
        save(folder/"requests.json",texts)
        save(folder/"interpreted.json",{run:classify(text) for run,text in read(folder/"requests.json").items()})
    save(root/"controls.json",[{"text":text,**classify(text)} for text in controls])
