export function scriptNode() {
  return process.env.TSUI_SCRIPT_NODE ?? process.execPath;
}
