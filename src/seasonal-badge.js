/**
 * Seasonal pixel-art indicator (only active during specific celebration windows)
 * and membership remaining-time formatting helpers.
 */

export function getActiveSeason(date = new Date()) {
  const m = date.getMonth() + 1; // 1..12
  const d = date.getDate(); // 1..31

  if (m === 12 && d >= 1 && d <= 26) return 'christmas';
  if ((m === 12 && d >= 27) || (m === 1 && d <= 3)) return 'newyear';
  if (m === 2 && d >= 10 && d <= 15) return 'valentine';
  if (m === 3 && d === 8) return 'womensday';
  if (m === 4 && d === 22) return 'earthday';
  if (m === 5 && d === 1) return 'laborday';
  if (m === 6 && d === 21) return 'musicday';
  if ((m === 10 && d >= 24) || (m === 11 && d <= 2)) return 'halloween';
  return null;
}

export function getSeasonGreetings(season, date = new Date()) {
  if (!season) return [];
  if (season === 'christmas') return ['Ho ho ho!', 'Feliz Navidad'];
  if (season === 'newyear') {
    const targetYear = date.getMonth() + 1 === 12 ? date.getFullYear() + 1 : date.getFullYear();
    return [`¡Feliz ${targetYear}!`, 'Próspero año'];
  }
  if (season === 'valentine') return ['Feliz San Valentín'];
  if (season === 'womensday') return ['Día de la Mujer'];
  if (season === 'earthday') return ['Día de la Tierra'];
  if (season === 'laborday') return ['Feliz 1 de Mayo'];
  if (season === 'musicday') return ['Día de la Música'];
  if (season === 'halloween') return ['¡Feliz Halloween!', 'Truco o trato'];
  return [];
}

export function formatRemainingMembership(currentPeriodEnd, nowMs = Date.now()) {
  if (!currentPeriodEnd) return null;
  const endMs = new Date(currentPeriodEnd).getTime();
  if (!Number.isFinite(endMs)) return null;

  const diffMs = Math.max(0, endMs - nowMs);
  const daysLeft = Math.ceil(diffMs / 86_400_000);
  const isExpiringSoon = daysLeft <= 3;

  let label;
  if (diffMs === 0) {
    label = 'Vence hoy';
  } else if (daysLeft === 1) {
    label = '1 día';
  } else if (daysLeft < 30) {
    label = `${daysLeft}d`;
  } else {
    const months = Math.floor(daysLeft / 30);
    const remDays = daysLeft % 30;
    label = remDays > 0 ? `${months}m ${remDays}d` : `${months}m`;
  }

  return { daysLeft, label, isExpiringSoon, endMs };
}

function px(ctx, x, y, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, 1, 1);
}

/**
 * Draws a crisp 16x16 pixel-art frame for the active celebration.
 */
export function renderSeasonalPixelFrame(ctx, season, tick = 0) {
  if (!ctx || !season) return;
  ctx.clearRect(0, 0, 16, 16);

  if (season === 'christmas') {
    // Trunk
    for (let y = 12; y <= 14; y++) {
      px(ctx, 7, y, '#8b4513');
      px(ctx, 8, y, '#8b4513');
    }
    // Tree silhouette
    const rows = [
      [7, 8],
      [6, 9],
      [5, 10],
      [6, 9],
      [4, 11],
      [3, 12],
      [5, 10],
      [3, 12],
      [2, 13],
    ];
    rows.forEach(([x0, x1], idx) => {
      const y = 3 + idx;
      for (let x = x0; x <= x1; x++) {
        px(ctx, x, y, (x + y) % 3 === 0 ? '#15803d' : '#22c55e');
      }
    });
    // Star on top
    const starCol = tick % 2 === 0 ? '#fde047' : '#fef08a';
    px(ctx, 7, 1, starCol);
    px(ctx, 8, 1, starCol);
    px(ctx, 7, 2, starCol);
    px(ctx, 8, 2, starCol);
    // Twinkling ornaments
    const lights = [
      [7, 5, '#ef4444', '#facc15'],
      [5, 8, '#38bdf8', '#ef4444'],
      [10, 8, '#facc15', '#38bdf8'],
      [6, 10, '#ef4444', '#22d3ee'],
      [9, 11, '#facc15', '#f43f5e'],
    ];
    lights.forEach(([lx, ly, cA, cB], i) => {
      px(ctx, lx, ly, (tick + i) % 2 === 0 ? cA : cB);
    });
    // Falling pixel snow
    const snowA = (tick * 2) % 14;
    const snowB = (tick * 2 + 7) % 14;
    px(ctx, 1, snowA, '#ffffff');
    px(ctx, 14, snowB, '#e0f2fe');
    return;
  }

  if (season === 'newyear') {
    const phase = tick % 3;
    const c = phase === 0 ? '#fde047' : phase === 1 ? '#38bdf8' : '#f43f5e';
    px(ctx, 7, 7, '#ffffff');
    px(ctx, 8, 7, '#ffffff');
    const r = phase + 2;
    [
      [7 - r, 7],
      [8 + r, 7],
      [7, 7 - r],
      [7, 7 + r],
      [7 - r + 1, 7 - r + 1],
      [8 + r - 1, 7 - r + 1],
      [7 - r + 1, 7 + r - 1],
      [8 + r - 1, 7 + r - 1],
    ].forEach(([x, y]) => {
      if (x >= 0 && x < 16 && y >= 0 && y < 16) px(ctx, x, y, c);
    });
    return;
  }

  if (season === 'valentine') {
    const col = tick % 2 === 0 ? '#f43f5e' : '#fb7185';
    const heart = [
      '001100001100',
      '011110011110',
      '111111111111',
      '111111111111',
      '011111111110',
      '001111111100',
      '000111111000',
      '000011110000',
      '000001100000',
    ];
    heart.forEach((row, ry) => {
      for (let rx = 0; rx < row.length; rx++) {
        if (row[rx] === '1') px(ctx, rx + 2, ry + 3, col);
      }
    });
    return;
  }

  if (season === 'halloween') {
    px(ctx, 7, 2, '#16a34a');
    px(ctx, 8, 2, '#15803d');
    for (let y = 4; y <= 12; y++) {
      for (let x = 2; x <= 13; x++) {
        if ((y === 4 || y === 12) && (x < 4 || x > 11)) continue;
        px(ctx, x, y, x % 3 === 0 ? '#ea580c' : '#f97316');
      }
    }
    const glow = tick % 2 === 0 ? '#fde047' : '#facc15';
    px(ctx, 5, 7, glow);
    px(ctx, 10, 7, glow);
    for (let x = 5; x <= 10; x++) {
      px(ctx, x, x % 2 === 0 ? 10 : 11, glow);
    }
  }
}


const PIXEL_FONT_5X5 = {
  A: ['01110', '10001', '11111', '10001', '10001'],
  B: ['11110', '10001', '11110', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '01111'],
  D: ['11110', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '11110', '10000', '11111'],
  F: ['11111', '10000', '11110', '10000', '10000'],
  G: ['01111', '10000', '10111', '10001', '01111'],
  H: ['10001', '10001', '11111', '10001', '10001'],
  I: ['111', '010', '010', '010', '111'],
  J: ['00111', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '11100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001'],
  Ñ: ['10001', '11001', '10101', '10011', '10001'],
  O: ['01110', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '11110', '10000', '10000'],
  Q: ['01110', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '11110', '10010', '10001'],
  S: ['01111', '10000', '01110', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10101', '11011', '10001'],
  X: ['10001', '01010', '00100', '01010', '10001'],
  Y: ['10001', '01010', '00100', '00100', '00100'],
  Z: ['11111', '00010', '00100', '01000', '11111'],
  0: ['01110', '10011', '10101', '11001', '01110'],
  1: ['010', '110', '010', '010', '111'],
  2: ['11110', '00001', '01110', '10000', '11111'],
  3: ['11110', '00001', '01110', '00001', '11110'],
  4: ['10010', '10010', '11111', '00010', '00010'],
  5: ['11111', '10000', '11110', '00001', '11110'],
  6: ['01110', '10000', '11110', '10001', '01110'],
  7: ['11111', '00001', '00010', '00100', '00100'],
  8: ['01110', '10001', '01110', '10001', '01110'],
  9: ['01110', '10001', '01111', '00001', '01110'],
  '!': ['1', '1', '1', '0', '1'],
  '¡': ['1', '0', '1', '1', '1'],
  '.': ['0', '0', '0', '0', '1'],
  '%': ['1001', '0010', '0100', '1001', '0000'],
  ' ': ['00', '00', '00', '00', '00'],
};

function sanitizePixelStr(text) {
  return String(text || '')
    .toUpperCase()
    .replace(/Ñ/g, '\u0001')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\u0001/g, 'Ñ');
}

function measurePixelText(text, scale = 1, letterGap = 1) {
  const clean = sanitizePixelStr(text);
  let w = 0;
  for (let i = 0; i < clean.length; i++) {
    const g = PIXEL_FONT_5X5[clean[i]] || PIXEL_FONT_5X5[' '];
    w += (g[0].length + letterGap) * scale;
  }
  return Math.max(0, w - letterGap * scale);
}

/**
 * Renders an animated retro LED Pixel-Art display for the Login modal.
 * Uses a sharp LED dot-matrix (cell pitch = 3px, 2px lit LED + 1px dark housing gap).
 * Alternates between the exact "PANGEA / STUDIO | VIDEO / STUDIO" pixel-art logo lockup
 * and the active international holiday (e.g. "¡FELIZ AÑO NUEVO 2027!").
 */
export function renderAuthPixelBanner(canvas, { date = new Date(), lang = 'es', tick = 0 } = {}) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const PITCH = 3; // 3px per LED cell (2px lit LED + 1px dark gap)
  const cols = Math.floor(canvas.width / PITCH);
  const rows = Math.floor(canvas.height / PITCH);

  // Dark LED panel background + subtle unlit matrix dots
  ctx.fillStyle = '#07080d';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#12151f';
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillRect(c * PITCH + 1, r * PITCH + 1, PITCH - 1, PITCH - 1);
    }
  }

  const setLed = (gx, gy, color) => {
    const rx = Math.round(gx);
    const ry = Math.round(gy);
    if (rx < 0 || rx >= cols || ry < 0 || ry >= rows) return;
    ctx.fillStyle = color;
    ctx.fillRect(rx * PITCH + 1, ry * PITCH + 1, PITCH - 1, PITCH - 1);
  };

  const drawLedText = (text, cx, y, color, scale = 1, letterGap = 1) => {
    const clean = sanitizePixelStr(text);
    const totalW = measurePixelText(clean, scale, letterGap);
    let x = Math.round(cx - totalW / 2);
    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      const g = PIXEL_FONT_5X5[ch] || PIXEL_FONT_5X5[' '];
      // Draw crisp tilde above Ñ
      if (ch === 'Ñ') {
        for (let tc = 1; tc <= 3; tc++) {
          for (let sy = 0; sy < scale; sy++) {
            for (let sx = 0; sx < scale; sx++) {
              setLed(x + tc * scale + sx, y - 2 * scale + sy, color);
            }
          }
        }
      }
      for (let r = 0; r < g.length; r++) {
        for (let c = 0; c < g[r].length; c++) {
          if (g[r][c] === '1') {
            for (let sy = 0; sy < scale; sy++) {
              for (let sx = 0; sx < scale; sx++) {
                setLed(x + c * scale + sx, y + r * scale + sy, color);
              }
            }
          }
        }
      }
      x += (g[0].length + letterGap) * scale;
    }
  };

  const drawLedFirework = (cx, cy, phaseOffset, color) => {
    const p = (tick + phaseOffset) % 8;
    if (p === 0) {
      setLed(cx, cy, '#ffffff');
      return;
    }
    const rad = Math.min(7, p + 1);
    const col = p >= 6 ? '#334155' : color;
    const d = Math.round(rad * 0.72);
    [
      [cx - rad, cy], [cx + rad, cy], [cx, cy - rad], [cx, cy + rad],
      [cx - d, cy - d], [cx + d, cy - d], [cx - d, cy + d], [cx + d, cy + d],
    ].forEach(([fx, fy]) => setLed(fx, fy, col));
  };

  const season = getActiveSeason(date);
  const slide = Math.floor(tick / 18) % 2; // alternates every ~3.6s
  const localTick = tick % 18;
  const wipeY = localTick === 0 ? 2 : localTick === 1 ? 1 : 0;

  if (slide === 0) {
    // Scene 1: Exact PANGEA / STUDIO  |  VIDEO / STUDIO pixel-art logo lockup
    const divX = Math.round(cols * 0.62);
    const leftCx = Math.round(divX * 0.5) + 1;
    const rightCx = Math.round((divX + cols) * 0.5) - 1;

    // Subtle animated pixel shimmer sweep across the logo
    const sweepX = ((tick * 4) % (cols + 20)) - 10;
    const leftMainCol = Math.abs(sweepX - leftCx) < 12 ? '#fff7ed' : '#ffffff';

    // Left: PANGEA (bold 2x white) + STUDIO (orange-red with wide tracking)
    drawLedText('PANGEA', leftCx, 6 + wipeY, leftMainCol, 2, 1);
    drawLedText('STUDIO', leftCx, 20 + wipeY, '#ff3b00', 1, 2);

    // Center vertical pixel divider
    for (let y = 5; y <= rows - 6; y++) {
      setLed(divX, y, '#475569');
    }

    // Right: VIDEO (white) + STUDIO (orange-red)
    drawLedText('VIDEO', rightCx, 8 + wipeY, '#ffffff', 1, 1);
    drawLedText('STUDIO', rightCx, 17 + wipeY, '#ff3b00', 1, 1);

    // Corner pixel indicator dots
    const accent = tick % 2 === 0 ? '#ff4500' : '#fb923c';
    setLed(3, 3, accent);
    setLed(cols - 4, 3, accent);
    setLed(3, rows - 4, '#38bdf8');
    setLed(cols - 4, rows - 4, '#38bdf8');
    return;
  }

  // Scene 2: International Holiday pixel-art greeting (with real Ñ!)
  const targetYear = date.getMonth() + 1 === 12 ? date.getFullYear() + 1 : date.getFullYear();
  let line1 = 'CINEMA FLOW V2.0';
  let line2 = '100% LOCAL STUDIO';
  let col1 = '#38bdf8';
  let col2 = '#facc15';
  let scale2 = 1;

  if (season === 'newyear') {
    line1 = lang === 'en' ? 'HAPPY NEW YEAR' : 'FELIZ AÑO NUEVO';
    line2 = `${targetYear}`;
    col1 = '#fde047';
    col2 = '#ffffff';
    scale2 = 2;
    drawLedFirework(11, 10, 0, '#fde047');
    drawLedFirework(cols - 12, 11, 3, '#f472b6');
    drawLedFirework(18, 22, 5, '#38bdf8');
    drawLedFirework(cols - 19, 22, 2, '#4ade80');
  } else if (season === 'christmas') {
    line1 = lang === 'en' ? 'MERRY CHRISTMAS' : 'FELIZ NAVIDAD';
    line2 = 'PANGEA STUDIO';
    col1 = '#4ade80';
    col2 = '#ef4444';
    for (let s = 0; s < 14; s++) {
      setLed((s * 11 + 5) % cols, (tick + s * 5) % rows, '#e0f2fe');
    }
  } else if (season === 'valentine') {
    line1 = lang === 'en' ? 'HAPPY VALENTINES' : 'FELIZ SAN VALENTIN';
    line2 = 'PANGEA STUDIO';
    col1 = '#fb7185';
    col2 = '#fde047';
    const hc = tick % 2 === 0 ? '#f43f5e' : '#fb7185';
    [[9, 13], [cols - 14, 13]].forEach(([hx, hy]) => {
      setLed(hx, hy, hc); setLed(hx + 1, hy, hc); setLed(hx + 3, hy, hc); setLed(hx + 4, hy, hc);
      for (let i = 0; i < 5; i++) setLed(hx + i, hy + 1, hc);
      for (let i = 1; i < 4; i++) setLed(hx + i, hy + 2, hc);
      setLed(hx + 2, hy + 3, hc);
    });
  } else if (season === 'halloween') {
    line1 = 'FELIZ HALLOWEEN';
    line2 = lang === 'en' ? 'SPOOKY EDITS' : 'NOCHE DE CINE';
    col1 = '#f97316';
    col2 = '#fde047';
  } else if (season === 'womensday') {
    line1 = lang === 'en' ? 'WOMENS DAY' : 'DIA DE LA MUJER';
    line2 = '8 DE MARZO';
    col1 = '#c084fc';
    col2 = '#fde047';
  } else if (season === 'earthday') {
    line1 = lang === 'en' ? 'EARTH DAY' : 'DIA DE LA TIERRA';
    line2 = '22 DE ABRIL';
    col1 = '#4ade80';
    col2 = '#38bdf8';
  } else if (season === 'laborday') {
    line1 = lang === 'en' ? 'LABOR DAY' : 'FELIZ 1 DE MAYO';
    line2 = 'PANGEA STUDIO';
    col1 = '#facc15';
    col2 = '#38bdf8';
  } else if (season === 'musicday') {
    line1 = lang === 'en' ? 'WORLD MUSIC DAY' : 'DIA DE LA MUSICA';
    line2 = '21 DE JUNIO';
    col1 = '#22d3ee';
    col2 = '#f472b6';
  }

  drawLedText(line1, cols / 2, 7 + wipeY, col1, 1, 1);
  drawLedText(line2, cols / 2, (scale2 === 2 ? 15 : 18) + wipeY, col2, scale2, scale2 === 2 ? 2 : 1);
}
