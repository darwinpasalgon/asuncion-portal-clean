"use client";

import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import { FolderOpen, Plus } from "lucide-react";
import { driveResourceUrl } from "@/lib/classwork";
import styles from "./classwork.module.css";

const clientId = process.env.NEXT_PUBLIC_CLASSWORK_PICKER_CLIENT_ID;
const apiKey = process.env.NEXT_PUBLIC_CLASSWORK_PICKER_API_KEY;
const appId = process.env.NEXT_PUBLIC_CLASSWORK_PICKER_APP_ID;
const scope = "https://www.googleapis.com/auth/drive.file";

type Resource = { name: string; url: string };
type PickerFile = { id: string; name: string; url?: string; resourceKey?: string };
type PickerDialog = { setVisible(visible: boolean): void };
type PickerBuilder = {
  addView(view: unknown): PickerBuilder;
  setAppId(id: string): PickerBuilder;
  setDeveloperKey(key: string): PickerBuilder;
  setOAuthToken(token: string): PickerBuilder;
  setOrigin(origin: string): PickerBuilder;
  setCallback(callback: (data: { action: string; docs?: PickerFile[] }) => void): PickerBuilder;
  build(): PickerDialog;
};
type GoogleLibraries = Window & {
  gapi?: { load(name: string, options: { callback: () => void; onerror: () => void; ontimeout: () => void; timeout: number }): void };
  google?: {
    accounts?: {
      oauth2: {
        initTokenClient(config: {
          client_id: string;
          scope: string;
          include_granted_scopes: boolean;
          callback: (token: { access_token?: string; scope?: string }) => void;
          error_callback: (error: { type: string }) => void;
        }): { requestAccessToken(options: { prompt: string }): void };
      };
    };
    picker?: {
      PickerBuilder: new () => PickerBuilder;
      DocsView: new (view: string) => { setMode(mode: string): unknown };
      DocsViewMode: { LIST: string };
      ViewId: { DOCS: string };
      Action: { PICKED: string; CANCEL: string; ERROR: string };
    };
  };
};

export function DriveResources({ disabled, onAdd }: { disabled: boolean; onAdd: (resource: Resource) => void }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [pickerReady, setPickerReady] = useState(false);
  const [identityReady, setIdentityReady] = useState(false);
  const [opening, setOpening] = useState(false);
  const dialog = useRef<PickerDialog | null>(null);
  const mounted = useRef(false);
  const configured = Boolean(clientId && apiKey && appId);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      dialog.current?.setVisible(false);
    };
  }, []);

  function addLink() {
    setError("");
    try {
      onAdd({ name: "Google Drive file", url: driveResourceUrl(url) });
      setUrl("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Check the Google Drive sharing link.");
    }
  }

  function loadPicker() {
    const failed = () => setError("Google Picker could not load. You can paste a Drive link.");
    (window as GoogleLibraries).gapi?.load("picker", {
      callback: () => setPickerReady(true), onerror: failed, ontimeout: failed, timeout: 10000,
    });
  }

  function chooseFromDrive() {
    const google = (window as GoogleLibraries).google;
    const picker = google?.picker;
    const oauth = google?.accounts?.oauth2;
    if (!picker || !oauth || !clientId || !apiKey || !appId || opening) return;
    setError("");
    setOpening(true);

    function finish(message = "") {
      if (!mounted.current) return;
      dialog.current = null;
      setOpening(false);
      setError(message);
    }

    try {
      oauth.initTokenClient({
        client_id: clientId,
        scope,
        include_granted_scopes: false,
        error_callback: ({ type }) => finish(type === "popup_closed" ? "" : "Allow pop-ups to choose a Drive file, or paste its sharing link."),
        callback: (token) => {
          if (!mounted.current) return;
          if (!token.access_token || !token.scope?.split(" ").includes(scope)) {
            finish("Google Drive access was not granted. You can paste a Drive link.");
            return;
          }
          try {
            const view = new picker.DocsView(picker.ViewId.DOCS);
            view.setMode(picker.DocsViewMode.LIST);
            dialog.current = new picker.PickerBuilder()
              .addView(view)
              .setAppId(appId)
              .setDeveloperKey(apiKey)
              .setOAuthToken(token.access_token)
              .setOrigin(window.location.origin)
              .setCallback(({ action, docs }) => {
                if (!mounted.current) return;
                if (action === picker.Action.CANCEL) finish();
                if (action === picker.Action.ERROR) finish("Google Picker returned an error. You can paste a Drive link.");
                if (action !== picker.Action.PICKED) return;
                const file = docs?.[0];
                try {
                  if (!file) throw new Error("No file selected");
                  const fallback = new URL("https://drive.google.com/open");
                  fallback.searchParams.set("id", file.id);
                  if (file.resourceKey) fallback.searchParams.set("resourcekey", file.resourceKey);
                  const link = new URL(driveResourceUrl(file.url || fallback.href));
                  if (file.resourceKey && !link.searchParams.has("resourcekey")) {
                    link.searchParams.set("resourcekey", file.resourceKey);
                  }
                  onAdd({ name: file.name.trim().slice(0, 180) || "Google Drive file", url: link.href });
                  finish();
                } catch {
                  finish("This file could not be attached. Paste its sharing link instead.");
                }
              })
              .build();
            dialog.current.setVisible(true);
          } catch {
            finish("Google Picker could not open. You can paste a Drive link.");
          }
        },
      }).requestAccessToken({ prompt: "select_account" });
    } catch {
      finish("Google authorization could not open. You can paste a Drive link.");
    }
  }

  return <>
    {configured && <>
      <Script src="https://apis.google.com/js/api.js" onReady={loadPicker} onError={() => setError("Google Picker could not load. You can paste a Drive link.")} />
      <Script src="https://accounts.google.com/gsi/client" onReady={() => setIdentityReady(true)} onError={() => setError("Google authorization could not load. You can paste a Drive link.")} />
    </>}
    <div className={styles.row}>
      <label className={styles.field}>Google Drive sharing link
        <input type="text" inputMode="url" value={url} maxLength={2000} disabled={disabled || opening}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (!disabled && !opening && url.trim()) addLink(); } }}
        />
      </label>
      <button className={styles.secondary} type="button" disabled={disabled || opening || !url.trim()} onClick={addLink}>
        <Plus size={16} /> Add Drive link
      </button>
      <button className={styles.secondary} type="button" disabled={disabled || opening || !pickerReady || !identityReady} onClick={chooseFromDrive}>
        <FolderOpen size={16} /> {opening ? "Opening Google Drive…" : "Choose from Google Drive"}
      </button>
    </div>
    {!configured && <p className={styles.meta}>Drive file selection is awaiting setup. You can paste a sharing link.</p>}
    {error && <p className={styles.muted} role="alert">{error}</p>}
  </>;
}
