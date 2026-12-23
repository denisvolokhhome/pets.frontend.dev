# API contract: pet photo order and main photo

Status: needed by the backend. The frontend has called these two endpoints since
the multi-photo Edit Pet work. They don't exist in `pets.backend.dev` origin/develop
(`app/routers/pets.py` has no route for them, and `git log -S` finds none ever), so
every "make main" (☆) or drag reorder in Edit Pet ends in
`404 {"detail":"Not Found"}` and the toast "Failed to reorder images. Please try again."
Offspring already has the same pair (`app/routers/offsprings.py`), so mirror it.

Both endpoints go in `app/routers/pets.py` (router prefix `/api/pets`). Both use
`require_breeder`, and the pet must belong to the user (`Pet.user_id == user.id`),
or the answer is `404 {"detail": "Pet not found"}`, as for the other pet image routes.
Image ids are the integer `PetImage.id`.

## 1. Reorder

`PUT /api/pets/{pet_id}/images/reorder`

Request body (JSON object, as the frontend already sends it):

```json
{ "image_ids": [103, 101, 102] }
```

Rules:
- `image_ids` must be exactly the pet's current image ids: same set, no duplicates,
  no ids of other pets. Otherwise answer
  `400 {"detail": "image_ids must list every photo of this pet exactly once"}`.
  An empty list on a pet with no photos is allowed and returns `[]`.
- Set `display_order` to the index in `image_ids` (0, 1, 2…).
- The first id becomes the main photo: `is_primary = true` on it, `false` on all
  others. Also set the legacy `Pet.image_path` / `Pet.image_file_name` to it, as
  the upload does for the first photo.
- One transaction.

Response `200`: `List[PetImageRead]` in the new order (`id`, `pet_id`, `image_path`,
`image_file_name`, `image_url`, `display_order`, `is_primary`, `created_at`,
`updated_at`).

## 2. Set main photo

`PUT /api/pets/{pet_id}/image/{image_id}/primary` (singular `image`, like delete
and rotate; no body)

Rules:
- `image_id` must belong to the pet, else `404 {"detail": "Image not found"}`.
- `is_primary = true` on it, `false` on the pet's other images; legacy
  `Pet.image_path` / `Pet.image_file_name` point to it. `display_order` is unchanged.

Response `200`: the updated `PetImageRead`.

## Also please

- `GET /api/pets/{pet_id}` already returns `images`; keep them sorted by
  `display_order` (the frontend shows the primary first either way).
- Tests: owner reorders (order + primary + legacy fields), another user's pet → 404,
  wrong id set / duplicates → 400, set primary on another pet's image → 404.
