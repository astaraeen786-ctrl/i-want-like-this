export type ShareResult = "shared" | "copied" | "cancelled";

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

function isNotAllowedError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "NotAllowedError";
}

async function copyText(text: string): Promise<ShareResult> {
  if (typeof navigator.clipboard?.writeText !== "function") {
    throw new Error("Sharing is not available in this browser.");
  }
  try {
    await navigator.clipboard.writeText(text);
    return "copied";
  } catch {
    throw new Error("Could not copy the text. Please try again.");
  }
}

export async function shareText(
  title: string,
  text: string,
): Promise<ShareResult> {
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ title, text });
      return "shared";
    } catch (error) {
      if (isAbortError(error)) return "cancelled";
      if (isNotAllowedError(error)) return copyText(text);
      throw new Error("Could not open the share sheet. Please try again.");
    }
  }
  return copyText(text);
}

export async function shareFile(file: File): Promise<ShareResult | null> {
  if (
    typeof navigator.share !== "function" ||
    typeof navigator.canShare !== "function" ||
    !navigator.canShare({ files: [file] })
  ) {
    return null;
  }
  try {
    await navigator.share({ files: [file], title: file.name });
    return "shared";
  } catch (error) {
    if (isAbortError(error)) return "cancelled";
    if (isNotAllowedError(error)) return null;
    throw new Error("Could not share this file. Please try again.");
  }
}
