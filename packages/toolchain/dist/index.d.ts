export interface OxcTsuiToolchain {
  readonly name: "@markless/oxc";
  readonly language: "tsui";
  readonly extensions: readonly [".tsui"];
  readonly capabilities: readonly ["parser", "lint", "format", "languageServer"];
}

export declare const toolchain: Readonly<OxcTsuiToolchain>;
