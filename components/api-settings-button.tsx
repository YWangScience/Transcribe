"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { Check, Copy, KeyRound, Loader2, Settings2, X } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type ProviderKey = "transcription" | "text";

type ProviderView = {
  label: string;
  configured: boolean;
  apiKeySource: "custom" | "environment" | "missing";
  apiKeyPreview?: string;
  customApiKeySet: boolean;
  baseURL: string;
  customBaseURL: string;
  baseURLSource: "custom" | "environment" | "default";
  model: string;
  customModel: string;
  modelSource: "custom" | "environment" | "default";
};

type SettingsResponse = {
  providers: Record<ProviderKey, ProviderView>;
};

type DraftProvider = {
  apiKey: string;
  baseURL: string;
  model: string;
};

const PROVIDERS: ProviderKey[] = ["transcription", "text"];

function emptyDraft(): Record<ProviderKey, DraftProvider> {
  return {
    transcription: { apiKey: "", baseURL: "", model: "" },
    text: { apiKey: "", baseURL: "", model: "" }
  };
}

function draftFromSettings(settings: SettingsResponse): Record<ProviderKey, DraftProvider> {
  return {
    transcription: {
      apiKey: "",
      baseURL: settings.providers.transcription.customBaseURL,
      model: settings.providers.transcription.customModel
    },
    text: {
      apiKey: "",
      baseURL: settings.providers.text.customBaseURL,
      model: settings.providers.text.customModel
    }
  };
}

function sourceLabel(source: ProviderView["apiKeySource"]) {
  if (source === "custom") return "Custom";
  if (source === "environment") return "Environment";
  return "Missing";
}

function sourceTone(source: ProviderView["apiKeySource"]) {
  if (source === "custom") return "bg-primary/12 text-primary";
  if (source === "environment") return "bg-muted text-muted-foreground";
  return "bg-destructive/10 text-destructive";
}

export function ApiSettingsButton() {
  const [open, setOpen] = React.useState(false);
  const [mounted, setMounted] = React.useState(false);
  const [settings, setSettings] = React.useState<SettingsResponse | null>(null);
  const [draft, setDraft] = React.useState<Record<ProviderKey, DraftProvider>>(emptyDraft);
  const [loading, setLoading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);

  const hasCustomKey = Boolean(settings?.providers.transcription.customApiKeySet || settings?.providers.text.customApiKeySet);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  React.useEffect(() => {
    if (!open) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  React.useEffect(() => {
    if (!open) return;
    void loadSettings();
  }, [open]);

  async function loadSettings() {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/settings", { cache: "no-store" });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.error || "Could not load API settings.");
      }
      const payload = (await response.json()) as SettingsResponse;
      setSettings(payload);
      setDraft(draftFromSettings(payload));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load API settings.");
    } finally {
      setLoading(false);
    }
  }

  function updateDraft(kind: ProviderKey, patch: Partial<DraftProvider>) {
    setSaved(false);
    setDraft((current) => ({
      ...current,
      [kind]: { ...current[kind], ...patch }
    }));
  }

  function copyTranscriptionSettings() {
    setSaved(false);
    setDraft((current) => ({
      ...current,
      text: { ...current.text, ...current.transcription }
    }));
  }

  async function saveSettings(clearKeys = false) {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const providers = Object.fromEntries(
        PROVIDERS.map((kind) => [
          kind,
          {
            apiKey: draft[kind].apiKey,
            baseURL: draft[kind].baseURL,
            model: draft[kind].model,
            clearApiKey: clearKeys
          }
        ])
      );

      const response = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providers })
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.error || "Could not save API settings.");
      }
      const payload = (await response.json()) as SettingsResponse;
      setSettings(payload);
      setDraft(draftFromSettings(payload));
      setSaved(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save API settings.");
    } finally {
      setSaving(false);
    }
  }

  const modal = open ? (
    <div className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-black/30 px-4 py-6 backdrop-blur-md sm:py-12">
      <button className="absolute inset-0 cursor-default" type="button" aria-label="Close API settings" onClick={() => setOpen(false)} />
      <section className="liquid-panel relative w-full max-w-3xl overflow-hidden rounded-[28px] border">
        <div className="flex items-center justify-between border-b border-white/50 px-5 py-4 dark:border-white/10">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/12 text-primary">
              <KeyRound className="size-4" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-base font-semibold">API Settings</h2>
              <div className="truncate text-xs text-muted-foreground">Custom settings override environment variables.</div>
            </div>
          </div>
          <Button type="button" variant="ghost" size="icon" aria-label="Close" onClick={() => setOpen(false)}>
            <X className="size-4" />
          </Button>
        </div>

        <div className="space-y-4 p-5">
          {error ? (
            <Alert variant="destructive">
              <AlertTitle>Settings issue</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          {saved ? (
            <div className="flex items-center gap-2 rounded-2xl border border-primary/20 bg-primary/10 px-3 py-2 text-sm text-primary">
              <Check className="size-4" />
              Saved
            </div>
          ) : null}

          {loading ? (
            <div className="flex h-48 items-center justify-center rounded-2xl border bg-background/45">
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            </div>
          ) : settings ? (
            <div className="grid gap-3 md:grid-cols-2">
              {PROVIDERS.map((kind) => (
                <ProviderForm
                  key={kind}
                  kind={kind}
                  provider={settings.providers[kind]}
                  draft={draft[kind]}
                  onChange={(patch) => updateDraft(kind, patch)}
                />
              ))}
            </div>
          ) : null}

          <div className="flex flex-col gap-2 border-t border-white/50 pt-4 dark:border-white/10 sm:flex-row sm:items-center sm:justify-between">
            <Button type="button" variant="ghost" className="justify-start" disabled={saving || loading} onClick={copyTranscriptionSettings}>
              <Copy className="mr-2 size-4" />
              Copy transcription to text
            </Button>
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" disabled={saving || loading} onClick={() => saveSettings(true)}>
                Clear saved keys
              </Button>
              <Button type="button" disabled={saving || loading} onClick={() => saveSettings(false)}>
                {saving ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
                Save
              </Button>
            </div>
          </div>
        </div>
      </section>
    </div>
  ) : null;

  return (
    <>
      <Button type="button" variant="ghost" size="icon" aria-label="API settings" onClick={() => setOpen(true)}>
        <span className="relative inline-flex">
          <Settings2 className="size-4" />
          {hasCustomKey ? <span className="absolute -right-1 -top-1 size-1.5 rounded-full bg-primary" /> : null}
        </span>
      </Button>
      {mounted ? createPortal(modal, document.body) : null}
    </>
  );
}

function ProviderForm({
  kind,
  provider,
  draft,
  onChange
}: {
  kind: ProviderKey;
  provider: ProviderView;
  draft: DraftProvider;
  onChange: (patch: Partial<DraftProvider>) => void;
}) {
  const apiKeyPlaceholder = provider.customApiKeySet
    ? `${provider.apiKeyPreview || "Saved key"} saved`
    : provider.apiKeySource === "environment"
      ? "Environment key"
      : "sk-...";

  return (
    <div className="ios-cell space-y-4 rounded-[22px] border p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-sm font-semibold">{provider.label}</div>
          <div className="mt-1 text-xs text-muted-foreground">{provider.model}</div>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${sourceTone(provider.apiKeySource)}`}>
          {sourceLabel(provider.apiKeySource)}
        </span>
      </div>

      <div className="space-y-3">
        <div className="space-y-1.5">
          <Label className="text-xs" htmlFor={`${kind}-api-key`}>
            API key
          </Label>
          <Input
            id={`${kind}-api-key`}
            type="password"
            autoComplete="off"
            value={draft.apiKey}
            placeholder={apiKeyPlaceholder}
            onChange={(event) => onChange({ apiKey: event.target.value })}
          />
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs" htmlFor={`${kind}-base-url`}>
            Base URL
          </Label>
          <Input
            id={`${kind}-base-url`}
            value={draft.baseURL}
            placeholder={provider.baseURL || "OpenAI default"}
            onChange={(event) => onChange({ baseURL: event.target.value })}
          />
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs" htmlFor={`${kind}-model`}>
            Model
          </Label>
          <Input
            id={`${kind}-model`}
            value={draft.model}
            placeholder={provider.model}
            onChange={(event) => onChange({ model: event.target.value })}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 text-[11px] text-muted-foreground">
        <div className="rounded-xl bg-background/55 px-2.5 py-2">
          <div className="font-medium text-foreground">Base URL</div>
          <div className="mt-0.5 truncate">{provider.baseURL || "OpenAI default"}</div>
        </div>
        <div className="rounded-xl bg-background/55 px-2.5 py-2">
          <div className="font-medium text-foreground">Model source</div>
          <div className="mt-0.5 capitalize">{provider.modelSource}</div>
        </div>
      </div>
    </div>
  );
}
