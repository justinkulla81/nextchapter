"use client";

import { useActionState, useState, useTransition } from "react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { SubmitButton } from "@/components/ui/submit-button";
import { SpinnerCursor } from "@/components/ui/spinner-cursor";
import type { BlackbaudFormState } from "@/app/i/[slug]/(portal)/blackbaud-actions";
import type { BlackbaudSettings } from "@/lib/higher-ed/blackbaud/settings";

export type BlackbaudView =
  | { state: "off" } // NextChapter has not set up its Blackbaud application yet
  | { state: "locked"; reason: string }
  | { state: "disconnected"; appId: string; startHref: string }
  | {
      state: "connected";
      startHref: string;
      environment: string | null;
      connectedBy: string;
      connectedAt: string;
      lastSyncAt: string | null;
      lastError: string | null;
      needsReconnect: boolean;
      settings: BlackbaudSettings;
      noteTypes: string[];
      solicitCodes: string[];
      codesError: string | null;
    };

const NOTICE: Record<string, { text: string; error?: boolean }> = {
  connected: {
    text: "Raiser’s Edge is connected. The first sync runs tonight, or press Sync now.",
  },
  denied: {
    text: "The connection was not approved in Blackbaud. Nothing changed.",
    error: true,
  },
  failed: {
    text: "Blackbaud did not finish the connection. Check that your Raiser’s Edge admin connected the NextChapter app, then try again.",
    error: true,
  },
  wrong_user: {
    text: "The connection was started by someone else. Press Connect Raiser’s Edge yourself.",
    error: true,
  },
  plan: {
    text: "The Raiser’s Edge connection is part of the paid plan.",
    error: true,
  },
  demo: {
    text: "Demo colleges can’t connect a real Raiser’s Edge database.",
    error: true,
  },
  whole_institution: {
    text: "Ask your institution admin: the connection covers the whole institution.",
    error: true,
  },
  not_configured: {
    text: "The Raiser’s Edge connection is not available yet.",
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

export function BlackbaudPanel({
  view,
  notice,
  save,
  syncNow,
  disconnect,
}: {
  view: BlackbaudView;
  notice: string | null;
  save: (
    prev: BlackbaudFormState,
    formData: FormData,
  ) => Promise<BlackbaudFormState>;
  syncNow: () => Promise<{ error?: string; message?: string }>;
  disconnect: () => Promise<{ error?: string }>;
}) {
  const n = notice ? NOTICE[notice] : null;
  if (view.state === "off") return null;
  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-4">
      <div>
        <p className="text-sm font-semibold">Raiser’s Edge NXT</p>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Each night, alumni, students and parents come in from Raiser’s Edge
          with their gifts, so you don’t upload files. If you turn it on, career
          updates go back as notes, only for alumni who chose to share them.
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
        <ConnectSteps appId={view.appId} startHref={view.startHref} />
      )}
      {view.state === "connected" && (
        <Connected
          view={view}
          save={save}
          syncNow={syncNow}
          disconnect={disconnect}
        />
      )}
    </div>
  );
}

function ConnectSteps({
  appId,
  startHref,
}: {
  appId: string;
  startHref: string;
}) {
  return (
    <div className="space-y-3">
      <ol className="list-decimal space-y-1 pl-5 text-sm">
        <li>
          Your Raiser’s Edge admin connects NextChapter once: in Raiser’s Edge
          NXT, open <strong>Marketplace</strong>, then <strong>Manage</strong>,
          then <strong>Connect app</strong>, and enter the application ID{" "}
          <span className="font-mono">{appId}</span>.
        </li>
        <li>
          You sign in to Blackbaud below and approve NextChapter. It reads and
          writes with your Raiser’s Edge permissions.
        </li>
      </ol>
      <Link href={startHref} className={buttonVariants({ variant: "default" })}>
        Connect Raiser’s Edge
      </Link>
    </div>
  );
}

function Connected({
  view,
  save,
  syncNow,
  disconnect,
}: {
  view: Extract<BlackbaudView, { state: "connected" }>;
  save: (
    prev: BlackbaudFormState,
    formData: FormData,
  ) => Promise<BlackbaudFormState>;
  syncNow: () => Promise<{ error?: string; message?: string }>;
  disconnect: () => Promise<{ error?: string }>;
}) {
  const [state, formAction] = useActionState(save, undefined);
  const [pushOn, setPushOn] = useState(view.settings.pushOn);
  const [syncing, startSync] = useTransition();
  const [syncMsg, setSyncMsg] = useState<{
    text: string;
    error?: boolean;
  } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [leaving, startLeave] = useTransition();
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const noteOptions = view.noteTypes.map((t) => ({ value: t, label: t }));
  const codeOptions = view.solicitCodes.map((t) => ({ value: t, label: t }));

  return (
    <div className="space-y-4">
      <p className="text-sm">
        Connected{view.environment ? ` to ${view.environment}` : ""} by{" "}
        {view.connectedBy} on {when(view.connectedAt)}. Last sync:{" "}
        {when(view.lastSyncAt)}.
      </p>
      {view.needsReconnect ? (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-destructive">
            Raiser’s Edge stopped accepting the connection (it was disconnected
            in Marketplace, or a year passed without a sync). Nothing is moving
            until someone reconnects.
          </p>
          <Link
            href={view.startHref}
            className={buttonVariants({ variant: "default" })}
          >
            Reconnect Raiser’s Edge
          </Link>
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
                Bring in from Raiser’s Edge
              </legend>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="importRoster"
                  defaultChecked={view.settings.importRoster}
                  className="size-4"
                />
                Alumni, students and parents (by constituent code or class
                year), matched on Constituent ID
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="importGifts"
                  defaultChecked={view.settings.importGifts}
                  className="size-4"
                />
                Gifts from people on the roster (payments, not pledges)
              </label>
            </fieldset>

            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">
                Write back to Raiser’s Edge
              </legend>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="pushOn"
                  checked={pushOn}
                  onChange={(e) => setPushOn(e.target.checked)}
                  className="size-4"
                />
                A note when an alum’s shared employer or title changes
              </label>
              {view.codesError ? (
                <>
                  {/* Keep the saved choices when Raiser's Edge cannot list its codes right now. */}
                  <input
                    type="hidden"
                    name="noteType"
                    value={view.settings.noteType ?? ""}
                  />
                  <input
                    type="hidden"
                    name="solicitCode"
                    value={view.settings.solicitCode ?? ""}
                  />
                  <p className="text-sm text-destructive">{view.codesError}</p>
                </>
              ) : (
                <div className="grid max-w-xl gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label
                      htmlFor="bb-note-type"
                      className="text-xs font-medium"
                    >
                      File career notes as
                    </label>
                    <NativeSelect
                      id="bb-note-type"
                      name="noteType"
                      options={noteOptions}
                      defaultValue={view.settings.noteType}
                      placeholder="Choose a note type"
                    />
                    {pushOn && !view.settings.noteType && (
                      <p className="text-xs text-muted-foreground">
                        Writing back needs a note type.
                      </p>
                    )}
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="bb-solicit" className="text-xs font-medium">
                      While an alum is in transition, add solicit code
                    </label>
                    <NativeSelect
                      id="bb-solicit"
                      name="solicitCode"
                      options={codeOptions}
                      defaultValue={view.settings.solicitCode}
                      placeholder="Don’t add one"
                    />
                    <p className="text-xs text-muted-foreground">
                      Removed again when they’re back at work. The reason is
                      never sent.
                    </p>
                  </div>
                </div>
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
            Disconnect Raiser’s Edge
          </Button>
        ) : (
          <div className="space-y-2 rounded-md bg-muted p-3 text-sm">
            <p>
              Stop syncing with Raiser’s Edge? The roster, gifts and notes
              already written stay where they are. To remove NextChapter
              completely, your Raiser’s Edge admin also disconnects it in
              Marketplace.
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
