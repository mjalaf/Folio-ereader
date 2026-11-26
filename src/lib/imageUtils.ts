const MAX_COVER_WIDTH = 360;
const MAX_COVER_HEIGHT = 540;

export function readBlobAsDataUrl(blob: Blob): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(typeof reader.result === 'string' ? reader.result : null);
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}

export async function resizeCoverBlobToDataUrl(
  blob: Blob,
  maxWidth = MAX_COVER_WIDTH,
  maxHeight = MAX_COVER_HEIGHT,
): Promise<string | null> {
  if (blob.type === 'image/svg+xml') {
    return await readBlobAsDataUrl(blob);
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      const timeoutId = window.setTimeout(() => {
        reject(new Error('Tiempo de espera agotado al decodificar la portada'));
      }, 1500);
      image.onload = () => {
        window.clearTimeout(timeoutId);
        resolve(image);
      };
      image.onerror = () => {
        window.clearTimeout(timeoutId);
        reject(new Error('No se pudo cargar la imagen de portada'));
      };
      image.src = objectUrl;
    });

    const sourceWidth = img.naturalWidth || img.width || maxWidth;
    const sourceHeight = img.naturalHeight || img.height || maxHeight;
    const scale = Math.min(1, maxWidth / sourceWidth, maxHeight / sourceHeight);
    const targetWidth = Math.max(1, Math.round(sourceWidth * scale));
    const targetHeight = Math.max(1, Math.round(sourceHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return await readBlobAsDataUrl(blob);
    }

    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    return dataUrl && dataUrl.startsWith('data:image/')
      ? dataUrl
      : await readBlobAsDataUrl(blob);
  } catch {
    return await readBlobAsDataUrl(blob);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
