export const cosmosFragmentShader = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uRes;
uniform float uTime;
uniform float uZodiac;
uniform float uGalaxyStrength;
uniform vec2 uParallax;
uniform vec4 uAvoidBounds;
uniform float uAvoidStrength;
uniform vec4 uMwConfig;   // [originXNorm, originY, tiltAngle, zodiacSide(-1/+1)]
uniform vec4 uSkyVariety; // [noiseShiftX, noiseShiftY, starSeed, entranceTime(sec)]

uniform sampler2D uNebulaTex;

uniform vec4 uMeteorsA[4];
uniform vec4 uMeteorsB[4];
uniform int uMeteorCount;

uniform vec4 uBursts[4];
uniform int uBurstCount;
uniform vec4 uTrail[20];
uniform int uTrailCount;

const float TAU = 6.28318530718;

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

vec2 hash22(vec2 p) {
  float n = hash21(p);
  return vec2(n, fract(n * 37.71 + 0.17));
}

mat2 rot2(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

vec3 starBlackbody(float temp) {
  vec3 warm = vec3(1.00, 0.78, 0.58);
  vec3 mid  = vec3(0.99, 0.97, 0.94);
  vec3 cool = vec3(0.72, 0.85, 1.00);
  return temp < 0.50
    ? mix(warm, mid, temp * 2.0)
    : mix(mid, cool, (temp - 0.50) * 2.0);
}

vec2 segInfo(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return vec2(length(pa - ba * h), h);
}

vec3 evalStarLayer(
  vec2 skyPx,
  float cellSize,
  float density,
  float galaxyBoost,
  float uiVeil,
  float pxScale,
  float time,
  bool heroLayer,
  float seedOffset
) {
  vec2 gv = skyPx / cellSize;
  vec2 baseId = floor(gv);
  vec2 f = fract(gv);

  float maxSafeR = 0.66 * cellSize;
  float maxSafeR2 = maxSafeR * maxSafeR;
  float stepX = f.x < 0.5 ? -1.0 : 1.0;
  float stepY = f.y < 0.5 ? -1.0 : 1.0;
  float localProb = density * mix(0.42, 2.35, galaxyBoost);

  vec3 acc = vec3(0.0);
  for (int oy = 0; oy < 2; oy++) {
    for (int ox = 0; ox < 2; ox++) {
      vec2 offset = vec2(float(ox) * stepX, float(oy) * stepY);
      vec2 cellId = baseId + offset;

      vec2 rnd = hash22(cellId + seedOffset);
      if (rnd.x > localProb) continue;

      vec2 starPos = vec2(0.20) + vec2(0.60) * hash22(cellId * 1.37 + seedOffset + 7.1);
      vec2 d = (f - (offset + starPos)) * cellSize;
      float r2 = dot(d, d);
      if (r2 >= maxSafeR2) continue;

      float dist = sqrt(r2);
      float edgeGuard = smoothstep(maxSafeR, maxSafeR * 0.60, dist);

      float magSeed = hash21(cellId * 2.13 + seedOffset + 19.4);
      float tempSeed = hash21(cellId * 3.71 + seedOffset + 41.2);
      vec3 tint = starBlackbody(tempSeed);

      float f1 = 1.2 + 3.2 * hash21(cellId + 5.3);
      float f2 = 2.5 + 4.8 * hash21(cellId + 91.7);
      float ph1 = rnd.y * TAU;
      float ph2 = hash21(cellId + 33.1) * TAU;
      float wave = 0.5 + 0.30 * sin(time * f1 + ph1) + 0.20 * cos(time * f2 + ph2);
      float sp = max(0.0, sin(time * (0.75 + 1.5 * rnd.x) + ph2));
      float sp2 = sp * sp;
      float sp4 = sp2 * sp2;
      float sparkleBurst = sp4 * sp4 * 0.65;
      float twinkle = mix(0.24, 1.26, wave * wave) + sparkleBurst;

      float mag25 = magSeed * magSeed * sqrt(magSeed);
      float coreRadius = mix(0.54, 1.18, mag25) * pxScale;
      float core = exp(-r2 / (coreRadius * coreRadius));
      float haloRadius = min(coreRadius * 3.4, maxSafeR * 0.26);
      float halo = exp(-r2 / max(haloRadius * haloRadius, 0.25)) * 0.16;

      float lum = mix(0.18, 1.08, mag25) * twinkle * edgeGuard;
      lum *= mix(1.0, 0.34, uiVeil);

      vec3 starCol = tint * (core + halo) * lum;

      if (heroLayer && magSeed > 0.58 && uiVeil < 0.45) {
        float heroId = hash21(cellId + 77.7);
        float spinDir = heroId > 0.5 ? 1.0 : -1.0;
        float spinSpeed = (0.18 + 0.36 * fract(heroId * 7.3)) * spinDir;
        float angle = heroId * TAU + time * spinSpeed + 0.22 * sin(time * 0.85 + ph1);

        float breathe = 0.58 + 0.50 * (0.5 + 0.5 * sin(time * (0.85 + 1.3 * heroId) + ph1));
        float fp = max(0.0, sin(time * (0.45 + 0.65 * rnd.y) + ph2));
        float fp2 = fp * fp;
        float flarePulse = fp2 * fp2 * fp2 * 0.68;
        float baseLen = min(
          mix(8.5, 20.0, (magSeed - 0.58) / 0.42) * pxScale * (breathe + flarePulse),
          maxSafeR * 0.42
        );

        float asym = 0.86 + 0.24 * sin(time * 1.4 + ph2);
        vec2 dr = rot2(angle) * d;
        float sx = exp(-abs(dr.y) / (0.62 * pxScale)) * exp(-abs(dr.x) / max(1.0, baseLen * asym));
        float sy = exp(-abs(dr.x) / (0.62 * pxScale)) * exp(-abs(dr.y) / max(1.0, baseLen / asym));

        vec2 dr45 = rot2(angle + 0.785398) * d;
        float subLen = max(1.0, baseLen * (0.38 + 0.24 * flarePulse));
        float sDiag = (exp(-abs(dr45.y) / (0.50 * pxScale)) * exp(-abs(dr45.x) / subLen)
                     + exp(-abs(dr45.x) / (0.50 * pxScale)) * exp(-abs(dr45.y) / subLen))
                     * (0.24 + 0.45 * flarePulse);

        starCol += tint * (sx + sy + sDiag) * (0.38 + 0.18 * flarePulse) * lum;
      }

      acc += starCol;
    }
  }
  return acc;
}

float evalMilkyWayPowderStars(vec2 px, float bandWeight, float pxScale, float time) {
  if (bandWeight < 0.04) return 0.0;
  float cell = 8.5 * pxScale;
  vec2 gv = px / cell;
  vec2 id = floor(gv);
  vec2 f = fract(gv);

  vec2 rnd = hash22(id + 311.7);
  if (rnd.x > 0.56 * bandWeight) return 0.0;

  vec2 pos = vec2(0.22) + vec2(0.56) * hash22(id * 1.91 + 17.3);
  vec2 d = (f - pos) * cell;
  float r2 = dot(d, d);
  float coreR = 0.62 * pxScale;
  float core = exp(-r2 / (coreR * coreR));
  float tw = 0.62 + 0.38 * sin(time * (1.8 + 2.8 * rnd.y) + rnd.x * TAU);
  return core * (0.28 + 0.72 * rnd.y * rnd.y) * tw;
}

void main() {
  vec2 screenUv = vec2(vUv.x, 1.0 - vUv.y);
  float aspect = uRes.x / max(uRes.y, 1.0);
  float pxScale = clamp(min(uRes.x, uRes.y) / 1000.0, 0.75, 1.85);

  float entT = uSkyVariety.w;
  float skyEnter = smoothstep(0.0, 0.75, entT);
  float skyEase = 1.0 - pow(1.0 - skyEnter, 2.6);
  float brightStarEnter = smoothstep(0.15, 1.25, entT);
  float midStarEnter = smoothstep(0.35, 1.60, entT);
  float faintStarEnter = smoothstep(0.55, 1.95, entT);
  float mwEnterRaw = smoothstep(0.45, 2.25, entT);
  float mwEnter = mwEnterRaw * mwEnterRaw * (3.0 - 2.0 * mwEnterRaw);
  float zodiacEnter = smoothstep(0.85, 2.35, entT);
  float zInv = 1.0 - smoothstep(0.0, 2.0, entT);
  float enterZoom = mix(1.045, 1.0, 1.0 - zInv * zInv * zInv);

  vec2 avoidDelta = (screenUv - uAvoidBounds.xy) / max(uAvoidBounds.zw, vec2(0.05));
  float uiVeil = (1.0 - smoothstep(0.65, 1.32, length(avoidDelta))) * uAvoidStrength;

  float y = screenUv.y;
  vec3 skyZenith  = vec3(0.016, 0.032, 0.078);
  vec3 skyMid     = vec3(0.036, 0.068, 0.148);
  vec3 skyHorizon = vec3(0.078, 0.118, 0.195);
  vec3 col = mix(skyZenith, skyMid, smoothstep(0.0, 0.62, y));
  col = mix(col, skyHorizon, smoothstep(0.56, 1.0, y));

  float hY = (y - 1.0) / 0.14;
  float horizonBand = exp(-(hY * hY));
  float warmHazeMask = 0.6 + 0.4 * sin(screenUv.x * 4.2 + 1.1 + uSkyVariety.z * 0.1);
  col += vec3(0.11, 0.085, 0.058) * horizonBand * warmHazeMask * 0.55;
  col = mix(vec3(0.012, 0.018, 0.032), col, skyEase);

  vec2 centered = (screenUv - 0.5) * vec2(aspect, 1.0) * enterZoom;
  vec2 pSky = centered + uParallax * 0.016;

  float mwTilt = uMwConfig.z;
  vec2 mwOrigin = vec2(uMwConfig.x * aspect, uMwConfig.y);
  vec2 mwAxisDir = vec2(sin(mwTilt), -cos(mwTilt));
  vec2 mwPerpDir = vec2(-mwAxisDir.y, mwAxisDir.x);

  vec2 mwRel = pSky - mwOrigin;
  float along = dot(mwRel, mwAxisDir);
  float across = dot(mwRel, mwPerpDir);

  float archBend = 0.038 * sin(along * 2.8 - 0.5 + uSkyVariety.x * TAU);
  float dSpine = across - archBend;

  float bT = (along - 0.12) / 0.28;
  float bulge = exp(-(bT * bT));
  float cT = (along - 0.62) / 0.24;
  float cygnusCloud = exp(-(cT * cT)) * 0.62;

  float bandWidth = mix(0.115, 0.195, bulge);
  float bw2 = bandWidth * bandWidth;
  float dSpine2 = dSpine * dSpine;
  float latExp = exp(-abs(dSpine) / (bandWidth * 0.88));
  float coreEnv = exp(-dSpine2 / bw2);
  float outerHalo = exp(-dSpine2 / (bw2 * 5.76));

  vec2 texCoord1 = vec2(across * 1.45 + 0.5 + uSkyVariety.x, along * 0.72 + 0.22 + uSkyVariety.y);
  vec2 texCoord2 = vec2(across * 2.85 + 0.17 + uSkyVariety.y, along * 1.45 + 0.61 + uSkyVariety.x);
  vec4 n1 = texture(uNebulaTex, texCoord1);
  vec4 n2 = texture(uNebulaTex, texCoord2);

  float cloudDensity = n1.r * 0.60 + n2.r * 0.40;
  float starKnots = n1.b * 0.55 + n2.b * 0.45;
  float powderTex = n1.a * 0.50 + n2.a * 0.50;

  float rawLight = (coreEnv * 0.58 + latExp * 0.26) * (0.48 + 0.85 * cloudDensity)
                 + coreEnv * pow(smoothstep(0.32, 0.88, starKnots), 1.4) * (0.55 + 0.85 * bulge + 0.45 * cygnusCloud);
  rawLight *= (0.82 + 0.36 * powderTex);

  float riftShift = (n1.r - 0.5) * 0.042;
  float rT = (dSpine - riftShift) / (bandWidth * 0.36);
  float riftProfile = exp(-(rT * rT));
  float sT = (dSpine + riftShift * 1.5) / (bandWidth * 0.72);
  float sideFilaments = exp(-(sT * sT)) * 0.45;
  float dustNoise = smoothstep(0.28, 0.78, n1.g * 0.62 + n2.g * 0.38);
  float dustColumn = dustNoise * (riftProfile * 1.45 + sideFilaments * 0.65) * (0.65 + 0.55 * bulge);

  vec3 extinction = exp(-dustColumn * vec3(1.05, 1.48, 1.98));

  vec3 coreWarmCol = vec3(1.00, 0.88, 0.72);
  vec3 armSilverCol = vec3(0.76, 0.84, 0.96);
  vec3 haloBlueCol = vec3(0.24, 0.40, 0.74);

  float hAlpha = smoothstep(0.66, 0.92, n2.b) * coreEnv * (bulge * 0.8 + cygnusCloud * 0.4);
  vec3 hAlphaGlow = vec3(0.78, 0.34, 0.44) * hAlpha * 0.16;

  vec3 mwBaseCol = mix(armSilverCol, coreWarmCol, clamp(bulge * 0.88, 0.0, 1.0));
  vec3 mwContribution = (mwBaseCol * rawLight * 0.46 + hAlphaGlow) * extinction;

  float mwWaveReveal = smoothstep(along * 0.55 - 0.15, along * 0.55 + 0.45, mwEnter * 1.35);
  float mwVisibility = mwEnter * mix(0.45, 1.0, mwWaveReveal);
  float mwGain = uGalaxyStrength * mix(1.0, 0.66, uiVeil) * mwVisibility;

  col += haloBlueCol * outerHalo * (0.095 + 0.055 * bulge) * mwGain;
  col = mix(col, col * mix(vec3(1.0), extinction, 0.42), clamp(coreEnv * 0.85 * mwVisibility, 0.0, 1.0));
  col += mwContribution * mwGain;

  float zodiacVis = uZodiac * zodiacEnter;
  if (zodiacVis > 0.005) {
    float zSide = uMwConfig.w;
    vec2 zOrigin = vec2(zSide * 0.195 * aspect, 0.52);
    vec2 zp = pSky - zOrigin;
    vec2 zDir = normalize(vec2(-zSide * 0.30, -0.954));
    vec2 zPerp = vec2(-zDir.y, zDir.x);
    float zAlong = dot(zp, zDir);
    float zAcross = dot(zp, zPerp);

    if (zAlong > -0.15) {
      float hNorm = clamp(zAlong / 1.04, 0.0, 1.0);
      float coneHalfW = mix(0.25, 0.055, pow(hNorm, 0.78));
      float za = zAcross / coneHalfW;
      float acrossProfile = exp(-(za * za));
      float alongProfile = smoothstep(-0.08, 0.10, zAlong) * pow(1.0 - hNorm, 1.45);
      float zodiacCone = acrossProfile * alongProfile;

      vec3 zBaseTint = vec3(0.95, 0.66, 0.42);
      vec3 zUpperTint = vec3(0.68, 0.80, 0.98);
      vec3 zCol = mix(zBaseTint, zUpperTint, smoothstep(0.02, 0.34, hNorm));
      col += zCol * zodiacCone * 0.34 * zodiacVis * mix(1.0, 0.62, uiVeil);

      vec2 venusPos = zOrigin + zDir * 0.19 + zPerp * (0.008 * zSide);
      vec2 vd = (pSky - venusPos) * uRes.y;
      float vr2 = dot(vd, vd);
      float ps2 = pxScale * pxScale;
      float vCore = exp(-vr2 / (5.76 * ps2));
      float vHalo = exp(-vr2 / (289.0 * ps2)) * 0.36;
      float vSoft = exp(-vr2 / (2704.0 * ps2)) * 0.11;
      col += vec3(1.0, 0.95, 0.86) * (vCore + vHalo + vSoft) * 1.1 * zodiacVis;
    }
  }

  vec2 px = screenUv * uRes;
  vec2 starPx = (screenUv - 0.5) * uRes * enterZoom + 0.5 * uRes;
  float mwStarBand = clamp(coreEnv * 1.15 + latExp * 0.35, 0.0, 1.0);
  float avgExtinction = dot(extinction, vec3(0.333));
  float sSeed = uSkyVariety.z;

  float mwPowder = evalMilkyWayPowderStars(starPx + uParallax * 10.0 * pxScale + vec2(sSeed, sSeed * 0.7), mwStarBand, pxScale, uTime);
  col += mix(armSilverCol, coreWarmCol, bulge * 0.75) * mwPowder * avgExtinction * 0.68 * mwGain * mix(1.0, 0.4, uiVeil);

  vec3 stars = vec3(0.0);
  stars += evalStarLayer(
    starPx + uParallax * 12.0 * pxScale,
    22.0 * pxScale,
    0.42,
    mwStarBand,
    uiVeil,
    pxScale,
    uTime,
    false,
    13.7 + sSeed
  ) * 0.54 * faintStarEnter * mix(1.0, avgExtinction, coreEnv * 0.75);

  stars += evalStarLayer(
    starPx + uParallax * 19.0 * pxScale,
    48.0 * pxScale,
    0.36,
    mwStarBand * 0.7 + 0.2,
    uiVeil,
    pxScale,
    uTime,
    false,
    59.3 + sSeed
  ) * 0.84 * midStarEnter * mix(1.0, avgExtinction, coreEnv * 0.45);

  stars += evalStarLayer(
    starPx + uParallax * 28.0 * pxScale,
    132.0 * pxScale,
    0.32,
    mwStarBand * 0.4 + 0.35,
    uiVeil,
    pxScale,
    uTime,
    true,
    143.9 + sSeed
  ) * 1.16 * brightStarEnter;

  col += stars;

  if (uTrailCount > 0) {
    float lineAcc = 0.0;
    float glowAcc = 0.0;
    float starAcc = 0.0;
    for (int i = 0; i < 20; i++) {
      if (i >= uTrailCount) break;
      vec4 node = uTrail[i];
      if (node.z <= 0.005) continue;

      float starSeedVal = abs(node.w);
      vec2 nd = px - node.xy;
      float nd2 = dot(nd, nd);
      float nSize = (1.3 + 1.5 * starSeedVal) * pxScale;
      starAcc = max(starAcc, exp(-nd2 / (nSize * nSize)) * node.z * 1.15);
      if (starSeedVal > 0.55) {
        vec2 ndr = rot2(uTime * 0.6 + starSeedVal * TAU) * nd;
        float sLen = (6.0 + 8.0 * starSeedVal) * pxScale;
        float miniCross = exp(-abs(ndr.x) / (0.6 * pxScale)) * exp(-abs(ndr.y) / sLen)
                        + exp(-abs(ndr.y) / (0.6 * pxScale)) * exp(-abs(ndr.x) / sLen);
        starAcc = max(starAcc, miniCross * node.z * 0.55);
      }

      if (i < uTrailCount - 1) {
        vec4 nextNode = uTrail[i + 1];
        float segEnergy = min(node.z, nextNode.z);
        if (nextNode.w >= 0.0 && segEnergy > 0.005) {
          vec2 info = segInfo(px, node.xy, nextNode.xy);
          float endFade = smoothstep(0.0, 0.08, info.y) * smoothstep(1.0, 0.92, info.y);
          lineAcc = max(lineAcc, exp(-info.x / (0.95 * pxScale)) * segEnergy * (0.45 + 0.55 * endFade));
          glowAcc = max(glowAcc, exp(-info.x / (8.0 * pxScale)) * segEnergy * 0.22);
        }
      }
    }
    col += vec3(0.76, 0.88, 1.0) * (lineAcc * 0.52 + glowAcc * 0.38) + vec3(0.95, 0.97, 1.0) * starAcc * 0.85;
  }

  if (uBurstCount > 0) {
    for (int i = 0; i < 4; i++) {
      if (i >= uBurstCount) break;
      vec4 b = uBursts[i];
      if (b.w <= 0.001) continue;
      float p = b.z;
      float expand = 1.0 - pow(1.0 - p, 3.2);
      float fade = pow(1.0 - p, 1.75) * smoothstep(0.0, 0.07, p);
      float rotAngle = -0.35 + expand * 1.05;

      vec2 bd = px - b.xy;
      float bDist2 = dot(bd, bd);
      float bDist = sqrt(bDist2);
      vec2 bdr = rot2(rotAngle) * bd;

      float mainLen = mix(6.0, 38.0, expand) * pxScale * (1.0 - p * 0.35);
      float rayW = mix(1.25, 0.55, p) * pxScale;
      float mainCross = exp(-abs(bdr.x) / rayW) * exp(-abs(bdr.y) / mainLen)
                      + exp(-abs(bdr.y) / rayW) * exp(-abs(bdr.x) / mainLen);

      vec2 bdr45 = rot2(-rotAngle * 0.7 + 0.785398) * bd;
      float subLen = mainLen * 0.52;
      float subCross = (exp(-abs(bdr45.x) / (rayW * 0.8)) * exp(-abs(bdr45.y) / subLen)
                      + exp(-abs(bdr45.y) / (rayW * 0.8)) * exp(-abs(bdr45.x) / subLen)) * 0.55;

      float flashR = mix(3.8, 1.4, p) * pxScale;
      float coreFlash = exp(-bDist2 / (flashR * flashR)) * (1.0 - p * 0.5);
      float waveRadius = expand * 28.0 * pxScale;
      float microHalo = exp(-abs(bDist - waveRadius) / (3.2 * pxScale)) * pow(1.0 - p, 2.4) * 0.28;

      vec3 burstCol = mix(vec3(1.0, 0.96, 0.88), vec3(0.74, 0.88, 1.0), p);
      col += burstCol * (mainCross * 0.72 + subCross * 0.45 + coreFlash * 0.95 + microHalo) * fade * b.w;
    }
  }

  if (uMeteorCount > 0) {
    float headR2 = 4.84 * pxScale * pxScale;
    for (int i = 0; i < 4; i++) {
      if (i >= uMeteorCount) break;
      vec4 ma = uMeteorsA[i];
      vec4 mb = uMeteorsB[i];
      if (mb.x <= 0.002) continue;

      vec2 info = segInfo(px, ma.zw, ma.xy);
      float d = info.x;
      float h = info.y;

      float taper = pow(h, 1.65);
      float coreW = max(0.65, mb.y * pxScale * mix(0.35, 1.0, h));
      float core = exp(-(d * d) / (coreW * coreW)) * taper;
      float glow = exp(-d / (6.5 * pxScale)) * pow(h, 1.25) * 0.34;

      vec2 hd = px - ma.xy;
      float headSpark = exp(-dot(hd, hd) / headR2) * (1.0 - mb.w * 0.8);

      vec3 tailCol = vec3(0.46, 0.78, 0.78);
      vec3 midCol  = vec3(0.76, 0.94, 0.98);
      vec3 headCol = vec3(1.00, 0.97, 0.92);
      vec3 mCol = h < 0.62
        ? mix(tailCol, midCol, h / 0.62)
        : mix(midCol, headCol, (h - 0.62) / 0.38);

      col += (mCol * (core + glow) + headCol * headSpark * 0.8) * mb.x;
    }
  }

  float vig = 1.0 - dot(centered, centered) * 0.14;
  col *= clamp(vig, 0.78, 1.0);

  col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
  col = pow(max(col, 0.0), vec3(0.95));

  float dither = (hash21(gl_FragCoord.xy + fract(uTime)) - 0.5) / 255.0;
  fragColor = vec4(col + dither, 1.0);
}`
