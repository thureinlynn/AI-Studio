import { isSupabaseConfigured, supabase } from '../supabase';

const BUCKET_NAME = 'cargo-partner-avatars';

export { isSupabaseConfigured };

export async function uploadCargoPartnerAvatar(file: File, partnerId: string): Promise<string> {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase Storage environment variables are not configured.');
  }

  const cleanPartnerId =
    partnerId
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'cargo-partner';
  const rawExt = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '');
  const fileExt = rawExt || 'png';
  const fileName = `${cleanPartnerId}-${Date.now()}-${Math.random().toString(36).substring(2, 8)}.${fileExt}`;
  const filePath = `partners/${fileName}`;

  const uploadPromise = supabase.storage
    .from(BUCKET_NAME)
    .upload(filePath, file, {
      cacheControl: '3600',
      upsert: true,
      contentType: file.type || undefined,
    });
  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error('Supabase upload timed out')), 3000)
  );
  const { error: uploadError } = await Promise.race([uploadPromise, timeoutPromise]);

  if (uploadError) {
    throw new Error(`Supabase upload failed: ${uploadError.message}`);
  }

  const { data } = supabase.storage
    .from(BUCKET_NAME)
    .getPublicUrl(filePath);

  if (!data?.publicUrl) {
    throw new Error('Failed to retrieve public URL from Supabase storage');
  }

  return data.publicUrl;
}

/**
 * Compresses an uploaded raster image (< 5 MB) into a crisp <= 512px data URL
 * small enough to persist cleanly in Firestore and server storage when
 * Supabase Storage is not configured.
 */
export async function compressImageToDataUrl(
  file: File,
  maxDimension: number = 512,
  maxDataUrlChars: number = 220_000
): Promise<string> {
  const readAsDataUrl = (): Promise<string> =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') resolve(reader.result);
        else reject(new Error('Unable to read image file.'));
      };
      reader.onerror = () => reject(new Error('Failed to read image file.'));
      reader.readAsDataURL(file);
    });

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return readAsDataUrl();
  }

  const loadImageFromSrc = (src: string): Promise<HTMLImageElement> =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () =>
        reject(new Error('Unsupported or unreadable image file. Please upload a PNG, JPG, GIF, or WebP image.'));
      el.src = src;
    });

  let img: HTMLImageElement;
  let objectUrl: string | null = null;
  let rawDataUrl: string | null = null;
  try {
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      try {
        objectUrl = URL.createObjectURL(file);
        img = await loadImageFromSrc(objectUrl);
      } catch {
        if (objectUrl) {
          try {
            URL.revokeObjectURL(objectUrl);
          } catch {}
          objectUrl = null;
        }
        rawDataUrl = await readAsDataUrl();
        img = await loadImageFromSrc(rawDataUrl);
      }
    } else {
      rawDataUrl = await readAsDataUrl();
      img = await loadImageFromSrc(rawDataUrl);
    }
  } finally {
    if (objectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {}
    }
  }

  const srcWidth = img.naturalWidth || img.width || maxDimension;
  const srcHeight = img.naturalHeight || img.height || maxDimension;
  const dimensionSteps = Array.from(
    new Set([
      maxDimension,
      Math.min(maxDimension, 384),
      Math.min(maxDimension, 256),
      Math.min(maxDimension, 192),
      Math.min(maxDimension, 128),
    ])
  ).filter((d) => d > 0);

  for (const dim of dimensionSteps) {
    const scale = Math.min(1, dim / Math.max(1, srcWidth, srcHeight));
    const targetWidth = Math.max(1, Math.round(srcWidth * scale));
    const targetHeight = Math.max(1, Math.round(srcHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      const fallbackUrl = rawDataUrl ?? (await readAsDataUrl());
      if (fallbackUrl.length <= maxDataUrlChars) return fallbackUrl;
      throw new Error('Image compression canvas is unavailable in this browser.');
    }

    ctx.clearRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    const pngUrl = canvas.toDataURL('image/png');
    if (pngUrl.length <= maxDataUrlChars) {
      return pngUrl;
    }

    for (const quality of [0.85, 0.72, 0.58, 0.45, 0.35]) {
      const webpUrl = canvas.toDataURL('image/webp', quality);
      if (webpUrl.startsWith('data:image/webp') && webpUrl.length <= maxDataUrlChars) {
        return webpUrl;
      }
      const jpegUrl = canvas.toDataURL('image/jpeg', quality);
      if (jpegUrl.length <= maxDataUrlChars) {
        return jpegUrl;
      }
    }
  }

  throw new Error('Uploaded image is still too large after compression. Please choose a simpler or smaller image.');
}
