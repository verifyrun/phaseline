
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
  /** conflicting_evidence, invalid_evidence or expired_evidence; absent when there is simply no record. */
  reason?: string;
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
}

export type Actions = Record<string, Action>;

/** Decide every guarantee in the rule file for one case. Throws an Error with a plain reason on bad input. */
export function decide(rules: string, subjectCase: Case): Actions;
export function decide(rules: string, subjectCase: Case, options: {explain: true}): {actions: Actions; undeclaredSourceRecords: number};
export function decide(rules: string, subjectCase: Case, options: {explain?: boolean}): Actions | {actions: Actions; undeclaredSourceRecords: number};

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

/** Check exact destination text across up to seven Boolean settings of a trusted, isolated fixture. */
export function inquireOutput(settings: string[], measure: (configuration: Readonly<Record<string, boolean>>, readBoolean: (name: string) => boolean) => string,
  proposed: string, access: {known: Record<string, boolean>; readable: string[]; budget: number}):
  {scope: "declared_boolean_settings"; configurations: number} & (
    {status: "decided"; matches: boolean} | {status: "ask"; setting: string} |
    {status: "hold"; reason: "over_budget" | "indistinguishable" | "setting_limit"} |
    {status: "hold"; reason: "undeclared_setting"; setting: string});

export interface RunBinding { run: string; release: string; subject: string }
export interface ProducerReceipt extends RunBinding {
  step: number; output?: string; tool?: string; installation?: string;
}
/** Attribute a surviving symptom to the stage and installation observed on this exact run. */
export function traceProducer(event: RunBinding & {before: string; after: string; steps: number},
  receipts: ProducerReceipt[], hasSymptom: (text: string) => boolean):
  {status: "absent" | "preexisting"} |
  {status: "ask"; step: number; field: "output" | "tool" | "installation"; tool?: string} |
  {status: "hold"; reason: "conflicting_receipts"; step: number; field: string} |
  {status: "traced"; step: number; tool: string; installation: string};

/** Inspect the named root manifests and their actual local Node CommonJS installations on this invocation. */
export interface DependencyObservation {
  root: string; declarations: Record<string,string>; installed: {name:string; version:string; path:string} | null;
  hasManifest?: boolean; manifestReads: number; resolutionAttempts: number; resolves?: boolean; resolutionError?: string; error?: string;
}
export function inquireDependency(roots:string[], name:string, demand:"resolves"|"version"):
  {status:"ask"; field:"executing_workspace"|"workspace_evidence"; roots:string[]; observations:DependencyObservation[]} |
  {status:"decided"; answer:boolean|{name:string;version:string}|null; observations:DependencyObservation[]};

export type ConfigValue = string | number | boolean | null;
export interface RunConfigReceipt extends RunBinding {
  outcome:"passed"|"failed"; config:string|null; values:Record<string, ConfigValue>;
}
export function inquireRunConfig(target:RunBinding, field:string, read:(target:RunBinding)=>RunConfigReceipt[]):
  | {status:"decided"; config:string|null; value:ConfigValue}
  | {status:"no_failure"}
  | {status:"ask"; field:string; config?:string|null}
  | {status:"hold"; reason:"conflicting_receipts"};

/** Choose the next authorized source or needed human question in the supplied finite model. */
export function nextEvidence(source:string, question:string,
  model:{histories:{id:string; facts:Record<string,boolean|number>}[]},
  access:{fields:string[]; known?:Record<string,boolean|number>; unavailable?:string[]; budget:number}):
  | {status:"read"|"ask"; fact:string; source:string; owner:string}
  | {status:"decided"; answer:boolean}
  | {status:"hold"; reason:"outside_model"|"budget"|"indistinguishable"};

export interface EvidenceStep {fact:string; source:string; owner:string}
export function resolveRunEvidence(source:string, question:string,
  model:Parameters<typeof nextEvidence>[2], access:{target:RunBinding; fields:string[];
    known?:Record<string,boolean|number>; budget:number;
    read:(step:EvidenceStep,target:RunBinding)=>(RunConfigReceipt & {source:string;owner:string})[]}):
  ({status:"ask";fact:string;source:string;owner:string} | {status:"decided";answer:boolean} |
   {status:"hold";reason:"budget"|"outside_model"|"indistinguishable"|"run_outcome_mismatch"|"conflicting_receipts"})
  & {reads:(EvidenceStep & {status:"ask"|"decided"|"hold"|"no_failure"})[]};

export interface ChangeTarget extends RunBinding {request:string; actor:string}
declare const registeredRequests:unique symbol;
export interface RequestForms { readonly [registeredRequests]:true }
export type RequestForm=string|{words:readonly (readonly string[])[]};
export function compileRequestForms(edits:Record<string,readonly RequestForm[]>,options?:{ignoreCase?:boolean}):RequestForms;
export function withRequestedChange<T>(target:ChangeTarget, edits:Record<string,readonly RequestForm[]>|RequestForms, host:{
  readRequest:(target:ChangeTarget)=>(ChangeTarget & {text:string}) | null;
  readSelections:(request:ChangeTarget & {text:string})=>readonly (ChangeTarget & {text:string;change:string|null})[];
  decide:(verifiedChange:string)=>T;
}): {status:"bound";change:string;basis:"operator_selection"|"registered_text"|"registered_expression";result:T} |
    {status:"ask";field:"requested_change";reason:"missing_original"|"conflicting_selection"|"unconfirmed_edit"} |
    {status:"ask";field:"requested_change";reason:"ambiguous_text";candidates:string[]};

export interface MeaningTarget extends ChangeTarget {input:string;ruleEdition:string}
export interface MeaningSource {id:string;ruleEdition:string; subject:string; release:string; version:string; permitted:boolean; cost:number; coverage:"complete"|"witness"}
type SourceRead=Readonly<Omit<MeaningSource,"permitted">>;
type MeaningReceipt={source:string;ruleEdition:string;version:string;target:MeaningTarget} & (
  {status:"ok";coverage:"complete"|"witness";values:readonly string[]}|{status:"unavailable"});
export function resolveSourceMeanings(target:MeaningTarget,sources:readonly MeaningSource[],access:{
  budget:number;preference?:readonly string[];read:(source:SourceRead,target:Readonly<MeaningTarget>)=>MeaningReceipt;
  eligible?:(value:string)=>boolean;
}):({coverage:"complete"|"witness"}|{coverage:"unknown";reason:"missing_rule_edition"|"foreign_receipt"|"invalid_receipt"|"conflict"|"incomplete"}) &
   {values:string[];spent:number;reads:string[]};

export interface EditionRequest extends ChangeTarget {input:string}
export type AuthorityNode = {id:string; edition:string} | {id:string; links:readonly string[]};
export type AuthorityReceipt = {source:string;version:string;target:EditionRequest} & (
  {status:"unavailable"} | {status:"complete";root:string|null;nodes:readonly AuthorityNode[]});
export function discoverGoverningEdition(target:EditionRequest, access:{
  source:string;version:string;cost:number;budget:number;maxEntries:number;
  read:(bound:Readonly<EditionRequest>)=>AuthorityReceipt;
}): {status:"resolved";target:MeaningTarget;root:string;spent:number} |
    {status:"hold"|"ask";reason:string;editions:string[];spent:number};

export interface GovernedDatabase {
  exec(sql:string):unknown;
  prepare(sql:string):{get(...params:any[]):any;run(...params:any[]):unknown};
}
export function createGovernedReceiver<DB extends GovernedDatabase>(db:DB, host:{
  source:string;version:string;maxEntries:number;maxBytes:number;
  read:(db:DB,target:Readonly<EditionRequest>)=>AuthorityReceipt;
  policy:(db:DB,target:Readonly<MeaningTarget>,root:string)=>{target:MeaningTarget;root:string;allowed:boolean}|null;
  grant:(db:DB,target:Readonly<MeaningTarget>,root:string)=>{target:MeaningTarget;root:string;allowed:boolean}|null;
  render:(db:DB,target:Readonly<MeaningTarget>,root:string)=>Uint8Array;
}):(request:EditionRequest,budget:number)=>{status:"recorded"|"applied"|"declined"|"hold"|"ask";editions:string[];spent:number;root?:string;reason?:string;digest?:string};
