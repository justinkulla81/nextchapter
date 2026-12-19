"use client";

import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { SubmitButton } from "@/components/ui/submit-button";
import { SpinnerCursor } from "@/components/ui/spinner-cursor";
import type { DataverseFormState } from "@/app/i/[slug]/(portal)/dataverse-actions";

export type DataverseView =
  | { state: "off" }
  | { state: "locked"; reason: string }
  | { state: "disconnected" }
  | {
      state: "connected";
      product: string;
      envUrl: string;
      tenantId: string;
      clientId: string;
      viewName: string;
      connectedBy: string;
      connectedAt: string;
      lastSyncAt: string | null;
      lastError: string | null;
      needsReconnect: boolean;
    };

type FormAction = (
  prev: DataverseFormState,
  formData: FormData,
) => Promise<DataverseFormState>;

const PRODUCTS = [
  { value: "REACH", label: "Reach" },
  { value: "RAISE", label: "Raise" },
  { value: "OTHER", label: "Other Dynamics 365" },
] as const;

const productName = (p: string) =>
  p === "RAISE" ? "Raise" : p === "OTHER" ? "Dynamics 365" : "Reach";

const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("en-US", {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "not yet";

export function DataversePanel({
  view,
  connect,
  syncNow,
  disconnect,
}: {
  view: DataverseView;
  connect: FormAction;
  syncNow: () => Promise<{ error?: string; message?: string }>;
  disconnect: () => Promise<{ error?: string }>;
}) {
  if (view.state === "off") return null;
  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-4">
      <div>
        <p className="text-sm font-semibold">Anthology Reach or Raise</p>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Each night, the contacts in a Dynamics 365 view you choose come in to
          the roster. NextChapter only reads: nothing is written to Dynamics.
          Deceased and deactivated contacts are left out, and Do Not Email
          carries over.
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
        Set up Reach or Raise
      </Button>
    );
  return (
    <div className="space-y-3">
      <ol className="max-w-2xl list-decimal space-y-1 pl-5 text-sm">
        <li>
          In the Microsoft Entra admin center, your IT team registers an app
          for NextChapter and adds a <strong>client secret</strong>. Note the
          tenant ID, the app’s client ID and the secret’s value.
        </li>
        <li>
          In the Power Platform admin center, they add the app as an{" "}
          <strong>application user</strong> on your Reach or Raise environment
          with a security role that can read contacts and views.
        </li>
        <li>
          In Dynamics, someone saves a <strong>contact view</strong> of the
          alumni to bring in, with email, first name and last name columns
          (and class year, degree or major if you keep them).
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
  current?: Extract<DataverseView, { state: "connected" }>;
  /** Outline when Sync now (the panel's primary action) is on screen. */
  secondary?: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  // Controlled, so the values survive the action (React resets the form after it).
  const [product, setProduct] = useState(current?.product ?? "REACH");
  const [envUrl, setEnvUrl] = useState(current?.envUrl ?? "");
  const [tenantId, setTenantId] = useState(current?.tenantId ?? "");
  const [clientId, setClientId] = useState(current?.clientId ?? "");
  const [secret, setSecret] = useState("");
  const [viewId, setViewId] = useState("");
  const views = state?.views;
  const viewName = views?.find((v) => v.id === viewId)?.name ?? "";
  const picking = !!views?.length && !state?.ok;
  return (
    <form action={formAction} className="max-w-2xl space-y-3">
      <fieldset className="space-y-1">
        <legend className="text-xs font-medium">Product</legend>
        <input type="hidden" name="product" value={product} />
        <div className="flex flex-wrap gap-2">
          {PRODUCTS.map((p) => (
            <Button
              key={p.value}
              type="button"
              size="sm"
              variant={product === p.value ? "secondary" : "outline"}
              aria-pressed={product === p.value}
              onClick={() => setProduct(p.value)}
            >
              {p.label}
            </Button>
          ))}
        </div>
      </fieldset>
      <div className="space-y-1">
        <label htmlFor="dv-env" className="text-xs font-medium">
          Environment address
        </label>
        <Input
          id="dv-env"
          name="envUrl"
          required
          value={envUrl}
          onChange={(e) => setEnvUrl(e.target.value)}
          placeholder="https://yourcollege.crm.dynamics.com"
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor="dv-tenant" className="text-xs font-medium">
            Tenant ID
          </label>
          <Input
            id="dv-tenant"
            name="tenantId"
            required
            autoComplete="off"
            value={tenantId}
            onChange={(e) => setTenantId(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="dv-client" className="text-xs font-medium">
            Application (client) ID
          </label>
          <Input
            id="dv-client"
            name="clientId"
            required
            autoComplete="off"
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
          />
        </div>
      </div>
      <div className="space-y-1">
        <label htmlFor="dv-secret" className="text-xs font-medium">
          Client secret value
        </label>
        <Input
          id="dv-secret"
          name="clientSecret"
          type="password"
          autoComplete="new-password"
          required={!current}
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
          placeholder={current ? "Leave blank to keep the saved one" : ""}
        />
        <p className="text-xs text-muted-foreground">
          Entra secrets expire (two years at most). When yours does, the sync
          stops and this panel asks for the new one.
        </p>
      </div>
      {picking && (
        <div className="space-y-1">
          <label htmlFor="dv-view" className="text-xs font-medium">
            Contact view of your alumni
          </label>
          <NativeSelect
            id="dv-view"
            name="viewId"
            options={views.map((v) => ({ value: v.id, label: v.name }))}
            defaultValue={viewId}
            onChange={setViewId}
            placeholder="Choose a view"
          />
          <input type="hidden" name="viewName" value={viewName} />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton
          pendingLabel={picking ? "Reading the view…" : "Checking the app…"}
          variant={secondary ? "outline" : "default"}
        >
          {picking ? "Connect this view" : submitLabel}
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
  view: Extract<DataverseView, { state: "connected" }>;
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
  const name = productName(view.product);
  const host = view.envUrl.replace(/^https:\/\//, "");

  return (
    <div className="space-y-4">
      <p className="text-sm">
        Connected to {name} ({host}), view “{view.viewName}”, by{" "}
        {view.connectedBy} on {when(view.connectedAt)}. Last sync:{" "}
        {when(view.lastSyncAt)}.
      </p>

      {view.needsReconnect ? (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-destructive">
            Microsoft stopped accepting the app’s login (most often the client
            secret expired). Nothing is moving until a new secret is entered.
          </p>
          <ConnectForm
            action={connect}
            submitLabel={`Reconnect ${name}`}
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
              {editing ? "Hide connection settings" : "Change view or secret"}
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
            Disconnect {name}
          </Button>
        ) : (
          <div className="space-y-2 rounded-md bg-muted p-3 text-sm">
            <p>
              Stop syncing with {name} and delete the saved app login? The
              roster stays as it is. Your IT team can also delete the app
              registration.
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
