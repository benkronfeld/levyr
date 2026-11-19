-- Remove the sequence category.
--
-- Ben removed categories on 2026-11-16: a sequence is identified by its name,
-- and the all-sequences table no longer shows a Category column. The column is
-- dropped rather than left unused so the schema matches the product.
--
-- Additive in the sense that nothing else changes: no table, policy, grant,
-- index, or function touches `sequences.category` (the claim, launch, and step
-- RPCs never reference it). The drop is destructive to existing category
-- values, which is intended.

alter table public.sequences
  drop column if exists category;
