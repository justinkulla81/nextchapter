"use client";

import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import { SpinnerCursor } from "@/components/ui/spinner-cursor";
import { ZONES } from "@/lib/higher-ed/hivebrite/map";
import type { HivebriteFormState } from "@/app/i/[slug]/(portal)/hivebrite-actions";

export type HivebriteView =
  | { state: "off" }
  | { state: "locked"; reason: string }
  | { state: "disconnected" }
  | {
      state: "connected";
      zone: string;
      clientId: string;
      members: number | null;
      firstReadDone: boolean;
      affiliation: "ALUM" | "STUDENT";
      connectedBy: string;
      connectedAt: string;
      lastSyncAt: string | null;
      lastError: string | null;
      needsReconnect: boolean;
    };

type FormAction = (
  prev: HivebriteFormState,
  formData: FormData,
) => Promise<HivebriteFormState>;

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

export function HivebritePanel({
  view,
  connect,
  syncNow,
  disconnect,
}: {
  view: HivebriteView;
  connect: FormAction;
  syncNow: () => Promise<{ error?: string; message?: string }>;
  disconnect: () => Promise<{ error?: string }>;
}) {
  if (view.state === "off") return null;
  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-4">
      <div>
        <p className="text-sm font-semibold">Hivebrite</p>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Each night, your Hivebrite community’s members come in to the roster,
          with the external ID as the student ID. NextChapter only reads:
          nothing is written to Hivebrite. Deceased members are marked do not
          contact, and members’ own do-not-contact choice carries over.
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
        Set up Hivebrite
      </Button>
    );
  return (
    <div className="space-y-3">
      <ol className="max-w-2xl list-decimal space-y-1 pl-5 text-sm">
        <li>
          In the Hivebrite Back Office, an admin who can manage users and has
          the <strong>External integrations</strong> permission opens
          Integrations, External integrations,{" "}
          <strong>Service apps</strong>, and creates one named NextChapter.
        </li>
        <li>
          They copy its <strong>client ID</strong> and{" "}
          <strong>client secret</strong> (the secret is shown once). Your
          community needs API access on its Hivebrite plan.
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
  current?: Extract<HivebriteView, { state: "connected" }>;
  /** Outline when Sync now (the panel's primary action) is on screen. */
  secondary?: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  // Controlled, so the values survive the action (React resets the form after it).
  const [affiliation, setAffiliation] = useState<"ALUM" | "STUDENT">(
    current?.affiliation ?? "ALUM",
  );
  const [zone, setZone] = useState(current?.zone ?? "us");
  const [clientId, setClientId] = useState(current?.clientId ?? "");
  const [secret, setSecret] = useState("");
  return (
    <form action={formAction} className="max-w-2xl space-y-3">
      <fieldset className="space-y-1">
        <legend className="text-xs font-medium">The community holds</legend>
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
      <fieldset className="space-y-1">
        <legend className="text-xs font-medium">Your community’s region</legend>
        <input type="hidden" name="zone" value={zone} />
        <div className="flex flex-wrap gap-2">
          {ZONES.map((z) => (
            <Button
              key={z.value}
              type="button"
              size="sm"
              variant={zone === z.value ? "secondary" : "outline"}
              aria-pressed={zone === z.value}
              onClick={() => setZone(z.value)}
            >
              {z.label}
            </Button>
          ))}
        </div>
      </fieldset>
      <div className="space-y-1">
        <label htmlFor="hb-client" className="text-xs font-medium">
          Client ID
        </label>
        <Input
          id="hb-client"
          name="clientId"
          required
          autoComplete="off"
          value={clientId}
          onChange={(e) => setClientId(e.target.value)}
        />
      </div>
      <div className="space-y-1">
        <label htmlFor="hb-secret" className="text-xs font-medium">
          Client secret
        </label>
        <Input
          id="hb-secret"
          name="clientSecret"
          type="password"
          autoComplete="new-password"
          required={!current}
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
          placeholder={current ? "Leave blank to keep the saved one" : ""}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton
          pendingLabel="Reading the community…"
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
  view: Extract<HivebriteView, { state: "connected" }>;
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
        Connected to your community (
        {ZONES.find((z) => z.value === view.zone)?.label ?? view.zone}
        {view.members !== null
          ? `, ${view.members.toLocaleString("en-US")} members`
          : ""}
        , as {view.affiliation === "STUDENT" ? "students" : "alumni"}), by{" "}
        {view.connectedBy} on {when(view.connectedAt)}. Last sync:{" "}
        {when(view.lastSyncAt)}.
      </p>
      {!view.firstReadDone && !view.needsReconnect && (
        <p className="max-w-2xl text-sm text-muted-foreground">
          The first full read is under way. Hivebrite sends 30 full profiles a
          call, so a large community comes in over a few nights. After that,
          each night reads only the profiles that changed.
        </p>
      )}

      {view.needsReconnect ? (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-destructive">
            Hivebrite stopped accepting the Service App (it was deleted or its
            secret changed). Nothing is moving until it is reconnected.
          </p>
          <ConnectForm
            action={connect}
            submitLabel="Reconnect Hivebrite"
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
              {editing ? "Hide connection settings" : "Change the Service App"}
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
            Disconnect Hivebrite
          </Button>
        ) : (
          <div className="space-y-2 rounded-md bg-muted p-3 text-sm">
            <p>
              Stop syncing with Hivebrite and delete the saved secret? The
              roster stays as it is. Your Hivebrite admin can also delete the
              Service App.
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
