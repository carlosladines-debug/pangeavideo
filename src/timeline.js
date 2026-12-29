/**
 * Non-linear multi-clip Timeline data model & pure operations.
 * Supports free horizontal positioning (startSec — including past the original
 * video's duration with clean gaps), splitting at playhead, edge trimming,
 * drag-reordering, snap-to-edge, closing gaps, duplicating, and deleting.
 */

const CLIP_PALETTE = [
  '#ed2f00',
  '#2d8cf0',
  '#2eb872',
  '#d97706',
  '#9333ea',
  '#0891b2',
  '#e11d48',
  '#65a30d',
  '#0284c7',
  '#c026d3',
  '#ea580c',
  '#0d9488',
];

let clipSeq = 1;
let colorSeq = 0;

export function createTimelineClip({
  file = null,
  url = '',
  name = 'Clip',
  duration = 0,
  inSec = 0,
  outSec = null,
  startSec = 0,
  color = null,
  id = null,
  trackId = 'V1',
  mediaId = null,
  mediaKind = 'video',
  settings = null,
  volume = 100,
  muted = false,
  subjectTrack = null,
  linkedClipId = null,
  isLinkedAudio = false,
  transitionIn = null,
  transitionOut = null,
  seamTrimmedIn = false,
  seamTrimmedOut = false,
}) {
  const safeDur = Math.max(0.1, Number(duration) || 0.1);
  const safeIn = Math.max(0, Math.min(safeDur - 0.1, Number(inSec) || 0));
  const rawOut = outSec === null || outSec === undefined ? safeDur : Number(outSec);
  const safeOut = Math.max(safeIn + 0.1, Math.min(safeDur, Number.isFinite(rawOut) ? rawOut : safeDur));
  const safeStart = Math.max(0, Number(startSec) || 0);
  if (id) {
    const match = /^clip_(\d+)/.exec(String(id));
    if (match) {
      const n = parseInt(match[1], 10);
      if (Number.isFinite(n)) clipSeq = Math.max(clipSeq, n + 1);
    }
  }
  const assignedId = id || `clip_${clipSeq++}_${Math.random().toString(36).slice(2, 6)}`;
  const assignedColor = color || CLIP_PALETTE[colorSeq++ % CLIP_PALETTE.length];
  return {
    id: assignedId,
    file,
    url,
    name: String(name || 'Clip'),
    duration: safeDur,
    inSec: Number(safeIn.toFixed(3)),
    outSec: Number(safeOut.toFixed(3)),
    startSec: Number(safeStart.toFixed(3)),
    color: assignedColor,
    trackId: String(trackId || (mediaKind === 'audio' ? 'A1' : 'V1')),
    mediaId: mediaId || null,
    mediaKind: mediaKind === 'audio' ? 'audio' : 'video',
    settings: settings ? { ...settings } : null,
    volume: Number.isFinite(Number(volume)) ? Math.max(0, Math.min(200, Number(volume))) : 100,
    muted: Boolean(muted),
    subjectTrack: subjectTrack || null,
    linkedClipId: linkedClipId || null,
    isLinkedAudio: Boolean(isLinkedAudio),
    transitionIn: transitionIn ? { ...transitionIn } : null,
    transitionOut: transitionOut ? { ...transitionOut } : null,
    seamTrimmedIn: Boolean(seamTrimmedIn),
    seamTrimmedOut: Boolean(seamTrimmedOut),
  };
}

export function getClipSpan(clip) {
  if (!clip) return 0;
  return Math.max(0.05, Number(clip.outSec) - Number(clip.inSec));
}

export function getClipEndSec(clip) {
  if (!clip) return 0;
  return (Number(clip.startSec) || 0) + getClipSpan(clip);
}

/**
 * Ensures clips stay ordered by startSec with zero overlaps.
 */
export function normalizeTimelineClips(clips) {
  if (!Array.isArray(clips)) return [];
  const sorted = [...clips].sort((a, b) => (a.startSec || 0) - (b.startSec || 0));
  let prevEnd = 0;
  return sorted.map((clip) => {
    const safeStart = Math.max(prevEnd, Math.max(0, Number(clip.startSec) || 0));
    const normalized = { ...clip, startSec: Number(safeStart.toFixed(3)) };
    prevEnd = getClipEndSec(normalized);
    return normalized;
  });
}

/**
 * Packs clips tightly back-to-back from t = 0 with no gaps.
 */
export function packTimelineClips(clips) {
  if (!Array.isArray(clips)) return [];
  let cursor = 0;
  return clips.map((clip) => {
    const packed = { ...clip, startSec: Number(cursor.toFixed(3)) };
    cursor += getClipSpan(packed);
    return packed;
  });
}

/**
 * Total playable duration of the timeline (end of the last clip).
 */
export function getTimelineDuration(clips) {
  if (!Array.isArray(clips) || clips.length === 0) return 0;
  return clips.reduce((maxEnd, c) => Math.max(maxEnd, getClipEndSec(c)), 0);
}

/**
 * Resolves any timeline timestamp (0 .. totalDuration) to either an active clip
 * or a gap between clips ({ isGap: true, nextClipIndex, nextClipStart }).
 */
export function resolveTimelinePosition(clips, timelineSec = 0) {
  if (!Array.isArray(clips) || clips.length === 0) return null;
  const total = getTimelineDuration(clips);
  const rawT = Math.max(0, Number(timelineSec) || 0);
  if (rawT > total + 0.0005) {
    return {
      isGap: true,
      clip: null,
      clipIndex: -1,
      nextClipIndex: -1,
      nextClipStart: total,
      sourceTime: 0,
    };
  }
  const t = Math.min(total, rawT);

  for (let i = 0; i < clips.length; i++) {
    const clip = clips[i];
    const start = Number(clip.startSec) || 0;
    const end = start + getClipSpan(clip);
    const hasNextSameTrack = i < clips.length - 1;
    const withinEnd = hasNextSameTrack ? t < end - 0.0005 : t <= end + 0.0005;
    if (t >= start - 0.0005 && withinEnd) {
      const offsetInClip = Math.max(0, Math.min(getClipSpan(clip), t - start));
      return {
        isGap: false,
        clip,
        clipIndex: i,
        clipStartOnTimeline: start,
        clipEndOnTimeline: end,
        offsetInClip,
        sourceTime: Math.min(clip.outSec, clip.inSec + offsetInClip),
      };
    }
    if (t < start) {
      return {
        isGap: true,
        clip: null,
        clipIndex: -1,
        nextClipIndex: i,
        nextClipStart: start,
        sourceTime: 0,
      };
    }
  }

  return {
    isGap: true,
    clip: null,
    clipIndex: -1,
    nextClipIndex: -1,
    nextClipStart: total,
    sourceTime: 0,
  };
}

/**
 * Converts a clip index + sourceTime into composed timeline seconds.
 */
export function sourceTimeToTimelineSec(clips, clipIndex, sourceTime) {
  if (!Array.isArray(clips) || clipIndex < 0 || clipIndex >= clips.length) return 0;
  const clip = clips[clipIndex];
  const offset = Math.max(0, Math.min(getClipSpan(clip), (Number(sourceTime) || clip.inSec) - clip.inSec));
  return (Number(clip.startSec) || 0) + offset;
}

/**
 * Moves a clip freely to desiredStartSec on the timeline (including beyond the original video's duration!),
 * snapping magnetically to 0 or adjacent clip edges within snapThresholdSec and preventing overlap.
 */
export function moveTimelineClipToTime(clips, clipId, desiredStartSec, snapThresholdSec = 0.22) {
  const idx = clips.findIndex((c) => c.id === clipId);
  if (idx < 0) return [...clips];

  const moving = clips[idx];
  const span = getClipSpan(moving);
  const others = clips.filter((c) => c.id !== clipId).sort((a, b) => a.startSec - b.startSec);

  let targetStart = Math.max(0, Number(desiredStartSec) || 0);

  // Magnetic snap to t = 0 and neighbor clip edges
  const snapPoints = [0];
  for (const o of others) {
    snapPoints.push(o.startSec, getClipEndSec(o));
  }
  for (const pt of snapPoints) {
    if (Math.abs(targetStart - pt) <= snapThresholdSec) {
      targetStart = pt;
      break;
    }
    if (Math.abs(targetStart + span - pt) <= snapThresholdSec && pt - span >= 0) {
      targetStart = pt - span;
      break;
    }
  }

  // Resolve collisions cleanly: if targetStart overlaps an existing clip, place right after or before it,
  // or push subsequent clips rightward when inserting between them.
  const placed = { ...moving, startSec: Number(Math.max(0, targetStart).toFixed(3)) };

  // Find insertion order by midpoint so dragging past another clip naturally swaps/inserts
  const placedMid = placed.startSec + span * 0.5;
  const combined = [...others];
  let insertIdx = combined.length;
  for (let i = 0; i < combined.length; i++) {
    const oMid = combined[i].startSec + getClipSpan(combined[i]) * 0.5;
    if (placedMid < oMid) {
      insertIdx = i;
      break;
    }
  }
  combined.splice(insertIdx, 0, placed);

  // Prevent overlap with previous clip
  if (insertIdx > 0) {
    const prevEnd = getClipEndSec(combined[insertIdx - 1]);
    if (combined[insertIdx].startSec < prevEnd) {
      combined[insertIdx] = { ...combined[insertIdx], startSec: Number(prevEnd.toFixed(3)) };
    }
  }

  // Ripple-push any overlapping clips to the right while preserving intentional gaps
  for (let i = insertIdx + 1; i < combined.length; i++) {
    const prevEnd = getClipEndSec(combined[i - 1]);
    if (combined[i].startSec < prevEnd) {
      combined[i] = { ...combined[i], startSec: Number(prevEnd.toFixed(3)) };
    }
  }

  return combined;
}

/**
 * Places a clip at exact targetStartSec on a track, trimming or deleting any
 * overlapped portions of existing clips on that same track (true NLE overwrite).
 */
export function overwritePlaceClipOnTrack(clips, movingClip, targetStartSec, minRemainSec = 0.15) {
  if (!movingClip) return clips || [];
  const start = Number(Math.max(0, Number(targetStartSec) || 0).toFixed(3));
  const span = getClipSpan(movingClip);
  const end = Number((start + span).toFixed(3));
  const placed = { ...movingClip, startSec: start };

  const result = [];
  const removedIds = [];
  const trimmedIds = [];

  for (const c of clips || []) {
    if (c.id === movingClip.id) continue;
    const cStart = Number(c.startSec) || 0;
    const cEnd = getClipEndSec(c);

    // Disjoint: keep untouched
    if (cEnd <= start + 0.001 || cStart >= end - 0.001) {
      result.push({ ...c });
      continue;
    }

    // Completely covered by [start, end]: delete
    if (cStart >= start - 0.001 && cEnd <= end + 0.001) {
      removedIds.push(c.id);
      continue;
    }

    // Surrounds [start, end]: split into left remnant + right remnant
    if (cStart < start && cEnd > end) {
      const leftDur = start - cStart;
      const rightDur = cEnd - end;
      if (leftDur >= minRemainSec) {
        result.push({
          ...c,
          outSec: Number((c.inSec + leftDur).toFixed(3)),
        });
        trimmedIds.push(c.id);
      } else {
        removedIds.push(c.id);
      }
      if (rightDur >= minRemainSec) {
        const rightIn = c.inSec + (end - cStart);
        result.push(
          createTimelineClip({
            file: c.file,
            url: c.url,
            name: c.name,
            duration: c.duration,
            inSec: Number(rightIn.toFixed(3)),
            outSec: c.outSec,
            startSec: end,
            color: c.color,
            trackId: c.trackId,
            mediaId: c.mediaId,
            mediaKind: c.mediaKind,
            settings: c.settings,
            volume: c.volume,
            muted: c.muted,
            subjectTrack: c.subjectTrack,
            isLinkedAudio: c.isLinkedAudio,
          })
        );
      }
      continue;
    }

    // Overlaps left side of [start, end]: trim tail to end at `start`
    if (cStart < start && cEnd > start) {
      const keepDur = start - cStart;
      if (keepDur >= minRemainSec) {
        result.push({
          ...c,
          outSec: Number((c.inSec + keepDur).toFixed(3)),
        });
        trimmedIds.push(c.id);
      } else {
        removedIds.push(c.id);
      }
      continue;
    }

    // Overlaps right side of [start, end]: trim head to start at `end`
    if (cStart >= start && cStart < end && cEnd > end) {
      const cutAmt = end - cStart;
      const keepDur = cEnd - end;
      if (keepDur >= minRemainSec) {
        result.push({
          ...c,
          inSec: Number((c.inSec + cutAmt).toFixed(3)),
          startSec: end,
        });
        trimmedIds.push(c.id);
      } else {
        removedIds.push(c.id);
      }
    }
  }

  result.push(placed);
  result.sort((a, b) => (a.startSec || 0) - (b.startSec || 0));
  return { clips: result, removedIds, trimmedIds };
}

/**
 * Splits the clip at timelineSec into two contiguous clips preserving positions.
 */
export function splitClipAtTimelineTime(clips, timelineSec, minSegmentSec = 0.15) {
  const pos = resolveTimelinePosition(clips, timelineSec);
  if (!pos || pos.isGap || !pos.clip) return null;

  const { clip, clipIndex, sourceTime, offsetInClip } = pos;
  if (sourceTime - clip.inSec < minSegmentSec || clip.outSec - sourceTime < minSegmentSec) {
    return null;
  }

  const cut = Number(sourceTime.toFixed(3));
  const left = { ...clip, outSec: cut };
  const right = createTimelineClip({
    file: clip.file,
    url: clip.url,
    name: clip.name,
    duration: clip.duration,
    inSec: cut,
    outSec: clip.outSec,
    startSec: Number((clip.startSec + offsetInClip).toFixed(3)),
    color: clip.color,
    trackId: clip.trackId,
    mediaId: clip.mediaId,
    mediaKind: clip.mediaKind,
    settings: clip.settings,
    volume: clip.volume,
    muted: clip.muted,
    subjectTrack: clip.subjectTrack,
    isLinkedAudio: clip.isLinkedAudio,
  });

  const next = [...clips];
  next.splice(clipIndex, 1, left, right);
  return { clips: next, leftId: left.id, rightId: right.id };
}

/**
 * Moves a clip from fromIndex to toIndex and repacks cleanly.
 */
export function reorderTimelineClips(clips, fromIndex, toIndex) {
  if (!Array.isArray(clips) || clips.length < 2) return clips ? [...clips] : [];
  if (fromIndex < 0 || fromIndex >= clips.length || toIndex < 0 || toIndex >= clips.length || fromIndex === toIndex) {
    return [...clips];
  }
  const next = [...clips];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return packTimelineClips(next);
}

/**
 * Trims a clip's inSec or outSec safely while enforcing minimum clip duration.
 * Trimming the left edge advances startSec so the clip's right edge stays anchored!
 */
export function trimTimelineClip(clips, clipId, { inSec, outSec }, minSegmentSec = 0.2) {
  const idx = clips.findIndex((c) => c.id === clipId);
  if (idx < 0) return [...clips];

  const prevEnd = idx > 0 ? getClipEndSec(clips[idx - 1]) : 0;
  const clip = clips[idx];
  let nextIn = inSec !== undefined ? Number(inSec) : clip.inSec;
  let nextOut = outSec !== undefined ? Number(outSec) : clip.outSec;
  let nextStart = Number(clip.startSec) || 0;

  nextIn = Math.max(0, Math.min(clip.duration - minSegmentSec, nextIn));
  nextOut = Math.max(minSegmentSec, Math.min(clip.duration, nextOut));

  if (inSec !== undefined) {
    if (nextIn > nextOut - minSegmentSec) {
      nextIn = Math.max(0, nextOut - minSegmentSec);
    }
    const deltaIn = nextIn - clip.inSec;
    const candidateStart = nextStart + deltaIn;
    if (candidateStart < prevEnd) {
      const clampedDelta = prevEnd - nextStart;
      nextIn = Math.max(0, clip.inSec + clampedDelta);
      nextStart = prevEnd;
    } else {
      nextStart = candidateStart;
    }
  }

  if (outSec !== undefined && nextOut < nextIn + minSegmentSec) {
    nextOut = Math.min(clip.duration, nextIn + minSegmentSec);
  }

  const next = clips.map((c, i) =>
    i === idx
      ? {
          ...c,
          inSec: Number(nextIn.toFixed(3)),
          outSec: Number(nextOut.toFixed(3)),
          startSec: Number(Math.max(0, nextStart).toFixed(3)),
        }
      : { ...c }
  );

  // Push subsequent clips rightward only if the trimmed right edge grows into them
  for (let i = idx + 1; i < next.length; i++) {
    const pEnd = getClipEndSec(next[i - 1]);
    if (next[i].startSec < pEnd) {
      next[i].startSec = Number(pEnd.toFixed(3));
    }
  }
  return next;
}

/**
 * Duplicates a clip right after itself on the timeline.
 */
export function duplicateTimelineClip(clips, clipId) {
  const idx = clips.findIndex((c) => c.id === clipId);
  if (idx < 0) return { clips: [...clips], newClipId: null };
  const orig = clips[idx];
  const copyStart = getClipEndSec(orig);
  const copy = createTimelineClip({
    file: orig.file,
    url: orig.url,
    name: orig.name,
    duration: orig.duration,
    inSec: orig.inSec,
    outSec: orig.outSec,
    startSec: copyStart,
    color: orig.color,
    trackId: orig.trackId,
    mediaId: orig.mediaId,
    mediaKind: orig.mediaKind,
    settings: orig.settings,
    volume: orig.volume,
    muted: orig.muted,
    subjectTrack: orig.subjectTrack,
    isLinkedAudio: orig.isLinkedAudio,
  });
  const next = [...clips];
  next.splice(idx + 1, 0, copy);
  return { clips: normalizeTimelineClips(next), newClipId: copy.id };
}

/**
 * Deletes a clip by ID (keeps at least 1 clip so the editor always has content).
 */
export function deleteTimelineClip(clips, clipId) {
  if (!Array.isArray(clips) || clips.length <= 1) return { clips: [...clips], deleted: false };
  const next = clips.filter((c) => c.id !== clipId);
  return { clips: next, deleted: next.length < clips.length };
}

// === Multi-track (canales Video/Audio con Bloquear / Ocultar / Silenciar) ===

export function createTimelineTrack({
  id,
  kind = 'video',
  name,
  locked = false,
  hidden = false,
  muted = false,
}) {
  const safeKind = kind === 'audio' ? 'audio' : 'video';
  return {
    id: String(id || (safeKind === 'audio' ? 'A1' : 'V1')),
    kind: safeKind,
    name: String(name || (safeKind === 'audio' ? 'Audio 1' : 'Video 1')),
    locked: Boolean(locked),
    hidden: Boolean(hidden),
    muted: Boolean(muted),
  };
}

export function createDefaultTracks() {
  return [
    createTimelineTrack({ id: 'V1', kind: 'video', name: 'Video 1' }),
    createTimelineTrack({ id: 'A1', kind: 'audio', name: 'Audio 1' }),
  ];
}

export function addTimelineTrack(tracks, kind = 'video') {
  const safeKind = kind === 'audio' ? 'audio' : 'video';
  const prefix = safeKind === 'audio' ? 'A' : 'V';
  const existing = (tracks || []).filter((t) => t.kind === safeKind);
  let idx = existing.length + 1;
  while ((tracks || []).some((t) => t.id === `${prefix}${idx}`)) {
    idx += 1;
  }
  const newTrack = createTimelineTrack({
    id: `${prefix}${idx}`,
    kind: safeKind,
    name: `${safeKind === 'audio' ? 'Audio' : 'Video'} ${idx}`,
  });
  const next = safeKind === 'video'
    ? [newTrack, ...(tracks || [])]
    : [...(tracks || []), newTrack];
  return { tracks: next, track: newTrack };
}

export function toggleTrackFlag(tracks, trackId, flag) {
  if (!['locked', 'hidden', 'muted'].includes(flag)) return tracks || [];
  return (tracks || []).map((t) => (t.id === trackId ? { ...t, [flag]: !t[flag] } : t));
}

export function removeTimelineTrack(tracks, clips, trackId) {
  const target = (tracks || []).find((t) => t.id === trackId);
  if (!target) return { tracks: tracks || [], clips: clips || [], removed: false };
  const sameKindCount = (tracks || []).filter((t) => t.kind === target.kind).length;
  if (sameKindCount <= 1) {
    return { tracks: tracks || [], clips: clips || [], removed: false };
  }
  const nextTracks = (tracks || []).filter((t) => t.id !== trackId);
  const nextClips = (clips || []).filter((c) => (c.trackId || 'V1') !== trackId);
  return { tracks: nextTracks, clips: nextClips, removed: true };
}

export function isTrackLocked(tracks, trackId) {
  const t = (tracks || []).find((tr) => tr.id === trackId);
  return Boolean(t?.locked);
}

export function getTrackClips(clips, trackId) {
  return normalizeTimelineClips((clips || []).filter((c) => (c.trackId || 'V1') === trackId));
}

export function moveClipToTrack(clips, tracks, clipId, targetTrackId, desiredStartSec = null) {
  const clip = (clips || []).find((c) => c.id === clipId);
  if (!clip) return clips || [];
  const srcTrackId = clip.trackId || 'V1';
  if (isTrackLocked(tracks, srcTrackId) || isTrackLocked(tracks, targetTrackId)) {
    return clips;
  }
  const targetTrack = (tracks || []).find((t) => t.id === targetTrackId);
  if (!targetTrack) return clips;
  const clipKind = clip.mediaKind === 'audio' ? 'audio' : 'video';
  if (targetTrack.kind !== clipKind) {
    return clips;
  }

  const start = desiredStartSec !== null && desiredStartSec !== undefined ? desiredStartSec : clip.startSec;
  const others = (clips || []).filter((c) => c.id !== clipId && (c.trackId || 'V1') === targetTrackId);
  const movedOthers = moveTimelineClipToTime(
    [...others, { ...clip, trackId: targetTrackId, startSec: start }],
    clipId,
    start
  );
  const untouched = (clips || []).filter((c) => c.id !== clipId && (c.trackId || 'V1') !== targetTrackId);
  return [...untouched, ...movedOthers];
}

/**
 * Resolves the topmost visible video clip at timelineSec across video tracks.
 * Tracks are ordered top-to-bottom (e.g. V2 above V1).
 */
export function resolveMultiTrackPosition(tracks, clips, timelineSec = 0) {
  const videoTracks = (tracks || []).filter((t) => t.kind === 'video' && !t.hidden);
  for (const track of videoTracks) {
    const tClips = getTrackClips(clips, track.id);
    if (!tClips.length) continue;
    const pos = resolveTimelinePosition(tClips, timelineSec);
    if (pos && !pos.isGap && pos.clip) {
      return { ...pos, track };
    }
  }
  return { isGap: true, clip: null, track: null, sourceTime: 0 };
}

/**
 * Resolves all active unmuted audio clips (and unmuted video clips) at timelineSec.
 */
export function resolveActiveAudioClips(tracks, clips, timelineSec = 0) {
  const active = [];
  for (const track of tracks || []) {
    if (track.muted || (track.kind === 'video' && track.hidden)) continue;
    const tClips = getTrackClips(clips, track.id);
    if (!tClips.length) continue;
    const pos = resolveTimelinePosition(tClips, timelineSec);
    if (pos && !pos.isGap && pos.clip) {
      active.push({ track, clip: pos.clip, sourceTime: pos.sourceTime });
    }
  }
  return active;
}

export function getMatchingAudioTrackId(videoTrackId = 'V1') {
  const m = String(videoTrackId || 'V1').match(/^V(\d+)$/i);
  return m ? `A${m[1]}` : 'A1';
}

export function ensureAudioTrackForVideoTrack(tracks, videoTrackId = 'V1') {
  const audioId = getMatchingAudioTrackId(videoTrackId);
  const exists = (tracks || []).some((t) => t.id === audioId);
  if (exists) return { tracks: tracks || [], audioTrackId: audioId };
  const num = audioId.slice(1) || '1';
  const newTrack = createTimelineTrack({
    id: audioId,
    kind: 'audio',
    name: `Audio ${num}`,
  });
  return { tracks: [...(tracks || []), newTrack], audioTrackId: audioId };
}

export function createLinkedVideoAudioPair(videoClipOptions, tracks = []) {
  const vTrackId = videoClipOptions.trackId || 'V1';
  const ensured = ensureAudioTrackForVideoTrack(tracks, vTrackId);
  const videoClip = createTimelineClip({
    ...videoClipOptions,
    trackId: vTrackId,
    mediaKind: 'video',
    isLinkedAudio: false,
  });
  const audioClip = createTimelineClip({
    file: videoClip.file,
    url: videoClip.url,
    name: `Audio · ${videoClip.name}`,
    duration: videoClip.duration,
    inSec: videoClip.inSec,
    outSec: videoClip.outSec,
    startSec: videoClip.startSec,
    color: videoClip.color,
    trackId: ensured.audioTrackId,
    mediaId: videoClip.mediaId,
    mediaKind: 'audio',
    volume: videoClip.volume,
    muted: videoClip.muted,
    linkedClipId: videoClip.id,
    isLinkedAudio: true,
  });
  videoClip.linkedClipId = audioClip.id;
  return { tracks: ensured.tracks, videoClip, audioClip };
}

export function syncLinkedAudioClip(clips, tracks, videoClipId) {
  const vClip = (clips || []).find((c) => c.id === videoClipId);
  if (!vClip || !vClip.linkedClipId) return { clips, tracks };
  const ensured = ensureAudioTrackForVideoTrack(tracks, vClip.trackId || 'V1');
  const nextClips = clips.map((c) =>
    c.id === vClip.linkedClipId
      ? {
          ...c,
          trackId: ensured.audioTrackId,
          startSec: vClip.startSec,
          inSec: vClip.inSec,
          outSec: vClip.outSec,
          duration: vClip.duration,
        }
      : c
  );
  return { clips: nextClips, tracks: ensured.tracks };
}

/**
 * Validates available non-destructive media handles for a transition without mutating clips.
 * Returns { ok, requiredSec, availableInSec, availableOutSec, availableMinSec, reason }.
 */
export function validateTransitionHandles(prevClip, nextClip, durationSec = 0.6) {
  const req = Math.max(0.1, Number(durationSec) || 0.6);
  const half = req / 2;
  const outAvail = prevClip
    ? Math.max(0, Number(prevClip.sourceDuration ?? prevClip.duration ?? 0) - Number(prevClip.outSec ?? prevClip.outPoint ?? prevClip.duration ?? 0))
    : Infinity;
  const inAvail = nextClip
    ? Math.max(0, Number(nextClip.inSec ?? nextClip.inPoint ?? 0))
    : Infinity;
  const minAvail = Math.min(outAvail, inAvail);
  if (prevClip && nextClip) {
    const ok = outAvail + 0.001 >= half && inAvail + 0.001 >= half;
    return {
      ok,
      requiredSec: half,
      availableOutSec: Number(outAvail.toFixed(2)),
      availableInSec: Number(inAvail.toFixed(2)),
      availableMinSec: Number(minAvail.toFixed(2)),
      reason: ok ? null : 'insufficient_handles',
    };
  }
  return {
    ok: true,
    requiredSec: req,
    availableOutSec: Number.isFinite(outAvail) ? Number(outAvail.toFixed(2)) : null,
    availableInSec: Number.isFinite(inAvail) ? Number(inAvail.toFixed(2)) : null,
    availableMinSec: Number.isFinite(minAvail) ? Number(minAvail.toFixed(2)) : null,
    reason: null,
  };
}
