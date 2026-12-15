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
