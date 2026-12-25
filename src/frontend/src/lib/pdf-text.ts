/**
 * Browser-side PDF text extraction.
 *
 * Strategy (dependency-light, no pdfjs):
 *  1. Read the raw bytes and scan for `stream … endstream` blocks.
 *  2. Inflate FlateDecode streams with the native `DecompressionStream("deflate")`.
 *  3. Pull text out of the content-stream operators `Tj`, `TJ` and `'`.
 *
 * This handles the common case of text-based invoices (compressed or not).
 * Scanned/image-only PDFs yield no text — the invoice can still be saved for
 * manual review.
 */

const decoder = new TextDecoder("latin1");

export async function extractPdfScanImages(
  file: File,
  maximumPages = 3,
): Promise<string[]> {
  try {
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
    const data = new Uint8Array(await file.arrayBuffer());
    const document = await pdfjs.getDocument({ data }).promise;
    const images: string[] = [];
    for (
      let pageNumber = 1;
      pageNumber <= Math.min(document.numPages, maximumPages);
      pageNumber += 1
    ) {
      const page = await document.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1.5 });
      const canvas = window.document.createElement("canvas");
      const context = canvas.getContext("2d", { alpha: false });
      if (!context) continue;
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvas, canvasContext: context, viewport }).promise;
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
      for (let index = 0; index < pixels.data.length; index += 4) {
        const gray =
          pixels.data[index] * 0.299 +
          pixels.data[index + 1] * 0.587 +
          pixels.data[index + 2] * 0.114;
        const enhanced = Math.max(0, Math.min(255, (gray - 128) * 1.35 + 128));
        pixels.data[index] = enhanced;
        pixels.data[index + 1] = enhanced;
        pixels.data[index + 2] = enhanced;
      }
      context.putImageData(pixels, 0, 0);
      images.push(canvas.toDataURL("image/jpeg", 0.72));
    }
    return images;
  } catch {
    return [];
  }
}

export function sanitizePdfText(text: string): string {
  const withoutMarkup = text
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ");
  return Array.from(withoutMarkup)
    .filter((character) => {
      const code = character.charCodeAt(0);
      return (
        code >= 32 ||
        character === "\n" ||
        character === "\r" ||
        character === "\t"
      );
    })
    .join("")
    .trim();
}

/** Inflate a raw deflate stream; returns null when the browser cannot decode it. */
async function inflate(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === "undefined") return null;
  try {
    const stream = new Blob([new Uint8Array(bytes)])
      .stream()
      .pipeThrough(new DecompressionStream("deflate"));
    const buffer = await new Response(stream).arrayBuffer();
    return new Uint8Array(buffer);
  } catch {
    return null;
  }
}

/** Decode a PDF literal string body, handling escapes and octal codes. */
function decodeLiteral(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== "\\") {
      out += ch;
      continue;
    }
    const next = raw[i + 1];
    if (next === undefined) break;
    if (next === "n") out += "\n";
    else if (next === "r") out += "\r";
    else if (next === "t") out += "\t";
    else if (next === "b") out += "\b";
    else if (next === "f") out += "\f";
    else if (next === "(" || next === ")" || next === "\\") out += next;
    else if (/[0-7]/.test(next)) {
      const octal = raw.slice(i + 1, i + 4).match(/^[0-7]{1,3}/)?.[0] ?? "";
      out += String.fromCharCode(Number.parseInt(octal, 8));
      i += octal.length;
      continue;
    } else out += next;
    i += 1;
  }
  return out;
}

/** Extract text from a decoded PDF content stream. */
function extractFromContent(content: string): string {
  const parts: string[] = [];
  // `(text) Tj` and `(text) '`
  const showText = /\((?:\\.|[^\\()])*\)\s*(?:Tj|')/g;
  for (const match of content.matchAll(showText)) {
    const literal = match[0].slice(1, match[0].lastIndexOf(")"));
    parts.push(decodeLiteral(literal));
  }
  // `[(a) -20 (b)] TJ`
  const showArray = /\[((?:\\.|[^\]])*)\]\s*TJ/g;
  for (const match of content.matchAll(showArray)) {
    const inner = match[1];
    const pieces: string[] = [];
    for (const piece of inner.matchAll(/\((?:\\.|[^\\()])*\)/g)) {
      pieces.push(decodeLiteral(piece[0].slice(1, -1)));
    }
    parts.push(pieces.join(""));
  }
  return parts.join("\n");
}

/** Find every `stream … endstream` payload in the raw PDF bytes. */
function findStreams(bytes: Uint8Array): Uint8Array[] {
  const text = decoder.decode(bytes);
  const streams: Uint8Array[] = [];
  const marker = /stream\r?\n/g;
  let match = marker.exec(text);
  while (match !== null) {
    const start = match.index + match[0].length;
    const end = text.indexOf("endstream", start);
    if (end === -1) break;
    streams.push(bytes.subarray(start, end));
    marker.lastIndex = end + "endstream".length;
    match = marker.exec(text);
  }
  return streams;
}

/**
 * Extract plain text from a PDF file. Returns an empty string when the PDF has
 * no extractable text (e.g. a scan) so the invoice can still be saved for
 * manual review.
 */
export async function extractPdfText(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const chunks: string[] = [];

  for (const stream of findStreams(bytes)) {
    // Try the raw stream first (uncompressed content), then inflate it.
    const raw = decoder.decode(stream);
    const rawText = extractFromContent(raw);
    if (rawText.trim()) {
      chunks.push(rawText);
      continue;
    }
    const inflated = await inflate(stream);
    if (inflated) {
      const inflatedText = extractFromContent(decoder.decode(inflated));
      if (inflatedText.trim()) chunks.push(inflatedText);
    }
  }

  return sanitizePdfText(
    chunks
      .join("\n")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim(),
  );
}
