# Changelog

Phaseline follows semantic versioning. Before 1.0, a minor version may change behavior;
each change that can alter an existing result is marked **Changed behavior**.

## 0.5.0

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

### Migrating TypeScript code from 0.5.0-rc.54
- Code that read witness, before or after without first testing kind, or comparing witness
  with null, stops compiling. That code could already fail at run time; add the test.
- Change is a type alias, not an interface. Replace `interface X extends Change` with an
  intersection type.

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
