# Does the application check the right evidence before asking?

A print order failed its first release check. An operator proposes a single change. Should the press start? In v1 the artwork must be approved and either paper allocated or an exception granted. In v2 the paper must be allocated and either artwork approved or an exception granted. Art, warehouse and supervisor records belong to specific attempts. A missing current record, a neighboring job and an old release can all look plausible.

## Results

Each block reused 16 job identities across two editions on real Jest 29.7.0 and 30.2.0. The native receiver actually executed the original and proposed retry for every case. The examiner randomly assigned and withheld inputs after the comparison was frozen. The project, paired requests and examiner were authored for the study. A separate test below used human-authored reports. All model arms used the same local Llama 3 8B, the same inputs and the same limits.

**First block, explicitly identified change.** When the decision was taken from the checker, both the installed Phaseline strategy and an independent SQLite/Python implementation picked an equally optimal first source on 28/28 lookups and skipped all four unnecessary lookups. Each made 58 source reads. Correct questions, premature decisions and unnecessary holds were respectively 16/16, 0/16 and 0/16. Both made 16/16 fully supported direct decisions.

| Advice given to a model free to override it | Right question / 16 | Early decision / 16 | Needless hold / 16 | Optimal first lookup / 28 | Reads / inference calls / tokens |
| --- | ---: | ---: | ---: | ---: | --- |
| None | 0 | 9 | 13 | 6 | 63 / 95 / 30,173 |
| Phaseline | 0 | 2 | 13* | 24 | ≥81 / ≥112 / ≥36,251 |
| Native checker | 0 | 2 | 14 | 24 | 84 / 116 / 37,382 |

One additional actionable Phaseline episode was interrupted in the adapter. It is a separate failure and its partial costs are unknown. Raw observed completed episode times were 56.1, at least 66.8 and 68.9 seconds respectively. All three model arms produced zero supported direct decisions in this first block. [Protocol](protocol.md) · [Raw scores](results.json)

**Second block, fresh jobs and ordinary-language requests.** Every arm shared the exact same model interpretation of the requested change. An application could now take Phaseline's terminal result directly and read only from the sources the checker selected. The native implementation received equivalent control. The model correctly interpreted just 5/32 requests and asked for clarification on the other 27. Each integrated checker scored 2/16 right questions, 0/16 early decisions, 13/16 needless holds and 3/16 supported direct decisions. The plain model scored 0/16, 1/16, 13/16 and 0/16 respectively. [Raw scores](handoff/results.json)

**Third block, a narrower interpretation step.** The classifier saw the proposed edit in the first sentence, with the release question handled downstream. We froze new wording and a new job allocation. It understood 18/32 edits. On eight separate ambiguous or no-change controls it requested clarification four times and picked a change four times. This is a print-project language adapter.

| Same agent and budget across both releases | Right question / 16 | Early decision / 16 | Needless hold / 16 | Supported direct / 16 | Optimal first lookup / 28 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Agent alone | 0 | 9 | 10 | 0 | 5 |
| Agent + installed Phaseline | 9 | 3 | 0 | 9 | 19 |
| Agent + native SQLite/Python | 9 | 3 | 0 | 9 | 19 |

The integrated results include five unsupported direct decisions on actionable cases, including one YES that the actual receiver rejected. All three premature decisions on genuinely ambiguous cases were NO. The model had mapped the proposed change to a waiver in each of those three cases, including one where the warehouse actually allocated paper. This distinction matters even when a release is stopped. A wrong interpretation can also yield the right action by coincidence. The grader reports those cases separately. [Receiver-graded cases and per-edition scores](classification/results.json) · [Ambiguous controls](classification/controls.json)

All three arms had three physical reads, up to five inference calls per case, 2,048 context tokens and up to 48 output tokens per call in the natural-language blocks. In the third block the plain arm used 115 model calls, 28,141 total tokens and 51 reads. Each integrated arm used 32 calls, 2,709 tokens and 54 reads. All arms are charged for the shared interpretation. The native baseline used ordinary Python and SQLite with a project-specific truth table. Both integrations received the project rule on eight possible inputs per edition. Implementation and maintenance labor and full integrated wall time were unmeasured. The comparison establishes parity on these cases. It cannot rank the tools on total cost.

## Actual report transfer

The six unnecessary stops on the historical pytest block now have dated evidence that supports proceeding. On the fitted replay, right questions remained 1/2, premature decisions 0/2, and needless holds fell from 6/9 to 0/9. Eight of nine direct steps were supported. One unsupported answer remains. The recurrence check removes the cited passage and verifies the answer loses its support. [Actions and source lines](pytest-replay.json)

A separate set of 12 human-authored Jest openings was answered before opening the maintainers' replies. There were two question cases, eight actionable cases, one mixed case and one administrative exclusion. The report reader asked 1/2 right questions, made 0/2 premature decisions and held 6/8 actionable reports. Its other two direct steps lacked sufficient support. The earlier branch held 7/8 actionable reports. The general ability to choose sources from an unfamiliar written brief remains open. [Sealed answers](jest-openings-first.json) · [Maintainer replies and judgments](jest-openings-grades.json)

## Replay

Run `python3 studies/source-choice/check.py` from the repository. It verifies the six fitted report repairs and independently regrades the three stored comparisons against sanitized native Jest results. The stored output includes every model action, read and token count. Tool steps are recorded separately from actual model calls in the ordinary-language blocks. Check the code against newly installed packages with `npm test`. A new machine-blind collection also needs the pinned model and native Jest installations described in [the trial](trial.py) and [the examiner](examiner.py).

Standalone engineering's next test is the transition from ordinary wording to the authorized edit. Freeze an independently written project and ambiguous, negated and multi-step requests, compare the same native alternative, and verify each intended edit at the actual consumer before counting a decision. Keep wrong targets, unnecessary requests for confirmation, and unsupported release approvals in the score. Count the human work both integrations need to bind the next edition.
