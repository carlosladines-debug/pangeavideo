import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_SETTINGS,
  computeEffectiveSettings,
  formatSliderValue,
  formatTime,
  temperatureToRgbMultipliers,
} from '../src/presets.js';
import { enhanceImageData } from '../src/enhancer.js';
import {
  detectDeviceLanguage,
  getInitialLanguage,
  t,
} from '../src/i18n.js';
import { analyzePcmSpeechRanges } from '../src/ai-audio-tools.js';
import { computeFrameDiffScore, interpolateStabilization } from '../src/ai-video-tools.js';
import { buildSubtitleBlocks, getActiveSubtitleAt } from '../src/subtitles.js';
import { validateTransitionHandles } from '../src/timeline.js';
import {
  applySubjectDeadzone,
  smoothSubjectKeyframes,
  interpolateSubjectTrack,
  mapStageClickToSourceUv,
} from '../src/subject-frame.js';
import {
  upsertTransformKeyframe,
  removeTransformKeyframeAt,
  interpolateClipTransform,
  upsertPropertyKeyframe,
  togglePropertyKeyframeAt,
  setSegmentEasing,
  interpolateClipVolume,
  solveCubicBezierY,
} from '../src/keyframes.js';
import { isMobilePhoneDevice } from '../src/mobile-guard.js';
import {
  getEffectivePlan,
  isTransitionAnnualOnly,
  isEffectAnnualOnly,
  isDynTextStyleAnnualOnly,
  isFilterAnnualOnly,
  isSfxAnnualOnly,
  MONTHLY_SFX,
} from '../src/plans.js';
import {
  SFX_CATALOG,
  synthesizeSfxBuffer,
  encodePcmToWavBytes,
} from '../src/sfx-library.js';
import {
  buildExportBaseName,
  computeTargetDimensions,
  computeUpscaleInfo,
  formatDateDDMMYY,
  formatResolutionTag,
  getNextExportIndex,
  pickSupportedMime,
  setNextExportIndex,
} from '../src/export-utils.js';
import {
  createEmptyProject,
  deleteProject,
  loadActiveProject,
  loadProjects,
  parsePangeaProject,
  serializePangeaProject,
  upsertProject,
} from '../src/projects.js';
import { parseCubeLut } from '../src/lut.js';
import {
  deleteCustomPreset,
  loadCustomPresets,
  saveCustomPreset,
} from '../src/custom-presets.js';
import {
  blendNaturalNeuralDetail,
  computeTileGrid,
  rgbaToNchwFloat32,
  writeNchwTileToRgba,
} from '../src/neural-upscaler.js';
import { GALLERY_TTL_MS, isGalleryExpired } from '../src/gallery.js';
import {
  computeStackedPeriodEnd,
  evaluateDeviceAccess,
  getMaxConcurrentDevices,
  isAdminUser,
  removeDeviceFromList,
  verifyPolarWebhookSignature,
} from '../api/_lib/supabase-admin.js';
import { createHmac } from 'node:crypto';
import {
  buildBrandThemeVars,
  extractDominantColorsFromRgba,
} from '../src/brand.js';
import {
  RELEASE_CHANGELOG,
  markChangelogSeen,
  shouldShowChangelog,
} from '../src/changelog.js';
import { snapVideoFps } from '../src/startup-check.js';
import {
  addTimelineTrack,
  createDefaultTracks,
  createLinkedVideoAudioPair,
  createTimelineClip,
  moveClipToTrack,
  overwritePlaceClipOnTrack,
  removeTimelineTrack,
  resolveActiveAudioClips,
  resolveMultiTrackPosition,
  syncLinkedAudioClip,
  toggleTrackFlag,
} from '../src/timeline.js';
import { encodeAnimatedGif } from '../src/gif-encoder.js';
import { formatRemainingMembership, getActiveSeason, getSeasonGreetings } from '../src/seasonal-badge.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test('computeEffectiveSettings combines sliders and CapCut/cinema look presets scaled by filterIntensity', () => {
  const noir = computeEffectiveSettings({
    ...DEFAULT_SETTINGS,
    filter: 'noir',
    filterIntensity: 100,
    contrast: 90,
  });
  assert.equal(noir.contrast, 100);
  assert.equal(noir.bwAmount, 1);
  assert.equal(noir.vignette, 34);

  const halfTeal = computeEffectiveSettings({
    ...DEFAULT_SETTINGS,
    filter: 'teal',
    filterIntensity: 50,
  });
  assert.equal(halfTeal.filterIntensity, 50);
  assert.ok(halfTeal.shadowsRgb[2] > 1.05, 'Teal shadows should shift cool/cyan');
  assert.ok(halfTeal.highlightsRgb[0] > 1.05, 'Teal highlights should shift warm/orange');

  const warm = computeEffectiveSettings({ ...DEFAULT_SETTINGS, temperature: 10000 });
  assert.equal(warm.temperature, 100);
});

test('temperatureToRgbMultipliers keeps neutral at 1.0 and shifts warm/cool cleanly', () => {
  const neutral = temperatureToRgbMultipliers(0);
  assert.deepEqual(neutral, [1, 1, 1]);

  const warm = temperatureToRgbMultipliers(80);
  assert.ok(warm[0] > 1 && warm[2] < 1);

  const cool = temperatureToRgbMultipliers(-80);
  assert.ok(cool[2] > 1 && cool[0] < 1);
});

test('formatSliderValue and formatTime handle edge cases', () => {
  assert.equal(formatSliderValue('temperature', 6500), '6500 K');
  assert.equal(formatSliderValue('sharpness', 38), '38');
  assert.equal(formatTime(0), '00:00');
  assert.equal(formatTime(NaN), '00:00');
  assert.equal(formatTime(125.9), '02:05');
});

test('enhanceImageData is deterministic (no alternate-frame flicker), denoises small noise, sharpens strong edges', () => {
  const width = 5;
  const height = 5;

  const makeEdgeBuffer = () => {
    const buf = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        const val = x >= 2 ? 180 : 60;
        buf[i] = val;
        buf[i + 1] = val;
        buf[i + 2] = val;
        buf[i + 3] = 255;
      }
    }
    return buf;
  };

  const frame1 = makeEdgeBuffer();
  const frame2 = makeEdgeBuffer();
  enhanceImageData(frame1, width, height, 60);
  enhanceImageData(frame2, width, height, 60);
  assert.deepEqual(frame1, frame2, 'Consecutive frames must render identically without flicker');

  const brightEdgeIdx = (2 * width + 2) * 4;
  const darkEdgeIdx = (2 * width + 1) * 4;
  assert.ok(frame1[brightEdgeIdx] > 180);
  assert.ok(frame1[darkEdgeIdx] < 60);

  const noisy = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < noisy.length; i += 4) {
    noisy[i] = 100;
    noisy[i + 1] = 100;
    noisy[i + 2] = 100;
    noisy[i + 3] = 255;
  }
  const centerIdx = (2 * width + 2) * 4;
  noisy[centerIdx] = 103;
  enhanceImageData(noisy, width, height, 80);
  assert.ok(noisy[centerIdx] < 103);
});

test('computeTargetDimensions guarantees even H.264-safe dimensions across aspect ratios', () => {
  assert.deepEqual(computeTargetDimensions(1920, 1080, 'source', 'source'), { width: 1920, height: 1080 });
  assert.deepEqual(computeTargetDimensions(1921, 1081, 'source', 'source'), { width: 1922, height: 1082 });
  assert.deepEqual(computeTargetDimensions(1920, 1080, '1080', '9:16'), { width: 1080, height: 1920 });
  assert.deepEqual(computeTargetDimensions(1920, 1080, '1080', '1:1'), { width: 1080, height: 1080 });
  assert.deepEqual(computeTargetDimensions(1920, 1080, '1080', '4:5'), { width: 1080, height: 1350 });
});

test('buildExportBaseName generates sequential Pangeast<N>_<Formato>_<diamesaño> naming format', () => {
  const sampleDate = new Date(2027, 11, 15); // 15 Dec 2027
  assert.equal(formatDateDDMMYY(sampleDate), '151227');
  assert.equal(formatResolutionTag('2160', 3840, 2160, 'mp4'), '4k');
  assert.equal(formatResolutionTag('1440', 2560, 1440, 'mp4'), '2k');
  assert.equal(formatResolutionTag('1080', 1080, 1920, 'mp4'), '1080p');
  assert.equal(formatResolutionTag('source', 1280, 720, 'mp4'), '720p');
  assert.equal(formatResolutionTag('1080', 1920, 1080, 'gif'), 'GIF');

  assert.equal(
    buildExportBaseName({
      exportIndex: 1,
      resolutionSetting: '2160',
      targetWidth: 3840,
      targetHeight: 2160,
      format: 'mp4',
      date: sampleDate,
    }),
    'Pangeast1_4k_151227'
  );
  assert.equal(
    buildExportBaseName({
      exportIndex: 2,
      resolutionSetting: '1080',
      targetWidth: 1080,
      targetHeight: 1920,
      format: 'webm',
      date: sampleDate,
    }),
    'Pangeast2_1080p_151227'
  );

  const storage = createMemoryStorage();
  assert.equal(getNextExportIndex(storage), 1);
  setNextExportIndex(3, storage);
  assert.equal(getNextExportIndex(storage), 3);
});

test('computeUpscaleInfo detects when target resolution exceeds imported video resolution', () => {
  const same = computeUpscaleInfo(1920, 1080, 'source');
  assert.equal(same.needsUpscale, false);
  assert.equal(same.factor, 1);

  const down = computeUpscaleInfo(3840, 2160, '1080');
  assert.equal(down.needsUpscale, false);

  const up4k = computeUpscaleInfo(1280, 720, '2160');
  assert.equal(up4k.needsUpscale, true);
  assert.equal(up4k.width, 3840);
  assert.equal(up4k.height, 2160);
  assert.equal(up4k.factor, 3);
});

test('parseCubeLut parses valid 3D .cube LUTs and rejects invalid ones', () => {
  const cubeText = `
    # Test 2x2x2 LUT
    TITLE "Cine Warm Test"
    LUT_3D_SIZE 2
    0.0 0.0 0.0
    1.0 0.0 0.0
    0.0 1.0 0.0
    1.0 1.0 0.0
    0.0 0.0 1.0
    1.0 0.0 1.0
    0.0 1.0 1.0
    1.0 1.0 1.0
  `;
  const parsed = parseCubeLut(cubeText);
  assert.equal(parsed.title, 'Cine Warm Test');
  assert.equal(parsed.size, 2);
  assert.equal(parsed.data.length, 2 * 2 * 2 * 4);
  assert.equal(parsed.data[4], 255); // second entry red = 255
  assert.equal(parsed.data[7], 255); // alpha = 255

  assert.throws(() => parseCubeLut('LUT_1D_SIZE 16\n0 0 0'), /3D/);
  assert.throws(() => parseCubeLut('LUT_3D_SIZE 2\n0 0 0'), /insuficientes/);
});

test('custom presets CRUD stores and deletes user presets locally', () => {
  const storage = createMemoryStorage();
  assert.equal(loadCustomPresets(storage).length, 0);
  const p = saveCustomPreset('Comercial Warm', { ...DEFAULT_SETTINGS, filter: 'golden' }, storage);
  assert.equal(loadCustomPresets(storage).length, 1);
  assert.equal(loadCustomPresets(storage)[0].name, 'Comercial Warm');
  deleteCustomPreset(p.id, storage);
  assert.equal(loadCustomPresets(storage).length, 0);
});

test('pickSupportedMime selects first supported candidate or returns null', () => {
  const mime = pickSupportedMime('mp4', (m) => m === 'video/mp4');
  assert.equal(mime, 'video/mp4');
  assert.equal(pickSupportedMime('mov', () => false), null);
});

test('local projects CRUD stores, activates, updates, and deletes projects', () => {
  const storage = createMemoryStorage();
  const active = loadActiveProject(storage);
  assert.equal(loadProjects(storage).length, 1);

  const p2 = upsertProject(createEmptyProject('Comercial Pangea'), storage);
  assert.equal(loadProjects(storage).length, 2);
  assert.equal(loadActiveProject(storage).id, p2.id);

  const remaining = deleteProject(p2.id, storage);
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].id, active.id);
});

test('neural upscaler tile grid and NCHW round-trip stitch seamlessly at 4x scale', () => {
  const tiles = computeTileGrid(300, 200, 192, 12);
  assert.equal(tiles.length, 4); // 2 cols x 2 rows
  assert.equal(tiles[0].padLeft, 0);
  assert.equal(tiles[1].padLeft, 12); // overlap padding on interior edge
  assert.equal(tiles[0].validW + tiles[1].validW, 300);
  assert.equal(tiles[0].validH + tiles[2].validH, 200);

  // Verify RGBA -> NCHW -> RGBA 4x tile stitching
  const srcRgba = new Uint8ClampedArray([
    255, 128, 64, 255,
    0, 255, 128, 255,
  ]);
  const nchw = rgbaToNchwFloat32(srcRgba, 2, 1);
  assert.equal(nchw.length, 6);
  assert.ok(Math.abs(nchw[0] - 1.0) < 0.01);
  assert.ok(Math.abs(nchw[2] - 128 / 255) < 0.01);

  const dstRgba = new Uint8ClampedArray(2 * 4 * 1 * 4 * 4);
  const fakeOut = new Float32Array(3 * 8 * 4).fill(0.5);
  writeNchwTileToRgba(
    fakeOut,
    8,
    4,
    { dstX: 0, dstY: 0, validW: 2, validH: 1, padLeft: 0, padTop: 0 },
    4,
    dstRgba,
    8
  );
  assert.equal(dstRgba[0], 128);
  assert.equal(dstRgba[3], 255);
});

test('blendNaturalNeuralDetail preserves original skin texture rather than overwriting 100% ceramic', () => {
  // Smooth skin patch where Real-ESRGAN over-smoothed to flat 150, while original had natural micro-texture (144..156)
  const w = 3;
  const h = 3;
  const neural = new Uint8ClampedArray(w * h * 4);
  const orig = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    neural[i * 4] = 150;
    neural[i * 4 + 1] = 120;
    neural[i * 4 + 2] = 100;
    neural[i * 4 + 3] = 255;

    const tex = i === 4 ? 160 : 146; // subtle pore texture in center
    orig[i * 4] = tex;
    orig[i * 4 + 1] = 120;
    orig[i * 4 + 2] = 100;
    orig[i * 4 + 3] = 255;
  }

  blendNaturalNeuralDetail(neural, orig, w, h, 0.55, 0);
  // Center pixel should retain natural skin micro-texture (> 152) rather than staying flat 150
  assert.ok(neural[4 * 4] > 152, `Expected preserved skin texture > 152, got ${neural[4 * 4]}`);
});

test('isGalleryExpired triggers auto-cleanup after prolonged tab closure (> 30 min)', () => {
  const now = 1_700_000_000_000;
  assert.equal(isGalleryExpired(now - 5 * 60 * 1000, now, GALLERY_TTL_MS), false);
  assert.equal(isGalleryExpired(now - 31 * 60 * 1000, now, GALLERY_TTL_MS), true);
  assert.equal(isGalleryExpired(0, now, GALLERY_TTL_MS), false);
});

test('verifyPolarWebhookSignature accepts valid HMAC-SHA256 signatures and rejects tampered/expired ones', () => {
  const secret = 'polar_whs_test_secret_12345';
  const webhookId = 'msg_01ABC';
  const nowSec = 1_760_000_000;
  const rawBody = JSON.stringify({ type: 'subscription.active', data: { id: 'sub_1' } });
  const sig = createHmac('sha256', Buffer.from(secret, 'utf8'))
    .update(`${webhookId}.${nowSec}.${rawBody}`)
    .digest('base64');

  assert.equal(
    verifyPolarWebhookSignature({
      rawBody,
      webhookId,
      webhookTimestamp: String(nowSec),
      webhookSignature: `v1,${sig}`,
      secret,
      nowSec,
    }),
    true
  );

  // Tampered payload must fail
  assert.equal(
    verifyPolarWebhookSignature({
      rawBody: rawBody.replace('sub_1', 'sub_hacked'),
      webhookId,
      webhookTimestamp: String(nowSec),
      webhookSignature: `v1,${sig}`,
      secret,
      nowSec,
    }),
    false
  );

  // Expired timestamp (> 300s) must fail
  assert.equal(
    verifyPolarWebhookSignature({
      rawBody,
      webhookId,
      webhookTimestamp: String(nowSec - 600),
      webhookSignature: `v1,${sig}`,
      secret,
      nowSec,
    }),
    false
  );
});

test('brand.js extracts dominant palette and builds theme variables', () => {
  const rgba = new Uint8ClampedArray([
    30, 144, 255, 255,
    30, 144, 255, 255,
    255, 90, 50, 255,
    0, 0, 0, 0, // transparent ignored
  ]);
  const palette = extractDominantColorsFromRgba(rgba);
  assert.ok(Array.isArray(palette) && palette.length >= 1);

  const vars = buildBrandThemeVars(palette[0], 'original');
  assert.ok(vars['--brand']);
  assert.ok(vars['--brand-hover']);
});

test('changelog.js tracks seen version and day in storage (once per day)', () => {
  const storage = createMemoryStorage();
  const day1 = new Date(2026, 11, 15, 10, 0, 0);
  const day1Later = new Date(2026, 11, 15, 22, 30, 0);
  const day2 = new Date(2026, 11, 16, 9, 0, 0);

  assert.equal(RELEASE_CHANGELOG.version, '2.0.0');
  assert.equal(shouldShowChangelog(storage, '2.0.0', day1), true);
  markChangelogSeen(storage, '2.0.0', day1);
  assert.equal(shouldShowChangelog(storage, '2.0.0', day1Later), false);
  assert.equal(shouldShowChangelog(storage, '2.0.0', day2), true);
});

test('snapVideoFps snaps raw frame rates to standard cinema/broadcast values', () => {
  assert.equal(snapVideoFps(23.976), 23.976);
  assert.equal(snapVideoFps(29.97), 29.97);
  assert.equal(snapVideoFps(59.94), 59.94);
  assert.equal(snapVideoFps(25.1), 25);
});

test('isAdminUser recognizes configured admin email case-insensitively', () => {
  assert.equal(isAdminUser({ email: 'carlos.ladines@gmail.com' }), true);
  assert.equal(isAdminUser({ email: 'Carlos.Ladines@gmail.com' }), true);
  assert.equal(isAdminUser({ email: 'user@example.com' }), false);
  assert.equal(isAdminUser(null), false);
});

test('concurrent device limits: 1 device for Free/Monthly, 2 devices for Pro Annual', () => {
  assert.equal(getMaxConcurrentDevices('free', false), 1);
  assert.equal(getMaxConcurrentDevices('pro_monthly', true), 1);
  assert.equal(getMaxConcurrentDevices('pro_annual', true), 2);
  assert.equal(getMaxConcurrentDevices('pro_annual', false), 1);

  // Monthly/Free: registering devB displaces devA
  const r1 = evaluateDeviceAccess({ activeDevices: [], deviceId: 'devA', maxDevices: 1, register: true });
  assert.equal(r1.allowed, true);
  assert.equal(r1.devices.length, 1);

  const r2 = evaluateDeviceAccess({ activeDevices: r1.devices, deviceId: 'devB', maxDevices: 1, register: true });
  assert.equal(r2.allowed, true);
  assert.deepEqual(r2.devices.map((d) => d.id), ['devB']);

  const checkA = evaluateDeviceAccess({ activeDevices: r2.devices, deviceId: 'devA', maxDevices: 1, register: false });
  assert.equal(checkA.allowed, false);
  assert.equal(checkA.code, 'DEVICE_LIMIT_EXCEEDED');

  // Pro Annual: devA + devB both stay active simultaneously; devC displaces oldest (devA)
  const a1 = evaluateDeviceAccess({ activeDevices: [], deviceId: 'devA', maxDevices: 2, register: true });
  const a2 = evaluateDeviceAccess({ activeDevices: a1.devices, deviceId: 'devB', maxDevices: 2, register: true });
  assert.deepEqual(a2.devices.map((d) => d.id), ['devA', 'devB']);
  assert.equal(evaluateDeviceAccess({ activeDevices: a2.devices, deviceId: 'devA', maxDevices: 2, register: false }).allowed, true);
  assert.equal(evaluateDeviceAccess({ activeDevices: a2.devices, deviceId: 'devB', maxDevices: 2, register: false }).allowed, true);

  const a3 = evaluateDeviceAccess({ activeDevices: a2.devices, deviceId: 'devC', maxDevices: 2, register: true });
  assert.deepEqual(a3.devices.map((d) => d.id), ['devB', 'devC']);
  assert.equal(evaluateDeviceAccess({ activeDevices: a3.devices, deviceId: 'devA', maxDevices: 2, register: false }).allowed, false);

  // Explicit sign-out frees device slot
  assert.deepEqual(removeDeviceFromList(a3.devices, 'devB').map((d) => d.id), ['devC']);
});

test('multi-track timeline supports channels, lock/hide/mute flags, and video/audio resolution', () => {
  let tracks = createDefaultTracks();
  assert.equal(tracks.length, 2);
  const addedV2 = addTimelineTrack(tracks, 'video');
  tracks = addedV2.tracks;
  assert.equal(addedV2.track.id, 'V2');

  const c1 = createTimelineClip({ name: 'Intro', duration: 10, startSec: 0, trackId: 'V1', mediaKind: 'video' });
  const c2 = createTimelineClip({ name: 'Overlay', duration: 4, startSec: 2, trackId: 'V2', mediaKind: 'video' });
  const a1 = createTimelineClip({ name: 'Music', duration: 12, startSec: 0, trackId: 'A1', mediaKind: 'audio' });
  let clips = [c1, c2, a1];

  // Topmost visible video track (V2) takes precedence at t=3
  assert.equal(resolveMultiTrackPosition(tracks, clips, 3).clip.id, c2.id);

  // Hiding V2 reveals V1 underneath
  tracks = toggleTrackFlag(tracks, 'V2', 'hidden');
  assert.equal(resolveMultiTrackPosition(tracks, clips, 3).clip.id, c1.id);

  // Locking V1 prevents moving c1 to V2
  tracks = toggleTrackFlag(tracks, 'V1', 'locked');
  const unchanged = moveClipToTrack(clips, tracks, c1.id, 'V2', 6);
  assert.equal(unchanged.find((c) => c.id === c1.id).trackId, 'V1');

  // Muting A1 silences audio clip
  assert.equal(resolveActiveAudioClips(tracks, clips, 3).some((x) => x.clip.id === a1.id), true);
  tracks = toggleTrackFlag(tracks, 'A1', 'muted');
  assert.equal(resolveActiveAudioClips(tracks, clips, 3).some((x) => x.clip.id === a1.id), false);
});

test('.pangea project file serializes and parses full project state cleanly', () => {
  const tracks = createDefaultTracks();
  const clips = [createTimelineClip({ name: 'Clip1', duration: 8, trackId: 'V1', mediaId: 'm1' })];
  const raw = serializePangeaProject({
    project: { id: 'p1', name: 'Mi Proyecto' },
    tracks,
    clips,
    mediaAssets: [{ id: 'm1', kind: 'video', name: 'clip1.mp4', size: 1024, duration: 8 }],
  });
  const parsed = parsePangeaProject(raw);
  assert.equal(parsed.project.name, 'Mi Proyecto');
  assert.equal(parsed.tracks.length, 2);
  assert.equal(parsed.clips.length, 1);
  assert.equal(parsed.mediaAssets[0].name, 'clip1.mp4');
  assert.throws(() => parsePangeaProject('not json'), /válido/);
});

test('linked video+audio pairs match V1->A1 and V2->A2 automatically', () => {
  let tracks = createDefaultTracks();
  const p1 = createLinkedVideoAudioPair({ name: 'ClipA', duration: 10, trackId: 'V1' }, tracks);
  tracks = p1.tracks;
  assert.equal(p1.videoClip.trackId, 'V1');
  assert.equal(p1.audioClip.trackId, 'A1');
  assert.equal(p1.videoClip.linkedClipId, p1.audioClip.id);

  // Moving video clip to V2 auto-creates A2 and moves its linked audio clip to A2
  const addedV2 = addTimelineTrack(tracks, 'video');
  tracks = addedV2.tracks;
  let clips = [p1.videoClip, p1.audioClip];
  clips = moveClipToTrack(clips, tracks, p1.videoClip.id, 'V2', 3);
  const synced = syncLinkedAudioClip(clips, tracks, p1.videoClip.id);
  tracks = synced.tracks;
  clips = synced.clips;
  assert.equal(tracks.some((t) => t.id === 'A2'), true);
  assert.equal(clips.find((c) => c.id === p1.audioClip.id).trackId, 'A2');
  assert.equal(clips.find((c) => c.id === p1.audioClip.id).startSec, 3);

  // Removing extra channel A2 succeeds, while last remaining audio channel A1 is protected
  const rmA2 = removeTimelineTrack(tracks, clips, 'A2');
  assert.equal(rmA2.removed, true);
  assert.equal(rmA2.tracks.some((t) => t.id === 'A2'), false);
  const rmA1 = removeTimelineTrack(rmA2.tracks, rmA2.clips, 'A1');
  assert.equal(rmA1.removed, false);
});

test('encodeAnimatedGif produces valid GIF89a binary with trailer', () => {
  const frame1 = new Uint8ClampedArray(4 * 4 * 4).fill(255);
  const frame2 = new Uint8ClampedArray(4 * 4 * 4).fill(0);
  const gif = encodeAnimatedGif({ width: 4, height: 4, frames: [frame1, frame2], delayCs: 10 });
  const header = String.fromCharCode(...gif.slice(0, 6));
  assert.equal(header, 'GIF89a');
  assert.equal(gif[gif.length - 1], 0x3b);
});

test('overwritePlaceClipOnTrack trims overlapped clips and removes covered ones', () => {
  const c1 = createTimelineClip({ id: 'c1', name: 'Base', duration: 10, startSec: 0, trackId: 'V1' });
  const c2 = createTimelineClip({ id: 'c2', name: 'Overlay', duration: 4, startSec: 12, trackId: 'V1' });
  // Place c2 at t=3..7 right on top of c1 (0..10): c1 should split into 0..3 and 7..10
  const res = overwritePlaceClipOnTrack([c1, c2], c2, 3);
  assert.equal(res.clips.length, 3);
  assert.equal(res.clips[0].startSec, 0);
  assert.equal(res.clips[0].outSec, 3);
  assert.equal(res.clips[1].id, 'c2');
  assert.equal(res.clips[1].startSec, 3);
  assert.equal(res.clips[2].startSec, 7);
  assert.equal(res.clips[2].inSec, 7);
  assert.equal(res.clips[2].outSec, 10);
});

test('getActiveSeason returns celebration only on seasonal dates and null otherwise', () => {
  assert.equal(getActiveSeason(new Date('2026-12-16T12:00:00')), 'christmas');
  assert.equal(getActiveSeason(new Date('2026-12-31T12:00:00')), 'newyear');
  assert.equal(getActiveSeason(new Date('2026-02-14T12:00:00')), 'valentine');
  assert.equal(getActiveSeason(new Date('2026-10-31T12:00:00')), 'halloween');
  assert.equal(getActiveSeason(new Date('2026-07-15T12:00:00')), null);
  assert.deepEqual(getSeasonGreetings('christmas'), ['Ho ho ho!', 'Feliz Navidad']);
  assert.equal(getSeasonGreetings('newyear', new Date('2026-12-30T12:00:00'))[0], '¡Feliz 2027!');
  assert.deepEqual(getSeasonGreetings(null), []);
});

test('formatRemainingMembership formats remaining days and flags <= 3 days as expiring soon', () => {
  const now = Date.parse('2026-12-16T00:00:00Z');
  const twoDays = formatRemainingMembership('2026-12-18T00:00:00Z', now);
  assert.equal(twoDays.daysLeft, 2);
  assert.equal(twoDays.label, '2d');
  assert.equal(twoDays.isExpiringSoon, true);

  const fortyDays = formatRemainingMembership('2027-01-25T00:00:00Z', now);
  assert.equal(fortyDays.daysLeft, 40);
  assert.equal(fortyDays.label, '1m 10d');
  assert.equal(fortyDays.isExpiringSoon, false);
});

test('i18n detects device language automatically and respects saved preference', () => {
  assert.equal(detectDeviceLanguage({ language: 'es-EC' }), 'es');
  assert.equal(detectDeviceLanguage({ language: 'en-US' }), 'en');
  assert.equal(detectDeviceLanguage({ language: 'fr-FR', languages: ['fr-FR', 'es-ES'] }), 'es');
  assert.equal(detectDeviceLanguage({ language: 'pt-BR' }), 'en');

  const storage = createMemoryStorage();
  assert.equal(getInitialLanguage(storage, { language: 'en-GB' }), 'en');
  storage.setItem('pvs_lang', 'es');
  assert.equal(getInitialLanguage(storage, { language: 'en-GB' }), 'es');
  assert.equal(t('topbar.title', 'es'), 'Editor de video');
  assert.equal(t('topbar.title', 'en'), 'Video Editor');
});

test('v2.0.0 local AI engines: speech/silence segmentation, scene diff, stabilization, and subtitles', () => {
  const sr = 1000;
  const pcm = new Float32Array(sr * 4);
  for (let i = 0; i < sr; i++) pcm[i] = 0.25 * Math.sin(i * 0.2);
  for (let i = sr * 2; i < sr * 3; i++) pcm[i] = 0.25 * Math.sin(i * 0.2);
  const segs = analyzePcmSpeechRanges(pcm, sr, { pausePaddingMs: 200 });
  assert.equal(segs.speechRanges.length, 2);
  assert.ok(segs.silenceRanges.length >= 1);

  const a = new Uint8ClampedArray(16).fill(10);
  const b = new Uint8ClampedArray(16).fill(200);
  assert.ok(computeFrameDiffScore(a, b) > 0.5);

  const stab = interpolateStabilization(
    [
      { t: 0, dx: 0.02, dy: -0.02, rot: 0 },
      { t: 2, dx: 0.04, dy: -0.04, rot: 0.01 },
    ],
    1,
    0.5
  );
  assert.ok(Math.abs(stab.dx - 0.015) < 1e-6);
  assert.ok(stab.zoom > 1);

  const blocks = buildSubtitleBlocks([{ start: 0, end: 4, text: 'Hola mundo desde Pangea Studio' }], 2);
  assert.equal(blocks.length, 3);
  assert.equal(getActiveSubtitleAt(blocks, 0.5)?.text, 'Hola mundo');
});

test('H-01: .pangea serialization preserves Cinema Flow v2.0.0 clip & project fields', () => {
  const json = serializePangeaProject({
    project: { id: 'p_cf', name: 'Reel Prueba', aspect: '9:16', socialSafe: 'tiktok' },
    tracks: [{ id: 'V1', kind: 'video', name: 'V1', locked: false, hidden: false }],
    clips: [
      {
        id: 'c1',
        track: 'V1',
        kind: 'video-audio',
        name: 'clip.mp4',
        start: 1.5,
        duration: 4,
        sourceDuration: 10,
        inPoint: 1,
        outPoint: 5,
        transitionIn: 'fade',
        transitionOut: 'slide',
        transitionDur: 0.8,
      },
      {
        id: 's1',
        track: 'T1',
        kind: 'subtitle',
        name: 'Sub',
        text: 'Hola Pangea',
        start: 0,
        duration: 2,
      },
    ],
  });
  const parsed = parsePangeaProject(json);
  assert.equal(parsed.project.aspect, '9:16');
  assert.equal(parsed.project.socialSafe, 'tiktok');
  assert.equal(parsed.clips[0].track, 'V1');
  assert.equal(parsed.clips[0].start, 1.5);
  assert.equal(parsed.clips[0].inPoint, 1);
  assert.equal(parsed.clips[0].outPoint, 5);
  assert.equal(parsed.clips[0].transitionIn, 'fade');
  assert.equal(parsed.clips[0].transitionOut, 'slide');
  assert.equal(parsed.clips[0].transitionDur, 0.8);
  assert.equal(parsed.clips[1].text, 'Hola Pangea');
  assert.equal(parsed.clips[1].track, 'T1');
});

test('H-02: validateTransitionHandles checks non-destructive handles for seam transitions', () => {
  const prevNoHandle = { duration: 5, sourceDuration: 5, inPoint: 0, outPoint: 5 };
  const nextNoHandle = { duration: 5, sourceDuration: 5, inPoint: 0, outPoint: 5 };
  const bad = validateTransitionHandles(prevNoHandle, nextNoHandle, 0.6);
  assert.equal(bad.ok, false);
  assert.equal(bad.reason, 'insufficient_handles');
  assert.equal(bad.requiredSec, 0.3);
  assert.equal(prevNoHandle.outPoint, 5); // untouched

  const prevWithHandle = { duration: 4, sourceDuration: 10, inPoint: 0, outPoint: 4 };
  const nextWithHandle = { duration: 4, sourceDuration: 10, inPoint: 1, outPoint: 5 };
  const good = validateTransitionHandles(prevWithHandle, nextWithHandle, 0.6);
  assert.equal(good.ok, true);
  assert.equal(good.availableMinSec, 1);
});

test('H-02/H-03: split handles and separate transitionInDur/transitionOutDur serialize cleanly', () => {
  // Simulates a 10s clip split at 5s keeping sourceDuration = 10
  const leftSplit = { duration: 5, sourceDuration: 10, inPoint: 0, outPoint: 5 };
  const rightSplit = { duration: 5, sourceDuration: 10, inPoint: 5, outPoint: 10 };
  const check = validateTransitionHandles(leftSplit, rightSplit, 0.6);
  assert.equal(check.ok, true);
  assert.equal(check.availableOutSec, 5);
  assert.equal(check.availableInSec, 5);

  const json = serializePangeaProject({
    project: { id: 'p_tr', name: 'Transiciones Independientes' },
    tracks: [{ id: 'V1', kind: 'video', name: 'V1' }],
    clips: [
      {
        id: 'c_tr',
        track: 'V1',
        kind: 'video-audio',
        name: 'clip.mp4',
        start: 0,
        duration: 5,
        sourceDuration: 10,
        inPoint: 0,
        outPoint: 5,
        transitionIn: 'fade',
        transitionOut: 'wipe',
        transitionInDur: 0.4,
        transitionOutDur: 1.2,
      },
    ],
  });
  const parsed = parsePangeaProject(json);
  assert.equal(parsed.clips[0].transitionInDur, 0.4);
  assert.equal(parsed.clips[0].transitionOutDur, 1.2);
  assert.equal(parsed.clips[0].sourceDuration, 10);
});

test('Subject Auto-Reframe: deadzone suppresses micro-jitter, preserves cuts, and maps stage clicks accurately', () => {
  const raw = [
    { t: 0, x: 0.5, y: 0.4 },
    { t: 0.3, x: 0.515, y: 0.41 }, // micro-jitter within 0.05 deadzone
    { t: 0.6, x: 0.75, y: 0.4, isCut: true }, // hard cut
    { t: 0.9, x: 0.76, y: 0.405 }, // micro-jitter after cut
  ];
  const cuts = new Set([2]);
  const dz = applySubjectDeadzone(raw, 0.05, cuts);
  assert.equal(dz[1].x, 0.5); // suppressed micro-jitter
  assert.equal(dz[2].x, 0.75); // snapped on cut
  assert.equal(dz[3].x, 0.75); // suppressed after cut

  const sm = smoothSubjectKeyframes(dz, 3, cuts);
  assert.equal(sm[0].x, 0.5); // pre-cut segment never bleeds into post-cut segment
  assert.equal(sm[2].x, 0.75);

  const track = [
    { t: 0, x: 0.3, y: 0.4, reframeX: -40, reframeY: 0, reframeZoom: 112 },
    { t: 1, x: 0.8, y: 0.5, isCut: true, reframeX: 60, reframeY: 10, reframeZoom: 112 },
  ];
  const mid = interpolateSubjectTrack(track, 0.5);
  assert.equal(mid.x, 0.3); // snaps across hard cut rather than interpolating

  const uv = mapStageClickToSourceUv(0.5, 0.5, {
    srcAspect: 16 / 9,
    targetAspect: 9 / 16,
    scalePct: 316,
    posX: 0,
    posY: 0,
  });
  assert.ok(Math.abs(uv.x - 0.5) < 0.001);
  assert.ok(Math.abs(uv.y - 0.5) < 0.001);
});

test('Transform keyframes interpolate smoothly and update/remove cleanly', () => {
  const s = { scalePct: 100, posX: 0, posY: 0, rotDeg: 0 };
  upsertTransformKeyframe(s, 0);
  s.scalePct = 150;
  s.posX = 40;
  upsertTransformKeyframe(s, 2);
  assert.equal(s.keyframes.length, 2);

  const mid = interpolateClipTransform(s, 1);
  assert.equal(mid.hasKeyframes, true);
  assert.equal(mid.scalePct, 125);
  assert.equal(mid.posX, 20);

  removeTransformKeyframeAt(s, 2);
  assert.equal(s.keyframes.length, 1);
});

test('Plan capabilities separate Monthly vs Annual and support Admin lifetime & preview', () => {
  const adminLife = getEffectivePlan({ isAdmin: true }, 'admin');
  assert.equal(adminLife.isLifetime, true);
  assert.equal(adminLife.isAnnual, true);

  const adminMonthly = getEffectivePlan({ isAdmin: true }, 'pro_monthly');
  assert.equal(adminMonthly.isLifetime, false);
  assert.equal(adminMonthly.isPro, true);
  assert.equal(adminMonthly.isAnnual, false);

  const adminFree = getEffectivePlan({ isAdmin: true }, 'free');
  assert.equal(adminFree.isPro, false);

  const grantedLife = getEffectivePlan({ isAdmin: false, isLifetime: true, isPro: true, plan: 'pro_annual' });
  assert.equal(grantedLife.isLifetime, true);
  assert.equal(grantedLife.isAnnual, true);
  assert.equal(grantedLife.isPro, true);
  assert.equal(grantedLife.isAdmin, false);

  assert.equal(isTransitionAnnualOnly('fade'), false);
  assert.equal(isTransitionAnnualOnly('glitch'), true);
  assert.equal(isEffectAnnualOnly('edgeGlow'), false);
  assert.equal(isEffectAnnualOnly('crtRetro'), true);
  assert.equal(isDynTextStyleAnnualOnly('Pangea Titular'), false);
  assert.equal(isDynTextStyleAnnualOnly('Pangea Dorado'), true);
  assert.equal(isDynTextStyleAnnualOnly('Pangea Contador'), true);
  assert.equal(isFilterAnnualOnly('cinema'), false);
  assert.equal(isFilterAnnualOnly('tokyoNeon'), true);
});

test('SFX library has 20 sounds with 7 in Monthly and valid WAV synthesis', () => {
  assert.equal(SFX_CATALOG.length, 20);
  assert.equal(MONTHLY_SFX.size, 7);
  const annualCount = SFX_CATALOG.filter((s) => isSfxAnnualOnly(s.id)).length;
  assert.equal(annualCount, 13);

  for (const s of SFX_CATALOG) {
    const pcm = synthesizeSfxBuffer(s.id, 44100);
    assert.ok(pcm.length >= 1024);
    const wav = encodePcmToWavBytes(pcm, 44100);
    assert.equal(String.fromCharCode(wav[0], wav[1], wav[2], wav[3]), 'RIFF');
    assert.equal(String.fromCharCode(wav[8], wav[9], wav[10], wav[11]), 'WAVE');
  }
});

test('computeStackedPeriodEnd adds remaining Monthly days when upgrading to Annual', () => {
  const nowMs = Date.UTC(2026, 11, 1, 0, 0, 0);
  const existingEnd = new Date(nowMs + 15 * 86_400_000).toISOString();
  const incomingEnd = new Date(nowMs + 365 * 86_400_000).toISOString();
  const stacked = computeStackedPeriodEnd({
    existingPlan: 'pro_monthly',
    existingPeriodEnd: existingEnd,
    newPlan: 'pro_annual',
    incomingPeriodEnd: incomingEnd,
    nowMs,
  });
  const diffDays = Math.round((new Date(stacked).getTime() - nowMs) / 86_400_000);
  assert.equal(diffDays, 380);
});

test('Per-property keyframes (scalePct, pos, rotDeg, clipVol) and custom cubic-bezier curves work independently', () => {
  const s = { scalePct: 100, posX: 0, posY: 0, rotDeg: 0, clipVol: 100 };

  // Enable only scalePct & clipVol keyframes
  upsertPropertyKeyframe(s, 'scalePct', 0, { value: 100, easing: 'linear' });
  upsertPropertyKeyframe(s, 'scalePct', 2, { value: 200 });
  upsertPropertyKeyframe(s, 'clipVol', 0, { value: 0, easing: 'easeIn' });
  upsertPropertyKeyframe(s, 'clipVol', 2, { value: 100 });

  const midLinear = interpolateClipTransform(s, 1);
  assert.equal(midLinear.hasScaleKf, true);
  assert.equal(midLinear.hasPosKf, false);
  assert.equal(midLinear.hasRotKf, false);
  assert.equal(midLinear.hasVolKf, true);
  assert.equal(midLinear.scalePct, 150);
  assert.equal(midLinear.posX, 0);

  // easeIn at t=0.5 should be < 50% (starts slow, accelerates)
  const volMid = interpolateClipVolume(s, 1);
  assert.ok(volMid > 20 && volMid < 45, `expected easeIn mid volume < 45, got ${volMid}`);

  // Custom bezier curve (fast out)
  setSegmentEasing(s, 'scalePct', 0, 'custom', [0.1, 0.9, 0.2, 1]);
  const midFastOut = interpolateClipTransform(s, 1);
  assert.ok(midFastOut.scalePct > 175, `expected fast-out scale > 175, got ${midFastOut.scalePct}`);
  assert.ok(solveCubicBezierY(0.5, 0, 0, 1, 1) > 0.49 && solveCubicBezierY(0.5, 0, 0, 1, 1) < 0.51);

  // Toggle pos keyframe on/off at 0.5s
  const added = togglePropertyKeyframeAt(s, 'pos', 0.5);
  assert.equal(added.action, 'added');
  const removed = togglePropertyKeyframeAt(s, 'pos', 0.5);
  assert.equal(removed.action, 'removed');
});

test('10 keyframes on one clip each keep their own independent curve', () => {
  const s = { scalePct: 100 };
  const presets = [
    ['linear', [0, 0, 1, 1]],
    ['easeIn', [0.42, 0, 1, 1]],
    ['easeOut', [0, 0, 0.58, 1]],
    ['easeInOut', [0.42, 0, 0.58, 1]],
    ['expoOut', [0.22, 1, 0.36, 1]],
    ['custom', [0.1, 0.9, 0.2, 1]],
    ['custom', [0.8, 0.1, 0.9, 0.2]],
    ['custom', [0.25, 0.75, 0.75, 0.25]],
    ['custom', [0.05, 0.95, 0.15, 0.98]],
    ['linear', [0, 0, 1, 1]],
  ];
  for (let i = 0; i < 10; i++) {
    upsertPropertyKeyframe(s, 'scalePct', i, { value: 100 + i * 10 });
    setSegmentEasing(s, 'scalePct', i, presets[i][0], presets[i][1]);
  }
  assert.equal(s.kfTracks.scalePct.length, 10);
  // Segment 0 is linear: midpoint 0.5s -> 105
  assert.equal(interpolateClipTransform(s, 0.5).scalePct, 105);
  // Segment 1 is easeIn: midpoint 1.5s -> < 115
  assert.ok(interpolateClipTransform(s, 1.5).scalePct < 115);
  // Segment 5 is custom fast-out [0.1,0.9,0.2,1]: midpoint 5.5s -> > 157
  assert.ok(interpolateClipTransform(s, 5.5).scalePct > 157);
  // Segment 6 is custom slow-start [0.8,0.1,0.9,0.2]: midpoint 6.5s -> < 163
  assert.ok(interpolateClipTransform(s, 6.5).scalePct < 163);
});

test('isMobilePhoneDevice blocks phones even in Request Desktop Site mode, while allowing desktop/laptop', () => {
  // Normal Android phone
  assert.equal(isMobilePhoneDevice({
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Mobile',
    maxTouchPoints: 5,
    coarsePointer: true,
    finePointer: false,
    screenWidth: 412,
    screenHeight: 915,
    innerWidth: 412,
    innerHeight: 800,
  }), true);

  // Android phone with "Modo escritorio" enabled (spoofed Linux x86_64 UA + 980px viewport)
  assert.equal(isMobilePhoneDevice({
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36',
    maxTouchPoints: 5,
    coarsePointer: true,
    finePointer: false,
    screenWidth: 412,
    screenHeight: 915,
    innerWidth: 980,
    innerHeight: 1700,
  }), true);

  // iPhone Safari with "Request Desktop Website" enabled (spoofed Macintosh UA + 980px viewport)
  assert.equal(isMobilePhoneDevice({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15',
    maxTouchPoints: 5,
    coarsePointer: true,
    finePointer: false,
    screenWidth: 390,
    screenHeight: 844,
    innerWidth: 980,
    innerHeight: 1600,
  }), true);

  // Windows touchscreen laptop (fine mouse/trackpad + large screen) -> ALLOWED
  assert.equal(isMobilePhoneDevice({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    maxTouchPoints: 10,
    coarsePointer: true,
    finePointer: true,
    screenWidth: 1920,
    screenHeight: 1080,
    innerWidth: 1440,
    innerHeight: 900,
  }), false);

  // macOS Desktop -> ALLOWED
  assert.equal(isMobilePhoneDevice({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
    maxTouchPoints: 0,
    coarsePointer: false,
    finePointer: true,
    screenWidth: 1728,
    screenHeight: 1117,
    innerWidth: 1440,
    innerHeight: 900,
  }), false);
});
