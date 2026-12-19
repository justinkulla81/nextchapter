"use client";

import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import { SpinnerCursor } from "@/components/ui/spinner-cursor";
import type { WorkdayFormState } from "@/app/i/[slug]/(portal)/workday-actions";

export type WorkdayView =
  | { state: "off" }
  | { state: "locked"; reason: string }
  | { state: "disconnected" }
  | {
      state: "connected";
      host: string;
      tenant: string;
      connectedBy: string;
      connectedAt: string;
      lastSyncAt: string | null;
      lastError: string | null;
      needsReconnect: boolean;
    };

type FormAction = (
  prev: WorkdayFormState,
  formData: FormData,
) => Promise<WorkdayFormState>;

const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("en-US", {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "not yet";

const ALIASES =
  "external_id (Student ID), email, first_name, last_name; optional affiliation (Alumni or Student; alumni when left out), class_year, degree, major, school, department, deceased, confidential";

export function WorkdayPanel({
  view,
  connect,
  syncNow,
  disconnect,
}: {
  view: WorkdayView;
  connect: FormAction;
  syncNow: () => Promise<{ error?: string; message?: string }>;
  disconnect: () => Promise<{ error?: string }>;
}) {
  if (view.state === "off") return null;
  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-4">
      <div>
        <p className="text-sm font-semibold">Workday Student</p>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Each night, the people in a Workday report come in to the roster.
          NextChapter only reads: nothing is written to Workday. People marked
          deceased or confidential (FERPA) in the report are left out.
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
        Set up Workday Student
      </Button>
    );
  return (
    <div className="space-y-3">
      <ol className="max-w-2xl list-decimal space-y-1 pl-5 text-sm">
        <li>
          Your Workday admin runs{" "}
          <strong>Create Integration System User</strong> (no UI sessions,
          password exempt from expiry), adds it to an integration security group
          with Get on the student data the report uses, and activates the
          security changes.
        </li>
        <li>
          They build an <strong>Advanced</strong> custom report of the people to
          bring in, set each field’s XML alias to{" "}
          <span className="font-mono text-xs">{ALIASES}</span>, tick{" "}
          <strong>Enable As Web Service</strong>, and share it with the
          integration user.
        </li>
        <li>
          From the report’s menu: <strong>Web Service</strong>, then{" "}
          <strong>View URLs</strong>, then copy the JSON address.
        </li>
      </ol>
      <ConnectForm action={connect} submitLabel="Connect Workday" />
    </div>
  );
}

function ConnectForm({
  action,
  submitLabel,
  replacing,
  secondary,
}: {
  action: FormAction;
  submitLabel: string;
  replacing?: boolean;
  /** Outline when Sync now (the panel's primary action) is on screen. */
  secondary?: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  return (
    <form action={formAction} className="max-w-2xl space-y-3">
      <div className="space-y-1">
        <label htmlFor="wd-url" className="text-xs font-medium">
          Report JSON address
        </label>
        <Input
          id="wd-url"
          name="reportUrl"
          required
          placeholder="https://wd5-services1.myworkday.com/ccx/service/customreport2/tenant/owner/NextChapter_Roster?format=json"
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor="wd-user" className="text-xs font-medium">
            Integration System User
          </label>
          <Input id="wd-user" name="username" autoComplete="off" required />
        </div>
        <div className="space-y-1">
          <label htmlFor="wd-pass" className="text-xs font-medium">
            Password
          </label>
          <Input
            id="wd-pass"
            name="password"
            type="password"
            autoComplete="new-password"
            required={!replacing}
            placeholder={replacing ? "Leave blank to keep the saved one" : ""}
          />
        </div>
      </div>
      {replacing && (
        <p className="text-xs text-muted-foreground">
          Enter the address again: the saved one is kept encrypted and isn’t
          shown.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton
          pendingLabel="Running the report…"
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
        {state?.ok && (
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
  view: Extract<WorkdayView, { state: "connected" }>;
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
        Connected to {view.tenant} ({view.host}) by {view.connectedBy} on{" "}
        {when(view.connectedAt)}. Last sync: {when(view.lastSyncAt)}.
      </p>

      {view.needsReconnect ? (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-destructive">
            Workday stopped accepting the integration user (its password
            changed, or it lost access to the report). Nothing is moving until
            the login is entered again.
          </p>
          <ConnectForm
            action={connect}
            submitLabel="Reconnect Workday"
            replacing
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
              {editing ? "Hide address and login" : "Change address or login"}
            </Button>
            {editing && (
              <ConnectForm
                action={connect}
                submitLabel="Save address and login"
                replacing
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
            Disconnect Workday
          </Button>
        ) : (
          <div className="space-y-2 rounded-md bg-muted p-3 text-sm">
            <p>
              Stop syncing with Workday and delete the saved address and login?
              The roster stays as it is. Your Workday admin can also remove the
              integration user.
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
