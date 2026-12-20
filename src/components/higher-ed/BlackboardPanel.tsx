"use client";

import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { SubmitButton } from "@/components/ui/submit-button";
import { SpinnerCursor } from "@/components/ui/spinner-cursor";
import type { BlackboardFormState } from "@/app/i/[slug]/(portal)/blackboard-actions";

export type BlackboardView =
  | { state: "off" }
  | { state: "locked"; reason: string }
  | { state: "disconnected" }
  | {
      state: "connected";
      host: string;
      appKey: string;
      roleId: string;
      roleName: string;
      affiliation: "ALUM" | "STUDENT";
      connectedBy: string;
      connectedAt: string;
      lastSyncAt: string | null;
      lastError: string | null;
      needsReconnect: boolean;
    };

type FormAction = (
  prev: BlackboardFormState,
  formData: FormData,
) => Promise<BlackboardFormState>;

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

export function BlackboardPanel({
  view,
  connect,
  syncNow,
  disconnect,
}: {
  view: BlackboardView;
  connect: FormAction;
  syncNow: () => Promise<{ error?: string; message?: string }>;
  disconnect: () => Promise<{ error?: string }>;
}) {
  if (view.state === "off") return null;
  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-4">
      <div>
        <p className="text-sm font-semibold">Blackboard Learn</p>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Each night, the people with a Blackboard institution role you choose
          (Alumni, say, or Student) come in to the roster, with the student ID
          from your records system. NextChapter only reads: nothing is written
          to Blackboard.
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
        Set up Blackboard
      </Button>
    );
  return (
    <div className="space-y-3">
      <ol className="max-w-2xl list-decimal space-y-1 pl-5 text-sm">
        <li>
          Someone at your college signs in to the{" "}
          <strong>Anthology Developer Portal</strong> (developer.anthology.com),
          registers an application named NextChapter and copies its{" "}
          <strong>Application ID</strong>, <strong>key</strong> and{" "}
          <strong>secret</strong> (the secret is shown once).
        </li>
        <li>
          A Blackboard system admin opens System Admin,{" "}
          <strong>REST API Integrations</strong>, Create Integration, pastes
          the Application ID and picks a Learn user for it. That user’s role
          needs <strong>system.user.VIEW</strong> and{" "}
          <strong>system.institutionrole.VIEW</strong>. End User Access: No.
        </li>
      </ol>
      <ConnectForm action={connect} submitLabel="Check the application" />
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
  current?: Extract<BlackboardView, { state: "connected" }>;
  /** Outline when Sync now (the panel's primary action) is on screen. */
  secondary?: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  // Controlled, so the values survive the action (React resets the form after it).
  const [host, setHost] = useState(current?.host ?? "");
  const [appKey, setAppKey] = useState(current?.appKey ?? "");
  const [secret, setSecret] = useState("");
  const [affiliation, setAffiliation] = useState<"ALUM" | "STUDENT">(
    current?.affiliation ?? "ALUM",
  );
  const roles = state?.roles;
  const picking = !!roles?.length && !state?.ok;
  // Follow the role's name when it says which it is; the buttons can still change it.
  const pickRole = (id: string) => {
    const r = roles?.find((x) => x.id === id);
    const label = r ? `${r.id} ${r.name}` : "";
    if (/alum/i.test(label)) setAffiliation("ALUM");
    else if (/student/i.test(label)) setAffiliation("STUDENT");
  };
  return (
    <form action={formAction} className="max-w-2xl space-y-3">
      <div className="space-y-1">
        <label htmlFor="bb-host" className="text-xs font-medium">
          Blackboard address
        </label>
        <Input
          id="bb-host"
          name="host"
          required
          autoComplete="off"
          value={host}
          onChange={(e) => setHost(e.target.value)}
          placeholder="school.blackboard.com"
        />
      </div>
      <div className="space-y-1">
        <label htmlFor="bb-key" className="text-xs font-medium">
          Application key
        </label>
        <Input
          id="bb-key"
          name="appKey"
          required
          autoComplete="off"
          value={appKey}
          onChange={(e) => setAppKey(e.target.value)}
        />
      </div>
      <div className="space-y-1">
        <label htmlFor="bb-secret" className="text-xs font-medium">
          Application secret
        </label>
        <Input
          id="bb-secret"
          name="appSecret"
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
            <label htmlFor="bb-role" className="text-xs font-medium">
              Institution role to bring in
            </label>
            <NativeSelect
              id="bb-role"
              name="roleId"
              options={roles.map((r) => ({ value: r.id, label: r.name }))}
              defaultValue={state?.suggested ?? ""}
              onChange={pickRole}
              placeholder="Choose a role"
            />
          </div>
          <fieldset className="space-y-1">
            <legend className="text-xs font-medium">The role holds</legend>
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
          pendingLabel={picking ? "Reading the role…" : "Checking the application…"}
          variant={secondary ? "outline" : "default"}
        >
          {picking ? "Connect this role" : submitLabel}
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
  view: Extract<BlackboardView, { state: "connected" }>;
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
        Connected to {view.host}, role “{view.roleName}” (as{" "}
        {view.affiliation === "STUDENT" ? "students" : "alumni"}), by{" "}
        {view.connectedBy} on {when(view.connectedAt)}. Last sync:{" "}
        {when(view.lastSyncAt)}.
      </p>

      {view.needsReconnect ? (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-destructive">
            Blackboard stopped accepting the application (the integration was
            turned off or the secret changed). Nothing is moving until it is
            reconnected.
          </p>
          <ConnectForm
            action={connect}
            submitLabel="Reconnect Blackboard"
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
              {editing ? "Hide connection settings" : "Change role or key"}
            </Button>
            {editing && (
              <ConnectForm
                action={connect}
                submitLabel="Check the application"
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
            Disconnect Blackboard
          </Button>
        ) : (
          <div className="space-y-2 rounded-md bg-muted p-3 text-sm">
            <p>
              Stop syncing with Blackboard and delete the saved secret? The
              roster stays as it is. Your Blackboard admin can also turn off
              the integration.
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
