"use client";

import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { SubmitButton } from "@/components/ui/submit-button";
import { SpinnerCursor } from "@/components/ui/spinner-cursor";
import type { RecruitFormState } from "@/lib/higher-ed/recruit/actions-core";
import {
  ELLUCIAN_CRM,
  type EllucianCrmProduct,
} from "@/lib/higher-ed/recruit/products";

export type RecruitView =
  | { state: "off" }
  | { state: "locked"; reason: string }
  | { state: "disconnected" }
  | {
      state: "connected";
      auth: "ADFS" | "ENTRA";
      envUrl: string;
      adfsHost: string | null;
      tenantId: string | null;
      clientId: string;
      viewTable: "contact" | "opportunity";
      viewName: string;
      affiliation: "STUDENT" | "ALUM";
      connectedBy: string;
      connectedAt: string;
      lastSyncAt: string | null;
      lastError: string | null;
      needsReconnect: boolean;
    };

type FormAction = (
  prev: RecruitFormState,
  formData: FormData,
) => Promise<RecruitFormState>;

const PROD_ADFS = "adfs4produs01.elluciancloud.com";
const TEST_ADFS = "adfs4testus01.elluciancloud.com";

const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("en-US", {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "not yet";

/** Two to four choices as adjacent buttons (design-principles.md), posted through a hidden input. */
function Choice<T extends string>({
  legend,
  name,
  value,
  options,
  onChange,
}: {
  legend: string;
  name: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <fieldset className="space-y-1">
      <legend className="text-xs font-medium">{legend}</legend>
      <input type="hidden" name={name} value={value} />
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <Button
            key={o.value}
            type="button"
            size="sm"
            variant={value === o.value ? "secondary" : "outline"}
            aria-pressed={value === o.value}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </Button>
        ))}
      </div>
    </fieldset>
  );
}

export function RecruitPanel({
  product = "RECRUIT",
  view,
  connect,
  syncNow,
  disconnect,
}: {
  /** Recruit (admissions) or CRM Advance (advancement): the same connector, different defaults and words. */
  product?: EllucianCrmProduct;
  view: RecruitView;
  connect: FormAction;
  syncNow: () => Promise<{ error?: string; message?: string }>;
  disconnect: () => Promise<{ error?: string }>;
}) {
  if (view.state === "off") return null;
  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-4">
      <div>
        <p className="text-sm font-semibold">Ellucian CRM {product === "ADVANCE" ? "Advance" : "Recruit"}</p>
        <p className="max-w-2xl text-sm text-muted-foreground">
          {product === "ADVANCE"
            ? "Each night, the constituents in a CRM Advance contact view you choose, such as your alumni, come in to the roster. NextChapter only reads: nothing is written to CRM Advance. People marked deceased are left out, and Do Not Email carries over."
            : "Each night, the people in a Recruit view you choose, such as your deposited or enrolled students, come in to the roster, so career support can start before their first day. NextChapter only reads: nothing is written to Recruit. An alum already on your roster stays an alum."}
        </p>
      </div>
      {view.state === "locked" && (
        <p className="text-sm text-muted-foreground">{view.reason}</p>
      )}
      {view.state === "disconnected" && (
        <Disconnected product={product} connect={connect} />
      )}
      {view.state === "connected" && (
        <Connected
          product={product}
          view={view}
          connect={connect}
          syncNow={syncNow}
          disconnect={disconnect}
        />
      )}
    </div>
  );
}

function Disconnected({
  product,
  connect,
}: {
  product: EllucianCrmProduct;
  connect: FormAction;
}) {
  const [open, setOpen] = useState(false);
  const name = ELLUCIAN_CRM[product].name;
  const advance = product === "ADVANCE";
  if (!open)
    return (
      <Button
        type="button"
        variant="outline"
        aria-expanded={false}
        onClick={() => setOpen(true)}
      >
        Set up {name}
      </Button>
    );
  return (
    <div className="space-y-3">
      <ol className="max-w-2xl list-decimal space-y-1 pl-5 text-sm">
        <li>
          <strong>Hosted by Ellucian:</strong> ask Ellucian for an ADADMIN
          service or API account for NextChapter, with read access to
          contacts{advance ? "" : ", applications"} and views, and the ADFS
          client ID for {name}. <strong>Dynamics 365 online:</strong> your IT team
          registers an app in Microsoft Entra and adds it to the environment as
          an application user.
        </li>
        <li>
          {advance
            ? "In CRM Advance, save a contact view of the alumni to bring in, with email, first name and last name (and class year, degree or major if you keep them)."
            : "In Recruit, save a view of the people to bring in, such as deposited students for next fall, with email, first name and last name (from the related contact, on an application view)."}
        </li>
        <li>
          Copy the CRM root address: Settings, then Customizations, then
          Developer Resources.
        </li>
      </ol>
      <ConnectForm product={product} action={connect} submitLabel="Sign in" />
    </div>
  );
}

function ConnectForm({
  product,
  action,
  submitLabel,
  current,
  secondary,
}: {
  product: EllucianCrmProduct;
  action: FormAction;
  submitLabel: string;
  /** The saved connection, when replacing it. */
  current?: Extract<RecruitView, { state: "connected" }>;
  /** Outline when Sync now (the panel's primary action) is on screen. */
  secondary?: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  // Controlled, so the values survive the action (React resets the form after it).
  const [auth, setAuth] = useState<"ADFS" | "ENTRA">(current?.auth ?? "ADFS");
  const [affiliation, setAffiliation] = useState<"STUDENT" | "ALUM">(
    current?.affiliation ?? ELLUCIAN_CRM[product].defaultAffiliation,
  );
  const [adfsHost, setAdfsHost] = useState(current?.adfsHost ?? PROD_ADFS);
  const [envUrl, setEnvUrl] = useState(current?.envUrl ?? "");
  const [tenantId, setTenantId] = useState(current?.tenantId ?? "");
  const [clientId, setClientId] = useState(current?.clientId ?? "");
  const [username, setUsername] = useState("");
  const [secret, setSecret] = useState("");
  const [viewId, setViewId] = useState("");
  const views = state?.views;
  const picking = !!views?.length && !state?.ok;
  const adfs = auth === "ADFS";
  return (
    <form action={formAction} className="max-w-2xl space-y-3">
      <Choice
        legend={`Where ${ELLUCIAN_CRM[product].name} runs`}
        name="auth"
        value={auth}
        onChange={setAuth}
        options={[
          { value: "ADFS", label: "Hosted by Ellucian" },
          { value: "ENTRA", label: "Dynamics 365 online" },
        ]}
      />
      <div className="space-y-1">
        <label htmlFor="rc-env" className="text-xs font-medium">
          CRM root address
        </label>
        <Input
          id="rc-env"
          name="envUrl"
          required
          value={envUrl}
          onChange={(e) => setEnvUrl(e.target.value)}
          placeholder={
            adfs
              ? `Copy it from Developer Resources in ${ELLUCIAN_CRM[product].name}`
              : "https://yourcollege.crm.dynamics.com"
          }
        />
      </div>
      {adfs ? (
        <>
          <Choice
            legend="Ellucian sign-in"
            name="adfsHost"
            value={adfsHost === TEST_ADFS ? TEST_ADFS : PROD_ADFS}
            onChange={setAdfsHost}
            options={[
              { value: PROD_ADFS, label: "Production" },
              { value: TEST_ADFS, label: "Test" },
            ]}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="rc-user" className="text-xs font-medium">
                Service account
              </label>
              <Input
                id="rc-user"
                name="username"
                required
                autoComplete="off"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={"ADADMIN\\svc_yourcollege"}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="rc-secret" className="text-xs font-medium">
                Password
              </label>
              <Input
                id="rc-secret"
                name="secret"
                type="password"
                autoComplete="new-password"
                required={!current}
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                placeholder={current ? "Leave blank to keep the saved one" : ""}
              />
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="space-y-1">
            <label htmlFor="rc-tenant" className="text-xs font-medium">
              Tenant ID
            </label>
            <Input
              id="rc-tenant"
              name="tenantId"
              required
              autoComplete="off"
              value={tenantId}
              onChange={(e) => setTenantId(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="rc-secret" className="text-xs font-medium">
              Client secret value
            </label>
            <Input
              id="rc-secret"
              name="secret"
              type="password"
              autoComplete="new-password"
              required={!current}
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              placeholder={current ? "Leave blank to keep the saved one" : ""}
            />
          </div>
        </>
      )}
      <div className="space-y-1">
        <label htmlFor="rc-client" className="text-xs font-medium">
          {adfs ? "ADFS client ID (from Ellucian)" : "Application (client) ID"}
        </label>
        <Input
          id="rc-client"
          name="clientId"
          required
          autoComplete="off"
          value={clientId}
          onChange={(e) => setClientId(e.target.value)}
        />
      </div>
      <Choice
        legend="Everyone in the view comes in as"
        name="affiliation"
        value={affiliation}
        onChange={setAffiliation}
        options={[
          { value: "STUDENT", label: "Students" },
          { value: "ALUM", label: "Alumni" },
        ]}
      />
      {picking && (
        <div className="space-y-1">
          <label htmlFor="rc-view" className="text-xs font-medium">
            View of the people to bring in
          </label>
          <NativeSelect
            id="rc-view"
            name="viewId"
            options={views.map((v) => ({ value: v.id, label: v.name }))}
            defaultValue={viewId}
            onChange={setViewId}
            placeholder="Choose a view"
          />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton
          pendingLabel={picking ? "Reading the view…" : "Signing in…"}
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
  product,
  view,
  connect,
  syncNow,
  disconnect,
}: {
  product: EllucianCrmProduct;
  view: Extract<RecruitView, { state: "connected" }>;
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
  const name = ELLUCIAN_CRM[product].name;
  const host = view.envUrl.replace(/^https:\/\//, "");
  const who = view.affiliation === "ALUM" ? "alumni" : "students";

  return (
    <div className="space-y-4">
      <p className="text-sm">
        Connected to {host}, {view.viewTable === "opportunity" ? "application" : "contact"}{" "}
        view “{view.viewName}”, coming in as {who}, by {view.connectedBy} on{" "}
        {when(view.connectedAt)}. Last sync: {when(view.lastSyncAt)}.
      </p>

      {view.needsReconnect ? (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-destructive">
            {view.auth === "ADFS"
              ? "Ellucian’s sign-in stopped accepting the service account (most often its password expired)."
              : "Microsoft stopped accepting the app’s login (most often the client secret expired)."}{" "}
            Nothing is moving until it is entered again.
          </p>
          <ConnectForm
            product={product}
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
              {editing ? "Hide connection settings" : "Change view or login"}
            </Button>
            {editing && (
              <ConnectForm
                product={product}
                action={connect}
                submitLabel="Sign in again"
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
              Stop syncing with {name} and delete the saved login? The roster
              stays as it is. You can also ask Ellucian to retire the service
              account.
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
