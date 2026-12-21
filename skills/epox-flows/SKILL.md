---
name: epox-flows
description: Build, edit, run, activate and delete Epox Flow canvases through the MCP exactly as the app's Flow editor does — a node graph of a trigger (manual, or a new or updated store product or collection), generate, edit and video steps, and outputs — with every run and every store-triggered activation priced and confirmed first. Use when the user wants a multi-step recipe wired as a graph, wants to run a Flow on chosen products, or manage their Epox Flows.
---

# Epox: Flow canvases

A **Flow** is a node graph the Flow editor saves: a trigger, then steps (generate an image, edit it,
make a video, route, upload) joined by typed edges. Connect and read first (the `epox` skill). Not a
Studio session (`epox-sessions`: a group of generated images) and not an automation
(`epox-automations`: a simpler trigger plus a list of steps). Flows need generation access to change.

| Need                              | Tool                                                                         |
| --------------------------------- | ---------------------------------------------------------------------------- |
| What exists                       | `epox_list_flows` (canvases, plus automations with `kind: 'automation'`)     |
| One flow: steps, wiring, validity | `epox_get_flow` (steps carry their config with generation access)            |
| Create a draft                    | `epox_create_flow`                                                           |
| Change name, description or graph | `epox_update_flow` (a graph replaces the whole canvas)                       |
| Activate, pause or archive        | `epox_set_flow_status`                                                       |
| Run it now                        | `epox_run_flow` (test run) · `epox_start_flow_from_photos` (live, on photos) |
| What ran, and how it went         | `epox_list_flow_runs`, `epox_get_flow_run` (per-step status, job ids)        |
| Delete it                         | `epox_delete_flow`                                                           |

**Four things spend, and each is priced first.** Call with `dryRun: true`, show the user the
`confirmSummary` ("Test run of "Hero shots" · 2 products · ≈102 credits (incl. Upscale per image)"),
and only then repeat with the `confirmToken`:

- `epox_run_flow`: a **test run** on the products its manual trigger names. It makes the images but
  never emails a reviewer or uploads to the store.
- `epox_start_flow_from_photos`: a **live run** of a flow whose `takes` includes `photos` (a Photos step), on photos the user just
  handed over. It creates draft products in the store and emails the approval to the workspace owner. Pick the flow from
  `epox_list_flows` (`takes: ["photos"]`, name and description fit the request), upload the photos with
  `epox_prepare_image_upload`, make them a product with `epox_create_product` (`uploadKeys`, its `productId` is the
  `holderProductId`), then dry-run, show the summary, and start with the `confirmToken`. The shared flow is not edited.
- `epox_set_flow_status` to `active`: the flow then answers its store trigger and spends credits on
  every matching product with nobody watching. It needs a store trigger, a valid graph and only steps
  that can run automatically; `epox_get_flow` says whether it can (`canActivate`).
- `epox_update_flow` with a `graph` on an **active** store flow: it changes what runs on every product.

Pausing, archiving and editing a draft are free. A step whose cost is only known while running (For Each,
which repeats per item, and Agent, which charges by what it uses) is named in `unpricedSteps` with a
`reason`, and the summary says "at least N credits": tell the user the real cost will be higher. An Agent
step's `agentId` must be one of the workspace's own enabled agents, or left out for Auto. Layers is not a
step you can build.

1. **Read first.** `epox_list_flows` so you do not duplicate one, then `epox_get_flow` on one that is
   close: copy its shape. `issues` names every step that is incomplete or mis-wired.
2. **Build the graph from what the workspace has.** Nodes are `{ id, kind, config }`, edges
   `{ id, source, sourceHandle, target, targetHandle, dataType }`. Common shapes: `trigger_manual`
   (`config.products: [{ productId }]`) into `generate` (`{ templateId }`, `{ packId }` or `{ settings }`;
   a template's prompt and settings are copied into the step on save, as the editor does) into
   `upscale` / `remove_bg` / `ai_edit` / `shadow` / `reframe` / `resize` / `variation` and `save_to_session`.
   `generate` outputs `assets`; edit steps take `in`.
3. **Ids must be the workspace's.** Products, templates, packs and edit templates are checked on save;
   another workspace's id reads as not found. **Images are never sent here**: a URL, a data URL or a
   reference list in a step is refused, because the flow tools take ids. Set reference images and
   Select Images in the Flow editor.
4. **Start safe.** Create a draft with a `manual` trigger, check `valid`, run it with `epox_run_flow` on
   one or two products, and only then wire a store trigger and offer to activate it.
5. **Follow a run** with `epox_get_flow_run`: each step's status and job ids (`epox_get_job` for the
   job). The images are in the run's session (`sessionIds`; read them with `epox_list_assets`).
6. **Pause, don't delete.** `epox_set_flow_status` with `draft` stops it at once and is free. Delete
   (`dryRun` first; it cannot be undone) only when the user asks; images it made stay in the Library.
7. **Approvals are the merchant's.** An email-approval step is approved or rejected by the people on
   its email, in the app: never by you. The tools show recipients as a count, not as addresses.
