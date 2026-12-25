const MAX_QR_SIZE = 280;
const MAX_QR_DATA_URL_LENGTH = 48_000;

function imageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(
        new Error("This image could not be opened. Choose another QR image."),
      );
    };
    image.src = url;
  });
}

function canvasDataUrl(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number,
): string {
  return canvas.toDataURL(type, quality);
}

/** Resize and compress a payment QR before encrypting it in the local vault. */
export async function compressPaymentQr(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Choose an image file for your payment QR.");
  }
  const image = await imageFromFile(file);
  if (!image.naturalWidth || !image.naturalHeight) {
    throw new Error("This image has no readable dimensions.");
  }
  const scale = Math.min(
    1,
    MAX_QR_SIZE / image.naturalWidth,
    MAX_QR_SIZE / image.naturalHeight,
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Image compression is unavailable.");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);

  for (const type of ["image/webp", "image/jpeg"]) {
    for (const quality of [0.82, 0.68, 0.52, 0.38]) {
      const dataUrl = canvasDataUrl(canvas, type, quality);
      if (
        dataUrl.startsWith(`data:${type};base64,`) &&
        dataUrl.length <= MAX_QR_DATA_URL_LENGTH
      ) {
        return dataUrl;
      }
    }
  }
  throw new Error("This QR image is too large to include in a share link.");
}
