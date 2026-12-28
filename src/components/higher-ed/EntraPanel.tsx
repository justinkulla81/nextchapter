"use client";

import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { SubmitButton } from "@/components/ui/submit-button";
import { SpinnerCursor } from "@/components/ui/spinner-cursor";
import type { EntraFormState } from "@/app/i/[slug]/(portal)/entra-actions";

export type EntraView =
  | { state: "off" }
  | { state: "locked"; reason: string }
  | { state: "disconnected" }
  | {
      state: "connected";
      tenantId: string;
      clientId: string;
      groupName: string;
      affiliation: "ALUM" | "STUDENT";
      connectedBy: string;
      connectedAt: string;
      lastSyncAt: string | null;
      lastError: string | null;
      needsReconnect: boolean;
    };

type FormAction = (
  prev: EntraFormState,
  formData: FormData,
) => Promise<EntraFormState>;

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

export function EntraPanel({
  view,
  connect,
  syncNow,
  disconnect,
}: {
  view: EntraView;
  connect: FormAction;
  syncNow: () => Promise<{ error?: string; message?: string }>;
  disconnect: () => Promise<{ error?: string }>;
}) {
  if (view.state === "off") return null;
  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-4">
      <div>
        <p className="text-sm font-semibold">
          Microsoft 365 groups (Entra ID)
        </p>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Each night, the people in a Microsoft 365 group you choose (your
          alumni email-for-life group, say) come in to the roster, with the
          employee ID field as the student ID. NextChapter only reads: nothing
          is written to Microsoft. Disabled accounts are left out.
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
        Set up Microsoft 365
      </Button>
    );
  return (
    <div className="space-y-3">
      <ol className="max-w-2xl list-decimal space-y-1 pl-5 text-sm">
        <li>
          In the Microsoft Entra admin center, an admin opens{" "}
          <strong>App registrations</strong>, <strong>New registration</strong>
          , names it NextChapter and registers it (no redirect URI).
        </li>
        <li>
          Under <strong>API permissions</strong>, they add Microsoft Graph{" "}
          <strong>application</strong> permissions{" "}
          <strong>GroupMember.Read.All</strong> and{" "}
          <strong>User.Read.All</strong>, then{" "}
          <strong>Grant admin consent</strong>.
        </li>
        <li>
          Under <strong>Certificates &amp; secrets</strong>, they add a client
          secret and copy its <strong>Value</strong>.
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
  current?: Extract<EntraView, { state: "connected" }>;
  /** Outline when Sync now (the panel's primary action) is on screen. */
  secondary?: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  // Controlled, so the values survive the action (React resets the form after it).
  const [tenantId, setTenantId] = useState(current?.tenantId ?? "");
  const [clientId, setClientId] = useState(current?.clientId ?? "");
  const [secret, setSecret] = useState("");
  const [search, setSearch] = useState(current?.groupName ?? "Alumni");
  const [, setGroupId] = useState("");
  const [affiliation, setAffiliation] = useState<"ALUM" | "STUDENT">(
    current?.affiliation ?? "ALUM",
  );
  const groups = state?.groups;
  const picking = !!groups?.length && !state?.ok;
  return (
    <form action={formAction} className="max-w-2xl space-y-3">
      <div className="space-y-1">
        <label htmlFor="en-tenant" className="text-xs font-medium">
          Directory (tenant) ID
        </label>
        <Input
          id="en-tenant"
          name="tenantId"
          required
          autoComplete="off"
          value={tenantId}
          onChange={(e) => setTenantId(e.target.value)}
        />
      </div>
      <div className="space-y-1">
        <label htmlFor="en-client" className="text-xs font-medium">
          Application (client) ID
        </label>
        <Input
          id="en-client"
          name="clientId"
          required
          autoComplete="off"
          value={clientId}
          onChange={(e) => setClientId(e.target.value)}
        />
      </div>
      <div className="space-y-1">
        <label htmlFor="en-secret" className="text-xs font-medium">
          Client secret value
        </label>
        <Input
          id="en-secret"
          name="clientSecret"
          type="password"
          autoComplete="new-password"
          required={!current}
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
          placeholder={current ? "Leave blank to keep the saved one" : ""}
        />
        <p className="text-xs text-muted-foreground">
          Secrets expire. When you make a new one, paste it here.
        </p>
      </div>
      <div className="space-y-1">
        <label htmlFor="en-search" className="text-xs font-medium">
          Find the group by name (or paste its object ID)
        </label>
        <Input
          id="en-search"
          name="search"
          required
          autoComplete="off"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      {picking && (
        <>
          <div className="space-y-1">
            <label htmlFor="en-group" className="text-xs font-medium">
              Group to bring in
            </label>
            <NativeSelect
              id="en-group"
              name="groupId"
              options={groups.map((g) => ({ value: g.id, label: g.name }))}
              defaultValue={state?.suggested ?? ""}
              onChange={setGroupId}
              placeholder="Choose a group"
            />
          </div>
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
        </>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton
          pendingLabel={picking ? "Reading the group…" : "Checking the app…"}
          variant={secondary ? "outline" : "default"}
        >
          {picking ? "Connect this group" : submitLabel}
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
  view: Extract<EntraView, { state: "connected" }>;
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
        Connected to the group “{view.groupName}” (as{" "}
        {view.affiliation === "STUDENT" ? "students" : "alumni"}), by{" "}
        {view.connectedBy} on {when(view.connectedAt)}. Last sync:{" "}
        {when(view.lastSyncAt)}.
      </p>

      {view.needsReconnect ? (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-destructive">
            Microsoft stopped accepting the app (its secret expired or was
            deleted). Nothing is moving until a new secret is entered.
          </p>
          <ConnectForm
            action={connect}
            submitLabel="Reconnect Microsoft 365"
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
              {editing ? "Hide connection settings" : "Change group or secret"}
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
            Disconnect Microsoft 365
          </Button>
        ) : (
          <div className="space-y-2 rounded-md bg-muted p-3 text-sm">
            <p>
              Stop syncing with Microsoft 365 and delete the saved secret? The
              roster stays as it is. Your Microsoft admin can also delete the
              app’s secret.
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
