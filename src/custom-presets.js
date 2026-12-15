const PRESETS_KEY = 'pangea_video_studio_custom_presets_v1';

export function loadCustomPresets(storage = globalThis.localStorage) {
  if (!storage) return [];
  try {
    const raw = storage.getItem(PRESETS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomPreset(name, settings, storage = globalThis.localStorage) {
  const cleanName = (name || '').trim() || `Preset ${loadCustomPresets(storage).length + 1}`;
  const list = loadCustomPresets(storage);
  const preset = {
    id: `cp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName.slice(0, 32),
    createdAt: new Date().toISOString(),
    settings: { ...settings },
  };
  list.unshift(preset);
  if (storage) {
    try {
      storage.setItem(PRESETS_KEY, JSON.stringify(list.slice(0, 24)));
    } catch {
      // Ignore quota errors
    }
  }
  return preset;
}

export function deleteCustomPreset(id, storage = globalThis.localStorage) {
  const list = loadCustomPresets(storage).filter((p) => p.id !== id);
  if (storage) {
    try {
      storage.setItem(PRESETS_KEY, JSON.stringify(list));
    } catch {
      // Ignore quota errors
    }
  }
  return list;
}
