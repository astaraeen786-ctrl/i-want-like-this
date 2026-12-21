import { PageContainer, SurfaceCard } from "@/components/PageContainer";
import { BackupPanel } from "@/components/settings/BackupPanel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAppSettings, useSaveAppSettings } from "@/hooks/useSettings";
import { isLocalEndpoint } from "@/services/aiAssistant";
import type { AppSettings } from "@/types";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";

export default function SettingsPage() {
  const settingsQuery = useAppSettings();
  const saveSettings = useSaveAppSettings();
  const [draft, setDraft] = useState<AppSettings | null>(null);

  useEffect(() => {
    if (settingsQuery.data) setDraft(settingsQuery.data);
  }, [settingsQuery.data]);

  const isRemote = draft ? !isLocalEndpoint(draft.ollamaEndpoint) : false;

  const update = (patch: Partial<AppSettings>) => {
    setDraft((current) => (current ? { ...current, ...patch } : current));
    saveSettings.reset();
  };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (draft) saveSettings.mutate(draft);
  };

  return (
    <PageContainer>
      <div data-ocid="settings.page" className="mx-auto w-full max-w-xl">
        <SurfaceCard className="glass animate-fade-rise-lg space-y-6 p-6 sm:p-8">
          <header className="space-y-1">
            <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground">
              Settings
            </h1>
            <p className="text-sm text-muted-foreground">
              Configure Pearly’s local AI. Preferences are encrypted in this
              browser.
            </p>
          </header>

          {settingsQuery.isError ? (
            <p role="alert" className="text-sm text-destructive">
              {settingsQuery.error.message}
            </p>
          ) : draft ? (
            <form onSubmit={submit} className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="ollama-endpoint">AI endpoint</Label>
                <Input
                  id="ollama-endpoint"
                  data-ocid="settings.endpoint_input"
                  type="url"
                  autoComplete="url"
                  value={draft.ollamaEndpoint}
                  onChange={(event) =>
                    update({
                      ollamaEndpoint: event.target.value,
                      allowRemoteInvoiceProcessing: false,
                      remoteInvoiceConsentEndpoint: null,
                    })
                  }
                  className="rounded-xl"
                  required
                />
                <p className="text-xs text-muted-foreground">
                  Local default: http://localhost:11434/api/chat
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="ollama-model">Model</Label>
                <Input
                  id="ollama-model"
                  data-ocid="settings.model_input"
                  value={draft.ollamaModel}
                  onChange={(event) =>
                    update({ ollamaModel: event.target.value })
                  }
                  className="rounded-xl"
                  required
                />
              </div>

              {isRemote && (
                <label className="flex items-start gap-3 rounded-2xl border border-warning/40 bg-warning/10 p-4 text-sm text-warning-foreground">
                  <input
                    type="checkbox"
                    data-ocid="settings.remote_ai_consent_checkbox"
                    checked={draft.allowRemoteInvoiceProcessing}
                    onChange={(event) => {
                      const allow = event.target.checked;
                      update({
                        allowRemoteInvoiceProcessing: allow,
                        remoteInvoiceConsentEndpoint: allow
                          ? draft.ollamaEndpoint.trim().replace(/\/+$/, "")
                          : null,
                      });
                    }}
                    className="mt-0.5 size-4 accent-primary"
                  />
                  <span>
                    I understand invoice text will be sent to this non-local
                    endpoint for extraction.
                  </span>
                </label>
              )}

              <p className="rounded-2xl border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
                Pearly stores your invoices only in this browser. AI requests go
                to the endpoint above; use Ollama on this device to keep invoice
                text local. Install the default model with{" "}
                <code className="amount text-foreground">
                  ollama pull qwen2.5:7b
                </code>
                .
              </p>

              {saveSettings.isError && (
                <p
                  data-ocid="settings.error_state"
                  role="alert"
                  className="flex items-center gap-2 text-sm text-destructive"
                >
                  <AlertCircle className="size-4" aria-hidden="true" />
                  {saveSettings.error.message}
                </p>
              )}
              {saveSettings.isSuccess && (
                <output
                  data-ocid="settings.saved_state"
                  className="flex items-center gap-2 text-sm text-success"
                >
                  <CheckCircle2 className="size-4" aria-hidden="true" />
                  Settings saved in your encrypted vault.
                </output>
              )}

              <Button
                type="submit"
                data-ocid="settings.save_button"
                disabled={
                  saveSettings.isPending ||
                  (isRemote && !draft.allowRemoteInvoiceProcessing)
                }
                className="h-11 w-full rounded-full bg-primary-gradient text-primary-foreground shadow-subtle hover:shadow-lift press sm:w-auto sm:px-6"
              >
                {saveSettings.isPending && (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                )}
                Save settings
              </Button>
            </form>
          ) : (
            <p className="text-sm text-muted-foreground">Loading settings…</p>
          )}
          <BackupPanel />
        </SurfaceCard>
      </div>
    </PageContainer>
  );
}
