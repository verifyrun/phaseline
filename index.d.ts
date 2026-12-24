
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

export interface Need {
  fact: string;
  source: string;
  owner: string;
  /**
   * Why the fact is still needed. Absent when no record from the source was offered for this case.
   * conflicting_evidence, invalid_evidence, expired_evidence: the owner's readable records do not settle it.
   * untimely_evidence: the owner's record exists but cannot be read at this review.
   * wrong_owner_evidence: only records signed by someone other than the owner were offered.
   */
  reason?: string;
  /** With every reason but conflicting_evidence: each record offered for the fact whose value was not used, without that value. */
  setAside?: {by: string; at: number; recorded: number; why: "wrong_owner" | "recorded_after_review" | "recorded_before_event" | "not_yet_effective" | "older_than_within" | "invalid_value"}[];
  standing?: boolean;
  /** With standing: read what was in force at the request's own time. */
  atEvent?: boolean;
  latest?: boolean;
  within?: number;
  observations?: {at?: number; recorded: number; value: boolean | number}[];
}

export interface Action {
  /** release: every way of filling the unrecorded facts satisfies the rule. withhold: none does. hold: some do. */
  status: "release" | "withhold" | "hold";
  needs?: Need[];
  /** With the witness option, on a hold: the checker cannot decide for want of information. */
  verdict?: "refuse_info";
  /** With the witness option, on a hold: two ways of filling the open facts that keep every value read and decide differently. Neither is a record or a permission. */
  witness?: {release: Record<string, boolean | number>; withhold: Record<string, boolean | number>};
}

export type Actions = Record<string, Action>;

/** Decide every guarantee in the rule file for one case. Throws an Error with a plain reason on bad input. */
export function decide(rules: string, subjectCase: Case, options?: {explain?: false; witness?: boolean}): Actions;
export function decide(rules: string, subjectCase: Case, options: {explain: true; witness?: boolean}): {actions: Actions; undeclaredSourceRecords: number};
export function decide(rules: string, subjectCase: Case, options: {explain?: boolean; witness?: boolean}): Actions | {actions: Actions; undeclaredSourceRecords: number};

/** True only when the named guarantee is released. Throws if the rule file does not declare it. */
export function gate(rules: string, subjectCase: Case, guarantee: string): boolean;

export interface Change {
  id: string;
  kind: string;
  /** An input on which the two rule files differ. */
  witness?: Record<string, boolean | number>;
  before?: boolean;
  after?: boolean;
}

/** What a rule edit changes. "preserved" means no guarantee and no evidence source changed. */
export function compare(oldRules: string, newRules: string): {status: "preserved" | "review"; changes: Change[]; bindings: unknown[]};

/** Start the local service on 127.0.0.1. Port 0 picks a free port; read it from server.address(). */
/** The running local service: a Node http.Server, described here without requiring @types/node. */
export interface PhaselineServer {
  address(): {address: string; family: string; port: number} | string | null;
  close(callback?: (error?: Error) => void): unknown;
}
export function serve(port?: number): Promise<PhaselineServer>;
