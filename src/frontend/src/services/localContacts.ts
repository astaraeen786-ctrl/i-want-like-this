import type { ContactProfile } from "@/types";
import { getAssistantMemory, saveAssistantMemory } from "./assistantMemory";
import { getVaultKey } from "./auth";
import { decryptJson, encryptJson } from "./crypto";
import { listEncryptedRecords, putEncryptedRecord } from "./db";

const CONTACT_RECORD_ID = "contact";

export async function getLocalContact(): Promise<ContactProfile | null> {
  const record = (await listEncryptedRecords("contact")).find(
    (item) => item.id === CONTACT_RECORD_ID,
  );
  if (!record) return null;
  const saved = await decryptJson<Partial<ContactProfile>>(
    record.ciphertext,
    getVaultKey(),
  );
  return {
    name: typeof saved.name === "string" ? saved.name : "",
    phone: typeof saved.phone === "string" ? saved.phone : "",
    email: typeof saved.email === "string" ? saved.email : "",
    paymentQrDataUrl:
      typeof saved.paymentQrDataUrl === "string" ? saved.paymentQrDataUrl : "",
    updatedAt: saved.updatedAt ?? Date.now(),
  };
}

export async function saveLocalContact(
  phone: string,
  email: string,
  paymentQrDataUrl: string,
  name = "",
): Promise<ContactProfile> {
  const contact: ContactProfile = {
    name: name.trim(),
    phone,
    email,
    paymentQrDataUrl,
    updatedAt: Date.now(),
  };
  await putEncryptedRecord({
    id: CONTACT_RECORD_ID,
    kind: "contact",
    ciphertext: await encryptJson(contact, getVaultKey()),
  });
  const memory = await getAssistantMemory();
  await saveAssistantMemory({ ...memory, preferredName: contact.name });
  return contact;
}
