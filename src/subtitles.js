/**
 * Pangea Video Studio v2.0.0 — Dynamic Subtitles & 3-Tier Title Engine
 */

export const PANGEA_DYNAMIC_TITLE_STYLES = new Set([
  'Pangea Titular',
  'Pangea Dorado',
  'Pangea Trazo',
  'Pangea Cian Glow',
  'Pangea Editorial',
  'Pangea Ámbar',
]);

function normalizeSubStyleName(raw) {
  if (raw === 'Word Pop') return 'Pangea Pop';
  if (raw === 'Rebote CapCut') return 'Pangea Rebote';
  if (raw === 'MrBeast') return 'Pangea Impacto';
  if (raw === 'Hormozi') return 'Pangea Bicolor';
  return raw || 'Pangea Pop';
}

export function buildSubtitleBlocks(lines = [], wordsPerBlock = 3) {
  const maxWords = Math.max(1, Math.min(8, Number(wordsPerBlock) || 3));
  const blocks = [];

  for (const line of lines) {
    const words = String(line.text || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (!words.length) continue;

    const start = Number(line.start ?? line.t ?? 0);
    const end = Math.max(start + 0.4, Number(line.end ?? start + Math.max(1.5, words.length * 0.42)));
    const totalDur = end - start;
    const chunkCount = Math.ceil(words.length / maxWords);
    const chunkDur = totalDur / chunkCount;

    for (let i = 0; i < chunkCount; i++) {
      const slice = words.slice(i * maxWords, (i + 1) * maxWords);
      blocks.push({
        start: Number((start + i * chunkDur).toFixed(2)),
        end: Number((start + (i + 1) * chunkDur).toFixed(2)),
        text: slice.join(' '),
      });
    }
  }

  return blocks;
}

export function getActiveSubtitleAt(blocks = [], tSec = 0) {
  for (const b of blocks) {
    if (tSec >= b.start && tSec <= b.end) return b;
  }
  return null;
}

export function drawSubtitleOverlay(ctx, w, h, blocks, tSec, options = {}) {
  const active = getActiveSubtitleAt(blocks, tSec);
  if (!active || !ctx || !w || !h) return;

  const {
    position = 'bottom',
    posX = 0,
    posY = null,
    fontFamily = 'system-ui, sans-serif',
    style: rawStyle = 'Pangea Pop',
    scalePct = 100,
    linesCount = 1,
    topText = '',
    bottomText = '',
    textColor = '',
    activeColor = '',
    shadowOn = true,
    shadowColor = '#000000',
    shadowBlur = 8,
    bgOn = null,
    bgColor = '#0c0a0b',
    bgOpacity = 0.74,
  } = options;
  const style = normalizeSubStyleName(rawStyle);
  const minDim = Math.min(w, h);
  const scale = Math.max(0.4, Math.min(2.4, Number(scalePct || 100) / 100));
  const fontSize = Math.max(16, Math.round(minDim * 0.052 * scale));
  const padX = Math.round(fontSize * 0.85);
  const padY = Math.round(fontSize * 0.40);

  const hexToRgba = (hex, alpha) => {
    const clean = String(hex || '').replace('#', '');
    if (clean.length === 6) {
      const r = parseInt(clean.slice(0, 2), 16) || 0;
      const g = parseInt(clean.slice(2, 4), 16) || 0;
      const b = parseInt(clean.slice(4, 6), 16) || 0;
      return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
    }
    return `rgba(12, 10, 11, ${Math.max(0, Math.min(1, alpha))})`;
  };
  const customBgFill = hexToRgba(bgColor, Number(bgOpacity ?? 0.74));
  const applyTextShadow = () => {
    if (shadowOn === false) {
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
    } else {
      ctx.shadowColor = shadowColor || 'rgba(0,0,0,0.85)';
      ctx.shadowBlur = Math.max(0, Number(shadowBlur ?? 8));
    }
  };

  ctx.save();
  const isCine = style === 'Cine Clean';
  const weight = isCine ? '600' : '900';
  const fam = isCine ? 'Georgia, serif' : style === 'Máquina' ? 'ui-monospace, monospace' : fontFamily;
  ctx.font = `${weight} ${fontSize}px ${fam}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const isUpper =
    style === 'Pangea Pop' ||
    style === 'Karaoke' ||
    style === 'Pangea Rebote' ||
    style === 'Caja Resaltada' ||
    style === 'Pangea Impacto' ||
    style === 'Pangea Bicolor' ||
    style === 'Fuego' ||
    style === 'Glitch Sub';
  const rawText = isUpper ? active.text.toUpperCase() : active.text;
  const allWords = String(rawText).trim().split(/\s+/).filter(Boolean);
  if (!allWords.length) {
    ctx.restore();
    return;
  }

  const blockDur = Math.max(0.1, active.end - active.start);
  const progress = Math.max(0, Math.min(0.9999, (tSec - active.start) / blockDur));
  const activeWordIdx = Math.min(allWords.length - 1, Math.floor(progress * allWords.length));
  const wordPhase = progress * allWords.length - activeWordIdx; // 0..1 within active word
  const popScale = 1 + Math.sin(Math.min(1, wordPhase * 2.5) * Math.PI) * 0.14;

  const x = w / 2 + (Number(posX || 0) / 100) * (w * 0.4);
  const y =
    posY !== null && posY !== undefined && Number.isFinite(Number(posY))
      ? h / 2 + (Number(posY) / 100) * (h * 0.42)
      : position === 'top'
        ? Math.round(h * 0.16)
        : position === 'center'
          ? Math.round(h * 0.5)
          : Math.round(h * 0.82);

  // Pangea 3-Tier Dynamic Title/Subtitle Templates (top context + bold/outline/glow main + bottom complement)
  if (PANGEA_DYNAMIC_TITLE_STYLES.has(style)) {
    let lTop = String(topText || '').trim();
    let lMain = String(active.text || '').trim();
    let lBot = String(bottomText || '').trim();
    if (!lTop && !lBot) {
      const parts = lMain.split('|').map((s) => s.trim()).filter(Boolean);
      if (parts.length >= 3) {
        [lTop, lMain, lBot] = parts;
      } else {
        const ws = lMain.split(/\s+/).filter(Boolean);
        if (ws.length >= 4) {
          lTop = ws.slice(0, 2).join(' ');
          lMain = ws.slice(2, Math.max(3, ws.length - 1)).join(' ');
          lBot = ws.slice(Math.max(3, ws.length - 1)).join(' ');
        } else if (ws.length >= 2) {
          lTop = ws[0];
          lMain = ws.slice(1).join(' ');
        }
      }
    }

    const enterT = Math.min(1, (tSec - active.start) / 0.22);
    const easeOut = 1 - Math.pow(1 - enterT, 3);
    const mainSc = 0.88 + easeOut * 0.12;
    const topSz = Math.max(12, Math.round(fontSize * 0.62));
    const mainSz = Math.max(22, Math.round(fontSize * 1.48));
    const botSz = Math.max(13, Math.round(fontSize * 0.72));

    const isEditorial = style === 'Pangea Editorial';
    const isCian = style === 'Pangea Cian Glow';
    const isDorado = style === 'Pangea Dorado';
    const isTrazo = style === 'Pangea Trazo';
    const isAmbar = style === 'Pangea Ámbar';
    const mainFam = isEditorial ? 'Georgia, serif' : fontFamily;
    const accent = activeColor && activeColor !== '#facc15'
      ? activeColor
      : isDorado || isAmbar
        ? '#f59e0b'
        : isCian
          ? '#38bdf8'
          : isEditorial
            ? '#fb923c'
            : '#ffffff';
    const baseTxt = textColor || '#ffffff';

    if (bgOn === true && bgColor && bgColor !== '#0c0a0b') {
      const boxW = Math.min(w * 0.92, Math.max(ctx.measureText(lMain).width * 1.6, minDim * 0.52) + padX * 2);
      const boxH = topSz + mainSz + botSz + padY * 2.2;
      ctx.fillStyle = customBgFill;
      ctx.beginPath();
      ctx.roundRect(x - boxW / 2, y - boxH / 2, boxW, boxH, 10);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = Math.max(0.1, easeOut);
    applyTextShadow();

    if (lTop) {
      ctx.font = `${isEditorial ? 'italic 600' : '600'} ${topSz}px ${isEditorial ? 'Georgia, serif' : fontFamily}`;
      ctx.fillStyle = baseTxt;
      ctx.fillText(lTop, 0, -mainSz * 0.74, w * 0.88);
    }

    ctx.save();
    ctx.scale(mainSc, mainSc);
    ctx.font = `${isTrazo || isAmbar ? 'italic 900' : '900'} ${mainSz}px ${mainFam}`;
    if (isCian || isAmbar) {
      ctx.shadowColor = isCian ? '#38bdf8' : '#f59e0b';
      ctx.shadowBlur = Math.max(14, Number(shadowBlur ?? 12) * 1.8);
    }
    if (isTrazo || isAmbar) {
      ctx.lineWidth = Math.max(2, Math.round(mainSz * 0.055));
      ctx.strokeStyle = isAmbar ? accent : (baseTxt || '#ffffff');
      ctx.strokeText(lMain, 0, 0, w * 0.9);
      if (isAmbar) {
        ctx.fillStyle = 'rgba(245, 158, 11, 0.16)';
        ctx.fillText(lMain, 0, 0, w * 0.9);
      }
    } else {
      if (shadowOn !== false) {
        ctx.lineWidth = Math.max(2, Math.round(mainSz * 0.08));
        ctx.strokeStyle = shadowColor || 'rgba(0,0,0,0.85)';
        ctx.strokeText(lMain, 0, 0, w * 0.9);
      }
      ctx.fillStyle = isDorado ? baseTxt : accent;
      ctx.fillText(lMain, 0, 0, w * 0.9);
    }
    ctx.restore();

    if (lBot) {
      const botItalic = isDorado || isTrazo || isCian;
      ctx.font = `${botItalic ? 'italic 700' : '700'} ${botSz}px ${botItalic ? 'Georgia, serif' : fontFamily}`;
      ctx.fillStyle = isDorado ? accent : baseTxt;
      ctx.fillText(lBot, 0, mainSz * 0.72, w * 0.88);
    }
    ctx.restore();
    ctx.restore();
    return;
  }

  // Pangea Rebote & Pangea Impacto: single active word with punchy spring pop
  if (style === 'Pangea Rebote' || style === 'Pangea Impacto') {
    const word = allWords[activeWordIdx];
    const pop = style === 'Pangea Impacto'
      ? 0.92 + Math.sin(Math.min(1, wordPhase * 2.4) * Math.PI) * 0.28
      : 0.86 + Math.sin(Math.min(1, wordPhase * 2.2) * Math.PI) * 0.24;
    const tilt = style === 'Pangea Impacto' ? ((activeWordIdx % 2 === 0 ? -1 : 1) * 0.055) : 0;
    ctx.translate(x, y);
    ctx.rotate(tilt);
    ctx.scale(pop, pop);
    ctx.font = `900 ${Math.round(fontSize * (style === 'Pangea Impacto' ? 1.28 : 1.18))}px ${fam}`;
    ctx.lineWidth = Math.max(3, Math.round(fontSize * (style === 'Pangea Impacto' ? 0.18 : 0.14)));
    ctx.strokeStyle = shadowOn === false ? 'transparent' : (shadowColor || 'rgba(0,0,0,0.96)');
    applyTextShadow();
    if (shadowOn !== false) ctx.strokeText(word, 0, 0, w * 0.86);
    ctx.fillStyle = style === 'Pangea Impacto' && activeWordIdx % 2 === 1 ? (textColor || '#ffffff') : (activeColor || '#facc15');
    ctx.fillText(word, 0, 0, w * 0.86);
    ctx.restore();
    return;
  }

  // Build lines of words with global indices for word-by-word rendering
  let wordLines = [allWords.map((word, idx) => ({ word, idx }))];
  if (Number(linesCount) === 2 && allWords.length >= 2) {
    const mid = Math.ceil(allWords.length / 2);
    wordLines = [
      allWords.slice(0, mid).map((word, idx) => ({ word, idx })),
      allWords.slice(mid).map((word, idx) => ({ word, idx: mid + idx })),
    ];
  }

  const lineH = Math.round(fontSize * 1.24);
  const spaceW = ctx.measureText(' ').width;
  const measureLineWidth = (items) =>
    items.reduce((sum, item, i) => sum + ctx.measureText(item.word).width + (i > 0 ? spaceW : 0), 0);
  const maxTextW = Math.max(...wordLines.map(measureLineWidth));
  const boxW = Math.min(w * 0.94, maxTextW + padX * 2.4 + Math.round(fontSize * 0.3));
  const boxH = wordLines.length === 2 ? lineH * 2 + padY * 1.8 : fontSize + padY * 2.1;
  const startY = wordLines.length === 2 ? y - lineH * 0.5 + 1 : y + 1;

  // Draw container background when enabled
  const shouldDrawBg = bgOn !== null && bgOn !== undefined ? Boolean(bgOn) : true;
  if (shouldDrawBg) {
    if (style === 'Karaoke') {
      ctx.fillStyle = bgOn === true ? customBgFill : 'rgba(12, 10, 14, 0.76)';
      ctx.beginPath();
      ctx.roundRect(x - boxW / 2, y - boxH / 2, boxW, boxH, Math.round(fontSize * 0.42));
      ctx.fill();
    } else if (style === 'Caja Resaltada') {
      ctx.fillStyle = bgOn === true ? customBgFill : 'rgba(10, 12, 18, 0.65)';
      ctx.beginPath();
      ctx.roundRect(x - boxW / 2, y - boxH / 2, boxW, boxH, Math.round(fontSize * 0.42));
      ctx.fill();
    } else if (style === 'Neón Glow') {
      ctx.fillStyle = bgOn === true ? customBgFill : 'rgba(8, 14, 24, 0.62)';
      ctx.beginPath();
      ctx.roundRect(x - boxW / 2, y - boxH / 2, boxW, boxH, Math.round(fontSize * 0.48));
      ctx.fill();
    } else if (style === 'Cine Clean') {
      const fadeIn = Math.min(1, (tSec - active.start) / 0.14);
      const fadeOut = Math.min(1, (active.end - tSec) / 0.14);
      ctx.globalAlpha = Math.max(0.15, Math.min(fadeIn, fadeOut));
      ctx.fillStyle = bgOn === true ? customBgFill : 'rgba(10, 8, 9, 0.48)';
      ctx.beginPath();
      ctx.roundRect(x - boxW / 2, y - boxH / 2, boxW, boxH, 6);
      ctx.fill();
    } else if (style === 'Minimal Pill') {
      ctx.fillStyle = bgOn === true && bgColor !== '#0c0a0b' ? customBgFill : 'rgba(255, 255, 255, 0.92)';
      ctx.beginPath();
      ctx.roundRect(x - boxW / 2, y - boxH / 2, boxW, boxH, Math.round(boxH * 0.5));
      ctx.fill();
    } else if (style === 'Máquina') {
      const visibleWords = allWords.slice(0, activeWordIdx + 1);
      const visText = `${visibleWords.join(' ')}_`;
      const visW = Math.min(w * 0.94, ctx.measureText(visText).width + padX * 2.4 + Math.round(fontSize * 0.3));
      ctx.fillStyle = bgOn === true ? customBgFill : 'rgba(8, 12, 10, 0.82)';
      ctx.beginPath();
      ctx.roundRect(x - visW / 2, y - boxH / 2, visW, boxH, 6);
      ctx.fill();
    } else if (style === 'Pangea Bicolor' || style === 'Fuego' || style === 'Glitch Sub') {
      ctx.fillStyle = bgOn === true ? customBgFill : 'rgba(0, 0, 0, 0.36)';
      ctx.beginPath();
      ctx.roundRect(x - boxW / 2, y - boxH / 2, boxW, boxH, Math.round(fontSize * 0.36));
      ctx.fill();
    } else {
      // Word Pop (default): reveal words progressively
      const visibleWords = allWords.slice(0, activeWordIdx + 1);
      const visText = visibleWords.join(' ');
      const visW = Math.min(w * 0.94, ctx.measureText(visText).width + padX * 2.4 + Math.round(fontSize * 0.3));
      ctx.fillStyle = bgOn === true ? customBgFill : 'rgba(12, 10, 11, 0.74)';
      ctx.beginPath();
      ctx.roundRect(x - visW / 2, y - boxH / 2, visW, boxH, Math.round(fontSize * 0.48));
      ctx.fill();
    }
  }

  // Word-by-word rendering per line
  wordLines.forEach((items, lineIdx) => {
    const ly = startY + lineIdx * lineH;
    const totalLineW = measureLineWidth(items);
    let cursorX = x - totalLineW / 2;

    for (const item of items) {
      const ww = ctx.measureText(item.word).width;
      const cx = cursorX + ww / 2;
      const isCurrent = item.idx === activeWordIdx;
      const isSpoken = item.idx <= activeWordIdx;

      if (style === 'Pangea Pop') {
        if (!isSpoken) {
          cursorX += ww + spaceW;
          continue;
        }
        ctx.save();
        ctx.translate(cx, ly);
        if (isCurrent) ctx.scale(popScale, popScale);
        applyTextShadow();
        if (shadowOn !== false) {
          ctx.lineWidth = Math.max(2, Math.round(fontSize * 0.1));
          ctx.strokeStyle = shadowColor || 'rgba(0,0,0,0.88)';
          ctx.strokeText(item.word, 0, 0);
        }
        ctx.fillStyle = isCurrent ? (activeColor || '#facc15') : (textColor || '#ffffff');
        ctx.fillText(item.word, 0, 0);
        ctx.restore();
      } else if (style === 'Karaoke') {
        if (isCurrent) {
          ctx.fillStyle = activeColor && activeColor !== '#facc15' ? activeColor : '#ed2f00';
          ctx.beginPath();
          ctx.roundRect(cx - ww / 2 - padX * 0.25, ly - fontSize * 0.62, ww + padX * 0.5, fontSize * 1.24, Math.round(fontSize * 0.28));
          ctx.fill();
        }
        ctx.save();
        ctx.translate(cx, ly);
        if (isCurrent) ctx.scale(1.06, 1.06);
        ctx.fillStyle = isCurrent ? (textColor || '#ffffff') : isSpoken ? (activeColor || '#fde047') : 'rgba(255,255,255,0.65)';
        applyTextShadow();
        ctx.fillText(item.word, 0, 0);
        ctx.restore();
      } else if (style === 'Caja Resaltada') {
        if (isCurrent) {
          ctx.fillStyle = activeColor && activeColor !== '#facc15' ? activeColor : '#22c55e';
          ctx.beginPath();
          ctx.roundRect(cx - ww / 2 - padX * 0.24, ly - fontSize * 0.6, ww + padX * 0.48, fontSize * 1.2, Math.round(fontSize * 0.24));
          ctx.fill();
        }
        ctx.save();
        applyTextShadow();
        ctx.fillStyle = isCurrent ? '#07110a' : (textColor || '#ffffff');
        ctx.fillText(item.word, cx, ly);
        ctx.restore();
      } else if (style === 'Neón Glow') {
        ctx.save();
        ctx.fillStyle = isCurrent ? (activeColor && activeColor !== '#facc15' ? activeColor : '#f472b6') : (textColor && textColor !== '#ffffff' ? textColor : '#38bdf8');
        ctx.shadowColor = shadowOn === false ? 'transparent' : (isCurrent ? (activeColor && activeColor !== '#facc15' ? activeColor : '#f472b6') : (shadowColor && shadowColor !== '#000000' ? shadowColor : '#38bdf8'));
        ctx.shadowBlur = shadowOn === false ? 0 : Math.max(4, Number(shadowBlur ?? 10)) * (isCurrent ? 1.6 : 1);
        ctx.fillText(item.word, cx, ly);
        ctx.restore();
      } else if (style === 'Pangea Bicolor') {
        ctx.save();
        ctx.translate(cx, ly);
        if (isCurrent) ctx.scale(popScale, popScale);
        applyTextShadow();
        if (shadowOn !== false) {
          ctx.lineWidth = Math.max(3, Math.round(fontSize * 0.14));
          ctx.strokeStyle = shadowColor || 'rgba(0,0,0,0.95)';
          ctx.strokeText(item.word, 0, 0);
        }
        ctx.fillStyle = isCurrent ? (activeColor && activeColor !== '#facc15' ? activeColor : '#4ade80') : item.idx % 2 === 0 ? (textColor || '#ffffff') : (activeColor || '#facc15');
        ctx.fillText(item.word, 0, 0);
        ctx.restore();
      } else if (style === 'Máquina') {
        if (!isSpoken) {
          cursorX += ww + spaceW;
          continue;
        }
        ctx.save();
        applyTextShadow();
        ctx.fillStyle = isCurrent ? (activeColor && activeColor !== '#facc15' ? activeColor : '#4ade80') : (textColor || '#e2e8f0');
        ctx.fillText(isCurrent ? `${item.word}_` : item.word, cx, ly);
        ctx.restore();
      } else if (style === 'Fuego') {
        ctx.save();
        ctx.translate(cx, ly);
        if (isCurrent) ctx.scale(popScale, popScale);
        if (shadowOn !== false) {
          ctx.lineWidth = Math.max(2, Math.round(fontSize * 0.11));
          ctx.strokeStyle = shadowColor && shadowColor !== '#000000' ? shadowColor : 'rgba(30, 8, 0, 0.92)';
          ctx.shadowColor = isCurrent ? '#f97316' : '#ef4444';
          ctx.shadowBlur = Math.max(4, Number(shadowBlur ?? 8)) * (isCurrent ? 2 : 1);
          ctx.strokeText(item.word, 0, 0);
        }
        ctx.fillStyle = isCurrent ? (activeColor || '#fde047') : (textColor && textColor !== '#ffffff' ? textColor : '#fb923c');
        ctx.fillText(item.word, 0, 0);
        ctx.restore();
      } else if (style === 'Minimal Pill') {
        ctx.save();
        applyTextShadow();
        ctx.fillStyle = isCurrent ? (activeColor && activeColor !== '#facc15' ? activeColor : '#ed2f00') : (textColor && textColor !== '#ffffff' ? textColor : '#111827');
        ctx.fillText(item.word, cx, ly);
        ctx.restore();
      } else if (style === 'Glitch Sub') {
        ctx.save();
        applyTextShadow();
        if (isCurrent) {
          ctx.fillStyle = 'rgba(34, 211, 238, 0.85)';
          ctx.fillText(item.word, cx - 2.5, ly);
          ctx.fillStyle = 'rgba(244, 63, 94, 0.85)';
          ctx.fillText(item.word, cx + 2.5, ly);
        }
        ctx.fillStyle = isCurrent ? (textColor || '#ffffff') : 'rgba(255,255,255,0.78)';
        ctx.fillText(item.word, cx, ly);
        ctx.restore();
      } else if (style === 'Titan Pop') {
        if (!isSpoken) {
          cursorX += ww + spaceW;
          continue;
        }
        ctx.save();
        ctx.translate(cx, ly);
        const sc = isCurrent ? Math.min(1.24, popScale * 1.1) : 1.0;
        ctx.scale(sc, sc);
        ctx.lineWidth = Math.max(4, Math.round(fontSize * 0.16));
        ctx.strokeStyle = shadowColor || '#000000';
        ctx.lineJoin = 'round';
        ctx.strokeText(item.word, 0, 0);
        ctx.fillStyle = isCurrent ? (activeColor || '#facc15') : (textColor || '#ffffff');
        ctx.fillText(item.word, 0, 0);
        ctx.restore();
      } else if (style === 'Degradado Pro') {
        ctx.save();
        ctx.translate(cx, ly);
        if (isCurrent) ctx.scale(1.08, 1.08);
        applyTextShadow();
        if (isCurrent) {
          const grad = ctx.createLinearGradient(-ww / 2, 0, ww / 2, 0);
          grad.addColorStop(0, activeColor && activeColor !== '#facc15' ? activeColor : '#22d3ee');
          grad.addColorStop(1, '#f472b6');
          ctx.fillStyle = grad;
        } else {
          ctx.fillStyle = textColor || '#ffffff';
        }
        ctx.fillText(item.word, 0, 0);
        ctx.restore();
      } else if (style === 'Subrayado Vivo') {
        ctx.save();
        applyTextShadow();
        ctx.fillStyle = isCurrent ? (activeColor || '#facc15') : (textColor || '#ffffff');
        ctx.fillText(item.word, cx, ly);
        if (isCurrent) {
          ctx.fillStyle = activeColor || '#facc15';
          ctx.beginPath();
          ctx.roundRect(cx - ww / 2, ly + fontSize * 0.44, ww, Math.max(3, Math.round(fontSize * 0.11)), 3);
          ctx.fill();
        }
        ctx.restore();
      } else if (style === 'Sombra 3D') {
        ctx.save();
        ctx.translate(cx, ly);
        if (isCurrent) ctx.scale(popScale, popScale);
        const depth = Math.max(3, Math.round(fontSize * 0.1));
        ctx.fillStyle = shadowColor && shadowColor !== '#000000' ? shadowColor : '#111827';
        for (let d = depth; d >= 1; d--) {
          ctx.fillText(item.word, d * 0.8, d * 0.9);
        }
        ctx.fillStyle = isCurrent ? (activeColor || '#fb923c') : (textColor || '#ffffff');
        ctx.fillText(item.word, 0, 0);
        ctx.restore();
      } else if (style === 'Viral Hormozi') {
        ctx.save();
        ctx.translate(cx, ly);
        const sc = isCurrent ? Math.min(1.22, popScale * 1.08) : 1.0;
        ctx.scale(sc, sc);
        ctx.lineWidth = Math.max(4, Math.round(fontSize * 0.18));
        ctx.strokeStyle = shadowColor || '#000000';
        ctx.lineJoin = 'round';
        ctx.strokeText(item.word.toUpperCase(), 0, 0);
        ctx.fillStyle = isCurrent ? (activeColor && activeColor !== '#facc15' ? activeColor : '#22c55e') : (textColor || '#ffffff');
        ctx.fillText(item.word.toUpperCase(), 0, 0);
        ctx.restore();
      } else if (style === 'Podcast Limpio') {
        ctx.save();
        if (isCurrent) {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
          ctx.beginPath();
          ctx.roundRect(cx - ww / 2 - padX * 0.24, ly - fontSize * 0.6, ww + padX * 0.48, fontSize * 1.2, Math.round(fontSize * 0.32));
          ctx.fill();
        }
        applyTextShadow();
        ctx.fillStyle = isCurrent ? (activeColor && activeColor !== '#facc15' ? activeColor : '#38bdf8') : (textColor || '#f8fafc');
        ctx.fillText(item.word, cx, ly);
        ctx.restore();
      } else if (style === 'Cinta Amarilla') {
        ctx.save();
        ctx.translate(cx, ly);
        if (isCurrent) {
          ctx.rotate(-0.035);
          ctx.fillStyle = activeColor || '#facc15';
          ctx.beginPath();
          ctx.roundRect(-ww / 2 - padX * 0.26, -fontSize * 0.6, ww + padX * 0.52, fontSize * 1.2, 5);
          ctx.fill();
        }
        ctx.fillStyle = isCurrent ? '#09090b' : (textColor || '#ffffff');
        if (!isCurrent) applyTextShadow();
        ctx.fillText(item.word, 0, 0);
        ctx.restore();
      } else if (style === 'Cyber Magenta') {
        ctx.save();
        ctx.translate(cx, ly);
        if (isCurrent) ctx.scale(popScale, popScale);
        if (isCurrent) {
          ctx.fillStyle = 'rgba(34, 211, 238, 0.9)';
          ctx.fillText(item.word, -2, 0);
        }
        ctx.shadowColor = isCurrent ? '#ec4899' : '#a855f7';
        ctx.shadowBlur = shadowOn === false ? 0 : Math.max(8, Number(shadowBlur ?? 10)) * (isCurrent ? 1.8 : 0.9);
        ctx.fillStyle = isCurrent ? (activeColor && activeColor !== '#facc15' ? activeColor : '#f472b6') : (textColor || '#f5d0fe');
        ctx.fillText(item.word, 0, 0);
        ctx.restore();
      } else if (style === 'Editorial Serif') {
        ctx.save();
        ctx.font = `italic 700 ${fontSize}px Georgia, "Times New Roman", serif`;
        applyTextShadow();
        ctx.fillStyle = isCurrent ? (activeColor && activeColor !== '#facc15' ? activeColor : '#fde68a') : (textColor || '#f5f5f4');
        ctx.fillText(item.word, cx, ly);
        ctx.restore();
      } else if (style === 'Cómic Boom') {
        ctx.save();
        ctx.translate(cx, ly);
        if (isCurrent) {
          ctx.rotate(-0.04);
          ctx.scale(Math.min(1.24, popScale * 1.1), Math.min(1.24, popScale * 1.1));
        }
        ctx.lineWidth = Math.max(4, Math.round(fontSize * 0.16));
        ctx.strokeStyle = '#000000';
        ctx.lineJoin = 'round';
        ctx.fillStyle = '#000000';
        ctx.fillText(item.word.toUpperCase(), 3.5, 4);
        ctx.strokeText(item.word.toUpperCase(), 0, 0);
        ctx.fillStyle = isCurrent ? (activeColor && activeColor !== '#facc15' ? activeColor : '#22d3ee') : '#facc15';
        ctx.fillText(item.word.toUpperCase(), 0, 0);
        ctx.restore();
      } else if (style === 'Cristal Blur') {
        ctx.save();
        if (isCurrent) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.48)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.roundRect(cx - ww / 2 - padX * 0.25, ly - fontSize * 0.62, ww + padX * 0.5, fontSize * 1.24, Math.round(fontSize * 0.32));
          ctx.fill();
          ctx.stroke();
        }
        applyTextShadow();
        ctx.fillStyle = isCurrent ? (activeColor || '#fbbf24') : (textColor || '#ffffff');
        ctx.fillText(item.word, cx, ly);
        ctx.restore();
      } else if (style === 'Rojo YouTube') {
        ctx.save();
        if (isCurrent) {
          ctx.fillStyle = activeColor && activeColor !== '#facc15' ? activeColor : '#ef4444';
          ctx.beginPath();
          ctx.roundRect(cx - ww / 2 - padX * 0.26, ly - fontSize * 0.62, ww + padX * 0.52, fontSize * 1.24, Math.round(fontSize * 0.24));
          ctx.fill();
        }
        applyTextShadow();
        ctx.fillStyle = '#ffffff';
        ctx.fillText(item.word.toUpperCase(), cx, ly);
        ctx.restore();
      } else {
        // Cine Clean
        ctx.save();
        ctx.fillStyle = isCurrent ? (textColor || '#ffffff') : '#e7e5e4';
        applyTextShadow();
        ctx.fillText(item.word, cx, ly);
        ctx.restore();
      }

      cursorX += ww + spaceW;
    }
  });

  ctx.restore();
}

export const COUNTER_DYN_STYLES = [
  'Pangea Contador',
  'Contador Odómetro',
  'Contador Neón',
  'Contador Impacto',
];

export function isCounterDynStyle(style) {
  return COUNTER_DYN_STYLES.includes(String(style || ''));
}

/**
 * Draws an independent 3-tier Pangea Dynamic Text clip with per-row fonts & colors.
 */
export function drawDynamicTextOverlay(ctx, w, h, clip, tSec, options = {}) {
  if (!clip || !ctx || !w || !h) return;
  if (tSec < clip.start || tSec > clip.start + clip.duration) return;

  const {
    style = 'Pangea Titular',
    anim = '',
    posX = 0,
    posY = 0,
    scalePct = 100,
    topText = '',
    mainText = '',
    bottomText = '',
    topFont = '',
    mainFont = '',
    bottomFont = '',
    topColor = '',
    mainColor = '',
    bottomColor = '',
    topSizePct = 100,
    mainSizePct = 100,
    bottomSizePct = 100,
    shadowOn = true,
    shadowColor = '#000000',
    shadowBlur = 8,
    bgOn = false,
    bgColor = '#0c0a0b',
    bgOpacity = 0.74,
    counterStart = 0,
    counterEnd = 100,
    counterPrefix = '',
    counterSuffix = '',
    counterDecimals = 0,
  } = options;

  const minDim = Math.min(w, h);
  const scale = Math.max(0.4, Math.min(2.4, Number(scalePct || 100) / 100));
  const fontSize = Math.max(16, Math.round(minDim * 0.052 * scale));
  const padX = Math.round(fontSize * 0.85);
  const padY = Math.round(fontSize * 0.4);

  const lTop = String(topText || '').trim();
  const isCounter = isCounterDynStyle(style);
  let counterProgress = 0;
  let lMain = String(mainText || clip.text || clip.name || '').trim();
  if (isCounter) {
    const cStart = Number.isFinite(Number(counterStart)) ? Number(counterStart) : 0;
    const cEnd = Number.isFinite(Number(counterEnd)) ? Number(counterEnd) : 100;
    const dec = Math.max(0, Math.min(2, Number(counterDecimals) || 0));
    const animDur = Math.max(0.35, Number(clip.duration || 3) * 0.85);
    const p = Math.max(0, Math.min(1, (tSec - clip.start) / animDur));
    counterProgress = p;
    // Different easing curves per counter style for distinct feel
    const eased =
      style === 'Contador Odómetro'
        ? (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2)
        : style === 'Contador Impacto'
          ? 1 - Math.pow(1 - p, 4)
          : 1 - Math.pow(1 - p, 3);
    const val = cStart + (cEnd - cStart) * eased;
    const formatted = val.toLocaleString('en-US', {
      minimumFractionDigits: dec,
      maximumFractionDigits: dec,
    });
    lMain = `${counterPrefix || ''}${formatted}${counterSuffix || ''}`;
  }
  const lBot = String(bottomText || '').trim();
  if (!lTop && !lMain && !lBot) return;

  const x = w / 2 + (Number(posX || 0) / 100) * (w * 0.4);
  const y = h / 2 + (Number(posY || 0) / 100) * (h * 0.42);

  const styleDefaultAnim = {
    'Pangea Titular': 'pop',
    'Pangea Dorado': 'typewriter',
    'Pangea Trazo': 'slide',
    'Pangea Cian Glow': 'glowPulse',
    'Pangea Editorial': 'fadeReveal',
    'Pangea Ámbar': 'kinetic',
    'Pangea Contador': 'counterPop',
    'Contador Odómetro': 'odometerRoll',
    'Contador Neón': 'neonPulse',
    'Contador Impacto': 'impactSlam',
  };
  const animKind = anim || styleDefaultAnim[style] || 'pop';

  const elapsed = Math.max(0, tSec - clip.start);
  const remaining = Math.max(0, clip.start + clip.duration - tSec);
  const exitAlpha = clip.duration > 0.6 && remaining < 0.22 ? Math.max(0, remaining / 0.22) : 1;

  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const easeOutCubic = (t) => 1 - Math.pow(1 - clamp01(t), 3);
  const easeOutBack = (t) => {
    const p = clamp01(t);
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
  };

  // Compute per-row animation state: { a, dx, dy, sc, rot, reveal }
  const rowState = (rowIdx) => {
    const stagger = rowIdx * 0.11;
    const t = clamp01((elapsed - stagger) / 0.34);
    const eo = easeOutCubic(t);
    const eb = easeOutBack(t);

    if (animKind === 'typewriter') {
      const typeT = clamp01((elapsed - rowIdx * 0.16) / (rowIdx === 1 ? 0.55 : 0.32));
      return {
        a: clamp01((elapsed - rowIdx * 0.16) / 0.08) * exitAlpha,
        dx: rowIdx === 2 ? (1 - easeOutCubic(typeT)) * -w * 0.05 : 0,
        dy: 0,
        sc: 1,
        rot: 0,
        reveal: typeT,
        cursor: typeT > 0 && typeT < 1,
      };
    }
    if (animKind === 'slide') {
      const dir = rowIdx === 1 ? 1 : -1;
      return {
        a: eo * exitAlpha,
        dx: dir * (1 - eo) * w * 0.14,
        dy: 0,
        sc: 1,
        rot: dir * (1 - eo) * 0.04,
        reveal: 1,
        cursor: false,
      };
    }
    if (animKind === 'glowPulse') {
      const pulse = 1 + Math.sin(elapsed * 4.2) * 0.025;
      return {
        a: eo * exitAlpha,
        dx: 0,
        dy: (1 - eo) * (rowIdx - 1) * 14,
        sc: (rowIdx === 1 ? 1.45 - 0.45 * eo : 0.85 + 0.15 * eo) * pulse,
        rot: 0,
        reveal: 1,
        cursor: false,
        pulse,
      };
    }
    if (animKind === 'fadeReveal') {
      const slowT = clamp01((elapsed - rowIdx * 0.15) / 0.45);
      const slowEo = easeOutCubic(slowT);
      return {
        a: slowEo * exitAlpha,
        dx: 0,
        dy: (1 - slowEo) * 16,
        sc: 1,
        rot: 0,
        reveal: 1,
        cursor: false,
      };
    }
    if (animKind === 'kinetic') {
      if (rowIdx === 0) {
        const typeT = clamp01(elapsed / 0.32);
        return { a: clamp01(elapsed / 0.08) * exitAlpha, dx: 0, dy: 0, sc: 1, rot: 0, reveal: typeT, cursor: typeT < 1 };
      }
      if (rowIdx === 1) {
        const kt = clamp01((elapsed - 0.12) / 0.36);
        const keb = easeOutBack(kt);
        return { a: clamp01(kt * 2) * exitAlpha, dx: 0, dy: (1 - keb) * -28, sc: 0.55 + 0.45 * keb, rot: (1 - easeOutCubic(kt)) * -0.09, reveal: 1, cursor: false };
      }
      const bt = clamp01((elapsed - 0.28) / 0.3);
      const beo = easeOutCubic(bt);
      return { a: beo * exitAlpha, dx: 0, dy: (1 - beo) * 18, sc: 0.8 + 0.2 * beo, rot: 0, reveal: 1, cursor: false };
    }
    if (animKind === 'fade') {
      const ft = clamp01((elapsed - rowIdx * 0.08) / 0.4);
      return { a: easeOutCubic(ft) * exitAlpha, dx: 0, dy: 0, sc: 1, rot: 0, reveal: 1, cursor: false };
    }
    if (animKind === 'counterPop') {
      const tickPulse = rowIdx === 1 && counterProgress < 0.99 ? 1 + Math.sin(elapsed * 26) * 0.035 : 1;
      const finishPop = rowIdx === 1 && counterProgress >= 0.96 ? 1 + Math.sin(clamp01((counterProgress - 0.96) / 0.04) * Math.PI) * 0.14 : 1;
      return {
        a: clamp01(t * 2.4) * exitAlpha,
        dx: 0,
        dy: rowIdx === 0 ? (1 - eo) * -16 : rowIdx === 2 ? (1 - eo) * 16 : (1 - eb) * 12,
        sc: (rowIdx === 1 ? (0.55 + eb * 0.45) * tickPulse * finishPop : 0.88 + eo * 0.12),
        rot: 0,
        reveal: 1,
        cursor: false,
      };
    }
    if (animKind === 'odometerRoll') {
      const rollPhase = rowIdx === 1 && counterProgress < 0.98 ? ((elapsed * 14) % 1) : 0;
      const microRollY = rowIdx === 1 && counterProgress < 0.98 ? (0.5 - rollPhase) * 6 : 0;
      return {
        a: clamp01(t * 2.5) * exitAlpha,
        dx: 0,
        dy: (1 - eo) * 26 + microRollY,
        sc: rowIdx === 1 ? 0.9 + eo * 0.1 : 0.92 + eo * 0.08,
        rot: 0,
        reveal: 1,
        cursor: false,
      };
    }
    if (animKind === 'neonPulse') {
      const pulse = 1 + Math.sin(elapsed * 9) * 0.045;
      return {
        a: clamp01(t * 2.2) * exitAlpha,
        dx: 0,
        dy: (1 - eo) * (rowIdx - 1) * 16,
        sc: (rowIdx === 1 ? (0.65 + eb * 0.35) * pulse : 0.88 + eo * 0.12),
        rot: 0,
        reveal: 1,
        cursor: false,
        pulse,
      };
    }
    if (animKind === 'impactSlam') {
      const slamSc = rowIdx === 1 ? (t < 1 ? 1.85 - 0.85 * eb : 1 + (counterProgress >= 0.95 ? Math.sin(clamp01((counterProgress - 0.95) / 0.05) * Math.PI) * 0.16 : 0)) : 0.9 + eo * 0.1;
      return {
        a: clamp01(t * 3) * exitAlpha,
        dx: 0,
        dy: rowIdx === 1 ? (1 - eo) * -20 : (1 - eo) * 14,
        sc: slamSc,
        rot: rowIdx === 1 ? (1 - eo) * -0.05 : 0,
        reveal: 1,
        cursor: false,
      };
    }
    if (animKind === 'zoomOut') {
      return {
        a: eo * exitAlpha,
        dx: 0,
        dy: 0,
        sc: 1.75 - 0.75 * eo,
        rot: 0,
        reveal: 1,
        cursor: false,
      };
    }
    // Default 'pop'
    return {
      a: clamp01(t * 2.2) * exitAlpha,
      dx: 0,
      dy: rowIdx === 0 ? (1 - eo) * -22 : rowIdx === 2 ? (1 - eo) * 22 : 0,
      sc: rowIdx === 1 ? 0.45 + eb * 0.55 : 0.85 + eo * 0.15,
      rot: 0,
      reveal: 1,
      cursor: false,
    };
  };

  const rTop = rowState(0);
  const rMain = rowState(1);
  const rBot = rowState(2);

  const topScale = Math.max(0.35, Math.min(3.0, Number(topSizePct || 100) / 100));
  const mainScale = Math.max(0.35, Math.min(3.0, Number(mainSizePct || 100) / 100));
  const botScale = Math.max(0.35, Math.min(3.0, Number(bottomSizePct || 100) / 100));
  const topSz = Math.max(10, Math.round(fontSize * 0.62 * topScale));
  const mainSz = Math.max(14, Math.round(fontSize * 1.48 * mainScale));
  const botSz = Math.max(10, Math.round(fontSize * 0.72 * botScale));
  const topOffsetY = -(mainSz * 0.52 + topSz * 0.64);
  const botOffsetY = mainSz * 0.52 + botSz * 0.62;

  const isEditorial = style === 'Pangea Editorial';
  const isCian = style === 'Pangea Cian Glow' || style === 'Contador Odómetro';
  const isDorado = style === 'Pangea Dorado' || style === 'Contador Impacto';
  const isTrazo = style === 'Pangea Trazo';
  const isAmbar = style === 'Pangea Ámbar';
  const isCounterGreen = style === 'Pangea Contador';
  const isCounterNeon = style === 'Contador Neón';
  const isCounterImpact = style === 'Contador Impacto';

  const defaultMainFam = isEditorial ? 'Georgia, serif' : style === 'Contador Odómetro' ? 'ui-monospace, SFMono-Regular, Menlo, monospace' : 'system-ui, sans-serif';
  const defaultBotFam = (isDorado || isTrazo || isCian) ? 'Georgia, serif' : 'system-ui, sans-serif';
  const fTop = topFont || (isEditorial ? 'Georgia, serif' : 'system-ui, sans-serif');
  const fMain = mainFont || defaultMainFam;
  const fBot = bottomFont || defaultBotFam;

  const cTop = topColor || '#ffffff';
  const cMain = mainColor || (isCounterGreen ? '#4ade80' : isCounterNeon ? '#f472b6' : isCounterImpact ? '#facc15' : isCian ? '#38bdf8' : isEditorial ? '#fb923c' : isAmbar ? '#f59e0b' : '#ffffff');
  const cBot = bottomColor || (isDorado ? '#f59e0b' : isCounterNeon ? '#22d3ee' : '#ffffff');

  const sliceText = (txt, rs) => {
    if (rs.reveal >= 0.999) return txt;
    const count = Math.max(0, Math.round(txt.length * rs.reveal));
    const sliced = txt.slice(0, count);
    return rs.cursor && count < txt.length ? `${sliced}|` : sliced;
  };

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (bgOn) {
    const clean = String(bgColor || '#0c0a0b').replace('#', '');
    const r = parseInt(clean.slice(0, 2), 16) || 0;
    const g = parseInt(clean.slice(2, 4), 16) || 0;
    const b = parseInt(clean.slice(4, 6), 16) || 0;
    ctx.font = `900 ${mainSz}px ${fMain}`;
    const mw = ctx.measureText(lMain || lTop || lBot).width;
    const boxW = Math.min(w * 0.92, Math.max(mw, minDim * 0.36) + padX * 2.2);
    const boxH = (lTop ? topSz : 0) + (lMain ? mainSz : 0) + (lBot ? botSz : 0) + padY * 2.4;
    ctx.save();
    ctx.globalAlpha = Math.max(rTop.a, rMain.a, rBot.a);
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, Number(bgOpacity ?? 0.74)))})`;
    ctx.beginPath();
    ctx.roundRect(x - boxW / 2, y - boxH / 2, boxW, boxH, 10);
    ctx.fill();
    ctx.restore();
  }

  ctx.translate(x, y);

  if (shadowOn !== false) {
    ctx.shadowColor = shadowColor || 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = Math.max(0, Number(shadowBlur ?? 8));
  } else {
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
  }

  if (lTop && rTop.a > 0.01) {
    const txtTop = sliceText(lTop, rTop);
    if (txtTop) {
      ctx.save();
      ctx.globalAlpha = rTop.a;
      ctx.translate(rTop.dx, topOffsetY + rTop.dy);
      if (rTop.rot) ctx.rotate(rTop.rot);
      ctx.scale(rTop.sc, rTop.sc);
      ctx.font = `${isEditorial ? 'italic 600' : '600'} ${topSz}px ${fTop}`;
      ctx.fillStyle = cTop;
      ctx.fillText(txtTop, 0, 0, w * 0.88);
      ctx.restore();
    }
  }

  if (lMain && rMain.a > 0.01) {
    const txtMain = sliceText(lMain, rMain);
    if (txtMain) {
      ctx.save();
      ctx.globalAlpha = rMain.a;
      ctx.translate(rMain.dx, rMain.dy);
      if (rMain.rot) ctx.rotate(rMain.rot);
      ctx.scale(rMain.sc, rMain.sc);
      ctx.font = `${isTrazo || isAmbar ? 'italic 900' : '900'} ${mainSz}px ${fMain}`;
      if ((isCian || isAmbar || isCounterGreen || isCounterNeon || isCounterImpact) && shadowOn !== false) {
        const pulseGlow = rMain.pulse ? 1 + (rMain.pulse - 1) * 8 : 1;
        ctx.shadowColor = cMain;
        ctx.shadowBlur = Math.max(14, Number(shadowBlur ?? 12) * 1.8 * pulseGlow);
      }
      if (isCounterImpact) {
        // Animated progress bar right under the milestone counter
        const barW = Math.min(w * 0.62, Math.max(140, mainSz * 4.2));
        const barH = Math.max(5, Math.round(mainSz * 0.11));
        const barY = mainSz * 0.52;
        ctx.save();
        ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.beginPath();
        ctx.roundRect(-barW / 2, barY, barW, barH, barH / 2);
        ctx.fill();
        ctx.fillStyle = cMain;
        ctx.beginPath();
        ctx.roundRect(-barW / 2, barY, Math.max(barH, barW * counterProgress), barH, barH / 2);
        ctx.fill();
        ctx.restore();
      }
      if (isTrazo || isAmbar) {
        ctx.lineWidth = Math.max(2, Math.round(mainSz * 0.055));
        ctx.strokeStyle = cMain;
        ctx.strokeText(txtMain, 0, 0, w * 0.9);
        if (isAmbar) {
          ctx.fillStyle = 'rgba(245, 158, 11, 0.16)';
          ctx.fillText(txtMain, 0, 0, w * 0.9);
        }
      } else {
        if (shadowOn !== false) {
          ctx.lineWidth = Math.max(2, Math.round(mainSz * 0.08));
          ctx.strokeStyle = shadowColor || 'rgba(0,0,0,0.85)';
          ctx.strokeText(txtMain, 0, 0, w * 0.9);
        }
        ctx.fillStyle = cMain;
        ctx.fillText(txtMain, 0, 0, w * 0.9);
      }
      ctx.restore();
    }
  }

  if (lBot && rBot.a > 0.01) {
    const txtBot = sliceText(lBot, rBot);
    if (txtBot) {
      ctx.save();
      ctx.globalAlpha = rBot.a;
      ctx.translate(rBot.dx, botOffsetY + rBot.dy);
      if (rBot.rot) ctx.rotate(rBot.rot);
      ctx.scale(rBot.sc, rBot.sc);
      const botItalic = isDorado || isTrazo || isCian;
      ctx.font = `${botItalic ? 'italic 700' : '700'} ${botSz}px ${fBot}`;
      ctx.fillStyle = cBot;
      ctx.fillText(txtBot, 0, 0, w * 0.88);
      ctx.restore();
    }
  }

  ctx.restore();
}
