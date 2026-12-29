import { LocalEnhancer } from './enhancer.js';
import {
  DEFAULT_SETTINGS,
  FILTER_PRESETS,
  computeEffectiveSettings,
  temperatureToRgbMultipliers,
} from './presets.js';
import { interpolateSubjectTrack } from './subject-frame.js';

const VERTEX_SHADER_SRC = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5);
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER_SRC = `#version 300 es
precision highp float;
precision highp sampler3D;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_tex;
uniform sampler2D u_origTex;
uniform int u_hasOrigTex;
uniform sampler3D u_lut;
uniform float u_lutSize;
uniform float u_lutIntensity;

uniform vec2 u_texelSize;
uniform vec2 u_sourceSize;
uniform float u_upscaleFactor; // > 1.02 activates GPU Super-Resolution (Bicubic Catmull-Rom + CAS)
uniform float u_aspect;
uniform float u_srcAspect;
uniform int u_fitMode;         // 0 = cover/crop, 1 = contain + CapCut blurred background
uniform float u_reframeX;      // -1..1 horizontal pan when cropping
uniform float u_reframeY;      // -1..1 vertical pan when cropping
uniform float u_reframeZoom;   // 1.0..2.2 zoom factor
uniform float u_time;
uniform float u_splitPos; // < 0 disabled, 0..1 before/after split line

// Basic & tone uniforms
uniform float u_exposure;
uniform float u_contrast;
uniform float u_saturation;
uniform float u_shadows;    // negative = lift/remove shadow, positive = deepen/add shadow
uniform float u_highlights; // negative = recover highlights, positive = boost highlights
uniform vec3 u_wb;
uniform float u_vignette;

// AI Detail & Clarity enhancement
uniform float u_enhance;
uniform float u_sharpness;
uniform float u_denoiseScale; // 0.0 on Real-ESRGAN frames to avoid ceramic skin, 1.0 on normal video

// Rich cinema / CapCut look uniforms
uniform vec3 u_shadowsRgb;
uniform vec3 u_midtonesRgb;
uniform vec3 u_highlightsRgb;
uniform float u_sCurve;
uniform float u_blackLift;
uniform float u_vibrance;
uniform float u_clarity;
uniform float u_bloom;
uniform float u_grain;
uniform float u_chromatic;
uniform float u_bwAmount;
uniform float u_vhsAmount;

// Lens modes: 0=none, 1=wide, 2=fish, 3=anamorphic, 4=bokeh, 5=vintageGlass, 6=proMist, 7=tiltShift,
// 8=prism, 9=macro, 10=starFilter, 11=splitDiopter, 12=cine35, 13=haloGlass
uniform int u_lensMode;

// Dynamic CapCut-style video effects:
// 0=none, 1=edgeGlow, 2=lightLeak, 3=rgbGlitch, 4=cameraShake, 5=zoomPulse,
// 6=angelAura, 7=crtRetro, 8=flashBeat, 9=vignettePulse
uniform int u_effectMode;
uniform float u_effectIntensity;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float luma709(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

vec3 sampleClamped(vec2 uv) {
  return texture(u_tex, clamp(uv, 0.0, 1.0)).rgb;
}

vec4 catmullRomWeights(float t) {
  float t2 = t * t;
  float t3 = t2 * t;
  return 0.5 * vec4(
    -t + 2.0 * t2 - t3,
    2.0 - 5.0 * t2 + 3.0 * t3,
    t + 4.0 * t2 - 3.0 * t3,
    -t2 + t3
  );
}

// 16-tap Catmull-Rom Bicubic interpolation on source texels (eliminates pixelation/blockiness when upscaling)
vec3 sampleBicubic(vec2 uv) {
  vec2 srcSize = max(u_sourceSize, vec2(2.0));
  vec2 coord = clamp(uv, 0.0, 1.0) * srcSize - 0.5;
  vec2 f = fract(coord);
  vec2 base = (floor(coord) + 0.5) / srcSize;
  vec2 stepUv = 1.0 / srcSize;
  vec4 wx = catmullRomWeights(f.x);
  vec4 wy = catmullRomWeights(f.y);

  vec3 acc = vec3(0.0);
  for (int j = -1; j <= 2; j++) {
    float wyj = (j == -1) ? wy.x : (j == 0) ? wy.y : (j == 1) ? wy.z : wy.w;
    vec3 row = vec3(0.0);
    for (int i = -1; i <= 2; i++) {
      float wxi = (i == -1) ? wx.x : (i == 0) ? wx.y : (i == 1) ? wx.z : wx.w;
      row += sampleClamped(base + vec2(float(i), float(j)) * stepUv) * wxi;
    }
    acc += row * wyj;
  }
  return clamp(acc, 0.0, 1.0);
}

// GPU AI Super-Resolution: Catmull-Rom Bicubic + Contrast-Adaptive Sharpening (CAS) + Halo-Free Edge Reconstruction
vec3 sampleSuperRes(vec2 uv) {
  if (u_upscaleFactor <= 1.02) {
    return sampleClamped(uv);
  }

  vec3 c = sampleBicubic(uv);
  vec2 d = u_texelSize * 1.15;
  vec3 n = sampleClamped(uv + vec2(0.0, -d.y));
  vec3 s = sampleClamped(uv + vec2(0.0, d.y));
  vec3 e = sampleClamped(uv + vec2(d.x, 0.0));
  vec3 w = sampleClamped(uv + vec2(-d.x, 0.0));

  // Local min/max envelope prevents ringing halos even at 2x-4x upscaling
  vec3 mn = min(c, min(min(n, s), min(e, w)));
  vec3 mx = max(c, max(max(n, s), max(e, w)));

  // Contrast-Adaptive Sharpening (FidelityFX CAS-inspired)
  vec3 invMx = 1.0 / max(mx, vec3(0.001));
  vec3 amp = sqrt(clamp(min(mn, 1.0 - mx) * invMx, 0.0, 1.0));
  float srStrength = clamp(0.45 + (u_upscaleFactor - 1.0) * 0.42, 0.45, 1.15);
  vec3 casWeight = -amp * (0.19 * srStrength);

  vec3 sharpened = (c + (n + s + e + w) * casWeight) / (1.0 + 4.0 * casWeight);

  // Edge-aware blend: smooth flat macroblocks while reconstructing sharp edges
  vec3 avg4 = (n + s + e + w) * 0.25;
  float edgeEnergy = length(c - avg4);
  float edgeMask = smoothstep(0.012, 0.055, edgeEnergy);
  vec3 cleanFlat = mix(c, avg4, 0.22);
  vec3 reconstructed = clamp(sharpened, mn * 0.96, min(vec3(1.0), mx * 1.04));

  return clamp(mix(cleanFlat, reconstructed, edgeMask), 0.0, 1.0);
}

vec3 sampleBlur8(vec2 uv, float radiusPx) {
  vec2 d = u_texelSize * radiusPx;
  vec3 acc = sampleClamped(uv) * 0.20;
  acc += sampleClamped(uv + vec2(d.x, 0.0)) * 0.10;
  acc += sampleClamped(uv - vec2(d.x, 0.0)) * 0.10;
  acc += sampleClamped(uv + vec2(0.0, d.y)) * 0.10;
  acc += sampleClamped(uv - vec2(0.0, d.y)) * 0.10;
  acc += sampleClamped(uv + vec2(d.x, d.y) * 0.7071) * 0.10;
  acc += sampleClamped(uv + vec2(-d.x, d.y) * 0.7071) * 0.10;
  acc += sampleClamped(uv + vec2(d.x, -d.y) * 0.7071) * 0.10;
  acc += sampleClamped(uv + vec2(-d.x, -d.y) * 0.7071) * 0.10;
  return acc;
}

// Highlight-weighted circular golden-angle bokeh kernel (16 taps)
vec3 sampleCircularBokeh(vec2 uv, float radiusPx) {
  const float GOLDEN_ANGLE = 2.39996323;
  vec3 acc = vec3(0.0);
  float totalW = 0.0;
  for (int i = 0; i < 16; i++) {
    float fi = float(i);
    float r = sqrt((fi + 0.5) / 16.0) * radiusPx;
    float a = fi * GOLDEN_ANGLE;
    vec2 offset = vec2(cos(a), sin(a)) * u_texelSize * r;
    vec3 s = sampleClamped(uv + offset);
    float l = luma709(s);
    // Specular highlights get extra weight so point lights bloom into crisp bokeh discs
    float w = 1.0 + pow(max(0.0, l - 0.55), 2.5) * 6.0;
    acc += s * w;
    totalW += w;
  }
  return acc / max(totalW, 0.0001);
}

// Helios 44-2 swirly tangential bokeh
vec3 sampleSwirlyBokeh(vec2 uv, vec2 fromCenter, float strength) {
  float dist = length(fromCenter);
  vec2 tangent = (dist > 0.001) ? vec2(-fromCenter.y, fromCenter.x) / dist : vec2(1.0, 0.0);
  vec2 stepVec = tangent * u_texelSize * strength;
  vec3 acc = sampleClamped(uv) * 0.22;
  acc += sampleClamped(uv + stepVec * 1.0) * 0.16;
  acc += sampleClamped(uv - stepVec * 1.0) * 0.16;
  acc += sampleClamped(uv + stepVec * 2.2) * 0.13;
  acc += sampleClamped(uv - stepVec * 2.2) * 0.13;
  acc += sampleClamped(uv + stepVec * 3.6) * 0.10;
  acc += sampleClamped(uv - stepVec * 3.6) * 0.10;
  return acc;
}

// Dynamic highlight-driven horizontal anamorphic streak flare
vec3 sampleAnamorphicFlare(vec2 uv) {
  vec3 flare = vec3(0.0);
  float weights[5] = float[5](0.30, 0.24, 0.19, 0.15, 0.12);
  for (int i = 1; i <= 5; i++) {
    float off = float(i) * 0.032;
    vec3 sR = sampleClamped(vec2(uv.x + off, uv.y));
    vec3 sL = sampleClamped(vec2(uv.x - off, uv.y));
    float hR = smoothstep(0.76, 0.98, luma709(sR));
    float hL = smoothstep(0.76, 0.98, luma709(sL));
    flare += (sR * hR + sL * hL) * weights[i - 1];
  }
  // Signature Panavision cyan-cobalt optical streak
  return flare * vec3(0.26, 0.68, 1.08) * 0.58;
}

// 4-Point Star / Cross-Screen optical highlight starburst filter
vec3 sampleStarburst4(vec2 uv) {
  vec3 star = vec3(0.0);
  float weights[5] = float[5](0.34, 0.26, 0.19, 0.13, 0.08);
  vec2 d1 = normalize(vec2(1.0, u_aspect));
  vec2 d2 = normalize(vec2(1.0, -u_aspect));
  for (int i = 1; i <= 5; i++) {
    float stepLen = float(i) * 0.015;
    vec3 a1 = sampleClamped(uv + d1 * stepLen);
    vec3 a2 = sampleClamped(uv - d1 * stepLen);
    vec3 b1 = sampleClamped(uv + d2 * stepLen);
    vec3 b2 = sampleClamped(uv - d2 * stepLen);
    float w = weights[i - 1];
    star += a1 * smoothstep(0.76, 0.98, luma709(a1)) * w;
    star += a2 * smoothstep(0.76, 0.98, luma709(a2)) * w;
    star += b1 * smoothstep(0.76, 0.98, luma709(b1)) * w;
    star += b2 * smoothstep(0.76, 0.98, luma709(b2)) * w;
  }
  return star * vec3(1.0, 0.97, 0.90) * 0.42;
}

vec2 computeLensUv(vec2 uv, out bool maskedBlack) {
  maskedBlack = false;
  vec2 p = uv * 2.0 - 1.0;

  if (u_lensMode == 1) {
    // 16mm Wide-Angle barrel distortion — normalized so corners fill the frame cleanly (zero black gaps)
    vec2 pa = vec2(p.x * u_aspect, p.y);
    float r2 = dot(pa, pa);
    float r2Corner = u_aspect * u_aspect + 1.0;
    float k = 0.28 / max(r2Corner, 1.0);
    vec2 warped = p * (1.0 + k * r2) / (1.0 + k * r2Corner);
    return warped * 0.5 + 0.5;
  }

  if (u_lensMode == 2) {
    // 8mm Optical Fisheye spherical projection
    float r = length(p);
    float nr = min(1.0, r);
    float scale = (r > 0.0001) ? (pow(nr, 0.56) / r) : 1.0;
    vec2 warped = p * scale;
    return warped * 0.5 + 0.5;
  }

  if (u_lensMode == 3) {
    // 2.39:1 Anamorphic cinema framing
    if (u_aspect < 2.35) {
      float bar = (1.0 - u_aspect / 2.39) * 0.5;
      if (uv.y < bar || uv.y > 1.0 - bar) {
        maskedBlack = true;
        return uv;
      }
    }
    return vec2((uv.x - 0.5) / 1.05 + 0.5, uv.y);
  }

  return uv;
}

// Multi-scale AI-style Clarity + Micro-Detail Sharpening + Bilateral Edge-Preserving Denoise
vec3 applyAiDetailEnhancement(vec2 uv, float amount, float extraClarity) {
  vec3 c = sampleSuperRes(uv);
  float effectiveAmt = amount;
  if (u_upscaleFactor > 1.02) {
    // Boost micro-detail clarity automatically during AI upscaling even if user turned sharpness low
    effectiveAmt = max(effectiveAmt, clamp((u_upscaleFactor - 1.0) * 0.45, 0.28, 0.72));
  }
  if (effectiveAmt <= 0.001 && extraClarity <= 0.001) return c;

  // 1) Gentle edge-preserving denoise ONLY on flat sensor noise (disabled on Real-ESRGAN frames)
  vec3 base = c;
  if (u_denoiseScale > 0.05) {
    vec3 n1 = sampleClamped(uv + vec2(u_texelSize.x, 0.0));
    vec3 n2 = sampleClamped(uv - vec2(u_texelSize.x, 0.0));
    vec3 n3 = sampleClamped(uv + vec2(0.0, u_texelSize.y));
    vec3 n4 = sampleClamped(uv - vec2(0.0, u_texelSize.y));

    float w1 = exp(-dot(n1 - c, n1 - c) * 1400.0);
    float w2 = exp(-dot(n2 - c, n2 - c) * 1400.0);
    float w3 = exp(-dot(n3 - c, n3 - c) * 1400.0);
    float w4 = exp(-dot(n4 - c, n4 - c) * 1400.0);
    vec3 denoised = (c + n1 * w1 + n2 * w2 + n3 * w3 + n4 * w4) / (1.0 + w1 + w2 + w3 + w4);
    base = mix(c, denoised, effectiveAmt * 0.20 * u_denoiseScale);
  }

  // 2) Fine-scale micro-detail sharpening (1.4 px radius) with soft halo protection
  vec3 fineBlur = sampleBlur8(uv, 1.4);
  vec3 fineDiff = base - fineBlur;
  vec3 fineBoost = (fineDiff * (effectiveAmt * 2.65)) / (1.0 + abs(fineDiff) * 4.5);

  // 3) Mid-scale local contrast / Clarity (4.8 px radius) for unmistakable 4K HD definition
  vec3 wideBlur = sampleBlur8(uv, 4.8);
  vec3 midDiff = base - wideBlur;
  float clarityGain = effectiveAmt * 0.88 + extraClarity * 0.55;
  vec3 clarityBoost = (midDiff * clarityGain) / (1.0 + abs(midDiff) * 2.2);

  vec3 enhanced = clamp(base + fineBoost + clarityBoost, 0.0, 1.0);

  // 4) Subtle perceptual micro-contrast + skin-safe vibrance when AI Enhance is active
  if (effectiveAmt > 0.001) {
    vec3 sCurve = enhanced * enhanced * (3.0 - 2.0 * enhanced);
    enhanced = mix(enhanced, sCurve, effectiveAmt * 0.14);

    float maxC = max(enhanced.r, max(enhanced.g, enhanced.b));
    float minC = min(enhanced.r, min(enhanced.g, enhanced.b));
    float sat = maxC - minC;
    float l = luma709(enhanced);
    enhanced = mix(vec3(l), enhanced, 1.0 + (1.0 - sat) * effectiveAmt * 0.16);
  }

  return clamp(enhanced, 0.0, 1.0);
}

vec3 applyVibrance(vec3 color, float vib) {
  if (abs(vib) < 0.001) return color;
  float maxC = max(color.r, max(color.g, color.b));
  float minC = min(color.r, min(color.g, color.b));
  float sat = maxC - minC;
  float l = luma709(color);
  // Protect already-saturated skin/highlights while enriching muted tones
  float boost = vib * (1.0 - clamp(sat * 1.15, 0.0, 1.0));
  return clamp(mix(vec3(l), color, 1.0 + boost), 0.0, 1.0);
}

// Maps output UV into source video UV respecting aspect ratio reframe (cover crop or contain+blur)
vec2 mapReframeUv(vec2 outUv, out bool isBackground) {
  isBackground = false;
  float ratioDiff = abs(u_aspect - u_srcAspect);
  bool hasManualReframe = abs(u_reframeX) > 0.001 || abs(u_reframeY) > 0.001 || abs(u_reframeZoom - 1.0) > 0.005;
  if (ratioDiff < 0.015 && !hasManualReframe) return outUv;

  if (u_fitMode == 1 || u_fitMode == 2) {
    // Contain inside target frame (1 = blurred background, 2 = clean original aspect ratio with no crop)
    vec2 uv = outUv;
    if (u_srcAspect > u_aspect) {
      float scaleY = u_srcAspect / u_aspect;
      uv.y = (outUv.y - 0.5) * scaleY + 0.5;
    } else {
      float scaleX = u_aspect / u_srcAspect;
      uv.x = (outUv.x - 0.5) * scaleX + 0.5;
    }
    if (u_fitMode == 2) {
      // Return raw uv; main() outputs transparent/black outside [0,1] without cropping
      return uv;
    }
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
      isBackground = true;
      // Cover UV for blurred background fill
      vec2 bg = outUv;
      if (u_srcAspect > u_aspect) {
        bg.x = (outUv.x - 0.5) * (u_aspect / u_srcAspect) + 0.5;
      } else {
        bg.y = (outUv.y - 0.5) * (u_srcAspect / u_aspect) + 0.5;
      }
      return clamp(bg, 0.0, 1.0);
    }
    return uv;
  }

  // Cover crop with free X/Y pan and 30%..250% zoom inside the format frame
  float baseW = (u_srcAspect > u_aspect) ? (u_aspect / u_srcAspect) : 1.0;
  float baseH = (u_srcAspect > u_aspect) ? 1.0 : (u_srcAspect / u_aspect);
  float zoom = max(0.3, u_reframeZoom);
  float visW = baseW / zoom;
  float visH = baseH / zoom;
  float panRangeX = max(0.5, abs(1.0 - visW) * 0.5);
  float panRangeY = max(0.5, abs(1.0 - visH) * 0.5);

  vec2 uv;
  uv.x = (outUv.x - 0.5) * visW + 0.5 - u_reframeX * panRangeX;
  uv.y = (outUv.y - 0.5) * visH + 0.5 - u_reframeY * panRangeY;
  return uv;
}

void main() {
  bool isBlurBg = false;
  vec2 reframedUv = mapReframeUv(v_uv, isBlurBg);
  if (!isBlurBg && (reframedUv.x < 0.0 || reframedUv.x > 1.0 || reframedUv.y < 0.0 || reframedUv.y > 1.0)) {
    outColor = vec4(0.0, 0.0, 0.0, 0.0);
    return;
  }

  // Live Before / After split-screen comparison
  if (u_splitPos >= 0.0) {
    if (abs(v_uv.x - u_splitPos) < u_texelSize.x * 2.0) {
      outColor = vec4(1.0, 0.42, 0.28, 1.0);
      return;
    }
    if (v_uv.x < u_splitPos) {
      vec3 orig;
      if (u_hasOrigTex == 1) {
        orig = texture(u_origTex, clamp(reframedUv, 0.0, 1.0)).rgb;
        if (isBlurBg) orig *= 0.55;
      } else {
        orig = isBlurBg ? sampleCircularBokeh(reframedUv, 14.0) * 0.55 : sampleClamped(reframedUv);
      }
      outColor = vec4(orig, 1.0);
      return;
    }
  }

  if (isBlurBg) {
    vec3 bgColor = sampleCircularBokeh(reframedUv, 16.0) * 0.52;
    outColor = vec4(clamp(bgColor, 0.0, 1.0), 1.0);
    return;
  }

  bool maskedBlack = false;
  vec2 uv = computeLensUv(reframedUv, maskedBlack);
  if (maskedBlack) {
    outColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  // Dynamic motion effects modifying UVs (Camera Shake, Zoom Pulse, RGB Glitch slice)
  float ef = clamp(u_effectIntensity, 0.0, 1.0);
  if (u_effectMode == 4 && ef > 0.005) {
    // Organic handheld camera shake (slight zoom-in prevents black edges)
    float t = u_time;
    vec2 shake = vec2(
      sin(t * 7.3) * 0.6 + sin(t * 17.1) * 0.4,
      cos(t * 6.1) * 0.6 + sin(t * 14.7) * 0.4
    ) * 0.018 * ef;
    float padZoom = 1.0 + 0.045 * ef;
    uv = clamp((uv - 0.5) / padZoom + 0.5 + shake, 0.0, 1.0);
  } else if (u_effectMode == 5 && ef > 0.005) {
    // Velocity Zoom Beat Pulse
    float beat = pow(abs(sin(u_time * 3.14159 * 2.0)), 4.0);
    float z = 1.0 + beat * 0.14 * ef;
    uv = clamp((uv - 0.5) / z + 0.5, 0.0, 1.0);
  } else if (u_effectMode == 3 && ef > 0.005) {
    // RGB Glitch horizontal slice displacement bursts
    float burst = step(0.68, fract(sin(floor(u_time * 8.0) * 91.7) * 43758.5));
    float slice = floor(uv.y * 18.0);
    float randSlice = hash12(vec2(slice, floor(u_time * 16.0))) - 0.5;
    float shift = randSlice * 0.07 * ef * (0.35 + burst * 0.95);
    uv.x = clamp(uv.x + shift, 0.0, 1.0);
  }

  // VHS subtle horizontal tracking wobble
  if (u_vhsAmount > 0.01) {
    float band = sin(v_uv.y * 28.0 + u_time * 9.0);
    float jitter = (hash12(vec2(floor(v_uv.y * 180.0), floor(u_time * 18.0))) - 0.5) * 0.004;
    uv.x = clamp(uv.x + (jitter + band * 0.0008) * u_vhsAmount, 0.0, 1.0);
  }

  float enhanceAmt = (u_enhance > 0.5) ? clamp(u_sharpness / 100.0, 0.0, 1.0) : 0.0;
  vec3 color = applyAiDetailEnhancement(uv, enhanceAmt, u_clarity);

  // Chromatic aberration from filter (Cyberpunk / VHS) or optical lenses (Wide / Fisheye / Helios)
  float caStrength = u_chromatic * 0.0045;
  if (u_lensMode == 1) caStrength += 0.0022;
  if (u_lensMode == 2) caStrength += 0.009;
  if (u_lensMode == 5) caStrength += 0.0085;

  if (caStrength > 0.0005) {
    vec2 fromCenter = uv - 0.5;
    vec2 caOffset = (u_vhsAmount > 0.1)
      ? vec2(caStrength * 1.4, 0.0)
      : fromCenter * length(fromCenter) * caStrength * 2.4;
    color.r = mix(color.r, sampleClamped(uv + caOffset).r, 0.78);
    color.b = mix(color.b, sampleClamped(uv - caOffset).b, 0.78);
  }

  // VHS horizontal chroma smear
  if (u_vhsAmount > 0.01) {
    vec3 smear = (sampleClamped(uv + vec2(u_texelSize.x * 5.0, 0.0)) + sampleClamped(uv - vec2(u_texelSize.x * 5.0, 0.0))) * 0.5;
    float origLuma = luma709(color);
    float smearLuma = luma709(smear);
    vec3 smearedChroma = clamp(vec3(origLuma) + (smear - vec3(smearLuma)), 0.0, 1.0);
    color = mix(color, smearedChroma, u_vhsAmount * 0.65);
  }

  // Lens optical blur / bokeh effects
  if (u_lensMode == 4) {
    // Bokeh f/1.4: crisp subject center, creamy circular bokeh discs toward edges
    vec2 aspectDelta = (uv - 0.5) * vec2(min(1.25, u_aspect * 0.72), 1.0);
    float dist = length(aspectDelta);
    float mask = smoothstep(0.20, 0.68, dist);
    if (mask > 0.01) {
      vec3 bokeh = sampleCircularBokeh(uv, 2.5 + mask * 13.0);
      color = mix(color, bokeh, mask * 0.94);
    }
  } else if (u_lensMode == 5) {
    // Helios 44-2 Vintage: iconic swirly edge bokeh + warm highlight halation
    vec2 fromCenter = uv - 0.5;
    float dist = length(fromCenter);
    float swirlMask = smoothstep(0.22, 0.70, dist);
    if (swirlMask > 0.01) {
      vec3 swirled = sampleSwirlyBokeh(uv, fromCenter, 1.8 + swirlMask * 5.2);
      color = mix(color, swirled, swirlMask * 0.72);
    }
    vec3 halation = sampleBlur8(uv, 6.0);
    float hMask = smoothstep(0.62, 0.96, luma709(halation));
    color = 1.0 - (1.0 - color) * (1.0 - halation * vec3(1.0, 0.66, 0.38) * hMask * 0.34);
  } else if (u_lensMode == 6) {
    // Black Pro-Mist: crisp details + velvety highlight diffusion bloom
    vec3 halo = (sampleBlur8(uv, 4.5) + sampleBlur8(uv, 10.5)) * 0.5;
    float hMask = smoothstep(0.54, 0.95, luma709(halo));
    color = 1.0 - (1.0 - color) * (1.0 - halo * hMask * 0.42);
    color = mix(color, color + vec3(0.025), 0.5 * (1.0 - luma709(color)));
  } else if (u_lensMode == 7) {
    // Tilt-Shift Miniature: horizontal focus plane with progressive top/bottom blur
    float band = abs(v_uv.y - 0.5);
    float mask = smoothstep(0.13, 0.42, band);
    if (mask > 0.01) {
      vec3 blurred = sampleCircularBokeh(uv, 2.0 + mask * 11.0);
      color = mix(color, blurred, mask * 0.92);
    }
    color = applyVibrance(color, 0.20);
  } else if (u_lensMode == 8) {
    // Optical Glass Prism: double-image crystalline edge refraction + rainbow spectral split
    vec2 fromC = uv - 0.5;
    float edge = smoothstep(0.20, 0.56, abs(fromC.x) * 1.45 + abs(fromC.y) * 0.45);
    if (edge > 0.01) {
      vec2 shift = vec2((fromC.x >= 0.0 ? -1.0 : 1.0) * 0.055, -fromC.y * 0.04) * edge;
      vec3 ghost;
      ghost.r = sampleClamped(uv + shift * 0.84).r;
      ghost.g = sampleClamped(uv + shift * 1.00).g;
      ghost.b = sampleClamped(uv + shift * 1.18).b;
      vec3 softGhost = mix(ghost, sampleBlur8(uv + shift, 3.0), 0.35);
      color = mix(color, max(color, softGhost * 0.96), edge * 0.72);
    }
  } else if (u_lensMode == 9) {
    // Macro 100mm f/2.8: ultra-crisp narrow central sweet spot + creamy close-up bokeh falloff
    vec2 delta = (uv - 0.5) * vec2(min(1.25, u_aspect * 0.72), 1.0);
    float d = length(delta);
    float blurMask = smoothstep(0.13, 0.44, d);
    if (blurMask > 0.01) {
      vec3 macroBokeh = sampleCircularBokeh(uv, 3.0 + blurMask * 16.0);
      color = mix(color, macroBokeh, blurMask * 0.96);
    }
    // Boost micro-texture clarity inside the macro focal spot
    float sharpMask = 1.0 - blurMask;
    if (sharpMask > 0.05) {
      vec3 localAvg = sampleBlur8(uv, 1.6);
      color = clamp(color + (color - localAvg) * 0.55 * sharpMask, 0.0, 1.0);
    }
  } else if (u_lensMode == 11) {
    // Cinema Split Diopter: sharp right foreground, optical diopter blur seam near center, defocused left plane
    float seam = exp(-pow((uv.x - 0.48) * 15.0, 2.0));
    float leftFocus = smoothstep(0.51, 0.34, uv.x);
    if (leftFocus > 0.01) {
      vec2 magUv = vec2((uv.x - 0.25) * 0.94 + 0.25, (uv.y - 0.5) * 0.96 + 0.5);
      vec3 leftPlane = sampleCircularBokeh(magUv, 2.5 + leftFocus * 7.5);
      color = mix(color, leftPlane, leftFocus * 0.85);
    }
    if (seam > 0.02) {
      vec3 seamBlur = sampleBlur8(uv, 8.0);
      color = mix(color, seamBlur + vec3(0.03, 0.025, 0.02), seam * 0.75);
    }
  } else if (u_lensMode == 12) {
    // Cine 35mm Prime: refined optical corner softness + warm delicate highlight halation
    float dist = length(uv - 0.5);
    float cornerSoft = smoothstep(0.38, 0.78, dist);
    if (cornerSoft > 0.01) {
      color = mix(color, sampleBlur8(uv, 2.5 + cornerSoft * 3.0), cornerSoft * 0.48);
    }
    vec3 warmHalo = sampleBlur8(uv, 5.5);
    float h = smoothstep(0.70, 0.97, luma709(warmHalo));
    color = 1.0 - (1.0 - color) * (1.0 - warmHalo * vec3(1.0, 0.86, 0.72) * h * 0.22);
  } else if (u_lensMode == 13) {
    // Halo Cristal: radial glass echo ring + subtle iridescent prism dispersion around the perimeter
    vec2 fromC = uv - 0.5;
    float dist = length(fromC);
    float ring = smoothstep(0.24, 0.54, dist);
    if (ring > 0.01) {
      vec2 dir = (dist > 0.001) ? fromC / dist : vec2(1.0, 0.0);
      vec2 echoUv = clamp(uv - dir * 0.075 * ring, 0.0, 1.0);
      vec3 echo;
      echo.r = sampleClamped(echoUv + dir * 0.010).r;
      echo.g = sampleClamped(echoUv).g;
      echo.b = sampleClamped(echoUv - dir * 0.010).b;
      vec3 softRing = mix(echo, sampleBlur8(echoUv, 5.0), 0.45);
      color = mix(color, 1.0 - (1.0 - color) * (1.0 - softRing * 0.58), ring * 0.82);
    }
  }

  // Filter highlight bloom (Golden Hour, Dreamy, Cyberpunk, Soft Focus, 35mm)
  if (u_bloom > 0.005) {
    vec3 glow = (sampleBlur8(uv, 4.0) + sampleBlur8(uv, 9.0)) * 0.5;
    float h = smoothstep(0.45, 0.95, luma709(glow));
    color = 1.0 - (1.0 - color) * (1.0 - glow * h * u_bloom * 0.85);
  }

  // Exposure
  float expGain = pow(2.0, u_exposure / 85.0);
  color = clamp(color * expGain, 0.0, 1.0);

  // True RGB White Balance (preserves deep blacks)
  color = clamp(color * u_wb, 0.0, 1.0);

  // Contrast
  float contrastFactor = max(0.05, 1.0 + u_contrast / 100.0);
  color = clamp((color - 0.5) * contrastFactor + 0.5, 0.0, 1.0);

  // Shadows & Highlights with corrected intuitive polarity:
  // u_shadows < 0 => QUITA sombra (aclara/levanta zonas oscuras)
  // u_shadows > 0 => AUMENTA sombra (oscurece/profundiza zonas oscuras)
  if (abs(u_shadows) > 0.01 || abs(u_highlights) > 0.01) {
    float l = luma709(color);

    if (u_shadows < -0.01) {
      float lift = (-u_shadows) / 100.0;
      float sMask = pow(1.0 - smoothstep(0.0, 0.64, l), 1.3);
      vec3 lifted = pow(max(color, vec3(0.0005)), vec3(1.0 / (1.0 + lift * 1.25)));
      lifted += vec3(lift * 0.055 * (1.0 - l));
      color = mix(color, clamp(lifted, 0.0, 1.0), sMask);
    } else if (u_shadows > 0.01) {
      float deepen = u_shadows / 100.0;
      float sMask = pow(1.0 - smoothstep(0.0, 0.64, l), 1.25);
      vec3 deepened = pow(max(color, vec3(0.0)), vec3(1.0 + deepen * 1.85));
      color = mix(color, deepened, sMask);
    }

    float l2 = luma709(color);
    if (u_highlights < -0.01) {
      float rec = (-u_highlights) / 100.0;
      float hMask = pow(smoothstep(0.36, 1.0, l2), 1.2);
      vec3 recovered = color * (1.0 - rec * 0.36 * hMask);
      color = mix(color, recovered, hMask);
    } else if (u_highlights > 0.01) {
      float boost = u_highlights / 100.0;
      float hMask = pow(smoothstep(0.36, 1.0, l2), 1.2);
      vec3 boosted = 1.0 - (1.0 - color) * (1.0 - boost * 0.48 * hMask);
      color = mix(color, boosted, hMask);
    }
  }

  // 3-Way Split Toning (Shadows / Midtones / Highlights)
  float toneLuma = luma709(color);
  float wShadow = 1.0 - smoothstep(0.0, 0.55, toneLuma);
  float wHigh = smoothstep(0.45, 1.0, toneLuma);
  float wMid = max(0.0, 1.0 - wShadow - wHigh);
  vec3 tintMatrix = u_shadowsRgb * wShadow + u_midtonesRgb * wMid + u_highlightsRgb * wHigh;
  color = clamp(color * tintMatrix, 0.0, 1.0);

  // Filmic S-Curve
  if (u_sCurve > 0.005) {
    vec3 s = color * color * (3.0 - 2.0 * color);
    color = mix(color, s, clamp(u_sCurve, 0.0, 0.85));
  }

  // Lifted film blacks (Portra, 35mm, Dreamy, VHS)
  if (u_blackLift > 0.001) {
    color = u_blackLift + color * (1.0 - u_blackLift);
  }

  // Vibrance (skin-safe) + User Saturation
  color = applyVibrance(color, u_vibrance);
  float lSat = luma709(color);
  color = clamp(mix(vec3(lSat), color, max(0.0, 1.0 + u_saturation / 100.0)), 0.0, 1.0);

  // Panchromatic B&W (Noir) — weights red slightly lower for sculpted skin/contrast
  if (u_bwAmount > 0.005) {
    float panchro = dot(color, vec3(0.28, 0.60, 0.12));
    vec3 bw = vec3(panchro) * mix(u_shadowsRgb, u_highlightsRgb, panchro);
    color = mix(color, clamp(bw, 0.0, 1.0), u_bwAmount);
  }

  // Custom 3D .cube LUT (hardware trilinear interpolation in WebGL2)
  if (u_lutIntensity > 0.005 && u_lutSize >= 2.0) {
    vec3 lutCoord = (clamp(color, 0.0, 1.0) * (u_lutSize - 1.0) + 0.5) / u_lutSize;
    vec3 lutColor = texture(u_lut, lutCoord).rgb;
    color = mix(color, clamp(lutColor, 0.0, 1.0), clamp(u_lutIntensity, 0.0, 1.0));
  }

  // Anamorphic dynamic horizontal highlight flare
  if (u_lensMode == 3) {
    vec3 flare = sampleAnamorphicFlare(uv);
    color = 1.0 - (1.0 - color) * (1.0 - clamp(flare, 0.0, 0.85));
  }

  // 4-Point Starburst filter on real bright speculars
  if (u_lensMode == 10) {
    vec3 star = sampleStarburst4(uv);
    color = 1.0 - (1.0 - color) * (1.0 - clamp(star, 0.0, 0.88));
  }

  // VHS scanlines
  if (u_vhsAmount > 0.01) {
    float scan = sin(gl_FragCoord.y * 1.5707963) * 0.5 + 0.5;
    color *= mix(1.0, mix(0.84, 1.0, scan), u_vhsAmount);
  }

  // Organic film grain (weighted subtly stronger in midtones/shadows like real silver halide)
  if (u_grain > 0.002) {
    float n = hash12(gl_FragCoord.xy + fract(u_time * 13.7) * 200.0) - 0.5;
    float midWeight = 1.0 - abs(luma709(color) - 0.45);
    color = clamp(color + vec3(n * u_grain * (0.7 + midWeight * 0.7)), 0.0, 1.0);
  }

  // Dynamic CapCut-style GPU video effects (Edge Glow, Light Leak, RGB Glitch, Angel Aura, CRT, Flash, Pulse)
  if (u_effectMode == 1 && ef > 0.005) {
    // Edge Glow (Sobel contour detection + soft neon aura)
    float gx = luma709(sampleClamped(uv + vec2(u_texelSize.x * 2.0, 0.0))) - luma709(sampleClamped(uv - vec2(u_texelSize.x * 2.0, 0.0)));
    float gy = luma709(sampleClamped(uv + vec2(0.0, u_texelSize.y * 2.0))) - luma709(sampleClamped(uv - vec2(0.0, u_texelSize.y * 2.0)));
    float edge = smoothstep(0.08, 0.35, sqrt(gx * gx + gy * gy));
    vec3 glowTint = mix(vec3(0.45, 0.78, 1.0), vec3(1.0, 0.52, 0.85), v_uv.x);
    color = 1.0 - (1.0 - color) * (1.0 - glowTint * edge * ef * 0.78);
  } else if (u_effectMode == 2 && ef > 0.005) {
    // Analog Light Leak / Film Burn drifting smoothly
    float drift = sin(u_time * 1.35) * 0.22;
    float leak1 = exp(-pow((v_uv.x - (0.12 + drift)) * 2.6, 2.0) - pow((v_uv.y - 0.35) * 1.4, 2.0));
    float leak2 = exp(-pow((v_uv.x - (0.92 - drift * 0.8)) * 3.0, 2.0) - pow((v_uv.y - 0.72) * 1.6, 2.0));
    vec3 leakColor = vec3(1.0, 0.38, 0.12) * leak1 * 0.65 + vec3(1.0, 0.72, 0.25) * leak2 * 0.52;
    color = 1.0 - (1.0 - color) * (1.0 - leakColor * ef);
  } else if (u_effectMode == 3 && ef > 0.005) {
    // RGB Glitch chromatic split
    float splitAmt = 0.012 * ef * (0.6 + 0.4 * sin(u_time * 24.0));
    color.r = mix(color.r, sampleClamped(uv + vec2(splitAmt, 0.0)).r, 0.85);
    color.b = mix(color.b, sampleClamped(uv - vec2(splitAmt, 0.0)).b, 0.85);
  } else if (u_effectMode == 6 && ef > 0.005) {
    // Angel Aura / Dreamy Glow
    vec3 aura = (sampleBlur8(uv, 6.0) + sampleBlur8(uv, 14.0)) * 0.5;
    float h = smoothstep(0.42, 0.94, luma709(aura));
    vec3 tint = mix(vec3(1.0, 0.92, 0.98), vec3(0.92, 0.96, 1.0), v_uv.y);
    color = 1.0 - (1.0 - color) * (1.0 - aura * tint * h * ef * 0.72);
  } else if (u_effectMode == 7 && ef > 0.005) {
    // Retro CRT TV phosphor & scanlines
    float scan = sin(gl_FragCoord.y * 2.2) * 0.5 + 0.5;
    float subpx = sin(gl_FragCoord.x * 2.1) * 0.5 + 0.5;
    vec3 crtMask = vec3(
      mix(0.88, 1.05, subpx),
      mix(0.92, 1.04, 1.0 - abs(subpx - 0.5) * 2.0),
      mix(0.88, 1.06, 1.0 - subpx)
    );
    color = mix(color, color * crtMask * mix(0.76, 1.04, scan), ef * 0.85);
  } else if (u_effectMode == 8 && ef > 0.005) {
    // Flash Beat rhythmic camera flash
    float pulse = pow(max(0.0, sin(u_time * 3.14159 * 2.0)), 10.0);
    color = clamp(color + vec3(1.0, 0.97, 0.92) * pulse * 0.42 * ef, 0.0, 1.0);
  } else if (u_effectMode == 9 && ef > 0.005) {
    // Cinematic shadow breathing pulse
    float breath = (sin(u_time * 2.4) * 0.5 + 0.5) * ef;
    float dist = length(v_uv - 0.5);
    color *= 1.0 - smoothstep(0.22, 0.82, dist) * breath * 0.48;
  } else if (u_effectMode == 10 && ef > 0.005) {
    // Retro DV camcorder (clearly visible even when paused)
    float scan = sin(gl_FragCoord.y * 1.5 + u_time * 8.0) * 0.5 + 0.5;
    float shift = 0.011 * ef;
    color.r = mix(color.r, sampleClamped(uv + vec2(shift, 0.0)).r, 0.85);
    color.b = mix(color.b, sampleClamped(uv - vec2(shift, 0.0)).b, 0.85);
    color = mix(color, color * vec3(1.06, 1.02, 0.86), 0.55 * ef);
    color *= mix(0.84, 1.05, scan);
    color = clamp(color + vec3(0.04, 0.025, 0.0) * ef, 0.0, 1.0);
  } else if (u_effectMode == 11 && ef > 0.005) {
    // Chromatic RGB radial split (baseline visible even at t=0 + rhythmic pulse)
    vec2 dir = uv - 0.5;
    float p = (0.45 + 0.55 * (sin(u_time * 5.0) * 0.5 + 0.5)) * 0.036 * ef;
    color.r = mix(color.r, sampleClamped(uv + dir * p).r, 0.92);
    color.b = mix(color.b, sampleClamped(uv - dir * p).b, 0.92);
  } else if (u_effectMode == 12 && ef > 0.005) {
    // Strobe Beat (baseline club contrast + rhythmic beat flash)
    float beat = pow(max(0.0, sin(u_time * 6.28318 * 1.8 + 0.85)), 4.0);
    float baseBoost = 0.35 + beat * 0.65;
    color = clamp((color - 0.5) * (1.0 + baseBoost * 0.65 * ef) + 0.5 + beat * 0.22 * ef, 0.0, 1.0);
  } else if (u_effectMode == 13 && ef > 0.005) {
    // Soft Blur dreamy edge softness
    vec3 soft = (sampleBlur8(uv, 7.5 * ef) + sampleBlur8(uv, 14.0 * ef)) * 0.5;
    float edgeMask = smoothstep(0.08, 0.62, length(v_uv - 0.5));
    color = mix(color, soft, clamp((0.25 + edgeMask * 0.75) * ef, 0.0, 0.94));
  } else if (u_effectMode == 14 && ef > 0.005) {
    // Prisma Espejo symmetric border reflection
    vec2 centered = uv - 0.5;
    vec2 mUv = vec2(abs(centered.x), centered.y);
    vec3 mirrorCol = sampleClamped(vec2(0.5) - mUv * 0.85);
    float rim = smoothstep(0.18, 0.52, length(v_uv - 0.5));
    color = mix(color, mirrorCol, clamp(rim * 0.82 * ef, 0.0, 0.9));
  } else if (u_effectMode == 15 && ef > 0.005) {
    // VHS Glitch horizontal tracking bands + chromatic bleed
    float band = sin(v_uv.y * 22.0 + u_time * 9.0) * sin(v_uv.y * 7.0 - u_time * 4.5);
    float tear = smoothstep(0.55, 0.95, abs(band)) * 0.032 * ef;
    vec2 vhsUv = vec2(clamp(uv.x + tear * sign(band), 0.0, 1.0), uv.y);
    vec3 vhsCol = sampleClamped(vhsUv);
    vhsCol.r = sampleClamped(vhsUv + vec2(0.012 * ef, 0.0)).r;
    vhsCol.b = sampleClamped(vhsUv - vec2(0.012 * ef, 0.0)).b;
    float lineNoise = (hash12(vec2(floor(gl_FragCoord.y * 0.5), floor(u_time * 24.0))) - 0.5) * 0.14 * ef;
    color = clamp(mix(color, vhsCol, 0.88) + vec3(lineNoise), 0.0, 1.0);
  } else if (u_effectMode == 16 && ef > 0.005) {
    // Destellos / Dream Sparkle on bright areas
    vec3 star = sampleStarburst4(uv);
    float twinkle = 0.72 + 0.28 * sin(u_time * 6.0 + v_uv.x * 12.0);
    color = 1.0 - (1.0 - color) * (1.0 - clamp(star * (0.75 + ef * 0.9) * twinkle, 0.0, 0.92));
  } else if (u_effectMode == 17 && ef > 0.005) {
    // Barras Cine 2.39:1 letterbox + film contrast
    float barH = 0.115 * ef;
    color = clamp((color - 0.5) * (1.0 + 0.16 * ef) + 0.5, 0.0, 1.0);
    if (v_uv.y < barH || v_uv.y > 1.0 - barH) {
      color = vec3(0.0);
    }
  } else if (u_effectMode == 18 && ef > 0.005) {
    // Térmico infrared heat-map
    float lum = luma709(color);
    vec3 therm = lum < 0.25
      ? mix(vec3(0.06, 0.02, 0.28), vec3(0.45, 0.0, 0.65), lum / 0.25)
      : lum < 0.55
        ? mix(vec3(0.45, 0.0, 0.65), vec3(0.95, 0.25, 0.05), (lum - 0.25) / 0.30)
        : lum < 0.82
          ? mix(vec3(0.95, 0.25, 0.05), vec3(1.0, 0.88, 0.15), (lum - 0.55) / 0.27)
          : mix(vec3(1.0, 0.88, 0.15), vec3(1.0, 1.0, 1.0), (lum - 0.82) / 0.18);
    color = mix(color, therm, clamp(ef * 1.05, 0.0, 1.0));
  } else if (u_effectMode == 19 && ef > 0.005) {
    // Espejo 4x full 4-quadrant kaleidoscope
    vec2 kUv = abs(fract(uv * 2.0) - 0.5) * 2.0;
    vec3 kCol = sampleClamped(kUv);
    color = mix(color, kCol, clamp(ef * 1.15, 0.0, 1.0));
  } else if (u_effectMode == 20 && ef > 0.005) {
    // Estela Glow radial motion blur + bloom
    vec2 dir = (uv - 0.5) * 0.038 * ef;
    vec3 trail = (
      sampleClamped(uv - dir * 0.25) +
      sampleClamped(uv - dir * 0.55) +
      sampleClamped(uv - dir * 0.85) +
      sampleClamped(uv + dir * 0.35)
    ) * 0.25;
    float h = smoothstep(0.45, 0.95, luma709(trail));
    color = mix(color, trail, 0.72 * ef);
    color = 1.0 - (1.0 - color) * (1.0 - trail * h * ef * 0.55);
  } else if (u_effectMode == 21 && ef > 0.005) {
    // Escáner Neón: animated horizontal cyan/magenta scan beam
    float beamPos = fract(u_time * 0.38);
    float dist = abs(uv.y - beamPos);
    float beam = exp(-dist * 26.0) * ef;
    vec3 beamCol = mix(vec3(0.1, 0.85, 1.0), vec3(0.95, 0.25, 0.75), uv.x);
    color += beamCol * beam * 0.65;
  } else if (u_effectMode == 22 && ef > 0.005) {
    // Sueño Ámbar: warm golden dreamy bloom
    vec3 b = (sampleClamped(uv + vec2(0.004, 0.003)) + sampleClamped(uv - vec2(0.004, 0.003))) * 0.5;
    float hi = smoothstep(0.42, 0.95, luma709(b));
    color += vec3(1.0, 0.68, 0.24) * hi * ef * 0.42;
  } else if (u_effectMode == 23 && ef > 0.005) {
    // Rejilla Cyber: subtle futuristic grid overlay
    float gx = smoothstep(0.94, 1.0, abs(sin(uv.x * 48.0)));
    float gy = smoothstep(0.94, 1.0, abs(sin(uv.y * 28.0 + u_time * 0.8)));
    color += vec3(0.15, 0.88, 0.95) * max(gx, gy) * ef * 0.28;
  } else if (u_effectMode == 24 && ef > 0.005) {
    // Halo Anamórfico: horizontal flare streak across highlights
    vec3 streak = (
      sampleClamped(uv + vec2(0.015, 0.0)) +
      sampleClamped(uv - vec2(0.015, 0.0)) +
      sampleClamped(uv + vec2(0.032, 0.0)) +
      sampleClamped(uv - vec2(0.032, 0.0))
    ) * 0.25;
    float h = smoothstep(0.62, 0.98, luma709(streak));
    color += vec3(0.35, 0.72, 1.0) * h * ef * 0.52;
  }

  // Vignette (plus subtle optical falloff for wide, fisheye, vintage glass, cine35, macro)
  float extraVig = (u_lensMode == 1) ? 14.0
    : (u_lensMode == 2) ? 34.0
    : (u_lensMode == 5) ? 24.0
    : (u_lensMode == 9) ? 16.0
    : (u_lensMode == 12) ? 18.0
    : 0.0;
  float totalVig = u_vignette + extraVig;
  if (totalVig > 0.0) {
    float dist = length(v_uv - 0.5);
    float vig = smoothstep(0.30, 0.86, dist);
    color *= 1.0 - vig * min(0.88, totalVig / 150.0);
  }

  outColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;

const LENS_MODE_MAP = {
  none: 0,
  wide: 1,
  fish: 2,
  anamorphic: 3,
  bokeh: 4,
  vintageGlass: 5,
  proMist: 6,
  tiltShift: 7,
  prism: 8,
  macro: 9,
  starFilter: 10,
  splitDiopter: 11,
  cine35: 12,
  haloGlass: 13,
};

const EFFECT_MODE_MAP = {
  none: 0,
  edgeGlow: 1,
  lightLeak: 2,
  rgbGlitch: 3,
  cameraShake: 4,
  zoomPulse: 5,
  angelAura: 6,
  crtRetro: 7,
  flashBeat: 8,
  vignettePulse: 9,
  retroDv: 10,
  chromaticPulse: 11,
  strobeBeat: 12,
  softBlur: 13,
  kaleidoscope: 14,
  vhsGlitch: 15,
  dreamSparkle: 16,
  cinemaBars: 17,
  thermalVision: 18,
  mirrorSplit: 19,
  motionBlur: 20,
  neonScan: 21,
  amberDream: 22,
  cyberGrid: 23,
  cineHalo: 24,
};

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader compile error: ${log}`);
  }
  return shader;
}

function createWebGL2Engine(canvas) {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    premultipliedAlpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  if (!gl) return null;

  try {
    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
    const program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw new Error(`Program link error: ${log}`);
    }

    const posBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    const posLoc = gl.getAttribLocation(program, 'a_pos');
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    // 3D LUT texture (initialized with 2x2x2 identity cube)
    const lutTexture = gl.createTexture();
    let activeLutSize = 0;
    const identityLut = new Uint8Array([
      0, 0, 0, 255,       255, 0, 0, 255,
      0, 255, 0, 255,     255, 255, 0, 255,
      0, 0, 255, 255,     255, 0, 255, 255,
      0, 255, 255, 255,   255, 255, 255, 255,
    ]);
    gl.bindTexture(gl.TEXTURE_3D, lutTexture);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, 2, 2, 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, identityLut);

    const origTexture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, origTexture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([0, 0, 0, 255])
    );

    const uniforms = {};
    let lastTexSource = null;
    let lastTexTime = -1;
    let lastTexWidth = 0;
    let lastTexHeight = 0;
    const uniformNames = [
      'u_tex',
      'u_origTex',
      'u_hasOrigTex',
      'u_lut',
      'u_lutSize',
      'u_lutIntensity',
      'u_texelSize',
      'u_sourceSize',
      'u_upscaleFactor',
      'u_aspect',
      'u_srcAspect',
      'u_fitMode',
      'u_reframeX',
      'u_reframeY',
      'u_reframeZoom',
      'u_time',
      'u_splitPos',
      'u_exposure',
      'u_contrast',
      'u_saturation',
      'u_shadows',
      'u_highlights',
      'u_wb',
      'u_vignette',
      'u_enhance',
      'u_sharpness',
      'u_denoiseScale',
      'u_shadowsRgb',
      'u_midtonesRgb',
      'u_highlightsRgb',
      'u_sCurve',
      'u_blackLift',
      'u_vibrance',
      'u_clarity',
      'u_bloom',
      'u_grain',
      'u_chromatic',
      'u_bwAmount',
      'u_vhsAmount',
      'u_lensMode',
      'u_effectMode',
      'u_effectIntensity',
    ];
    for (const name of uniformNames) {
      uniforms[name] = gl.getUniformLocation(program, name);
    }

    const rendererDebug = gl.getExtension('WEBGL_debug_renderer_info');
    const gpuLabel = rendererDebug
      ? gl.getParameter(rendererDebug.UNMASKED_RENDERER_WEBGL)
      : 'WebGL2 GPU';

    let lastLutRef = null;

    return {
      backend: 'webgl2',
      gpuLabel,
      setLut(parsedLut) {
        const nextRef = parsedLut && parsedLut.size && parsedLut.data ? parsedLut : null;
        if (nextRef === lastLutRef) return;
        lastLutRef = nextRef;
        gl.bindTexture(gl.TEXTURE_3D, lutTexture);
        if (!nextRef) {
          activeLutSize = 0;
          gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, 2, 2, 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, identityLut);
          return;
        }
        const s = nextRef.size;
        activeLutSize = s;
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, s, s, s, 0, gl.RGBA, gl.UNSIGNED_BYTE, nextRef.data);
      },
      render(source, state, timeSec = 0, options = {}) {
        const width = canvas.width;
        const height = canvas.height;
        if (!width || !height) return;

        const effective = computeEffectiveSettings(state);
        const wb = temperatureToRgbMultipliers(effective.temperature);
        const splitPos = typeof options.splitPos === 'number' ? options.splitPos : -1;
        const srcW = source.videoWidth || source.width || width;
        const srcH = source.videoHeight || source.height || height;
        const rawScale = Math.max(width / Math.max(1, srcW), height / Math.max(1, srcH));
        const upscaleFactor = options.aiUpscale && rawScale > 1.02 ? rawScale : 1.0;

        gl.viewport(0, 0, width, height);
        gl.useProgram(program);
        gl.bindVertexArray(vao);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        const srcTime = typeof source.currentTime === 'number' ? source.currentTime : -1;
        const canReuseTex =
          options.reuseSourceTexture === true &&
          !options.forceUpload &&
          source === lastTexSource &&
          srcW === lastTexWidth &&
          srcH === lastTexHeight &&
          srcTime === lastTexTime;
        if (!canReuseTex) {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
          lastTexSource = source;
          lastTexWidth = srcW;
          lastTexHeight = srcH;
          lastTexTime = srcTime;
        }

        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_3D, lutTexture);

        const hasOrig = Boolean(options.compareSource) && splitPos >= 0;
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, origTexture);
        if (hasOrig) {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, options.compareSource);
        }

        gl.uniform1i(uniforms.u_tex, 0);
        gl.uniform1i(uniforms.u_lut, 1);
        gl.uniform1i(uniforms.u_origTex, 2);
        gl.uniform1i(uniforms.u_hasOrigTex, hasOrig ? 1 : 0);
        gl.uniform1f(uniforms.u_lutSize, activeLutSize);
        gl.uniform1f(uniforms.u_lutIntensity, activeLutSize >= 2 ? effective.lutIntensity : 0.0);
        gl.uniform2f(uniforms.u_texelSize, 1 / width, 1 / height);
        gl.uniform2f(uniforms.u_sourceSize, srcW, srcH);
        gl.uniform1f(uniforms.u_upscaleFactor, upscaleFactor);
        gl.uniform1f(uniforms.u_aspect, width / height);
        gl.uniform1f(uniforms.u_srcAspect, srcW / Math.max(1, srcH));
        const tracked =
          options.subjectTrack || state.subjectTrack
            ? interpolateSubjectTrack(options.subjectTrack || state.subjectTrack, timeSec)
            : null;
        const activeReframeX = tracked ? tracked.reframeX : effective.reframeX;
        const activeReframeY = tracked ? tracked.reframeY : (effective.reframeY || 0);
        const activeReframeZoom = tracked ? tracked.reframeZoom : (effective.reframeZoom || 100);

        gl.uniform1i(
          uniforms.u_fitMode,
          effective.fitMode === 'blur' ? 1 : effective.fitMode === 'contain' ? 2 : 0
        );
        gl.uniform1f(uniforms.u_reframeX, activeReframeX / 100);
        gl.uniform1f(uniforms.u_reframeY, activeReframeY / 100);
        gl.uniform1f(uniforms.u_reframeZoom, Math.max(0.3, activeReframeZoom / 100));
        gl.uniform1f(uniforms.u_time, timeSec);
        gl.uniform1f(uniforms.u_splitPos, splitPos);

        gl.uniform1f(uniforms.u_exposure, effective.exposure);
        gl.uniform1f(uniforms.u_contrast, effective.contrast);
        gl.uniform1f(uniforms.u_saturation, effective.saturation);
        gl.uniform1f(uniforms.u_shadows, effective.shadows);
        gl.uniform1f(uniforms.u_highlights, effective.highlights);
        gl.uniform3f(uniforms.u_wb, wb[0], wb[1], wb[2]);
        gl.uniform1f(uniforms.u_vignette, effective.vignette);

        // Always honor user's Mejora inteligente toggle/slider; skip bilateral smoothing on Real-ESRGAN frames
        gl.uniform1f(uniforms.u_enhance, effective.enhance ? 1.0 : 0.0);
        gl.uniform1f(
          uniforms.u_sharpness,
          options.skipAiEnhance ? effective.sharpness * 0.55 : effective.sharpness
        );
        gl.uniform1f(uniforms.u_denoiseScale, options.skipAiEnhance ? 0.0 : 1.0);

        gl.uniform3fv(uniforms.u_shadowsRgb, effective.shadowsRgb);
        gl.uniform3fv(uniforms.u_midtonesRgb, effective.midtonesRgb);
        gl.uniform3fv(uniforms.u_highlightsRgb, effective.highlightsRgb);
        gl.uniform1f(uniforms.u_sCurve, effective.sCurve);
        gl.uniform1f(uniforms.u_blackLift, effective.blackLift);
        gl.uniform1f(uniforms.u_vibrance, effective.vibrance);
        gl.uniform1f(uniforms.u_clarity, effective.clarity);
        gl.uniform1f(uniforms.u_bloom, effective.bloom);
        gl.uniform1f(uniforms.u_grain, effective.grain);
        gl.uniform1f(uniforms.u_chromatic, effective.chromatic);
        gl.uniform1f(uniforms.u_bwAmount, effective.bwAmount);
        gl.uniform1f(uniforms.u_vhsAmount, effective.vhsAmount);

        gl.uniform1i(uniforms.u_lensMode, LENS_MODE_MAP[effective.lens] ?? 0);
        gl.uniform1i(uniforms.u_effectMode, EFFECT_MODE_MAP[effective.effect] ?? 0);
        gl.uniform1f(uniforms.u_effectIntensity, effective.effectIntensity);

        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      },
      clear() {
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
      },
      dispose() {
        gl.deleteTexture(texture);
        gl.deleteTexture(origTexture);
        gl.deleteTexture(lutTexture);
        gl.deleteBuffer(posBuffer);
        gl.deleteVertexArray(vao);
        gl.deleteProgram(program);
      },
    };
  } catch (err) {
    console.warn('WebGL2 initialization failed, falling back to Canvas 2D:', err);
    return null;
  }
}

function createCanvas2DEngine(canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const scratchCanvas = document.createElement('canvas');
  const scratchCtx = scratchCanvas.getContext('2d', { willReadFrequently: true });

  function ensureScratch(width, height) {
    if (scratchCanvas.width !== width || scratchCanvas.height !== height) {
      scratchCanvas.width = width;
      scratchCanvas.height = height;
    }
  }

  function applyColorAndTones(width, height, effective) {
    const wb = temperatureToRgbMultipliers(effective.temperature);
    const image = ctx.getImageData(0, 0, width, height);
    const data = image.data;
    const shadows = effective.shadows;
    const highlights = effective.highlights;
    const sRgb = effective.shadowsRgb;
    const mRgb = effective.midtonesRgb;
    const hRgb = effective.highlightsRgb;
    const lift = effective.blackLift * 255;

    for (let i = 0; i < data.length; i += 4) {
      let r = data[i] * wb[0];
      let g = data[i + 1] * wb[1];
      let b = data[i + 2] * wb[2];

      let lum = (r * 0.2126 + g * 0.7152 + b * 0.0722) / 255;

      // Polarity: shadows < 0 lifts darks (removes shadow); shadows > 0 deepens darks (adds shadow)
      if (shadows !== 0) {
        const sMask = Math.max(0, 1 - lum / 0.64);
        const delta = -shadows * sMask * 0.85;
        r += delta;
        g += delta;
        b += delta;
      }

      if (highlights !== 0 && lum > 0.36) {
        const hMask = (lum - 0.36) / 0.64;
        const delta = highlights * hMask * 0.75;
        r += delta;
        g += delta;
        b += delta;
      }

      // 3-way split tone
      lum = Math.max(0, Math.min(1, (r * 0.2126 + g * 0.7152 + b * 0.0722) / 255));
      const wS = Math.max(0, 1 - lum * 2);
      const wH = Math.max(0, lum * 2 - 1);
      const wM = Math.max(0, 1 - wS - wH);
      r = r * (sRgb[0] * wS + mRgb[0] * wM + hRgb[0] * wH) + lift;
      g = g * (sRgb[1] * wS + mRgb[1] * wM + hRgb[1] * wH) + lift;
      b = b * (sRgb[2] * wS + mRgb[2] * wM + hRgb[2] * wH) + lift;

      if (effective.bwAmount > 0.01) {
        const gray = r * 0.28 + g * 0.60 + b * 0.12;
        r = r + (gray - r) * effective.bwAmount;
        g = g + (gray - g) * effective.bwAmount;
        b = b + (gray - b) * effective.bwAmount;
      }

      data[i] = r < 0 ? 0 : r > 255 ? 255 : r;
      data[i + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
      data[i + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
    }
    ctx.putImageData(image, 0, 0);
  }

  return {
    backend: 'canvas2d',
    gpuLabel: 'Canvas 2D (CPU fallback)',
    setLut() {},
    render(source, state, _timeSec = 0, options = {}) {
      const width = canvas.width;
      const height = canvas.height;
      if (!width || !height) return;

      const effective = computeEffectiveSettings(state);
      const srcW = source.videoWidth || source.width || width;
      const srcH = source.videoHeight || source.height || height;
      const rawScale = Math.max(width / Math.max(1, srcW), height / Math.max(1, srcH));
      const upscaleActive = Boolean(options.aiUpscale) && rawScale > 1.02;

      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.filter = `brightness(${100 + effective.exposure / 2}%) contrast(${100 + effective.contrast}%) saturate(${100 + effective.saturation}%)`;
      ctx.drawImage(source, 0, 0, width, height);
      ctx.restore();

      applyColorAndTones(width, height, effective);

      if ((effective.enhance && effective.sharpness > 0) || upscaleActive) {
        const boost = upscaleActive
          ? Math.max(effective.sharpness, Math.min(85, Math.round(40 + (rawScale - 1) * 35)))
          : effective.sharpness;
        LocalEnhancer.enhance(ctx, width, height, boost);
      }

      if (effective.vignette > 0) {
        const g = ctx.createRadialGradient(
          width / 2,
          height / 2,
          Math.min(width, height) * 0.25,
          width / 2,
          height / 2,
          Math.max(width, height) * 0.72
        );
        g.addColorStop(0, 'transparent');
        g.addColorStop(1, `rgba(0,0,0,${Math.min(0.85, effective.vignette / 150)})`);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, width, height);
      }

      if (typeof options.splitPos === 'number' && options.splitPos >= 0) {
        const splitX = Math.round(width * options.splitPos);
        ensureScratch(width, height);
        scratchCtx.clearRect(0, 0, width, height);
        scratchCtx.drawImage(source, 0, 0, width, height);
        ctx.drawImage(scratchCanvas, 0, 0, splitX, height, 0, 0, splitX, height);
        ctx.fillStyle = '#ff6b47';
        ctx.fillRect(splitX - 1, 0, 2, height);
      }
    },
    clear() {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    },
    dispose() {},
  };
}

export function createVideoRenderer(canvas) {
  return createWebGL2Engine(canvas) || createCanvas2DEngine(canvas);
}

// Shared offscreen GPU renderer so filter thumbnails match the real shader 100%
let sharedThumbCanvas = null;
let sharedThumbRenderer = null;

function getThumbnailRenderer() {
  if (!sharedThumbRenderer) {
    sharedThumbCanvas = document.createElement('canvas');
    sharedThumbCanvas.width = 240;
    sharedThumbCanvas.height = 135;
    sharedThumbRenderer = createVideoRenderer(sharedThumbCanvas);
  }
  return { canvas: sharedThumbCanvas, renderer: sharedThumbRenderer };
}

/**
 * Checks if a captured canvas frame is mostly pure black (e.g. fade-in at t=0).
 */
export function isCanvasFrameMostlyBlack(sourceCanvas) {
  const ctx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || !sourceCanvas.width || !sourceCanvas.height) return true;
  const w = Math.min(48, sourceCanvas.width);
  const h = Math.min(27, sourceCanvas.height);
  const probe = document.createElement('canvas');
  probe.width = w;
  probe.height = h;
  const pCtx = probe.getContext('2d', { willReadFrequently: true });
  pCtx.drawImage(sourceCanvas, 0, 0, w, h);
  const data = pCtx.getImageData(0, 0, w, h).data;
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) {
    sum += data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722;
  }
  const avg = sum / (w * h);
  return avg < 8;
}

/**
 * Renders every filter thumbnail using the actual WebGL2 shader engine
 * so previews match the live editor output identically.
 */
export function renderFilterThumbnails(previewSource, container = document) {
  if (!previewSource || !previewSource.width || !previewSource.height) return;
  const { canvas: gpuThumb, renderer: gpuRenderer } = getThumbnailRenderer();
  const thumbCanvases = container.querySelectorAll('[data-preview]');

  thumbCanvases.forEach((thumb, idx) => {
    const name = thumb.dataset.preview;
    if (!(name in FILTER_PRESETS)) return;
    if (thumb.width !== 240 || thumb.height !== 135) {
      thumb.width = 240;
      thumb.height = 135;
    }
    const tCtx = thumb.getContext('2d');
    if (!tCtx) return;

    gpuRenderer.render(
      previewSource,
      {
        ...DEFAULT_SETTINGS,
        enhance: false,
        sharpness: 0,
        filter: name,
        filterIntensity: 95,
        lens: 'none',
      },
      0.5,
      { reuseSourceTexture: idx > 0 }
    );
    tCtx.clearRect(0, 0, 240, 135);
    tCtx.drawImage(gpuThumb, 0, 0, 240, 135);
  });
}
