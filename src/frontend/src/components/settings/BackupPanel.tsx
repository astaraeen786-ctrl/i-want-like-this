import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createEncryptedBackup,
  importEncryptedBackup,
} from "@/services/backup";
import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Download, Loader2, Upload } from "lucide-react";
import { useRef, useState } from "react";

function downloadBackup(blob: Blob) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `pearly-backup-${new Date().toISOString().slice(0, 10)}.json`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function BackupPanel() {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [backupFile, setBackupFile] = useState<File | null>(null);
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const exportBackup = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      downloadBackup(await createEncryptedBackup());
      setNotice("Encrypted backup downloaded.");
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
        disabled={busy}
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
          accept="application/json,.json"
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
