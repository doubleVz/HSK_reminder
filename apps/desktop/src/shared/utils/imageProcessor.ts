export const STANDARD_IMAGE_WIDTH = 400;
export const STANDARD_IMAGE_HEIGHT = 300;
const STANDARD_IMAGE_QUALITY = 0.85;

export interface ProcessedImageResult {
  dataUrl: string;
  width: number;
  height: number;
}

export function normalizeImageStem(filenameOrKey: string): string {
  return filenameOrKey
    .replace(/^.*[\\/]/, '')
    .replace(/\.[^.]+$/, '')
    .normalize('NFC')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, ' ');
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error('Không thể đọc dữ liệu ảnh. Vui lòng chọn ảnh PNG, JPG hoặc WebP hợp lệ.'));
    img.src = src;
  });
}

/**
 * Standardizes any uploaded/imported image through a unified center-crop + resize filter
 * (400x300 px, 4:3 aspect ratio, subtle tone balance, WebP/JPEG compression) so every
 * card image looks visually uniform across Windows and future Mobile devices.
 */
export async function processAndResizeVocabImage(
  source: File | Blob | string,
): Promise<ProcessedImageResult> {
  let objectUrl: string | null = null;
  let imageSrc: string;

  if (typeof source === 'string') {
    imageSrc = source.trim();
    if (!imageSrc) {
      throw new Error('Đường dẫn hoặc dữ liệu ảnh đang trống.');
    }
  } else {
    objectUrl = URL.createObjectURL(source);
    imageSrc = objectUrl;
  }

  try {
    const img = await loadImageElement(imageSrc);
    const srcWidth = img.naturalWidth || img.width;
    const srcHeight = img.naturalHeight || img.height;

    if (srcWidth <= 0 || srcHeight <= 0) {
      throw new Error('Kích thước ảnh không hợp lệ.');
    }

    const canvas = document.createElement('canvas');
    canvas.width = STANDARD_IMAGE_WIDTH;
    canvas.height = STANDARD_IMAGE_HEIGHT;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Trình duyệt không hỗ trợ xử lý ảnh 2D Canvas.');
    }

    // Fill clean light background before drawing so transparent PNGs stay consistent.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, STANDARD_IMAGE_WIDTH, STANDARD_IMAGE_HEIGHT);

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if ('filter' in ctx) {
      ctx.filter = 'contrast(1.03) saturate(1.04)';
    }

    const targetRatio = STANDARD_IMAGE_WIDTH / STANDARD_IMAGE_HEIGHT;
    const srcRatio = srcWidth / srcHeight;

    let sx = 0;
    let sy = 0;
    let sw = srcWidth;
    let sh = srcHeight;

    if (srcRatio > targetRatio) {
      sw = Math.max(1, Math.round(srcHeight * targetRatio));
      sx = Math.max(0, Math.round((srcWidth - sw) / 2));
    } else if (srcRatio < targetRatio) {
      sh = Math.max(1, Math.round(srcWidth / targetRatio));
      sy = Math.max(0, Math.round((srcHeight - sh) / 2));
    }

    ctx.drawImage(
      img,
      sx,
      sy,
      sw,
      sh,
      0,
      0,
      STANDARD_IMAGE_WIDTH,
      STANDARD_IMAGE_HEIGHT,
    );

    let dataUrl = canvas.toDataURL('image/webp', STANDARD_IMAGE_QUALITY);
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = canvas.toDataURL('image/jpeg', STANDARD_IMAGE_QUALITY);
    }

    return {
      dataUrl,
      width: STANDARD_IMAGE_WIDTH,
      height: STANDARD_IMAGE_HEIGHT,
    };
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}
