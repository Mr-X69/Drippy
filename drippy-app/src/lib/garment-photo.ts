// Local file uploads only. Existing image URLs and backup originals are not re-encoded.
export async function prepareGarmentPhoto(file: File): Promise<string> {
  if (!file.type.startsWith("image/") || !file.size) throw new Error("Choose a valid image file.");
  if (file.size > 20 * 1024 * 1024) throw new Error("Choose a photo of 20 MiB or less.");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => { throw new Error("Cannot read this photo. Try a different image."); });
    const { naturalWidth: width, naturalHeight: height } = image;
    if (!width || !height) throw new Error("Invalid photo dimensions.");
    const scale = Math.min(1, 1200 / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Cannot process this photo. Try a smaller image.");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const encoded = canvas.toDataURL("image/jpeg", 0.85);
    if (!encoded.startsWith("data:image/jpeg;base64,")) throw new Error("Could not encode this photo.");
    return encoded;
  } finally {
    URL.revokeObjectURL(url);
  }
}
