"use client";

import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { SubmitButton } from "@/components/ui/submit-button";
import { SpinnerCursor } from "@/components/ui/spinner-cursor";
import type {
  ConstantContactFormState,
  ConstantContactListState,
} from "@/app/i/[slug]/(portal)/constant-contact-actions";

type Connected = {
  state: "connected";
  redirectUri: string;
  clientId: string;
  listName: string | null;
  affiliation: "ALUM" | "STUDENT";
  connectedBy: string;
  connectedAt: string;
  lastSyncAt: string | null;
  lastError: string | null;
  needsReconnect: boolean;
};

export type ConstantContactView =
  | { state: "off" }
  | { state: "locked"; reason: string }
  | { state: "disconnected"; redirectUri: string }
  | { state: "pending"; redirectUri: string; clientId: string }
  | Connected;

type FormAction = (
  prev: ConstantContactFormState,
  formData: FormData,
) => Promise<ConstantContactFormState>;
type ListAction = (
  prev: ConstantContactListState,
  formData: FormData,
) => Promise<ConstantContactListState>;

// What /api/auth/constant-contact/callback sends back in ?cc=.
const NOTICE: Record<string, { text: string; error?: boolean }> = {
  connected: {
    text: "Constant Contact is connected. Now choose the list to bring in.",
  },
  denied: {
    text: "The sign-in was cancelled in Constant Contact, so nothing is connected.",
    error: true,
  },
  no_contacts: {
    text: "The person who signed in can’t read the account’s contacts. Sign in again as the account owner or an account manager.",
    error: true,
  },
  expired: {
    text: "The sign-in took longer than ten minutes. Sign in to Constant Contact again.",
    error: true,
  },
  wrong_user: {
    text: "The sign-in was started by another staff member. Start it again yourself.",
    error: true,
  },
  failed: {
    text: "Constant Contact didn’t finish the sign-in. Check the API key, the client secret and the app’s redirect URI, then try again.",
    error: true,
  },
};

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

export function ConstantContactPanel({
  view,
  notice,
  connect,
  chooseList,
  syncNow,
  disconnect,
}: {
  view: ConstantContactView;
  notice: string | null;
  connect: FormAction;
  chooseList: ListAction;
  syncNow: () => Promise<{ error?: string; message?: string }>;
  disconnect: () => Promise<{ error?: string }>;
}) {
  if (view.state === "off") return null;
  const n = notice ? NOTICE[notice] : null;
  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-4">
      <div>
        <p className="text-sm font-semibold">Constant Contact</p>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Each night, the people on a Constant Contact list you choose (your
          alumni list, say) come in to the roster, with a student ID field as
          the student ID when the account has one. NextChapter only reads:
          nothing is written to Constant Contact. People who unsubscribed are
          marked do not contact.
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
            Saved the app’s API key. Someone with access to the Constant
            Contact account still needs to sign in.
          </p>
          <Steps redirectUri={view.redirectUri} />
          <ConnectForm action={connect} clientId={view.clientId} secretSaved />
          <DisconnectButton disconnect={disconnect} label="Cancel the setup" />
        </div>
      )}
      {view.state === "connected" && (
        <ConnectedView
          view={view}
          connect={connect}
          chooseList={chooseList}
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
        Sign in to Constant Contact’s developer portal
        (developer.constantcontact.com, My Applications) with your Constant
        Contact login and press <strong>New Application</strong>. Name it
        NextChapter and choose <strong>Authorization Code Flow</strong>.
      </li>
      <li>
        On the app’s page, put this in <strong>Redirect URI</strong> and save:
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
        Copy the app’s <strong>API Key</strong>, press{" "}
        <strong>Generate Client Secret</strong> and copy it (it is shown
        once), enter both here, then sign in to Constant Contact.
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
        Set up Constant Contact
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
  clientId: savedClientId,
  secretSaved,
  secondary,
}: {
  action: FormAction;
  clientId?: string;
  secretSaved?: boolean;
  /** Outline when Sync now (the panel's primary action) is on screen. */
  secondary?: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  // Controlled, so the values survive the action (React resets the form after it).
  const [clientId, setClientId] = useState(savedClientId ?? "");
  const [secret, setSecret] = useState("");
  return (
    <form action={formAction} className="max-w-2xl space-y-3">
      <div className="space-y-1">
        <label htmlFor="cc-client" className="text-xs font-medium">
          API key
        </label>
        <Input
          id="cc-client"
          name="clientId"
          required
          autoComplete="off"
          value={clientId}
          onChange={(e) => setClientId(e.target.value)}
        />
      </div>
      <div className="space-y-1">
        <label htmlFor="cc-secret" className="text-xs font-medium">
          Client secret
        </label>
        <Input
          id="cc-secret"
          name="clientSecret"
          type="password"
          autoComplete="new-password"
          required={!secretSaved}
          placeholder={secretSaved ? "Leave blank to keep the saved one" : ""}
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton
          pendingLabel="Opening Constant Contact…"
          variant={secondary ? "outline" : "default"}
        >
          Sign in to Constant Contact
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

function ListForm({
  action,
  affiliation: savedAffiliation,
  secondary,
}: {
  action: ListAction;
  affiliation: "ALUM" | "STUDENT";
  secondary?: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const [affiliation, setAffiliation] = useState(savedAffiliation);
  const [, setListId] = useState("");
  const lists = state?.lists;
  const picking = !!lists?.length && !state?.ok;
  return (
    <form action={formAction} className="max-w-2xl space-y-3">
      {picking && (
        <>
          <div className="space-y-1">
            <label htmlFor="cc-list" className="text-xs font-medium">
              List to bring in
            </label>
            <NativeSelect
              id="cc-list"
              name="listId"
              options={lists.map((l) => ({ value: l.id, label: l.name }))}
              defaultValue={state?.suggested ?? ""}
              onChange={setListId}
              placeholder="Choose a list"
            />
          </div>
          <fieldset className="space-y-1">
            <legend className="text-xs font-medium">The list holds</legend>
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
          pendingLabel={picking ? "Reading the list…" : "Loading your lists…"}
          variant={secondary ? "outline" : "default"}
        >
          {picking ? "Bring in this list" : "Choose the list"}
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

function ConnectedView({
  view,
  connect,
  chooseList,
  syncNow,
  disconnect,
}: {
  view: Connected;
  connect: FormAction;
  chooseList: ListAction;
  syncNow: () => Promise<{ error?: string; message?: string }>;
  disconnect: () => Promise<{ error?: string }>;
}) {
  const [syncing, startSync] = useTransition();
  const [syncMsg, setSyncMsg] = useState<{
    text: string;
    error?: boolean;
  } | null>(null);
  const [editing, setEditing] = useState<"list" | "app" | null>(null);

  return (
    <div className="space-y-4">
      <p className="text-sm">
        Connected
        {view.listName
          ? ` to the list “${view.listName}” (as ${view.affiliation === "STUDENT" ? "students" : "alumni"})`
          : ""}
        , by {view.connectedBy} on {when(view.connectedAt)}. Last sync:{" "}
        {when(view.lastSyncAt)}.
      </p>

      {view.needsReconnect ? (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-destructive">
            Constant Contact stopped accepting the connection (the sign-in was
            revoked, or the app’s secret changed). Nothing is moving until
            someone signs in again.
          </p>
          <ConnectForm action={connect} clientId={view.clientId} secretSaved />
        </div>
      ) : !view.listName ? (
        <ListForm action={chooseList} affiliation={view.affiliation} />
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
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={editing === "list"}
              onClick={() => setEditing((v) => (v === "list" ? null : "list"))}
            >
              Change the list
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={editing === "app"}
              onClick={() => setEditing((v) => (v === "app" ? null : "app"))}
            >
              Change the app or sign in again
            </Button>
          </div>
          {editing === "list" && (
            <ListForm
              action={chooseList}
              affiliation={view.affiliation}
              secondary
            />
          )}
          {editing === "app" && (
            <ConnectForm
              action={connect}
              clientId={view.clientId}
              secretSaved
              secondary
            />
          )}
        </>
      )}
      <DisconnectButton
        disconnect={disconnect}
        label="Disconnect Constant Contact"
      />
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
            Stop syncing with Constant Contact and delete the saved app key and
            sign-in? The roster stays as it is. You can also delete the app in
            Constant Contact’s developer portal.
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
