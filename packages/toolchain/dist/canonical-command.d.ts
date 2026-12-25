export type OxcTsuiCanonicalCommand = "oxlint" | "oxfmt";

export interface OxcTsuiCanonicalDecisionKept {
  readonly command: OxcTsuiCanonicalCommand;
  readonly owner: "@markless/oxc";
  readonly reason: "no-project-manifest" | "not-directly-declared" | "compatibility-facade";
  readonly projectRoot: string | null;
  readonly officialRoot?: string;
}

export interface OxcTsuiCanonicalDecisionDeferred {
  readonly command: OxcTsuiCanonicalCommand;
  readonly owner: "project";
  readonly reason: string;
  readonly projectRoot: string;
  readonly officialRoot: string;
  readonly officialVersion: string | null;
  readonly binPath: string;
}

export type OxcTsuiCanonicalDecision =
  | OxcTsuiCanonicalDecisionKept
  | OxcTsuiCanonicalDecisionDeferred;

export interface OxcTsuiCanonicalOptions {
  readonly cwd?: string;
}

export declare function decideCanonicalCommand(
  command: OxcTsuiCanonicalCommand,
  options?: OxcTsuiCanonicalOptions,
): Promise<OxcTsuiCanonicalDecision>;

export declare function providedArguments(args: readonly string[]): string[];

export declare function usesNodeInterpreter(path: string): Promise<boolean>;

export declare function deferralNotice(
  decision: OxcTsuiCanonicalDecision,
  args: readonly string[],
): string | null;

export interface OxcTsuiRunOfficialOptions {
  readonly spawn?: typeof import("node:child_process").spawn;
}

export declare function runOfficialCommand(
  decision: OxcTsuiCanonicalDecisionDeferred,
  options?: OxcTsuiRunOfficialOptions,
): Promise<void>;
