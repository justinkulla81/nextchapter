"use client";

import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import { SpinnerCursor } from "@/components/ui/spinner-cursor";
import type { AnthologyStudentFormState } from "@/app/i/[slug]/(portal)/anthology-student-actions";

export type AnthologyStudentView =
  | { state: "off" }
  | { state: "locked"; reason: string }
  | { state: "disconnected" }
  | {
      state: "connected";
      apiRoot: string;
      filter: string;
      affiliation: "ALUM" | "STUDENT";
      connectedBy: string;
      connectedAt: string;
      lastSyncAt: string | null;
      lastError: string | null;
      needsReconnect: boolean;
    };

type FormAction = (
  prev: AnthologyStudentFormState,
  formData: FormData,
) => Promise<AnthologyStudentFormState>;

const AFFILIATIONS = [
  { value: "ALUM", label: "Alumni" },
  { value: "STUDENT", label: "Students" },
] as const;

const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("en-US", {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "not yet";

export function AnthologyStudentPanel({
  view,
  connect,
  syncNow,
  disconnect,
}: {
  view: AnthologyStudentView;
  connect: FormAction;
  syncNow: () => Promise<{ error?: string; message?: string }>;
  disconnect: () => Promise<{ error?: string }>;
}) {
  if (view.state === "off") return null;
  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-4">
      <div>
        <p className="text-sm font-semibold">Anthology Student</p>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Each night, the students your filter picks out (your graduates, say)
          come in to the roster. NextChapter only reads: nothing is written to
          Anthology Student. Deceased and FERPA-restricted students are left
          out.
        </p>
      </div>
      {view.state === "locked" && (
        <p className="text-sm text-muted-foreground">{view.reason}</p>
      )}
      {view.state === "disconnected" && <Disconnected connect={connect} />}
      {view.state === "connected" && (
        <Connected
          view={view}
          connect={connect}
          syncNow={syncNow}
          disconnect={disconnect}
        />
      )}
    </div>
  );
}

function Disconnected({ connect }: { connect: FormAction }) {
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <Button
        type="button"
        variant="outline"
        aria-expanded={false}
        onClick={() => setOpen(true)}
      >
        Set up Anthology Student
      </Button>
    );
  return (
    <div className="space-y-3">
      <ol className="max-w-2xl list-decimal space-y-1 pl-5 text-sm">
        <li>
          In Anthology Student, your administrator creates an{" "}
          <strong>application key</strong> for NextChapter (New, a calling
          application name, an expiry date up to two years out) and copies it:
          it is shown once.
        </li>
        <li>
          They give the key’s staff member the{" "}
          <strong>Common.Student.Get</strong> and{" "}
          <strong>Common.Student.Query</strong> operations.
        </li>
        <li>
          Your IT team writes the filter that picks out the students to bring
          in, such as your graduates’ school status. Leave it blank to bring in
          everyone the key can see.
        </li>
      </ol>
      <ConnectForm action={connect} submitLabel="Check and connect" />
    </div>
  );
}

function ConnectForm({
  action,
  submitLabel,
  current,
  secondary,
}: {
  action: FormAction;
  submitLabel: string;
  /** The saved connection, when replacing it. */
  current?: Extract<AnthologyStudentView, { state: "connected" }>;
  /** Outline when Sync now (the panel's primary action) is on screen. */
  secondary?: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  // Controlled, so the values survive the action (React resets the form after it).
  const [affiliation, setAffiliation] = useState<"ALUM" | "STUDENT">(
    current?.affiliation ?? "ALUM",
  );
  const [root, setRoot] = useState(current?.apiRoot ?? "");
  const [filter, setFilter] = useState(current?.filter ?? "");
  const [key, setKey] = useState("");
  return (
    <form action={formAction} className="max-w-2xl space-y-3">
      <fieldset className="space-y-1">
        <legend className="text-xs font-medium">Bring them in as</legend>
        <input type="hidden" name="affiliation" value={affiliation} />
        <div className="flex flex-wrap gap-2">
          {AFFILIATIONS.map((o) => (
            <Button
              key={o.value}
              type="button"
              size="sm"
              variant={affiliation === o.value ? "secondary" : "outline"}
              aria-pressed={affiliation === o.value}
              onClick={() => setAffiliation(o.value)}
            >
              {o.label}
            </Button>
          ))}
        </div>
      </fieldset>
      <div className="space-y-1">
        <label htmlFor="as-root" className="text-xs font-medium">
          API root address
        </label>
        <Input
          id="as-root"
          name="apiRoot"
          required
          value={root}
          onChange={(e) => setRoot(e.target.value)}
          placeholder="https://yourcollege.campusnexus.cloud"
        />
      </div>
      <div className="space-y-1">
        <label htmlFor="as-key" className="text-xs font-medium">
          Application key
        </label>
        <Input
          id="as-key"
          name="applicationKey"
          type="password"
          autoComplete="new-password"
          required={!current}
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder={current ? "Leave blank to keep the saved one" : ""}
        />
        <p className="text-xs text-muted-foreground">
          Keys expire (two years at most). When yours does, the sync stops and
          this panel asks for a new one.
        </p>
      </div>
      <div className="space-y-1">
        <label htmlFor="as-filter" className="text-xs font-medium">
          Which students (OData filter, optional)
        </label>
        <Input
          id="as-filter"
          name="filter"
          autoComplete="off"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="font-mono text-xs"
        />
        <p className="text-xs text-muted-foreground">
          A filter on Students, as your IT team would write it for the API.
          Blank brings in everyone the key can see.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton
          pendingLabel="Checking the key…"
          variant={secondary ? "outline" : "default"}
        >
          {submitLabel}
        </SubmitButton>
        <SpinnerCursor />
        {state?.error && (
          <p role="alert" className="text-sm text-destructive">
            {state.error}
          </p>
        )}
        {state?.message && !state.error && (
          <p role="status" className="text-sm">
            {state.message}
          </p>
        )}
      </div>
    </form>
  );
}

function Connected({
  view,
  connect,
  syncNow,
  disconnect,
}: {
  view: Extract<AnthologyStudentView, { state: "connected" }>;
  connect: FormAction;
  syncNow: () => Promise<{ error?: string; message?: string }>;
  disconnect: () => Promise<{ error?: string }>;
}) {
  const [syncing, startSync] = useTransition();
  const [syncMsg, setSyncMsg] = useState<{
    text: string;
    error?: boolean;
  } | null>(null);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [leaving, startLeave] = useTransition();
  const [leaveError, setLeaveError] = useState<string | null>(null);

  return (
    <div className="space-y-4">
      <p className="text-sm">
        Connected to {view.apiRoot.replace(/^https:\/\//, "")}{" "}
        {view.filter
          ? `(filtered, as ${view.affiliation === "STUDENT" ? "students" : "alumni"})`
          : `(every student, as ${view.affiliation === "STUDENT" ? "students" : "alumni"})`}
        , by{" "}
        {view.connectedBy} on {when(view.connectedAt)}. Last sync:{" "}
        {when(view.lastSyncAt)}.
      </p>

      {view.needsReconnect ? (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-destructive">
            Anthology Student stopped accepting the application key (most often
            it expired). Nothing is moving until a new key is entered.
          </p>
          <ConnectForm
            action={connect}
            submitLabel="Reconnect Anthology Student"
            current={view}
          />
        </div>
      ) : (
        <>
          {view.lastError && (
            <p role="alert" className="text-sm text-destructive">
              Last sync stopped: {view.lastError}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            {/* The panel's one primary action once connected. */}
            <Button
              type="button"
              disabled={syncing}
              className={syncing ? "cursor-wait" : undefined}
              onClick={() =>
                startSync(async () => {
                  setSyncMsg(null);
                  const r = await syncNow();
                  setSyncMsg(
                    r.error
                      ? { text: r.error, error: true }
                      : { text: r.message ?? "Synced." },
                  );
                })
              }
            >
              {syncing ? "Syncing…" : "Sync now"}
            </Button>
            <SpinnerCursor active={syncing} />
            {syncMsg && (
              <span
                role={syncMsg.error ? "alert" : "status"}
                className={
                  syncMsg.error ? "text-sm text-destructive" : "text-sm"
                }
              >
                {syncMsg.text}
              </span>
            )}
          </div>
          <div className="space-y-3">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={editing}
              onClick={() => setEditing((v) => !v)}
            >
              {editing ? "Hide connection settings" : "Change filter or key"}
            </Button>
            {editing && (
              <ConnectForm
                action={connect}
                submitLabel="Check and save"
                current={view}
                secondary
              />
            )}
          </div>
        </>
      )}

      <div className="space-y-2 pt-2">
        {!confirming ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setConfirming(true)}
          >
            Disconnect Anthology Student
          </Button>
        ) : (
          <div className="space-y-2 rounded-md bg-muted p-3 text-sm">
            <p>
              Stop syncing with Anthology Student and delete the saved key? The
              roster stays as it is. Your administrator can also expire the key
              in Anthology.
            </p>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                autoFocus
                onClick={() => setConfirming(false)}
              >
                Keep connected
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={leaving}
                className={leaving ? "cursor-wait" : undefined}
                onClick={() =>
                  startLeave(async () => {
                    const r = await disconnect();
                    if (r.error) setLeaveError(r.error);
                  })
                }
              >
                {leaving ? "Disconnecting…" : "Disconnect"}
              </Button>
            </div>
            {leaveError && (
              <p role="alert" className="text-destructive">
                {leaveError}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
