import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createLocalVault,
  hasLocalVault,
  lockLocalVault,
  unlockLocalVault,
} from "@/services/auth";
import { useQueryClient } from "@tanstack/react-query";
import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

interface LocalVaultContextValue {
  lock: () => void;
}

const LocalVaultContext = createContext<LocalVaultContextValue | null>(null);

export function useLocalVault(): LocalVaultContextValue {
  const context = useContext(LocalVaultContext);
  if (!context) {
    throw new Error("useLocalVault must be used inside LocalVaultProvider.");
  }
  return context;
}

export function LocalVaultProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [checking, setChecking] = useState(true);
  const [vaultExists, setVaultExists] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [passphrase, setPassphrase] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    return () => lockLocalVault();
  }, []);

  useEffect(() => {
    let active = true;
    hasLocalVault()
      .then((exists) => {
        if (active) setVaultExists(exists);
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Could not open this browser’s local vault.",
          );
        }
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const lock = useCallback(() => {
    lockLocalVault();
    setUnlocked(false);
    setPassphrase("");
    setConfirmation("");
    setError(null);
  }, []);

  useEffect(() => {
    if (!unlocked) return;
    let timeout = window.setTimeout(
      () => {
        queryClient.clear();
        lock();
      },
      10 * 60 * 1000,
    );
    const resetInactivityTimer = () => {
      window.clearTimeout(timeout);
      timeout = window.setTimeout(
        () => {
          queryClient.clear();
          lock();
        },
        10 * 60 * 1000,
      );
    };
    const events = ["pointerdown", "keydown", "touchstart", "mousemove"];
    for (const event of events) {
      window.addEventListener(event, resetInactivityTimer, { passive: true });
    }
    return () => {
      window.clearTimeout(timeout);
      for (const event of events) {
        window.removeEventListener(event, resetInactivityTimer);
      }
    };
  }, [lock, queryClient, unlocked]);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (!vaultExists && passphrase !== confirmation) {
      setError("The passphrases do not match.");
      return;
    }
    setBusy(true);
    try {
      if (vaultExists) {
        await unlockLocalVault(passphrase);
      } else {
        await createLocalVault(passphrase);
        setVaultExists(true);
      }
      setUnlocked(true);
      setPassphrase("");
      setConfirmation("");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not unlock this local vault.",
      );
    } finally {
      setBusy(false);
    }
  };

  if (checking) {
    return (
      <output
        data-ocid="auth.loading_state"
        className="flex min-h-dvh items-center justify-center bg-background bg-paper-grain text-sm text-muted-foreground"
      >
        Opening your local vault…
      </output>
    );
  }

  if (!unlocked) {
    const title = vaultExists ? "Welcome back" : "Create your local vault";
    return (
      <section
        aria-label="Unlock Pearly"
        data-ocid="auth.panel"
        className="flex min-h-dvh flex-col items-center justify-center bg-background bg-paper-grain px-6 text-center text-foreground"
      >
        <div className="animate-fade-rise-lg glow-soft w-full max-w-md rounded-bubble-lg border border-border bg-pearl p-8 shadow-glow sm:p-10">
          <div className="mb-6 flex items-center justify-center gap-2.5">
            <span
              aria-hidden="true"
              className="size-2.5 rounded-full bg-primary shadow-[0_0_0_3px_oklch(var(--glow-primary)/0.12)]"
            />
            <span className="font-display text-xl font-semibold tracking-tight text-foreground">
              Pearly
            </span>
          </div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground">
            {title}
          </h1>
          <p className="mx-auto mt-3 max-w-sm text-sm text-muted-foreground">
            {vaultExists
              ? "Unlock the encrypted data saved in this browser."
              : "Your invoices and profile stay encrypted on this device."}
          </p>
          <form onSubmit={submit} className="mt-7 space-y-4 text-left">
            <div className="space-y-2">
              <Label htmlFor="vault-passphrase">
                {vaultExists ? "Local passphrase" : "Create a passphrase"}
              </Label>
              <Input
                autoComplete={vaultExists ? "current-password" : "new-password"}
                autoFocus
                data-ocid="auth.passphrase_input"
                id="vault-passphrase"
                minLength={8}
                onChange={(event) => setPassphrase(event.target.value)}
                required
                type="password"
                value={passphrase}
              />
            </div>
            {!vaultExists && (
              <div className="space-y-2">
                <Label htmlFor="vault-passphrase-confirm">
                  Confirm passphrase
                </Label>
                <Input
                  autoComplete="new-password"
                  data-ocid="auth.passphrase_confirm_input"
                  id="vault-passphrase-confirm"
                  minLength={8}
                  onChange={(event) => setConfirmation(event.target.value)}
                  required
                  type="password"
                  value={confirmation}
                />
              </div>
            )}
            {error && (
              <p
                data-ocid="auth.error_state"
                role="alert"
                className="text-sm text-destructive"
              >
                {error}
              </p>
            )}
            <Button
              className="press w-full rounded-full bg-primary-gradient py-3 text-primary-foreground shadow-subtle transition-smooth hover:shadow-lift"
              data-ocid="auth.button"
              disabled={busy || passphrase.length < 8}
              type="submit"
            >
              {busy
                ? "Unlocking…"
                : vaultExists
                  ? "Unlock Pearly"
                  : "Create local vault"}
            </Button>
          </form>
          <p className="mt-5 text-xs text-muted-foreground">
            Only an encrypted copy is saved in this browser. Keep your
            passphrase safe; it cannot be recovered.
          </p>
        </div>
      </section>
    );
  }

  return (
    <LocalVaultContext.Provider value={{ lock }}>
      {children}
    </LocalVaultContext.Provider>
  );
}
