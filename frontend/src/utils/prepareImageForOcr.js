// Downscales a photo to a max dimension and re-encodes as JPEG so an OCR
// request stays small. Accepts { file?, dataUrl? } (CameraModal output) or a File.
const MAX_DIMENSION = 2048;
const JPEG_QUALITY = 0.85;

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export async function prepareImageForOcr(photo) {
  const file = photo instanceof Blob ? photo : photo?.file;
  const dataUrl = photo instanceof Blob ? null : photo?.dataUrl;
  if (!file && !dataUrl) throw new Error("The photo could not be read.");

  let image;
  try {
    image = await createImageBitmap(file ?? await (await fetch(dataUrl)).blob());
  } catch {
    // e.g. HEIC the browser cannot decode: send the original instead.
    return dataUrl ?? blobToDataUrl(file);
  }

  const scale = Math.min(1, MAX_DIMENSION / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();

  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error("The photo could not be compressed."))), "image/jpeg", JPEG_QUALITY);
  });
  return blobToDataUrl(blob);
}
