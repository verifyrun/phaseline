# Qualification of compare and decide across releases

Three programs, none of which imports the package. Each takes the path of an installed command.

    python3 tests/qualification/established.py replay /path/to/consumer/node_modules/.bin/phaseline tests/qualification/established-0.4.1.json
    python3 tests/qualification/established.py replay /path/to/consumer/node_modules/.bin/phaseline tests/qualification/established-0.5.0-rc.54.json
    python3 tests/qualification/examine.py /path/to/consumer/node_modules/.bin/phaseline --grammar 0.5

`scripts/test-package.sh` runs all three against the packed archive it installs.

## What the published commands print

`established.py` runs a fixed corpus of commands in a newly created directory and compares exit
code, stdout and stderr, byte for byte, with what a published version printed. The corpus covers
compare, check and decide on reworded and changed conditions, quantities with units, owner-only and
source-only edits, added and withdrawn guarantees, 25 record states for each of six rule forms,
refusals, the samples `init` copies, and analyze, retain, challenge, book, capture and carry. The
0.5 corpus adds record-selection words with dated histories, ranges, `--explain`, `--gate`, the
explicit solvers and the newer samples.

| Recording | Made from | Invocations |
|---|---|---|
| `established-0.4.1.json` | `@verifyrun/phaseline@0.4.1` from npm, `sha512-ux+G+JFKagZksW7nAHSVVR8yBY7eyNQtusshdUcODIHFgXSL7e7tH1g7fkHbjO6jBdN8GTsUgyvkBkPg7rcV/Q==` | 510 |
| `established-0.5.0-rc.54.json` | `@verifyrun/phaseline@0.5.0-rc.54` from npm, `sha512-Gmtcm7aP21cI1de8s23HvW6sQt1iR7Z8Dt+nDd8+ANxYrJPxUk/tZ7lhqiRXPNkzg6OxYOithDcqtFhTcAQJiA==` | 639 |

Both were recorded on Node 22.23.5 with `established.py record`, and each published version replays
its own recording with every invocation identical.

A candidate may differ from a recording only where `ACCOUNTED` in `established.py` names the
invocation and the relation that must then hold. Anything else fails, and so does a named
invocation that prints the same bytes after all. For 0.5.0:

| Against | Identical | Accounted | What the accounted ones are |
|---|---|---|---|
| 0.4.1 | 378 of 510 | 132 | 48 refusals reworded, still exit 1 with `hold` on stderr · 14 inputs 0.4.1 refused and 0.5 reads · 7 broken cases or records 0.4.1 read as missing and 0.5 refuses · 60 holds whose need now says why · help and version text |
| 0.5.0-rc.54 | 631 of 639 | 8 | help and usage text gain the `--directions` line · a carry hold on conflicting records shows them · version text |

To record from another published version, install it by name into a new empty project and run
`established.py record CLI OUT.json --grammar 0.4` or `--grammar 0.5`.

## An independent reader and SQLite

`reference.py` reads the documented rule grammar, evaluates a condition, works out what a case's
records establish under each documented way of selecting records, and decides by trying every value
left open. `examine.py` drives the command and holds it to that reader:

- **Twins.** 70 rule files, each against a rewording (operands reordered, De Morgan, a doubled
  `not`, `unless` for `and not`, thresholds restated, fact lines reordered), a material edit, an
  owner-only edit and a source-only edit. Whether a twin means the same is judged by deciding
  every input, never by how it was produced. Each reported witness must really separate the two
  files, `check` must print the same bytes with exit 0 or 2, and unreadable text must be refused
  with exit 1, an empty stdout and one `hold` line on stderr.
- **Records.** One rule file with only the case records varied: true, false, absent, another
  owner, conflicting, another subject, another event, written after the review or before the
  event, and not a valid value; then a quantity at every number near its thresholds.
- **Dated.** Standing approvals and withdrawals with their original dates: 44 histories at six
  request and review times under each of the seven ways of selecting records.
- **SQL.** Two editions of one rule, each written by hand as a condition and as SQL. SQLite
  executes the SQL on all 808 inputs of the declared domain. The command must decide every
  complete input as SQLite computes it, its witness must be a row on which SQLite's two answers
  differ, `--directions` must equal SQLite's `COUNT(*)` in each direction, and with records removed
  it may release only if SQLite releases every way of filling them in.

`--grammar 0.4` keeps to what 0.4.1 reads, so the same expectations run on two releases. On Node
22.23.5 the examiner passes on 0.4.1 (825 commands), 0.5.0-rc.54 (1,090) and 0.5.0 (1,371).

## Limits

These programs examine a declared finite case through the command line. They do not establish who
may write a record, that a case contains every relevant record, or that anything was delivered.
