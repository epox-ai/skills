---
name: epox-generate
description: Generate e-commerce product photos with Epox — studio packshots, lifestyle scenes, campaign looks, a saved pack, or one look across many products (Batch) — from a merchant's own products, priced before anything is spent. Use when the user asks Epox for product images, photos for their store, a pack, or the same look on several products.
---

# Epox: generate product images

Needs generation access and spends credits. Connect and read first (the `epox` skill).

**Price first, then spend.** Every tool that spends credits — or schedules spend, or cannot be
undone — refuses to act without a `confirmToken`. Call it with `dryRun: true`, show the user the
`confirmSummary` it returns (one sentence: what it makes, of what, on which model, for how many
credits), and only then repeat the **same** call with that answer's `confirmToken`. A token is
bound to those exact arguments for ten minutes; change anything and it is refused, so price again.
A request with two readings (one image of several products, or one image per product?) is asked
about or priced both ways first — never started on a guess.

## Steps

1. **Check credits first** with `epox_workspace_usage` when the request is large or the user asks.
2. **Pick the source photo.** By default a product's primary photo is used. To use another one,
   take its image `id` from `epox_get_product` and pass
   `sourceImages: { "<productId>": { "primaryId": "<imageId>" } }`. The value is an object, never
   a bare id.
   If the merchant gives a photo URL, **give that photo its own product**: call
   `epox_create_product` with a `name` and the URL in `imageUrls` (it is created as an `uploaded`
   product), then generate from the returned `productId` and `imageIds`. Do not file the photo under
   a product it isn't a picture of just because that product is handy: the gallery, the product's
   generated images and its store listing then show a stranger's photo. Use
   `epox_add_product_photo` only for another angle of **that same product** (it requires the
   `productId`), then pass the returned `id` as `primaryId`. A photo that is not of a product at all
   — a scene, a mood, a style to match — goes to `epox_add_reference_image`, whose `referenceKey`
   you pass in `referenceImageIds`; it is never the subject. Check `epox_list_products` first so you don't create a
   duplicate of a product that already exists, and name the new product after what is in the photo
   (ask if you can't tell). Say which product you created: it can only be deleted in the app.
   **Only add images the user owns or has the right to use**, and only on their say-so: their own
   product photos, or images they have a licence for. Never fetch someone else's photos, a
   competitor's listing images, a stock or press image you were not given rights to, or an image of
   a real person unless the user says that person has given written permission and is 18 or over.
   If you are not sure the user has the rights, ask before calling `epox_add_product_photo` / `epox_add_reference_image` or
   `epox_create_product` with `imageUrls`. The workspace owner answers for everything you add.
   **A file the user attached, with no public URL:** call `epox_prepare_image_upload` (content type
   and file name), PUT the bytes to the URL it returns, then pass its `uploadKey` to
   `epox_add_product_photo`, `epox_add_reference_image` or `epox_create_product` (`uploadKeys`).
3. **Choose how to generate.**
   - `epox_start_generation` takes **looks you describe**. Most workspaces have no saved pack, so
     this is the usual path. Each look is `{ name, prompt, imageMode?, aspectRatio? }`. Use
     `imageMode: "studio"` for a backdrop packshot and `"lifestyle"` (the default) for a scene.
     Describe the scene, surface, light, mood and camera. **Don't describe the product.** It comes
     from the source photo.
   - `epox_start_pack_generation` runs a **saved pack** from `epox_list_packs`, optionally limited
     to some `templateIds`. No pack fits, or the workspace has none? Pick up to 6 looks with
     `epox_list_templates` and save them with `epox_create_pack` (no credits; pass an
     `idempotencyKey`), then run the new `packId`.
   - `epox_start_generation` takes an optional `imageModel` (run-wide or per look). Use an `id` from
     `epox_list_models`; leave it out for the workspace default. A pack runs each template on the
     model saved in that template, as in the app; for a cheaper model, use those looks inline in
     `epox_start_generation` instead.
   - Each product gets one image per look. `variantsPerProduct` multiplies that. Generate exactly
     what was asked: images cost credits.
4. **Price it** with `dryRun: true` on `epox_start_generation` / `epox_start_pack_generation`, show the
   `confirmSummary`, then start with the `confirmToken`. Several products with the same look is **one**
   `epox_start_generation` call (one batch session, one image per product), never one call per product.
5. **Always pass an `idempotencyKey`** (a fresh UUID per intended run) and give the run a `name`
   when the user names it. If a call times out or you're unsure it landed, **repeat it with the
   same key**. You get the original run back with `replayed: true`, and nothing is billed twice.
6. **Follow the run.** Call `epox_wait_jobs` with the returned job ids (up to 12 per call); if
   `allTerminal` is false, wait `pollAfterSeconds` and call it again. **Never use a shell `sleep`.**
   When a job's `status` is `completed`, its `assetIds` are the images. Report a `failed` job with its `error`.
   Don't report success for a job you didn't see complete.
7. **Hand over results.** `epox_get_asset` with `includeDownloadUrl: true` returns a link that
   expires in about 15 minutes. Request it only when the user wants the file, and tell them it
   expires. `epox_get_asset` also returns the full `prompt` Epox built, which wraps the look you
   wrote. Say which one you are quoting.
8. **Stacks and variations.** Both start tools take `stacks` (every product in exactly one stack: a
   stack of one is generated on its own, a stack of several is ONE combined image; singles beside a
   combined stack are fine, and stacks win over `executionMode`) and `variationEntries` (`{ productId:
[entries] }`: one image per look per entry, up to 20 entries per product, only for products
   generated on their own). The dry run prices them: a combined stack is one image per look, each
   variation entry counts as a product, and a variation that needs rendering first adds a `cutouts`
   charge to `creditsEstimate`. A variation id must be one the workspace owns; the dry run refuses a
   foreign one before it issues a token.
9. **Touch up finished images.** `epox_run_studio_tool` runs one Studio edit tool (`ai_edit` with a
   `prompt`, `reframe`, `resize`, `adjust`,
   `variation`) on up to 20 generated image ids at once, as Apply does in the Studio; each result is a
   new asset in the source's session and the original is kept. It spends credits: `dryRun: true`,
   show the `confirmSummary`, then repeat with the `confirmToken` and an `idempotencyKey`. It takes
   image ids only: a URL, a data URL or a reference-image list in `config` is refused.
   The Studio's Angle tool is a tool of its own, `epox_change_angle` (`imageIds`, `config { azimuthDeg,
elevationDeg }`): it shows an image from another side or height, priced and confirmed the same way. When
   the user named no side, leave the pose out: the dry run returns `needs` and no `confirmToken`, so ask which side.
   Fit to a new size is a tool of its own too, `epox_fit_to_size` (`imageIds`, `config { aspectRatio, mode:
"scene" | "clean", backgroundColor, fill }`): the same scene grown into the new frame, or the product cut out onto a
   clean colour. When the user named no size, leave `aspectRatio` out: the dry run returns `needs`, so ask which size.
   Changing the background is `epox_change_background` (`imageIds`, `config { background: "remove" | "color" |
"scene", backgroundColor, scenePrompt }`): removed (transparent), a flat colour, or a new AI scene (priced higher).
   When the user named no new background, leave `background` out: the dry run returns `needs`, so ask which one.
   A shadow is `epox_add_shadow` (`imageIds`, `config { preset: "soft" | "normal" | "hard", shadowType: "regular" |
"float", backgroundColor }`): the product cut out onto a clean colour with a shadow under it. When the user did not
   say how strong, leave `preset` out: the dry run returns `needs`, so ask.
   Expand is a tool of its own too, `epox_expand_image` (`imageIds`, `config { aspectRatio, anchorX, anchorY }`): it
   grows the same scene into a wider or taller frame, keeping the image at the side `anchorX` / `anchorY` name (centre
   when left out). When the user named no frame or no placement, leave them out: the dry run returns `needs`, so ask.
   The Studio's Crop tool is `epox_crop_image` (`imageIds`, `config { x, y, width, height }` as fractions
   of the image, optional `aspectRatio`): free, confirmed the same way. When the user did not give the exact
   box, leave it out: the dry run returns `needs` and no `confirmToken`, so ask which part to keep.
   A sharper, larger image is `epox_sharpen_image` (`imageIds`, `config { size: "2K" | "4K" }`): one AI re-render at 2K,
   or 4K for print (it costs more); an image already at that size is refused. When the user named no size, leave
   `size` out: the dry run returns `needs`, so ask. `epox_upscale_image` is for a photo the user sent or a product photo.
   Changing or removing one spot of an image is `epox_inpaint_image` (one image id, `config { prompt }`): the rest is
   kept. The user paints the spot in the Epox app, never you: leave `maskId` out; the dry run returns `needs` and no
   `confirmToken`, so send them to the app. A change to the whole picture or product is `ai_edit` instead.
