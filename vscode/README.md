# Hatcher Relay for VS Code

Download the VSIX from the [release](https://github.com/HatcherLabs/hatcher-relay/releases/latest). Choose **Extensions → Install from VSIX**. In a trusted local project select text and run **Hatcher Relay: Transfer Selection**. Review the prompt and folder. Confirm to open a terminal running the chosen Codex or Claude CLI. Its provider may receive the selection and charge for use. The prompt is visible to local process tools. No background discovery or automatic sending.

To build, copy lib/local.mjs and lib/transfer.mjs and lib/brief.mjs from the repository root into vscode/lib, copy LICENSE, then run npx @vscode/vsce package --no-dependencies in vscode.
