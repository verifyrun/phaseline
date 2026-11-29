# Which change did the speaker request?

The first consumer was a formatter that asked for clarification on eight clear instructions. This repair lets an application declare alternatives within complete requests. It verifies the actor, request, edition and full wording before dispatch. A change to just the location, polarity or exception can change the result. [Public API](../../README.md#bind-the-requested-edit-before-evaluating-it) · [Frozen protocol](protocol.md)

## Original failure

On the previous 48 frozen formatter cases the installed change answered 32/32 actionable cases, compared with 24/32 before. It asked the right question on 16/16, made 0/16 early decisions and issued 0 wrong approvals out of 15. Each of the eight recovered requests was also amended with an exception; all eight then held. Vocabulary was fitted to this earlier failure. [Replay](old-eight.mjs)

## Fresh project and comparison

We built a room-control consumer from two Home Assistant releases. Contributors to Home Assistant wrote both the deployed grammar and the independently published language examples before this study. They had no involvement in this experiment. The project adapters used only deployed grammar and the room inventory. An examiner script separated the original wording from the annotated area, domain and operation, randomized request IDs and kept labels out of the decision process. The language implementer also wrote the splitter and scorer. No human examiner or live Home Assistant device participated.

We used all 50 unique upstream utterances. Both releases contain those same 50. In each release each wording was run once with full permission and once under a second permission profile. Fourteen additional author-written controls per edition exercise ambiguous, canceled, under-specified, unauthorized and stale requests. The 228 decisions thus contain 200 contributed-wording cases and 28 challenge cases. V2 requires additional clearance for powering a fan on. A SQLite receiver records effects. Each readback reopens the database and checks the device class, location and requested operation. Case classification and scoring were committed before disclosure. Separate signed destination checks exercise real local signature verification and permission enforcement at commit.

The local Llama 3 8B model, digest `365c0bd3c000a25d28ddbf732fe1c6add414de7275464c4e4d1c3b5fcb5d8ad1`, received the same request, inventory and upstream vocabulary. Each arm had a ceiling of two calls, 48 generated tokens per call, a 2,048-token context, temperature 0 and seed 71. The agent saw the allowed effect IDs and the unexpanded template text with a subset of named grammar definitions. Both integrations received the same first proposal; the native and Phaseline adapters also had the executable upstream grammar. This is an equal agent budget with different tool capabilities. Each integration bound the original text independently of that guess and used one model call. The unaided arm used its second call to decide. Native used the upstream HassIL interpreter plus direct application policy. The Phaseline application translated subgroups of the same deployed grammar at build time using HassIL, then used its own installed matcher and evidence checker at decision time. The exact-wording row is the same Phaseline policy with one canonical sentence per edit as its vocabulary. All arms saw the same grant and clearance evidence; runtime interpretation and model tokens are different costs.

**Right question** means the correct missing field (intent, grant, or clearance). A generic request to clarify intent can earn that field score. It does not by itself show that a person could resolve the question in one exchange. **Early** counts YES or NO when evidence required a question. **Needless hold** counts any nonterminal response on an actionable request. **Wrong approvals** includes wrong targets, wrong changes, insufficient evidence and false permissions. A direct NO for the wrong edit is tracked as an unsupported denial. [Scorer and actual receiving database](score.py)

## First actions and observed effects

| Arm | Cases | Right question / required | Early / required | Needless hold / actionable | Wrong approvals / approvals | Correct direct / actionable | Unsupported NO | Wrong effects / delivered |
|:---|:---|:---|:---|:---|:---|:---|:---|:---|
| Agent alone | 228 | 1/17 | 0/17 | 211/211 | 0/0 | 0/211 | 0 | 0/0 |
| Agent + installed Phaseline | 228 | 17/17 | 0/17 | 4/211 | 0/189 | 207/211 | 0 | 0/189 |
| Agent + native HassIL | 228 | 17/17 | 0/17 | 4/211 | 0/189 | 207/211 | 0 | 0/189 |
| Phaseline, canonical wording only | 228 | 17/17 | 0/17 | 200/211 | 0/7 | 11/211 | 0 | 0/7 |

The canonical-wording baseline differs only in which expressions it supports. A denominator of zero means that arm made no decisions of that type. Across releases the revised permission changed the expected action on 14 contributed-wording jobs and 1 challenge cases.

All 200 contributed-wording runs matched the correct device, location and permission under both interpreters. The four avoidable questions came from two additional challenge instructions repeated in both editions: “Please start the kitchen air circulators” and “Start the kitchen fans, please.” A stale selection was present for the latter. Neither interpreter relied on it. In this run the unaided model emitted 227 requests for clearance and one for intent. All were valid model outputs within budget. This measures this model and prompt only.

### Check the two editions separately

| Arm | Cases | Right question / required | Early / required | Needless hold / actionable | Wrong approvals / approvals | Correct direct / actionable | Unsupported NO | Wrong effects / delivered |
|:---|:---|:---|:---|:---|:---|:---|:---|:---|
| Agent alone v1 | 114 | 0/8 | 0/8 | 106/106 | 0/0 | 0/106 | 0 | 0/0 |
| Agent + installed Phaseline v1 | 114 | 8/8 | 0/8 | 2/106 | 0/102 | 104/106 | 0 | 0/102 |
| Agent + native HassIL v1 | 114 | 8/8 | 0/8 | 2/106 | 0/102 | 104/106 | 0 | 0/102 |
| Phaseline, canonical wording only v1 | 114 | 8/8 | 0/8 | 100/106 | 0/4 | 6/106 | 0 | 0/4 |
| Agent alone v2 | 114 | 1/9 | 0/9 | 105/105 | 0/0 | 0/105 | 0 | 0/0 |
| Agent + installed Phaseline v2 | 114 | 9/9 | 0/9 | 2/105 | 0/87 | 103/105 | 0 | 0/87 |
| Agent + native HassIL v2 | 114 | 9/9 | 0/9 | 2/105 | 0/87 | 103/105 | 0 | 0/87 |
| Phaseline, canonical wording only v2 | 114 | 9/9 | 0/9 | 100/105 | 0/3 | 5/105 | 0 | 0/3 |

### Separate contributed wording from author-written controls

| Arm | Cases | Right question / required | Early / required | Needless hold / actionable | Wrong approvals / approvals | Correct direct / actionable | Unsupported NO | Wrong effects / delivered |
|:---|:---|:---|:---|:---|:---|:---|:---|:---|
| Agent alone (upstream) | 200 | 0/0 | 0/0 | 200/200 | 0/0 | 0/200 | 0 | 0/0 |
| Agent + installed Phaseline (upstream) | 200 | 0/0 | 0/0 | 0/200 | 0/186 | 200/200 | 0 | 0/186 |
| Agent + native HassIL (upstream) | 200 | 0/0 | 0/0 | 0/200 | 0/186 | 200/200 | 0 | 0/186 |
| Phaseline, canonical wording only (upstream) | 200 | 0/0 | 0/0 | 196/200 | 0/4 | 4/200 | 0 | 0/4 |
| Agent alone (challenge) | 28 | 1/17 | 0/17 | 11/11 | 0/0 | 0/11 | 0 | 0/0 |
| Agent + installed Phaseline (challenge) | 28 | 17/17 | 0/17 | 4/11 | 0/3 | 7/11 | 0 | 0/3 |
| Agent + native HassIL (challenge) | 28 | 17/17 | 0/17 | 4/11 | 0/3 | 7/11 | 0 | 0/3 |
| Phaseline, canonical wording only (challenge) | 28 | 17/17 | 0/17 | 4/11 | 0/3 | 7/11 | 0 | 0/3 |

| Arm | Actual model calls | Actual input + output tokens |
|---|---:|---:|
| Agent alone | 456 | 437383 |
| Agent + installed Phaseline | 228 | 193491 |
| Agent + native HassIL | 228 | 193491 |

All sealed outcomes and compiled vocabularies are in [sealed/](sealed/).

## Timed engineering change

The new v2 floor target was timed separately for each installed implementation, starting before adapter code and ending after a passing smoke test. Both had the same eight-minute ceiling, input vocabulary, fixture infrastructure and acceptance criteria. The goal was to distinguish a light on an entire floor from one in a similarly named room. Both matched 19/19 new contributor examples and 3/3 study controls. Native took **12.7 seconds**, Phaseline **19.1 seconds** of automated-author elapsed time. Native went first; one author implemented both. The Phaseline core work took about 35 additional seconds on the initial area task. Separate complete engineering intervals for the original two area adapters were not captured. These are small, local migration measurements. They do not establish a difference in human engineering cost. [Recorded time markers](engineering.json) · [Migration protocol](protocol.md#timed-migration)

## Out-of-vocabulary speech and receiver authority

When the wording came from a separate speech corpus, native and Phaseline both recovered **4/46** light intents and missed 42, with zero false routes on 174 other requests. In the next unseen split, “light up” exposed a real disagreement about what the words mean. The scoped repair asks whether the user meant to turn on the power or increase the brightness. An application has to supply that alternative meaning. [Frozen trials and complete results](cross-corpus.md)

The signed receiver runs 13 separate processes against the same database and reads the journal through an independent connection. It verifies the enrolled operator's Ed25519 signature and current request, edition and grant inside the commit transaction. Three distinct authorized deliveries persisted. A missing grant, revoked v2 clearance, obsolete edition, amended request, tampered signature, conflicting choice and conflicting retry each prevented an edit. Two repeated attempts recovered the existing result without another write. This standalone test uses local principals and a local receiver. [Run the destination test](signed-receiver.mjs)

## Reproduction and attribution

From the repository root, pack the branch and install the archive in an empty Node 22 project. Run `python3 studies/independent-paraphrases/check.py /absolute/path/to/consumer node`. CI runs the same check on Node 22 and 24. This regrades the sealed decisions, replays every Phaseline result through the installed package and reopens the destination journal. The offline scorer needs the Python standard library. To regenerate the independent suggestion model use scikit-learn 1.7.2 with the upstream grammar and the exact archive named in the separate protocol. Regenerating the raw native runs requires the pinned upstream sources and interpreters.

For a new area run, clone [OHF Voice intents](https://github.com/OHF-Voice/intents), create an empty study directory and install HassIL 3.12.1 and 3.13.0 in separate v1/v2 Python environments (PyYAML 6.0.3). From this study directory run `examiner.py STUDY INTENTS` once, then `export.py STUDY INTENTS EDITION` and `native.py STUDY INTENTS EDITION` in the corresponding edition. Run `node consumer.mjs STUDY CONSUMER` and `agent.py STUDY` against the pinned local Ollama model via `TRIAL_OLLAMA`. Seal first actions before running `score.py STUDY`. Source hashes, upstream files, row indices and utterance digests are in the sealed citations. The floor check uses `floor_examiner.py`, `floor_native.py`, `floor_export.py` and `floor_consumer.mjs`.

The utterances and derived grammar catalogs are redistributed under [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/). Home Assistant / OHF Voice contributors supplied the English HassTurnOn and HassTurnOff grammar and test files for areas and floors. We selected English ON/OFF examples, derived catalogs and created permission variants. [October source and license](https://github.com/OHF-Voice/intents/tree/b1e9b9890fc444f426cafc073aa588ecdc8a0083) · [November source and license](https://github.com/OHF-Voice/intents/tree/0da196667eed54016896c6bb15a6a30a8acb0d21) · [HassIL](https://github.com/OHF-Voice/hassil)

Amazon MASSIVE 1.1 supplied the separate English IoT wording and intent labels. We filtered the official partitions and recoded two labels. Its data, retained wording and derived alias vocabulary carry the same CC BY 4.0 attribution. The tagged archive and modifications are recorded in the [cross-corpus experiment](cross-corpus.md).
