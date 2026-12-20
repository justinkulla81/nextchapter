"use client";

import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SubmitButton } from "@/components/ui/submit-button";
import { SpinnerCursor } from "@/components/ui/spinner-cursor";
import type { GoogleGroupsFormState } from "@/app/i/[slug]/(portal)/google-groups-actions";

export type GoogleGroupsView =
  | { state: "off" }
  | { state: "locked"; reason: string }
  | { state: "disconnected" }
  | {
      state: "connected";
      serviceAccount: string;
      adminEmail: string;
      groupKey: string;
      groupName: string;
      affiliation: "ALUM" | "STUDENT";
      connectedBy: string;
      connectedAt: string;
      lastSyncAt: string | null;
      lastError: string | null;
      needsReconnect: boolean;
    };

type FormAction = (
  prev: GoogleGroupsFormState,
  formData: FormData,
) => Promise<GoogleGroupsFormState>;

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

export function GoogleGroupsPanel({
  view,
  connect,
  syncNow,
  disconnect,
}: {
  view: GoogleGroupsView;
  connect: FormAction;
  syncNow: () => Promise<{ error?: string; message?: string }>;
  disconnect: () => Promise<{ error?: string }>;
}) {
  if (view.state === "off") return null;
  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-4">
      <div>
        <p className="text-sm font-semibold">Google Workspace groups</p>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Each night, the people in a Google group you choose (your alumni
          email-for-life group, say) come in to the roster, with the Employee
          ID as the student ID. NextChapter only reads, with read-only
          permissions: nothing is written to Google. Suspended accounts are
          left out.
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
        Set up Google Workspace
      </Button>
    );
  return (
    <div className="space-y-3">
      <ol className="max-w-2xl list-decimal space-y-1 pl-5 text-sm">
        <li>
          In Google Cloud, your admin turns on the{" "}
          <strong>Admin SDK API</strong>, creates a{" "}
          <strong>service account</strong> for NextChapter and downloads a{" "}
          <strong>JSON key</strong> for it.
        </li>
        <li>
          In the Google Admin console, a super admin opens Security, Access and
          data control, API controls,{" "}
          <strong>Manage Domain Wide Delegation</strong>, adds the service
          account’s client ID and these read-only scopes:
          <code className="mt-1 block rounded bg-muted px-2 py-1 text-xs break-all">
            https://www.googleapis.com/auth/admin.directory.group.readonly,https://www.googleapis.com/auth/admin.directory.group.member.readonly,https://www.googleapis.com/auth/admin.directory.user.readonly
          </code>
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
  current?: Extract<GoogleGroupsView, { state: "connected" }>;
  /** Outline when Sync now (the panel's primary action) is on screen. */
  secondary?: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  // Controlled, so the values survive the action (React resets the form after it).
  const [affiliation, setAffiliation] = useState<"ALUM" | "STUDENT">(
    current?.affiliation ?? "ALUM",
  );
  const [groupKey, setGroupKey] = useState(current?.groupKey ?? "");
  const [adminEmail, setAdminEmail] = useState(current?.adminEmail ?? "");
  const [key, setKey] = useState("");
  return (
    <form action={formAction} className="max-w-2xl space-y-3">
      <fieldset className="space-y-1">
        <legend className="text-xs font-medium">The group holds</legend>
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
        <label htmlFor="gg-key" className="text-xs font-medium">
          Service account JSON key
        </label>
        <Textarea
          id="gg-key"
          name="serviceKey"
          rows={4}
          autoComplete="off"
          spellCheck={false}
          required={!current}
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder={
            current
              ? `Leave blank to keep the saved key (${current.serviceAccount})`
              : "Paste the whole file, starting with {"
          }
          className="font-mono text-xs"
        />
      </div>
      <div className="space-y-1">
        <label htmlFor="gg-admin" className="text-xs font-medium">
          Admin to read as
        </label>
        <Input
          id="gg-admin"
          name="adminEmail"
          type="email"
          required
          autoComplete="off"
          value={adminEmail}
          onChange={(e) => setAdminEmail(e.target.value)}
          placeholder="it-admin@yourcollege.edu"
        />
        <p className="text-xs text-muted-foreground">
          An admin who can see groups and users. The service account reads as
          them, read only.
        </p>
      </div>
      <div className="space-y-1">
        <label htmlFor="gg-group" className="text-xs font-medium">
          Group’s email address
        </label>
        <Input
          id="gg-group"
          name="groupKey"
          type="email"
          required
          autoComplete="off"
          value={groupKey}
          onChange={(e) => setGroupKey(e.target.value)}
          placeholder="alumni@yourcollege.edu"
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton
          pendingLabel="Reading the group…"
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
  view: Extract<GoogleGroupsView, { state: "connected" }>;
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
        Connected to the group “{view.groupName}” ({view.groupKey}, as{" "}
        {view.affiliation === "STUDENT" ? "students" : "alumni"}), by{" "}
        {view.connectedBy} on {when(view.connectedAt)}. Last sync:{" "}
        {when(view.lastSyncAt)}.
      </p>

      {view.needsReconnect ? (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-destructive">
            Google stopped accepting the service account (its key was deleted
            or its delegation removed). Nothing is moving until it works again.
          </p>
          <ConnectForm
            action={connect}
            submitLabel="Reconnect Google Workspace"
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
              {editing ? "Hide connection settings" : "Change group or key"}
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
            Disconnect Google Workspace
          </Button>
        ) : (
          <div className="space-y-2 rounded-md bg-muted p-3 text-sm">
            <p>
              Stop syncing with Google Workspace and delete the saved key? The
              roster stays as it is. Your admin can also delete the key in
              Google Cloud and remove the delegation.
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
