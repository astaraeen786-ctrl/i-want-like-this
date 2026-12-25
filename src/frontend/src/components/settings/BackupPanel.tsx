import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAppSettings } from "@/hooks/useSettings";
import {
  getRecoveryPhrase,
  resetLocalVaultWithRecovery,
} from "@/services/auth";
import {
  createEncryptedBackup,
  importEncryptedBackup,
} from "@/services/backup";
import { shareFile } from "@/services/nativeShare";
import { getAppSettings, saveAppSettings } from "@/services/settings";
import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Download, Loader2, Upload } from "lucide-react";
import { useRef, useState } from "react";

function downloadBackup(blob: Blob) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `pearly-backup-${new Date().toISOString().slice(0, 10)}.pearly`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function BackupPanel() {
  const queryClient = useQueryClient();
  const settingsQuery = useAppSettings();
  const inputRef = useRef<HTMLInputElement>(null);
  const [backupFile, setBackupFile] = useState<File | null>(null);
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [exportPassphrase, setExportPassphrase] = useState("");
  const [recoveryViewPassphrase, setRecoveryViewPassphrase] = useState("");
  const [recoveryPhrase, setRecoveryPhrase] = useState("");
  const [newPassphrase, setNewPassphrase] = useState("");

  const exportBackup = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const blob = await createEncryptedBackup(exportPassphrase);
      const file = new File(
        [blob],
        `pearly-backup-${new Date().toISOString().slice(0, 10)}.pearly`,
        { type: "application/vnd.pearly.backup" },
      );
      const shared = await shareFile(file);
      if (shared === null) downloadBackup(blob);
      setNotice(
        shared === "shared"
          ? "Encrypted backup ready to share."
          : "Encrypted backup downloaded.",
      );
      const settings = await getAppSettings();
      await saveAppSettings({
        ...settings,
        invoicesSinceLastBackup: 0,
        lastBackupAt: Date.now(),
        backupNudgeDismissedAt: null,
      });
      setExportPassphrase("");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not create a backup.",
      );
    } finally {
      setBusy(false);
    }
  };

  const restoreBackup = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!backupFile) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { added, skipped } = await importEncryptedBackup(
        backupFile,
        passphrase,
      );
      await queryClient.invalidateQueries();
      setNotice(
        `Restored ${added} item${added === 1 ? "" : "s"}; ${skipped} existing item${skipped === 1 ? " was" : "s were"} kept.`,
      );
      setBackupFile(null);
      setPassphrase("");
      if (inputRef.current) inputRef.current.value = "";
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not restore this backup.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      data-ocid="settings.backup_panel"
      className="space-y-4 border-t border-border pt-6"
    >
      <div>
        <h2 className="font-display text-lg font-semibold text-foreground">
          Backup & recovery
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Export an encrypted JSON backup, then save it wherever you like,
          including your own Google Drive.
        </p>
      </div>

      <Button
        type="button"
        variant="outline"
        data-ocid="settings.export_backup_button"
        disabled={busy || exportPassphrase.length < 8}
        onClick={() => void exportBackup()}
        className="w-full rounded-full border bg-card text-foreground hover:bg-muted sm:w-auto"
      >
        {busy ? (
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <Download className="size-4" aria-hidden="true" />
        )}
        Export encrypted backup
      </Button>
      <div className="space-y-2 rounded-2xl border border-border bg-muted/40 p-4">
        <Label htmlFor="backup-export-passphrase">Backup passphrase</Label>
        <Input
          id="backup-export-passphrase"
          type="password"
          minLength={8}
          value={exportPassphrase}
          onChange={(event) => setExportPassphrase(event.target.value)}
          className="rounded-xl bg-card"
          placeholder="At least 8 characters"
        />
        <p className="text-xs text-muted-foreground">
          A separate passphrase protects the .pearly snapshot.
        </p>
      </div>

      <div className="space-y-3 rounded-2xl border border-border bg-muted/40 p-4">
        <div>
          <h3 className="text-sm font-medium text-foreground">
            Restore a backup
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Pearly adds missing records and keeps existing local records when
            IDs match. Use the passphrase that protected the backup.
          </p>
        </div>
        <Input
          ref={inputRef}
          type="file"
          accept=".pearly,.json,application/vnd.pearly.backup"
          data-ocid="settings.import_backup_input"
          onChange={(event) => {
            setBackupFile(event.target.files?.[0] ?? null);
            setError(null);
            setNotice(null);
          }}
          className="rounded-xl bg-card"
        />
        {backupFile && (
          <form onSubmit={restoreBackup} className="space-y-3">
            <div className="space-y-2">
              <Label htmlFor="backup-passphrase">Backup passphrase</Label>
              <Input
                id="backup-passphrase"
                data-ocid="settings.backup_passphrase_input"
                type="password"
                autoComplete="current-password"
                value={passphrase}
                onChange={(event) => setPassphrase(event.target.value)}
                required
                className="rounded-xl bg-card"
              />
            </div>
            <Button
              type="submit"
              data-ocid="settings.import_backup_button"
              disabled={busy || passphrase.length < 8}
              className="rounded-full bg-primary-gradient text-primary-foreground"
            >
              {busy ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="size-4" aria-hidden="true" />
              )}
              Restore backup
            </Button>
          </form>
        )}
      </div>

      {settingsQuery.data &&
        (settingsQuery.data.backupNudgeDismissedAt === null ||
          Date.now() - settingsQuery.data.backupNudgeDismissedAt >=
            24 * 60 * 60 * 1000) &&
        (settingsQuery.data.invoicesSinceLastBackup >= 10 ||
          (settingsQuery.data.lastBackupAt !== null &&
            Date.now() - settingsQuery.data.lastBackupAt >=
              7 * 24 * 60 * 60 * 1000)) && (
          <div
            data-ocid="settings.backup_nudge"
            className="glass flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4"
          >
            <p className="text-sm text-foreground">
              You have enough new work to make a fresh encrypted backup.
            </p>
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                disabled={exportPassphrase.length < 8}
                onClick={() => void exportBackup()}
                className="rounded-full"
              >
                Share backup
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={async () => {
                  const settings = await getAppSettings();
                  await saveAppSettings({
                    ...settings,
                    backupNudgeDismissedAt: Date.now(),
                  });
                  await settingsQuery.refetch();
                }}
              >
                Dismiss
              </Button>
            </div>
          </div>
        )}

      <div className="space-y-3 rounded-2xl border border-border bg-muted/40 p-4">
        <h3 className="text-sm font-medium text-foreground">
          12-word recovery phrase
        </h3>
        <p className="text-xs text-muted-foreground">
          Verify your passphrase to view the encrypted recovery phrase.
        </p>
        <Input
          type="password"
          value={recoveryViewPassphrase}
          onChange={(event) => setRecoveryViewPassphrase(event.target.value)}
          minLength={8}
          placeholder="Current passphrase"
          className="rounded-xl bg-card"
        />
        <Button
          type="button"
          variant="outline"
          disabled={busy || recoveryViewPassphrase.length < 8}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              setRecoveryPhrase(
                await getRecoveryPhrase(recoveryViewPassphrase),
              );
              setRecoveryViewPassphrase("");
            } catch (cause) {
              setError(
                cause instanceof Error
                  ? cause.message
                  : "Could not show the recovery phrase.",
              );
            } finally {
              setBusy(false);
            }
          }}
          className="rounded-full"
        >
          View recovery phrase
        </Button>
        {recoveryPhrase && (
          <output className="amount block rounded-xl border border-primary/25 bg-primary/10 p-3 text-sm font-medium text-foreground">
            {recoveryPhrase}
          </output>
        )}
      </div>

      <div className="space-y-3 rounded-2xl border border-destructive/20 bg-destructive/5 p-4">
        <h3 className="text-sm font-medium text-foreground">
          Reset forgotten passphrase
        </h3>
        <Input
          type="password"
          value={recoveryPhrase}
          onChange={(event) => setRecoveryPhrase(event.target.value)}
          placeholder="12-word recovery phrase"
          className="rounded-xl bg-card"
        />
        <Input
          type="password"
          value={newPassphrase}
          onChange={(event) => setNewPassphrase(event.target.value)}
          minLength={8}
          placeholder="New passphrase (8+ characters)"
          className="rounded-xl bg-card"
        />
        <Button
          type="button"
          variant="destructive"
          disabled={
            busy || newPassphrase.length < 8 || recoveryPhrase.length < 30
          }
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              await resetLocalVaultWithRecovery(recoveryPhrase, newPassphrase);
              setNotice("Passphrase reset. Your vault data remains available.");
              setRecoveryPhrase("");
              setNewPassphrase("");
              await queryClient.invalidateQueries();
            } catch (cause) {
              setError(
                cause instanceof Error
                  ? cause.message
                  : "Could not reset the passphrase.",
              );
            } finally {
              setBusy(false);
            }
          }}
          className="rounded-full"
        >
          Reset passphrase
        </Button>
      </div>

      {error && (
        <p
          data-ocid="settings.backup_error"
          role="alert"
          className="flex items-center gap-2 text-sm text-destructive"
        >
          <AlertCircle className="size-4" aria-hidden="true" />
          {error}
        </p>
      )}
      {notice && (
        <output
          data-ocid="settings.backup_notice"
          className="text-sm text-success"
        >
          {notice}
        </output>
      )}
      <p className="text-xs text-muted-foreground">
        A backup cannot be opened without its passphrase. Pearly cannot recover
        lost passphrases.
      </p>
    </section>
  );
}
