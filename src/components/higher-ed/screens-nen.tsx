import Link from "next/link";
import type { WorkspaceContext } from "@/lib/higher-ed/access";
import { mainOrigin } from "@/lib/org-hosts";
import {
  loadNenPartnerData,
  type NenPartnerData,
} from "@/lib/crucible/partners/cohort-data";
import {
  DOL_AREAS,
  DOL_FRAMEWORK_SOURCE,
} from "@/lib/crucible/partners/dol-framework";
import { BADGE_MIN_SCORE } from "@/lib/crucible/proof";
import {
  CopyInviteLink,
  CreateNenCohortForm,
  NenCohortOpenButton,
} from "./NenCohortControls";

type Props = { ctx: WorkspaceContext; searchParams: object; base: string };

const day = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});
const SHOWN = 200;

function Tile({
  label,
  value,
  note,
}: {
  label: string;
  value: string;
  note?: string;
}) {
  return (
    <div className="rounded-lg bg-muted/40 p-4">
      <div className="text-2xl font-semibold tabular-nums">{value}</div>
      <div className="text-sm font-medium">{label}</div>
      {note && <div className="mt-1 text-xs text-muted-foreground">{note}</div>}
    </div>
  );
}

const pct = (v: number | null) => (v == null ? "—" : `${v}%`);
const num = (v: number | null) => (v == null ? "—" : String(v));

// Talent Hub (workforce) and Career Services (colleges) › AI skills challenge: invite a group to noexperienceneeded.ai, then see who
// finished, their scores and badges, what the lesson changed, who reported a job, and how the work lines up with DOL's AI Literacy
// Framework. One bounded read per view (cohort-data.ts); no AI calls.
function makeScreen(workspace: "hub" | "career") {
  return async function NenPartnerScreen({ ctx, searchParams, base }: Props) {
    const sp = searchParams as Record<string, string | string[] | undefined>;
    const wanted = typeof sp.group === "string" ? sp.group : null;
    let data: NenPartnerData;
    try {
      data = await loadNenPartnerData(ctx.institution.id, wanted);
    } catch {
      return (
        <p role="alert" className="text-sm text-destructive">
          The AI skills challenge results did not load. Reload the page to try
          again.
        </p>
      );
    }
    return (
      <NenPartnerView
        data={data}
        wanted={wanted}
        workspace={workspace}
        slug={ctx.institution.slug}
        base={base}
        orgName={ctx.institution.programBrandName ?? ctx.institution.name}
        canEdit={!ctx.readOnly}
      />
    );
  };
}

export const HubNen = makeScreen("hub");
export const CareerNen = makeScreen("career");

export function NenPartnerView({
  data,
  wanted,
  workspace,
  slug,
  base,
  orgName,
  canEdit,
}: {
  data: NenPartnerData;
  wanted: string | null;
  workspace: "hub" | "career";
  slug: string;
  base: string;
  orgName: string;
  canEdit: boolean;
}) {
  const { cohorts, people, summary: s, truncated } = data;
  const group = wanted ? (cohorts.find((c) => c.id === wanted) ?? null) : null;
  const inviteUrl = (code: string) =>
    `${mainOrigin()}/noexperience/test?cohort=${code}`;
  const tabHref = (id: string | null) =>
    `${base}${id ? `?group=${encodeURIComponent(id)}` : ""}`;
  const csvHref = `/i/${slug}/export/nen-cohort?ws=${workspace}${group ? `&group=${encodeURIComponent(group.id)}` : ""}`;

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">AI skills challenge</h2>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Send a group the free noexperienceneeded.ai challenge: about 20
          minutes of real AI work, scored, with a lesson and a retake. You see
          who finished, their scores, what the lesson changed and who got a job.
          Participants are told their results are shared with {orgName}.
        </p>
      </div>

      <section className="space-y-3 rounded-lg border-l-4 border-amber-400 bg-amber-50/50 p-4 dark:bg-amber-950/20">
        <h3 className="font-semibold">Invite links</h3>
        {canEdit && <CreateNenCohortForm slug={slug} workspace={workspace} />}
        {cohorts.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {canEdit
              ? "Add a group above to get its invite link."
              : "No groups yet. An editor at your organization can add one."}
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {cohorts.map((c) => (
              <li
                key={c.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3"
              >
                <div className="min-w-[12rem] flex-1">
                  <div className="font-medium">
                    {c.name}
                    {c.archivedAt && (
                      <span className="ml-2 text-xs font-normal text-muted-foreground">
                        Closed {day.format(c.archivedAt)}
                      </span>
                    )}
                  </div>
                  <div className="break-all text-xs text-muted-foreground">
                    {inviteUrl(c.code)}
                  </div>
                </div>
                {!c.archivedAt && (
                  <CopyInviteLink url={inviteUrl(c.code)} cohortId={c.id} />
                )}
                {canEdit && (
                  <NenCohortOpenButton
                    slug={slug}
                    workspace={workspace}
                    id={c.id}
                    name={c.name}
                    open={!c.archivedAt}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {cohorts.length > 0 && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">
              Results{group ? `: ${group.name}` : ""}
            </h3>
            {people.length > 0 && (
              <a
                href={csvHref}
                className="text-sm text-primary underline underline-offset-4"
              >
                Download participants (CSV)
              </a>
            )}
          </div>
          {cohorts.length > 1 && cohorts.length <= 4 && (
            <nav aria-label="Group" className="flex flex-wrap gap-2">
              {[
                { id: null as string | null, name: "All groups" },
                ...cohorts,
              ].map((c) => (
                <Link
                  key={c.id ?? "all"}
                  href={tabHref(c.id)}
                  aria-current={
                    (group?.id ?? null) === c.id ? "page" : undefined
                  }
                  className={`rounded-md border px-3 py-1.5 text-sm ${(group?.id ?? null) === c.id ? "border-foreground font-medium" : "border-border text-muted-foreground"}`}
                >
                  {c.name}
                </Link>
              ))}
            </nav>
          )}
          {cohorts.length > 4 && (
            <form
              method="get"
              action={base}
              className="flex flex-wrap items-end gap-2 text-sm"
            >
              <label className="flex flex-col gap-1">
                <span className="font-medium">Group</span>
                <select
                  name="group"
                  defaultValue={group?.id ?? ""}
                  className="rounded-md border border-border bg-background px-3 py-2"
                >
                  <option value="">All groups</option>
                  {cohorts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="submit"
                className="rounded-md border border-border px-3 py-2"
              >
                Show group
              </button>
            </form>
          )}

          {people.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nobody has started yet. Results show here as soon as someone opens
              the invite link and begins.
            </p>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Tile
                  label="Started"
                  value={String(s.started)}
                  note={`${s.finished} finished (${pct(s.completionRate)})`}
                />
                <Tile
                  label="Average best score"
                  value={num(s.averageBestScore)}
                  note={`First try: ${num(s.averageFirstScore)} of 100`}
                />
                <Tile
                  label="Earned the badge"
                  value={String(s.badges)}
                  note={`Scored ${BADGE_MIN_SCORE} or more. Not a WIOA-recognized credential.`}
                />
                <Tile
                  label="Reported a job"
                  value={String(s.employed)}
                  note={`${s.employedByEmployer} confirmed by an employer, ${s.employedSelf} self-reported. ${s.interviewed} interviewed through the challenge.`}
                />
              </div>

              <div className="space-y-1 rounded-lg bg-sky-50/60 p-4 dark:bg-sky-950/20">
                <h4 className="font-medium">Before and after the lesson</h4>
                {s.gains.pairs === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Nobody has taken the lesson and a retake yet.{" "}
                    {s.lessonCompleted} finished the lesson so far; the gain
                    shows once they retake.
                  </p>
                ) : (
                  <p className="text-sm">
                    {s.gains.pairs} {s.gains.pairs === 1 ? "person" : "people"}{" "}
                    took the lesson and retook the challenge: average score{" "}
                    <strong>{num(s.gains.averageBefore)}</strong> before,{" "}
                    <strong>{num(s.gains.averageAfter)}</strong> after (
                    {s.gains.averageGain != null && s.gains.averageGain >= 0
                      ? "+"
                      : ""}
                    {num(s.gains.averageGain)} points). {s.gains.improved}{" "}
                    improved.
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <h4 className="font-medium">DOL AI Literacy Framework</h4>
                <p className="max-w-2xl text-xs text-muted-foreground">
                  Our mapping of the challenge to the five content areas in{" "}
                  {DOL_FRAMEWORK_SOURCE.notice} ({DOL_FRAMEWORK_SOURCE.issued}),
                  voluntary guidance. Not a DOL review or endorsement. Measured
                  on each person&apos;s latest finished attempt.{" "}
                  <a
                    href={`${mainOrigin()}/noexperience/ai-literacy`}
                    className="underline underline-offset-4"
                  >
                    How each area maps
                  </a>
                </p>
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="py-1 pr-4 font-medium">Content area</th>
                      <th className="py-1 pr-4 font-medium">What we measure</th>
                      <th className="py-1 font-medium">Group</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {DOL_AREAS.map((a) => {
                      const r = s.areas[a.key];
                      return (
                        <tr key={a.key}>
                          <td className="py-2 pr-4">
                            {a.number}. {a.name}
                          </td>
                          <td className="py-2 pr-4 text-muted-foreground">
                            {a.measure}
                          </td>
                          <td className="py-2 tabular-nums">
                            {r.unit === "share"
                              ? pct(r.value)
                              : r.value == null
                                ? "—"
                                : `${r.value} of 100`}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="space-y-2">
                <h4 className="font-medium">Participants</h4>
                {truncated && (
                  <p className="text-xs text-muted-foreground">
                    Showing the most recent attempts. The download has the same
                    people.
                  </p>
                )}
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs text-muted-foreground">
                      <tr>
                        <th className="py-1 pr-4 font-medium">Participant</th>
                        <th className="py-1 pr-4 font-medium">Started</th>
                        <th className="py-1 pr-4 font-medium">Best score</th>
                        <th className="py-1 pr-4 font-medium">
                          Before → after lesson
                        </th>
                        <th className="py-1 font-medium">Job</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {people.slice(0, SHOWN).map((p) => (
                        <tr key={p.key}>
                          <td className="py-2 pr-4">
                            <div>{p.label}</div>
                            {p.email && p.email !== p.label && (
                              <div className="text-xs text-muted-foreground">
                                {p.email}
                              </div>
                            )}
                          </td>
                          <td className="py-2 pr-4 text-muted-foreground">
                            {day.format(p.startedAt)}
                          </td>
                          <td className="py-2 pr-4 tabular-nums">
                            {p.finished ? num(p.bestScore) : "In progress"}
                            {p.badge && (
                              <span className="ml-2 text-xs text-muted-foreground">
                                Badge
                              </span>
                            )}
                          </td>
                          <td className="py-2 pr-4 tabular-nums">
                            {p.before != null && p.after != null
                              ? `${p.before} → ${p.after}`
                              : p.lessonCompleted
                                ? "Lesson done"
                                : "—"}
                          </td>
                          <td className="py-2">
                            {p.employed === "employer-reported"
                              ? "Hired (employer)"
                              : p.employed === "self-reported"
                                ? "Got a job (self)"
                                : p.interviewed
                                  ? "Interviewed"
                                  : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {people.length > SHOWN && (
                  <p className="text-xs text-muted-foreground">
                    Showing {SHOWN} of {people.length}. The download has
                    everyone.
                  </p>
                )}
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
