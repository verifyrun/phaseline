// This file must not compile. It is the narrowing the 0.5.0-rc.54 types allowed: with those types
// it built cleanly and then threw a TypeError on the added guarantee below, whose real change is
// {id: "archive", kind: "added", witness: null, before: "absent", after: false}.
// scripts/expect-rejected.mjs requires the compiler to reject exactly the marked lines.
import {compare} from "@verifyrun/phaseline";

const issued = "fact a from desk.a owner lead\nguarantee admit when a\n";
const amended = issued + "guarantee archive when false\n";

for (const [older, newer] of [[issued, amended], [amended, issued]] as const) {
  for (const change of compare(older, newer).changes) {
    if (change.witness !== undefined) console.log(Object.keys(change.witness)); // rejected: TS2769
    if (change.before !== undefined) { const before: boolean = change.before; console.log(before); } // rejected: TS2322
    if (change.after !== undefined) { const after: boolean = change.after; console.log(after); } // rejected: TS2322
  }
}
