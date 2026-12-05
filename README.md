<p align="center">
  <a href="https://wunderlust.xyz/connect?utm_source=github&utm_campaign=guerrilla-init">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="assets/banner-dark.png">
      <img alt="Wunderlust init: one command, your agent gets taste" src="assets/banner-light.png" width="100%">
    </picture>
  </a>
</p>

<p align="center">
  <b>Add the free Wunderlust MCP server to Claude Code, Cursor and Codex with one command.</b>
</p>

<p align="center">
  <a href="https://wunderlust.xyz/connect?utm_source=github&utm_campaign=guerrilla-init">Connect page</a> ·
  <a href="https://github.com/wunderlustxyz/design-md">DESIGN.md styles</a> ·
  <a href="https://wunderlust.xyz?utm_source=github&utm_campaign=guerrilla-init">wunderlust.xyz</a>
</p>

```bash
npx github:wunderlustxyz/init
```

[Wunderlust](https://wunderlust.xyz?utm_source=github&utm_campaign=guerrilla-init) is a hand-picked library of design inspiration. Its MCP server lets your coding agent search it while it builds, so it can start from real sites instead of the usual default look. The server is free and needs no sign-in.

This tool finds the agents you use, shows you the exact change, asks, and then makes it. Nothing else.

## Try it

After it finishes, restart your agent and ask for something with taste:

> Find me a landing page with editorial type, use wunderlust

Then [claim your @handle](https://wunderlust.xyz/connect?utm_source=github&utm_campaign=guerrilla-init). Early Member badges go to the first accounts, while spots last.

## What it changes

Wunderlust is added as a remote server at `https://wunderlust.xyz/api/mcp` (streamable HTTP, no auth). That is the only thing written.

| Agent | What happens | Where | Docs |
|---|---|---|---|
| Claude Code | Runs `claude mcp add --transport http --scope user wunderlust https://wunderlust.xyz/api/mcp`. If the `claude` command is not installed, adds the same entry to `mcpServers` in the config file. | `~/.claude.json` (with `--project`: `.mcp.json`) | [Claude Code MCP](https://code.claude.com/docs/en/mcp) |
| Cursor | Adds `"wunderlust": { "url": "https://wunderlust.xyz/api/mcp" }` to `mcpServers`. | `~/.cursor/mcp.json` (with `--project`: `.cursor/mcp.json`) | [Cursor MCP](https://cursor.com/docs/context/mcp) |
| Codex | Adds a `[mcp_servers.wunderlust]` table with the `url`. | `~/.codex/config.toml`, or `$CODEX_HOME/config.toml` if set (with `--project`: `.codex/config.toml`) | [Codex MCP](https://developers.openai.com/codex/mcp) |

Only those three are supported for now. A client is only listed if its format is documented, so nothing here is a guess.

Notes:

- **Claude Code project scope** asks you to approve a project `.mcp.json` the first time you open the project.
- **Codex project config** is only read for projects you have marked as trusted.
- **JSON files** are saved with standard formatting. Your other servers and settings keep their values, but spacing inside the file can change. The backup keeps the original.

## Safety promises

- **It asks first.** You see the file or command and a diff, then answer y or N for each agent. `--yes` skips the question.
- **It backs up first.** Any file it edits is copied to `file.bak-<timestamp>` before the change.
- **It never clobbers.** Your other servers, keys and comments stay as they are. A file that is not valid JSON is left alone. If a `wunderlust` entry already points somewhere else, it is left alone too.
- **It is idempotent.** Run it twice and you still have one entry.
- **It is easy to undo.** `--uninstall` removes only the Wunderlust entry.
- **No telemetry.** No tracking, no analytics, no accounts.
- **No network, except one optional check.** `--check` sends a single MCP `initialize` request to `https://wunderlust.xyz/api/mcp` and prints the answer. Nothing else ever goes over the network.
- **No dependencies.** Plain Node 18 or newer, about 400 lines you can read in a few minutes.

## Options

```
--client <name>   claude, cursor or codex (repeat or use commas). Default: every one found.
--project         Write to this project instead of your user config.
--dry-run         Show exactly what would change, write nothing.
--yes, -y         Do not ask before writing.
--uninstall       Remove the Wunderlust server again.
--check           Send one MCP initialize request to the server and exit.
--help, --version
```

Examples:

```bash
npx github:wunderlustxyz/init --dry-run                  # look first
npx github:wunderlustxyz/init --client cursor --project  # this project only
npx github:wunderlustxyz/init --uninstall                # take it out again
```

## Manual setup

Prefer to do it by hand? Any MCP client that supports remote HTTP servers can use the URL `https://wunderlust.xyz/api/mcp`. For Claude Code:

```bash
claude mcp add --transport http wunderlust https://wunderlust.xyz/api/mcp
```

More on the [connect page](https://wunderlust.xyz/connect?utm_source=github&utm_campaign=guerrilla-init).

## Development

```bash
npm test      # node:test, uses temporary HOME folders, never your real config
```

## License

[MIT](LICENSE)
