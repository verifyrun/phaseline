# Which source covers both meanings?

Phaseline and direct JavaScript both selected the right installed reader on the final blind test. Both asked all six necessary questions, made all twelve direct decisions correctly and delivered six correct local writes through two releases. The strongest native implementation was faster. The reusable change puts source selection, rule-edition binding, spending and conflict handling in the library. An application still has to establish what each source can tell it.

## Blind results

One planning call per request per edition. Each arm received the same local Llama 3 8B output, neutral shuffled source identifiers, source contracts, permissions and a budget of two reads. “Previous” follows the model's source ranking through the installed parent package. “Native” is a separately written application policy with the same information. “Exact question” requires every eligible meaning. An early decision is a direct approval or rejection when the examiner required a question. A needless hold includes an unnecessary question. Incorrect direct rejections are counted separately. Time includes the selected source calls and decision, summed over each cohort. The common model time was paid once and applies equally to both arms.

| Sealed decisions | Arm | Exact questions | Early decisions | Needless holds | Wrong approvals | Wrong rejections | Decision time |
|---|---|---:|---:|---:|---:|---:|---:|
| First 102 | Previous | 11/29 | 0/29 | 51/73 | 0/10 | 0 | 21.59 ms |
| | Phaseline | 29/29 | 0/29 | 0/73 | 0/29 | **1** | 16.05 ms |
| | Native | 29/29 | 0/29 | 0/73 | 0/29 | **1** | 6.99 ms |
| Next 18 | Previous | 1/5 | 0/5 | 7/13 | 0/3 | 0 | 7.62 ms |
| | Phaseline | 3/5 | **2/5** | 0/13 | **2/7** | 0 | 8.06 ms |
| | Native | 3/5 | **2/5** | 0/13 | **2/7** | 0 | 2.75 ms |
| Final 18 | Previous | 0/6 | 0/6 | 9/12 | 0/1 | 0 | 7.61 ms |
| | Phaseline | **6/6** | **0/6** | **0/12** | **0/6** | 0 | 3.37 ms |
| | Native | **6/6** | **0/6** | **0/12** | **0/6** | 0 | 0.71 ms |

The first 102 were 51 requests tested twice. The next and final cohorts each used nine new requests tested twice. Source changes and policy changes both applied in v2. On the final cohort the old routing picked the matching exhaustive source first 3/18 times and both coverage-aware arms did so 18/18 times. Hiding the coverage guarantees on the same run yielded zero exact questions, six explicitly nonexhaustive questions, twelve needless holds and zero writes. Showing two values can expose a choice. Showing one value or even two does not establish that every choice was found.

The common model took 50.87, 10.05 and 9.53 seconds respectively. The first observed automated implementation intervals were 23.00 seconds for the native adapter, 19.49 seconds for the Phaseline adapter and 33.74 seconds for the new library core. Later repairs, shared setup and human engineering effort were not separately timed. Caches, fixed arm order and shared development limit timing comparisons. There is no measured net engineering-time advantage.

## Two failures with different causes

1. In the first cohort a local appointment on Kiritimati at 06:40 on October 1, 1979 was valid. The v2 library normalized it to 07:20. Discarding the failed round trip yielded an apparently exhaustive empty set, so both checkers rejected the appointment. The full transition-table adapter now tests all stored offsets in the forward direction and returns 16:40 UTC. The core also checks affordable additional witnesses for contradictions, including after a purportedly exhaustive empty set. An adapter needs a sound basis for calling its results exhaustive.
2. In the follow-up, both installed stacks returned one instant for 02:30 on October 25, 2026 in Chișinău. The examiner's IANA 2025b rules allowed two. The user-visible request lacked a rule edition. IANA later corrected Moldova's transition times dating back to 2022. Both writes were wrong against the frozen examiner; the newer rules support the single instant. Approving one time without establishing which rules governed the request was the engineering failure. The installed repair binds a separately identified rule edition on the request, source and returned evidence. Across both releases the old edition gives two instants, the recent edition gives one, a missing requested archive holds, and an unspecified rule edition holds without using a read. [IANA's change history](https://data.iana.org/time-zones/tzdb-2026f/NEWS)

The historical failures are preserved. The final cohort exposed the governing edition to all arms and installed that archive. Its score measures the repaired contract under those conditions. Identifying the authority document and extracting the governing edition from previously unseen materials is still open.

## What generalizes

The core operates on finite identifiers. For a request with a known rule edition, an authorized exhaustive source can establish zero, one or several eligible outcomes. A witnessed outcome outside a claimed complete set refutes it. Two independently labeled tools can still share bad upstream data. If the only available evidence says A in both a world containing only A and a world containing A and B, no deterministic rule using that evidence can distinguish the worlds. An incorrect shared guarantee can still induce an incorrect decision. The core tests all 64 combinations of three possible outcomes and two source reports, plus foreign, unaffordable, denied, missing and conflicting reads. Authentication, truth of completeness, policy ownership and execution authority belong to the host.

We also put the same installed resolver behind a SQLite city-directory lookup, with a competing top-suggestion endpoint. There were eight missing names, eight unique names and eight names with several cities in a snapshot of 32,444 records. V2 restricted the result to US cities and exchanged the endpoint identifiers. Both implementations matched the independent full-record scan on 48/48 decisions (12 questions, nine approvals, 27 rejections). This was a separate portability control with a fixed adverse source order. [GeoNames](https://www.geonames.org/) · [Dataset attribution, CC BY 4.0](https://www.geonames.org/export/) · [geonamescache 3.0.0](https://pypi.org/project/geonamescache/3.0.0/)

## Evidence and replay

CPython's externally authored transition records supply the first examiner. A separate exhaustive forward scan against pinned Python tzdata 2025.2 supplies the unseen-zone cohorts. The trial author constructed the scheduling task and scoring harness. All time-zone implementations share IANA ancestry. No independent human administered this trial. Each key digest and the first decisions preceded grading; each sealed calendar was reopened to verify the recorded effects. [CPython fixture at the frozen revision](https://github.com/python/cpython/blob/60403a5409ff2c3f3b07dd2ca91a7a3e096839c7/Lib/test/test_zoneinfo/test_zoneinfo.py) · [Frozen protocol and amendments](protocol.md) · [Keys, plans, timings, reads and actions](sealed)

With Node 22 or 24, npm and Python 3, from this checkout:

```sh
work=$(mktemp -d)
npm pack --silent --pack-destination "$work"
mkdir "$work/consumer"
npm install --prefix "$work/consumer" --ignore-scripts "$work"/verifyrun-phaseline-*.tgz
python3 studies/source-capacity/check.py "$work/consumer" node
```

The command regrades all four frozen cohorts (including their original failures), reopens the calendars, installs locked real provider dependencies, reproduces the two incident cases, reruns the final calendar against the installed package and replays the city comparison. Offline source receipts and results are archived. Initial model outputs can be regenerated with the pinned local model described in the protocol. For the historical live experiments use commits 3b499ec (first cohorts) and dbcd1a0 (first repair); the final revision requires a governing rule edition. The public npm RC54 is separate. Phaseline's next standalone test is to find the governing edition in an unfamiliar project's own authority records before acting, with stale and genuinely absent records as controls.
