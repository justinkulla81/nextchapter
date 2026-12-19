"use client";

import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import { SpinnerCursor } from "@/components/ui/spinner-cursor";
import type { EncompassFormState } from "@/app/i/[slug]/(portal)/encompass-actions";

export type EncompassView =
  | { state: "off" }
  | { state: "locked"; reason: string }
  | { state: "disconnected" }
  | {
      state: "connected";
      region: string;
      columns: readonly string[];
      syncedThrough: string | null;
      connectedBy: string;
      connectedAt: string;
      lastSyncAt: string | null;
      lastError: string | null;
      needsReconnect: boolean;
    };

type FormAction = (
  prev: EncompassFormState,
  formData: FormData,
) => Promise<EncompassFormState>;

const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("en-US", {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "not yet";

const REGIONS = [
  ["US", "United States"],
  ["CA", "Canada"],
  ["AU", "Australia"],
] as const;

export function EncompassPanel({
  view,
  connect,
  syncNow,
  disconnect,
}: {
  view: EncompassView;
  connect: FormAction;
  syncNow: () => Promise<{ error?: string; message?: string }>;
  disconnect: () => Promise<{ error?: string }>;
}) {
  if (view.state === "off") return null;
  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-4">
      <div>
        <p className="text-sm font-semibold">Anthology Encompass</p>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Each night, alumni changed in your Encompass site (formerly iModules,
          now part of Encoura) come in to the roster with class year.
          NextChapter only reads: nothing is written to Encompass. Members
          marked deceased are left out.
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
        Set up Encompass
      </Button>
    );
  return (
    <div className="space-y-3">
      <p className="max-w-2xl text-sm">
        Ask your Encompass Customer Success Manager for a web services login (a
        GUID) and password for NextChapter. NextChapter finds your site’s email,
        name and class year columns itself.
      </p>
      <ConnectForm action={connect} submitLabel="Connect Encompass" />
    </div>
  );
}

function ConnectForm({
  action,
  submitLabel,
  replacing,
  secondary,
  current,
}: {
  action: FormAction;
  submitLabel: string;
  replacing?: boolean;
  current?: string;
  /** Outline when Sync now (the panel's primary action) is on screen. */
  secondary?: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const [region, setRegion] = useState<string>(current ?? "US");
  return (
    <form action={formAction} className="max-w-2xl space-y-3">
      <div className="space-y-1">
        <p className="text-xs font-medium" id="enc-region-label">
          Where your site is hosted
        </p>
        <input type="hidden" name="region" value={region} />
        <div
          className="flex flex-wrap gap-2"
          role="radiogroup"
          aria-labelledby="enc-region-label"
        >
          {REGIONS.map(([k, l]) => (
            <Button
              key={k}
              type="button"
              size="sm"
              role="radio"
              aria-checked={region === k}
              variant={region === k ? "default" : "outline"}
              onClick={() => setRegion(k)}
            >
              {l}
            </Button>
          ))}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor="enc-login" className="text-xs font-medium">
            Web services login (GUID)
          </label>
          <Input id="enc-login" name="login" autoComplete="off" required />
        </div>
        <div className="space-y-1">
          <label htmlFor="enc-pass" className="text-xs font-medium">
            Password
          </label>
          <Input
            id="enc-pass"
            name="password"
            type="password"
            autoComplete="new-password"
            required={!replacing}
            placeholder={replacing ? "Leave blank to keep the saved one" : ""}
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton
          pendingLabel="Checking with Encompass…"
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
  view: Extract<EncompassView, { state: "connected" }>;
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
        Connected by {view.connectedBy} on {when(view.connectedAt)}. Last sync:{" "}
        {when(view.lastSyncAt)}. Changes read up to: {when(view.syncedThrough)}.
      </p>
      {view.columns.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Columns used: {view.columns.join(", ")}.
        </p>
      )}

      {view.needsReconnect ? (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-destructive">
            Encompass stopped accepting the web services login (its password
            changed, or the login was turned off). Nothing is moving until the
            login is entered again.
          </p>
          <ConnectForm
            action={connect}
            submitLabel="Reconnect Encompass"
            current={view.region}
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
              {editing ? "Hide login" : "Change login"}
            </Button>
            {editing && (
              <ConnectForm
                action={connect}
                submitLabel="Save login"
                replacing
                current={view.region}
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
            Disconnect Encompass
          </Button>
        ) : (
          <div className="space-y-2 rounded-md bg-muted p-3 text-sm">
            <p>
              Stop syncing with Encompass and delete the saved login? The roster
              stays as it is. Your Customer Success Manager can also turn the
              login off.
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
