# Changelog

Phaseline follows semantic versioning. Before 1.0, a minor version may change behavior;
each change that can alter an existing result is marked **Changed behavior**.

## 0.5.0

The first stable release from the public repository, under the Apache License 2.0. It follows
0.4.1 on `latest` and 0.5.0-rc.54 on `next`. CONTRACT.md states what compare, check and decide
read and print and what they do not establish.

Of 639 commands recorded from 0.5.0-rc.54, 0.5.0 prints the same bytes with the same exit code
on 631, including every compare, check and decide; the other 8 are help, usage and version text
and one carry hold that now shows its conflicting records. Of 510 commands recorded from 0.4.1,
378 print the same bytes, and each of the other 132 is one of the differences listed under
"Migrating from 0.4.1". Every name 0.4.1 and 0.5.0-rc.54 export from a module file is still
exported from that file.

### Changed behavior since 0.5.0-rc.54
- capture, carry and encode no longer stop before reading when no sequence of readings is
  sure to settle the case. If one affordable offered reading could settle it, that reading
  is made and charged, and the code is issued when the record settles it. Before, they held
  without reading, with "available observations cannot distinguish these codes" or
  "observation budget exhausted" (`unresolved` or `over_budget` from encode), even when the
  supplied record ruled out both histories the hold named. A reading on which the remaining
  histories agree, or after which no reply leaves one code, is still never bought. A case
  that one sequence is sure to settle within the budget gets the same reads, charge and
  receipt as in 0.5.0-rc.54.
- A declared free observation that the records do not supply is named. When it could settle
  the case the hold has reason "missing or conflicting observation" and `needs` gives its
  fact, source and owner, with `conflicting_evidence` and the two records when they
  disagree. Before, the hold said the available observations could not distinguish the
  codes. A code issued without such an observation lists it under `unobserved`.
- A hold that capture or carry issues while reading the case reports `spent`. A hold issued
  before any record is read, such as a bridge that does not apply, has nothing to report.
  A budget hold adds `neededAtLeast`, the cheapest readings that could settle the case;
  `neededWorstCase` appears only when some sequence is sure to. From encode, `over_budget` adds `leastAdditionalCost` and now also
  covers a case that could be settled only by a reading costing more than what is left,
  which was `unresolved`; `unresolved` now means no offered reading and reply leaves one code.

### Added
- `compare --directions OLD.phase NEW.phase`, the library function `directions(old, new)`
  and `POST /directions` on the local service count, for each changed guarantee, the inputs
  of its declared domain that stop being released (`lost`) and that start being released
  (`gained`), each with its first input. compare shows one input per guarantee, which
  cannot tell an edit that only widens a guarantee from one that also takes releases away.
  Counts are exact decimal text. status, bindings and the order of entries are compare's,
  and compare itself is unchanged. `check --directions` prints the same report and exits 2
  on review.
- CONTRACT.md ships with the package.
- Three packaged checks: `directions-check.mjs`, `settlement-check.mjs` and
  `policy-replay-check.mjs`. The last follows every policy `knowledge --plan` and
  `knowledge --achieve` report through each branching continuation, continues saved
  policies in a fresh process, and rejects a first-edition policy that the revised rules
  make stale. It found no defect in either planner.

### Fixed
- The TypeScript types now describe every result compare returns. In 0.5.0-rc.54 the Change
  type marked witness, before and after as optional and typed before and after as boolean.
  A guarantee added by the new rule file that is true on no input, such as
  `guarantee archive when false`, really returns
  `{id, kind: "added", witness: null, before: "absent", after: false}`, and the reverse edit
  returns `kind: "withdrawn"` with `before: false, after: "absent"`. A strict build accepted
  `if (change.witness !== undefined) Object.keys(change.witness)` and then threw a TypeError.
  Change is now a union of the five real shapes, so that reading no longer compiles. What
  compare returns and prints is unchanged.
- bindings is typed as a list of {id, before, after} instead of unknown[], and a held
  guarantee's needs list is typed as always present. Need gains unit and range, which were
  already returned for a quantity.

### Migrating from 0.4.1
Rule files and cases that 0.4.1 reads keep their status, the facts a hold names, the witness
compare shows and their exit codes. Check these five things:

1. **A broken case or record is refused, not read as missing.** A case with a field other
   than subject, at, asOf and records, or with a repeated key, and a record with a date
   string, a fraction in at or recorded, another field, a missing field or no object at
   all, now exits 1 with `hold` on stderr and names the problem. 0.4.1 skipped the record
   and held. Convert dates to whole numbers on one clock and remove extra fields.
2. **A need can say why.** When the records that count disagree or carry a value that is
   not valid, the need has `reason` and, for a conflict, `observations`. 0.4.1 printed only
   fact, source and owner. Code that compares a whole need with a fixed object must allow
   the added fields.
3. **Do not match the wording of a refusal or of help.** Exit 1, an empty stdout and
   `"status":"hold"` on stderr are unchanged; the reason text is more specific. `--help`
   lists the everyday commands and `--help all` lists every command.
4. **More is read.** A fact line may omit `missing hold_dependents`; a line starting with #
   is a note; a condition may have 4,096 words and a file 200,000 characters. A test that
   expects one of these to be refused will now see an answer.
5. **Import the package by name.** `import {decide} from "@verifyrun/phaseline"` works; on
   0.4.1 it failed with ERR_MODULE_NOT_FOUND and callers imported files directly. Those
   files still export the same names, as `@verifyrun/phaseline/evidence-source.mjs` and so on.

capture and carry also changed as described above. The codes and receipts of the shipped
carry example are the same.

### Migrating from 0.5.0-rc.54
- TypeScript: code that read witness, before or after without first testing kind, or
  comparing witness with null, stops compiling. That code could already fail at run time;
  add the test. Change is a type alias, not an interface: replace `interface X extends Change`
  with an intersection type.
- capture, carry and encode: a hold has more fields, and a case that was held without
  reading may now be settled or held after a reading. Read `status` first, then `reason`.

## 0.5.0-rc.54

Correct the standing-approval example to preserve source timestamps. Test the installed release archive before publication.

## 0.5.0 release candidates

### Licensing and releases
- The standalone candidate includes an Apache-2.0 license and a workflow for npm
  provenance. Check the registry and the matching attestation for a published version.

### Changed behavior
- A malformed record is refused with exit 1 and names the record: a date string or
  fraction in `at` or `recorded`, a field other than subject, at, recorded, source, by
  and value, or a missing field. Before, such a record was skipped and the fact held as
  missing. Convert dates to whole numbers on one clock before calling decide.
- A case is refused when it has a field other than subject, at, asOf and records, or a
  key repeated in one JSON object.
- The case error now names the field that is wrong.

### Added
- `latest`: the most recently written eligible record settles a fact.
- `within N`: only records written within N time units of the review count.
- `standing`: an approval recorded for an earlier event can serve later requests, read
  as in force at the review time.
- `standing at event`: the same, read as in force at the request's own time, using every
  record known by the review. Use it for audits and historical questions.
- `decide --gate GUARANTEE`: exit 0 on release and 2 on hold or withhold.
- `serve`: a local HTTP service for decide, gate and compare.
- A library entry (`import {decide, gate, compare, serve} from "@verifyrun/phaseline"`)
  with TypeScript types that compile without @types/node.
- `#` note lines in rule and observer files.
- `phaseline --help` lists everyday commands; `--help all` lists every command.

### Fixed
- Decisions with many unrecorded facts stay fast instead of trying every combination.

## 0.4.1 and earlier

Published versions on npm. See the package README of each version.
