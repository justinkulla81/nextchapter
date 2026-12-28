"use client";

import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { SubmitButton } from "@/components/ui/submit-button";
import { SpinnerCursor } from "@/components/ui/spinner-cursor";
import type { MoodleFormState } from "@/app/i/[slug]/(portal)/moodle-actions";

export type MoodleView =
  | { state: "off" }
  | { state: "locked"; reason: string }
  | { state: "disconnected" }
  | {
      state: "connected";
      baseUrl: string;
      cohortName: string;
      affiliation: "ALUM" | "STUDENT";
      connectedBy: string;
      connectedAt: string;
      lastSyncAt: string | null;
      lastError: string | null;
      needsReconnect: boolean;
    };

type FormAction = (
  prev: MoodleFormState,
  formData: FormData,
) => Promise<MoodleFormState>;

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

export function MoodlePanel({
  view,
  connect,
  syncNow,
  disconnect,
}: {
  view: MoodleView;
  connect: FormAction;
  syncNow: () => Promise<{ error?: string; message?: string }>;
  disconnect: () => Promise<{ error?: string }>;
}) {
  if (view.state === "off") return null;
  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-4">
      <div>
        <p className="text-sm font-semibold">Moodle</p>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Each night, the people in a Moodle cohort you choose (your alumni,
          or your current students) come in to the roster with the ID number
          from your records system. NextChapter only reads: nothing is written
          to Moodle. Suspended accounts are left out.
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
        Set up Moodle
      </Button>
    );
  return (
    <div className="space-y-3">
      <ol className="max-w-2xl list-decimal space-y-1 pl-5 text-sm">
        <li>
          In Moodle, a site admin turns on <strong>web services</strong>{" "}
          (Advanced features) and the <strong>REST</strong> protocol (Server,
          Web services, Manage protocols).
        </li>
        <li>
          They add a custom service with the functions{" "}
          <strong>core_cohort_get_cohorts</strong>,{" "}
          <strong>core_cohort_get_cohort_members</strong> and{" "}
          <strong>core_user_get_users_by_field</strong>, for a user with a
          system role that has webservice/rest:use, moodle/cohort:view,
          moodle/user:viewdetails, moodle/user:viewalldetails and
          moodle/site:viewuseridentity.
        </li>
        <li>
          Under <strong>Manage tokens</strong> they create a token for that
          user and service. The people to bring in are a site cohort.
        </li>
      </ol>
      <ConnectForm action={connect} submitLabel="Check the token" />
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
  current?: Extract<MoodleView, { state: "connected" }>;
  /** Outline when Sync now (the panel's primary action) is on screen. */
  secondary?: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  // Controlled, so the values survive the action (React resets the form after it).
  const [baseUrl, setBaseUrl] = useState(current?.baseUrl ?? "");
  const [secret, setSecret] = useState("");
  const [, setCohortId] = useState("");
  const [affiliation, setAffiliation] = useState<"ALUM" | "STUDENT">(
    current?.affiliation ?? "ALUM",
  );
  const cohorts = state?.cohorts;
  const picking = !!cohorts?.length && !state?.ok;
  return (
    <form action={formAction} className="max-w-2xl space-y-3">
      <div className="space-y-1">
        <label htmlFor="mo-url" className="text-xs font-medium">
          Moodle address
        </label>
        <Input
          id="mo-url"
          name="baseUrl"
          required
          autoComplete="off"
          value={baseUrl}
          onChange={(e) => setBaseUrl(e.target.value)}
          placeholder="moodle.yourcollege.edu"
        />
      </div>
      <div className="space-y-1">
        <label htmlFor="mo-token" className="text-xs font-medium">
          Web service token
        </label>
        <Input
          id="mo-token"
          name="token"
          type="password"
          autoComplete="new-password"
          required={!current}
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
          placeholder={current ? "Leave blank to keep the saved one" : ""}
        />
      </div>
      {picking && (
        <>
          <div className="space-y-1">
            <label htmlFor="mo-cohort" className="text-xs font-medium">
              Cohort to bring in
            </label>
            <NativeSelect
              id="mo-cohort"
              name="cohortId"
              options={cohorts.map((c) => ({ value: c.id, label: c.name }))}
              defaultValue={state?.suggested ?? ""}
              onChange={setCohortId}
              placeholder="Choose a cohort"
            />
          </div>
          <fieldset className="space-y-1">
            <legend className="text-xs font-medium">The cohort holds</legend>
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
        </>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton
          pendingLabel={picking ? "Reading the cohort…" : "Checking the token…"}
          variant={secondary ? "outline" : "default"}
        >
          {picking ? "Connect this cohort" : submitLabel}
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
  view: Extract<MoodleView, { state: "connected" }>;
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
        Connected to {view.baseUrl}, the cohort “{view.cohortName}” (as{" "}
        {view.affiliation === "STUDENT" ? "students" : "alumni"}), by{" "}
        {view.connectedBy} on {when(view.connectedAt)}. Last sync:{" "}
        {when(view.lastSyncAt)}.
      </p>

      {view.needsReconnect ? (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-destructive">
            Moodle stopped accepting the token (it was deleted or expired).
            Nothing is moving until a working token is entered.
          </p>
          <ConnectForm
            action={connect}
            submitLabel="Reconnect Moodle"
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
              {editing ? "Hide connection settings" : "Change cohort or token"}
            </Button>
            {editing && (
              <ConnectForm
                action={connect}
                submitLabel="Check the key"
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
            Disconnect Moodle
          </Button>
        ) : (
          <div className="space-y-2 rounded-md bg-muted p-3 text-sm">
            <p>
              Stop syncing with Moodle and delete the saved token? The roster
              stays as it is. Your Moodle administrator can also delete the
              token.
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
