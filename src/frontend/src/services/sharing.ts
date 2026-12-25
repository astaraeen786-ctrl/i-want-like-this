import { isValidIsoDate } from "@/lib/dates";
import type {
  ContactProfile,
  Currency,
  Invoice,
  InvoiceSharePayload,
  LineItem,
} from "@/types";
import { copyToArrayBuffer, decryptBytes, encryptBytes } from "./crypto";

const SHARE_FORMAT = "pearly-invoice-share";
const SHARE_VERSION = 1;
const MAX_SHARE_PAYLOAD = 100_000;
const MAX_SHARE_URL_LENGTH = 3500;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(
      ...bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length)),
    );
  }
  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

function base64UrlToBytes(value: string): Uint8Array {
  const base64 = value.replaceAll("-", "+").replaceAll("_", "/");
  const padded = base64.padEnd(
    base64.length + ((4 - (base64.length % 4)) % 4),
    "=",
  );
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function serialize(payload: InvoiceSharePayload): Uint8Array {
  return encoder.encode(
    JSON.stringify(payload, (_name, value: unknown) =>
      typeof value === "bigint" ? { __pearlyBigInt: value.toString() } : value,
    ),
  );
}

async function compress(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === "undefined") return null;
  const stream = new Blob([new Uint8Array(bytes)])
    .stream()
    .pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function decompress(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("This browser cannot open the compressed invoice link.");
  }
  try {
    const stream = new Blob([new Uint8Array(bytes)])
      .stream()
      .pipeThrough(new DecompressionStream("gzip"));
    const reader = stream.getReader();
    const chunks: Uint8Array[] = [];
    let totalLength = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalLength += value.byteLength;
      if (totalLength > MAX_SHARE_PAYLOAD) {
        await reader.cancel();
        throw new Error("The shared invoice is too large to open.");
      }
      chunks.push(value);
    }
    const result = new Uint8Array(totalLength);
    let offset = 0;
    for (const chunk of chunks) {
      result.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return result;
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "The shared invoice is too large to open."
    ) {
      throw error;
    }
    throw new Error("The shared invoice link is damaged.");
  }
}

function sanitizeText(value: string, maximumLength: number): string {
  const withoutMarkup = value
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ");
  return Array.from(withoutMarkup)
    .filter((character) => character.charCodeAt(0) >= 32)
    .join("")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maximumLength);
}

function validateSharePayload(value: unknown): InvoiceSharePayload {
  if (
    value === null ||
    typeof value !== "object" ||
    !("format" in value) ||
    value.format !== SHARE_FORMAT ||
    !("version" in value) ||
    value.version !== SHARE_VERSION ||
    !("vendor" in value) ||
    typeof value.vendor !== "string" ||
    !("invoiceDate" in value) ||
    typeof value.invoiceDate !== "string" ||
    (value.invoiceDate !== "" && !isValidIsoDate(value.invoiceDate)) ||
    !("items" in value) ||
    !Array.isArray(value.items)
  ) {
    throw new Error("This link does not contain a valid Pearly invoice.");
  }
  if (
    !("tax" in value) ||
    typeof value.tax !== "bigint" ||
    !("total" in value) ||
    typeof value.total !== "bigint"
  ) {
    throw new Error("This link does not contain a valid Pearly invoice.");
  }
  const discount =
    "discount" in value && typeof value.discount === "bigint"
      ? value.discount
      : 0n;
  if ("discount" in value && typeof value.discount !== "bigint") {
    throw new Error("This link does not contain a valid Pearly invoice.");
  }
  const currency =
    "currency" in value && isCurrency(value.currency) ? value.currency : "USD";
  if ("currency" in value && !isCurrency(value.currency)) {
    throw new Error("This link does not contain a valid Pearly invoice.");
  }
  const invoiceNumber =
    "invoiceNumber" in value && typeof value.invoiceNumber === "string"
      ? value.invoiceNumber
      : "Shared invoice";
  const referenceNumber =
    "referenceNumber" in value && typeof value.referenceNumber === "string"
      ? sanitizeText(value.referenceNumber, 100)
      : undefined;
  const paymentQrDataUrl =
    "paymentQrDataUrl" in value &&
    typeof value.paymentQrDataUrl === "string" &&
    value.paymentQrDataUrl.length <= 48_000 &&
    /^data:image\/(?:webp|jpeg);base64,/.test(value.paymentQrDataUrl)
      ? value.paymentQrDataUrl
      : undefined;
  const ownerWhatsApp =
    "ownerWhatsApp" in value &&
    typeof value.ownerWhatsApp === "string" &&
    value.ownerWhatsApp.length <= 40
      ? value.ownerWhatsApp
      : undefined;
  if (
    ("paymentQrDataUrl" in value &&
      value.paymentQrDataUrl !== undefined &&
      !paymentQrDataUrl) ||
    ("ownerWhatsApp" in value &&
      value.ownerWhatsApp !== undefined &&
      !ownerWhatsApp)
  ) {
    throw new Error("This link contains invalid payment details.");
  }
  if (value.items.length > 500) {
    throw new Error("This link contains too many invoice items.");
  }
  const items = value.items.map((entry): LineItem => {
    if (
      entry === null ||
      typeof entry !== "object" ||
      !("description" in entry) ||
      typeof entry.description !== "string" ||
      !("quantity" in entry) ||
      typeof entry.quantity !== "bigint" ||
      !("unitPrice" in entry) ||
      typeof entry.unitPrice !== "bigint" ||
      !("amount" in entry) ||
      typeof entry.amount !== "bigint"
    ) {
      throw new Error("This link contains an invalid invoice item.");
    }
    return {
      description: sanitizeText(entry.description, 500),
      quantity: entry.quantity,
      unitPrice: entry.unitPrice,
      amount: entry.amount,
    };
  });
  return {
    format: SHARE_FORMAT,
    version: SHARE_VERSION,
    invoiceNumber: sanitizeText(invoiceNumber, 100),
    ...(referenceNumber ? { referenceNumber } : {}),
    ...(paymentQrDataUrl ? { paymentQrDataUrl } : {}),
    ...(ownerWhatsApp ? { ownerWhatsApp } : {}),
    currency,
    vendor: sanitizeText(value.vendor, 200),
    invoiceDate: value.invoiceDate,
    items,
    tax: value.tax,
    discount,
    total: value.total,
  };
}

function isCurrency(value: unknown): value is Currency {
  return value === "NPR" || value === "INR" || value === "USD";
}

export async function createInvoiceShareLink(
  invoice: Invoice,
  contact?: ContactProfile | null,
): Promise<string> {
  const payload: InvoiceSharePayload = {
    format: SHARE_FORMAT,
    version: SHARE_VERSION,
    invoiceNumber: invoice.invoiceNumber,
    ...(invoice.referenceNumber
      ? { referenceNumber: invoice.referenceNumber }
      : {}),
    ...(contact?.paymentQrDataUrl
      ? { paymentQrDataUrl: contact.paymentQrDataUrl }
      : {}),
    ...(contact?.phone ? { ownerWhatsApp: contact.phone } : {}),
    currency: invoice.currency,
    vendor: invoice.vendor,
    invoiceDate: invoice.invoiceDate,
    items: invoice.items,
    tax: invoice.tax,
    discount: invoice.discount,
    total: invoice.total,
  };
  const createUrl = async (
    sharePayload: InvoiceSharePayload,
  ): Promise<string> => {
    const serialized = serialize(sharePayload);
    const compressed = await compress(serialized);
    const useCompression =
      compressed !== null && compressed.length < serialized.length;
    const plaintext = useCompression ? compressed : serialized;
    const rawKey = crypto.getRandomValues(new Uint8Array(32));
    const key = await crypto.subtle.importKey(
      "raw",
      copyToArrayBuffer(rawKey),
      { name: "AES-GCM" },
      false,
      ["encrypt", "decrypt"],
    );
    const encrypted = await encryptBytes(plaintext, key);
    const packed = new Uint8Array(13 + encrypted.data.byteLength);
    packed[0] = useCompression ? 1 : 0;
    packed.set(encrypted.iv, 1);
    packed.set(new Uint8Array(encrypted.data), 13);
    const encoded = bytesToBase64Url(packed);
    if (encoded.length > MAX_SHARE_PAYLOAD) {
      throw new Error("This invoice is too large to share as a link.");
    }
    const url = new URL("/view", window.location.origin);
    url.searchParams.set("data", encoded);
    url.hash = `key=${bytesToBase64Url(rawKey)}`;
    return url.toString();
  };

  let url = await createUrl(payload);
  if (url.length > MAX_SHARE_URL_LENGTH && payload.paymentQrDataUrl) {
    const { paymentQrDataUrl: _qr, ...withoutQr } = payload;
    url = await createUrl(withoutQr);
  }
  if (url.length > MAX_SHARE_URL_LENGTH) {
    throw new Error(
      "This invoice is too detailed for a safe mobile share link.",
    );
  }
  return url;
}

export async function readSharedInvoice(
  search: string,
  hash: string,
): Promise<InvoiceSharePayload> {
  const encodedPayload = new URLSearchParams(search).get("data");
  const rawKeyString = new URLSearchParams(hash.replace(/^#/, "")).get("key");
  if (!encodedPayload || !rawKeyString) {
    throw new Error("This invoice link is incomplete or damaged.");
  }
  if (encodedPayload.length > MAX_SHARE_PAYLOAD) {
    throw new Error("This invoice link is too large to open.");
  }
  const packed = base64UrlToBytes(encodedPayload);
  const rawKey = base64UrlToBytes(rawKeyString);
  if (packed.length < 29 || rawKey.length !== 32 || packed[0] > 1) {
    throw new Error("This invoice link is not valid.");
  }

  const key = await crypto.subtle.importKey(
    "raw",
    copyToArrayBuffer(rawKey),
    { name: "AES-GCM" },
    false,
    ["decrypt"],
  );
  const encryptedBytes = packed.slice(13);
  const plaintext = await decryptBytes(
    {
      iv: Array.from(packed.slice(1, 13)),
      data: copyToArrayBuffer(encryptedBytes),
    },
    key,
  );
  const content = packed[0] === 1 ? await decompress(plaintext) : plaintext;
  try {
    const value = JSON.parse(
      decoder.decode(content),
      (_name, entry: unknown) => {
        if (
          entry !== null &&
          typeof entry === "object" &&
          "__pearlyBigInt" in entry &&
          typeof entry.__pearlyBigInt === "string"
        ) {
          return BigInt(entry.__pearlyBigInt);
        }
        return entry;
      },
    ) as unknown;
    return validateSharePayload(value);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("This link")) {
      throw error;
    }
    throw new Error("This invoice link is damaged or unsupported.");
  }
}
