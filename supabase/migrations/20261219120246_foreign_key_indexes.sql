-- Supabase's performance advisor flagged six foreign keys without an index. These columns are looked up constantly
-- (finder dashboard, "my claims", cleanup of recommendations), so index them. Names follow the schema tool's convention.
create index if not exists "LostItem_location_id_idx" on "LostItem"("location_id");
create index if not exists "FoundItem_user_id_idx" on "FoundItem"("user_id");
create index if not exists "FoundItem_location_id_idx" on "FoundItem"("location_id");
create index if not exists "OwnershipClaim_claimant_id_idx" on "OwnershipClaim"("claimant_id");
create index if not exists "AuditLog_claim_id_idx" on "AuditLog"("claim_id");
create index if not exists "Recommendation_found_item_id_idx" on "Recommendation"("found_item_id");
