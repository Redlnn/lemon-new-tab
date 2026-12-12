import { beachGullShader } from '../dynamic/gullShader'
import { waterCausticsShader } from '../dynamic/waterCaustics'

const beachField = `
uniform sampler2D uFA, uFB;
uniform vec2 uGrid;
uniform float uStep, uMix;
float fieldS(sampler2D t, vec2 p) {
  vec2 edge = clamp(p, vec2(0.0), (uGrid - 1.0) * uStep);
  return texture(t, (edge / uStep + 0.5) / uGrid).r + length(p - edge);
}
float visibleFieldS(vec2 p) {
  if (uMix == 0.0) return fieldS(uFA, p);
  if (uMix == 1.0) return fieldS(uFB, p);
  return mix(fieldS(uFA, p), fieldS(uFB, p), uMix);
}`

const fishShadowOffset = 'vec2(6., 10.)'

export const beachFishVertex = `#version 300 es
layout(location=0) in vec4 aFish; // Screen position, heading, size.
layout(location=1) in float aPhase;
uniform vec2 uRes;
uniform bool uFishShadow;
out vec2 vLocal, vPoint;
flat out float vPhase;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
  vLocal = corner * vec2(10., 5.);
  float c = cos(aFish.z), s = sin(aFish.z);
  vPoint = aFish.xy + mat2(c, s, -s, c) * vLocal * aFish.w;
  if (uFishShadow) vPoint += ${fishShadowOffset};
  vPhase = aPhase;
  gl_Position = vec4(vPoint / uRes * vec2(2., -2.) + vec2(-1., 1.), 0., 1.);
}`

export const beachFishFragment = `#version 300 es
precision highp float;
in vec2 vLocal, vPoint;
flat in float vPhase;
uniform float uTime, uNight, uShoal;
uniform bool uFishShadow;
${beachField}
out vec4 o;
void main() {
  float depth = visibleFieldS(vPoint);
  if (uFishShadow) {
    vec2 source = vPoint - ${fishShadowOffset};
    depth = min(depth, visibleFieldS(source));
  }
  vec2 p = vLocal;
  p.y += max(0., -p.x) * .19 * sin(uTime * (5.2 + vPhase * .2) + vPhase - p.x * .3);
  float body = 1. - smoothstep(.72, 1.18, length(p / vec2(5., 1.9)));
  float tail = (1. - smoothstep(.12, .85, abs(p.y) - (-p.x - 3.2) * .58))
    * smoothstep(-8.7, -7.7, p.x) * (1. - smoothstep(-4.2, -3.1, p.x));
  float shoalBand = max(0., uShoal - 110.) * .35;
  float opacity = max(body, tail * .82) * smoothstep(46. + shoalBand, 114. + shoalBand, depth);
  float haze = mix(1., .65, smoothstep(110., 450., depth));
  if (uFishShadow) {
    // Multiply the painted water by the same cool tint as the kayak shadow.
    vec3 tint = mix(vec3(.62, .78, .84), vec3(.40, .52, .67), uNight);
    o = vec4(mix(vec3(1.), tint, opacity * haze * .47), 1.);
    return;
  }
  vec3 ink = mix(vec3(.12, .42, .44), vec3(.19, .33, .49), uNight);
  o = vec4(ink, opacity * haze * mix(.50, .33, uNight));
}`

export const beachFragmentShader = `#version 300 es
precision highp float;
uniform sampler2D uNoise;
uniform vec2 uRes;
uniform float uScale, uSeed, uTime, uSpeed, uRunup, uShallow, uShoal, uGrain, uDebug, uWave, uSigma, uSpacing, uWaves, uNight;
uniform float uKayN;
uniform vec4 uKay[4];          // x, y, 朝向, 划桨相位
uniform vec4 uRip[6];
uniform vec4 uWake[48]; // Twelve stern samples per kayak: position, heading, birth time.
uniform int uBirdN;
uniform highp sampler2D uBird; // x, y, 朝向, 翅膀展开程度
${beachField}
${waterCausticsShader}
out vec4 o;

// ---- 调色板（sRGB）----
// 海：近岸 → 远处
const vec3 SEA0 = vec3(0.74, 0.93, 0.87), SEA1 = vec3(0.47, 0.87, 0.84), SEA2 = vec3(0.17, 0.76, 0.81);
const vec3 SEA3 = vec3(0.03, 0.66, 0.79), SEA4 = vec3(0.00, 0.56, 0.73);
const vec3 NIGHT_SEA0 = vec3(0.10, 0.18, 0.30), NIGHT_SEA1 = vec3(0.08, 0.15, 0.26), NIGHT_SEA2 = vec3(0.065, 0.13, 0.24);
const vec3 NIGHT_SEA3 = vec3(0.045, 0.10, 0.21), NIGHT_SEA4 = vec3(0.027, 0.068, 0.16);
// 沙：干 → 最湿（淡紫灰）
const vec3 SAND0 = vec3(0.97, 0.93, 0.88), SAND1 = vec3(0.91, 0.85, 0.84), SAND2 = vec3(0.82, 0.76, 0.79), SAND3 = vec3(0.71, 0.67, 0.75);
const vec3 NIGHT_SAND0 = vec3(0.15, 0.18, 0.24), NIGHT_SAND1 = vec3(0.13, 0.16, 0.23), NIGHT_SAND2 = vec3(0.11, 0.14, 0.21), NIGHT_SAND3 = vec3(0.09, 0.12, 0.20);
const vec3 FOAM = vec3(0.98, 0.99, 0.98), NIGHT_FOAM = vec3(0.29, 0.59, 0.99);
// 湿沙：被水泡过的沙子，比干沙深一点、偏黄（岸边那一圈都往这个颜色靠）
const vec3 WETSAND = vec3(0.93, 0.86, 0.72), NIGHT_WETSAND = vec3(0.10, 0.14, 0.22);

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
// 颗粒和反光点用的随机数（Dave Hoskins 的 hash12）：对整数格子坐标也足够"乱"，不会排成行列
float hash2(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float ss(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
vec4 N(vec2 p, float scale) { return texture(uNoise, p / scale + uSeed * 0.013); }

// Diffuse cobalt around the disturbed water, with brighter colonies inside the foam.
vec3 plankton(vec2 p, float mist, float foam, float crest) {
  vec2 drift = vec2(1.6, -0.9) * uTime;
  vec4 cloud = N(p + drift, 380.);
  vec4 grain = N(p - drift + 8. * cloud.rg, 56.);
  float colonies = ss(.28, .74, cloud.b * .45 + grain.g * .55);
  vec2 cell = floor(p / 4.);
  vec2 center = .23 + .54 * vec2(hash2(cell + 3.7), hash2(cell + 19.3));
  float pin = 1. - ss(.15, .90, length(fract(p / 4.) - center) * 4.);
  float flecks = pin * ss(.48, .73, grain.r) * (.55 + .45 * sin(2. * uTime + cell.x + cell.y));
  return vec3(.033, .105, .38) * mist * (.38 + .62 * cloud.g)
       + vec3(.042, .16, .41) * foam * colonies
       + vec3(.24, .55, .86) * foam * flecks
       + vec3(.13, .37, .66) * crest * (.55 + .45 * colonies);
}

vec3 seaRamp(float v) {
  vec3 sea0 = mix(SEA0, NIGHT_SEA0, uNight), sea1 = mix(SEA1, NIGHT_SEA1, uNight);
  vec3 sea2 = mix(SEA2, NIGHT_SEA2, uNight), sea3 = mix(SEA3, NIGHT_SEA3, uNight), sea4 = mix(SEA4, NIGHT_SEA4, uNight);
  v = clamp(v, 0.0, 1.0) * 4.0;
  if (v < 1.0) return mix(sea0, sea1, v);
  if (v < 2.0) return mix(sea1, sea2, v - 1.0);
  if (v < 3.0) return mix(sea2, sea3, v - 2.0);
  return mix(sea3, sea4, v - 3.0);
}
vec3 sandRamp(float v) {
  vec3 sand0 = mix(SAND0, NIGHT_SAND0, uNight), sand1 = mix(SAND1, NIGHT_SAND1, uNight);
  vec3 sand2 = mix(SAND2, NIGHT_SAND2, uNight), sand3 = mix(SAND3, NIGHT_SAND3, uNight);
  v = clamp(v, 0.0, 1.0) * 3.0;
  if (v < 1.0) return mix(sand0, sand1, v);
  if (v < 2.0) return mix(sand1, sand2, v - 1.0);
  return mix(sand2, sand3, v - 2.0);
}
vec3 foamColor() { return mix(FOAM, NIGHT_FOAM, uNight); }
vec3 wetSandColor() { return mix(WETSAND, NIGHT_WETSAND, uNight); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
// Worley（细胞）噪声：x = F1，y = F2。F2 - F1 很小的地方是细胞边界 → 用来画光网、碎沫网
vec2 worley(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float d1 = 8.0, d2 = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y)), c = i + g;
    vec2 r = g + vec2(hash(c + uSeed), hash(c + uSeed + 17.3)) * 0.8 + 0.1 - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  return vec2(sqrt(d1), sqrt(d2));
}
// 皮划艇船身：两头尖的梭形，返回有符号距离（<0 在船内）
float hullSD(vec2 q) {
  float L = 22.0, Wd = 5.4;
  float t = clamp(q.x / L, -1.0, 1.0);
  float w = Wd * (1.0 - t * t);
  return max(abs(q.y) - w, abs(q.x) - L);
}
float segSD(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
// 桨：一根细杆 + 两头红色桨叶
vec2 paddleSD(vec2 q, float ph) {
  float a = 1.5708 + sin(ph) * 0.55;
  vec2 dir = vec2(cos(a), sin(a)) , c = vec2(0.5, 0.0);
  float shaft = segSD(q, c - dir * 13.0, c + dir * 13.0) - 0.7;
  vec2 b1 = q - (c + dir * 13.5), b2 = q - (c - dir * 13.5);
  mat2 r = rot(-a);
  vec2 l1 = r * b1, l2 = r * b2;
  float blade = min(length(l1 / vec2(3.6, 1.6)) - 1.0, length(l2 / vec2(3.6, 1.6)) - 1.0) * 1.6;
  return vec2(shaft, blade);
}
// 海鸥（俯视，x 朝前）：返回 (身子, 翅膀, 翅膀上的位置 0 根 → 1 尖)；span = 翅膀展开程度，扇动时变短
${beachGullShader}

// RGB stores the static sand contribution; alpha transmits the animated water.
vec4 beachBed(vec2 p, float s, float shoreE, float g1, float g2, float gAmt) {
  if (s <= 2.) {
    float wet = ss(-7.0 - 3.0 * shoreE, 1.0, s) * 0.2;
    vec3 col = mix(sandRamp((g1 - 0.5) * 0.1 * gAmt), wetSandColor(), wet * 3.0);
    col *= 1.0 - 0.03 * ss(0.4, 0.8, N(p, 900.0).r) * (1.0 - wet);               // 干沙上极轻的大块明暗
    return vec4(col, 0.);
  }
  float shoal = uShoal;
  float k = clamp(ss(shoal * 0.15, shoal * 1.25, s) + (g2 - 0.5) * 0.16 * gAmt, 0.0, 1.0);
  vec3 color = vec3(0.);
  if (k < 1.0) {
    vec3 bed = mix(mix(vec3(0.97, 0.91, 0.79),vec3(.27,.34,.40),uNight), mix(vec3(0.88, 0.90, 0.77),vec3(.20,.29,.36),uNight), ss(0.0, shoal, s));
    vec3 tint = mix(mix(vec3(0.93, 0.99, 0.96),vec3(.28,.40,.48),uNight), mix(vec3(0.62, 0.92, 0.88),vec3(.18,.34,.44),uNight), ss(0.0, shoal * 0.9, s));
    color = bed * tint * (1. - k);
  }
  float transmission = ss(2., 38., s);
  vec3 shore = mix(sandRamp((g1 - .5) * .1 * gAmt), wetSandColor(), .6);
  return vec4(mix(shore, color, transmission), k * transmission);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y * uScale - gl_FragCoord.y) / uScale;
  float t = uTime;
  // 喷绘颗粒：约 1.3px 的随机点（静止，像印刷纸面上的颗粒）
  vec2 gp = floor(p * (0.78 * max(uScale, 1.0)));   // 按屏幕的实际像素取颗粒（高分屏上不会变成一块块的小方块）
  // 用 hash2：旧 hash 对整数坐标每几十像素循环一次，最亮的颗粒会排成一格格的点阵
  float g1 = hash2(gp + 0.5), g2 = hash2(gp + 7.3);
  float gAmt = uGrain;

  float s0 = visibleFieldS(p);
  float s = s0 + (N(p, 700.0).r - 0.5) * 10.0;

  // 浪的时钟：沿岸只有大尺度的先后差异，一长段海岸整齐地涌上来
  float wv = uWave;                                // 浪的大小：放大线宽、水雾
  float lam = uSpacing;                            // 浪的间距（px）
  float swashLimit = -uSigma * 0.78 - 12.0;
  vec2 gr = vec2(dFdx(s0), -dFdy(s0));
  vec2 nrm = length(gr) > 1e-4 ? normalize(gr) : vec2(0.0, 1.0);
  float along = 0.0, fu = 0.0, cyc = 0.0, energy = 0.0;
  if (s > swashLimit) {
    // 用粗噪声让沿岸浪相缓慢变化，避免泡沫在相邻浪之间出现断口。
    along = N(p, 4200.0).b * 1.2;
    float u = t * uSpeed / lam + along;          // 每 1.0 = 一道浪
    fu = fract(u);
    cyc = floor(u);
    // 向陆地和海面取样，削弱狭窄陆地和封闭水域的浪。
    float sIn = visibleFieldS(p - nrm * 45.0);
    float sOut = visibleFieldS(p + nrm * 70.0);
    energy = mix(ss(2.0, -18.0, sIn), 1.0, ss(15.0, 40.0, s)) * ss(25.0, 70.0, sOut);
  }
  // 沙滩上（冲上来的薄水、湿沙带）用"岸线处"的能量：沿法线回到岸线上再往两边探。
  // 不能按像素自己的位置探——越往岸上离开阔水面越远、能量越小，薄水冲多远就取决于像素自己在哪，
  // 岸线一拐弯探的方向变得快，前沿就出现台阶和缺口
  // sW：薄水层用的"离岸距离"。往岸上走，岸线急拐弯处的等距线会收成尖角（湿痕、水膜前沿出现楔形），
  // 所以用周围 10px 的平均值把尖角磨圆；贴着水边时仍用原值，水膜和岸线对得上
  float shoreE = 0.0, sW = s;
  if (s < 4.0 && s > swashLimit) {                  // 只计算薄水能冲到的沙滩
    // 法线也用前后左右的差来算：dFdx 在场纹理每个 5px 格子边上会跳，拐角处探的位置跟着跳
    float fR = visibleFieldS(p + vec2(10.0, 0.0)), fL = visibleFieldS(p - vec2(10.0, 0.0));
    float fD = visibleFieldS(p + vec2(0.0, 10.0)), fU = visibleFieldS(p - vec2(0.0, 10.0));
    vec2 g10 = vec2(fR - fL, fD - fU);
    vec2 n10 = length(g10) > 1e-3 ? normalize(g10) : nrm;
    vec2 sp = p - n10 * s0;
    float eIn = visibleFieldS(sp - n10 * 45.0), eOut = visibleFieldS(sp + n10 * 70.0);
    shoreE = ss(2.0, -18.0, eIn) * ss(25.0, 70.0, eOut);
    sW = mix(s, (fR + fL + fD + fU) * 0.25 + (s - s0), ss(-2.0, -16.0, s));
  }

  vec4 bedLayer = beachBed(p, s, shoreE, g1, g2, gAmt);
  vec3 col;
  float bioMist = 0., bioFoam = 0., bioCrest = 0.;
  if (s > 2.0) {
    // ---------- 海 ----------
    float depth = pow(clamp(max(s - uShoal * 0.45, 0.0) / (uShallow * 1.3), 0.0, 1.0), 0.62);
    col = seaRamp(depth + (g1 - 0.5) * 0.09 * gAmt);                               // 颗粒渐变

    // 斑驳光斑：扭曲后的噪声取阈值，边缘用颗粒打散；越近岸越密；缓慢流动
    vec2 drift = vec2(t * 2.2, t * 0.9);
    // 海面不画纹理：只有极淡、缓慢流动的大块明暗；深海零星闪烁的阳光反光点
    float deepK = ss(uShallow * 0.35, uShallow * 1.1, s);
    col *= 1.0 + (N(p + drift * 4.0, 1600.0).r - 0.5) * 0.07 * ss(0.0, uShoal + 40.0, s);
    // 阳光反光点：两层大小不同、互相旋转错开的格子，每格随机放一个点（位置、大小、闪烁节奏都随机），
    // 再按大尺度噪声成片聚集 → 看不出格子
    float glitter = ss(0.32, 0.72, N(p + drift * 3.0, 520.0).g) * deepK;
    float spark = 0.0;
    if (glitter > 0.0) for (int L = 0; L < 2; L++) {
      float fl = float(L), cs = L == 0 ? 23.0 : 37.0;
      mat2 R = rot(L == 0 ? 0.62 : -1.13);
      vec2 q = R * p / cs + fl * 17.3;
      vec2 cell = floor(q), f = fract(q);
      vec2 seedc = cell + fl * 51.7 + uSeed * 0.1;
      if (hash2(seedc) > (L == 0 ? 0.11 : 0.16) * glitter) continue;
      vec2 c = 0.15 + 0.7 * vec2(hash2(seedc + 1.3), hash2(seedc + 2.9));
      float life = fract(t * (0.3 + 0.35 * hash2(seedc + 8.1)) + hash2(seedc + 5.7));
      float tw = ss(0.0, 0.1, life) * (1.0 - ss(0.2, 0.45, life));
      float r = 0.7 + 0.9 * hash2(seedc + 3.3);
      spark = max(spark, (1.0 - ss(r * 0.5, r * 1.5, length((f - c) * cs))) * tw);
    }
    col = mix(col, mix(vec3(0.95, 1.0, 1.0), vec3(.42, .53, .68), uNight), spark * 0.85);
    float causticsDepth = ss(10., 80., s);
    if (causticsDepth > 0.0)
      col = mix(col, mix(vec3(.72, .97, 1.), vec3(.19, .32, .48), uNight), waterCaustics(p, t) * causticsDepth);

    col = bedLayer.rgb + col * bedLayer.a;

    // 皮划艇的影子（清澈的水，影子落在海底）
    float shadow = 0.0;
    for (int i = 0; i < 4; i++) {
      if (float(i) >= uKayN) break;
      vec4 k = uKay[i];
      vec2 delta = p - k.xy - vec2(8.0, 13.0);
      if (dot(delta, delta) > 960.0) continue;
      vec2 q2 = rot(-k.z) * delta;
      float sd = hullSD(q2);
      vec2 pd = paddleSD(q2, k.w);
      shadow = max(shadow, ss(1.6, -1.6, min(sd, min(pd.x, pd.y))));
    }
    col = mix(col, col * mix(vec3(0.62, 0.78, 0.84),vec3(.40,.52,.67),uNight), shadow * 0.7);

    // 涟漪：细白圈
    float rip = 0.0;
    for (int i = 0; i < 6; i++) {
      vec4 r = uRip[i];
      if (r.w <= 0.0) continue;
      vec2 delta = p - r.xy;
      float rad = r.z * 40.0, outer = rad + 3.0;
      if (dot(delta, delta) > outer * outer) continue;
      float dist = length(delta);
      rip = max(rip, (1.0 - ss(0.8, 2.0, abs(dist - rad))) * exp(-r.z * 1.4) * r.w);
      rip = max(rip, (1.0 - ss(0.6, 1.6, abs(dist - rad * 0.6))) * exp(-r.z * 1.8) * r.w * 0.6);
    }
    col = mix(col, foamColor(), step(g2, rip * 0.95));

    // ---------- 海里的浪 ----------
    float dd = s - 2.0;
    // 远一点的浪线：向岸推进，到岸的那一刻正好推出一层薄水
    float ph = (s + t * uSpeed) / lam + along;
    float fr = fract(ph);
    float dpx = min(fr, 1.0 - fr) * lam;
    // 浪从远处推进到岸边：离岸约 1.35 个浪距处淡淡出现，越近越实（海里平时只有一道浪线）；一直推到水边才消失（不提前淡出，
    // 否则浪线没到岸就没了，到岸那一下的水雾像是凭空冒出来的）
    float vis = (1.0 - ss(lam * 0.45, lam * 1.35, s)) * ss(0.0, 4.0, dd) * energy;
    // 靠近岸开始破碎：浪线变粗、更白，身后的颗粒水雾更多
    float brk = 1.0 - ss(8.0, 55.0, s);
    float cw = wv * (1.0 + 0.8 * brk);
    float crest = (1.0 - ss(0.7 * cw, 1.9 * cw, dpx)) * vis * (0.55 + 0.4 * brk);
    float crestSpray = exp(-fr * lam / (7.0 * cw)) * vis * (0.25 + 0.4 * brk);        // 浪线后方的颗粒水雾
    // 浪到岸的那一刻再轻轻迸一下水雾（只是推上来的浪的延续，不是主角）
    float burst = exp(-fu * 4.5) * ss(0.0, 0.04, fu);
    float spray = exp(-dd / (6.0 * wv)) * burst * energy * 0.45;
    float foam = max(crest, step(g2, max(spray, crestSpray)));
    if (uNight > .5) {
      bioMist = energy * exp(-dd / 43.) + vis * exp(-dpx / (5. * cw));
      bioFoam = crestSpray * 2.3 + spray;
      bioCrest = crest * (1. - ss(.3 * cw, 1.3 * cw, dpx));
    } else col = mix(col, FOAM, foam);
  } else {
    // ---------- 沙滩（干沙 + 靠水的一窄条常湿带）----------
    col = bedLayer.rgb;
  }

  // ---------- 一层层冲上沙滩的薄水 ----------
  // 同时有 3 层：各自推进 → 停住 → 回落，最高点各不相同；前沿一道颗粒白边，退去后留下慢慢消失的湿痕
  // 冲得再高也不淹到图标：图标边缘大约在 s ≈ -离岸距离 处，留出余量
  // ×0.25：开阔岸边冲浪幅度 120 时约冲上 30px，和原来（按像素位置探能量时实际达到的）一样
  float reachBase = 0.0;
  if (shoreE > 0.0)
    reachBase = min(uRunup * 0.25 * shoreE * (0.85 + 0.3 * N(p, 900.0).g), uSigma * 0.78);
  // 薄水、湿痕不在岸线处一刀切：往海里再延伸一段、慢慢淡出（开阔岸边才有，小水塘里没有浪）
  float wk = (1.0 - ss(2.0, 38.0, s)) * mix(1.0, energy, ss(2.0, 10.0, s));
  // 保留湿痕和浪线的羽化，以及颗粒遮罩 step(0, 0) 的行为。
  bool canReachSand = sW > -reachBase - max(4.0, wv) || g1 == 0.0;
  if ((s < 4.0 && reachBase > 0.5 && canReachSand) || (s >= 4.0 && wk > 0.01)) {
    vec3 FILM = wetSandColor(), MARK = wetSandColor() * 0.97;
    float onSand = step(s, 4.0);                                                  // 前沿白边只画在沙滩上
    // 薄水退去时留下的网状碎沫（跟着回流的水往海里漂）
    vec2 wl = worley((p - nrm * fu * 8.0) / 7.0);
    float laceNet = (1.0 - ss(0.03, 0.1, wl.y - wl.x)) * ss(0.4, 0.62, N(p + vec2(t * 2.0, 0.0), 120.0).g);
    float wetMem = 0.0, filmA = 0.0;
    vec4 layers[3];
    for (int j = 0; j < 3; j++) {
      float a = fu + float(j);                                                    // 这一层的"年龄"（单位：一道浪的周期）
      float amp = reachBase * (0.5 + 0.5 * hash(vec2(cyc - float(j), 3.7)));
      float front = a < 0.45 ? mix(3.0, -amp, 1.0 - pow(1.0 - a / 0.45, 2.2))    // 推进：先快后慢
                             : mix(-amp, 3.0, ss(0.45, 1.4, a));                  // 回落
      float reached = ss(-amp - 4.0, -amp + 12.0, sW);                         // 边缘很软：不留一道线
      wetMem = max(wetMem, reached * (1.0 - ss(0.45, 2.8, a)) * ss(0.2, 0.45, a));
      float alpha = a < 0.45 ? 0.42 : 0.42 * (1.0 - ss(0.45, 1.4, a));
      // 回落的水边会越退越薄、没有清楚的边：上沿逐渐羽化，和后面冲上来的浪交叉时不会出现一个硬角（缺口）
      float feather = 1.0 + 16.0 * ss(0.45, 1.1, a);
      filmA = max(filmA, ss(front - 1.0, front + feather, sW) * alpha * 1.6);
      layers[j].w = feather;
      layers[j].xyz = vec3(front, a, amp);
    }
    // 湿痕：水到过的地方沙子更深一点（偏黄的湿沙色），只是淡淡一层
    col = mix(col, MARK, wetMem * 0.18 * wk);
    // 冲上来的薄水：几层重叠的地方只算最厚的那层（一层层相乘会越叠越暗）。
    // 被水盖住的沙子变成偏黄的湿沙色（一部分相乘、保留下面沙子的颗粒；一部分直接往湿沙色靠）。
    // 不能乘青绿：偏粉的沙子乘上青绿会互相抵消成灰色，岸边一圈发暗
    col = mix(col, mix(col * vec3(0.98, 0.96, 0.90), FILM, 0.6), filmA * wk);
    // 由老到新画薄水层的碎沫和白边
    for (int j = 2; j >= 0; j--) {
      float front = layers[j].x, a = layers[j].y, amp = layers[j].z;
      float cov = ss(front - 1.0, front + layers[j].w, sW);
      float lace = laceNet * cov * ss(0.4, 0.6, a) * (1.0 - ss(0.7, 1.4, a)) * wk;
      if (uNight < .5) col = mix(col, FOAM, lace * .75);
      float edgeK = a < 0.45 ? 1.0 : 1.0 - ss(0.45, 1.05, a);
      float d = sW - front;
      float lineE = (1.0 - ss(0.8 * wv, 1.9 * wv, abs(d - 0.9 * wv))) * edgeK * onSand;    // 前沿白边
      float sprayE = exp(-max(d, 0.0) / (5.0 * wv)) * cov * edgeK * 0.5 * onSand;         // 白边身后的颗粒水雾
      if (uNight > .5) {
        bioMist = max(bioMist, exp(-abs(d) / (8. * wv)) * edgeK * onSand + filmA * wk);
        bioFoam = max(bioFoam, sprayE * 2. + lace * .55);
        bioCrest = max(bioCrest, lineE * (1. - ss(.35 * wv, 1.35 * wv, abs(d - .9 * wv))));
      } else col = mix(col, FOAM, max(lineE * .95, step(g1, sprayE)));
    }
  }

  if (uNight > .5 && bioMist + bioFoam + bioCrest > .002)
    col += plankton(p, bioMist, bioFoam, bioCrest);

  // ---------- 皮划艇 ----------
  for (int i = 0; i < 4; i++) {
    if (float(i) >= uKayN) break;
    vec4 k = uKay[i];
    vec2 q = rot(-k.z) * (p - k.xy);
    if (uNight > .5) {
      if (dot(q,q) > 125. * 125. || s < 2.) continue;
      float trail = 0.;
      for (int j = 0; j < 12; j++) {
        vec4 samplePoint = uWake[i * 12 + j];
        float age = t - samplePoint.w;
        if (age >= 9. || samplePoint.w < 0.) continue;
        vec2 local = rot(-samplePoint.z) * (p - samplePoint.xy);
        vec2 lobe = vec2(local.x / 7., (abs(local.y) - 3. - age * .8) / (3. + age * .42));
        trail = max(trail, exp(-dot(lobe, lobe)) * (1. - ss(0., 9., age)));
      }
      float hullGlow = exp(-max(hullSD(q), 0.) / 4.8);
      float bladeGlow = exp(-max(paddleSD(q, k.w).y, 0.) / 3.5)
                      * (.55 + .45 * sin(k.w) * sign(q.y));
      float water = ss(2., 12., s);
      if (trail + hullGlow + bladeGlow > .002) {
        vec4 eddies = N(p + vec2(t * .7, -t * .4), 85.);
        float drops = ss(.41, .72, eddies.g);
        col += water * (plankton(p, .8 * trail + hullGlow, .65 * trail + hullGlow + bladeGlow, .5 * bladeGlow)
                     + vec3(.10, .37, .62) * trail * drops * drops);
      }
    }
    if (dot(q, q) > 900.0) continue;
    float sd = hullSD(q);
    vec2 pd = paddleSD(q, k.w);
    // 桨在船下面的部分先画
    vec3 kc = col;
    float a = 0.0;
    float mh = ss(0.7, -0.7, sd);
    if (mh > 0.0) {
      float tt = clamp(q.x / 22.0, -1.0, 1.0);
      float wd = 5.4 * (1.0 - tt * tt);
      vec3 hull = mix(vec3(0.99, 0.84, 0.16), vec3(1.0, 0.93, 0.45), 1.0 - ss(0.2, 0.7, abs(q.y) / max(wd, 0.5)));
      hull = mix(hull, vec3(0.90, 0.64, 0.10), ss(0.78, 1.0, abs(q.y) / max(wd, 0.5)));
      // 甲板上的白色小圆点（舱口盖）
      hull = mix(hull, vec3(0.97, 0.96, 0.9), 1.0 - ss(1.0, 1.6, length(q - vec2(13.0, 0.0))));
      hull = mix(hull, vec3(0.97, 0.96, 0.9), 1.0 - ss(1.0, 1.6, length(q - vec2(-12.0, 0.0))));
      // 座舱
      hull = mix(hull, vec3(0.30, 0.24, 0.20), 1.0 - ss(0.0, 0.6, length((q - vec2(-1.0, 0.0)) / vec2(6.0, 2.8)) - 1.0));
      hull = mix(hull, vec3(.035, .075, .14) + hull.r * vec3(.08,.13,.23), uNight);
      kc = mix(kc, hull, mh); a = max(a, mh);
    }
    // 人：橙色救生衣 + 深色头
    float body = ss(0.5, -0.5, length(q - vec2(-1.5, 0.0)) - 3.3);
    kc = mix(kc, mix(vec3(0.96, 0.55, 0.18), vec3(.26,.30,.39), uNight), body);
    float head = ss(0.5, -0.5, length(q - vec2(0.2, 0.0)) - 2.0);
    kc = mix(kc, vec3(0.22, 0.17, 0.16), head);
    // 桨
    float sh = ss(0.5, -0.5, pd.x), bl = ss(0.5, -0.5, pd.y);
    kc = mix(kc, vec3(0.28, 0.24, 0.26), sh);
    kc = mix(kc, mix(vec3(0.90, 0.28, 0.22), vec3(.30,.53,.77), uNight), bl);
    col = kc;
  }

  // ---------- 海鸟：白身子、浅灰翅膀、黑翅尖的海鸥，飞得高，影子落得远 ----------
  for (int i = 0; i < uBirdN; i++) {
    vec4 b = texelFetch(uBird, ivec2(i, 0), 0);
    vec2 d0 = p - b.xy, d1 = d0 - vec2(34.0, 55.0);
    if (dot(d1, d1) < 400.0) {
      vec3 g = gullSD(rot(-b.z) * d1, b.w);
      col = mix(col, col * mix(vec3(0.70, 0.74, 0.84),vec3(.38,.48,.65),uNight), ss(1.8, -1.8, min(g.x, g.y)) * 0.28);
    }
    if (dot(d0, d0) < 400.0) {
      vec3 g = gullSD(rot(-b.z) * d0, b.w);
      vec3 wingC = mix(mix(vec3(0.80, 0.84, 0.88), vec3(0.20, 0.22, 0.26), ss(0.72, 0.8, g.z)), mix(vec3(.35,.43,.56),vec3(.12,.17,.27),ss(0.72,0.8,g.z)),uNight);
      col = mix(col, wingC, ss(0.6, -0.6, g.y));
      col = mix(col, mix(vec3(0.99, 0.99, 0.98),vec3(.58,.67,.80),uNight), ss(0.6, -0.6, g.x));
      col = mix(col, mix(vec3(0.98, 0.78, 0.22),vec3(.54,.50,.38),uNight), ss(0.5, -0.5, length(rot(-b.z) * d0 - vec2(7.2, 0.0)) - 0.9));   // 黄嘴
    }
  }

  if (uDebug > 0.5) col = mix(col, vec3(0.9, 0.15, 0.15), 1.0 - ss(0.0, 1.5, abs(s0)));
  // 印刷感：整体再叠一层极轻的颗粒
  col *= 1.0 + (g2 - 0.5) * 0.035 * gAmt;
  o = vec4(col, 1.0);
}`

/* ======================================================================
   WebGL
   ====================================================================== */
