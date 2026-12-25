import {
  createMasterKey,
  createSalt,
  decryptJson,
  deriveVaultKey,
  deriveVaultWrappingKey,
  encryptJson,
  unwrapMasterKey,
  wrapMasterKey,
} from "./crypto";
import { type VaultMetadata, getVaultMetadata, putVaultMetadata } from "./db";
import { generateRecoveryPhrase } from "./recovery";

const VAULT_CHECK = "pearly-local-vault-v1";

let activeKey: CryptoKey | null = null;
let failedUnlocks = 0;
let unlockBlockedUntil = 0;

/** Whether this browser already has a local encrypted vault. */
export async function hasLocalVault(): Promise<boolean> {
  return (await getVaultMetadata()) !== null;
}

/** Create the first encrypted vault using a passphrase chosen by the user. */
export async function createLocalVault(
  passphrase: string,
): Promise<{ recoveryPhrase: string }> {
  if (await hasLocalVault()) {
    throw new Error("A local vault already exists. Unlock it instead.");
  }
  const passphraseSalt = createSalt();
  const recoverySalt = createSalt();
  const passphraseKey = await deriveVaultWrappingKey(
    passphrase,
    passphraseSalt,
  );
  const recoveryPhrase = generateRecoveryPhrase();
  const recoveryKey = await deriveVaultWrappingKey(
    recoveryPhrase,
    recoverySalt,
  );
  const masterKey = await createMasterKey();
  const passphraseWrapper = await wrapMasterKey(masterKey, passphraseKey);
  const recoveryWrapper = await wrapMasterKey(masterKey, recoveryKey);
  const metadata: VaultMetadata = {
    id: "vault",
    version: 1,
    salt: Array.from(passphraseSalt),
    check: await encryptJson(VAULT_CHECK, masterKey),
    passphraseSalt: Array.from(passphraseSalt),
    passphraseWrapper: Array.from(new Uint8Array(passphraseWrapper)),
    recoverySalt: Array.from(recoverySalt),
    recoveryWrapper: Array.from(new Uint8Array(recoveryWrapper)),
    recoveryPhrase: await encryptJson(recoveryPhrase, masterKey),
  };
  await putVaultMetadata(metadata);
  activeKey = masterKey;
  return { recoveryPhrase };
}

/** Derive and verify the local key before exposing it to app services. */
export async function unlockLocalVault(passphrase: string): Promise<void> {
  const remainingMs = unlockBlockedUntil - Date.now();
  if (remainingMs > 0) {
    throw new Error(
      `Too many incorrect passphrases. Try again in ${Math.ceil(remainingMs / 1000)} seconds.`,
    );
  }
  const metadata = await getVaultMetadata();
  if (!metadata) throw new Error("Set up your local vault to continue.");
  if (metadata.version !== 1) {
    throw new Error("This Pearly vault version is not supported.");
  }
  let key: CryptoKey;
  if (metadata.passphraseSalt && metadata.passphraseWrapper) {
    const wrappingKey = await deriveVaultWrappingKey(
      passphrase,
      new Uint8Array(metadata.passphraseSalt),
    );
    try {
      key = await unwrapMasterKey(
        new Uint8Array(metadata.passphraseWrapper).buffer,
        wrappingKey,
      );
    } catch {
      throw incorrectPassphrase();
    }
  } else {
    key = await deriveVaultKey(passphrase, new Uint8Array(metadata.salt));
  }
  let check: string;
  try {
    check = await decryptJson<string>(metadata.check, key);
  } catch {
    throw incorrectPassphrase();
  }
  if (check !== VAULT_CHECK) {
    throw incorrectPassphrase();
  }
  if (!metadata.passphraseWrapper) {
    const passphraseSalt = createSalt();
    const wrappingKey = await deriveVaultWrappingKey(
      passphrase,
      passphraseSalt,
    );
    const wrapper = await wrapMasterKey(key, wrappingKey);
    await putVaultMetadata({
      ...metadata,
      passphraseSalt: Array.from(passphraseSalt),
      passphraseWrapper: Array.from(new Uint8Array(wrapper)),
    });
  }
  failedUnlocks = 0;
  unlockBlockedUntil = 0;
  activeKey = key;
}

function incorrectPassphrase(): Error {
  failedUnlocks += 1;
  if (failedUnlocks >= 3) {
    const cooldownMs = Math.min(5 * 60 * 1000, 2 ** (failedUnlocks - 3) * 1000);
    unlockBlockedUntil = Date.now() + cooldownMs;
    return new Error(
      `That passphrase is incorrect. Try again in ${Math.ceil(cooldownMs / 1000)} seconds.`,
    );
  }
  return new Error("That passphrase is incorrect.");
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

export async function getRecoveryPhrase(passphrase: string): Promise<string> {
  const metadata = await getVaultMetadata();
  if (
    !metadata ||
    !metadata.passphraseSalt ||
    !metadata.passphraseWrapper ||
    !metadata.recoveryPhrase
  ) {
    throw new Error("This vault does not have a recovery phrase.");
  }
  const wrappingKey = await deriveVaultWrappingKey(
    passphrase,
    new Uint8Array(metadata.passphraseSalt),
  );
  const masterKey = await unwrapMasterKey(
    new Uint8Array(metadata.passphraseWrapper).buffer,
    wrappingKey,
  );
  const check = await decryptJson<string>(metadata.check, masterKey);
  if (check !== VAULT_CHECK) throw new Error("That passphrase is incorrect.");
  return decryptJson<string>(metadata.recoveryPhrase, masterKey);
}

export async function resetLocalVaultWithRecovery(
  recoveryPhrase: string,
  newPassphrase: string,
): Promise<void> {
  const metadata = await getVaultMetadata();
  if (!metadata || !metadata.recoverySalt || !metadata.recoveryWrapper) {
    throw new Error("This vault does not have recovery configured.");
  }
  const recoveryKey = await deriveVaultWrappingKey(
    recoveryPhrase.trim().toLocaleLowerCase(),
    new Uint8Array(metadata.recoverySalt),
  );
  let masterKey: CryptoKey;
  try {
    masterKey = await unwrapMasterKey(
      new Uint8Array(metadata.recoveryWrapper).buffer,
      recoveryKey,
    );
  } catch {
    throw new Error("That recovery phrase is incorrect.");
  }
  const passphraseSalt = createSalt();
  const passphraseKey = await deriveVaultWrappingKey(
    newPassphrase,
    passphraseSalt,
  );
  const passphraseWrapper = await wrapMasterKey(masterKey, passphraseKey);
  await putVaultMetadata({
    ...metadata,
    passphraseSalt: Array.from(passphraseSalt),
    passphraseWrapper: Array.from(new Uint8Array(passphraseWrapper)),
  });
  activeKey = masterKey;
}
