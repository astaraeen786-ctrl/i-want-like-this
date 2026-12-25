import { getVaultKey } from "./auth";
import {
  type Ciphertext,
  decryptBytes,
  decryptJson,
  deriveVaultKey,
  encryptBytes,
  encryptJson,
} from "./crypto";
import { copyToArrayBuffer } from "./crypto";
import {
  type EncryptedRecord,
  type RecordKind,
  type VaultMetadata,
  getVaultMetadata,
  listEncryptedRecords,
  putEncryptedRecords,
} from "./db";

const BACKUP_FORMAT = "pearly-encrypted-backup";
const BACKUP_VERSION = 1;
const MAX_BACKUP_BYTES = 100 * 1024 * 1024;
const ALLOWED_KINDS = new Set<RecordKind>([
  "invoice",
  "invoice-file",
  "contact",
  "settings",
  "conversation",
  "assistant-memory",
]);

interface SerializedCiphertext {
  iv: number[];
  data: string;
}

interface SerializedBackup {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  metadata: Omit<VaultMetadata, "check"> & {
    check: SerializedCiphertext;
  };
  records: Array<
    Omit<EncryptedRecord, "ciphertext"> & {
      ciphertext: SerializedCiphertext;
    }
  >;
}

interface EncryptedBackupEnvelope {
  format: "pearly-encrypted-backup";
  version: 2;
  exportedAt: string;
  salt: number[];
  iv: number[];
  data: string;
  sha256: string;
}

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(
      ...bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length)),
    );
  }
  return btoa(binary);
}

function fromBase64(value: string): ArrayBuffer {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes.buffer;
}

function serializeCiphertext(ciphertext: Ciphertext): SerializedCiphertext {
  return { iv: ciphertext.iv, data: toBase64(ciphertext.data) };
}

function parseCiphertext(value: unknown): Ciphertext {
  if (
    value === null ||
    typeof value !== "object" ||
    !("iv" in value) ||
    !Array.isArray(value.iv) ||
    value.iv.length !== 12 ||
    !value.iv.every(
      (byte) => Number.isInteger(byte) && byte >= 0 && byte <= 255,
    ) ||
    !("data" in value) ||
    typeof value.data !== "string"
  ) {
    throw new Error("This backup contains invalid encrypted data.");
  }
  try {
    return { iv: value.iv, data: fromBase64(value.data) };
  } catch {
    throw new Error("This backup contains invalid encrypted data.");
  }
}

export async function createEncryptedBackup(
  backupPassphrase: string,
): Promise<Blob> {
  if (backupPassphrase.length < 8) {
    throw new Error("Use a backup passphrase with at least 8 characters.");
  }
  const [metadata, records] = await Promise.all([
    getVaultMetadata(),
    listEncryptedRecords(),
  ]);
  if (!metadata) throw new Error("No local vault is set up in this browser.");
  const backup: SerializedBackup = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    metadata: {
      ...metadata,
      check: serializeCiphertext(metadata.check),
    },
    records: records.map((record) => ({
      ...record,
      ciphertext: serializeCiphertext(record.ciphertext),
    })),
  };
  const plaintext = new TextEncoder().encode(JSON.stringify(backup));
  const salt = (await import("./crypto")).createSalt();
  const key = await deriveVaultKey(backupPassphrase, salt);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: copyToArrayBuffer(iv) },
    key,
    copyToArrayBuffer(plaintext),
  );
  const checksum = await crypto.subtle.digest(
    "SHA-256",
    copyToArrayBuffer(plaintext),
  );
  const envelope: EncryptedBackupEnvelope = {
    format: BACKUP_FORMAT,
    version: 2,
    exportedAt: backup.exportedAt,
    salt: Array.from(salt),
    iv: Array.from(iv),
    data: toBase64(encrypted),
    sha256: Array.from(new Uint8Array(checksum))
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join(""),
  };
  return new Blob([JSON.stringify(envelope)], {
    type: "application/vnd.pearly.backup",
  });
}

function isRecordKind(value: unknown): value is RecordKind {
  return typeof value === "string" && ALLOWED_KINDS.has(value as RecordKind);
}

export async function importEncryptedBackup(
  file: File,
  backupPassphrase: string,
): Promise<{ added: number; skipped: number }> {
  if (
    !file.name.toLowerCase().endsWith(".pearly") &&
    !file.name.toLowerCase().endsWith(".json")
  ) {
    throw new Error("Choose a Pearly .pearly backup file.");
  }
  if (file.size > MAX_BACKUP_BYTES) {
    throw new Error("This backup is larger than Pearly can import.");
  }
  let input: unknown;
  try {
    input = JSON.parse(await file.text());
  } catch {
    throw new Error("This file is not a valid Pearly backup.");
  }
  if (
    input !== null &&
    typeof input === "object" &&
    "format" in input &&
    input.format === BACKUP_FORMAT &&
    "version" in input &&
    input.version === 2 &&
    "salt" in input &&
    "iv" in input &&
    "data" in input &&
    "sha256" in input &&
    typeof input.salt === "object" &&
    Array.isArray(input.salt) &&
    typeof input.iv === "object" &&
    Array.isArray(input.iv) &&
    typeof input.data === "string" &&
    typeof input.sha256 === "string"
  ) {
    const salt = new Uint8Array(input.salt);
    const iv = new Uint8Array(input.iv);
    if (salt.length !== 16 || iv.length !== 12) {
      throw new Error("This backup has invalid encryption metadata.");
    }
    const key = await deriveVaultKey(backupPassphrase, salt);
    let plaintext: ArrayBuffer;
    try {
      plaintext = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: copyToArrayBuffer(iv) },
        key,
        fromBase64(input.data),
      );
    } catch {
      throw new Error("That backup passphrase is incorrect or damaged.");
    }
    const checksum = await crypto.subtle.digest("SHA-256", plaintext);
    const sha256 = Array.from(new Uint8Array(checksum))
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
    if (sha256 !== input.sha256.toLocaleLowerCase()) {
      throw new Error("This backup failed its integrity checksum.");
    }
    try {
      input = JSON.parse(new TextDecoder().decode(plaintext));
    } catch {
      throw new Error("This backup failed its integrity checksum.");
    }
  }
  if (
    input === null ||
    typeof input !== "object" ||
    !("format" in input) ||
    input.format !== BACKUP_FORMAT ||
    !("version" in input) ||
    input.version !== BACKUP_VERSION ||
    !("metadata" in input) ||
    !("records" in input) ||
    !Array.isArray(input.records)
  ) {
    throw new Error("This file is not a supported Pearly backup.");
  }

  const rawMetadata = input.metadata;
  if (
    rawMetadata === null ||
    typeof rawMetadata !== "object" ||
    !("version" in rawMetadata) ||
    rawMetadata.version !== 1 ||
    !("salt" in rawMetadata) ||
    !("check" in rawMetadata) ||
    !Array.isArray(rawMetadata.salt) ||
    !rawMetadata.salt.every(
      (byte) => Number.isInteger(byte) && byte >= 0 && byte <= 255,
    )
  ) {
    throw new Error("This backup has invalid vault metadata.");
  }
  const salt = new Uint8Array(rawMetadata.salt);
  if (salt.length !== 16) {
    throw new Error("This backup has invalid vault metadata.");
  }
  const backupKey = await deriveVaultKey(backupPassphrase, salt);
  const backupMetadata: VaultMetadata = {
    id: "vault",
    version: 1,
    salt: Array.from(salt),
    check: parseCiphertext(rawMetadata.check),
  };
  let check: string;
  try {
    check = await decryptJson<string>(backupMetadata.check, backupKey);
  } catch {
    throw new Error(
      "That backup passphrase is incorrect or the backup is damaged.",
    );
  }
  if (check !== "pearly-local-vault-v1") {
    throw new Error("That backup passphrase is incorrect.");
  }

  const currentKey = getVaultKey();
  const currentIds = new Set(
    (await listEncryptedRecords()).map((record) => record.id),
  );
  const seenIds = new Set<string>();
  const imported: EncryptedRecord[] = [];
  let skipped = 0;
  for (const rawRecord of input.records) {
    if (
      rawRecord === null ||
      typeof rawRecord !== "object" ||
      !("id" in rawRecord) ||
      typeof rawRecord.id !== "string" ||
      rawRecord.id.trim() === "" ||
      !("kind" in rawRecord) ||
      !isRecordKind(rawRecord.kind) ||
      !("ciphertext" in rawRecord)
    ) {
      throw new Error("This backup contains an invalid record.");
    }
    if (seenIds.has(rawRecord.id)) {
      throw new Error("This backup contains duplicate records.");
    }
    seenIds.add(rawRecord.id);
    const sourceCiphertext = parseCiphertext(rawRecord.ciphertext);
    let ciphertext: Ciphertext;
    if (rawRecord.kind === "invoice-file") {
      const plaintext = await decryptBytes(sourceCiphertext, backupKey);
      if (currentIds.has(rawRecord.id)) {
        skipped += 1;
        continue;
      }
      ciphertext = await encryptBytes(plaintext, currentKey);
    } else {
      const plaintext = await decryptJson<unknown>(sourceCiphertext, backupKey);
      if (currentIds.has(rawRecord.id)) {
        skipped += 1;
        continue;
      }
      ciphertext = await encryptJson(plaintext, currentKey);
    }
    imported.push({
      id: rawRecord.id,
      kind: rawRecord.kind,
      ciphertext,
    });
    currentIds.add(rawRecord.id);
  }
  await putEncryptedRecords(imported);
  return { added: imported.length, skipped };
}
