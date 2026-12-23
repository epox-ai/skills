---
name: epox
description: Work with an Epox workspace through the Epox MCP server — connect it, read the product catalogue, credits, Studio sessions, automations and generated images, and route to the job skills (epox-generate, epox-ads, epox-films, epox-sessions, epox-automations, epox-flows, epox-catalog). Use when the user mentions Epox, asks what their Epox workspace has, or asks to connect or install the Epox MCP.
---

# Epox

Epox turns a merchant's product photos into studio and lifestyle images. Its MCP server is at
`https://app.epox.ai/api/mcp` (streamable HTTP). Everything below goes through that server's
`epox_*` tools. The job skills (`epox-generate`, `epox-ads`, `epox-films`, `epox-sessions`, `epox-automations`, `epox-flows`)
assume this one: connect and read first.

## 1. Installation: connect the MCP server

Check whether `epox_*` tools are available (for example `epox_workspace_summary`). If they are,
skip to section 2.

**This skill came with the Epox plugin** (ChatGPT, Codex, Claude): the server is already set up, and
it only needs the sign-in. Ask the user to approve it: in ChatGPT, open Epox under **Plugins** and
connect it; in Codex, `codex mcp login epox`; in Claude Code, `/mcp` → `epox` → **Authenticate**.
Don't add the server a second time.

**Otherwise** the user connects it once. They need an Epox account at https://app.epox.ai.
There are two ways. Have the user run the commands themselves.

**A. Sign in with OAuth (no API key).** A workspace owner approves the connection in the browser.

```bash
# Claude Code
claude mcp add --transport http epox https://app.epox.ai/api/mcp
claude mcp login epox        # or /mcp → epox → Authenticate

# Codex
codex mcp add epox --url https://app.epox.ai/api/mcp
codex mcp login epox
```

Hosted apps: in Claude, add `https://app.epox.ai/api/mcp` as a custom connector with no key. In
ChatGPT, add the plugin instead, which holds the skills and the server: download
https://docs.epox.ai/plugins/epox-plugin.zip, then **Plugins** → **Add ZIP file**.

The sign-in asks for read and generation access together, so one approval covers generating. If
the owner approved read-only, the first generation call is refused with `insufficient_scope`, and
a client that supports MCP scope challenges reopens the sign-in. If the client doesn't, generating
needs option B.

Other clients (Cursor, VS Code, Antigravity, ChatGPT):
https://docs.epox.ai/docs/developers/mcp-setup#connect-with-oauth

**B. A workspace API key.** Useful for scripts and CI.

1. In Epox, **Settings → API Keys** (Developer group) → **Create key**. Leave **Allow
   generation** unchecked for read-only use. Check it only if the agent may add photos and start
   paid generations, create products or make videos. The secret starts with `epox_wsk_live_` and is shown once.
2. Put it in an environment variable, so the key never passes through the chat, and add the
   server:

   ```bash
   export EPOX_API_KEY=epox_wsk_live_…
   # Claude Code
   claude mcp add --transport http epox https://app.epox.ai/api/mcp \
     --header "Authorization: Bearer $EPOX_API_KEY"
   # Codex
   codex mcp add epox --url https://app.epox.ai/api/mcp --bearer-token-env-var EPOX_API_KEY
   ```

   **Claude Desktop, Cursor** (`mcpServers` JSON; Antigravity uses `serverUrl` instead of `url`)

   ```json
   { "mcpServers": { "epox": { "url": "https://app.epox.ai/api/mcp", "headers": { "Authorization": "Bearer epox_wsk_live_…" } } } }
   ```

Restart the client if it only reads config at startup. Then call `epox_workspace_summary` to
confirm.

Never ask the user to paste a key into the conversation, and never write one into a file the user
did not ask you to edit.

## 2. Usage: read before you write

| Need                             | Tool                                                                                                     |
| -------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Workspace name, product count    | `epox_workspace_summary`                                                                                 |
| Credit balance, usage this month | `epox_workspace_usage`                                                                                   |
| Store connection                 | `epox_store_connection_status`; none connected → `epox_connect_store` (a connect link, never a password) |
| Find products                    | `epox_list_products` (`search`), then `epox_get_product` for photo URLs                                  |
| Generated images                 | `epox_list_assets` (filters: `productId`, `flowId`, `status`, `assetType`), `epox_get_asset`             |
| Find images by what they show    | `epox_search_assets` (a text query over generated images)                                                |
| Collections (product groups)     | `epox_list_collections`, `epox_get_collection`                                                           |
| Try-On (storefront widget)       | `epox_list_tryon_sessions`, `epox_get_tryon_analytics`, `epox_get_tryon_product_visibility`              |
| Saved template packs             | `epox_list_packs`; make one with `epox_list_templates` + `epox_create_pack`                              |
| Image and video models           | `epox_list_models` (ids, resolutions, credit prices, what each supports)                                 |
| Which model fits a goal          | `epox_recommend_model` (`type`, `needs`, `priority`: ranked, with a reason each)                         |
| Wait for jobs to finish          | `epox_wait_jobs` (up to 12 `jobIds`, `timeoutSeconds` 0-25; one call, not one per job)                   |
| Studio sessions                  | `epox_list_sessions`, `epox_get_session` (see the `epox-sessions` skill)                                 |
| Automations and their runs       | `epox_list_automations`, `epox_get_automation`, `epox_list_automation_runs`                              |
| Flow canvases and their runs     | `epox_list_flows`, `epox_get_flow`, `epox_list_flow_runs`, `epox_get_flow_run` (`epox-flows`)            |
| Jobs                             | `epox_list_jobs`, `epox_get_job`                                                                         |
| Characters (models to cast)      | `epox_list_characters` (`size`: who wears it)                                                            |
| Saved Epoxy agents               | `epox_list_agents`, `epox_get_agent`, `epox_get_agent_run` (see `epox-catalog`)                          |
| How to make a film, step by step | `epox_get_film_playbook`, when the `epox-films` skill is not loaded                                      |

- **Count with `total`.** List responses carry `total`, the number of matching rows across all pages
  (products, assets, collections, packs). "How many finished images does X have" is one
  `epox_list_assets` call with `status: "completed"`, `assetType: "image"`. Don't page and add.
- **List rows are thin on purpose.** They have no prompts and no photo URLs. Fetch one item with
  its `get` tool when you need those.
- **Every id you report must come from a tool result.** If a result doesn't contain it, say so
  instead of guessing.

## 3. Which skill for the job

| The user wants to…                                           | Skill              |
| ------------------------------------------------------------ | ------------------ |
| Product photos: packshots, lifestyle scenes, a pack, a batch | `epox-generate`    |
| A short ad from an idea: storyboard, frames, clips, a cut    | `epox-ads`         |
| A film: story, cast, director, music, captions, 1080p master | `epox-films`       |
| Find, rename, pin, hide or delete Studio sessions            | `epox-sessions`    |
| Generate automatically when products arrive, or run a recipe | `epox-automations` |
| Wire a multi-step graph (generate, edit, video) and run it   | `epox-flows`       |
| New products/variants from existing ones; write to the store | `epox-catalog`     |
| Use one of the workspace's Epoxy agents                      | `epox-catalog`     |

If only this skill is installed, the tool descriptions carry the same rules; follow them.

**Price first, then spend.** Every tool that spends credits — or schedules spend, or cannot be
undone — refuses to act without a `confirmToken`. Call it with `dryRun: true`, show the user the
`confirmSummary` it returns (one sentence: what it makes, of what, on which model, for how many
credits), and only then repeat the **same** call with that answer's `confirmToken`. A token is
bound to those exact arguments for ten minutes; change anything and it is refused, so price again.
A request with two readings (one image of several products, or one image per product?) is asked
about or priced both ways first — never started on a guess.

## 4. Be straight about limits

- The MCP is a remote control for the app: it does what the app's own buttons do and nothing else.
  It can delete a Studio session (never its images) and an automation, but not a product (only in the
  app). It can't publish to a store, change workspace settings or buy credits. Say so and point the
  user to the Epox app (https://app.epox.ai) instead of attempting a workaround.
- "This API key does not have access to this tool" means the key lacks **Allow generation**. The
  user needs a new key with it checked. "This connection does not have generation access" means
  an OAuth connection was approved read-only. If the client didn't reopen the sign-in, the user
  needs an API key with **Allow generation**.
- **Adding images needs the workspace owner's upload terms.** `epox_add_product_photo` / `epox_add_reference_image` and
  `epox_create_product` with `imageUrls` (also `epox_analyze_image` with an `imageUrl`) are refused
  until the owner who authorised this connection has accepted Epox's upload terms. The error says
  "The workspace owner must accept the upload terms in Epox" and has `error.data.code`
  `UPLOAD_ATTESTATION_REQUIRED` with a `settingsUrl`. Tell the user, give them that link, and wait
  for them to confirm they accepted. Don't retry in a loop and don't look for another tool to get
  the image in. For an API key, the owner who created the key must be the one who accepted; if the
  error says the key's creator is no longer an owner, the user needs a new key from a current owner.
- **`UPLOAD_BLOCKED`** (`error.data.code`) means Epox's safety screening refused the image. Nothing
  was stored. Tell the user the image was not accepted, don't retry it or try the same image
  through another tool, and don't guess why: the reason is deliberately not given. They can report
  a mistaken block in the Epox app.
- Images are fetched from public https URLs only, at most 10 MB each, and 60 images a minute per
  workspace. Epox strips location and camera metadata from what it stores.
- A `-32602` error names the failing argument in its message and in `error.data.issues`. Fix that
  argument and retry once. Don't guess at other shapes.
- When you finish, list what was done and anything that wasn't, with the run and asset ids.

Setup guide: https://docs.epox.ai/docs/developers/mcp-setup · Full tool reference: https://docs.epox.ai/docs/developers/overview
