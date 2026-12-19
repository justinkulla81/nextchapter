"use client";

import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import { SpinnerCursor } from "@/components/ui/spinner-cursor";
import type { SlateFormState } from "@/app/i/[slug]/(portal)/slate-actions";
import type { SlateSettings } from "@/lib/higher-ed/slate/settings";

export type SlateView =
  | { state: "off" }
  | { state: "locked"; reason: string }
  | { state: "disconnected" }
  | {
      state: "connected";
      host: string;
      hasGifts: boolean;
      hasImport: boolean;
      connectedBy: string;
      connectedAt: string;
      lastSyncAt: string | null;
      lastError: string | null;
      needsReconnect: boolean;
      settings: SlateSettings;
    };

type FormAction = (
  prev: SlateFormState,
  formData: FormData,
) => Promise<SlateFormState>;

const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("en-US", {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "not yet";

const ROSTER_EXPORTS =
  "external_id, email, first_name, last_name, affiliation (ALUM, STUDENT, PARENT or STAFF_ALUM); optional class_year, degree, major, school, department, do_not_contact";
const GIFT_EXPORTS = "external_id, gift_date, amount; optional fund, appeal";
const UPLOAD_FIELDS =
  "external_id, email, employer, title, start_date, do_not_solicit (Y or N), updated";

export function SlatePanel({
  view,
  connect,
  save,
  syncNow,
  disconnect,
}: {
  view: SlateView;
  connect: FormAction;
  save: FormAction;
  syncNow: () => Promise<{ error?: string; message?: string }>;
  disconnect: () => Promise<{ error?: string }>;
}) {
  if (view.state === "off") return null;
  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-4">
      <div>
        <p className="text-sm font-semibold">Slate</p>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Each night, the people in a Slate query come in to the roster (and
          gifts, if you use Slate for Advancement), so you don’t upload files.
          If you turn it on, career updates go back to Slate, only for alumni
          who chose to share them.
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
          save={save}
          syncNow={syncNow}
          disconnect={disconnect}
        />
      )}
    </div>
  );
}

// Collapsed until asked for: most colleges use one CRM, and the form is long.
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
        Set up Slate
      </Button>
    );
  return (
    <div className="space-y-3">
      <SetupSteps />
      <ConnectForm action={connect} submitLabel="Connect Slate" />
    </div>
  );
}

function SetupSteps() {
  return (
    <ol className="max-w-2xl list-decimal space-y-1 pl-5 text-sm">
      <li>
        Your Slate admin makes a user with the type{" "}
        <strong>Service Account</strong> (Database, then Users &amp; Access).
      </li>
      <li>
        They build a query of the people to bring in, name its exports{" "}
        <span className="font-mono text-xs">{ROSTER_EXPORTS}</span>, and under{" "}
        <strong>Edit Query</strong>, then <strong>Web Services</strong>, add the
        service account and copy the address. Use the same external_id your
        roster files use; if you have none yet, the Slate person GUID.
      </li>
      <li>
        Optional: a gifts query the same way (
        <span className="font-mono text-xs">{GIFT_EXPORTS}</span>), and a source
        format that takes JSON uploads, with its remap set to Active, for career
        updates (<span className="font-mono text-xs">{UPLOAD_FIELDS}</span>).
      </li>
    </ol>
  );
}

function ConnectForm({
  action,
  submitLabel,
  host,
  secondary,
}: {
  action: FormAction;
  submitLabel: string;
  host?: string;
  /** Outline when another primary button (Save settings) is on screen. */
  secondary?: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const replacing = !!host;
  return (
    <form action={formAction} className="max-w-2xl space-y-3">
      <Field
        id="slate-roster"
        name="rosterUrl"
        label="Roster query address"
        placeholder="https://apply.example.edu/manage/query/run?id=…&cmd=service&output=json&h=…"
        required
      />
      <Field
        id="slate-gifts"
        name="giftsUrl"
        label="Gifts query address (optional)"
        placeholder="https://apply.example.edu/manage/query/run?id=…"
      />
      <Field
        id="slate-import"
        name="importUrl"
        label="Source format upload address (optional, for career updates)"
        placeholder="https://apply.example.edu/manage/service/import?cmd=load&format=…"
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          id="slate-user"
          name="username"
          label="Service account username"
          autoComplete="off"
          required
        />
        <Field
          id="slate-pass"
          name="password"
          type="password"
          label="Service account password"
          autoComplete="new-password"
          placeholder={replacing ? "Leave blank to keep the saved one" : ""}
          required={!replacing}
        />
      </div>
      {replacing && (
        <p className="text-xs text-muted-foreground">
          Enter every address again: saved addresses are kept encrypted and
          aren’t shown.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton
          pendingLabel="Checking with Slate…"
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

function Field({
  id,
  label,
  ...props
}: { id: string; label: string } & React.ComponentProps<"input">) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-xs font-medium">
        {label}
      </label>
      <Input id={id} {...props} />
    </div>
  );
}

function Connected({
  view,
  connect,
  save,
  syncNow,
  disconnect,
}: {
  view: Extract<SlateView, { state: "connected" }>;
  connect: FormAction;
  save: FormAction;
  syncNow: () => Promise<{ error?: string; message?: string }>;
  disconnect: () => Promise<{ error?: string }>;
}) {
  const [state, formAction] = useActionState(save, undefined);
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
        Connected to {view.host} by {view.connectedBy} on{" "}
        {when(view.connectedAt)}. Last sync: {when(view.lastSyncAt)}.
      </p>

      {view.needsReconnect ? (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-destructive">
            Slate stopped accepting the service account (its password changed,
            or it was removed from the query). Nothing is moving until the login
            is entered again.
          </p>
          <ConnectForm
            action={connect}
            submitLabel="Reconnect Slate"
            host={view.host}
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
            <Button
              type="button"
              variant="outline"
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

          <form action={formAction} className="space-y-3">
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">
                Bring in from Slate
              </legend>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="importRoster"
                  defaultChecked={view.settings.importRoster}
                  className="size-4"
                />
                The people in the roster query, matched on external_id, then
                email
              </label>
              {view.hasGifts ? (
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    name="importGifts"
                    defaultChecked={view.settings.importGifts}
                    className="size-4"
                  />
                  Gifts from the gifts query (each gift is added once)
                </label>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Gifts: add a gifts query address under Change addresses or
                  login to bring them in.
                </p>
              )}
            </fieldset>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">
                Write back to Slate
              </legend>
              {view.hasImport ? (
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    name="pushOn"
                    defaultChecked={view.settings.pushOn}
                    className="size-4"
                  />
                  Send shared employer, title and do-not-solicit to the source
                  format when they change. Why an alum is in transition is never
                  sent.
                </label>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Add a source format upload address under Change addresses or
                  login to send career updates.
                </p>
              )}
            </fieldset>
            <div className="flex flex-wrap items-center gap-3">
              <SubmitButton pendingLabel="Saving…">Save settings</SubmitButton>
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

          <div className="space-y-3">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={editing}
              onClick={() => setEditing((v) => !v)}
            >
              {editing
                ? "Hide addresses and login"
                : "Change addresses or login"}
            </Button>
            {editing && (
              <ConnectForm
                action={connect}
                submitLabel="Save addresses and login"
                host={view.host}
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
            Disconnect Slate
          </Button>
        ) : (
          <div className="space-y-2 rounded-md bg-muted p-3 text-sm">
            <p>
              Stop syncing with Slate and delete the saved addresses and login?
              The roster, gifts and anything already sent to Slate stay where
              they are. Your Slate admin can also remove the service account.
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
