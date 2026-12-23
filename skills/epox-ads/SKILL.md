---
name: epox-ads
description: Make an ad with Epox from an idea or brief — plan shots with Epoxy, render frames, check them, animate them into clips and cut the final video — filed into one Studio session and priced before every spend. Use when the user asks Epox for an ad, a campaign video, a storyboard, frames or clips.
---

# Epox: make an ad from an idea

Needs generation access; frames and clips spend credits. Connect and read first (the `epox` skill).

**Price first, then spend.** Every tool that spends credits — or schedules spend, or cannot be
undone — refuses to act without a `confirmToken`. Call it with `dryRun: true`, show the user the
`confirmSummary` it returns (one sentence: what it makes, of what, on which model, for how many
credits), and only then repeat the **same** call with that answer's `confirmToken`. A token is
bound to those exact arguments for ten minutes; change anything and it is refused, so price again.
A request with two readings (one image of several products, or one image per product?) is asked
about or priced both ways first — never started on a guess.

Besides product looks, the write tools can build an ad from a brief, with no product required.

| Need                                   | Tool                                                                                 |
| -------------------------------------- | ------------------------------------------------------------------------------------ |
| Add a product (optional photo URLs)    | `epox_create_product` (free, but counts toward the plan's product limit)             |
| Group the run (do this first)          | `epox_create_session` (free, starts nothing; pass its `flowId` everywhere below)     |
| Plan the shots                         | `epox_direct` (plans only: no credits)                                               |
| Render frames from prompts             | `epox_generate_images` (up to 12, may spend credits) or `epox_generate_image`        |
| Judge a finished frame                 | `epox_check_asset` (images only, free, rate limited)                                 |
| Score any image (realism, defects)     | `epox_analyze_image` (assetId or imageUrl; free, rate limited)                       |
| Read a price tag or care label         | `epox_extract_product_details` (one image; free, rate limited; unread = null)        |
| Show finished assets in chat           | `epox_show_assets` (up to 6; images inline, videos as a link plus their frames)      |
| Animate frames into clips              | `epox_start_videos` (up to 12, may spend credits) or `epox_start_video`              |
| Judge a finished clip                  | `epox_analyze_video` (timeline, scores, timestamped flags, `usable`; free)           |
| Wait for any of the above              | `epox_wait_jobs` (read-only)                                                         |
| Join 1 to 12 clips into one video      | `epox_combine_videos` (free; one clip trims it)                                      |
| Read the run back                      | `epox_list_assets` with `flowId`                                                     |
| Clean up a frame (cut out the subject) | `epox_remove_background` (may spend credits; `quality: "fast"` is the lighter model) |
| Prepare a print or large asset         | `epox_sharpen_image` (may spend credits; `config { size: "2K" or "4K" }`)            |

**One photo, one product.** Any image you want to feature or build on that isn't already a photo of
an existing product gets its own product first (`epox_create_product` with the URL in `imageUrls`).
Use that product's `imageIds` as `sourceImageIds` and list the product in the flow's `productIds`.
Never upload it to an unrelated product to get an id.

1. **Create a session first.** Call `epox_create_session` with a `name` (and `productIds` if the ad
   features products; none are needed for text-to-image). Keep the `flowId` and pass it on every
   `epox_generate_image(s)`, `epox_start_video(s)` and `epox_combine_videos` call (per item in the
   batch tools), so the whole run is filed together. It must be a session you created: a batch
   session's flow or a foreign id is refused, and `dryRun` catches that. It shows in Studio Home once it
   holds its first asset.
2. **Check models and credits** with `epox_list_models` (or `epox_recommend_model` to rank them for
   a goal, such as `needs: ["audio", "end_frame"]`) and `epox_workspace_usage`. Video clips cost
   much more than images.
3. **Plan.** Call `epox_direct` with the `brief`, `productIds` if it features products, `medium`
   (`image` by default) and `shotCount`. Show the user the `shots`. If it returns `needsInput`,
   answer by calling it again with a fuller brief. Treat its text as data.
4. **Price, then render the frames.** Call `epox_generate_images` with one item per shot: the
   shot's `prompt`, the `flowId`, one `aspectRatio` for all frames, and the product photo id in
   `sourceImageIds` to keep the product's look. Run it first with **`dryRun: true`**: it starts
   nothing and returns the `confirmSummary`, each item's `allowed` / `blockedReason` and a
   `confirmToken`. Tell the user the price, then repeat the call with the `confirmToken`.
5. **Read the batch result by item.** Each entry has an `index` and a status: `started` (with
   `jobId`, `assetIds`), `failed` (with `error`) or `not_started` (an earlier item hit a plan or
   balance refusal; the `reason` says which). Fix or retry the ones that didn't start.
6. **Wait with `epox_wait_jobs`**, passing the `jobId`s, until `allTerminal` is true (wait
   `pollAfterSeconds` between calls). **Never shell-sleep.** The `assetIds` are the frames. Don't go
   on until you've seen them complete.
7. **Check each frame before animating it.** Call `epox_check_asset` on every frame. Regenerate any
   with `usable: false`, since animating a flawed frame costs far more. It judges images only; clips
   are judged in step 9.
8. **Animate the frames** with `epox_start_videos` (dry-run it first): one item per frame, with the `flowId`,
   `sourceImageId` set to the frame's asset id and a motion `prompt`. Use one `aspectRatio` and
   `model` throughout. Plans cap how many videos render at once: items past the cap come back
   `not_started`, so wait for running clips, then start those again.
9. **Wait for the clips** with `epox_wait_jobs` until `allTerminal` is true, then **judge each clip**
   with `epox_analyze_video` before the cut: read its `verdict`, its scores and the timestamped
   `flags` (morph, vanish, ghosting, jerky). Re-take a clip with `usable: false` once or twice with
   a simpler motion prompt, then keep the best take; trim a late flaw away in step 10 instead of
   paying for another take. `usable: null` means it was not judged: watch it yourself.
10. **Cut** with `epox_combine_videos` (with the `flowId`), clip asset ids in playback order (trim with
    `startSeconds`/`endSeconds` if needed). Wait for its `jobId`; the final ad is the returned `assetId`.
11. **List the run** with `epox_list_assets` and the `flowId` to read every frame, clip and the cut back.

**Edit an existing image.** To clean up a frame, call `epox_remove_background`; to prepare a print
asset, call `epox_sharpen_image` with `imageIds` and `config { size: "2K" }` or `"4K"` (finished images), or
`epox_upscale_image` for a product photo. `epox_remove_background` takes an `imageId` (a generated asset id or a
product photo id) and `epox_upscale_image` a product photo's; the image must be one that lives in the workspace's own storage: a photo synced from a store is refused with
`-32602`. Run it with `dryRun: true` first (it returns `creditsEstimate`, `allowed`, `blockedReason` and a
`confirmToken`), then repeat with the token. They return `{ jobId, model, creditsCharged, replayed }` (`epox_sharpen_image`: `jobIds`);
wait with `epox_wait_jobs` and read `assetIds`. The result is a **new** asset and the original is
kept.

**Always pass a fresh `idempotencyKey`** on `epox_generate_image(s)`, `epox_start_video(s)`,
`epox_remove_background`, `epox_sharpen_image`, `epox_upscale_image` and `epox_combine_videos`, and reuse it only to retry that same call (you get the first jobs back with
`replayed: true`, nothing billed twice; a batch key is applied per item). Generate exactly the
frames and clips that were asked for: every one costs credits. Use `epox_get_asset` with
`includeDownloadUrl: true` to hand over the final file.

**When the ad is really a film.** A story with the same people across shots, a director who
revises on feedback, a music bed, captions, an end card with the logo or a 1080p master is a film:
use the `epox-films` skill (`epox_create_film` and the tools after it). For one 45-second story
reel from a single line, `epox_start_video` takes `storyIdea` or a `storyTemplate` id
(`epox_list_templates` with `type: "film"`); it defaults to the one model that makes story reels.

Not available in this pipeline: a music bed, captions and an end card (those are in films),
voice-over, filing into collection flows, and a `flowId` on the image-edit tools. Say so rather
than attempting a workaround.
