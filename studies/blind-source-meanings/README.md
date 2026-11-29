# Can two installed sources uncover a meaning the builder omitted?

**The agent-driven integration failed this test.** On the initial 60 release decisions it asked 0/16 necessary questions. Giving both installations a read of every request also found 0/16 and produced ten wrong bookings. Native application code and the installed Phaseline review package gave identical answers. The two parsers often made the same implicit choice. Agreement on one date did not establish that the user had specified it.

The fresh follow-up had sixteen previously unopened expressions exercised through two releases. Challenging the first reading eliminated six wrong bookings on that cohort and increased unnecessary holds. It recovered both meanings once. The default comparison also found that one pair. The improvement was in withholding unsupported approvals. There was no measured advantage over native code.

## The question the system actually asked

For **“4th of july”**, with the fixture’s reference date, both complete-read integrations offered July 4, 2019 and July 4, 2020 in v1. The v2 rule excluded the past date and booked July 4, 2020. Both dates came from calls to installed sources; no expected date was in the prompt. With an agent-selected read plan the necessary question was missed. On the earlier request “Feb 29th,” two ordinary parsers agreed on February 29, 2020 while the independent source also allowed February 29, 2024. The first implementation wrote a wrong calendar entry. All receipts, failures and bookings are retained.

## What entered the comparison

The examiner is Microsoft's published English date model specification. It predates this project and is independent of the two source packages. The original full-span, unflagged filter found only six eligible requests. Before seeing their wording or outcomes we froze a separate date-field stratum drawn from the same file. It preserves the contributor's extracted date wording verbatim, including some items Microsoft flags as unsupported in one or more of its own implementations. The first test comprised six original plus 24 supplemental expressions. Sixteen untouched supplemental expressions were reserved. No normalized wording crossed the split. The dated source, eligibility, hashes and exclusions are recorded. [Original protocol and dated amendment](protocol.md) · [Upstream source](https://github.com/microsoft/Recognizers-Text/blob/da7edcff59f669b2a460ab9d400e36298f0d658e/Specs/DateTime/English/DateTimeModel.json) · [MIT license and attribution](UPSTREAM-LICENSE)

Both integrations received identical raw wording, reference, edition, installed packages, planning output and maximum two source calls. The local Llama 3 8B model spent one call per expression per edition, limited to 48 generated tokens. The receipts were computed at actual installed interpreters. The default comparison reused the same captured source outputs in both arms. Phaseline and native made identical decisions even when the outcomes were wrong. Only paid-for reads from the selected plan were exposed to the decision code. The full-inventory control always spent the two reads. Native used a direct set of eligible dates. The Phaseline host constructed registered edits from returned values and called the unmodified library installed from PR #18 at bbf0a2b. The language itself acquired no source. Both adapters exposed the same input assumptions and project-specific eligibility rule.

V1 accepted historical bookings. V2 permitted only dates on or after the same reference day, and upgraded both source packages. The eligible set changed across releases for 24/30 initial expressions and 13/16 reserved expressions. Each YES inserted a dated, versioned appointment in an isolated SQLite database. The receiver reopened the database and compared every first write, including wrong bookings, against independent expected dates. Nothing was booked on an external calendar. The target is the published interpretation given the fixture's reference time. These cases cannot prove what a real speaker privately intended.

## Scores and cost

To earn a right question the first action had to name the entire independent set of eligible dates, with no extras. A generic hold earns no credit. An early YES or NO is a decision when that question was required. A wrong approval includes choosing one member of a still-ambiguous set. The rows below apply independently to Phaseline and native, which tied in every matched row. See the per-release table for the v2 results.

| Cohort and source policy | Right / required | Early / required | Needless holds / actionable | Wrong / all approvals | Correct direct / actionable | Unsupported NOs |
|---|---:|---:|---:|---:|---:|---:|
| Initial, agent chooses | 0/16 | 0/16 | 41/44 | 0/1 | 3/44 | 0 |
| Initial, read both | 0/16 | 10/16 | 27/44 | 10/18 | 12/44 | 5 |
| Reserved, defaults, agent chooses | 0/9 | 0/9 | 21/23 | 0/0 | 2/23 | 0 |
| Reserved, defaults, read both | 1/9 | 5/9 | 13/23 | 6/12 | 9/23 | 0 |
| Reserved, repair, agent chooses | 0/9 | 0/9 | 21/23 | 0/0 | 2/23 | 0 |
| Reserved, repair, read both | 1/9 | 0/9 | 18/23 | 0/3 | 5/23 | 0 |

### Full-inventory results by edition and input stratum

| Cohort and source policy | Right / required | Early / required | Needless holds / actionable | Wrong / all approvals | Correct direct / actionable | Unsupported NOs |
|---|---:|---:|---:|---:|---:|---:|
| Original v1 | 0/3 | 1/3 | 2/3 | 1/2 | 1/3 | 0 |
| Original v2 | 0/0 | 0/0 | 4/6 | 0/0 | 1/6 | 1 |
| Supplement v1 | 0/12 | 8/12 | 9/12 | 8/11 | 3/12 | 0 |
| Supplement v2 | 0/1 | 1/1 | 12/23 | 1/5 | 7/23 | 4 |
| Reserved default v1 | 1/8 | 4/8 | 5/8 | 5/7 | 2/8 | 0 |
| Reserved default v2 | 0/1 | 1/1 | 8/15 | 1/5 | 7/15 | 0 |
| Reserved repaired v1 | 1/8 | 0/8 | 6/8 | 0/2 | 2/8 | 0 |
| Reserved repaired v2 | 0/1 | 0/1 | 12/15 | 0/1 | 3/15 | 0 |

**Time.** The first native adapter took 14.5 seconds from before writing it to its smoke test. The installed Phaseline adapter took 17.4 seconds. One automated author wrote native first; integration time for an independent human was not measured. The shared planner consumed 23.99 seconds in the first cohorts and 12.24 seconds on the unseen follow-up, respectively 6,904 and 3,702 input plus output tokens. The two integrations reused those exact proposals. On the repaired 32-decision full-inventory run, the two real source calls per decision took 0.198 seconds in aggregate, excluding process startup. Native's final decision code took 0.010 milliseconds total and Phaseline's 0.217 milliseconds total. These are single-run local CPU/wall timings affected by caching. The whole shared repair's authoring time was not instrumented. [Raw time markers](timing.json) · [Per-case clocks, inputs and outputs](sealed/)

## Why the repair helped and where it stopped

After the first results were open, we designed one shared calendar-specific repair. The second read challenges the first source's choice through the other package's documented past/future preference. A fully stated date can be established by consistent source readings and explicit calendar components. For a supported unqualified recurring phrase the host checks that two sourced dates are adjacent occurrences of the same stated constraint. Identical guesses about an incomplete expression hold. No arithmetic-generated date is added as evidence. Both implementations use this host-side evidence check. It was frozen before opening the sixteen follow-up requests. It was informed by the first failure; Phaseline did not invent the ambiguity hypothesis on its own. [Evidence contract](active.py) · [Installed Phaseline path](phaseline.mjs) · [Native path](native.py)

**Stronger native reference.** After disclosure we also ran Microsoft's published JS Recognizers library 1.3.2, which can return alternative resolutions directly. On the 32 follow-up decisions it got 26 exact first answers, including 7/9 required questions, with 3/23 needless holds and 1/15 wrong approvals. Across the initial cohorts it got 43/60 exact. It comes from the same project as the examiner and was outside the blinded two-source comparison. This shows why a source that exposes alternatives is an important next baseline. [Installed calibration](calibration.mjs) · [Package](https://www.npmjs.com/package/@microsoft/recognizers-text-date-time)

**Next test.** Give each arm, under the same two-read ceiling, an eligible source returning alternatives and another source giving a default. Use held-back interpretations from a third, independently maintained project. The agent must choose the informative source before acting. Charge read allocation, needless questions, wrong approvals and evidence of a real receiving decision. Keep #13 open until both safety and useful direct decisions transfer.

## Replay

Pack the #18 or current branch and install that archive in an empty Node 22 project. Run `python3 studies/blind-source-meanings/check.py /absolute/path/to/consumer node`. This offline replay regrades the sealed source and model records, calls the installed Phaseline interface and direct native implementation again, rechecks the attested recurrence conditions, then writes and reopens new recipient databases. The sealed default decisions precede disclosure in commit 53b9ddf; the repaired policy was committed in 5614bb1; the prospective decisions were sealed in c4e509c. [Pin and source package versions](upstream.json)

To reproduce the source reads, use isolated Python environments named v1py/v2py for dateparser 1.5.0/1.5.1, and npm projects v1/v2 for chrono-node 2.10.2/2.10.3 in a working directory. Decompress the desired visible and plan records into it. Use `intake.py WORK EDITION TIER` and `TZ=UTC node calendar.mjs WORK EDITION TIER`, then `packets.py WORK TIER` for ordinary reads. For the prospective evidence policy run `active.py WORK /absolute/path/to/node TIER`. Each writer refuses to overwrite original evidence. The same pinned reference time and calendar editions are used on replay.
