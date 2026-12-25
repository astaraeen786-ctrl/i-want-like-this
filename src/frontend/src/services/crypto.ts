export interface Ciphertext {
  iv: number[];
  data: ArrayBuffer;
}

export const VAULT_KDF_ITERATIONS = 310_000;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function copyToArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

function requireWebCrypto(): Crypto {
  if (!globalThis.crypto?.subtle) {
    throw new Error(
      "Secure storage requires a modern browser on HTTPS or localhost.",
    );
  }
  return globalThis.crypto;
}

export function createSalt(): Uint8Array {
  return requireWebCrypto().getRandomValues(new Uint8Array(16));
}

export async function deriveVaultKey(
  passphrase: string,
  salt: Uint8Array,
): Promise<CryptoKey> {
  if (passphrase.length < 8) {
    throw new Error("Use a passphrase with at least 8 characters.");
  }
  const crypto = requireWebCrypto();
  const material = await crypto.subtle.importKey(
    "raw",
    copyToArrayBuffer(encoder.encode(passphrase)),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: copyToArrayBuffer(salt),
      iterations: VAULT_KDF_ITERATIONS,
      hash: "SHA-256",
    },
    material,
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "decrypt"],
  );
}

export async function deriveVaultWrappingKey(
  passphrase: string,
  salt: Uint8Array,
): Promise<CryptoKey> {
  if (passphrase.length < 8) {
    throw new Error("Use a passphrase with at least 8 characters.");
  }
  const crypto = requireWebCrypto();
  const material = await crypto.subtle.importKey(
    "raw",
    copyToArrayBuffer(encoder.encode(passphrase)),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: copyToArrayBuffer(salt),
      iterations: VAULT_KDF_ITERATIONS,
      hash: "SHA-256",
    },
    material,
    { name: "AES-KW", length: 256 },
    false,
    ["wrapKey", "unwrapKey"],
  );
}

export async function createMasterKey(): Promise<CryptoKey> {
  return requireWebCrypto().subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "decrypt"],
  );
}

export async function wrapMasterKey(
  masterKey: CryptoKey,
  wrappingKey: CryptoKey,
): Promise<ArrayBuffer> {
  return requireWebCrypto().subtle.wrapKey("raw", masterKey, wrappingKey, {
    name: "AES-KW",
  });
}

export async function unwrapMasterKey(
  wrapped: ArrayBuffer,
  wrappingKey: CryptoKey,
): Promise<CryptoKey> {
  try {
    return await requireWebCrypto().subtle.unwrapKey(
      "raw",
      wrapped,
      wrappingKey,
      { name: "AES-KW" },
      { name: "AES-GCM", length: 256 },
      true,
      ["encrypt", "decrypt"],
    );
  } catch {
    throw new Error("The passphrase or recovery phrase is incorrect.");
  }
}

export async function encryptBytes(
  plaintext: Uint8Array,
  key: CryptoKey,
): Promise<Ciphertext> {
  const crypto = requireWebCrypto();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: copyToArrayBuffer(iv) },
    key,
    copyToArrayBuffer(plaintext),
  );
  return { iv: Array.from(iv), data };
}

export async function decryptBytes(
  ciphertext: Ciphertext,
  key: CryptoKey,
): Promise<Uint8Array> {
  try {
    const data = await requireWebCrypto().subtle.decrypt(
      {
        name: "AES-GCM",
        iv: copyToArrayBuffer(new Uint8Array(ciphertext.iv)),
      },
      key,
      ciphertext.data,
    );
    return new Uint8Array(data);
  } catch {
    throw new Error(
      "The passphrase is incorrect or the encrypted data is damaged.",
    );
  }
}

export async function encryptJson(
  value: unknown,
  key: CryptoKey,
): Promise<Ciphertext> {
  const json = JSON.stringify(value, (_name, entry: unknown) =>
    typeof entry === "bigint" ? { __pearlyBigInt: entry.toString() } : entry,
  );
  if (json === undefined) {
    throw new Error("This data cannot be saved.");
  }
  return encryptBytes(encoder.encode(json), key);
}

export async function decryptJson<T>(
  ciphertext: Ciphertext,
  key: CryptoKey,
): Promise<T> {
  const plaintext = await decryptBytes(ciphertext, key);
  try {
    return JSON.parse(decoder.decode(plaintext), (_name, entry: unknown) => {
      if (
        entry !== null &&
        typeof entry === "object" &&
        "__pearlyBigInt" in entry &&
        typeof entry.__pearlyBigInt === "string"
      ) {
        return BigInt(entry.__pearlyBigInt);
      }
      return entry;
    }) as T;
  } catch {
    throw new Error("The encrypted data is not valid Pearly data.");
  }
}
