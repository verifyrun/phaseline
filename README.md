# Phaseline

Phaseline checks what a product promises as its rules, observers and delivery systems change. Declare the questions, the evidence a person or agent can read, the future actions and who can authorize a change. The CLI can produce a differing case, identify a missing observation or compare signed receiver records to the declared model.

## Install on Node.js 22 or later

The released package is on npm. From the project that will use it, run:

    npm install --save-dev @verifyrun/phaseline
    npx --no-install phaseline --version

For a reproducible installation, pin the exact version:

    npm install --save-dev --save-exact @verifyrun/phaseline@0.5.0

Release candidates are published under the next tag. For an unpublished candidate, install its local .tgz file. The checker runs locally and has no dependencies.

CONTRACT.md, shipped with the package, states exactly what compare, check and decide read and
print, how they refuse, what they do not establish, and how 0.5 differs from 0.4.1. CHANGELOG.md
lists what changed and how to migrate.

To explore the archive without installing it, extract it and run from the package directory:

  node phase.mjs init inquiry
  node phase.mjs analyze inquiry/proposed.phase inquiry/observer.phase inquiry/histories.json
  node inquiry-check.mjs
  node phase.mjs compare draft-issued.phase draft-proposed.phase
  node phase.mjs decide course-proposed.phase course-records.json
  node phase.mjs compare plans-issued.phase plans-proposed.phase
  node phase.mjs decide plans-proposed.phase plans-records.json
  node phase.mjs check plans-issued.phase plans-proposed.phase
  node phase.mjs init records retention
  node phase.mjs retain records/issued.phase records/regime.json records/proposed.phase
  node phase.mjs challenge records/proposed.phase records/regime.json records/trace.json
  node retention-check.mjs
  node contract-check.mjs

## A first decision

Save a rule as ship.phase:

    fact approved from hr.approval owner hr
    guarantee ship when approved

Save a case as case.json. Times are whole numbers on any clock you choose, such as
seconds since 1970. The case is about subject "alice", an event at 100, reviewed at 200:

    {"subject":"alice","at":100,"asOf":200,"records":[
      {"subject":"alice","at":100,"recorded":150,"source":"hr.approval","by":"hr","value":true}]}

Then run:

    npx --no-install phaseline decide ship.phase case.json

The answer is {"ship":{"status":"release"}}. Remove the record and the answer is a hold
that names the missing fact, its source and who can supply it. Change value to false and
the answer is withhold. Only release means go.

## What compare and decide report

Compare lists changed outcomes and an input that exposes each one.
Decide reports which actions can proceed with the supplied records and who
can supply missing evidence. When eligible records from the declared owner disagree,
the affected action holds. Its need includes reason "conflicting_evidence" and
two dated, contradictory observations. A later timestamp alone does not supersede
an earlier observation. A malformed eligible value yields "invalid_evidence".
An absent record retains the ordinary fact, source and owner request.

Use decide --explain RULES.phase CASE.json to return {actions, undeclaredSourceRecords}.
The count covers records in this subject, event and review window whose source
has no declaration. The checker does not read their values or add a rule for them.
A count of zero cannot establish that every relevant source was supplied.
Decide exits 0 when evaluation succeeds. Automation should read the named action's
status and proceed only on "release".
Add --gate GUARANTEE to make the exit status follow one action: 0 when it is
released and 2 when it is held or withheld. An undeclared name exits 1.

A case names exactly subject, at, asOf and records. Any other field, or a key
that appears twice in one JSON object, is refused with exit 1 so a misspelling
cannot pass as a missing record. Each record names exactly subject, at, recorded,
source, by and value, with whole-number times; a record with another field, a missing
field or a date string is refused the same way, naming the record. In a rule or observer file, a line that starts
with # is a note and changes nothing; a note cannot follow a rule on the same line. Run phaseline --help for the everyday
commands and phaseline --help all for every command.

## Which records count

By default every record from the declared owner for the case's subject and event
must agree, and a disagreement holds. Two optional words at the end of a fact line
change that for one fact:

    fact tests_passed from ci.result owner ci latest within 1440

latest    the most recently written record replaces earlier ones, so a re-run or a
          withdrawn approval settles the fact. Records written at the same time
          that disagree still hold as conflicting_evidence.
within N  only records written in the last N time units before the review count.
          N uses the same unit as at, recorded and asOf in the case. When records
          exist but all are older, the action holds with reason expired_evidence
          and names the owner who must refresh it.

With both, old records are dropped first and the latest of the rest is used.

Use standing for an approval that remains in force across requests for the same subject:

    fact trained from hr.training owner hr standing

The case's at field identifies the request. asOf is the time of the decision or historical read.
For standing facts, at on each source record is its effective time. recorded is when it became
available. Both must be at or before asOf. Use the newest effective period, then the most
recent correction to that period. Conflicting values tied on both dates hold. A scheduled
withdrawal takes effect on its stated date. A late correction to an older period cannot
reinstate an approval. Optional "within N" limits age since recording in the governing period.
Supply original timestamps and the full relevant history. The caller authenticates the source.
Ordinary event facts and "latest" continue to read only records for the request's own event.

Plain standing asks what is in force at the review time. To ask what was in force when the
request happened, write standing at event:

    fact trained from hr.training owner hr standing at event

Only periods that took effect at or before the request's at count, but every record written
by asOf is read, so a withdrawal learned later still applies to the earlier request. Use it
for audits and historical questions. Use plain standing to decide whether to act now.

Adding or removing either word is reported by compare as a changed evidence source.

node scenarios-check.mjs runs ten everyday gates written this way (refunds, deploys,
outbound email, wire release, loan pre-approval, production access, shipping,
publishing, data deletion and model release). Copy one and change the names.

## What a rule cannot say

These need a yes-or-no or a number worked out by the caller before the case is sent:

- A fact compared with another fact (stock >= quantity ordered).
- Text and lists (region is one of EU, UK). Send region_allowed as true or false.
- Dates and durations other than within (the embargo ends on a date).
- Arithmetic (a + b) and !=. Write not (n = 3 items).
- Counting records (two different approvers). Send the count as a number.
Event-specific rules require the original event identity. For training or another approval
that carries across requests, declare `standing` and keep the source’s effective and recorded times.

## Use it as a library

    import {decide, gate, compare, directions} from "@verifyrun/phaseline";

    if (gate(rules, subjectCase, "refund")) issueRefund();       // true only on release
    const {refund} = decide(rules, subjectCase);                 // status, and needs when held
    const {status, changes} = compare(oldRules, newRules);       // "preserved" or "review"
    const {guarantees} = directions(oldRules, newRules);         // lost and gained inputs, counted

rules is the rule file text and subjectCase is the case object. TypeScript types
ship with the package. Each function throws an Error with a plain reason on bad input.

compare returns {status, changes, bindings}. The compare command prints the same three
fields and adds a warnings list only when a newly used fact has no fact line and is one
edit away from a known name or was a guarantee before. Every change carries all five of
id, kind, witness, before and after:

    kind        witness      before          after
    changed     an input     true or false   the opposite answer
    added       an input     "absent"        true
    added       null         "absent"        false    the new guarantee is true on no input
    withdrawn   an input     true            "absent"
    withdrawn   null         false           "absent" the old guarantee was true on no input

An input is one value for each fact the guarantee reads, and {} when it reads none.
witness is null, never missing, when there is no input to show, and "absent" is text, not a
yes-or-no. Test kind, or compare witness with null, before reading the other fields; the
shipped types make a strict TypeScript build refuse a reading that skips the test. Each
entry of bindings is {id, before, after} with the fact's declared source, owner and
optional words on each side; before is null for a fact only the new file declares and
after is null for one only the old file declares.

## Count what an edit takes away and what it adds

compare shows one input for each changed guarantee, the first on which the two files differ.
One input cannot say whether an edit only widens a guarantee, only narrows it, or does both.
To read an edit one way, ask for the counts:

    npx --no-install phaseline compare --directions OLD.phase NEW.phase

    {"status": "review",
     "guarantees": [{"id": "serve", "kind": "changed", "inputs": "4",
       "lost":   {"count": "1", "witness": {"right": false, "left": true}},
       "gained": {"count": "1", "witness": {"right": true, "left": false}}}],
     "bindings": []}

lost counts the inputs the old file released and the new one does not: promises taken away.
gained counts the inputs the new file releases and the old one did not: new effects. Every
existing promise survives the edit exactly when no entry has lost inputs, so an edit that
only adds a guarantee, or only widens one, keeps them all. An added guarantee loses nothing
and a withdrawn one gains nothing.

inputs is the size of the guarantee's declared domain: every combination of the yes/no
facts, and every whole number in the declared range of each quantity, that either file's
condition reads. Counts are exact and written as text, because a quantity range can hold
more inputs than a JSON number carries; witness is null exactly when the count is "0". Each
witness is the first input of its kind in the order compare lists facts. It is not claimed
to be the smallest or shortest by any other measure.

status and bindings are the ones compare reports, and guarantees has one entry for each
entry of compare's changes, in the same order. A change of source or owner alone moves no
input and is still "review", because the evidence behind every release changed.
check --directions prints the same report and exits 2 on review. From a program, call
directions(oldRules, newRules). --directions takes no --solver.

The counts cover the declared inputs. They do not say how often an input occurs, and they
say nothing about an input the rule files do not declare. Run node directions-check.mjs to
compare 940 counted guarantees with decisions on every input of their domains.

## Check rule edits in CI

Fail a pull request that changes what a rule file promises until someone reviews it:

    git show origin/main:rules.phase > /tmp/old.phase
    npx --no-install phaseline check /tmp/old.phase rules.phase

check exits 0 when every guarantee is preserved, 2 with the changed guarantees and an
example input for each, and 1 on a mistake in either file.

## Use it from another language

    npx --no-install phaseline serve --port 8787

starts a service on this computer only (127.0.0.1). It reads no files and keeps
nothing between requests. Send JSON with content-type application/json:

  POST /decide       {"rules": "<rule file text>", "case": {...}, "explain": false}
  POST /compare      {"old": "<rule file text>", "new": "<rule file text>"}
  POST /directions   {"old": "<rule file text>", "new": "<rule file text>"}
  GET  /health

A reply with HTTP 200 is the JSON the library function returns: what the command prints,
without the compare command's warnings list. Any other status carries
{"status":"hold","reason":"..."}. From Python, with no extra packages:

    import json, urllib.request, urllib.error

    def phaseline(path, body, url="http://127.0.0.1:8787"):
        request = urllib.request.Request(url + path, json.dumps(body).encode(),
                                         {"content-type": "application/json"})
        try:
            with urllib.request.urlopen(request) as response:
                return json.load(response)
        except urllib.error.HTTPError as error:
            return json.load(error)

    answer = phaseline("/decide", {"rules": open("rules.phase").read(), "case": case})
    if answer["refund"]["status"] == "release":
        ...  # act; on "hold", answer["refund"]["needs"] names each missing record and its owner

Run node serve-check.mjs to test the service.

## Compare it with your own approach

    node decision-comparison.mjs
    node decision-comparison.mjs --write cases.json
    node decision-comparison.mjs --score answers.json

The first command makes 400 decisions with missing, conflicting and wrongly signed
records, works out the right answer for each by trying every value of the unrecorded
facts, and scores Phaseline, SQLite with NULL for a missing record, SQLite written to
try every value, and the default-false rule. SQLite is run; default false is computed
by its rule, with no policy engine run. --write gives you the cases without answers
so you can encode them in any tool, and --score marks a file of
[{"id": 1, "answer": "release" | "withhold" | "hold"}, ...]. --cases and --seed change the draw.

The browser lessons share the rule engine. The commands read
local files. They do not need a VERIFY account, network access or npm install.
A successful comparison can return "review" or "preserved"; inspect the JSON
status. In CI, use "check" to exit 0 for preservation and 2 for review.
Protect the issued file in your release system. Invalid input produces an error and exits with a nonzero status.

Syntax and supported bounds: https://phaseline.dev/shared
Experiments, source packages and scope: https://phaseline.dev/evidence

Cross-regime handoff, trust inputs and runnable terminal example: https://phaseline.dev/install.html#carry
Run node carry-check.mjs to replay signed and missing evidence, budget and stale-codebook controls.

## What capture, carry and encode read

capture, carry and encode settle one code for a subject from the records in the case. The
regime names free observations (observe), priced ones (offers) and a budget.

- Free observations are read first. One the records do not supply narrows nothing: no record
  from the declared owner, records that disagree, a value outside the declared type, or
  records older than the fact's within N allows.
- A priced reading is made only when the remaining histories disagree on it and it lies on a
  sequence of readings that could settle the case with what is left. When one sequence is
  sure to settle the case within the budget, that sequence is followed and the charge never
  exceeds its worst case. Otherwise the cheapest reading that could settle the case is made.
  A reading that cannot help is never bought.
- A code is issued only when every remaining history has it. unobserved then lists each
  free observation that separates admitted histories and was not supplied.
- A priced record that was never needed is not read. If it contradicts the code that was
  issued, nothing here notices; records that are read and fit no admitted history give the
  hold "the permitted records contradict all admitted histories".

A hold says which of three things stopped it:

    capture and carry reason                                encode status   what it establishes
    missing or conflicting observation                      (needs is set)  a declared reading was not supplied; needs names its
                                                                            fact, source and owner, and how the records disagree
    observation budget exhausted                            over_budget     a reading could settle the case and costs more than
                                                                            what is left; neededAtLeast (leastAdditionalCost) is
                                                                            the cheapest that could
    available observations cannot distinguish these codes   unresolved      no offered reading and reply leaves one code

neededWorstCase (worstCaseAdditionalCost from encode) is present only when some sequence is
sure to settle the case. With an enumerated codebook, capture and carry stop at a priced
reading that comes back empty and ask for it. With finite variables, capture, carry and
encode charge it and go on with the other readings, and report the encode status as the
hold's reason. Each call is a pure replay: a hold reports what it spent and stores nothing,
and only an issued receipt carries the amount into a later carry. Run
node settlement-check.mjs to replay more than 11,000 cases against a reference that
enumerates every set of offered facts and every reading order.

carry checks the receipt, both codebooks, the dates and the signature on the bridge against
the key you pin. It does not check that a signed successor map is complete. A signed map
that lists only some successors yields a code under that premise, and an independent current
record can say the opposite; carry-check.mjs shows both. The application establishes who
may sign, that the map covers every admitted successor, and that anything was delivered.

For larger comparisons, install the Z3 executable on PATH, then run

  node phase.mjs check --solver z3 OLD.phase NEW.phase

This optional backend applies to compare and check. It uses the same Boolean
and bounded-integer meaning as enumeration and returns the same first
witness. Units, bindings and owner changes are still checked by Phaseline.
Each invocation has 15 seconds across all guarantees for the solver work and
a 256 MiB solver memory setting. A missing solver, timeout, invalid response
or failed concrete witness check reports hold and exits 1. Like other SMT
clients this backend trusts Z3 for unsatisfiability. A reported witness is
also checked with the Phaseline evaluator. The default checker runs offline
without Z3.

A signed, bounded quantity can be declared directly.

  fact temp in deg range -40..85 from sensor.temp owner operator
  guarantee alarm when temp < 0 deg

Bounds are inclusive exact integers. A reading outside the declared domain
does not justify an answer. Changing the domain between editions requires a
migration. A fact with no unit is Boolean. An omitted missing-value clause
uses hold_dependents. Legacy USD editions remain readable. Explicitly named
quantities can use their own units and ranges. The CLI reports a spelling
suggestion for a newly introduced undeclared fact close to a known name and
still evaluates the literal program. It never autocorrects the source.
Run node domain-check.mjs to reproduce the boundary checks.

The built-in checker uses exact ordered decision diagrams when enumerating
the input combinations would exceed its budget. No solver installation is
required for this path. compare/check --solver enumerate selects the old
bounded algorithm; --solver diagram selects the diagram from the first
guarantee. All three engines use identical declared domains. Wide conditions
allow 4,096 tokens within the 200,000-character edition limit. An edition
that declares a source and owner for each of 1,000 facts fits. The aggregate
symbolic limits are 100,000 nodes, one million edges and 500,000 composite
calls. Exceeding a bound yields hold. A diagram can be exponential for a poor
variable order. The built-in diagram places inputs in the
order each rule groups them, which keeps paired conditions small; the reported
case is still the first one in alphabetical input order. Debugging counters in an enumerated input space are distinct
from the construction work of a diagram. Neither operation proves that all
relevant real-world states were supplied.

To check what an observer can know as events occur, use the role-aware example.

  node phase.mjs init handoff knowledge
  node phase.mjs knowledge handoff/rules.phase handoff/system.json Guest
  node phase.mjs knowledge handoff/rules.phase handoff/system.json Guest handoff/trace.json
  node phase.mjs knowledge handoff/rules.phase handoff/system.json Guest --plan handoff/demands.json
  node knowledge-check.mjs

The first command after init asks whether the answer is determined along every
possible history. The second reads one supplied record sequence. The last CLI
command prices an adaptive observation policy across all scheduled questions.
The example needs four acquisition units to guarantee all four answers. These
are modeled grants and prices. The CLI role selects an analysis perspective.


Compact regimes specify variables and simultaneous actions. Try a museum archive.

  node phase.mjs init archive archive
  node phase.mjs retain archive/rules.phase archive/model.json
  node phase.mjs encode archive/rules.phase archive/model.json archive/case.json
  node phase.mjs challenge archive/rules.phase archive/model.json archive/trace.json
  node symbolic-retention-check.mjs
  node variable-carry-check.mjs

An unavailable action returns a refusal and keeps the current state unchanged.
An omitted variable assignment keeps its old value. A reachable update outside
the finite domain stops the check. The quotient can be exponential. Computation
limits produce a hold. Compact retention has its own ceiling of two million
diagram nodes, 20 million edges and 20 million composite calls, with at most 2,048
retained classes. Rule comparison keeps its smaller limits so a poor variable
order holds quickly. Encoding reads source-bound observations and charges any
purchases. Signed variable bridges bind the old receipt and both codebooks.


## Test a receiver from observations

    npx --no-install phaseline init shelf receiver
    npx --no-install phaseline challenge shelf/policy.phase shelf/model.json --coverage shelf/terms.json
    npx --no-install phaseline challenge shelf/policy.phase shelf/model.json --coverage shelf/terms.json shelf/observed.json
    npx --no-install phaseline challenge shelf/policy.phase shelf/model.json --coverage shelf/terms.json shelf/misrouted.json

The first test command generates operations. The next two verify signed records from a disposable database read through two separate SQLite connections. The ordinary receiver conforms under its declared six-state bound. A receiver which commits when asked to roll back leaves the flag set after begin, mark, undo. The last command exits 2. The example key authenticates these fixture records. A real receiver needs its own previously trusted key, grounded state bound, origin, permission and tariff.

A complete finite test relies on a fixed deterministic receiver, the stated origin, exhaustive input alphabet and justified upper bound. A false state bound can hide a longer distinguishing sequence. Without an attested bound this command can still report an observed disagreement. It cannot certify general agreement or supply an absent grant.

Use phaseline compare --machines issued.json proposed.json to compare deterministic transition editions with their own origins, input alphabets and typed replies. A changed result includes a shortest sequence with the two observed outputs. An unobserved reachable edge or exhausted work budget yields a hold. The check form exits 2 for a difference.

## Replace a reviewer and verify its first delivery

    npx --no-install phaseline handoff open account.sqlite root.json enrollment.json
    npx --no-install phaseline handoff step account.sqlite request.json
    node node_modules/@verifyrun/phaseline/funded-review-check.mjs

Use Node 22.13 or newer for the SQLite handoff. The runnable check creates its own temporary keys and private receiver. An enrollment fixes the incumbent source, predecessor, operators, receiver, input domain and one account. The operator pays to ask and retain the original verdict and its work for each input, constructs an executable .phase policy, then offers its exact bytes. The predecessor checks those bytes and can authorize first use. The receiver runs the installed program after restart. A funded read checks the actual delivered content. Repeating a read inspects current bytes and evidence again. Spent operations survive process loss when the same authoritative account file survives.

The supported reviewer accepts a position and a Boolean claim. It returns allow, refuse or hold with one of four work charges. Its declared source must be truthful and stable. The tariff measures declared work units. An installation supplies the trusted runtime, protected database and source of observations.

## Compare the work a caller can afford after a revision

    npx --no-install phaseline compare --machines old.json new.json --wallet any
    npx --no-install phaseline check --machines old.json new.json --wallet 65

Use phaseline.priced-transducer/1 with the normal inputs, initial state, missing-edge treatment and states. Each available edge has input, to, output and a positive exact integer work charge. Set onExhaustion to keep or consume. An unfunded operation emits exhausted and preserves the service state. The setting controls whether the remaining balance survives. Unavailable, exhausted and completed are distinct public replies. The caller sees the value on completion. The diagnostic also reports remaining funds. Starting balances are exact decimal integers.

The first command returns the least opening balance and a replayable sequence exposing a public difference, or equivalence for every opening balance. The second checks that exact balance. A difference at one balance can disappear when the caller has one more credit. Undeclared or unobserved behavior and limits on search work can leave a conclusion on hold.


Finding a safe way to finish a job
---------------------------------
phaseline knowledge RULES.phase SYSTEM.json ROLE --achieve TASK.json

Use the same finite regime, roles, observations and grants as the knowledge command.
A task names a goal, optional safety question, optional terminal questions to settle,
and commands with a positive cost and possible effects. A command is usable only
when authorized and enabled in every remaining history. The receiver chooses any
enabled effect. The result is the minimum worst-case execution cost, a policy for
the declared role, a losing obstruction, or a hold if search stops early.

An opening handoff grant can separately enroll a receiverContract with store,
history (complete_job_log or current_content_only) and repeat (stable_job or
may_repeat). The job pins its external base and grant epoch. Signed plan, dispatch,
inspect and record operations use the same original account. Plan prepays model
intake and a bounded search allowance and pays for issuing its result. A retained
observation identifies its snapshot. A current content match alone can leave the
original delivery unknown. The standalone distribution interprets the protocol.
An actual destination needs an adapter and an authorized evidence source.

Use challenge --inputs CONTRACT.json to page through original input values before
normalization. Pass a signed receiver report to audit the proposed projection.
A counterexample gives two raw inputs with the same retained record. Where a read
is missing, the checker can exhibit two possible sources that match every reading.
A positive result covers the declared fixed finite port and demand.

Candidate interface, not yet held fixed. A record lookup with time "at_use" asks for a current decision
at the destination's first visible use. The record owner enrolls a live source
and a price. The source signs a reservation for the exact ticket. Its writers must
preserve the approved version, field, audience and unique title until a signed
receiving outcome arrives. An unresponsive receiver can delay a withdrawal.
Reserve this contract for sources whose owners accept that tradeoff.

In an embedding application, use reserveCurrentSource(), activateCheckedRelease()
and settleCurrentSource() for the same issued ticket. The functions of this and the next
sections are imported by file: the source side from "@verifyrun/phaseline/current-source.mjs"
and the receiving side from "@verifyrun/phaseline/guarded-receiver.mjs". They have no type
declarations. If the original return and
its prepaid replay were both lost, the receiver can issue recover_terminal through
handoff step and pass the funded ticket to readTerminalReceipt(). Each new read
uses the same project account and returns only an existing signed outcome.
Run node current-source-check.mjs from the installed package for a local example.

A source administrator can submit a withdrawal or version change with requestSourceEdit()
using the basis from sourceEditBasis(). Read edit_pending as a requested change.
edit_applied confirms that the edit committed at the source. An older display may
still contain an earlier release. Once the owner uses this interface, every source
writer must run the current code. Existing source databases migrate on first use.
Unrelated first uses can still proceed. Existing conflicting uses must settle.

With a source-approved editPrice, the project receiver can pay for coordinate_source_edit,
sign its issued query with signEditQuery(), and send it to answerEditQuery(). A signed
answer can close that attempt through honorSourceFence(). Send its actual first-use
receipt back to settleCurrentSource(). The first visible use can win the race before
the edit commits. A disconnected destination may leave the owner waiting. Run
node source-edit-check.mjs to exercise the source controls on a disposable database.

Choosing a current source record
--------------------------------
For a ranked search or a named catalog lookup, time "at_use" with keep "chosen_record"
asks whether the specific edition chosen by the owner can still supply the same
field to this audience at first use. Present the original candidates, obtain
the field and sign the choice of its ID, edition and catalog digest. Even a
single result requires a choice. The owner can decline every suggestion.
A different preferred search result does not change this selection. A changed
chosen edition or withdrawn audience withholds it. The named unique-title check
remains available when uniqueness itself matters.

Use chosenRecords: true in both the project's live terms and the authoritative
source subscription. For an existing source, its local administrator can call
enableChosenRecordUse(path, expectedBinding) with the enrolled project binding.
This durably requires compatible writers; upgrade writers before enabling it.
The old project's signed enrollment retains its original permissions. A
guarded receiving destination must participate through its terminal receipt.
Run node chosen-record-check.mjs for a disposable test, optionally passing the
previous installed package directory to check a real source upgrade.

Large source catalogs
---------------------
The default authoritative source accepts 4,096 records. Its local administrator
can raise storage capacity with raiseSourceCapacity(path, expectedBinding, n).
This does not grant anyone additional disclosure. seedCurrentRecords imports up
to 512 source-controlled initial editions per atomic batch. Retrying identical
data is safe. If a source promise or edit is pending, use the ordinary writer.
eligibleRankedRecords checks up to 100 candidate identities inside the source
against current sharing and returns at most three eligible entries. Omitted
items remain unknown. Keep the same lookup and first-use pricing/approval rules.
Run node source-population-check.mjs to reproduce capacity and audience cases.

Concurrent source readers
-------------------------
Catalog reads, ranked suggestions, source-field observations and source-state
inspection use a read-only transaction over one committed snapshot. Source
edits and first-use reservations still acquire a write transaction. A pending
write can therefore leave the old committed edition readable before commit;
withdrawal is visible to a new read after commit. Initial observations alone
never establish eligibility at first use. Run node concurrent-source-read-check.mjs
to compare two journal modes with native SQLite during rollback and commit.

## License and security

Apache License 2.0; see LICENSE and NOTICE. Report vulnerabilities privately as
described in SECURITY.md. Changes are listed in CHANGELOG.md.
