/**
 * Project Media Library (archivos adjuntos de video y audio) para la línea de tiempo multiclip.
 */

let mediaSeq = 1;

export function isVideoFile(file) {
  if (!file) return false;
  if (file.type && file.type.startsWith('video/')) return true;
  return /\.(mp4|mov|webm|mkv|m4v|avi)$/i.test(file.name || '');
}

export function isAudioFile(file) {
  if (!file) return false;
  if (file.type && file.type.startsWith('audio/')) return true;
  return /\.(mp3|wav|m4a|aac|ogg|flac|opus)$/i.test(file.name || '');
}

export function isImageFile(file) {
  if (!file) return false;
  if (file.type && file.type.startsWith('image/')) return true;
  return /\.(jpe?g|png|webp)$/i.test(file.name || '');
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export async function probeMediaAsset(file, existingId = null) {
  const kind = isAudioFile(file) ? 'audio' : isImageFile(file) ? 'image' : isVideoFile(file) ? 'video' : null;
  if (!kind) {
    throw new Error(`Formato no compatible: ${file?.name || 'archivo'}`);
  }

  const id = existingId || `media_${Date.now().toString(36)}_${mediaSeq++}`;
  const url = URL.createObjectURL(file);

  if (kind === 'image') {
    const imgMeta = await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        let thumb = url;
        try {
          const w = 200;
          const h = Math.max(2, Math.round((w * (img.naturalHeight || 9)) / Math.max(1, img.naturalWidth || 16)));
          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          c.getContext('2d').drawImage(img, 0, 0, w, h);
          thumb = c.toDataURL('image/jpeg', 0.8);
        } catch {}
        resolve({ width: img.naturalWidth || 1920, height: img.naturalHeight || 1080, thumb });
      };
      img.onerror = () => resolve({ width: 1920, height: 1080, thumb: null });
      img.src = url;
    });
    return {
      id,
      kind: 'image',
      name: file.name,
      size: file.size || 0,
      type: file.type || 'image/*',
      duration: 5,
      width: imgMeta.width,
      height: imgMeta.height,
      thumbnailDataUrl: imgMeta.thumb,
      file,
      url,
      status: 'ready',
    };
  }

  if (kind === 'audio') {
    const duration = await new Promise((resolve) => {
      const audio = document.createElement('audio');
      audio.preload = 'metadata';
      audio.src = url;
      let settled = false;
      const done = (d) => {
        if (settled) return;
        settled = true;
        clearTimeout(safetyTimer);
        audio.removeAttribute('src');
        resolve(Number.isFinite(d) && d > 0 ? d : 5);
      };
      const safetyTimer = setTimeout(() => done(5), 5000);
      audio.addEventListener('loadedmetadata', () => done(audio.duration), { once: true });
      audio.addEventListener('error', () => done(5), { once: true });
    });
    return {
      id,
      kind: 'audio',
      name: file.name,
      size: file.size || 0,
      type: file.type || 'audio/*',
      duration,
      width: 0,
      height: 0,
      thumbnailDataUrl: null,
      file,
      url,
      status: 'ready',
    };
  }

  const meta = await new Promise((resolve) => {
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.src = url;
    let settled = false;
    const captureFrame = () => {
      let thumb = null;
      try {
        const w = 200;
        const h = Math.max(2, Math.round((w * (v.videoHeight || 9)) / Math.max(1, v.videoWidth || 16)));
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        c.getContext('2d').drawImage(v, 0, 0, w, h);
        thumb = c.toDataURL('image/jpeg', 0.78);
      } catch {
        thumb = null;
      }
      return thumb;
    };
    const finish = (info) => {
      if (settled) return;
      settled = true;
      clearTimeout(loadSafetyTimer);
      v.removeAttribute('src');
      v.load();
      resolve(info);
    };
    const loadSafetyTimer = setTimeout(
      () => finish({ duration: 5, width: 0, height: 0, thumbnailDataUrl: null }),
      5000
    );
    v.addEventListener(
      'loadeddata',
      () => {
        const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 5;
        const targetT = Math.min(0.45, Math.max(0.06, dur * 0.08));
        const fallbackTimer = setTimeout(() => {
          finish({
            duration: dur,
            width: v.videoWidth || 0,
            height: v.videoHeight || 0,
            thumbnailDataUrl: captureFrame(),
          });
        }, 650);
        v.addEventListener(
          'seeked',
          () => {
            clearTimeout(fallbackTimer);
            finish({
              duration: dur,
              width: v.videoWidth || 0,
              height: v.videoHeight || 0,
              thumbnailDataUrl: captureFrame(),
            });
          },
          { once: true }
        );
        try {
          v.currentTime = targetT;
        } catch {
          clearTimeout(fallbackTimer);
          finish({
            duration: dur,
            width: v.videoWidth || 0,
            height: v.videoHeight || 0,
            thumbnailDataUrl: captureFrame(),
          });
        }
      },
      { once: true }
    );
    v.addEventListener(
      'error',
      () => finish({ duration: 5, width: 0, height: 0, thumbnailDataUrl: null }),
      { once: true }
    );
  });

  return {
    id,
    kind: 'video',
    name: file.name,
    size: file.size || 0,
    type: file.type || 'video/*',
    duration: meta.duration,
    width: meta.width,
    height: meta.height,
    thumbnailDataUrl: meta.thumbnailDataUrl,
    file,
    url,
    status: 'ready',
  };
}

export function serializeMediaAssets(assets) {
  return (assets || []).map((a) => ({
    id: a.id,
    kind: a.kind,
    name: a.name,
    size: a.size || 0,
    type: a.type || '',
    duration: a.duration || 0,
    width: a.width || 0,
    height: a.height || 0,
    thumbnailDataUrl: a.thumbnailDataUrl || null,
  }));
}

export function createMissingMediaAsset(meta) {
  return {
    id: meta.id,
    kind: meta.kind === 'audio' ? 'audio' : 'video',
    name: meta.name || 'Archivo adjunto',
    size: meta.size || 0,
    type: meta.type || '',
    duration: meta.duration || 5,
    width: meta.width || 0,
    height: meta.height || 0,
    thumbnailDataUrl: meta.thumbnailDataUrl || null,
    file: null,
    url: '',
    status: 'missing',
  };
}
