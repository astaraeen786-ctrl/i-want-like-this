import type { Ciphertext } from "./crypto";

const DATABASE_NAME = "pearly-local-vault";
const DATABASE_VERSION = 1;
const METADATA_STORE = "metadata";
const RECORD_STORE = "records";

export type RecordKind =
  | "invoice"
  | "invoice-file"
  | "contact"
  | "settings"
  | "conversation"
  | "assistant-memory";

export interface EncryptedRecord {
  id: string;
  kind: RecordKind;
  ciphertext: Ciphertext;
}

export interface VaultMetadata {
  id: "vault";
  version: 1;
  salt: number[];
  check: Ciphertext;
  passphraseSalt?: number[];
  passphraseWrapper?: number[];
  recoverySalt?: number[];
  recoveryWrapper?: number[];
  recoveryCheck?: Ciphertext;
  recoveryPhrase?: Ciphertext;
}

let databasePromise: Promise<IDBDatabase> | undefined;

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(
      new Error("IndexedDB is unavailable in this browser."),
    );
  }
  if (databasePromise) return databasePromise;

  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(METADATA_STORE)) {
        database.createObjectStore(METADATA_STORE, { keyPath: "id" });
      }
      if (!database.objectStoreNames.contains(RECORD_STORE)) {
        database.createObjectStore(RECORD_STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => {
        database.close();
        databasePromise = undefined;
      };
      resolve(database);
    };
    request.onerror = () => {
      databasePromise = undefined;
      reject(request.error ?? new Error("Could not open local storage."));
    };
    request.onblocked = () => {
      databasePromise = undefined;
      reject(new Error("Close other Pearly tabs to upgrade local storage."));
    };
  });
  return databasePromise;
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("Local storage request failed."));
  });
}

function transactionComplete(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () =>
      reject(
        transaction.error ?? new Error("Local storage transaction aborted."),
      );
    transaction.onerror = () =>
      reject(
        transaction.error ?? new Error("Local storage transaction failed."),
      );
  });
}

export async function getVaultMetadata(): Promise<VaultMetadata | null> {
  const database = await openDatabase();
  const transaction = database.transaction(METADATA_STORE, "readonly");
  const complete = transactionComplete(transaction);
  const metadata = await requestResult<VaultMetadata | undefined>(
    transaction.objectStore(METADATA_STORE).get("vault"),
  );
  await complete;
  return metadata ?? null;
}

export async function putVaultMetadata(metadata: VaultMetadata): Promise<void> {
  const database = await openDatabase();
  const transaction = database.transaction(METADATA_STORE, "readwrite");
  const complete = transactionComplete(transaction);
  transaction.objectStore(METADATA_STORE).put(metadata);
  await complete;
}

export async function listEncryptedRecords(
  kind?: RecordKind,
): Promise<EncryptedRecord[]> {
  const database = await openDatabase();
  const transaction = database.transaction(RECORD_STORE, "readonly");
  const complete = transactionComplete(transaction);
  const records = await requestResult<EncryptedRecord[]>(
    transaction.objectStore(RECORD_STORE).getAll(),
  );
  await complete;
  return kind ? records.filter((record) => record.kind === kind) : records;
}

export async function putEncryptedRecord(
  record: EncryptedRecord,
): Promise<void> {
  await putEncryptedRecords([record]);
}

export async function putEncryptedRecords(
  records: EncryptedRecord[],
): Promise<void> {
  if (records.length === 0) return;
  const database = await openDatabase();
  const transaction = database.transaction(RECORD_STORE, "readwrite");
  const complete = transactionComplete(transaction);
  const store = transaction.objectStore(RECORD_STORE);
  for (const record of records) store.put(record);
  await complete;
}

export async function deleteEncryptedRecord(id: string): Promise<void> {
  const database = await openDatabase();
  const transaction = database.transaction(RECORD_STORE, "readwrite");
  const complete = transactionComplete(transaction);
  transaction.objectStore(RECORD_STORE).delete(id);
  await complete;
}

export async function clearEncryptedRecords(): Promise<void> {
  const database = await openDatabase();
  const transaction = database.transaction(RECORD_STORE, "readwrite");
  const complete = transactionComplete(transaction);
  transaction.objectStore(RECORD_STORE).clear();
  await complete;
}
