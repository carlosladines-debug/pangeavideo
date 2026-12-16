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
