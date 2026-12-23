# Epox agent skills

Agent skills — and a plugin for ChatGPT, Codex and Claude Code that bundles them with the MCP server — for
[Epox](https://epox.ai), which turns a store's product photos into studio and lifestyle images. The
`epox` skill connects the Epox MCP server and reads a workspace; one skill per job then teaches the
agent to generate, make ads, manage Studio sessions and automations — each spend priced first.

> **Source of truth.** This folder is mirrored to the public repo
> [github.com/epox-ai/skills](https://github.com/epox-ai/skills), because `npx skills add`
> reads from a public GitHub repo and this monorepo is private. Edit the skill here, then assemble the
> public tree with `node scripts/build-public-agents-repo.mjs skills <checkout>` (it refuses to write anything
> shaped like a secret) and push that checkout's `main`. The CLI's sources go to their own public repo,
> [github.com/epox-ai/cli](https://github.com/epox-ai/cli), with `… build-public-agents-repo.mjs cli <checkout>`.

## Install

**Claude Code — as a plugin** (connects the MCP server too; sign in with OAuth on first use):

```bash
/plugin marketplace add epox-ai/skills
/plugin install epox@epox
```

**ChatGPT**: download [epox-plugin.zip](https://docs.epox.ai/plugins/epox-plugin.zip), then **Plugins** → **Add ZIP file**,
connect Epox and approve the sign-in. The ZIP holds the skills and the MCP server.

**Codex — as a plugin** (connects the MCP server too):

```bash
codex plugin marketplace add epox-ai/skills
codex plugin add epox@epox
codex mcp login epox
```

**Any agent the [`skills`](https://github.com/vercel-labs/skills) CLI supports** (Claude Code, Codex,
OpenCode, Pi, Antigravity, Cursor, Gemini CLI, GitHub Copilot, …; add `-g` to install for every project):

```bash
npx skills add epox-ai/skills
```

**Update later**: `/plugin` → Marketplaces → `epox` → Update marketplace in Claude Code; `codex plugin marketplace upgrade` in Codex;
in ChatGPT, remove Epox and add the new ZIP file; `npx skills update` for skills installed with the `skills` CLI.

If you installed the skills alone, connect the MCP server yourself. The simplest way is OAuth, with no API key. For Claude Code:

```bash
claude mcp add --transport http epox https://app.epox.ai/api/mcp
claude mcp login epox
```

Other clients: [Connecting an MCP client](https://docs.epox.ai/docs/developers/mcp-setup).

**Any [Agent Plugins](https://agent-plugins.org) client**: the repo root is a plugin, with `plugin.json`,
`mcp.json` (the Epox MCP server) and `skills/`. Both files stay on schema 1.0.0, the only one OpenAI's apps accept.
After any change here, run `node scripts/docs/write-epox-plugin-zip.mjs` in the monorepo: it writes the ZIP people download.

## Skills

| Skill                                                  | What it does                                                                         |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| [`epox`](skills/epox/SKILL.md)                         | Connect the Epox MCP server, read a workspace, route to the job skills               |
| [`epox-generate`](skills/epox-generate/SKILL.md)       | Product photos: looks, packs, one look across many products — priced before spending |
| [`epox-ads`](skills/epox-ads/SKILL.md)                 | An ad from an idea: plan, frames, clips, final cut, in one session                   |
| [`epox-films`](skills/epox-films/SKILL.md)             | A film, reel or product video, or a video remade: picked, checked, priced            |
| [`epox-sessions`](skills/epox-sessions/SKILL.md)       | Studio sessions: list, read, create, rename, pin, hide, delete                       |
| [`epox-automations`](skills/epox-automations/SKILL.md) | Automations: create, edit, run, pause, cancel, delete — scheduled spend confirmed    |
| [`epox-flows`](skills/epox-flows/SKILL.md)             | Flow canvases: build the node graph, run, activate, delete — every spend confirmed   |

**Kept in step with the server.** `apps/epox-platform/__tests__/lib/mcp-skills-coverage.test.ts` fails when
an `epox_*` tool is registered that no skill names, or a skill names a tool the server no longer has,
and checks that every folder here is a skill the plugin manifest can load. `mcp-docs-coverage.test.ts` beside it does
the same for the developer guides (`packages/docs/content/developers`).
