---
name: epox-sessions
description: Manage Epox Studio sessions through the MCP exactly as Studio Home does — list and filter them (mode, where they were made, product), read one with its flows, create an empty one, rename, pin, hide or delete it. Use when the user asks about their Epox sessions, wants to find, tidy, rename, hide or delete them, or wants a run filed into one session.
---

# Epox: Studio sessions

A **session** is a row in Studio Home: everything one run made. Connect and read first (the `epox`
skill). Kinds, as the Studio badges them: `single` (one product), `multi` (several products in one
image), `batch` (one look across several products — one image each), `pack` (a saved pack's run),
`productless` (prompt-only). `origin` says where it was made: `app`, `claude`, `chatgpt`, `api`, …

| Need                                | Tool                                                                                         |
| ----------------------------------- | -------------------------------------------------------------------------------------------- |
| List sessions, newest first         | `epox_list_sessions` (`search`, `productId`, `modes`, `sources`, `pinnedOnly`, `hiddenOnly`) |
| One session and the flows inside it | `epox_get_session` (a batch has one flow per product)                                        |
| Its images                          | `epox_list_assets` with a flow's id as `flowId`                                              |
| An empty session to file a run into | `epox_create_session` (free; pass its `flowId` to the generation tools)                      |
| Rename, pin, hide                   | `epox_update_session` (free)                                                                 |
| Delete                              | `epox_delete_session` (dry run first; its images stay in the Library)                        |
| Add or skip a batch's variations    | `epox_set_session_variations` (free; images are made when it is next generated)              |

- **Hide before you delete.** `epox_update_session` with `isHidden: true` takes a session off the
  default list and keeps everything. Delete only when the user asks for it.
- **Deleting needs confirmation.** `epox_delete_session` with `dryRun: true` returns what goes and a
  `confirmToken`; show the user the `confirmSummary`, then repeat with the token. It removes the
  session only: every image it made stays in the workspace's Library. It cannot be undone.
- **Generating into an existing session.** Pass a standalone session's id (or a flow from
  `epox_get_session`) as `flowId` on `epox_generate_image(s)`, `epox_start_video(s)` and
  `epox_combine_videos`. A batch session's flows are refused: start a new run instead.
- **Variations of a batch.** `epox_set_session_variations` edits a batch session after it was made, as
  its variation picker does: `add: { productId, entries }` adds a flow per entry (`{ items: [] }` is the
  whole product; an item is a store / saved / product variation or a `preset` `{ category, value }`), and
  `exclude: { flowId, excluded }` makes the next Generate skip a variation flow (its images stay) or
  bring it back. It creates flows but no images and charges nothing. To start a run that already
  generates variations, pass `variationEntries` (and `stacks`, to combine products) to
  `epox_start_generation` / `epox_start_pack_generation` (see `epox-generate`).
- Report session ids from tool results only, and say which sessions you changed.
