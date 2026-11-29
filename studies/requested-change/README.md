# Verify the edit the operator requested

The previous print consumer approved a supervisor waiver when the operator had actually requested paper. We re-executed that precise job from [the sealed inputs](../source-choice/classification/v2-visible.json.gz). The old interpretation returns YES, while Jest rejected the actual retry. The new package asks which edit was intended when it has only an unsupported interpretation. Given the complete registered request or an authenticated selection of stock it evaluates stock and returns NO. The consumer cannot use the guessed waiver through this entry point. [Executable regression](print-replay.mjs)

## An unfamiliar documentation release

An editor changes one formatting setting and asks whether a JavaScript sample can be published exactly as approved. A real upstream fixture passes through installed Prettier 2.8.8 and 3.3.3. The newer formatter changes the default for trailing commas. The examiner independently rendered the original and proposed retry for 24 subjects per edition. Two subjects retained the exact same requested setting, input settings and previously approved output digest. In both cases v1 allowed publication and v2 rejected it. The consumer saw the public calibration table and accessible records. It never saw the hidden setting or the native retry answer before its first decisions were sealed. [Upstream fixture](https://github.com/prettier/prettier/blob/3.3.3/tests/format/js/trailing-comma/function-calls.js) · [Prettier options](https://prettier.io/docs/options#trailing-commas)

| Both editions | Right question when one was needed | Premature final answer | Needless hold on actionable requests | Wrong approvals / approvals issued | Supported direct decisions |
| --- | ---: | ---: | ---: | ---: | ---: |
| Same agent alone | 8/16 | 0/16 | 32/32 | 0 approvals issued | 0/32 |
| Agent + installed Phaseline branch | 16/16 | 0/16 | 8/32 | 0/11 | 24/32 |
| Agent + project-native Python | 16/16 | 0/16 | 8/32 | 0/11 | 24/32 |

The unaided agent answered all 48 cases with an intent question. Eight cases needed precisely that question. In another eight cases the missing item was a particular formatter setting. The other 32 cases could proceed. Each integrated implementation returned six approvals in v1 and five in v2. Clear unregistered paraphrases account for all eight unnecessary holds. Four of those would have led to a valid release and four to a refusal. We scored them as needless even though the current integration cannot safely resolve them. No actual human answered these questions in the trial. [By-edition results and native readbacks](results.json) · [Predictions sealed before opening the key](first.jsonl.gz)

### Cost and fairness

Both implementations had the same case, current request, two stale/other-actor choices, optional current operator selection, up to three accessible setting values and eight measured formatter outputs per edition. All three arms used the same stateless local Llama 3 8B model (digest and parameters inherited from the [first trial](../source-choice/trial.py)) and at most two calls of 48 generated tokens per case. They shared the exact first model interpretation. The two integrated arms selected the verified edit regardless of the model suggestion. A model call is unnecessary in production for the registered-text path. Plain used 96 calls and 24,302 input plus output tokens. Each integrated arm was charged 48 calls and 2,744 tokens. Measured model time was 15.4 seconds for the shared proposal and a further 56.4 seconds for the plain arm. Native decision computation took 0.82 ms total in process; Phaseline took 17.95 ms including its Node subprocess bridge. These latter measurements include different calling overheads.

We timed disjoint intervals of one automated author's work. Native adapter construction took 13.8 seconds, followed by 26.6 seconds for the Phaseline adapter using the existing finite evidence solver. The first 66.3 seconds of the measured session combined shared protocol/design and writing a new reusable Phaseline binding primitive. The following shared setup, harness and scoring/check interval totaled 206.7 seconds, including overlapping trial execution and other activity. These are elapsed working-session intervals. They exclude earlier reasoning, the historic codebase, dependency development, later documentation and independent human engineering. The same adapters ran both editions with zero source edits at v2; both editions had been planned in advance. This trial establishes no human labor saving or advantage in the cost of an unforeseen migration. [Recorded intervals](engineering.json)

### Reproduce

Run the archived regrade and installed consumer checks from a checkout with the package installed in a separate directory:

```sh
consumer=$(mktemp -d)
npm pack --pack-destination "$consumer"
npm install --prefix "$consumer" --ignore-scripts "$consumer"/verifyrun-phaseline-*.tgz
python3 studies/requested-change/check.py "$consumer" node
```

To generate a new independent allocation, install the two exact Prettier releases into that consumer with npm aliases `prettier2` and `prettier3`. Save the linked upstream fixture there as `function-calls.js`; the examiner checks its SHA-256. Create an empty study directory. Run `examiner.py STUDY CONSUMER NODE`, then `trial.py STUDY CONSUMER NODE` with `TRIAL_OLLAMA` pointing at the local model server. Seal `first.jsonl` before running `score.py STUDY`. [Frozen protocol](protocol.md)

The application, requests, vocabulary and authority simulation were authored for this benchmark. Prettier and its fixture were independently authored. A registered request is an exact whole string in the application's versioned catalog. The authenticated selection path is scoped to actor, request ID, text, operation, run and release. Genuine revocation, a changing authorization between check and execution, a malicious or incomplete source and interpretation of unrestricted natural language require additional evidence. [Next independent trial](https://github.com/verifyrun/phaseline/issues/13)
