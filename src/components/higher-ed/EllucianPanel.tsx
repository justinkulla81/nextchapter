"use client";

import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import { SpinnerCursor } from "@/components/ui/spinner-cursor";
import type { EllucianFormState } from "@/app/i/[slug]/(portal)/ellucian-actions";
import type { EllucianSettings } from "@/lib/higher-ed/ellucian/settings";

export type EllucianView =
  | { state: "off" }
  | { state: "locked"; reason: string }
  | { state: "disconnected" }
  | {
      state: "connected";
      region: string;
      system: "BANNER" | "COLLEAGUE";
      personFilter: string | null;
      connectedBy: string;
      connectedAt: string;
      lastSyncAt: string | null;
      lastFullSyncAt: string | null;
      lastError: string | null;
      needsReconnect: boolean;
      settings: EllucianSettings;
      phase: "persons" | "students" | "credentials" | "gifts";
    };

type FormAction = (
  prev: EllucianFormState,
  formData: FormData,
) => Promise<EllucianFormState>;

const SYSTEMS = [
  ["COLLEAGUE", "Colleague"],
  ["BANNER", "Banner"],
] as const;
const REGIONS = [
  ["US", "United States"],
  ["CA", "Canada"],
  ["EU", "Europe"],
  ["AU", "Australia"],
] as const;
const PHASE: Record<string, string> = {
  persons: "reading people",
  students: "reading students",
  credentials: "reading degrees",
  gifts: "reading gifts",
};

const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("en-US", {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "not yet";

const nameOf = (s: "BANNER" | "COLLEAGUE") =>
  s === "BANNER" ? "Banner" : "Colleague";

export function EllucianPanel({
  view,
  connect,
  save,
  syncNow,
  disconnect,
}: {
  view: EllucianView;
  connect: FormAction;
  save: FormAction;
  syncNow: () => Promise<{ error?: string; message?: string }>;
  disconnect: () => Promise<{ error?: string }>;
}) {
  if (view.state === "off") return null;
  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-4">
      <div>
        <p className="text-sm font-semibold">Ellucian Banner or Colleague</p>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Each night, alumni (and students, if you choose) come in from your
          student system through Ellucian Ethos, with class year, degree and
          major. NextChapter only reads: nothing is written to Banner or
          Colleague. Confidential (FERPA) records are left out.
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
        Set up Banner or Colleague
      </Button>
    );
  return (
    <div className="space-y-3">
      <ol className="max-w-2xl list-decimal space-y-1 pl-5 text-sm">
        <li>
          In Ethos Integration, your Ellucian admin chooses{" "}
          <strong>Applications</strong>, then <strong>Create New App</strong>,
          ticks <strong>Configure REST API proxy</strong> and adds your Banner
          or Colleague API as the source.
        </li>
        <li>
          They give the app Read on{" "}
          <span className="font-mono text-xs">persons</span>,{" "}
          <span className="font-mono text-xs">
            student-academic-credentials
          </span>
          , <span className="font-mono text-xs">academic-credentials</span> and{" "}
          <span className="font-mono text-xs">academic-disciplines</span>, and
          copy its API key.
        </li>
        <li>
          Banner only: your Banner team makes a person filter of your alumni
          and copies its GUID. With Banner Advancement, build it from a
          population selection of constituents with the alumni donor
          category, so it matches the people advancement already counts.
        </li>
        <li>
          To bring in gifts from Banner Advancement or Colleague Advancement
          too, they also give the app Read on{" "}
          <span className="font-mono text-xs">contributions</span>, and you
          turn gifts on once connected.
        </li>
      </ol>
      <ConnectForm action={connect} submitLabel="Connect" />
    </div>
  );
}

function Choice({
  label,
  name,
  options,
  value,
  onChange,
}: {
  label: string;
  name: string;
  options: readonly (readonly [string, string])[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium" id={`${name}-label`}>
        {label}
      </p>
      <input type="hidden" name={name} value={value} />
      <div
        className="flex flex-wrap gap-2"
        role="radiogroup"
        aria-labelledby={`${name}-label`}
      >
        {options.map(([k, l]) => (
          <Button
            key={k}
            type="button"
            size="sm"
            role="radio"
            aria-checked={value === k}
            variant={value === k ? "default" : "outline"}
            onClick={() => onChange(k)}
          >
            {l}
          </Button>
        ))}
      </div>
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
  current?: {
    region: string;
    system: "BANNER" | "COLLEAGUE";
    personFilter: string | null;
  };
  /** Outline when another primary button (Save settings) is on screen. */
  secondary?: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const [system, setSystem] = useState<string>(current?.system ?? "COLLEAGUE");
  const [region, setRegion] = useState<string>(current?.region ?? "US");
  return (
    <form action={formAction} className="max-w-2xl space-y-3">
      <Choice
        label="Student system"
        name="system"
        options={SYSTEMS}
        value={system}
        onChange={setSystem}
      />
      <Choice
        label="Where your Ethos tenant is"
        name="region"
        options={REGIONS}
        value={region}
        onChange={setRegion}
      />
      <div className="space-y-1">
        <label htmlFor="ell-key" className="text-xs font-medium">
          Ethos application API key
        </label>
        <Input
          id="ell-key"
          name="apiKey"
          type="password"
          autoComplete="off"
          required={!current}
          placeholder={current ? "Leave blank to keep the saved key" : ""}
        />
      </div>
      <div className="space-y-1">
        <label htmlFor="ell-filter" className="text-xs font-medium">
          Person filter GUID{system === "BANNER" ? "" : " (optional)"}
        </label>
        <Input
          id="ell-filter"
          name="personFilter"
          defaultValue={current?.personFilter ?? ""}
          required={system === "BANNER"}
          placeholder="1a2b3c4d-0000-1111-2222-333344445555"
        />
        <p className="text-xs text-muted-foreground">
          {system === "BANNER"
            ? "Banner can’t list people by role, so NextChapter reads the population this filter selects."
            : "Without one, NextChapter reads everyone Colleague gives the alumni role."}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton
          pendingLabel="Checking with Ethos…"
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

function Connected({
  view,
  connect,
  save,
  syncNow,
  disconnect,
}: {
  view: Extract<EllucianView, { state: "connected" }>;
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
  const current = {
    region: view.region,
    system: view.system,
    personFilter: view.personFilter,
  };

  return (
    <div className="space-y-4">
      <p className="text-sm">
        Connected to {nameOf(view.system)} by {view.connectedBy} on{" "}
        {when(view.connectedAt)}. Last sync: {when(view.lastSyncAt)}
        {view.lastSyncAt ? ` (${PHASE[view.phase]})` : ""}. Everyone last read:{" "}
        {when(view.lastFullSyncAt)}.
      </p>

      {view.needsReconnect ? (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-destructive">
            Ethos stopped accepting the API key (it was regenerated, or the
            application was removed). Nothing is moving until a new key is
            saved.
          </p>
          <ConnectForm
            action={connect}
            submitLabel="Reconnect"
            current={current}
          />
        </div>
      ) : (
        <>
          {view.lastError && (
            <p role="alert" className="text-sm text-destructive">
              {/* A "Gifts: …" note means the pass finished without gifts, not that it stopped. */}
              {view.lastError.startsWith("Gifts: ")
                ? `The last sync read people and degrees, but not gifts: ${view.lastError.slice(7)}`
                : `Last sync stopped: ${view.lastError}`}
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
              {syncing ? "Syncing (up to two minutes)…" : "Sync now"}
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
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="includeStudents"
                defaultChecked={view.settings.includeStudents}
                className="size-4"
              />
              {view.system === "BANNER"
                ? "Treat people in the filter without a degree as current students"
                : "Bring in current students too, not only alumni"}
            </label>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                name="includeGifts"
                defaultChecked={view.settings.includeGifts}
                className="mt-0.5 size-4"
              />
              <span>
                Bring in gifts from{" "}
                {view.system === "BANNER"
                  ? "Banner Advancement"
                  : "Colleague Advancement"}{" "}
                (Ethos contributions). Pledges and gifts from organizations
                are left out. Grant the Ethos application Read on
                contributions first.
              </span>
            </label>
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
              {editing ? "Hide key and filter" : "Change key or filter"}
            </Button>
            {editing && (
              <ConnectForm
                action={connect}
                submitLabel="Save key and filter"
                current={current}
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
            Disconnect {nameOf(view.system)}
          </Button>
        ) : (
          <div className="space-y-2 rounded-md bg-muted p-3 text-sm">
            <p>
              Stop syncing with {nameOf(view.system)} and delete the saved key?
              The roster stays as it is. Your Ellucian admin can also remove the
              application in Ethos Integration.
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
