-- One sign-up on the region board and "Know someone who'd move back?" share links (2026-12-24).
-- HomepageLead.referredBy: the referral tag of the person whose share link the friend came through (an HMAC of the sharer's
-- email, src/lib/regions/referral.ts), set only when the friend's sign-up is created; never rewritten. Additive.
alter table "HomepageLead" add column if not exists "referredBy" text;
create index if not exists "HomepageLead_referredBy_idx" on "HomepageLead" ("referredBy");
