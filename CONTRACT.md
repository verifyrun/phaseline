# The interface Phaseline 0.5 holds fixed

This is the contract for `compare`, `check`, `decide` and the library entry: what they read,
what they print, how they refuse, and what they do not establish. `tests/qualification` in the
repository holds an installed command to it, with a separate reader of this grammar, SQLite
executing a rule in two editions, and byte-for-byte recordings of what the published 0.4.1 and
0.5.0-rc.54 commands print.

The other commands (`analyze`, `retain`, `challenge`, `book`, `capture`, `carry`, `encode`,
`knowledge`, `handoff`, `serve`) are described in the README and exercised by the packaged
checks. They are not covered by the cross-release recordings except where the README says so,
and before 1.0 a minor version may change them.

## Rule files

A rule file is 1 to 200,000 characters of lines. Each line, after surrounding spaces are
removed, is empty, a note starting with `#`, a fact line or a guarantee line. Keywords are
lowercase. The words of a fact line, and `guarantee NAME when`, are separated by single spaces;
inside a condition any spacing is read.

    fact NAME [in UNIT [range MIN..MAX]] from RECORD.FIELD owner ROLE [missing hold_dependents] [latest | standing [at event]] [within N]
    guarantee NAME when CONDITION

- NAME, RECORD, FIELD and ROLE are a lowercase letter followed by up to 39 lowercase letters,
  digits or underscores, and are none of `true false when unless or and not fact guarantee`.
  UNIT is a letter followed by up to 39 letters, digits or underscores; its case matters.
- A fact with no unit is yes or no. A fact with a unit is a whole number in its range. MIN and MAX
  are inclusive whole numbers. With no range the number lies from 0 to 9007199254740991.
- One RECORD.FIELD and ROLE names one fact. A name is a fact or a guarantee, not both. A file
  declares at least one and at most 128 guarantees, each once, with no guarantee depending on
  itself.
- `missing hold_dependents` is optional and changes nothing: a fact the records do not settle
  always holds what depends on it.

A condition is built from, tightest first:

    NAME                          a yes/no fact, or another guarantee of the same file
    NAME OP NUMBER UNIT           OP is < <= > >= or =; NUMBER is a whole number; UNIT is the fact's unit
    true    false
    not X
    X and Y
    X or Y
    X unless Y                    the same as X and not (Y); at most one per condition or pair of parentheses
    ( X )

A condition has at most 4,096 words and symbols. There is no `!=`, no arithmetic, no list and no
comparison of one fact with another. Without a declared range a threshold lies from 0 to the top
of the fact's default range; with one it may lie outside the range, where the comparison is constant.

A name used as yes/no with no fact line is read by compare as a yes/no fact. decide refuses a
file that reads a fact with no fact line. `order_total` compared in `USD_cents` is read without a
fact line as a whole number from 1 to 999999999, as editions before 0.5 wrote it.

### What 0.4.1 reads

0.4.1 reads the same lines with these limits: every fact line ends in `missing hold_dependents`;
there is no `range`, no note line and no `latest`, `standing`, `at event` or `within`; a threshold
is not negative; a condition has at most 256 words and symbols; a file has at most 10,000
characters. A file inside those limits is read the same way by 0.5.

## Cases

A case is a JSON object with exactly `subject`, `at`, `asOf` and `records`. `subject` is non-empty
text. `at` is the time of the request and `asOf` the time of the review, both whole numbers on one
clock, with `asOf` not before `at`. Each record is an object with exactly `subject`, `at`,
`recorded`, `source`, `by` and `value`: non-empty text for `subject`, `source` and `by`, whole
numbers for `at` and `recorded`. A key may appear once in an object.

A record counts for a fact when its `subject` is the case's, its `source` is the fact's
RECORD.FIELD, its `by` is the fact's ROLE, and it was `recorded` at or before `asOf`. Then:

| Fact line ends with | Records that count | Settled when |
|---|---|---|
| nothing | `at` equals the case's `at`, and `recorded` is not before it | every such record has the same valid value |
| `latest` | as above | the most recently recorded of them agree |
| `standing` | `at` is at or before `asOf`; of those, the ones with the latest `at` | the most recently recorded of them agree |
| `standing at event` | `at` is at or before the case's `at`; of those, the ones with the latest `at` | the most recently recorded of them agree |
| `within N` added | as its line says, then only those recorded in the last N units before `asOf` | as its line says |

A valid value is `true` or `false` for a yes/no fact and a whole number in range for a quantity.
`within N` measures from `asOf` under every form, including `standing at event`.

## decide

`phaseline decide RULES.phase CASE.json` prints one JSON object with an entry for each guarantee
and exits 0. The library function `decide(rules, case)` returns the same object.

    {"status": "release"}                    every way of filling the unsettled facts makes the condition true
    {"status": "withhold"}                   none does
    {"status": "hold", "needs": [NEED, ...]} some do and some do not

Only `release` means go. A hold lists each unsettled fact that still decides the guarantee, once.
A NEED carries `fact`, `source`, `owner`, the `unit` and `range` of a quantity, and whichever of
`latest`, `standing`, `atEvent` and `within` the fact line has. `reason` is absent when no record
counts, and otherwise one of:

    conflicting_evidence   the records that count disagree; observations holds two of them
    invalid_evidence       a record that counts has a value that is not valid for the fact
    expired_evidence       records count, and all are older than within N allows

`--explain` prints `{"actions": ..., "undeclaredSourceRecords": N}`, where N counts the case's
records for this subject, event and review whose source no fact line names. `--gate GUARANTEE`
prints the same output and exits 0 when that guarantee is released and 2 otherwise; a name the
file does not declare is refused. The library function `gate(rules, case, guarantee)` returns
`true` only on release and throws for an undeclared name.

0.4.1 prints the same statuses and names the same facts. It has no `reason`, `--explain` or `--gate`.

## compare and check

`phaseline compare OLD.phase NEW.phase` prints one JSON object and exits 0. `check` prints the same
bytes and exits 0 when the status is `preserved` and 2 when it is `review`.

    {"status": "preserved" | "review", "changes": [CHANGE, ...], "bindings": [BINDING, ...]}

`preserved` means both lists are empty. A CHANGE has all of `id`, `kind`, `witness`, `before` and
`after`, in one of five shapes:

| kind | witness | before | after |
|---|---|---|---|
| `changed` | an input | `true` or `false` | the opposite |
| `added` | an input | `"absent"` | `true` |
| `added` | `null` | `"absent"` | `false` |
| `withdrawn` | an input | `true` | `"absent"` |
| `withdrawn` | `null` | `false` | `"absent"` |

An input gives one value for each fact the guarantee reads in either file, and is `{}` when it
reads none. The two files really answer differently on it. It is the first such input when
quantities are listed first, then yes/no facts the old file does not read, then the others, each
group by name, taking `false` before `true` and smaller numbers first; a quantity is shown at the
first number of the stretch between two thresholds. No claim is made that it is the smallest or
shortest input by any other measure. `witness` is `null` when the added or withdrawn guarantee is
true on no input.

A BINDING is `{"id", "before", "after"}` for a fact whose source, owner or record-selection
words differ, or that only one file declares; a side is `null` when that file has no fact line
for it. Each side shows the fact line's source, owner, unit, range and words. An edit that changes
only a source or an owner gives `review` with empty `changes`.

The command adds `"warnings"` when a newly read fact has no fact line and either was a guarantee
in the old file or is one edit away from a known name: one character added, dropped, changed or
swapped with its neighbour, both names at least three characters long. The library and the service
do not add it.

compare refuses a pair in which a fact changes its unit or range, or one RECORD.FIELD and ROLE
changes its fact name. Those need a migration that is stated outside the rule files.

`compare --directions` prints `{"status", "guarantees", "bindings"}` with the same status and
bindings and one entry per change: `{"id", "kind", "inputs", "lost": {"count", "witness"},
"gained": {"count", "witness"}}`. Counts are exact decimal text over the declared domain. 0.4.1
and 0.5.0-rc.54 do not have it.

## Refusals

A command that cannot read its input prints nothing on stdout, prints one line on stderr and exits 1:

    {"status":"hold","reason":"..."}

The reason is for a person. Its wording changes between versions and is not part of this
contract; exit 1, the empty stdout and `"status":"hold"` are. This covers a file that is missing
or is a directory, text that is not a rule file, a case that is not valid JSON or has other or
repeated fields, a record with a date string or a missing field, a comparison beyond the work
limits, and a mistaken command. A library function throws an `Error` with the same reason. The
service answers with a status other than 200 and the same body.

## Exit codes

| Code | Meaning |
|---|---|
| 0 | The command answered. For `check`, the files are preserved. For `decide --gate`, the guarantee is released. |
| 2 | `check`: review. `decide --gate`: held or withheld. Other commands: the answer is a hold or a difference, as their README section says. |
| 1 | Refused: a mistaken command or unreadable input. |

`compare` and plain `decide` exit 0 whatever they report. Read the JSON.

## Library

    import {decide, gate, compare, directions, serve} from "@verifyrun/phaseline";

`index.d.ts` types every result shown here, and a strict TypeScript build refuses code that reads
a witness before testing it for `null` or treats `"absent"` as a yes-or-no. The modules the README
names for embedding are imported by file, for example
`@verifyrun/phaseline/guarded-receiver.mjs`; they have no type declarations. Every other file is
importable too, as in 0.4.1 and 0.5.0-rc.54, and still exports every name those versions exported
from it. Those files are how the commands and the packaged checks are built; this document does
not hold them fixed.

## What this does not establish

Phaseline answers about a declared finite case: the rule files, the records and the models it is
given. The application that calls it establishes the rest.

- **Who wrote a record.** `by` is read as given. Nothing here authenticates a source or its owner.
- **That the case is complete.** A record that was not supplied is read as absent. A count of
  zero undeclared sources does not show that every relevant source was supplied.
- **That a rule file is the one in force.** compare and decide read the text they are handed.
- **That a signed map is complete.** carry checks a bridge's signature against the key the caller
  pins, and its dates, receipt and codebooks. A signed map that lists only some successors yields
  a code under that premise, and an independent current record can say the opposite.
- **That anything was delivered.** A matching hash, an unchanged output or a quoted plan is not a
  receipt. The handoff commands report a delivery only from a record signed by the enrolled
  receiver, and report `occurrence_unknown` when only the current content matches.
- **Inputs outside the declared domain.** Counts and witnesses cover the declared facts and
  ranges. They do not say how often an input occurs.

## Compatibility

- **0.4.1.** Every rule file and case 0.4.1 reads gets the same status, the same named facts,
  the same witness and the same exit code from 0.5.0, with these differences: a need says why
  (`reason`, `observations`); a broken case or record that 0.4.1 read as missing is refused; the
  wording of refusals and of help changed. 0.5 also reads what 0.4.1 refused: a fact line without
  `missing hold_dependents`, a note line, and longer conditions and files. A native ES module
  import of the package fails on 0.4.1 and works on 0.5.
- **0.5.0-rc.54.** The same bytes and exit codes for compare, check and decide. capture, carry
  and encode changed as CHANGELOG.md describes, and the TypeScript types were corrected.

Phaseline follows semantic versioning. Before 1.0 a minor version may change behavior, and each
such change is listed in CHANGELOG.md as **Changed behavior**.
