-- 018: a build item is a retailer SKU, not a row in the seeded `components` table.
--
-- `build_items.component_id` was declared `uuid not null references components(id)`
-- when the builder read the hand-written `components` catalogue. The builder now
-- builds from live retailer listings, whose ids are SKU keys ("sku:gpu:…"), so every
-- "Save this build" failed: the id is not a uuid, and it references a row that does
-- not exist. The identity of a saved part lives in `component_key` +
-- `component_snapshot` (migration 016), so the old column and its foreign key are
-- optional now.
--
-- Safe to run more than once.

alter table public.build_items alter column component_id drop not null;

alter table public.build_items drop constraint if exists build_items_component_id_fkey;

-- One row per part per build, keyed on the SKU the app actually writes.
create unique index if not exists build_items_build_component_key_idx
  on public.build_items (build_id, component_key)
  where component_key is not null;

-- `saveBuild` writes the budget the build was planned against, and the table had
-- no such column, so the insert failed with PGRST204 ("Could not find the 'budget'
-- column") before a single part was written. Every save failed on this.
alter table public.builds add column if not exists budget numeric(10,2) not null default 0;
