"use client";

import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { SubmitButton } from "@/components/ui/submit-button";
import { SpinnerCursor } from "@/components/ui/spinner-cursor";
import type { SalesforceFormState } from "@/app/i/[slug]/(portal)/salesforce-actions";

export type SalesforceView =
  | { state: "off" }
  | { state: "locked"; reason: string }
  | { state: "disconnected" }
  | {
      state: "connected";
      host: string;
      clientId: string;
      listViewName: string;
      affiliation: "ALUM" | "STUDENT";
      connectedBy: string;
      connectedAt: string;
      lastSyncAt: string | null;
      lastError: string | null;
      needsReconnect: boolean;
    };

type FormAction = (
  prev: SalesforceFormState,
  formData: FormData,
) => Promise<SalesforceFormState>;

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

export function SalesforcePanel({
  view,
  connect,
  syncNow,
  disconnect,
}: {
  view: SalesforceView;
  connect: FormAction;
  syncNow: () => Promise<{ error?: string; message?: string }>;
  disconnect: () => Promise<{ error?: string }>;
}) {
  if (view.state === "off") return null;
  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-4">
      <div>
        <p className="text-sm font-semibold">Salesforce Education Cloud</p>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Each night, the contacts in a Salesforce list view you choose come in
          to the roster. NextChapter only reads: nothing is written to
          Salesforce. Deceased and FERPA-confidential contacts are left out, and
          Email Opt Out and Do Not Contact carry over.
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
        Set up Salesforce
      </Button>
    );
  return (
    <div className="space-y-3">
      <ol className="max-w-2xl list-decimal space-y-1 pl-5 text-sm">
        <li>
          In Salesforce Setup, your admin creates an app for NextChapter (App
          Manager or External Client App Manager) with OAuth on, the{" "}
          <strong>api</strong> scope and{" "}
          <strong>Enable Client Credentials Flow</strong> ticked.
        </li>
        <li>
          In the app’s policies, they set <strong>Run As</strong> to an
          integration user whose permission set can read Contacts and the
          fields you want (class year, degree, major). Note the consumer key and
          secret (Manage Consumer Details).
        </li>
        <li>
          Someone saves a <strong>Contact list view</strong> of the people to
          bring in and shares it with that user. Works with Education Cloud and
          EDA fields.
        </li>
      </ol>
      <ConnectForm action={connect} submitLabel="Check the app" />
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
  current?: Extract<SalesforceView, { state: "connected" }>;
  /** Outline when Sync now (the panel's primary action) is on screen. */
  secondary?: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  // Controlled, so the values survive the action (React resets the form after it).
  const [affiliation, setAffiliation] = useState<"ALUM" | "STUDENT">(
    current?.affiliation ?? "ALUM",
  );
  const [host, setHost] = useState(current?.host ?? "");
  const [clientId, setClientId] = useState(current?.clientId ?? "");
  const [secret, setSecret] = useState("");
  const [viewId, setViewId] = useState("");
  const views = state?.views;
  const picking = !!views?.length && !state?.ok;
  return (
    <form action={formAction} className="max-w-2xl space-y-3">
      <fieldset className="space-y-1">
        <legend className="text-xs font-medium">The list view holds</legend>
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
        <label htmlFor="sf-host" className="text-xs font-medium">
          My Domain address
        </label>
        <Input
          id="sf-host"
          name="host"
          required
          value={host}
          onChange={(e) => setHost(e.target.value)}
          placeholder="yourcollege.my.salesforce.com"
        />
        <p className="text-xs text-muted-foreground">
          Setup, My Domain. A sandbox address works too.
        </p>
      </div>
      <div className="space-y-1">
        <label htmlFor="sf-key" className="text-xs font-medium">
          Consumer key
        </label>
        <Input
          id="sf-key"
          name="clientId"
          required
          autoComplete="off"
          value={clientId}
          onChange={(e) => setClientId(e.target.value)}
        />
      </div>
      <div className="space-y-1">
        <label htmlFor="sf-secret" className="text-xs font-medium">
          Consumer secret
        </label>
        <Input
          id="sf-secret"
          name="clientSecret"
          type="password"
          autoComplete="new-password"
          required={!current}
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
          placeholder={current ? "Leave blank to keep the saved one" : ""}
        />
      </div>
      {picking && (
        <div className="space-y-1">
          <label htmlFor="sf-view" className="text-xs font-medium">
            Contact list view
          </label>
          <NativeSelect
            id="sf-view"
            name="listViewId"
            options={views.map((v) => ({ value: v.id, label: v.name }))}
            defaultValue={viewId}
            onChange={setViewId}
            placeholder="Choose a list view"
          />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton
          pendingLabel={picking ? "Reading the list view…" : "Checking the app…"}
          variant={secondary ? "outline" : "default"}
        >
          {picking ? "Connect this list view" : submitLabel}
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
  view: Extract<SalesforceView, { state: "connected" }>;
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
        Connected to {view.host}, list view “{view.listViewName}” (as{" "}
        {view.affiliation === "STUDENT" ? "students" : "alumni"}), by{" "}
        {view.connectedBy} on {when(view.connectedAt)}. Last sync:{" "}
        {when(view.lastSyncAt)}.
      </p>

      {view.needsReconnect ? (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-destructive">
            Salesforce stopped accepting the app (its secret was changed, the
            app or its run-as user was turned off, or the client credentials
            flow was switched off). Nothing is moving until it is fixed and
            the app is checked again.
          </p>
          <ConnectForm
            action={connect}
            submitLabel="Reconnect Salesforce"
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
              {editing ? "Hide connection settings" : "Change list view or secret"}
            </Button>
            {editing && (
              <ConnectForm
                action={connect}
                submitLabel="Check the app"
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
            Disconnect Salesforce
          </Button>
        ) : (
          <div className="space-y-2 rounded-md bg-muted p-3 text-sm">
            <p>
              Stop syncing with Salesforce and delete the saved app secret? The
              roster stays as it is. Your Salesforce admin can also delete the
              app.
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
