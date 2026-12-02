# Independent controls for the 0.5.0 release review

Use a fresh external project with a fixed npm version installed. Run the controls from this checkout, passing the path to the installed CLI:

    python3 tests/standalone-qualification/release-semantics.py /path/to/consumer/node_modules/.bin/phaseline
    node tests/standalone-qualification/restart-consumer.mjs /path/to/consumer/node_modules/.bin/phaseline

On RC54 these report 24 complete decisions, four directional edit comparisons, ten evidence-budget cases, and nine fresh-process carry controls. The carry fixture compares a result conditional on a signed, incomplete map against an independent closed-desk reading. A future release that explicitly refuses the incomplete premise needs a separately graded explanation and positive control. The fixture cannot observe external delivery.

To reproduce the strict-consumer defect, copy old-types.mts into the consumer project, install TypeScript 5.9.3 and compile with tsc --strict --module nodenext --target es2022 old-types.mts. On RC54 it compiles and node old-types.mjs throws on the null witness. For a corrected candidate, compilation must reject the unsafe narrowing and a consumer handling absence and null must compile and run. This file is a negative example.

[Recorded baseline and release criteria](https://github.com/verifyrun/phaseline/issues/22#issuecomment-7334913837)
