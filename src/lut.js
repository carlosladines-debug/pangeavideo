/**
 * Parser for standard Adobe / DaVinci Resolve 3D .cube LUT files.
 * Returns { title, size, data: Uint8Array } ready to upload as a WebGL2 TEXTURE_3D.
 */
export function parseCubeLut(text, fallbackName = 'LUT personalizada') {
  if (typeof text !== 'string' || !text.trim()) {
    throw new Error('El archivo .cube está vacío');
  }

  const lines = text.split(/\r?\n/);
  let size = 0;
  let title = fallbackName.replace(/\.cube$/i, '');
  let domainMin = [0, 0, 0];
  let domainMax = [1, 1, 1];
  const values = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    if (line.startsWith('TITLE')) {
      const match = line.match(/TITLE\s+"?([^"]+)"?/i);
      if (match && match[1]) title = match[1].trim();
      continue;
    }

    if (line.startsWith('LUT_3D_SIZE')) {
      const parts = line.split(/\s+/);
      size = parseInt(parts[1], 10);
      continue;
    }

    if (line.startsWith('LUT_1D_SIZE')) {
      throw new Error('Solo se admiten LUTs 3D (.cube con LUT_3D_SIZE)');
    }

    if (line.startsWith('DOMAIN_MIN')) {
      const parts = line.split(/\s+/).slice(1).map(Number);
      if (parts.length === 3 && parts.every(Number.isFinite)) domainMin = parts;
      continue;
    }

    if (line.startsWith('DOMAIN_MAX')) {
      const parts = line.split(/\s+/).slice(1).map(Number);
      if (parts.length === 3 && parts.every(Number.isFinite)) domainMax = parts;
      continue;
    }

    const parts = line.split(/\s+/);
    if (parts.length >= 3) {
      const r = Number(parts[0]);
      const g = Number(parts[1]);
      const b = Number(parts[2]);
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
        values.push(r, g, b);
      }
    }
  }

  if (!size || size < 2 || size > 65) {
    throw new Error('LUT_3D_SIZE inválido o ausente en el archivo .cube');
  }

  const expected = size * size * size * 3;
  if (values.length < expected) {
    throw new Error(`Datos insuficientes en .cube (esperados ${size ** 3} puntos, encontrados ${Math.floor(values.length / 3)})`);
  }

  // Pack as RGBA8 for guaranteed linear filtering in WebGL2 across all GPUs (Apple/Metal, ANGLE, OpenGL)
  const data = new Uint8Array(size * size * size * 4);
  for (let i = 0, o = 0; i < expected; i += 3, o += 4) {
    data[o] = Math.max(0, Math.min(255, Math.round(values[i] * 255)));
    data[o + 1] = Math.max(0, Math.min(255, Math.round(values[i + 1] * 255)));
    data[o + 2] = Math.max(0, Math.min(255, Math.round(values[i + 2] * 255)));
    data[o + 3] = 255;
  }

  return { title, size, domainMin, domainMax, data };
}
