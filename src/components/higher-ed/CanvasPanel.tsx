"use client";

import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import { SpinnerCursor } from "@/components/ui/spinner-cursor";
import type { CanvasFormState } from "@/app/i/[slug]/(portal)/canvas-actions";

type Connected = {
  state: "connected";
  redirectUri: string;
  host: string;
  clientId: string;
  canvasUser: string | null;
  connectedBy: string;
  connectedAt: string;
  lastSyncAt: string | null;
  lastError: string | null;
  needsReconnect: boolean;
};

export type CanvasView =
  | { state: "off" }
  | { state: "locked"; reason: string }
  | { state: "disconnected"; redirectUri: string }
  | { state: "pending"; redirectUri: string; host: string; clientId: string }
  | Connected;

type FormAction = (
  prev: CanvasFormState,
  formData: FormData,
) => Promise<CanvasFormState>;

// What /api/auth/canvas/callback sends back in ?canvas=.
const NOTICE: Record<string, { text: string; error?: boolean }> = {
  connected: {
    text: "Canvas is connected. The first sync runs tonight, or press Sync now.",
  },
  denied: {
    text: "The sign-in was cancelled in Canvas, so nothing is connected.",
    error: true,
  },
  scope: {
    text: "The developer key enforces scopes and doesn’t allow listing users. Turn off Enforce Scopes on the key, or allow “List users in account”, then sign in again.",
    error: true,
  },
  not_admin: {
    text: "The person who signed in to Canvas can’t list the account’s users. Sign in again as a Canvas account admin.",
    error: true,
  },
  expired: {
    text: "The sign-in took longer than ten minutes. Sign in to Canvas again.",
    error: true,
  },
  wrong_user: {
    text: "The sign-in was started by another staff member. Start it again yourself.",
    error: true,
  },
  failed: {
    text: "Canvas didn’t finish the sign-in. Check the Client ID, the Key and that the developer key is on, then try again.",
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

export function CanvasPanel({
  view,
  notice,
  connect,
  syncNow,
  disconnect,
}: {
  view: CanvasView;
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
        <p className="text-sm font-semibold">Canvas</p>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Each night, your current students come in from Canvas with the
          student ID from your records system. Use it when your student system
          isn’t one we connect to. NextChapter only reads: nothing is written
          to Canvas.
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
            Saved the developer key for {view.host}. A Canvas account admin
            still needs to sign in.
          </p>
          <Steps redirectUri={view.redirectUri} />
          <ConnectForm
            action={connect}
            host={view.host}
            clientId={view.clientId}
            keySaved
          />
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
        In Canvas, an admin opens <strong>Admin</strong>, your account,{" "}
        <strong>Developer Keys</strong>, then <strong>+ Developer Key</strong>{" "}
        and <strong>API Key</strong>. Name it NextChapter and put this in{" "}
        <strong>Redirect URIs</strong>:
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
        Save it and switch the key <strong>On</strong>. Leave Enforce Scopes
        off, or allow only <strong>List users in account</strong>.
      </li>
      <li>
        Enter your Canvas address, the key’s <strong>Client ID</strong> (the
        number under Details) and its <strong>Key</strong> (Show Key), then
        sign in to Canvas as an account admin.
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
        Set up Canvas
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
  host: savedHost,
  clientId: savedClientId,
  keySaved,
  secondary,
  submitLabel = "Sign in to Canvas",
}: {
  action: FormAction;
  host?: string;
  clientId?: string;
  keySaved?: boolean;
  /** Outline when Sync now (the panel's primary action) is on screen. */
  secondary?: boolean;
  submitLabel?: string;
}) {
  const [state, formAction] = useActionState(action, undefined);
  // Controlled, so the values survive the action (React resets the form after it).
  const [host, setHost] = useState(savedHost ?? "");
  const [clientId, setClientId] = useState(savedClientId ?? "");
  const [secret, setSecret] = useState("");
  return (
    <form action={formAction} className="max-w-2xl space-y-3">
      <div className="space-y-1">
        <label htmlFor="cv-host" className="text-xs font-medium">
          Canvas address
        </label>
        <Input
          id="cv-host"
          name="host"
          required
          autoComplete="off"
          placeholder="school.instructure.com"
          value={host}
          onChange={(e) => setHost(e.target.value)}
        />
      </div>
      <div className="space-y-1">
        <label htmlFor="cv-client" className="text-xs font-medium">
          Client ID
        </label>
        <Input
          id="cv-client"
          name="clientId"
          required
          autoComplete="off"
          inputMode="numeric"
          value={clientId}
          onChange={(e) => setClientId(e.target.value)}
        />
      </div>
      <div className="space-y-1">
        <label htmlFor="cv-secret" className="text-xs font-medium">
          Key
        </label>
        <Input
          id="cv-secret"
          name="clientSecret"
          type="password"
          autoComplete="new-password"
          required={!keySaved}
          placeholder={keySaved ? "Leave blank to keep the saved one" : ""}
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton
          pendingLabel="Opening Canvas…"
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
        Connected to {view.host}
        {view.canvasUser ? ` as ${view.canvasUser}` : ""}, by{" "}
        {view.connectedBy} on {when(view.connectedAt)}. Last sync:{" "}
        {when(view.lastSyncAt)}.
      </p>

      {view.needsReconnect ? (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-destructive">
            Canvas stopped accepting the connection (the developer key was
            turned off or the sign-in was revoked). Nothing is moving until an
            account admin signs in again.
          </p>
          <ConnectForm
            action={connect}
            host={view.host}
            clientId={view.clientId}
            keySaved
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
              {editing ? "Hide connection settings" : "Change the key or sign in again"}
            </Button>
            {editing && (
              <ConnectForm
                action={connect}
                host={view.host}
                clientId={view.clientId}
                keySaved
                secondary
              />
            )}
          </div>
        </>
      )}
      <DisconnectButton disconnect={disconnect} label="Disconnect Canvas" />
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
            Stop syncing with Canvas and delete the saved developer key and
            sign-in? The roster stays as it is. Your Canvas admin can also
            delete the developer key.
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
