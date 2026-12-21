"use client";

import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import { SpinnerCursor } from "@/components/ui/spinner-cursor";
import type { PeopleSoftFormState } from "@/app/i/[slug]/(portal)/peoplesoft-actions";

export type PeopleSoftView =
  | { state: "off" }
  | { state: "locked"; reason: string }
  | { state: "disconnected" }
  | {
      state: "connected";
      host: string;
      queryName: string;
      affiliation: "ALUM" | "STUDENT";
      connectedBy: string;
      connectedAt: string;
      lastSyncAt: string | null;
      lastError: string | null;
      needsReconnect: boolean;
    };

type FormAction = (
  prev: PeopleSoftFormState,
  formData: FormData,
) => Promise<PeopleSoftFormState>;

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

export function PeopleSoftPanel({
  view,
  connect,
  syncNow,
  disconnect,
}: {
  view: PeopleSoftView;
  connect: FormAction;
  syncNow: () => Promise<{ error?: string; message?: string }>;
  disconnect: () => Promise<{ error?: string }>;
}) {
  if (view.state === "off") return null;
  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-4">
      <div>
        <p className="text-sm font-semibold">PeopleSoft Campus Solutions</p>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Each night, the people in a PeopleSoft query you save (your
          graduates, say) come in to the roster. NextChapter only reads:
          nothing is written to PeopleSoft. Deceased and FERPA-restricted
          people are left out.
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
        Set up PeopleSoft
      </Button>
    );
  return (
    <div className="space-y-3">
      <ol className="max-w-2xl list-decimal space-y-1 pl-5 text-sm">
        <li>
          In Query Manager, someone saves a <strong>public query</strong> of
          the people to bring in with the fields EMPLID, EMAIL_ADDR, FIRST_NAME
          and LAST_NAME (and DEGR_CONFER_DT, DEGREE_DESCR, ACAD_PLAN_DESCR,
          DT_OF_DEATH or FERPA if you want them).
        </li>
        <li>
          Your PeopleSoft administrator activates the{" "}
          <strong>QAS_EXECUTEQRY_REST_GET</strong> service operation and gives
          a PeopleSoft user the QAS Admin role and query access to the
          query’s records.
        </li>
        <li>
          They copy the query’s REST address from your Integration Broker
          gateway (…/PSIGW/RESTListeningConnector/…/ExecuteQuery.v1/public/…).
          The gateway must be reachable from the internet.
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
  current?: Extract<PeopleSoftView, { state: "connected" }>;
  /** Outline when Sync now (the panel's primary action) is on screen. */
  secondary?: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  // Controlled, so the values survive the action (React resets the form after it).
  const [affiliation, setAffiliation] = useState<"ALUM" | "STUDENT">(
    current?.affiliation ?? "ALUM",
  );
  const [url, setUrl] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  return (
    <form action={formAction} className="max-w-2xl space-y-3">
      <fieldset className="space-y-1">
        <legend className="text-xs font-medium">Bring them in as</legend>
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
        <label htmlFor="ps-url" className="text-xs font-medium">
          Query REST address
        </label>
        <Input
          id="ps-url"
          name="queryUrl"
          required={!current}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder={
            current
              ? `Leave blank to keep ${current.queryName}`
              : "https://…/PSIGW/RESTListeningConnector/PSFT_CS/ExecuteQuery.v1/public/YOUR_QUERY/JSON/NONFILE"
          }
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor="ps-user" className="text-xs font-medium">
            PeopleSoft user
          </label>
          <Input
            id="ps-user"
            name="username"
            required
            autoComplete="off"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="ps-pass" className="text-xs font-medium">
            Password
          </label>
          <Input
            id="ps-pass"
            name="password"
            type="password"
            autoComplete="new-password"
            required={!current}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={current ? "Leave blank to keep the saved one" : ""}
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton
          pendingLabel="Running the query…"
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
  view: Extract<PeopleSoftView, { state: "connected" }>;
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
        Connected to {view.host}, query {view.queryName} (as{" "}
        {view.affiliation === "STUDENT" ? "students" : "alumni"}), by{" "}
        {view.connectedBy} on {when(view.connectedAt)}. Last sync:{" "}
        {when(view.lastSyncAt)}.
      </p>

      {view.needsReconnect ? (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-destructive">
            PeopleSoft stopped accepting the user’s login (most often the
            password expired or the user was locked). Nothing is moving until
            the login is entered again.
          </p>
          <ConnectForm
            action={connect}
            submitLabel="Reconnect PeopleSoft"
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
              {editing ? "Hide connection settings" : "Change query or login"}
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
            Disconnect PeopleSoft
          </Button>
        ) : (
          <div className="space-y-2 rounded-md bg-muted p-3 text-sm">
            <p>
              Stop syncing with PeopleSoft and delete the saved login? The roster
              stays as it is. Your administrator can also lock the PeopleSoft
              user.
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
