---
name: epox-catalog
description: Expand an Epox merchant's catalog end to end through the Epox MCP — pick products by tag, plan variants, cast a model per size, generate the images, write the copy, and create the result in the connected store as a DRAFT product with per-variant images; also run or follow the workspace's saved Epoxy agents. Use when the user asks to make new products or variants from existing ones, to put generated images or new text on a store product, or to use one of their Epoxy agents.
---

# Epox catalog expansion

Needs the `epox` skill's connection. Every write here needs a credential with generation access
(`mcp:generate`). Two rules hold for every step:

- **Price and confirm.** A tool that spends credits or writes to the store refuses to run without a
  `confirmToken`: call it with `dryRun: true`, show the user the `confirmSummary` (and, for store
  writes, the `writes` list), and only then call it again with that answer's `confirmToken`.
- **One key per intended action.** Generate an `idempotencyKey` (a UUID) once per action and reuse it
  on a retry. A store product created twice is a real mess in the merchant's store; the key is what
  stops it.

## The recipe

| Step              | What                                                                                                                                                                                                                                                             | Tool                                                                                                   |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| 1. Pick products  | The base products, usually by tag or collection                                                                                                                                                                                                                  | `epox_list_products` (`search`), `epox_list_collections`, `epox_get_product`                           |
| 2. Plan variants  | Which options to make (sizes, colors) and whether they are variants of ONE product or separate products. Default: variants of one product                                                                                                                        | — (ask the user when it is unclear)                                                                    |
| 3. Cast           | One character per variant. `wearsSizes` says who wears which size (null = not recorded: pick by traits and say so)                                                                                                                                               | `epox_list_characters` (`size`)                                                                        |
| 4. Generate       | One image per variant, priced first. Put the character in the scene: add their `portraitUrl` with `epox_add_reference_image` and describe them in the prompt. Same looks every time? Save them as a pack (`epox_list_templates` → `epox_create_pack`) and run it | `epox_start_generation`, `epox_generate_images` or `epox_start_pack_generation`, then `epox_wait_jobs` |
| 5. Review         | Show the images; regenerate any the user rejects                                                                                                                                                                                                                 | `epox_show_assets`, `epox_check_asset`                                                                 |
| 6. Write copy     | Title, description, tags — in the brand's voice                                                                                                                                                                                                                  | your own writing, or an agent (below)                                                                  |
| 7. Store draft    | One product, one option, a variant per value, each with its image; DRAFT unless the user asks to publish. Then read it back as the store has it                                                                                                                  | `epox_create_store_product`, then `epox_get_store_product`                                             |
| 8. Fix later      | Change text, images, price, sale price or SKU of a product already in the store, or publish / hide it                                                                                                                                                            | `epox_update_store_product`                                                                            |
| 9. From the store | A store product Epox does not have yet: find it in the store's own catalogue, then bring it in (with its photos) before generating                                                                                                                               | `epox_search_store_products`, then `epox_import_store_products`                                        |
| 10. Collections   | Put store products into a store collection, take them out, or create the collection (hidden until the merchant publishes it)                                                                                                                                     | `epox_update_store_collection`                                                                         |

### A product that lives only in Epox

A product made with `epox_create_product` (it takes `price` and `compareAtPrice`, the original price when on sale) has no store
listing. Change its name, description, sku, category, price or tags later with `epox_update_product`: call it with `dryRun: true`,
show the user the `confirmSummary`, then pass the `confirmToken`. A product linked to a store is refused there: use
`epox_update_store_product` for it. Epox stores a price as a plain number, with no currency.

Products that are one product in different variations (a colour, a size) can be put in a group: `epox_list_products` and
`epox_get_product` show each product's `group`, and `epox_update_product` takes `group` (`null` leaves; `{ name, label }`
joins; `{ label, renameTo }` relabels or renames). Change a group on its own, in a call with only `productId` and `group`.
A group holds at most 12 products. It is Epox-only and works for a store-linked product too.

A product's own variations (`variations` on `epox_create_product`) each take a main image. After a run of one image per variation
(`epox_start_generation` with `variationEntries`) finishes, set each finished image on its variation with
`epox_set_variation_image` (`{ productId, images: [{ variationId, assetId }] }`). It is free, needs no confirm token, works on a
product that is on no store, and the image it replaces stays in the Library. Then upload the product to the store.

For an item that comes in several colours with a photo of each, pass `colors` to `epox_create_product` (each colour names its photo by
`photoIndex`, `imageUrl` or `uploadKey`): Epox keeps one product per colour, so it makes one product per colour, named
"<name> - <colour>", sharing description, category and price, and returns each `productId`. All or none are created.

### Step 7 in detail

```json
{
  "baseProductId": "<the Epox product the images came from>",
  "title": "Linen Tee — Sand",
  "description": "Plain text. Blank lines start new paragraphs.",
  "tags": ["linen", "summer"],
  "imageAssetIds": ["<gallery image asset id>"],
  "option": {
    "name": "Size",
    "values": [
      { "value": "M", "imageAssetId": "<asset id>" },
      { "value": "XL", "imageAssetId": "<asset id>" }
    ]
  },
  "idempotencyKey": "<uuid you made once>",
  "dryRun": true
}
```

- The dry run's `writes` is the exact list the confirmed call performs. Read `warnings`: an image
  already on the store (another product's gallery) is not added again.
- The product is created as a **draft** (hidden from shoppers). `status: "active"` publishes it; only
  pass that when the user explicitly asked to publish.
- The answer has the new Epox `productId` and the store's `storeProductId`. The draft is imported into
  Epox, so later tools see it like any product.
- A store that cannot create a product with options says so in the dry run; nothing is written.

## Epoxy agents (the team's saved assistants)

A workspace can save agents in Epox: instructions, skills, a model, a tool list, a budget. Two ways to
use one, and both read the agent live:

| Want                                                | Do                                                                                                                                                          |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Do the job yourself, the way the team's agent would | `epox_get_agent` → load its `asClaudeSkill.markdown` and follow it, using only the tools it names. Costs no Epox credits for reasoning                      |
| Have Epox run the agent, on its own model           | `epox_run_agent` (`agentId`, `task`, optional `modelId`/`effort`) with `dryRun` first → `epox_get_agent_run` (`runId`, `waitSeconds` up to 50) until `done` |

- List them with `epox_list_agents`.
- An agent run that wants to change the workspace (start a generation, write to the store) stops at
  `needs_approval`. `epox_get_agent_run` then returns `approval.summary` and a `confirmToken`: show the
  summary; if the user agrees, call `epox_run_agent` with `{ runId, approve: true, confirmToken }`, or
  `{ runId, approve: false }` to decline. Read the run again for the result.
- A run's model tokens are charged at cost, capped by the agent's per-turn budget; the dry run says
  how much.
