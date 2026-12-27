const GLSL_HASH21 = `float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}`

const GLSL_SMIN = `float smin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}`

const GLSL_PENDANT_HELPERS = `float segDist(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return length(pa - ba * h);
}

float sdCurve3(vec2 p, vec2 a, vec2 b, vec2 c) {
  vec2 m1 = 0.25 * a + 0.5 * b + 0.25 * c;
  float d1 = segDist(p, a, mix(a, b, 0.55));
  float d2 = segDist(p, mix(a, b, 0.55), m1);
  float d3 = segDist(p, m1, mix(b, c, 0.45));
  float d4 = segDist(p, mix(b, c, 0.45), c);
  return min(min(d1, d2), min(d3, d4));
}

vec4 overPremul(vec4 dst, vec3 srcCol, float srcA) {
  return vec4(srcCol * srcA + dst.rgb * (1.0 - srcA), srcA + dst.a * (1.0 - srcA));
}`

export const rainOutsideWorldFragmentShader = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform float uTime;
uniform float uNight;
uniform float uAspect;
uniform vec2 uParallax;
uniform float uRainRate;
uniform float uSeed;

uniform vec4 uBokehPos[48];
uniform vec4 uBokehCol[48];
uniform int uBokehCount;

${GLSL_HASH21}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * valueNoise(p);
    p = p * 2.03 + vec2(17.1, 31.7);
    a *= 0.5;
  }
  return s;
}

float bokehDisc(vec2 p, vec2 center, float radius) {
  float d = length(p - center) / radius;
  if (d > 1.45) return 0.0;
  float disc = 1.0 - smoothstep(0.70, 1.06, d);
  float rim = smoothstep(0.52, 0.86, d) * (1.0 - smoothstep(0.86, 1.08, d)) * 0.25;
  float softHalo = exp(-d * d * 1.85) * 0.22;
  return disc + rim + softHalo;
}

void main() {
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
  vec2 parFar = uParallax * vec2(0.048, 0.026);
  vec2 parMid = uParallax * vec2(0.030, 0.017);
  vec2 pFar = vec2((uv.x - 0.5 + parFar.x) * uAspect, uv.y + parFar.y);
  vec2 pMid = vec2((uv.x - 0.5 + parMid.x) * uAspect, uv.y + parMid.y);

  float cloudMist = fbm(vec2(pFar.x * 1.35 + uTime * 0.012 + uSeed, pFar.y * 2.4 - uTime * 0.004));
  float windSway = sin(uTime * (0.6 + uRainRate * 0.4) + pMid.x * 2.2) * (0.006 + 0.006 * uRainRate);
  float ridge2 = 0.65 + 0.058 * cos(pMid.x * 2.2 - uSeed * 0.7) + 0.062 * fbm(vec2((pMid.x + windSway) * 4.5 + uSeed, 4.7));
  float m2 = smoothstep(ridge2 - 0.065, ridge2 + 0.075, pMid.y);

  vec3 dayCol = vec3(0.0);
  if (uNight < 0.998) {
    vec3 dayTop = vec3(0.77, 0.83, 0.86);
    vec3 dayMid = vec3(0.62, 0.71, 0.75);
    vec3 dayLow = vec3(0.41, 0.51, 0.56);
    dayCol = mix(dayTop, dayMid, smoothstep(0.0, 0.58, uv.y + parFar.y * 0.5));
    dayCol = mix(dayCol, dayLow, smoothstep(0.52, 1.0, uv.y + parFar.y * 0.5));
    dayCol += (cloudMist - 0.48) * 0.085;

    float ridge1 = 0.50 + 0.072 * sin(pFar.x * 1.7 + uSeed) + 0.045 * fbm(vec2(pFar.x * 2.8 + uSeed, 1.3));
    float m1 = smoothstep(ridge1 - 0.05, ridge1 + 0.06, pFar.y);
    dayCol = mix(dayCol, vec3(0.43, 0.53, 0.57), m1 * 0.72);

    float vmT = (pFar.y - (ridge1 + 0.09)) / 0.08;
    float valleyMist = exp(-(vmT * vmT));
    dayCol = mix(dayCol, vec3(0.76, 0.82, 0.84), valleyMist * 0.42);

    vec3 foliageTint = mix(vec3(0.24, 0.35, 0.38), vec3(0.30, 0.42, 0.43), fbm(pMid * 3.5 + uSeed));
    dayCol = mix(dayCol, foliageTint, m2 * 0.86);

    int dayLights = min(4, uBokehCount);
    for (int d = 0; d < 4; d++) {
      if (d >= dayLights) break;
      vec4 bp = uBokehPos[d];
      vec4 bc = uBokehCol[d];
      dayCol += bc.rgb * bokehDisc(pFar, vec2(bp.x * 0.62 * uAspect, 0.65 + float(d) * 0.025), 0.065) * 0.09;
    }
  }

  vec3 nightCol = vec3(0.0);
  if (uNight > 0.002) {
    vec3 nightTop = vec3(0.046, 0.075, 0.122);
    vec3 nightMid = vec3(0.080, 0.128, 0.196);
    vec3 nightStreet = vec3(0.042, 0.068, 0.108);
    nightCol = mix(nightTop, nightMid, smoothstep(0.0, 0.65, uv.y + parFar.y * 0.4));
    nightCol = mix(nightCol, nightStreet, smoothstep(0.65, 1.0, uv.y + parFar.y * 0.4));

    float caT = (pFar.y - 0.64) / 0.25;
    float cityAmbient = exp(-(caT * caT)) * (0.68 + 0.32 * cloudMist);
    nightCol += vec3(0.062, 0.082, 0.122) * cityAmbient;
    nightCol = mix(nightCol, vec3(0.030, 0.050, 0.082), m2 * 0.58);

    vec3 bokehAcc = vec3(0.0);
    for (int i = 0; i < 48; i++) {
      if (i >= uBokehCount) break;
      vec4 bp = uBokehPos[i];
      vec4 bc = uBokehCol[i];

      float farFactor = 1.0 - clamp((bp.z - 0.018) / 0.066, 0.0, 1.0);
      vec2 parLight = uParallax * mix(vec2(0.034, 0.018), vec2(0.056, 0.028), farFactor);
      vec2 pL = vec2((uv.x - 0.5 + parLight.x) * uAspect, uv.y + parLight.y);

      float driftX = sin(uTime * 0.14 + bc.w) * 0.014;
      float breathe = 0.84 + 0.16 * sin(uTime * (0.45 + fract(bc.w) * 0.45) + bc.w);
      vec2 c = vec2(bp.x * uAspect + driftX, bp.y);

      float intensity = bp.w * breathe;
      bokehAcc += bc.rgb * bokehDisc(pL, c, bp.z) * intensity;

      float dy = max(0.0, pL.y - bp.y);
      float smoothOnset = smoothstep(0.0, 0.16, dy) * smoothstep(0.58, 0.76, pL.y);
      if (smoothOnset > 0.001) {
        float spreadX = bp.z * (0.85 + dy * 1.8);
        float dx = (pL.x - c.x) / spreadX;
        float roadGlow = exp(-dx * dx * 1.8) * exp(-dy * 4.2) * smoothOnset;
        bokehAcc += bc.rgb * roadGlow * intensity * 0.30;
      }
    }
    nightCol += bokehAcc / (1.0 + bokehAcc * 0.42);
  }

  vec3 world = mix(dayCol, nightCol, uNight);
  float eaveShadow = 1.0 - (1.0 - smoothstep(0.0, 0.048, uv.y)) * 0.32;
  world *= eaveShadow;

  float dither = (hash21(gl_FragCoord.xy + fract(uTime)) - 0.5) / 255.0;
  fragColor = vec4(max(world + dither, 0.0), 1.0);
}`

export const rainStreakVertexShader = `#version 300 es
layout(location = 0) in vec4 aDrop;

uniform float uAspect;
uniform float uWindAngle;
uniform float uRainRate;

out vec2 vQuad;
out float vAlpha;
out float vDepth;

void main() {
  float u = (gl_VertexID & 1) == 0 ? -1.0 : 1.0;
  float v = (gl_VertexID >> 1) == 0 ? 0.0 : 1.0;
  vQuad = vec2(u, v);

  float depth = aDrop.z;
  vDepth = depth;
  vec2 headNdc = vec2(aDrop.x * 2.0 - 1.0, 1.0 - aDrop.y * 2.0);

  float s = sin(uWindAngle);
  float c = cos(uWindAngle);
  vec2 tailDirNdc = vec2(-s / max(0.5, uAspect), c);
  vec2 perpDirNdc = vec2(c / max(0.5, uAspect), s);

  float streakLen = mix(0.038, 0.145, depth) * (0.72 + 0.34 * uRainRate);
  float halfW = mix(0.0024, 0.0056, depth);

  vec2 posNdc = headNdc + tailDirNdc * (v * streakLen) + perpDirNdc * (u * halfW);
  gl_Position = vec4(posNdc, 0.0, 1.0);
  vAlpha = mix(0.065, 0.175, depth) * aDrop.w;
}`

export const rainStreakFragmentShader = `#version 300 es
precision highp float;
in vec2 vQuad;
in float vAlpha;
in float vDepth;
out vec4 fragColor;

uniform float uNight;

void main() {
  float across = exp(-(vQuad.x * vQuad.x) * mix(5.2, 3.6, vDepth));
  float along = smoothstep(0.0, 0.14, vQuad.y) * pow(1.0 - vQuad.y, 1.35);
  float a = across * along * vAlpha;
  if (a < 0.001) discard;

  vec3 col = mix(vec3(0.88, 0.93, 0.96), vec3(0.56, 0.67, 0.82), uNight);
  fragColor = vec4(col, a * mix(1.0, 0.78, uNight));
}`

export const rainTeruFragmentShader = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform float uNight;
uniform float uAspect;
uniform float uRainRate;
uniform vec4 uTeruPose;   // [headAngle, skirtBend, flutterPhase, ropeLen]
uniform vec2 uTeruAnchor; // [anchorNormX, bowSide(-1/+1)]

${GLSL_SMIN}
${GLSL_PENDANT_HELPERS}

mat2 rot2(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

void main() {
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
  vec2 p = vec2((uv.x - 0.5) * uAspect, uv.y);

  vec2 anchor = vec2((uTeruAnchor.x - 0.5) * uAspect, -0.008);
  if (abs(p.x - anchor.x) > 0.26 || uv.y > 0.44) discard;

  float headAng = uTeruPose.x;
  float skirtBend = uTeruPose.y;
  float flutter = uTeruPose.z;
  float ropeLen = uTeruPose.w;
  float bowSide = uTeruAnchor.y;

  vec2 downDir = vec2(sin(headAng), cos(headAng));
  vec2 rightDir = vec2(cos(headAng), -sin(headAng));

  float headR = 0.029;
  vec2 crownPos = anchor + downDir * ropeLen;
  vec2 headCenter = crownPos + downDir * (headR * 0.96);
  vec2 neckPos = headCenter + downDir * (headR * 0.86);

  vec2 rel = p - neckPos;
  float lx = dot(rel, rightDir);
  float ly = dot(rel, downDir);

  float dof = 0.0046;
  vec4 acc = vec4(0.0);

  float dRope = segDist(p, anchor, crownPos + downDir * 0.004);
  float ropeA = (1.0 - smoothstep(0.0010, 0.0010 + dof * 0.55, dRope)) * 0.85;
  if (ropeA > 0.002) {
    vec3 ropeCol = mix(vec3(0.45, 0.43, 0.41), vec3(0.22, 0.26, 0.33), uNight);
    acc = overPremul(acc, ropeCol, ropeA);
  }

  vec2 hp = vec2(lx, ly + headR * 0.86);
  float chinTaper = mix(1.0, 0.87, smoothstep(0.006, headR, hp.y));
  float dHead = length(vec2(hp.x / chinTaper, hp.y * 1.02)) - headR;

  float skirtLen = 0.114;
  float s = clamp(ly / skirtLen, 0.0, 1.0);
  float windRipple = (0.0045 + 0.0055 * uRainRate) * sin(s * 3.8 - flutter);
  float bendX = s * s * (skirtBend + windRipple);
  float sx = lx - bendX;

  float bellBreath = 0.0032 * sin(s * 3.14159) * sin(flutter * 0.75);
  float halfW = mix(0.0115, 0.047, smoothstep(0.0, 1.0, pow(s, 0.78))) + bellBreath;
  float xNorm = clamp(sx / max(halfW, 0.004), -1.0, 1.0);

  float hemScallop = 0.052 * cos(xNorm * 5.2 + 0.35 * sin(flutter * 0.65))
                   + 0.025 * sin(xNorm * 8.2 - flutter * 1.25);
  float hemY = skirtLen * (0.94 + hemScallop);

  float cornerR = 0.0075;
  vec2 qSkirt = vec2(abs(sx) - max(0.002, halfW - cornerR), max(-0.006 - ly, ly - (hemY - cornerR)));
  float dSkirt = length(max(qSkirt, 0.0)) + min(max(qSkirt.x, qSkirt.y), 0.0) - cornerR;

  float dCloth = smin(dHead, dSkirt, 0.0065);
  float clothA = 1.0 - smoothstep(-0.0008, dof, dCloth);

  if (clothA > 0.002) {
    float headZone = smoothstep(0.010, -0.014, ly);

    vec2 hn = clamp(hp / headR, -1.0, 1.0);
    float hz = sqrt(max(0.02, 1.0 - dot(hn, hn)));
    float headLight = 0.76 + 0.24 * clamp(dot(normalize(vec3(hn, hz)), normalize(vec3(-0.34, -0.45, 0.82))), 0.0, 1.0);

    float pleats = 0.5 + 0.5 * cos(xNorm * 7.8 + 0.45 * sin(flutter * 0.9 - s * 2.0));
    float pleatStrength = smoothstep(0.0, 0.25, s) * 0.13;
    float skirtCyl = 0.74 + 0.26 * sqrt(max(0.0, 1.0 - xNorm * xNorm * 0.72));
    float skirtLight = skirtCyl * (1.0 - pleatStrength + pleatStrength * pleats) * (1.02 - s * 0.11);

    float shade = mix(skirtLight, headLight, headZone);
    float cT = (ly - 0.001) / 0.0065;
    float cinchAO = 1.0 - exp(-(cT * cT)) * 0.14;
    shade *= cinchAO;

    vec3 dayCloth = vec3(0.95, 0.96, 0.96) * shade;
    float rimSide = mix(smoothstep(0.08, 0.92, xNorm), smoothstep(0.05, 0.88, hn.x) * (1.0 - hz * 0.45), headZone);
    vec3 nightCloth = vec3(0.25, 0.31, 0.41) * shade + vec3(0.92, 0.65, 0.38) * rimSide * 0.18;
    vec3 clothCol = mix(dayCloth, nightCloth, uNight);

    if (headZone > 0.3) {
      for (int e = -1; e <= 1; e += 2) {
        vec2 eyeC = vec2(float(e) * 0.0098, 0.0020);
        vec2 ep = hp - eyeC;
        float arcY = -0.0018 + 38.0 * ep.x * ep.x;
        float eyeMask = (1.0 - smoothstep(0.0007, 0.0024, abs(ep.y - arcY)))
                      * (1.0 - smoothstep(0.0034, 0.0052, abs(ep.x)));
        vec3 inkCol = mix(vec3(0.22, 0.26, 0.30), vec3(0.09, 0.12, 0.18), uNight);
        clothCol = mix(clothCol, inkCol, eyeMask * 0.76 * headZone);

        vec2 bp = hp - vec2(float(e) * 0.0155, 0.0075);
        float blush = exp(-dot(bp, bp) / 0.000032);
        clothCol = mix(clothCol, mix(vec3(0.95, 0.68, 0.68), vec3(0.55, 0.32, 0.36), uNight), blush * 0.18 * headZone);
      }
    }

    float hemAlpha = mix(1.0, 0.86, smoothstep(0.78, 1.0, s));
    acc = overPremul(acc, clothCol, clothA * hemAlpha);
  }

  float neckSpan = 0.0130;
  float nxWrap = clamp(lx / neckSpan, -1.0, 1.0);
  float arcY = 0.0010 + 0.0028 * (1.0 - nxWrap * nxWrap);
  float ribbonHalfH = mix(0.0027, 0.0019, nxWrap * nxWrap);
  float dBandX = max(abs(lx) - (neckSpan - 0.0022), 0.0);
  float dBandY = max(abs(ly - arcY) - ribbonHalfH, 0.0);
  float dBand = length(vec2(dBandX, dBandY)) - 0.0014;

  vec2 knotC = vec2(0.0052 * bowSide, 0.0038);
  vec2 kp = vec2(lx, ly) - knotC;
  vec2 earL = rot2(-0.32) * (kp - vec2(-0.0054, -0.0004));
  float dEarL = length(vec2(earL.x * 0.72, earL.y * 1.38)) - 0.0040;
  vec2 earR = rot2(0.36) * (kp - vec2(0.0054, 0.0002));
  float dEarR = length(vec2(earR.x * 0.72, earR.y * 1.38)) - 0.0040;
  float dCenterKnot = length(kp * vec2(1.0, 1.15)) - 0.0031;

  float tailWind = skirtBend * 0.55 + (0.0035 + 0.004 * uRainRate) * sin(flutter * 1.35);
  vec2 t1Mid = knotC + vec2(-0.0045 + tailWind * 0.5, 0.013);
  vec2 t1End = knotC + vec2(-0.0095 + tailWind * 1.25, 0.025);
  float dTail1 = sdCurve3(vec2(lx, ly), knotC + vec2(-0.001, 0.002), t1Mid, t1End) - 0.0017;

  float tailWind2 = skirtBend * 0.65 + (0.0035 + 0.004 * uRainRate) * cos(flutter * 1.15 + 0.8);
  vec2 t2Mid = knotC + vec2(0.0065 + tailWind2 * 0.55, 0.012);
  vec2 t2End = knotC + vec2(0.0115 + tailWind2 * 1.35, 0.022);
  float dTail2 = sdCurve3(vec2(lx, ly), knotC + vec2(0.001, 0.002), t2Mid, t2End) - 0.0015;

  float dRibbonAll = min(min(dBand, min(dEarL, dEarR)), min(dCenterKnot, min(dTail1, dTail2)));
  float ribbonA = 1.0 - smoothstep(-0.0006, dof * 0.62, dRibbonAll);

  if (ribbonA > 0.002) {
    float cylShade = 0.62 + 0.38 * sqrt(max(0.0, 1.0 - nxWrap * nxWrap * 0.82));
    float knotHighlight = exp(-dot(kp, kp) / 0.000018) * 0.24;
    float earCrease = (exp(-dot(earL, earL) / 0.000006) + exp(-dot(earR, earR) / 0.000006)) * 0.14;
    float rShade = clamp(cylShade + knotHighlight - earCrease, 0.45, 1.15);

    vec3 dayRed = vec3(0.84, 0.27, 0.28) * rShade;
    vec3 nightRed = vec3(0.56, 0.19, 0.23) * rShade + vec3(0.16, 0.08, 0.05) * max(0.0, nxWrap);
    vec3 ribbonCol = mix(dayRed, nightRed, uNight);

    acc = overPremul(acc, ribbonCol, ribbonA);
  }

  if (acc.a < 0.002) discard;
  fragColor = acc;
}`

export const rainWindChimeFragmentShader = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform float uNight;
uniform float uAspect;
uniform vec4 uChimePoseA;  // [bellAngle, clapperAngle, stripAngle, ropeLen]
uniform vec4 uChimePoseB;  // [stripBend, flutterPhase, twistPhase, accentSeed]
uniform vec2 uChimeAnchor; // [anchorNormX, rainRate]

${GLSL_PENDANT_HELPERS}

// 江戸风铃玻璃钟体截面轮廓半径 (t in [0, 1])
float bellProfileRadius(float t) {
  float u = max(0.0, 1.0 - t / 0.52);
  float dome = sqrt(max(0.0, 1.0 - u * u));
  float waist = 1.0 - 0.14 * smoothstep(0.50, 0.85, t) + 0.065 * smoothstep(0.84, 1.0, t);
  return 0.0365 * dome * waist;
}

void main() {
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
  vec2 p = vec2((uv.x - 0.5) * uAspect, uv.y);

  vec2 anchor = vec2((uChimeAnchor.x - 0.5) * uAspect, -0.008);
  if (abs(p.x - anchor.x) > 0.36 || uv.y > 0.62) discard;

  float bellAng = uChimePoseA.x;
  float clapperAng = uChimePoseA.y;
  float stripAng = uChimePoseA.z;
  float ropeLen = uChimePoseA.w;

  float stripBend = uChimePoseB.x;
  float flutter = uChimePoseB.y;
  float twistPhase = uChimePoseB.z;
  float accentSeed = uChimePoseB.w;
  float rainRate = uChimeAnchor.y;
  float rainNorm = clamp((rainRate - 0.2) / 1.8, 0.0, 1.0);

  vec2 bellDown = vec2(sin(bellAng), cos(bellAng));
  vec2 bellRight = vec2(cos(bellAng), -sin(bellAng));
  vec2 clapperDown = vec2(sin(clapperAng), cos(clapperAng));
  vec2 stripDown = vec2(sin(stripAng), cos(stripAng));
  vec2 stripRight = vec2(cos(stripAng), -sin(stripAng));

  float bellH = 0.056;
  vec2 bellTop = anchor + bellDown * ropeLen;
  vec2 clapperPos = bellTop + clapperDown * 0.053;
  vec2 stripTop = clapperPos + stripDown * 0.034;

  // 雅致日式风铃三款淡彩：蓝染 / 紫阳浅蓝 / 淡朱樱
  vec3 accentDay = accentSeed < 0.36
    ? vec3(0.24, 0.44, 0.68)
    : (accentSeed < 0.72 ? vec3(0.28, 0.59, 0.66) : vec3(0.80, 0.34, 0.36));
  vec3 accentNight = accentSeed < 0.36
    ? vec3(0.32, 0.54, 0.82)
    : (accentSeed < 0.72 ? vec3(0.34, 0.68, 0.74) : vec3(0.76, 0.34, 0.38));
  vec3 accentCol = mix(accentDay, accentNight, uNight);

  float dof = 0.0040;
  vec4 acc = vec4(0.0);

  // 1. 顶部悬绳（从窗檐垂至铃顶）
  float dTopRope = segDist(p, anchor, bellTop + bellDown * 0.004);
  float topRopeA = (1.0 - smoothstep(0.0010, 0.0010 + dof * 0.55, dTopRope)) * 0.88;
  if (topRopeA > 0.002) {
    vec3 cordCol = mix(vec3(0.72, 0.24, 0.24), vec3(0.42, 0.20, 0.24), uNight);
    acc = overPremul(acc, cordCol, topRopeA);
  }

  // 2. 铃内细线与铃舌（在玻璃前壁之前绘制，透出玻璃包裹层次）
  float dInnerCord = segDist(p, bellTop + bellDown * 0.003, clapperPos);
  float innerCordA = (1.0 - smoothstep(0.0008, 0.0008 + dof * 0.5, dInnerCord)) * 0.72;
  if (innerCordA > 0.002) {
    vec3 innerCol = mix(vec3(0.44, 0.24, 0.24), vec3(0.24, 0.22, 0.28), uNight);
    acc = overPremul(acc, innerCol, innerCordA);
  }

  // 铃体后壁空腔暗影（开口处呈现立体中空感）
  vec2 relB = p - bellTop;
  float bx = dot(relB, bellRight);
  float by = dot(relB, bellDown);
  vec2 mouthRel = vec2(bx / 0.0332, (by - bellH) / 0.0074);
  float mouthDist = length(mouthRel) - 1.0;
  float mouthFillA = (1.0 - smoothstep(-0.04, 0.16, mouthDist)) * mix(0.26, 0.34, uNight);
  if (mouthFillA > 0.002) {
    vec3 cavityCol = mix(vec3(0.20, 0.30, 0.36), vec3(0.05, 0.09, 0.15), uNight);
    acc = overPremul(acc, cavityCol, mouthFillA);
  }

  // 铃舌木珠 / 玻璃珠
  vec2 cp = p - clapperPos;
  float clapperR = 0.0074;
  float dClapper = length(cp) - clapperR;
  float clapperA = 1.0 - smoothstep(-0.0008, dof * 0.55, dClapper);
  if (clapperA > 0.002) {
    vec2 cn = clamp(cp / clapperR, -1.0, 1.0);
    float cz = sqrt(max(0.04, 1.0 - dot(cn, cn)));
    vec3 cN = normalize(vec3(cn, cz));
    float cLight = 0.58 + 0.42 * clamp(dot(cN, normalize(vec3(-0.35, -0.45, 0.82))), 0.0, 1.0);
    float cSpec = pow(max(0.0, dot(cN, normalize(vec3(-0.32, -0.42, 0.85)))), 14.0);
    vec3 beadBase = mix(vec3(0.76, 0.28, 0.26), vec3(0.46, 0.20, 0.23), uNight);
    vec3 beadCol = beadBase * cLight + vec3(0.95, 0.88, 0.82) * cSpec * 0.42;
    acc = overPremul(acc, beadCol, clapperA);
  }

  // 3. 铃舌至短冊的柔弯垂线
  vec2 lowerMid = mix(clapperPos, stripTop, 0.52) + stripRight * (stripBend * 0.14);
  float dLowerCord = sdCurve3(p, clapperPos + stripDown * 0.004, lowerMid, stripTop + stripDown * 0.007);
  float lowerCordA = (1.0 - smoothstep(0.00085, 0.00085 + dof * 0.55, dLowerCord)) * 0.84;
  if (lowerCordA > 0.002) {
    vec3 cordCol = mix(vec3(0.68, 0.25, 0.25), vec3(0.38, 0.20, 0.24), uNight);
    acc = overPremul(acc, cordCol, lowerCordA);
  }

  // 4. 随风飘动与轻颤的短冊和纸签 (Tanzaku)
  vec2 relS = p - stripTop;
  float sy = dot(relS, stripDown);
  float sxRaw = dot(relS, stripRight);
  float stripLen = 0.148;

  if (sy > -0.012 && sy < stripLen + 0.018) {
    float s = clamp(sy / stripLen, 0.0, 1.0);
    float waveAmp = (0.0032 + 0.0058 * rainNorm) * s * s;
    float waveArg = flutter - s * 4.4;
    float centerBend = stripBend * s * s + waveAmp * sin(waveArg);
    float sx = sxRaw - centerBend;

    float twistAng = sin(twistPhase + s * 1.15) * (0.26 + 0.36 * rainNorm);
    float halfW = 0.0182 * (0.66 + 0.34 * cos(twistAng));
    float cornerR = 0.0020;

    vec2 qPaper = vec2(abs(sx) - max(0.002, halfW - cornerR), max(-sy + cornerR, sy - (stripLen - cornerR)));
    float dPaper = length(max(qPaper, 0.0)) + min(max(qPaper.x, qPaper.y), 0.0) - cornerR;

    float dHole = length(vec2(sx, sy - 0.0075)) - 0.0022;
    float paperA = (1.0 - smoothstep(-0.0006, dof * 0.62, dPaper)) * smoothstep(-0.0006, 0.0012, dHole);

    if (paperA > 0.002) {
      float xNorm = clamp(sx / max(halfW, 0.004), -1.0, 1.0);
      float slope = 2.0 * stripBend * s - waveAmp * 4.4 * cos(waveArg);
      float paperShade = 0.84 + 0.14 * cos(twistAng) - 0.10 * xNorm * sin(twistAng) + clamp(slope * 1.4, -0.10, 0.12);
      paperShade *= 1.02 - s * 0.08;

      vec3 washiDay = vec3(0.96, 0.94, 0.89) * paperShade;
      float rimSide = smoothstep(-0.1, 0.95, xNorm);
      vec3 washiNight = vec3(0.28, 0.33, 0.42) * paperShade + vec3(0.86, 0.62, 0.38) * rimSide * 0.18;
      vec3 paperCol = mix(washiDay, washiNight, uNight);

      float topWash = (1.0 - smoothstep(0.08, 0.28, s)) * 0.42;
      paperCol = mix(paperCol, accentCol * (0.85 + 0.18 * paperShade), topWash);

      float gbT = (s - 0.25) / 0.011;
      float goldBand = exp(-(gbT * gbT)) * 0.48;
      vec3 bandCol = mix(vec3(0.86, 0.72, 0.42), vec3(0.66, 0.54, 0.34), uNight);
      paperCol = mix(paperCol, bandCol, goldBand);

      float wl = abs(sin(s * 18.0 + xNorm * 1.8)) - 0.85;
      float waveLine = exp(-(wl * wl) / 0.012)
                     * smoothstep(0.32, 0.42, s) * (1.0 - smoothstep(0.76, 0.88, s)) * 0.12;
      paperCol = mix(paperCol, accentCol, waveLine);

      float edgeGlow = smoothstep(0.72, 1.0, abs(xNorm)) * 0.08;
      paperCol += mix(vec3(0.18), vec3(0.14, 0.16, 0.22), uNight) * edgeGlow;

      acc = overPremul(acc, paperCol, paperA * 0.96);
    }
  }

  // 5. 江戸玻璃风铃主体（半透明玻璃罩，叠在铃舌前方透出景深）
  if (by > -0.008 && by < bellH + 0.014) {
    float t = clamp(by / bellH, 0.0, 1.0);
    float rProf = bellProfileRadius(t);
    float domeH = bellH * 0.52;
    vec2 domeP = vec2(bx / 0.0365, (by - domeH) / domeH);
    float dUpper = (length(domeP) - 1.0) * 0.031;
    float dSide = abs(bx) - rProf;
    float bxN = clamp(bx / 0.034, -1.0, 1.0);
    float mouthCurve = 0.0046 * sqrt(max(0.0, 1.0 - bxN * bxN));
    float dBotCurved = by - (bellH + mouthCurve);
    float dBell = by <= domeH ? dUpper : max(dSide, dBotCurved);
    float bellA = 1.0 - smoothstep(-0.0008, dof * 0.65, dBell);

    if (bellA > 0.002) {
      float nx = clamp(bx / max(rProf, 0.003), -1.0, 1.0);
      float ny = clamp((t - 0.50) * 1.45, -1.0, 1.0);
      float nz = sqrt(max(0.04, 1.0 - clamp(nx * nx * 0.86 + ny * ny * 0.28, 0.0, 0.96)));
      float fresnel = pow(1.0 - nz, 2.1);

      float paintMask = smoothstep(0.46, 0.86, t) * (0.42 + 0.45 * fresnel);
      vec3 glassBaseDay = mix(vec3(0.86, 0.94, 0.97), accentCol, paintMask * 0.62);
      vec3 glassBaseNight = mix(vec3(0.24, 0.35, 0.48), accentCol, paintMask * 0.68);
      vec3 glassCol = mix(glassBaseDay, glassBaseNight, uNight);

      vec3 rimCol = mix(vec3(0.98, 0.99, 1.0), vec3(0.70, 0.82, 0.96), uNight);
      glassCol = mix(glassCol, rimCol, fresnel * 0.58);
      glassCol += vec3(0.95, 0.68, 0.38) * smoothstep(0.28, 0.95, nx) * fresnel * uNight * 0.42;

      vec2 sp1 = vec2((nx + 0.46) * 2.6, (t - 0.34) * 3.8);
      float spec1 = exp(-dot(sp1, sp1) * 1.65);
      vec2 sp2 = vec2((nx + 0.56) * 4.4, (t - 0.62) * 5.2);
      float spec2 = exp(-dot(sp2, sp2) * 2.2) * 0.48;
      vec2 spWarm = vec2((nx - 0.48) * 3.2, (t - 0.66) * 3.8);
      float warmBounce = exp(-dot(spWarm, spWarm) * 2.1) * uNight * 0.45;

      float specTotal = spec1 * 0.72 + spec2;
      glassCol += vec3(1.0, 0.99, 0.98) * specTotal + vec3(1.0, 0.76, 0.48) * warmBounce;

      float lipT = (by - (bellH + mouthCurve)) / 0.0024;
      float lipEdge = exp(-(lipT * lipT)) * smoothstep(0.82, 0.96, t);
      glassCol += mix(vec3(0.85, 0.93, 0.96), vec3(0.68, 0.78, 0.92), uNight) * lipEdge * 0.45;

      float glassOpacity = clamp(0.22 + fresnel * 0.56 + paintMask * 0.22 + specTotal * 0.58 + lipEdge * 0.35, 0.0, 0.95);
      acc = overPremul(acc, glassCol, bellA * glassOpacity);
    }
  }

  // 6. 铃顶小红绳结
  float dCrownKnot = length((p - bellTop) * vec2(1.0, 1.25)) - 0.0038;
  float knotA = 1.0 - smoothstep(-0.0005, dof * 0.5, dCrownKnot);
  if (knotA > 0.002) {
    vec3 knotCol = mix(vec3(0.82, 0.25, 0.26), vec3(0.54, 0.19, 0.22), uNight);
    acc = overPremul(acc, knotCol, knotA);
  }

  if (acc.a < 0.002) discard;
  fragColor = acc;
}`

export const rainMistBlurFragmentShader = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uWorldTex;
uniform vec2 uTexel;
uniform float uNight;
uniform float uTime;

${GLSL_HASH21}

void main() {
  vec3 sum = vec3(0.0);
  float total = 0.0;
  const int N = 16;
  float jitterAng = hash21(gl_FragCoord.xy) * 6.2831853;
  for (int i = 0; i < N; i++) {
    float fi = float(i) + 0.5;
    float r = sqrt(fi / float(N)) * 12.0;
    float theta = fi * 2.39996323 + jitterAng * 0.15;
    vec2 offset = vec2(cos(theta), sin(theta)) * r * uTexel;
    float w = 1.0 - (fi / float(N)) * 0.35;
    sum += texture(uWorldTex, clamp(vUv + offset, 0.002, 0.998)).rgb * w;
    total += w;
  }
  vec3 blurred = sum / total;
  vec3 mistVeil = mix(vec3(0.81, 0.86, 0.89), vec3(0.11, 0.16, 0.23), uNight);
  blurred = mix(blurred, mistVeil, mix(0.22, 0.14, uNight));

  float dither = (hash21(gl_FragCoord.xy + fract(uTime)) - 0.5) / 255.0;
  fragColor = vec4(max(blurred + dither, 0.0), 1.0);
}`

export const rainGlassCompositeFragmentShader = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform vec2 uRes;
uniform float uTime;
uniform float uNight;
uniform float uBaseFog;
uniform float uShowDrops;
uniform vec2 uParallax;
uniform vec4 uAvoidBounds;
uniform float uAvoidStrength;

uniform sampler2D uWorldClearTex;
uniform sampler2D uWorldMistTex;
uniform sampler2D uFogTrailTex;

uniform vec4 uDrops[44];
uniform float uDropPhase[44];
uniform int uDropCount;

${GLSL_HASH21}

vec2 hash22(vec2 p) {
  float n = hash21(p);
  return vec2(n, fract(n * 43.17 + 0.29));
}

${GLSL_SMIN}

float sdSingleDrop(vec2 p, vec2 center, float rad, float stretch, float shapePhase) {
  vec2 d = p - center;
  float asym = tanh(d.y / max(rad * 1.15, 1.0));
  float widthScale = 1.0 + asym * (0.09 + 0.24 * stretch);
  float yScaleUp = 1.0 + stretch * 0.68;
  float yScaleDown = 1.0 + stretch * 0.14;
  float smoothYScale = mix(yScaleUp, yScaleDown, asym * 0.5 + 0.5);

  vec2 q = vec2(d.x / max(0.45, widthScale), d.y / smoothYScale);
  float len = length(q);
  float ang = atan(q.y, q.x);
  float organic = rad * (0.032 * sin(ang * 3.0 + shapePhase) + 0.018 * cos(ang * 2.0 - shapePhase * 1.7));

  return (len - (rad + organic)) * min(widthScale, smoothYScale);
}

float evalDropsSDF(vec2 px, float kMerge) {
  float d = 1e5;
  for (int i = 0; i < 44; i++) {
    if (i >= uDropCount) break;
    vec4 drop = uDrops[i];
    float rad = drop.z;
    if (abs(px.x - drop.x) > rad * 2.6 || abs(px.y - drop.y) > rad * 3.2) continue;
    float di = sdSingleDrop(px, drop.xy, rad, drop.w, uDropPhase[i]);
    d = d > 1e4 ? di : smin(d, di, kMerge);
  }
  return d;
}

vec4 evalMicroBeads(vec2 px, float cellSize, float presence, float seed) {
  if (presence <= 0.04) return vec4(0.0);
  vec2 gv = px / cellSize;
  vec2 id = floor(gv);
  vec2 f = fract(gv);

  vec2 rnd = hash22(id + seed);
  float clusterMask = 0.55 + 0.45 * sin(id.x * 0.37 + seed) * cos(id.y * 0.29 - seed * 0.5);
  if (rnd.x > 0.22 * presence * clusterMask) return vec4(0.0);

  vec2 center = vec2(0.24) + vec2(0.52) * hash22(id * 1.73 + seed);
  vec2 d = (f - center) * cellSize;
  float asym = tanh(d.y / max(cellSize * 0.15, 1.0));
  d.x /= (1.0 + asym * 0.06);

  float r = cellSize * (0.095 + 0.115 * rnd.y) * smoothstep(0.04, 0.55, presence);
  float dist = length(d);
  if (dist >= r + 1.2 || r < 0.75) return vec4(0.0);

  float sd = dist - r;
  float mask = 1.0 - smoothstep(-0.7, 0.6, sd);
  float depth = clamp(-sd / max(r * 0.85, 0.5), 0.0, 1.0);
  vec2 dir = dist > 1e-4 ? d / dist : vec2(0.0, 1.0);
  float bevelSlope = pow(1.0 - depth, 1.5);
  return vec4(dir * bevelSlope, depth, mask);
}

vec3 boostVibrancy(vec3 c, float amount) {
  float luma = dot(c, vec3(0.299, 0.587, 0.114));
  return mix(vec3(luma), c, amount);
}

void main() {
  vec2 screenUv = vec2(vUv.x, 1.0 - vUv.y);
  vec2 sampleUv = vUv;
  vec2 px = screenUv * uRes;
  float pxScale = clamp(min(uRes.x, uRes.y) / 1000.0, 0.75, 1.85);

  vec2 avoidDelta = (screenUv - uAvoidBounds.xy) / max(uAvoidBounds.zw, vec2(0.05));
  float avoidCore = (1.0 - smoothstep(0.68, 1.35, length(avoidDelta))) * uAvoidStrength;

  vec2 fogState = texture(uFogTrailTex, screenUv).rg;
  float fogAmount = clamp(fogState.r * uBaseFog, 0.0, 1.0);
  float trailFilm = fogState.g;

  float kMerge = 7.5 * pxScale;
  float sd = 1e5;
  float dropMask = 0.0;
  float exteriorShadow = 0.0;
  vec4 micro = vec4(0.0);

  if (uShowDrops > 0.002) {
    sd = evalDropsSDF(px, kMerge);
    float aa = 0.85;
    dropMask = (1.0 - smoothstep(-aa, aa, sd)) * uShowDrops;

    if (sd > -1.0 && sd < 6.0 * pxScale) {
      float sdAbove = evalDropsSDF(px - vec2(0.5, 2.2) * pxScale, kMerge);
      exteriorShadow = (1.0 - smoothstep(-1.0, 3.2 * pxScale, sdAbove)) * (1.0 - dropMask) * uShowDrops;
    }

    float microAllowance = smoothstep(0.24, 0.74, fogState.r) * (1.0 - dropMask) * (1.0 - avoidCore * 0.78) * uShowDrops;
    vec4 micro1 = evalMicroBeads(px, 26.0 * pxScale, microAllowance, 13.7);
    vec4 micro2 = evalMicroBeads(px + vec2(11.0, 15.0) * pxScale, 44.0 * pxScale, microAllowance * 0.85, 59.3);
    micro = micro1.w > micro2.w ? micro1 : micro2;
  }

  float filmWave = sin(px.x * 0.22 + px.y * 0.07) * 0.0022 * trailFilm * (1.0 - dropMask);
  float effectiveFog = fogAmount * (1.0 - dropMask) * (1.0 - micro.w * 0.85);
  vec2 baseUv = clamp(sampleUv + vec2(filmWave, 0.0), 0.002, 0.998);

  vec3 clearWorld = texture(uWorldClearTex, baseUv).rgb;
  vec3 mistWorld  = texture(uWorldMistTex, baseUv).rgb;
  vec3 glassCol = mix(clearWorld, mistWorld, effectiveFog);

  glassCol *= (1.0 - exteriorShadow * mix(0.13, 0.18, 1.0 - uNight));

  float wipeRim = fogState.r * (1.0 - fogState.r) * 4.0 * trailFilm;
  glassCol += mix(vec3(0.045), vec3(0.025, 0.035, 0.055), uNight) * wipeRim * 0.32;

  if (micro.w > 0.005) {
    vec2 mOff = vec2(micro.x, -micro.y) * 0.042;
    vec3 mCol = boostVibrancy(texture(uWorldClearTex, clamp(sampleUv - mOff, 0.003, 0.997)).rgb, 1.08);
    float mNz = sqrt(max(0.05, 1.0 - dot(micro.xy, micro.xy)));
    vec3 mN = normalize(vec3(micro.xy, mNz));
    float mSpec = pow(max(0.0, dot(mN, normalize(vec3(-0.30, -0.58, 0.76)))), 72.0);
    float mCaustic = smoothstep(0.15, 0.85, micro.y) * (1.0 - micro.z) * 0.16;
    float mRimDark = smoothstep(0.25, 0.0, micro.z) * 0.10;
    mCol = mCol * (1.0 - mRimDark) + vec3(mCaustic) + vec3(mSpec * 0.48);
    glassCol = mix(glassCol, mCol, micro.w * 0.86);
  }

  if (dropMask > 0.002) {
    const float eps = 0.85;
    float gx = evalDropsSDF(px + vec2(eps, 0.0), kMerge) - sd;
    float gy = evalDropsSDF(px + vec2(0.0, eps), kMerge) - sd;
    vec2 grad = vec2(gx, gy);
    float gLen = length(grad);
    vec2 outwardDir = gLen > 1e-5 ? grad / gLen : vec2(0.0, 1.0);

    float bevelWidth = 13.5 * pxScale;
    float depth = clamp(-sd / bevelWidth, 0.0, 1.0);
    float nz = sqrt(max(0.025, 1.0 - pow(1.0 - depth, 2.2)));
    float xySlope = sqrt(max(0.0, 1.0 - nz * nz));
    vec3 N3 = normalize(vec3(outwardDir * xySlope, nz));

    float lensBend = pow(1.0 - depth, 1.55) * 0.088 + (1.0 - nz) * 0.028;
    vec2 refractVec = vec2(outwardDir.x, -outwardDir.y) * lensBend;

    vec2 uvR = clamp(sampleUv - refractVec * 0.955, 0.003, 0.997);
    vec2 uvG = clamp(sampleUv - refractVec * 1.000, 0.003, 0.997);
    vec2 uvB = clamp(sampleUv - refractVec * 1.045, 0.003, 0.997);
    vec3 refracted = vec3(
      texture(uWorldClearTex, uvR).r,
      texture(uWorldClearTex, uvG).g,
      texture(uWorldClearTex, uvB).b
    );
    refracted = boostVibrancy(refracted, 1.12);

    float tirEdge = (1.0 - smoothstep(0.0, 0.14, depth)) * 0.16;
    refracted *= (1.0 - tirEdge);

    float lowerAlign = clamp(dot(outwardDir, normalize(vec2(0.20, 0.98))), 0.0, 1.0);
    float innerCausticBand = smoothstep(0.02, 0.22, depth) * (1.0 - smoothstep(0.22, 0.72, depth));
    float caustic = pow(lowerAlign, 1.8) * innerCausticBand;
    vec3 causticTint = mix(vec3(0.96, 0.99, 1.0), vec3(0.96, 0.84, 0.68), uNight);
    refracted += causticTint * caustic * mix(0.32, 0.24, uNight);

    vec3 viewDir = normalize(vec3(-uParallax.x * 0.18, -uParallax.y * 0.14, 1.0));
    vec3 mainLight = normalize(vec3(-0.34, -0.56, 0.75));
    vec3 halfVec = normalize(mainLight + viewDir);
    float crispSpec = pow(max(0.0, dot(N3, halfVec)), 135.0);
    float skyArc = pow(max(0.0, dot(N3, normalize(vec3(-0.22, -0.72, 0.66)))), 38.0)
                 * smoothstep(0.45, 0.06, depth);
    float fresnel = pow(1.0 - nz, 4.2) * 0.08;

    vec3 specTint = mix(vec3(1.0), vec3(0.86, 0.92, 1.0), uNight);
    refracted += specTint * (crispSpec * 0.78 + skyArc * 0.20 + fresnel);

    glassCol = mix(glassCol, refracted, dropMask);
  }

  vec2 centered = screenUv - 0.5;
  float vig = 1.0 - dot(centered, centered) * 0.17;
  glassCol *= clamp(vig, 0.83, 1.0);

  float dither = (hash21(gl_FragCoord.xy + fract(uTime)) - 0.5) / 255.0;
  fragColor = vec4(glassCol + dither, 1.0);
}`
