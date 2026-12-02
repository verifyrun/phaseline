
/** One dated record about the subject. */
export interface CaseRecord {
  subject: string;
  /** When the event happened, or when a standing fact took effect. */
  at: number;
  /** When the record was written. */
  recorded: number;
  /** The source named in the rule file, such as "billing.active". */
  source: string;
  /** Who wrote it. A record from anyone but the declared owner is not used. */
  by: string;
  value: boolean | number;
}

/** Exactly these four fields. Any other field is refused. */
export interface Case {
  subject: string;
  at: number;
  asOf: number;
  records: CaseRecord[];
}

/** Where a fact's evidence comes from, as its fact line declares it. Optional words appear only when written. */
export interface Binding {
  /** record.field, such as "billing.active". */
  source: string;
  /** The role whose records count. */
  owner: string;
  /** The unit of a quantity. A fact with no unit is yes/no. */
  unit?: string;
  /** Inclusive bounds from "range min..max". */
  range?: [number, number];
  latest?: true;
  standing?: true;
  /** With standing: read what was in force at the request's own time. */
  atEvent?: true;
  within?: number;
}

/** One of the two contradictory records behind conflicting_evidence. at is present for a standing fact. */
export interface Observation {
  at?: number;
  recorded: number;
  value: boolean | number;
}

/** What a held guarantee still needs: the fact, its declared source and owner, and why the supplied records did not settle it. */
export interface Need extends Binding {
  fact: string;
  /** Absent when there is simply no record from the declared owner. */
  reason?: "conflicting_evidence" | "invalid_evidence" | "expired_evidence";
  /** Only with conflicting_evidence: the two contradictory observations. */
  observations?: [Observation, Observation];
}

/**
 * release: every way of filling the unrecorded facts satisfies the rule. withhold: none does.
 * hold: some do, and needs names each fact that still decides it. Only release means go.
 */
export type Action =
  | {status: "release" | "withhold"; needs?: undefined}
  | {status: "hold"; needs: Need[]};

/** One entry per declared guarantee. A name the rule file does not declare has no entry. */
export type Actions = Record<string, Action>;

/** Decide every guarantee in the rule file for one case. Throws an Error with a plain reason on bad input. */
export function decide(rules: string, subjectCase: Case): Actions;
export function decide(rules: string, subjectCase: Case, options: {explain: true}): {actions: Actions; undeclaredSourceRecords: number};
export function decide(rules: string, subjectCase: Case, options: {explain?: boolean}): Actions | {actions: Actions; undeclaredSourceRecords: number};

/** True only when the named guarantee is released. Throws if the rule file does not declare it. */
export function gate(rules: string, subjectCase: Case, guarantee: string): boolean;

/** One value for each fact the guarantee reads in either rule file. It is {} when the guarantee reads no fact. */
export type Witness = Record<string, boolean | number>;

/**
 * One guarantee whose answer differs between the two rule files. All five fields are always present.
 *
 * changed    both files declare it. witness is an input on which they answer differently;
 *            before and after are the two answers and are never equal.
 * added      only the new file declares it, so before is "absent". With a witness, the new
 *            guarantee is true on that input. witness is null (not undefined) and after is
 *            false when the new guarantee is true on no input.
 * withdrawn  only the old file declares it, so after is "absent". With a witness, the old
 *            guarantee was true on that input. witness is null and before is false when
 *            the old guarantee was true on no input.
 *
 * Test kind, or compare witness with null, before reading witness, before or after.
 */
export type Change =
  | {id: string; kind: "changed"; witness: Witness; before: boolean; after: boolean}
  | {id: string; kind: "added"; witness: Witness; before: "absent"; after: true}
  | {id: string; kind: "added"; witness: null; before: "absent"; after: false}
  | {id: string; kind: "withdrawn"; witness: Witness; before: true; after: "absent"}
  | {id: string; kind: "withdrawn"; witness: null; before: false; after: "absent"};

/**
 * One fact whose evidence source, owner, unit or record-selection words differ between the two
 * rule files. before is null when only the new file declares the fact; after is null when only
 * the old file does. They are never both null.
 */
export type BindingChange =
  | {id: string; before: Binding; after: Binding}
  | {id: string; before: null; after: Binding}
  | {id: string; before: Binding; after: null};

/**
 * What a rule edit changes. "preserved" means no guarantee and no evidence source changed: both
 * lists are empty. "review" means at least one list is not. An edit that changes only a source
 * or its owner gives "review" with empty changes and a populated bindings list.
 */
export interface Comparison {
  status: "preserved" | "review";
  changes: Change[];
  bindings: BindingChange[];
}

export function compare(oldRules: string, newRules: string): Comparison;

/** No input changed in this direction. */
export type NoInputs = {count: "0"; witness: null};

/**
 * How many inputs of the declared domain changed in one direction, and the first of them in the
 * order compare lists facts. count is exact decimal text, because a declared quantity range can
 * hold more inputs than a number carries. witness is null exactly when count is "0".
 */
export type InputCount = NoInputs | {count: string; witness: Witness};

/**
 * One changed guarantee read one way. inputs is the size of its declared domain: every
 * combination of the yes/no facts and every whole number in the range of each quantity that
 * either rule file's condition reads.
 *
 * lost    inputs the old file released and the new one does not: a promise taken away.
 * gained  inputs the new file releases and the old one did not: a new effect.
 *
 * An added guarantee loses nothing and a withdrawn one gains nothing. A changed one moves at
 * least one input, in one direction or both.
 */
export type GuaranteeDirections =
  | {id: string; kind: "changed"; inputs: string; lost: InputCount; gained: InputCount}
  | {id: string; kind: "added"; inputs: string; lost: NoInputs; gained: InputCount}
  | {id: string; kind: "withdrawn"; inputs: string; lost: InputCount; gained: NoInputs};

/**
 * The edit compare reports, counted in each direction. status and bindings are exactly
 * compare's, and guarantees has one entry for each entry of compare's changes, in the same
 * order. Every existing promise survives the edit when no entry has lost inputs; a change of
 * source or owner alone still gives "review" with no entries.
 */
export interface Directions {
  status: "preserved" | "review";
  guarantees: GuaranteeDirections[];
  bindings: BindingChange[];
}

/** Count what a rule edit takes away and what it adds. Throws wherever compare throws. */
export function directions(oldRules: string, newRules: string): Directions;

/** The running local service: a Node http.Server, described here without requiring @types/node. */
export interface PhaselineServer {
  address(): {address: string; family: string; port: number} | string | null;
  close(callback?: (error?: Error) => void): unknown;
}
/** Start the local service on 127.0.0.1. Port 0 picks a free port; read it from server.address(). */
export function serve(port?: number): Promise<PhaselineServer>;
