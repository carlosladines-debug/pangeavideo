import { DEFAULT_SETTINGS } from './presets.js';

const STORAGE_KEY = 'pangea_video_studio_projects_v1';
const ACTIVE_KEY = 'pangea_video_studio_active_project_v1';

function createId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `proj_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function createEmptyProject(name = 'Proyecto sin título') {
  return {
    id: createId(),
    name,
    updatedAt: new Date().toISOString(),
    fileName: null,
    settings: { ...DEFAULT_SETTINGS },
    exportOptions: {
      resolution: 'source',
      format: 'mp4',
      quality: 'high',
    },
    tracks: [],
    clips: [],
    mediaAssets: [],
  };
}

export function loadProjects(storage = globalThis.localStorage) {
  if (!storage) return [];
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveProjects(projects, storage = globalThis.localStorage) {
  if (!storage) return false;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(projects.slice(0, 30)));
    return true;
  } catch {
    return false;
  }
}

export function upsertProject(project, storage = globalThis.localStorage) {
  const list = loadProjects(storage);
  const updated = {
    ...project,
    updatedAt: new Date().toISOString(),
  };
  const idx = list.findIndex((item) => item.id === updated.id);
  if (idx >= 0) {
    list[idx] = updated;
  } else {
    list.unshift(updated);
  }
  list.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  saveProjects(list, storage);
  if (storage) {
    try {
      storage.setItem(ACTIVE_KEY, updated.id);
    } catch {
      // Ignore storage quota errors
    }
  }
  return updated;
}

export function deleteProject(id, storage = globalThis.localStorage) {
  const list = loadProjects(storage).filter((item) => item.id !== id);
  saveProjects(list, storage);
  return list;
}

export function loadActiveProject(storage = globalThis.localStorage) {
  const list = loadProjects(storage);
  if (!list.length) {
    return upsertProject(createEmptyProject(), storage);
  }
  const activeId = storage?.getItem?.(ACTIVE_KEY);
  return list.find((item) => item.id === activeId) || list[0];
}

export const PANGEA_PROJECT_FORMAT = 'pangea-studio-project-v1';

/**
 * Serializes a complete local .pangea project file including all settings,
 * multi-track channels, clips, subject tracking, and attached media metadata.
 */
export function serializePangeaProject({
  project,
  settings,
  exportOptions,
  tracks = [],
  clips = [],
  mediaAssets = [],
  subjectTrack = null,
}) {
  const safeClips = (clips || []).map((c) => {
    const startVal = c.startSec ?? c.start ?? 0;
    const inVal = c.inSec ?? c.inPoint ?? 0;
    const outVal = c.outSec ?? c.outPoint ?? (inVal + (c.duration || 0));
    const kindVal = c.mediaKind || c.kind || 'video';
    const trackVal = c.trackId || c.track || (kindVal === 'audio' ? 'A1' : kindVal === 'subtitle' ? 'T1' : 'V1');
    return {
      id: c.id,
      trackId: trackVal,
      track: trackVal,
      mediaId: c.mediaId || null,
      mediaKind: kindVal === 'audio' ? 'audio' : kindVal === 'subtitle' ? 'subtitle' : kindVal === 'image' ? 'image' : 'video',
      kind: c.kind || kindVal,
      name: c.name,
      text: c.text ?? null,
      duration: c.duration,
      sourceDuration: c.sourceDuration ?? null,
      width: c.width || 0,
      height: c.height || 0,
      inSec: inVal,
      inPoint: inVal,
      outSec: outVal,
      outPoint: outVal,
      startSec: startVal,
      start: startVal,
      color: c.color,
      settings: c.settings ? { ...c.settings } : null,
      volume: c.volume ?? c.settings?.clipVol ?? 100,
      muted: Boolean(c.muted),
      subjectTrack: c.subjectTrack || null,
      linkedClipId: c.linkedClipId || null,
      isLinkedAudio: Boolean(c.isLinkedAudio),
      transitionIn: c.transitionIn || null,
      transitionOut: c.transitionOut || null,
      transitionDur: c.transitionDur ?? 0.6,
      transitionInDur: c.transitionInDur ?? c.transitionDur ?? 0.6,
      transitionOutDur: c.transitionOutDur ?? c.transitionDur ?? 0.6,
      seamTrimmedIn: Boolean(c.seamTrimmedIn),
      seamTrimmedOut: Boolean(c.seamTrimmedOut),
    };
  });

  return JSON.stringify(
    {
      format: PANGEA_PROJECT_FORMAT,
      appVersion: '2.0.0-lab',
      savedAt: new Date().toISOString(),
      project: {
        id: project?.id || createId(),
        name: project?.name || 'Proyecto Pangea',
        fileName: project?.fileName || null,
        aspect: project?.aspect || null,
        socialSafe: project?.socialSafe || null,
      },
      settings: settings || { ...DEFAULT_SETTINGS },
      exportOptions: exportOptions || {
        resolution: 'source',
        format: 'mp4',
        quality: 'high',
      },
      tracks: Array.isArray(tracks)
        ? tracks.map((t) => ({
            id: t.id,
            kind: t.kind,
            name: t.name,
            locked: Boolean(t.locked),
            hidden: Boolean(t.hidden),
            muted: Boolean(t.muted),
            solo: Boolean(t.solo),
          }))
        : [],
      clips: safeClips,
      mediaAssets: (mediaAssets || []).map((m) => ({
        id: m.id,
        kind: m.kind,
        name: m.name,
        size: m.size || 0,
        type: m.type || '',
        duration: m.duration || 0,
        width: m.width || 0,
        height: m.height || 0,
        thumbnailDataUrl: m.thumbnailDataUrl || null,
      })),
      subjectTrack: subjectTrack || null,
    },
    null,
    2
  );
}

export function parsePangeaProject(jsonText) {
  let parsed;
  try {
    parsed = JSON.parse(String(jsonText || ''));
  } catch {
    throw new Error('El archivo .pangea no es un JSON válido.');
  }
  if (!parsed || parsed.format !== PANGEA_PROJECT_FORMAT) {
    throw new Error('Formato de archivo .pangea no reconocido.');
  }
  return {
    project: parsed.project || createEmptyProject(),
    settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) },
    exportOptions: parsed.exportOptions || { resolution: 'source', format: 'mp4', quality: 'high' },
    tracks: Array.isArray(parsed.tracks) ? parsed.tracks : [],
    clips: Array.isArray(parsed.clips) ? parsed.clips : [],
    mediaAssets: Array.isArray(parsed.mediaAssets) ? parsed.mediaAssets : [],
    subjectTrack: parsed.subjectTrack || null,
  };
}
