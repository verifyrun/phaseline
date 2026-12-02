import { compare } from "@verifyrun/phaseline";
const first = "fact ok from desk.ok owner lead missing hold_dependents\nguarantee admit when ok";
const second = first + "\nguarantee archive when false";
const changes = compare(first, second).changes;
for (const change of changes) {
  if (change.before === undefined || change.witness === undefined) continue;
  const previous: boolean = change.before;
  const inputs = Object.keys(change.witness);
  console.log({ previous, inputs });
}
