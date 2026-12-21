---
name: epox-automations
description: Create, edit, run, pause and delete Epox automations through the MCP exactly as the app's automation editor does — a trigger (a new or updated store product, a new collection, or manual) and steps (generate images from a template or pack, edit, video, upload to the store, email approval) — with every scheduled spend priced and confirmed first. Use when the user wants Epox to generate images automatically for new products, run a saved recipe on products, or manage their Epox automations.
---

# Epox: automations

An **automation** is a trigger plus steps that run without anyone pressing Generate. Connect and read
first (the `epox` skill). Automations need generation access, and the workspace's plan sets how many it
may have (the refusal says so, with `error.data.code` `AUTOMATION_LIMIT`).

| Need                                    | Tool                                                                     |
| --------------------------------------- | ------------------------------------------------------------------------ |
| What exists, and what it does           | `epox_list_automations`, `epox_get_automation` (steps with their config) |
| What ran, and how it went               | `epox_list_automation_runs` (`automationId`, `status`)                   |
| Create one                              | `epox_create_automation`                                                 |
| Change one (actions replace every step) | `epox_update_automation`                                                 |
| Turn it on or off                       | `epox_set_automation_enabled`                                            |
| Run it now on some products             | `epox_run_automation` (up to 50)                                         |
| Stop a run                              | `epox_cancel_automation_run`                                             |
| Delete it                               | `epox_delete_automation`                                                 |

**A store trigger schedules spend.** An enabled automation with a store trigger
(`store.product_created`, `store.product_updated`, `store.collection_created`) spends credits on
every matching product, with nobody watching. So creating one, enabling one, or changing the trigger
or steps of an enabled one needs confirmation: call with `dryRun: true`, show the user the
`confirmSummary` ("Runs on every new product · ≈29 credits per product · Nano Banana Pro"), and only
then repeat with the `confirmToken`. Edit and video steps are priced per image they receive and are
inside that figure; the summary names them. A `manual` automation spends nothing until it is run.

1. **Read first.** `epox_list_automations` so you do not duplicate one (names are unique), and
   `epox_get_automation` before editing: `actions` on `epox_update_automation` replaces every step.
2. **Build the steps from what the workspace has.** A `generate_image` step takes `{ templateId }`
   (a saved template; its prompt and settings are copied into the step on save, as the editor does), `{ packId }` (from `epox_list_packs`) or `{ settings }`. An `email_approval`
   step takes `{ recipientEmail }` and parks the run until someone approves. Steps run in `sortOrder`.
3. **Start safe.** Offer a `manual` trigger, or create it and test with `epox_run_automation` on one
   or two products (`isTest: true`) before turning on a store trigger.
4. **Run now** spends credits: `epox_run_automation` with `dryRun: true` prices it per product, then
   start it with the `confirmToken`. Follow it with `epox_list_automation_runs`.
5. **Pause, don't delete.** `epox_set_automation_enabled` with `enabled: false` stops it at once and
   is free. Delete (`dryRun` first; it cannot be undone) only when the user asks; images it made stay.
6. **Approvals are the merchant's.** A run waiting for approval is approved or rejected by the people
   on its email, in the app — never by you.
