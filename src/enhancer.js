/**
 * Motor local de mejora determinista (CPU fallback para cuando WebGL2 no está activo).
 *
 * Implementa mejora multi-escala consciente de bordes:
 * - Zonas planas de ruido leve (por debajo del umbral): suavizado suave (reducción de ruido).
 * - Bordes y micro-detalles reales: realce visible con control anti-halo para dar nitidez HD.
 */

export function enhanceImageData(data, width, height, amount) {
  if (!data || width < 3 || height < 3 || amount <= 0) return;

  const source = new Uint8ClampedArray(data);
  const amt = Math.min(1, amount / 100);
  const strength = amt * 1.65;
  const denoiseMix = amt * 0.28;
  const noiseThreshold = 5;
  const haloCap = 48;
  const stride = width * 4;

  for (let y = 1; y < height - 1; y++) {
    const rowOffset = y * stride;
    for (let x = 1; x < width - 1; x++) {
      const i = rowOffset + x * 4;
      for (let c = 0; c < 3; c++) {
        const center = source[i + c];
        const avg =
          (source[i - stride + c] +
            source[i + stride + c] +
            source[i - 4 + c] +
            source[i + 4 + c]) *
          0.25;
        const diff = center - avg;
        const absDiff = Math.abs(diff);

        let out;
        if (absDiff < noiseThreshold) {
          // Ruido de baja amplitud: suavizado leve hacia el promedio local
          out = center - diff * denoiseMix;
        } else {
          // Detalle real: realce nítido con límite anti-halo
          const excess = Math.sign(diff) * (absDiff - noiseThreshold * 0.35);
          const boost = Math.max(-haloCap, Math.min(haloCap, excess * strength));
          out = center + boost;
        }

        data[i + c] = out < 0 ? 0 : out > 255 ? 255 : Math.round(out);
      }
    }
  }
}

export const LocalEnhancer = {
  id: 'adaptive-clarity-cpu',
  label: 'Mejora adaptativa local (CPU)',
  enhance(ctx, width, height, amount) {
    if (!ctx || amount <= 0 || width < 3 || height < 3) return;
    const image = ctx.getImageData(0, 0, width, height);
    enhanceImageData(image.data, width, height, amount);
    ctx.putImageData(image, 0, 0);
  },
  getBackendInfo() {
    return {
      engine: this.id,
      neuralModelLoaded: false,
      label: this.label,
    };
  },
};
