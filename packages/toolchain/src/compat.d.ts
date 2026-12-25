export type OxcTsuiCompatibilityState =
  | "missing"
  | "replaceable"
  | "active"
  | "stale"
  | "collision";

export interface OxcTsuiCompatibilitySlot {
  readonly name: "oxc-parser" | "oxlint" | "oxfmt";
  readonly capability: "parser" | "lint" | "format";
  /** The command name the slot's package publishes, or null for the parser slot. */
  readonly binary: "oxlint" | "oxfmt" | null;
  readonly path: string;
  readonly state: OxcTsuiCompatibilityState;
  /**
   * Why a `collision` slot is left alone. `direct-dependency` is the project's
   * own official package; `setup` works around it and the report explains it.
   * The other kinds are trees the bridge no longer owns and `setup` refuses.
   */
  readonly collision?:
    | "direct-dependency"
    | "foreign-package"
    | "reinstalled-over-facade"
    | "facade-without-backup";
  /** What occupies a `collision` slot, as its own package.json names it. */
  readonly occupant?: { readonly name: string | null; readonly version: string | null };
  readonly replacedPackage?: {
    readonly name: string;
    readonly version: string;
  };
}

/**
 * The editor slot is not a package. It is the single `oxc.path.oxlint` key in
 * the project's own `.vscode/settings.json`, written only when
 * `node_modules/.bin/oxlint` belongs to another tool.
 *
 * - `unnecessary` — the ordinary lookup already reaches this package.
 * - `missing` — needed, and the key is absent.
 * - `active` — the key points into this package.
 * - `stale` — this package wrote the key and it no longer resolves here.
 * - `collision` — the key is set to something else and is left untouched.
 * - `unreadable` — the settings file is not a single top-level JSON object.
 */
export type OxcTsuiEditorSlotState =
  | "unnecessary"
  | "missing"
  | "active"
  | "stale"
  | "collision"
  | "unreadable";

export interface OxcTsuiEditorSlot {
  readonly name: "oxc.path.oxlint";
  readonly capability: "editor";
  readonly key: "oxc.path.oxlint";
  /** Absolute path of the project's `.vscode/settings.json`. */
  readonly path: string;
  /** The value this package would write. */
  readonly value: string;
  readonly state: OxcTsuiEditorSlotState;
  readonly currentValue?: string | null;
  readonly linterShim: {
    readonly path: string;
    readonly target: string | null;
    readonly owner: "oxc-tsui" | "other" | "none" | "unknown";
    readonly resolvedBy:
      | "symlink"
      | "shim-text"
      | "compatibility-facade"
      | "unresolved"
      | "absent";
  };
}

export interface OxcTsuiCompatibilityOptions {
  readonly projectRoot?: string;
  readonly userAgent?: string;
  readonly dryRun?: boolean;
}

export interface OxcTsuiCompatibilityStatus {
  readonly projectRoot: string;
  readonly packageManager: "npm" | "pnpm" | "yarn" | "bun" | "unknown";
  readonly providerVersion: string;
  readonly selectedFrom: "dependencies" | "devDependencies" | "optionalDependencies";
  readonly slots: readonly OxcTsuiCompatibilitySlot[];
  readonly editorSlot: OxcTsuiEditorSlot;
}

export interface OxcTsuiSetupResult extends OxcTsuiCompatibilityStatus {
  readonly action: "preview" | "setup";
  readonly changed: readonly string[];
  readonly unchanged: readonly string[];
}

export interface OxcTsuiRemoveResult extends OxcTsuiCompatibilityStatus {
  readonly action: "preview-remove" | "remove";
  readonly removed: readonly string[];
}

export declare function findProjectRoot(start?: string): Promise<string>;
export declare function compatibilityStatus(
  options?: OxcTsuiCompatibilityOptions,
): Promise<OxcTsuiCompatibilityStatus>;
export declare function setupCompatibility(
  options?: OxcTsuiCompatibilityOptions,
): Promise<OxcTsuiSetupResult>;
export declare function removeCompatibility(
  options?: OxcTsuiCompatibilityOptions,
): Promise<OxcTsuiRemoveResult>;
export declare function formatCompatibilityReport(
  result:
    | OxcTsuiCompatibilityStatus
    | OxcTsuiSetupResult
    | OxcTsuiRemoveResult,
): string;
