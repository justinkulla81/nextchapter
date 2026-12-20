"use client";

import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import { SpinnerCursor } from "@/components/ui/spinner-cursor";
import type { BrightspaceFormState } from "@/app/i/[slug]/(portal)/brightspace-actions";

type Saved = {
  redirectUri: string;
  host: string;
  clientId: string;
  roleName: string;
  affiliation: "ALUM" | "STUDENT";
};

type Connected = Saved & {
  state: "connected";
  connectedBy: string;
  connectedAt: string;
  lastSyncAt: string | null;
  lastError: string | null;
  needsReconnect: boolean;
};

export type BrightspaceView =
  | { state: "off" }
  | { state: "locked"; reason: string }
  | { state: "disconnected"; redirectUri: string }
  | (Saved & { state: "pending" })
  | Connected;

const AFFILIATIONS = [
  { value: "STUDENT", label: "Students" },
  { value: "ALUM", label: "Alumni" },
] as const;

type FormAction = (
  prev: BrightspaceFormState,
  formData: FormData,
) => Promise<BrightspaceFormState>;

// What /api/auth/brightspace/callback sends back in ?brightspace=.
const NOTICE: Record<string, { text: string; error?: boolean }> = {
  connected: {
    text: "Brightspace is connected. The first sync runs tonight, or press Sync now.",
  },
  denied: {
    text: "The sign-in was cancelled in Brightspace, so nothing is connected.",
    error: true,
  },
  scope: {
    text: "The app isn’t registered with the scopes NextChapter asks for. Set its Scope to enrollment:orgunit:read role:detail:read, then sign in again.",
    error: true,
  },
  not_admin: {
    text: "The person who signed in to Brightspace can’t read the organization’s enrollments. Sign in again as an admin whose role can view user enrollments.",
    error: true,
  },
  expired: {
    text: "The sign-in took longer than ten minutes. Sign in to Brightspace again.",
    error: true,
  },
  wrong_user: {
    text: "The sign-in was started by another staff member. Start it again yourself.",
    error: true,
  },
  failed: {
    text: "Brightspace didn’t finish the sign-in. Check the Client ID, the Client secret, the Redirect URI and that refresh tokens are on, then try again.",
    error: true,
  },
};

const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("en-US", {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "not yet";

export function BrightspacePanel({
  view,
  notice,
  connect,
  syncNow,
  disconnect,
}: {
  view: BrightspaceView;
  notice: string | null;
  connect: FormAction;
  syncNow: () => Promise<{ error?: string; message?: string }>;
  disconnect: () => Promise<{ error?: string }>;
}) {
  if (view.state === "off") return null;
  const n = notice ? NOTICE[notice] : null;
  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-4">
      <div>
        <p className="text-sm font-semibold">D2L Brightspace</p>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Each night, the people in a Brightspace role you choose (Student,
          say) come in with the Org Defined ID from your records system. Use it
          when your student system isn’t one we connect to. NextChapter only
          reads: nothing is written to Brightspace.
        </p>
      </div>
      {n && (
        <p
          role={n.error ? "alert" : "status"}
          className={n.error ? "text-sm text-destructive" : "text-sm"}
        >
          {n.text}
        </p>
      )}
      {view.state === "locked" && (
        <p className="text-sm text-muted-foreground">{view.reason}</p>
      )}
      {view.state === "disconnected" && (
        <Disconnected redirectUri={view.redirectUri} connect={connect} />
      )}
      {view.state === "pending" && (
        <div className="space-y-3">
          <p className="text-sm">
            Saved the app for {view.host}. A Brightspace admin still needs to
            sign in.
          </p>
          <Steps redirectUri={view.redirectUri} />
          <ConnectForm action={connect} saved={view} />
          <DisconnectButton disconnect={disconnect} label="Cancel the setup" />
        </div>
      )}
      {view.state === "connected" && (
        <ConnectedView
          view={view}
          connect={connect}
          syncNow={syncNow}
          disconnect={disconnect}
        />
      )}
    </div>
  );
}

function Steps({ redirectUri }: { redirectUri: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <ol className="max-w-2xl list-decimal space-y-1 pl-5 text-sm">
      <li>
        In Brightspace, an admin opens <strong>Manage Extensibility</strong>,{" "}
        <strong>OAuth 2.0</strong>, <strong>Register an app</strong>, with the
        Authorization grant. Name it NextChapter and put this in{" "}
        <strong>Redirect URI</strong>:
        <span className="mt-1 flex flex-wrap items-center gap-2">
          <code className="rounded bg-muted px-2 py-1 text-xs">
            {redirectUri}
          </code>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              void navigator.clipboard?.writeText(redirectUri);
              setCopied(true);
            }}
          >
            {copied ? "Copied" : "Copy address"}
          </Button>
        </span>
      </li>
      <li>
        Set <strong>Scope</strong> to{" "}
        <code className="rounded bg-muted px-1 text-xs">
          enrollment:orgunit:read role:detail:read
        </code>{" "}
        and tick <strong>Enable refresh tokens</strong>, then register it.
      </li>
      <li>
        Enter your Brightspace address, the app’s <strong>Client ID</strong>{" "}
        and <strong>Client secret</strong>, and the role to bring in, then sign
        in to Brightspace as an admin.
      </li>
    </ol>
  );
}

function Disconnected({
  redirectUri,
  connect,
}: {
  redirectUri: string;
  connect: FormAction;
}) {
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <Button
        type="button"
        variant="outline"
        aria-expanded={false}
        onClick={() => setOpen(true)}
      >
        Set up Brightspace
      </Button>
    );
  return (
    <div className="space-y-3">
      <Steps redirectUri={redirectUri} />
      <ConnectForm action={connect} />
    </div>
  );
}

function ConnectForm({
  action,
  saved,
  secondary,
  submitLabel = "Sign in to Brightspace",
}: {
  action: FormAction;
  saved?: Saved;
  /** Outline when Sync now (the panel's primary action) is on screen. */
  secondary?: boolean;
  submitLabel?: string;
}) {
  const [state, formAction] = useActionState(action, undefined);
  // Controlled, so the values survive the action (React resets the form after it).
  const keySaved = !!saved;
  const [host, setHost] = useState(saved?.host ?? "");
  const [clientId, setClientId] = useState(saved?.clientId ?? "");
  const [secret, setSecret] = useState("");
  const [roleName, setRoleName] = useState(saved?.roleName ?? "Student");
  const [affiliation, setAffiliation] = useState<"ALUM" | "STUDENT">(
    saved?.affiliation ?? "STUDENT",
  );
  return (
    <form action={formAction} className="max-w-2xl space-y-3">
      <div className="space-y-1">
        <label htmlFor="bs-host" className="text-xs font-medium">
          Brightspace address
        </label>
        <Input
          id="bs-host"
          name="host"
          required
          autoComplete="off"
          placeholder="school.brightspace.com"
          value={host}
          onChange={(e) => setHost(e.target.value)}
        />
      </div>
      <div className="space-y-1">
        <label htmlFor="bs-client" className="text-xs font-medium">
          Client ID
        </label>
        <Input
          id="bs-client"
          name="clientId"
          required
          autoComplete="off"
          value={clientId}
          onChange={(e) => setClientId(e.target.value)}
        />
      </div>
      <div className="space-y-1">
        <label htmlFor="bs-secret" className="text-xs font-medium">
          Client secret
        </label>
        <Input
          id="bs-secret"
          name="clientSecret"
          type="password"
          autoComplete="new-password"
          required={!keySaved}
          placeholder={keySaved ? "Leave blank to keep the saved one" : ""}
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
        />
      </div>
      <div className="space-y-1">
        <label htmlFor="bs-role" className="text-xs font-medium">
          Role to bring in
        </label>
        <Input
          id="bs-role"
          name="roleName"
          required
          autoComplete="off"
          value={roleName}
          onChange={(e) => setRoleName(e.target.value)}
        />
        <p className="text-xs text-muted-foreground">
          The organization-level role, as Brightspace names it (Student,
          Learner, Alumni).
        </p>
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
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton
          pendingLabel="Opening Brightspace…"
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
      </div>
    </form>
  );
}

function ConnectedView({
  view,
  connect,
  syncNow,
  disconnect,
}: {
  view: Connected;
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

  return (
    <div className="space-y-4">
      <p className="text-sm">
        Connected to {view.host}, the role “{view.roleName}” (as{" "}
        {view.affiliation === "STUDENT" ? "students" : "alumni"}), by{" "}
        {view.connectedBy} on {when(view.connectedAt)}. Last sync:{" "}
        {when(view.lastSyncAt)}.
      </p>

      {view.needsReconnect ? (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-destructive">
            Brightspace stopped accepting the connection (the app was
            changed or the sign-in was revoked). Nothing is moving until an
            admin signs in again.
          </p>
          <ConnectForm action={connect} saved={view} />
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
              {editing ? "Hide connection settings" : "Change the role or sign in again"}
            </Button>
            {editing && (
              <ConnectForm action={connect} saved={view} secondary />
            )}
          </div>
        </>
      )}
      <DisconnectButton disconnect={disconnect} label="Disconnect Brightspace" />
    </div>
  );
}

function DisconnectButton({
  disconnect,
  label,
}: {
  disconnect: () => Promise<{ error?: string }>;
  label: string;
}) {
  const [confirming, setConfirming] = useState(false);
  const [leaving, startLeave] = useTransition();
  const [leaveError, setLeaveError] = useState<string | null>(null);
  return (
    <div className="space-y-2 pt-2">
      {!confirming ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setConfirming(true)}
        >
          {label}
        </Button>
      ) : (
        <div className="space-y-2 rounded-md bg-muted p-3 text-sm">
          <p>
            Stop syncing with Brightspace and delete the saved app details and
            sign-in? The roster stays as it is. Your Brightspace admin can also
            delete the app.
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              autoFocus
              onClick={() => setConfirming(false)}
            >
              Keep it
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
  );
}
