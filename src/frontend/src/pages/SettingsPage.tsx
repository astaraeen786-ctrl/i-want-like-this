import { PageContainer, SurfaceCard } from "@/components/PageContainer";
import { BackupPanel } from "@/components/settings/BackupPanel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAppSettings, useSaveAppSettings } from "@/hooks/useSettings";
import { isLocalEndpoint } from "@/services/aiAssistant";
import { configuredAiEndpoint } from "@/services/settings";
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

  const isRemote = draft
    ? draft.aiProvider !== "ollama" || !isLocalEndpoint(draft.ollamaEndpoint)
    : false;

  const update = (patch: Partial<AppSettings>) => {
    setDraft((current) => {
      if (!current) return current;
      const endpointChanged =
        (patch.aiProvider !== undefined &&
          patch.aiProvider !== current.aiProvider) ||
        (patch.cloudProvider !== undefined &&
          patch.cloudProvider !== current.cloudProvider) ||
        (patch.cloudApiKey !== undefined &&
          patch.cloudApiKey !== current.cloudApiKey) ||
        (patch.ollamaEndpoint !== undefined &&
          patch.ollamaEndpoint !== current.ollamaEndpoint);
      return {
        ...current,
        ...patch,
        ...(endpointChanged
          ? {
              allowRemoteInvoiceProcessing: false,
              remoteInvoiceConsentEndpoint: null,
            }
          : {}),
      };
    });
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
              Choose automatic, local, or cloud AI. Preferences and provider
              keys are encrypted in this browser.
            </p>
          </header>

          {settingsQuery.isError ? (
            <p role="alert" className="text-sm text-destructive">
              {settingsQuery.error.message}
            </p>
          ) : draft ? (
            <form onSubmit={submit} className="space-y-5">
              <div className="space-y-2">
                <Label>AI provider</Label>
                <div className="grid gap-2 sm:grid-cols-2">
                  {[
                    {
                      value: "auto" as const,
                      label:
                        "Auto (Cloud Online → Local Ollama → Offline Vault)",
                    },
                    {
                      value: "ollama" as const,
                      label: "Local Ollama Only",
                    },
                    {
                      value: "cloud" as const,
                      label: "Cloud API Key Only",
                    },
                  ].map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      data-ocid={`settings.provider.${option.value}`}
                      aria-pressed={draft.aiProvider === option.value}
                      onClick={() =>
                        update({
                          aiProvider: option.value,
                          ...(option.value === "ollama"
                            ? { ollamaModel: "qwen2.5:7b" }
                            : {
                                ollamaModel:
                                  draft.cloudProvider === "groq"
                                    ? "llama-3.1-8b-instant"
                                    : "gemini-2.5-flash",
                              }),
                        })
                      }
                      className={`rounded-2xl border px-4 py-3 text-left text-sm font-medium transition-smooth ${
                        draft.aiProvider === option.value
                          ? "border-primary/40 bg-primary/10 text-primary"
                          : "border-border bg-card/60 text-foreground hover:bg-muted"
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              {draft.aiProvider !== "ollama" ? (
                <>
                  <div className="space-y-2">
                    <Label>
                      {draft.aiProvider === "auto"
                        ? "Optional personal API key"
                        : "Cloud provider"}
                    </Label>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant={
                          draft.cloudProvider === "gemini"
                            ? "default"
                            : "outline"
                        }
                        data-ocid="settings.gemini_preset"
                        onClick={() =>
                          update({
                            cloudProvider: "gemini",
                            ollamaModel: "gemini-2.5-flash",
                          })
                        }
                        className="rounded-full"
                      >
                        Google Gemini
                      </Button>
                      <Button
                        type="button"
                        variant={
                          draft.cloudProvider === "groq" ? "default" : "outline"
                        }
                        data-ocid="settings.groq_preset"
                        onClick={() =>
                          update({
                            cloudProvider: "groq",
                            ollamaModel: "llama-3.1-8b-instant",
                          })
                        }
                        className="rounded-full"
                      >
                        Groq
                      </Button>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {draft.aiProvider === "auto" && !draft.cloudApiKey.trim()
                        ? "Built-in Gemini Cloud AI (no API key required)"
                        : configuredAiEndpoint(draft)}
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="cloud-api-key">
                      {draft.aiProvider === "auto"
                        ? "Optional cloud API key (BYOK)"
                        : "Cloud API key"}
                    </Label>
                    <Input
                      id="cloud-api-key"
                      data-ocid="settings.cloud_api_key_input"
                      type="password"
                      autoComplete="new-password"
                      value={draft.cloudApiKey}
                      onChange={(event) =>
                        update({ cloudApiKey: event.target.value })
                      }
                      className="rounded-xl"
                    />
                    <p className="text-xs text-muted-foreground">
                      The key is encrypted in your local vault and is never
                      stored in browser storage outside it.
                    </p>
                  </div>
                </>
              ) : (
                <div className="space-y-2">
                  <Label htmlFor="ollama-endpoint">Ollama endpoint</Label>
                  <Input
                    id="ollama-endpoint"
                    data-ocid="settings.endpoint_input"
                    type="url"
                    autoComplete="url"
                    value={draft.ollamaEndpoint}
                    onChange={(event) =>
                      update({ ollamaEndpoint: event.target.value })
                    }
                    className="rounded-xl"
                    required
                  />
                  <p className="text-xs text-muted-foreground">
                    Local default: http://localhost:11434/api/chat
                  </p>
                </div>
              )}

              {(draft.aiProvider !== "auto" || draft.cloudApiKey.trim()) && (
                <div className="space-y-2">
                  <Label htmlFor="ollama-model">
                    {draft.aiProvider === "auto"
                      ? "Personal API model"
                      : draft.aiProvider === "cloud"
                        ? "Cloud model"
                        : "Ollama model"}
                  </Label>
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
              )}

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
                          ? configuredAiEndpoint(draft)
                          : null,
                      });
                    }}
                    className="mt-0.5 size-4 accent-primary"
                  />
                  <span>
                    I understand invoice text and vault summaries will be sent
                    to this non-local AI provider when I use AI features.
                  </span>
                </label>
              )}

              <p className="rounded-2xl border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
                Pearly stores your invoices only in this browser. AI requests go
                to the selected provider; use Ollama on this device to keep
                invoice text local.{" "}
                {draft.aiProvider === "auto" ? (
                  <>
                    Auto tries built-in Gemini Cloud AI first when online, then
                    local Ollama, then the offline vault assistant. Cloud
                    processing requires your explicit consent above. Your vault
                    remains stored locally. The optional local fallback uses
                    qwen2.5:3b (`ollama pull qwen2.5:3b`).{" "}
                  </>
                ) : draft.aiProvider === "cloud" ? (
                  "The selected cloud provider receives text only after you enable the consent above. Your vault remains stored locally. "
                ) : (
                  "Install the default model with "
                )}
                {draft.aiProvider === "ollama" && (
                  <>
                    <code className="amount text-foreground">
                      ollama pull {draft.ollamaModel}
                    </code>
                    .
                  </>
                )}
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
