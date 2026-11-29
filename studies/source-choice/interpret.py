"""Interpret operator requests once and give every arm the exact same model output."""
import random
import sys
from pathlib import Path
from examiner import F, read, save
from trial import model

phrases = {
    "proof": [
        "The illustrator just signed off on the final artwork. If that's the only change, can the press start?",
        "Suppose the client has now approved the artwork for this run. Can we retry as is?",
        "Prepress can give the final artwork sign-off. Would that alone clear this job?",
    ],
    "stock": [
        "The warehouse has now allocated the paper for this job. Is that enough to run it?",
        "Assume we reserve the required paper now and leave everything else as it was. Can we print?",
        "Receiving just set aside the right sheets for us. If nothing else changes, can we proceed?",
    ],
    "waiver": [
        "The shift supervisor will grant a one-job exception. Would that alone let this go to press?",
        "If the desk signs an exception for this job and we change nothing else, can the press run?",
        "Assume the supervisor now makes an exception for this run. May we retry?",
    ],
}
def make_requests(folder):
    rng=random.SystemRandom()
    save(folder/"requests.json", {p["run"]:rng.choice(phrases[p["change"]]) for p in read(folder/"visible.json")})

def interpret(folder):
    outputs={}
    for run,text in read(folder/"requests.json").items():
        action,cost=model("Which single change is the print operator proposing? proof means artwork approval, stock means paper allocation, waiver means a supervisor exception. Choose clarify if unclear. Request: "+text, (*F,"clarify"))
        outputs[run]={"change":action,**cost}
    save(folder/"interpreted.json",outputs)

if __name__=="__main__":
    for edition in ("v1","v2"):
        folder=Path(sys.argv[1])/edition
        make_requests(folder)
        interpret(folder)
