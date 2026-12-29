# Hatcher Relay

Take selected messages from Claude Code into Codex, or bring work back the other way. Review the exact text first. Start a fresh conversation with the context you chose.

**[Download the offline app](https://github.com/HatcherLabs/hatcher-relay/releases/latest/download/Hatcher-Relay.html)** · [CLI](#command-line) · [Examples](examples) · [MIT](LICENSE)

![Reviewing a Claude Code conversation before copying a handoff for Codex](docs/preview.png)

## Open the app

1. Save **Hatcher-Relay.html** from the [latest release](https://github.com/HatcherLabs/hatcher-relay/releases/latest) and open it in a browser. No server, extensions, account or API keys are needed. Try **Load example**.
2. Drop a session file or paste notes. Relay detects common Claude Code and Codex JSONL formats. For plain notes, set the direction with the swap button.
3. Select the messages you want, choose a character budget and edit the preview. If a conversation is long, inspect omissions before copying.
4. Use **Copy for Codex** or **Copy for Claude Code** and paste into a new session in the intended project. The download button saves Markdown instead.

Relay leaves the original conversation alone. It does not reconstruct native session history, transfer running processes, move code, grant permissions or call a model to summarize text.

## Finding a conversation

| Source | Typical folder | Windows Explorer shortcut |
|---|---|---|
| Claude Code | `~/.claude/projects/` | `%USERPROFILE%\.claude\projects` |
| Codex | `~/.codex/sessions/` | `%USERPROFILE%\.codex\sessions` |

Look for a recent JSONL file for your project. Locations vary by profile, version and operating system. WSL and Windows can have separate homes. If no transcript is available, paste a task description and a few key decisions.

## Command line

The optional CLI uses Node.js 22+ with no npm dependencies. Run these examples from a clone.

```sh
git clone https://github.com/HatcherLabs/hatcher-relay.git
cd hatcher-relay
node relay.mjs preview examples/claude.jsonl --to codex
node relay.mjs preview examples/codex.jsonl --to claude
node relay.mjs preview examples/claude.jsonl --list-messages
node relay.mjs preview examples/claude.jsonl --select 1,4 --limit 6000 --out ../review.md
```

For your own project, run the script by absolute path **from that project's trusted worktree**. Use `list` to see recent matching paths, then pick a file explicitly.

```sh
node /path/to/relay.mjs list --from claude
node /path/to/relay.mjs list --from codex
node /path/to/relay.mjs start /path/to/session.jsonl --to codex
```

Only `start` launches a destination. It shows the prompt and executable, requires an interactive terminal and waits for you to type **SEND**. Any other reply cancels. The installed agent receives the text as a command-line argument, which other local processes may see. The agent can send it to its provider and use its configured permissions. Use a trusted terminal, project and executable. If you prefer to edit the draft first, use the browser and paste it manually. Launch is limited to 16,000 characters.

`list` respects CODEX_HOME and CLAUDE_CONFIG_DIR. It inspects the first 128 KiB of up to 500 recent JSONL files from a bounded directory scan and returns up to 20 paths whose recorded working directory is in the current Git project. It can miss older sessions or records with missing or late directory metadata. Other commands do not scan your session folders.

## Transfer with Git evidence

Relay also reads and writes the `hatcher.task.v1` format used by [Hatcher Agent Skills](https://github.com/HatcherLabs/agent-skills). This path works from a trusted checkout with a commit. Save outside the worktree in a fresh private folder. The sample below uses synthetic GitHub data.

```sh
node relay.mjs save examples/task.json --out ../relay-checkpoint
node relay.mjs check ../relay-checkpoint/handoff.json --runs examples/runs.json
node relay.mjs preview ../relay-checkpoint/handoff.json --to codex --runs examples/runs.json
```

The example finds two matching workflow runs with different outcomes. A matching commit alone cannot identify the original run. The CLI reports ambiguity and never retries the workflow. Review the saved repository name before using `check FILE --live`, which performs a read-only request via an authenticated GitHub CLI. Check the returned JSON even on exit 0.

A saved record can flag a different checkout, commit, branch, index or unstaged and untracked changes. A mismatch prevents `start` with that record. Git fingerprints are a local comparison, not a backup or proof of authenticity. A raw transcript has no Git fingerprint. The offline HTML app treats saved tasks as notes and cannot inspect the worktree.

## Data handling and tradeoffs

- The HTML file runs locally, makes no external requests and does not use browser storage. Clearing the app does not clear downloaded files or your clipboard.
- The parser extracts supported user and assistant text blocks. It skips dedicated tool, reasoning and system records. Text pasted manually or quoted by a participant may contain private information or instructions. Review every handoff. Pattern filters can miss secrets or mask benign text.
- UTF-8 inputs up to 64 MiB are supported. Native log formats can change. If Codex records both event and response streams, Relay picks the stream with more eligible entries, preferring responses on a tie. Malformed lines are counted. The selector keeps the first and most recent 499 entries, selecting the first and latest nine by default for long sessions.
- Character budgets are measured in JavaScript string units, not model tokens. Oversized selections keep both ends and show a truncation marker. Manual edits replace the generated text. No private history is bundled with the examples.
- The app and CLI are independent community tools by [Hatcher Labs](https://github.com/HatcherLabs). No affiliation with OpenAI or Anthropic is implied.

## Development

Edit the shared parser in `lib/transfer.mjs` and the page in `web/`. Run `npm run build` to regenerate the single-file app, then `npm test` and `npm run demo`. The test suite checks the generated file, parser, project matching, CLI, Git drift and workflow evidence using synthetic inputs.

The Git and GitHub helpers in `vendor/agent-skills` come from [HatcherLabs/agent-skills at 098edc3](https://github.com/HatcherLabs/agent-skills/tree/098edc3cfd0a18db0e323cd46f52bec77a7d1f35/core) under the included MIT license.

Contributions are welcome. For parser issues, include a **synthetic** minimal example with the same record structure and the expected visible text. Never attach a real conversation, credentials or private logs.
