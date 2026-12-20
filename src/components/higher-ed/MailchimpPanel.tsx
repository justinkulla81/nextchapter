"use client";

import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { SubmitButton } from "@/components/ui/submit-button";
import { SpinnerCursor } from "@/components/ui/spinner-cursor";
import type { MailchimpFormState } from "@/app/i/[slug]/(portal)/mailchimp-actions";

export type MailchimpView =
  | { state: "off" }
  | { state: "locked"; reason: string }
  | { state: "disconnected" }
  | {
      state: "connected";
      dataCenter: string;
      listName: string;
      affiliation: "ALUM" | "STUDENT";
      connectedBy: string;
      connectedAt: string;
      lastSyncAt: string | null;
      lastError: string | null;
      needsReconnect: boolean;
    };

type FormAction = (
  prev: MailchimpFormState,
  formData: FormData,
) => Promise<MailchimpFormState>;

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

export function MailchimpPanel({
  view,
  connect,
  syncNow,
  disconnect,
}: {
  view: MailchimpView;
  connect: FormAction;
  syncNow: () => Promise<{ error?: string; message?: string }>;
  disconnect: () => Promise<{ error?: string }>;
}) {
  if (view.state === "off") return null;
  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-4">
      <div>
        <p className="text-sm font-semibold">Mailchimp</p>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Each night, the members of a Mailchimp audience you choose (your
          alumni list, say) come in to the roster, with a student ID field as
          the student ID when the audience has one. NextChapter only reads:
          nothing is written to Mailchimp. Bounced and archived addresses are
          left out, and people who unsubscribed are marked do not contact.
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
        Set up Mailchimp
      </Button>
    );
  return (
    <div className="space-y-3">
      <ol className="max-w-2xl list-decimal space-y-1 pl-5 text-sm">
        <li>
          An account owner or admin opens Profile, Extras,{" "}
          <strong>API keys</strong>, <strong>Create A Key</strong>, names it
          NextChapter and copies it (Mailchimp shows it once).
        </li>
        <li>
          If the audience keeps a student ID or class year, keep it in a field
          named like <strong>Student ID</strong> or{" "}
          <strong>Class Year</strong>, and it is picked up.
        </li>
      </ol>
      <ConnectForm action={connect} submitLabel="Check the key" />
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
  current?: Extract<MailchimpView, { state: "connected" }>;
  /** Outline when Sync now (the panel's primary action) is on screen. */
  secondary?: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  // Controlled, so the values survive the action (React resets the form after it).
  const [secret, setSecret] = useState("");
  const [, setGroupId] = useState("");
  const [affiliation, setAffiliation] = useState<"ALUM" | "STUDENT">(
    current?.affiliation ?? "ALUM",
  );
  const groups = state?.audiences;
  const picking = !!groups?.length && !state?.ok;
  return (
    <form action={formAction} className="max-w-2xl space-y-3">
      <div className="space-y-1">
        <label htmlFor="mc-key" className="text-xs font-medium">
          API key
        </label>
        <Input
          id="mc-key"
          name="apiKey"
          type="password"
          autoComplete="new-password"
          required={!current}
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
          placeholder={current ? "Leave blank to keep the saved one" : ""}
        />
        <p className="text-xs text-muted-foreground">
          If you disable the key in Mailchimp, make a new one and paste it here.
        </p>
      </div>
      {picking && (
        <>
          <div className="space-y-1">
            <label htmlFor="mc-list" className="text-xs font-medium">
              Audience to bring in
            </label>
            <NativeSelect
              id="mc-list"
              name="listId"
              options={groups.map((g) => ({ value: g.id, label: g.name }))}
              defaultValue={state?.suggested ?? ""}
              onChange={setGroupId}
              placeholder="Choose an audience"
            />
          </div>
          <fieldset className="space-y-1">
            <legend className="text-xs font-medium">The audience holds</legend>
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
          pendingLabel={picking ? "Reading the audience…" : "Checking the key…"}
          variant={secondary ? "outline" : "default"}
        >
          {picking ? "Connect this audience" : submitLabel}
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
  view: Extract<MailchimpView, { state: "connected" }>;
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
        Connected to the audience “{view.listName}” (as{" "}
        {view.affiliation === "STUDENT" ? "students" : "alumni"}), by{" "}
        {view.connectedBy} on {when(view.connectedAt)}. Last sync:{" "}
        {when(view.lastSyncAt)}.
      </p>

      {view.needsReconnect ? (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-destructive">
            Mailchimp stopped accepting the API key (it was disabled or
            deleted). Nothing is moving until a new key is entered.
          </p>
          <ConnectForm
            action={connect}
            submitLabel="Reconnect Mailchimp"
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
              {editing ? "Hide connection settings" : "Change audience or key"}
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
            Disconnect Mailchimp
          </Button>
        ) : (
          <div className="space-y-2 rounded-md bg-muted p-3 text-sm">
            <p>
              Stop syncing with Mailchimp and delete the saved key? The roster
              stays as it is. Your Mailchimp admin can also disable the key.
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
