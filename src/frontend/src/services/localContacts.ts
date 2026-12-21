import type { ContactProfile } from "@/types";
import { getVaultKey } from "./auth";
import { decryptJson, encryptJson } from "./crypto";
import { listEncryptedRecords, putEncryptedRecord } from "./db";

const CONTACT_RECORD_ID = "contact";

export async function getLocalContact(): Promise<ContactProfile | null> {
  const record = (await listEncryptedRecords("contact")).find(
    (item) => item.id === CONTACT_RECORD_ID,
  );
  return record
    ? decryptJson<ContactProfile>(record.ciphertext, getVaultKey())
    : null;
}

export async function saveLocalContact(
  phone: string,
  email: string,
): Promise<ContactProfile> {
  const contact: ContactProfile = {
    phone,
    email,
    updatedAt: Date.now(),
  };
  await putEncryptedRecord({
    id: CONTACT_RECORD_ID,
    kind: "contact",
    ciphertext: await encryptJson(contact, getVaultKey()),
  });
  return contact;
}
