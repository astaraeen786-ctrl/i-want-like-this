import { createSalt, decryptJson, deriveVaultKey, encryptJson } from "./crypto";
import { type VaultMetadata, getVaultMetadata, putVaultMetadata } from "./db";

const VAULT_CHECK = "pearly-local-vault-v1";

let activeKey: CryptoKey | null = null;

/** Whether this browser already has a local encrypted vault. */
export async function hasLocalVault(): Promise<boolean> {
  return (await getVaultMetadata()) !== null;
}

/** Create the first encrypted vault using a passphrase chosen by the user. */
export async function createLocalVault(passphrase: string): Promise<void> {
  if (await hasLocalVault()) {
    throw new Error("A local vault already exists. Unlock it instead.");
  }
  const salt = createSalt();
  const key = await deriveVaultKey(passphrase, salt);
  const metadata: VaultMetadata = {
    id: "vault",
    version: 1,
    salt: Array.from(salt),
    check: await encryptJson(VAULT_CHECK, key),
  };
  await putVaultMetadata(metadata);
  activeKey = key;
}

/** Derive and verify the local key before exposing it to app services. */
export async function unlockLocalVault(passphrase: string): Promise<void> {
  const metadata = await getVaultMetadata();
  if (!metadata) throw new Error("Set up your local vault to continue.");
  if (metadata.version !== 1) {
    throw new Error("This Pearly vault version is not supported.");
  }
  const key = await deriveVaultKey(passphrase, new Uint8Array(metadata.salt));
  let check: string;
  try {
    check = await decryptJson<string>(metadata.check, key);
  } catch {
    throw new Error("That passphrase is incorrect.");
  }
  if (check !== VAULT_CHECK) {
    throw new Error("That passphrase is incorrect.");
  }
  activeKey = key;
}

/** Return the unlocked key to trusted in-app persistence services only. */
export function getVaultKey(): CryptoKey {
  if (!activeKey) throw new Error("Unlock Pearly to access your local data.");
  return activeKey;
}

/** Clear the in-memory key. Encrypted data remains in this browser. */
export function lockLocalVault(): void {
  activeKey = null;
}
