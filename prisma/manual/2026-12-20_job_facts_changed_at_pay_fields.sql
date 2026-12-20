-- The pivot-market pass (src/lib/pivots/rebuild-market-stats.ts) carries its rows forward on the jobs whose facts changed, like the
-- readers in 2026-12-20_job_facts_changed_at.sql. It also reads the source category, the source count and the posted pay (competition and
-- median pay), so the stamp now moves when those change too. Replaces the function only: same column, trigger and index.
-- Applied to production 2026-12-20, after 2026-12-20_job_facts_changed_at.sql.

CREATE OR REPLACE FUNCTION job_facts_changed_stamp() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW."factsChangedAt" := clock_timestamp();
  ELSIF NEW."title" IS DISTINCT FROM OLD."title"
     OR NEW."companyName" IS DISTINCT FROM OLD."companyName"
     OR NEW."industry" IS DISTINCT FROM OLD."industry"
     OR NEW."socCode" IS DISTINCT FROM OLD."socCode"
     OR NEW."socTitle" IS DISTINCT FROM OLD."socTitle"
     OR NEW."subFunction" IS DISTINCT FROM OLD."subFunction"
     OR NEW."targetFunction" IS DISTINCT FROM OLD."targetFunction"
     OR NEW."level" IS DISTINCT FROM OLD."level"
     OR NEW."location" IS DISTINCT FROM OLD."location"
     OR NEW."locationCity" IS DISTINCT FROM OLD."locationCity"
     OR NEW."locationState" IS DISTINCT FROM OLD."locationState"
     OR NEW."locationStates" IS DISTINCT FROM OLD."locationStates"
     OR NEW."workArrangement" IS DISTINCT FROM OLD."workArrangement"
     OR NEW."employmentType" IS DISTINCT FROM OLD."employmentType"
     OR NEW."postedAt" IS DISTINCT FROM OLD."postedAt"
     OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt"
     OR NEW."archivedAt" IS DISTINCT FROM OLD."archivedAt"
     OR NEW."closeReason" IS DISTINCT FROM OLD."closeReason"
     OR NEW."status" IS DISTINCT FROM OLD."status"
     OR NEW."institutionScopeId" IS DISTINCT FROM OLD."institutionScopeId"
     OR NEW."distribution" IS DISTINCT FROM OLD."distribution"
     OR NEW."skills" IS DISTINCT FROM OLD."skills"
     OR NEW."skillIds" IS DISTINCT FROM OLD."skillIds"
     OR NEW."postingType" IS DISTINCT FROM OLD."postingType"
     OR NEW."sourceCategory" IS DISTINCT FROM OLD."sourceCategory"
     OR NEW."sourceCount" IS DISTINCT FROM OLD."sourceCount"
     OR NEW."salaryMin" IS DISTINCT FROM OLD."salaryMin"
     OR NEW."salaryMax" IS DISTINCT FROM OLD."salaryMax" THEN
    NEW."factsChangedAt" := clock_timestamp();
  END IF;
  RETURN NEW;
END $$;
