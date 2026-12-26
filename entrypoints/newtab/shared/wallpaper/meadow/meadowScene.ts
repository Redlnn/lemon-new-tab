import { MeadowCharacter } from '@/shared/enums'

import {
  DYNAMIC_PARALLAX_STRENGTH,
  type ParallaxOffset,
} from '@newtab/composables/useBackgroundParallax'

import { createActorTexture } from '../dynamic/actorTexture'
import { createFieldTextures } from '../dynamic/fieldTextures'
import { fieldGridSize, snapshotField, snapshotResizedField } from '../dynamic/fieldTransition'
import { easeInOutQuad, sampleBlendedField, smoothstep } from '../dynamic/math'
import { glslCommonHelpers, glslFieldSampling } from '../dynamic/shaderChunks'
import { createTerrain } from '../dynamic/terrain'
import {
  canvasViewportSize,
  getCanvasHostSize,
  MAX_FRAME_DELTA_SECONDS,
  setCanvasViewportStyle,
} from '../dynamic/viewport'
import { createWaterTrail } from '../dynamic/waterTrail'
import {
  cancelPendingImages,
  createNoiseTexture,
  createSceneContext,
  createSceneProgram,
  createScenePrograms,
  fullscreenVertexShader,
  setSceneScissor,
} from '../dynamic/webgl'

export type MeadowCharacterKind = 'boy' | 'girl'
export type MeadowCharacterSpriteAssets = {
  standing: string
  run?: string
  frontFrames: string
  backFrames: string
}
export type MeadowAssets = {
  characters: Record<MeadowCharacterKind, MeadowCharacterSpriteAssets>
  cats: [string, string, string, string]
}
type OceanDependencies = {
  shader: string
  whale: string
  parallax: { readonly whale: number; readonly sea: number; readonly bird: number }
  createMotion: typeof import('../ocean/oceanMotion').createOceanMotion
  createWake: typeof import('../ocean/oceanWake').createOceanWake
  createWhaleTexture: typeof import('../ocean/oceanWhale').createOceanWhaleTexture
}
const oceanDrawOrder = [2, 0, 1, 3] as const
const ZERO_PARALLAX: ParallaxOffset = { x: 0, y: 0 }
const CLOUD_DEPTH = 0.25
const MEADOW_KITE_LOCAL_SHIFT = 36
const emptyOceanSubjects: ReturnType<ReturnType<OceanDependencies['createMotion']>['step']> = []
type MeadowDependencies = {
  assets: MeadowAssets
  createCharacters: typeof import('./meadowCharacters').createMeadowCharacters
}
export type MeadowRegion = { x: number; y: number; w: number; h: number }
export type MeadowProgram = ReturnType<typeof createSceneProgram>
type MeadowBounds = { left: number; top: number; width: number; height: number }
type MeadowOptions = {
  cloudSize: number
  cloudCover: number
  flow: number
  showNavigationCloud: boolean
  navigationCloudSize: number
  character?: MeadowCharacter
  showCat: boolean
  catCount?: number
  sailboats?: number
  yachts?: number
  whales?: number
  birds?: number
  waterCaustics?: boolean
  glintDensity?: number
  night?: boolean
}
type Circle = [number, number, number, number]
type CloudBody = [number, number, number]
type CloudLayer = {
  grid: number
  key: number
  size: [number, number]
  minCi: number
  band: (ci: number) => number
  attach?: boolean
  recordParent?: boolean
}
type SkyCloud = {
  x: number
  y: number
  body: CloudBody[]
  seed: number
  circles: number[]
  v: number
  grow: number
  hw: number
  builtSize: number
  dying?: boolean
}
type Field = { s: Float32Array }

const CLOUD_R = 95
const SKY_CLOUD_BASE_SIZE = 72
const SKY_CLOUD_RM = CLOUD_R * 0.62
const SKY_CLOUD_GB = 90
const MASS_CLOUD_LAYERS: readonly CloudLayer[] = [
  // 大圆：圆心在云团里，越靠云边越小
  {
    grid: CLOUD_R,
    key: 1,
    size: [0.55, 0.9],
    minCi: -1e9,
    band: (ci) => smoothstep(-0.15 * CLOUD_R, -0.8 * CLOUD_R, ci),
    recordParent: true,
  },
  // 小圆：靠云边的一圈（再往里会被大圆盖住，看不见）
  {
    grid: 34,
    key: 11,
    size: [0.5, 0.9],
    minCi: -1.0 * CLOUD_R - 10,
    band: (ci) =>
      smoothstep(-0.05 * CLOUD_R, -0.3 * CLOUD_R, ci) *
      (1 - smoothstep(-0.7 * CLOUD_R, -1.0 * CLOUD_R, ci)),
    attach: true,
  },
  // 很小的圆：贴着云边一圈，让轮廓上的小鼓包更多
  {
    grid: 24,
    key: 21,
    size: [0.45, 0.8],
    minCi: -0.6 * CLOUD_R - 10,
    band: (ci) =>
      smoothstep(0, -0.15 * CLOUD_R, ci) * (1 - smoothstep(-0.4 * CLOUD_R, -0.6 * CLOUD_R, ci)),
    attach: true,
  },
]
const SKY_CLOUD_LAYERS: readonly CloudLayer[] = [
  // 大圆：只长在云厚的地方（圆心在轮廓里够深），云里就有几个大圆弧
  {
    grid: SKY_CLOUD_GB,
    key: 1,
    size: [0.55, 0.85],
    minCi: -1e9,
    band: (ci) => smoothstep(-0.2 * SKY_CLOUD_GB, -0.65 * SKY_CLOUD_GB, ci),
    attach: true,
    recordParent: true,
  },
  // 中圆：填充云体中层，云足够厚时在深处淡出，交给大圆与内芯覆盖
  {
    grid: SKY_CLOUD_RM,
    key: 11,
    size: [0.6, 0.95],
    minCi: -1.6 * SKY_CLOUD_GB,
    band: (ci) =>
      smoothstep(-0.1 * SKY_CLOUD_RM, -0.7 * SKY_CLOUD_RM, ci) *
      (1 - smoothstep(-1.0 * SKY_CLOUD_GB, -1.6 * SKY_CLOUD_GB, ci)),
    attach: true,
    recordParent: true,
  },
  // 小圆与很小圆：沿轮廓外圈补齐鼓包，并与内层圆衔接
  {
    grid: 34 * 0.85,
    key: 21,
    size: [0.5, 0.9],
    minCi: -1.0 * SKY_CLOUD_RM,
    band: (ci) =>
      smoothstep(-0.05 * SKY_CLOUD_RM, -0.35 * SKY_CLOUD_RM, ci) *
      (1 - smoothstep(-0.7 * SKY_CLOUD_RM, -1.0 * SKY_CLOUD_RM, ci)),
    attach: true,
  },
  {
    grid: 24 * 0.85,
    key: 31,
    size: [0.45, 0.8],
    minCi: -0.6 * SKY_CLOUD_RM,
    band: (ci) =>
      smoothstep(0, -0.2 * SKY_CLOUD_RM, ci) *
      (1 - smoothstep(-0.4 * SKY_CLOUD_RM, -0.6 * SKY_CLOUD_RM, ci)),
    attach: true,
  },
]

export function createDynamicScene(
  cv: HTMLCanvasElement,
  scene:
    | { characters: MeadowDependencies; ocean?: never }
    | { characters?: never; ocean: OceanDependencies },
  disableEntrance = false,
) {
  const ocean = !!scene.ocean
  const gl = createSceneContext(cv)
  let disposed = false
  let initialized = false
  const pendingImages = new Set<HTMLImageElement>()
  const resolution = { scale: 1 }
  const STEP = 5,
    MORPH_MS = 1800
  const P = {
    sigma: 72,
    skyCloudSize: SKY_CLOUD_BASE_SIZE,
    warp: 40,
    edge: 10,
    cover: 0.3,
    flow: 1,
    quality: 2,
    showNavigationCloud: 1,
    showCharacter: 1,
    showCat: 1,
    sailboats: 1,
    yachts: 1,
    whales: 1,
    birds: 3,
    waterCaustics: false,
    glintPatchScale: 1,
    night: 0,
    avoidCenter: false,
  }
  let sceneNow = 0,
    lastSceneNow: number | null = null,
    regions: MeadowRegion[] = [],
    lastBounds: MeadowBounds | null = null
  const ripples: { x: number; y: number; start: number }[] = []
  const waterTrail = ocean ? createWaterTrail() : null
  const oceanMotion = scene.ocean?.createMotion() ?? null
  const oceanCounts = [0, 0, 0, 0]
  const groundDepth = scene.ocean ? scene.ocean.parallax.sea : 1
  const whaleDepth = scene.ocean?.parallax.whale ?? 0
  const birdDepth = scene.ocean?.parallax.bird ?? 0
  let px = 0,
    py = 0
  const kiteParallax: [number, number] = [0, 0]
  try {
    const oceanActors = ocean ? createActorTexture(gl, 10) : null
    oceanActors?.upload(0)
    const oceanTrail = ocean ? createActorTexture(gl, 11) : null
    oceanTrail?.upload(0)
    const seed = (Math.random() * 1e6) | 0
    const randomCharacter: MeadowCharacterKind = seed % 2 === 0 ? 'boy' : 'girl'

    const terrain = createTerrain(
      seed,
      STEP,
      () => P.sigma,
      () => P.warp,
    )
    const { hash2, makeNoiseImage, computeField, sampleArr } = terrain
    const initialSize = getCanvasHostSize(cv)
    let W = initialSize.width,
      H = initialSize.height,
      Gw = 1,
      Gh = 1

    /* ======================================================================
   着色器
   ====================================================================== */
    const FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uNoise, uFA, uFB, uMeadowGround;
uniform vec2 uRes, uGrid, uParallax;
uniform float uScale, uSeed, uStep, uMix, uEdge;
uniform float uNight;
#ifdef MEADOW_ACTOR
uniform sampler2D uActor, uActorShadow;
uniform vec4 uActorRect;
#endif
#ifdef MEADOW_CAT
uniform sampler2D uCat;
uniform vec4 uCatRect;
uniform vec2 uCatShadow;
uniform float uCatTail;
uniform float uCatMirror;
#endif
uniform highp sampler2D uCirc;   // 云的圆（CPU 算好、按格子分好）：每格最多 CIRC_K 个，(x, y, 半径, 色调)，半径 0 = 没有了
uniform vec2 uCGrid;             // 格子数
uniform int uCloudStride;        // 纹理每行能容纳的格子数
uniform float uCellG;            // 格子大小（px）
out vec4 o;

// ---- 调色板 ----
const vec3 G_LIGHT = vec3(0.76, 0.83, 0.52), G_MID = vec3(0.62, 0.75, 0.42);  // 草地：浅的黄绿 / 绿（大块水彩晕染）
const vec3 G_DEEP = vec3(0.52, 0.68, 0.36);                                   // 草地里颜色深一点的几片
const vec3 INK = vec3(0.24, 0.38, 0.18);                                      // 画草的墨绿短线
const vec3 SHADOW = vec3(0.56, 0.66, 0.52);                                   // 云影：把草地压成深绿
const vec3 CLOUD_HI = vec3(1.0, 1.0, 0.99);                                   // 云：朝光外沿的亮白
const vec3 CLOUD_BODY = vec3(0.90, 0.93, 0.96), CLOUD_SH = vec3(0.80, 0.85, 0.90); // 云：主体 / 偏暗的圆（比大海主题少一些蓝；主体不能太白，白色的图标文字要看得清）
const vec3 NIGHT_G_LIGHT = vec3(0.22, 0.31, 0.34), NIGHT_G_MID = vec3(0.14, 0.23, 0.27);
const vec3 NIGHT_G_DEEP = vec3(0.09, 0.17, 0.22), NIGHT_INK = vec3(0.08, 0.13, 0.17);
const vec3 NIGHT_SHADOW = vec3(0.07, 0.12, 0.19), NIGHT_CLOUD_HI = vec3(0.62, 0.70, 0.82);
const vec3 NIGHT_CLOUD_BODY = vec3(0.31, 0.39, 0.53), NIGHT_CLOUD_SH = vec3(0.22, 0.29, 0.42);
const vec2 LIGHT = vec2(-0.6, -0.8);                                          // 太阳在左上方
const vec2 SHADOW_OFF = vec2(115.0, 156.0);                                    // 云影落在右下方，离云远 → 云飘得高
const int CIRC_K = 36;

${glslCommonHelpers}
${glslFieldSampling}
float smin(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }

// 到云的距离（<0 在云里）：图标周围云团的主体 + 自己格子里的圆（和天空主题同一套）
// front = true 时顺便找出盖住这个点、圆心最靠下（最前面）的那个圆：fc = (圆心 x, y, 半径, 色调)
float cloudDist(vec2 q, bool front, inout vec4 fc) {
  float sF = visibleFieldS(q);
  float d = sF - uEdge + 0.6 * 95.0;                                              // 主体：把圆之间的缝填上
  ivec2 cell = ivec2(floor(q / uCellG)) + 4;                                      // 格子比屏幕左、上多 4 格（右下方的云影要用到），右、下多 3 格
  if (cell.x < 0 || cell.y < 0 || float(cell.x) >= uCGrid.x || float(cell.y) >= uCGrid.y) return d;
  int index = cell.y * int(uCGrid.x) + cell.x;
  for (int k = 0; k < CIRC_K; k++) {
    vec4 c = texelFetch(uCirc, ivec2((index % uCloudStride) * CIRC_K + k, index / uCloudStride), 0);
    if (c.z <= 0.0) break;
    vec2 delta = q - c.xy;
    // 远处的圆既不能进入平滑合并范围，也不会覆盖当前像素。
    float bound = c.z + max(d, 0.0) + 6.5;
    if (d < 80.0 && dot(delta, delta) > bound * bound) continue;
    float di = length(delta) - c.z;
    d = smin(d, di, 6.0);
#ifndef OCEAN
    // Both masks saturate here. The front pass still needs the foremost circle.
    if (!front && d <= -3.) return d;
#endif
    if (front && di < 0.0 && c.y > fc.y) fc = c;
  }
  return d;
}
float cloudDist(vec2 q) { vec4 fc = vec4(0.0, -1e9, 0.0, 0.0); return cloudDist(q, false, fc); }

${scene.ocean?.shader ?? ''}

// 画草的短线：每个 12×6 的格子里最多一笔，方向跟着大片区域走（一片片平行的排线），疏密也跟着区域变（有的地方密、有的地方空）
// 只看自己的格子和上下两格（一笔不会伸出左右的格子）
float grassInk(vec2 p) {
  const vec2 G = vec2(12.0, 6.0);
  vec2 c0 = floor(p / G);
  float ink = 0.0;
  for (int j = -1; j <= 1; j++) {
    vec2 c = c0 + vec2(0.0, float(j));
    vec2 cp = (c + 0.5) * G;
    float h = hash2(c + 3.1);
    float dens = 0.75 * ss(0.42, 0.72, N(cp, 900.0).r) * ss(0.35, 0.6, N(cp + 50.0, 380.0).g) + 0.02;   // 一片片、一簇簇地画，中间留空
    if (h > dens) continue;
    float ang = (N(cp, 1400.0).g - 0.5) * 0.7 + (hash2(c + 7.7) - 0.5) * 0.3;    // 以接近水平为主，一片里的线大致平行
    float len = 2.5 + 3.0 * hash2(c + 1.9);                                      // 半长 2.5~5.5px
    vec2 ctr = cp + (vec2(hash2(c + 4.3), hash2(c + 5.9)) - 0.5) * vec2(2.0, 3.0);
    vec2 dir = vec2(cos(ang), sin(ang)) * len;
    float d = segD(p, ctr - dir, ctr + dir);
    ink = max(ink, (1.0 - ss(0.2, 0.9, d)) * (0.35 + 0.45 * hash2(c + 9.1)));
  }
  return ink;
}

#ifdef MEADOW_CAT
float catTailMask(vec2 uv) {
  return smoothstep(.635,.665,uv.x)*smoothstep(.715,.75,uv.y);
}
vec4 catColor(vec2 uv) {
  vec2 pivot=vec2(.68,.73),delta=uv-pivot;
  // 尾根固定，越靠尾尖摆幅越大；只变形尾巴，身体和四肢保持原位。
  float angle=-uCatTail*smoothstep(.025,.16,length(delta));
  float c=cos(angle),s=sin(angle);
  vec2 source=pivot+vec2(c*delta.x-s*delta.y,s*delta.x+c*delta.y);
  vec4 body=texture(uCat,uv),tail=texture(uCat,source);
  body.a*=1.-catTailMask(uv);tail.a*=catTailMask(source);
  float alpha=body.a+tail.a;
  vec3 color = (body.rgb*body.a+tail.rgb*tail.a)/max(alpha,.001);
  color *= mix(vec3(1.),vec3(.53,.63,.78),uNight);
  return vec4(color,min(alpha,1.));
}
#endif

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y * uScale - gl_FragCoord.y) / uScale;

#ifdef MEADOW_GROUND
#ifdef OCEAN
  vec3 skyDay = mix(vec3(.14,.30,.63), vec3(.19,.37,.72), clamp(p.y / uRes.y, 0., 1.));
  vec3 skyNight = mix(vec3(.012,.025,.075), vec3(.055,.075,.16), clamp(p.y / uRes.y, 0., 1.));
  vec3 col = mix(skyDay, skyNight, uNight);
  float depth = N(p + 137., 1600.).b * .7 + N(p + 311., 750.).g * .3;
  col = mix(col, col * vec3(1.09,1.08,1.04), ss(.30,.72,depth) * .72);
  col *= 1.0 + (hash2(floor(p * (0.8 * max(uScale, 1.0)))) - .5) * .035;
#else
  // ---------- 草地：黄绿和绿的大块水彩晕染，几片颜色深一点，左上（向阳）稍亮；纸的颗粒 ----------
  float w1 = N(p, 1900.0).b, w2 = N(p + 311.0, 650.0).g;
  vec3 gLight = mix(G_LIGHT, NIGHT_G_LIGHT, uNight);
  vec3 gMid = mix(G_MID, NIGHT_G_MID, uNight);
  vec3 gDeep = mix(G_DEEP, NIGHT_G_DEEP, uNight);
  vec3 ink = mix(INK, NIGHT_INK, uNight);
  vec3 col = mix(gMid, gLight, ss(0.3, 0.75, w1 * 0.7 + w2 * 0.3));
  col = mix(col, gDeep, ss(0.45, 0.85, N(p + 977.0, 1300.0).r) * 0.4);       // 阈值放宽：噪声放大很多倍，卡得太陡会出现台阶状的方块
  col *= 1.0 + 0.05 * (0.5 - (p.x + p.y) / (uRes.x + uRes.y));
  col *= 1.0 + (hash2(floor(p * (0.8 * max(uScale, 1.0)))) - 0.5) * 0.035;   // 颗粒按屏幕的实际像素取
  // 画草的墨绿短线
  col = mix(col, ink, grassInk(p) * 0.75);
#endif
  o = vec4(col, 1.0);
#else
  vec2 pGround = p - uParallax * float(${groundDepth});
  vec2 pCloud = p - uParallax * float(${CLOUD_DEPTH});
  vec3 col = texture(uMeadowGround, vec2(pGround.x / uRes.x, 1.0 - pGround.y / uRes.y)).rgb;

#ifdef OCEAN
  vec2 drift = vec2(uOceanTime * 2.2, uOceanTime * .9);
  col *= 1. + (N(pGround + drift * 4., 1600.).r - .5) * .02;
  col = mix(col, mix(vec3(.81, .96, 1.), vec3(.38, .54, .79), uNight), oceanGlint(pGround));
  float wake = 0.;
  if (pGround.x >= 0. && pGround.y >= 0. && pGround.x < uOceanWakeSize.x && pGround.y < uOceanWakeSize.y)
    wake = texture(uOceanWake, vec2(pGround.x / uOceanWakeSize.x, 1. - pGround.y / uOceanWakeSize.y)).r;
  col = mix(col, vec3(.88, .95, 1.), wake);
#ifdef OCEAN_DETAIL
  col = oceanDetail(col, p, pGround);
#endif
#endif

#ifdef MEADOW_ACTOR
  // 人物、风筝和完整投影都先落在草地上，随后由同一层云影和白云覆盖。
  vec2 actorUV=(pGround-uActorRect.xy)/uActorRect.zw;
  actorUV.y=1.0-actorUV.y;
  if (all(greaterThanEqual(actorUV, vec2(0.))) && all(lessThanEqual(actorUV, vec2(1.)))) {
    vec4 actor = textureLod(uActor, actorUV, 0.);
    float actorShadow = textureLod(uActorShadow, actorUV, 0.).r;
    col = mix(col, col * mix(SHADOW, NIGHT_SHADOW, uNight), actorShadow * .85);
    col = mix(col, actor.rgb, actor.a);
  }
#endif

#ifdef MEADOW_CAT
  // 只在猫所在的小矩形内启用这份着色器，猫与贴地阴影同样位于云层之下。
  vec2 catUV=(pGround-uCatRect.xy)/uCatRect.zw;
  vec2 catShadowUV=(pGround-uCatShadow-uCatRect.xy)/uCatRect.zw;
  float inCat=step(0.,catUV.x)*step(0.,catUV.y)*step(catUV.x,1.)*step(catUV.y,1.);
  float inShadow=step(0.,catShadowUV.x)*step(0.,catShadowUV.y)*step(catShadowUV.x,1.)*step(catShadowUV.y,1.);
  catUV.x=mix(catUV.x,1.-catUV.x,uCatMirror);
  catShadowUV.x=mix(catShadowUV.x,1.-catShadowUV.x,uCatMirror);
  vec4 cat=catColor(catUV);
  float catShadow=catColor(catShadowUV).a;
  col=mix(col,col*mix(SHADOW,NIGHT_SHADOW,uNight),catShadow*inShadow*.78);
  col=mix(col,cat.rgb,cat.a*inCat);
#endif

  // ---------- 云投在草地上的影子（右下方）：一整块深绿 ----------
  float sd = cloudDist(pGround - SHADOW_OFF);
  col = mix(col, col * ${ocean ? 'mix(vec3(.60, .68, .86), vec3(.20, .27, .43), uNight)' : 'mix(SHADOW, NIGHT_SHADOW, uNight)'}, ss(3.0, -3.0, sd) * 0.85);

  // ---------- 云：卡通画法（和大海主题一样）——一个个圆合起来，每个圆色调略有不同，
  //            只有朝光（左上）的外轮廓一道亮白，里面没有亮面；边缘干净 ----------
  vec4 fc = vec4(0.0, -1e9, 0.0, 0.0);
  float d = cloudDist(pCloud, true, fc);
  if (d < 1.5) {
    // 往光那边走一小段就出云了 → 这里是朝光的外沿（离外轮廓超过 21px 的地方不用算）
    float hi = d > -21.0 ? ss(-1.0, 1.0, cloudDist(pCloud + LIGHT * 20.0)) : 0.0;
    vec3 cloudBody = mix(CLOUD_BODY, NIGHT_CLOUD_BODY, uNight);
    vec3 cloudShade = mix(CLOUD_SH, NIGHT_CLOUD_SH, uNight);
    vec3 cloudHighlight = mix(CLOUD_HI, NIGHT_CLOUD_HI, uNight);
    vec3 cc = fc.y > -1e8 ? mix(cloudBody, cloudShade, fc.w * 0.6) : mix(cloudBody, cloudShade, 0.45);
    cc = mix(cc, cloudHighlight, hi);
    col = mix(col, cc, ss(1.0, -1.0, d));
  }
  o = vec4(col, 1.0);
#endif
}`

    const program = (fragment: string) => createSceneProgram(gl, fullscreenVertexShader, fragment)
    const source = ocean ? FS.replace('#version 300 es', '#version 300 es\n#define OCEAN') : FS
    const [PR, groundPR] = createScenePrograms(gl, [
      { vertexSource: fullscreenVertexShader, fragmentSource: source },
      {
        vertexSource: fullscreenVertexShader,
        fragmentSource: source.replace('#version 300 es', '#version 300 es\n#define MEADOW_GROUND'),
      },
    ]) as [MeadowProgram, MeadowProgram]
    let oceanPR: MeadowProgram | null = null
    const groundTexture = gl.createTexture()
    const groundFramebuffer = gl.createFramebuffer()
    if (!groundTexture || !groundFramebuffer) throw new Error('Could not create meadow cache')
    const meadowPasses = new Map<number, MeadowProgram>([[0, PR]])
    const meadowPass = (boy: boolean, cat: boolean) => {
      const key = Number(boy) + 2 * Number(cat)
      let pass = meadowPasses.get(key)
      if (!pass) {
        const defines = (boy ? '\n#define MEADOW_ACTOR' : '') + (cat ? '\n#define MEADOW_CAT' : '')
        pass = program(source.replace('#version 300 es', '#version 300 es' + defines))
        meadowPasses.set(key, pass)
      }
      return pass
    }
    gl.bindVertexArray(gl.createVertexArray())
    const oceanWake = scene.ocean?.createWake(gl) ?? null
    const whaleTexture = scene.ocean
      ? scene.ocean.createWhaleTexture(gl, scene.ocean.whale, pendingImages, () => disposed)
      : null

    const fieldTextures = createFieldTextures(gl)
    const ftex = fieldTextures.textures
    let fromI = 0,
      toI = 0,
      morphT0 = -1e9,
      morphDur = MORPH_MS,
      FA: Field | null = null,
      FB: Field | null = null
    const uploadField = (i: number, field: Field) => fieldTextures.upload(i, field.s)

    // 把容器作为一个图标生成云场，横向略微扩展以覆盖更多快捷链接。
    const regionRects = () =>
      (P.showNavigationCloud ? regions : []).map((ic) => ({
        cx: ic.x + ic.w / 2,
        cy: ic.y + ic.h / 2 + Math.min(20, ic.h * 0.1) / 2,
        hw: ic.w * 0.6 - 4,
        hh: (ic.h - Math.min(20, ic.h * 0.1)) / 2 - 2,
      }))

    const commit = (fromEmpty = false) => {
      const nf = computeField(regionRects())
      const target = 1 - toI
      if (fromEmpty) {
        FA = computeField([])
        uploadField(toI, FA)
      } else if (FA && FB) {
        if (curMix === 1) FA = FB
        else {
          FA = { s: snapshotField(FA.s, FB.s, curMix, Gw, Gh, Gw, Gh, 0, STEP) }
          uploadField(toI, FA)
        }
      }
      FB = nf
      uploadField(target, FB)
      fromI = toI
      toI = target
      morphT0 = fromEmpty && disableEntrance ? sceneNow - 2600 : sceneNow
      morphDur = fromEmpty ? 2600 : MORPH_MS
      curMix = fromEmpty && disableEntrance ? 1 : 0
    }

    /* ======================================================================
   当前的场（图标挪动时在新旧两张之间过渡）
   ====================================================================== */
    let curMix = 1
    let entranceDone = false
    const curS = (x: number, y: number) => {
      if (!FA || !FB) return 999
      return sampleBlendedField(FA.s, FB.s, curMix, sampleArr, x, y)
    }

    /* ======================================================================
   云的圆：每帧在 CPU 上算好所有的圆（几百个），按格子分好上传成一张小纹理，着色器只读自己格子里的几个
   - 图标周围的云团：固定的格子里各放一个圆（随机位置、随机大小），圆心要在云团里面，越靠云边圆越小
     → 边全是圆弧；圆的大小各自慢慢呼吸；图标挪动时跟着场平滑地长大 / 缩小
   - 天上的小云：一朵朵完整的云，由大小不一的圆组成（底下一排、上面堆几个，底部较平），整朵随风飘
   ====================================================================== */
    const CELL_G = 48,
      CIRC_K = 36
    const maxTextureSize: number = gl.getParameter(gl.MAX_TEXTURE_SIZE)
    const maxCellsPerRow = Math.floor(maxTextureSize / CIRC_K)
    const emptyCloudTexture = gl.createTexture()
    gl.activeTexture(gl.TEXTURE3)
    gl.bindTexture(gl.TEXTURE_2D, emptyCloudTexture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 1, 1, 0, gl.RGBA, gl.FLOAT, new Float32Array(4))
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    let circTex: WebGLTexture | null = null,
      circBuf = new Float32Array(0),
      cgW = 0,
      cgH = 0,
      cloudStride = 1,
      cellSize = CELL_G
    let circleCounts = new Uint8Array(0)
    let cloudBounds: { left: number; right: number; top: number; bottom: number } | null = null
    const circleList: number[] = []
    const circleOrder: number[] = []
    const rnd1 = (x: number, y: number, k: number) => hash2(x, y, k) // 固定的随机数（和换种子一起变）
    const skyClouds: SkyCloud[] = []
    let flowT = 0
    let nextSkyCloudSeed = 100
    let curSkyCloudSize: number | null = null
    let skySizeFrom = SKY_CLOUD_BASE_SIZE
    let skySizeTo = SKY_CLOUD_BASE_SIZE
    let skySizeT0 = -1e9
    const parentBuckets: number[][] = []
    let parentGrid = new Int32Array(256)
    const flatBody = new Float64Array(64)
    const flatCores = new Float64Array(64)
    const rowXPair: [number, number] = [0, 0]

    const fillCloudCircles = ({
      bounds,
      sampleCi,
      layers,
      seedOffset = 0,
      coreInset,
      coreCircles,
      coreCount = 0,
      rowXBounds,
      out = [],
    }: {
      bounds: { x0: number; x1: number; y0: number; y1: number }
      sampleCi: (x: number, y: number, minCi: number) => number
      layers: readonly CloudLayer[]
      seedOffset?: number
      coreInset?: number
      coreCircles?: Float64Array
      coreCount?: number
      rowXBounds?: (yMin: number, yMax: number) => readonly [number, number] | null
      out?: number[]
    }) => {
      out.length = 0
      const pMinX = Math.floor((bounds.x0 - CLOUD_R) / CLOUD_R) - 1
      const pMaxX = Math.floor((bounds.x1 + CLOUD_R) / CLOUD_R) + 1
      const pMinY = Math.floor((bounds.y0 - CLOUD_R) / CLOUD_R) - 1
      const pMaxY = Math.floor((bounds.y1 + CLOUD_R) / CLOUD_R) + 1
      const pCols = pMaxX - pMinX + 1
      const pRows = pMaxY - pMinY + 1
      const gridLen = pCols * pRows
      if (parentGrid.length < gridLen) parentGrid = new Int32Array(gridLen)
      parentGrid.fill(-1, 0, gridLen)
      let usedBuckets = 0
      const recordParent = (x: number, y: number, r: number) => {
        const idx = (Math.floor(y / CLOUD_R) - pMinY) * pCols + (Math.floor(x / CLOUD_R) - pMinX)
        let bucketIndex = parentGrid[idx]!
        if (bucketIndex < 0) {
          bucketIndex = usedBuckets++
          parentGrid[idx] = bucketIndex
          let bucket = parentBuckets[bucketIndex]
          if (!bucket) {
            bucket = []
            parentBuckets[bucketIndex] = bucket
          } else {
            bucket.length = 0
          }
          bucket.push(x, y, r)
        } else {
          parentBuckets[bucketIndex]!.push(x, y, r)
        }
      }
      const coreLen = coreCircles ? coreCount * 4 : 0
      if (coreCircles && coreLen > 0) {
        for (let i = 0; i < coreLen; i++) out.push(coreCircles[i]!)
      }
      for (let li = 0; li < layers.length; li++) {
        const spec = layers[li]!
        const G = spec.grid
        const invG = 1 / G
        const key0 = seedOffset + spec.key
        const key1 = key0 + 1
        const key2 = key0 + 2
        const key3 = key0 + 3
        const sizeMin = spec.size[0]
        const sizeSpan = spec.size[1] - sizeMin
        const minCi = spec.minCi
        const attach = spec.attach
        const rec = spec.recordParent
        const band = spec.band
        const fullGx0 = Math.floor((bounds.x0 - G) * invG),
          fullGx1 = Math.ceil((bounds.x1 + G) * invG)
        const gy0 = Math.floor((bounds.y0 - G) * invG),
          gy1 = Math.ceil((bounds.y1 + G) * invG)
        for (let gy = gy0; gy <= gy1; gy++) {
          let gx0 = fullGx0,
            gx1 = fullGx1
          if (rowXBounds) {
            const span = rowXBounds((gy + 0.1) * G, (gy + 0.9) * G)
            if (!span) continue
            const rowGx0 = Math.floor(span[0] * invG - 0.9)
            const rowGx1 = Math.ceil(span[1] * invG - 0.1)
            if (rowGx0 > gx0) gx0 = rowGx0
            if (rowGx1 < gx1) gx1 = rowGx1
            if (gx0 > gx1) continue
          }
          for (let gx = gx0; gx <= gx1; gx++) {
            const ox = rnd1(gx, gy, key0),
              oy = rnd1(gx, gy, key1)
            const x = (gx + 0.1 + ox * 0.8) * G,
              y = (gy + 0.1 + oy * 0.8) * G
            const ci = sampleCi(x, y, minCi)
            if (ci > 0 || ci < minCi) continue
            const b = band(ci)
            if (b <= 0) continue
            const rr = rnd1(gx, gy, key2)
            let r = G * (sizeMin + sizeSpan * rr) * b
            // 最终圆半径需经过 smoothstep(5, 11, r * att)，att <= 1，r <= 5 必被筛掉，提前跳过衔接检测。
            if (r <= 5) continue
            // 要和云团连在一起：碰得到主体，或和已生成的上层圆叠住一截
            let att =
              coreInset !== undefined
                ? smoothstep(ci + coreInset - 4, ci + coreInset + 12, r)
                : attach
                  ? 0
                  : 1
            let maxOverlapMargin = coreInset !== undefined ? -(ci + coreInset) : -1e9
            if (attach) {
              if (coreCircles && coreLen > 0) {
                for (let k = 0; k < coreLen; k += 4) {
                  const cr = coreCircles[k + 2]!
                  const reach = cr + r
                  const dx = coreCircles[k]! - x,
                    dy = coreCircles[k + 1]! - y
                  const distSq = dx * dx + dy * dy
                  if (distSq >= reach * reach) continue
                  const margin = cr - Math.sqrt(distSq)
                  if (margin > maxOverlapMargin) maxOverlapMargin = margin
                  const nextAtt = smoothstep(0.2 * r, 0.6 * r, margin + r)
                  if (nextAtt > att) att = nextAtt
                }
              }
              const bx = Math.floor(x / CLOUD_R) - pMinX,
                by = Math.floor(y / CLOUD_R) - pMinY
              for (let j = by - 1; j <= by + 1; j++) {
                const rowOffset = j * pCols
                for (let i = bx - 1; i <= bx + 1; i++) {
                  const bucketIndex = parentGrid[rowOffset + i]!
                  if (bucketIndex < 0) continue
                  const bucket = parentBuckets[bucketIndex]!
                  for (let k = 0; k < bucket.length; k += 3) {
                    const pr = bucket[k + 2]!
                    const reach = pr + r
                    const dx = bucket[k]! - x,
                      dy = bucket[k + 1]! - y
                    const distSq = dx * dx + dy * dy
                    if (distSq >= reach * reach) continue
                    const margin = pr - Math.sqrt(distSq)
                    if (margin > maxOverlapMargin) maxOverlapMargin = margin
                    const nextAtt = smoothstep(0.2 * r, 0.6 * r, margin + r)
                    if (nextAtt > att) att = nextAtt
                  }
                }
              }
            }
            r *= att
            r *= smoothstep(5, 11, r) // 太小的圆慢慢缩没，不留小点
            if (r < 0.5 || (attach && maxOverlapMargin + r <= 0)) continue
            if (rec) recordParent(x, y, r)
            out.push(x, y, r, rnd1(gx, gy, key3))
          }
        }
      }
      return out
    }

    const rebuildSkyCloud = (cloud: SkyCloud, cloudSize: number) => {
      const R = CLOUD_R * 1.2 * (cloudSize / SKY_CLOUD_BASE_SIZE)
      const nBody = cloud.body.length
      let x0 = 1e9,
        x1 = -1e9,
        y0 = 1e9,
        y1 = -1e9
      for (let i = 0; i < nBody; i++) {
        const lobe = cloud.body[i]!
        const cx = lobe[0] * R,
          cy = lobe[1] * R,
          r = lobe[2] * R
        const offset = i * 3
        flatBody[offset] = cx
        flatBody[offset + 1] = cy
        flatBody[offset + 2] = r
        if (cx - r < x0) x0 = cx - r
        if (cx + r > x1) x1 = cx + r
        if (cy - r < y0) y0 = cy - r
        if (cy + r > y1) y1 = cy + r
      }
      const bodyLen = nBody * 3
      const ciOf = (px: number, py: number, minCi: number) => {
        let d = 1e9
        for (let i = 0; i < bodyLen; i += 3) {
          const r = flatBody[i + 2]!
          const limit = r + d
          if (limit <= 0) continue
          const dx = px - flatBody[i]!,
            dy = py - flatBody[i + 1]!
          const distSq = dx * dx + dy * dy
          if (distSq < limit * limit) {
            d = Math.sqrt(distSq) - r
            if (d < minCi) return d
          }
        }
        return d
      }
      const rowXBounds = (yMin: number, yMax: number): readonly [number, number] | null => {
        let rx0 = 1e9,
          rx1 = -1e9
        for (let i = 0; i < bodyLen; i += 3) {
          const cy = flatBody[i + 1]!,
            r = flatBody[i + 2]!
          if (cy + r < yMin || cy - r > yMax) continue
          const dy = cy < yMin ? yMin - cy : cy > yMax ? cy - yMax : 0
          const span = Math.sqrt(Math.max(0, r * r - dy * dy))
          const cx = flatBody[i]!
          if (cx - span < rx0) rx0 = cx - span
          if (cx + span > rx1) rx1 = cx + span
        }
        if (rx0 > rx1) return null
        rowXPair[0] = rx0
        rowXPair[1] = rx1
        return rowXPair
      }
      // 云的深处圆之间不能有缝：轮廓的大圆缩一点垫在底下，仅保留与主云团相连的内芯避免小尺寸云分裂成碎块。
      const rawCores: (Circle | null)[] = []
      for (let i = 0; i < nBody; i++) {
        const offset = i * 3
        const cx = flatBody[offset]!,
          cy = flatBody[offset + 1]!,
          r = flatBody[offset + 2]!
        const baseCr = Math.max(r - 0.75 * SKY_CLOUD_RM, r * 0.45)
        const cr = baseCr * smoothstep(5, 11, baseCr)
        if (cr >= 0.5) rawCores.push([cx, cy, cr, rnd1(i, 0, cloud.seed + 41)])
      }
      rawCores.sort((a, b) => b![2] - a![2])
      let coreCount = 0
      if (rawCores[0]) {
        const first = rawCores[0]
        flatCores[0] = first[0]
        flatCores[1] = first[1]
        flatCores[2] = first[2]
        flatCores[3] = first[3]
        coreCount = 1
      }
      let expanded = true
      while (expanded) {
        expanded = false
        for (let i = 1; i < rawCores.length; i++) {
          const candidate = rawCores[i]
          if (!candidate) continue
          let touches = false
          for (let k = 0; k < coreCount * 4; k += 4) {
            const limit = candidate[2] + flatCores[k + 2]! - 2
            if (limit <= 0) continue
            const dx = candidate[0] - flatCores[k]!,
              dy = candidate[1] - flatCores[k + 1]!
            if (dx * dx + dy * dy < limit * limit) {
              touches = true
              break
            }
          }
          if (touches) {
            const offset = coreCount * 4
            flatCores[offset] = candidate[0]
            flatCores[offset + 1] = candidate[1]
            flatCores[offset + 2] = candidate[2]
            flatCores[offset + 3] = candidate[3]
            coreCount++
            rawCores[i] = null
            expanded = true
          }
        }
      }
      fillCloudCircles({
        bounds: { x0, x1, y0, y1 },
        sampleCi: ciOf,
        layers: SKY_CLOUD_LAYERS,
        seedOffset: cloud.seed,
        coreCircles: flatCores,
        coreCount,
        rowXBounds,
        out: cloud.circles,
      })
      cloud.hw = Math.max(-x0, x1) + 20
      cloud.builtSize = cloudSize
    }

    const makeSkyCloud = (
      x: number,
      y = 80 + Math.random() * (H - 120),
      cloudSize = curSkyCloudSize ?? P.skyCloudSize,
    ) => {
      const rnd = Math.random
      // 1) 归一化的云团轮廓：底下一排大圆（中间大、两边小），上面再堆几个 → 底宽上窄的一团
      const n = 3 + Math.floor(rnd() * 3),
        w = 1.0 + n * 0.5
      const body: CloudBody[] = []
      for (let i = 0; i < n; i++) {
        const t = n === 1 ? 0 : i / (n - 1) - 0.5,
          r = 0.6 - Math.abs(t) * 0.45 + rnd() * 0.12
        body.push([t * w, -r * 0.55, r])
      }
      for (let i = 0; i < n - 1; i++) {
        const t = n === 2 ? 0 : i / (n - 2) - 0.5,
          r = 0.55 + rnd() * 0.25
        body.push([t * w * 0.6 + (rnd() - 0.5) * 0.4, -(0.5 + rnd() * 0.35), r])
      }
      if (rnd() < 0.6) body.push([(rnd() - 0.5) * w * 0.3, -1.05, 0.4 + rnd() * 0.15])
      body.sort((a, b) => b[2] - a[2])
      const cloud: SkyCloud = {
        x,
        y,
        body,
        seed: nextSkyCloudSeed++ * 97,
        circles: [],
        v: 0.7 + rnd() * 0.6,
        grow: 0,
        hw: 0,
        builtSize: 0,
      }
      rebuildSkyCloud(cloud, cloudSize)
      return cloud
    }

    let firstClouds = true
    const stepSkyClouds = (dt: number) => {
      flowT += dt * P.flow // 云自己的时钟：流动速度越快，鼓包呼吸得也越快
      // 与导航云团保持一致的 easeInOutQuad + MORPH_MS 平滑过渡，每帧逐团重算使小团块自然由小变大/由大缩没。
      if (curSkyCloudSize === null) {
        curSkyCloudSize = P.skyCloudSize
        skySizeFrom = P.skyCloudSize
        skySizeTo = P.skyCloudSize
      } else if (skySizeTo !== P.skyCloudSize) {
        skySizeFrom = curSkyCloudSize
        skySizeTo = P.skyCloudSize
        skySizeT0 = sceneNow
      }
      if (curSkyCloudSize !== skySizeTo) {
        const mix = easeInOutQuad((sceneNow - skySizeT0) / MORPH_MS)
        curSkyCloudSize = mix >= 1 ? skySizeTo : skySizeFrom + (skySizeTo - skySizeFrom) * mix
      }
      const want = Math.round(P.cover * 10)
      // 数量变少：多出来的慢慢缩小消失；变多：直接在画面里淡入（找一块别的小云不太挤的地方）
      let alive = 0
      for (const cloud of skyClouds) {
        if (cloud.dying) continue
        if (alive++ >= want) cloud.dying = true
      }
      for (let n = alive; n < want; n++) {
        let best = null,
          bestD = -1
        for (let k = 0; k < 20; k++) {
          const c = { x: Math.random() * W, y: 80 + Math.random() * (H - 120) }
          const dmin = Math.min(
            1e9,
            ...skyClouds.map((o) => Math.hypot((o.x - c.x) / 1.6, o.y - c.y)),
          )
          if (dmin > bestD) {
            bestD = dmin
            best = c
          }
        }
        if (best) {
          const cloud = makeSkyCloud(best.x, best.y, curSkyCloudSize)
          if (firstClouds && disableEntrance) cloud.grow = 1
          skyClouds.push(cloud)
        }
      }
      firstClouds = false
      for (let i = skyClouds.length - 1; i >= 0; i--) {
        const c = skyClouds[i]!
        c.x += P.flow * 10 * c.v * dt // 流动速度 ×1 时约 10px/秒
        c.grow = c.dying ? c.grow - dt * 0.5 : Math.min(1, c.grow + dt * 0.5)
        if (c.grow <= 0) {
          skyClouds.splice(i, 1)
          continue
        }
        // 飘出画面：从上风那边画面外重新飘进来
        if (c.x - c.hw > W + 50) {
          const n = makeSkyCloud(0, undefined, curSkyCloudSize)
          n.x = -n.hw - 50
          n.grow = 1
          skyClouds[i] = n
          continue
        }
        if (c.builtSize !== curSkyCloudSize) rebuildSkyCloud(c, curSkyCloudSize)
      }
    }

    let massList: { circles: number[]; W: number; H: number } | null = null

    const buildMassCircles = () => {
      if (!FB || (curMix >= 1 && (!P.showNavigationCloud || !regions.length))) return []
      // 图标周围的云团：与天上小云共用固定格子排布逻辑；圆的基础大小只看离云边的距离，
      // 呼吸动画每帧在 uploadCircles 叠加，尺寸变化时自然增减内部小团块数量。
      return fillCloudCircles({
        bounds: { x0: -2 * CLOUD_R, x1: W + 2 * CLOUD_R, y0: -2 * CLOUD_R, y1: H + 2 * CLOUD_R },
        sampleCi: (x, y) => curS(x, y) - P.edge,
        layers: MASS_CLOUD_LAYERS,
        coreInset: 0.6 * CLOUD_R,
      })
    }

    // 云里的圆在动：每个圆绕着原来的位置慢慢转一个小圈（约 6~15px，大圆动得多一点，一圈 20~30 秒）。
    // 相邻的圆大致朝同一个方向走（整团云在轻轻翻动），每个圆再带一点自己的小动作。只动位置、不动大小
    const wobX = (x: number, y: number, r: number, ph: number) =>
      (4.5 + 0.12 * r) *
      (0.85 * Math.sin(flowT * 0.24 + x * 0.011 + y * 0.004) +
        0.3 * Math.sin(flowT * 0.3 + ph * 6.283))

    const wobY = (x: number, y: number, r: number, ph: number) =>
      (4.5 + 0.12 * r) *
      (0.65 * Math.sin(flowT * 0.2 + y * 0.013 - x * 0.006 + 1.7) +
        0.25 * Math.cos(flowT * 0.28 + ph * 6.283))

    const uploadCircles = () => {
      // 图标周围云团的圆：只在云场变化（图标挪动、尺寸改变）时重算；缓慢的呼吸每帧在下面叠加
      const morphing = curMix < 1 || !massList || massList.W !== W || massList.H !== H
      if (morphing) massList = { circles: buildMassCircles(), W, H }
      const list = circleList
      list.length = 0
      const appendWobbledCircles = (
        source: readonly number[],
        offsetX: number,
        offsetY: number,
        grow: number,
      ) => {
        for (let i = 0; i < source.length; i += 4) {
          const x = source[i]!,
            y = source[i + 1]!,
            r = source[i + 2]!,
            ph = source[i + 3]!
          const rb = r * grow * (1 + 0.04 * Math.sin(flowT * (0.09 + 0.035 * ph) + ph * 6.283))
          if (rb > 0.5)
            list.push(offsetX + x + wobX(x, y, r, ph), offsetY + y + wobY(x, y, r, ph), rb, ph)
        }
      }
      appendWobbledCircles(massList!.circles, 0, 0, 1)
      // 天上的小云：按云自己的局部坐标摆动，尺寸变化通过增减固定粒度的内部小团块实现
      for (const c of skyClouds)
        appendWobbledCircles(c.circles, c.x, c.y, c.grow * c.grow * (3 - 2 * c.grow))
      if (!list.length) {
        if (circTex) {
          gl.deleteTexture(circTex)
          circTex = null
          circBuf = new Float32Array(0)
          circleCounts = new Uint8Array(0)
          cloudBounds = null
          cgW = cgH = 0
        }
        return
      }
      cellSize = CELL_G
      let gw = Math.ceil(W / cellSize) + 7,
        gh = Math.ceil(H / cellSize) + 7
      while (gw * gh > maxCellsPerRow * maxTextureSize) {
        cellSize *= 2
        gw = Math.ceil(W / cellSize) + 7
        gh = Math.ceil(H / cellSize) + 7
      }
      gl.activeTexture(gl.TEXTURE3)
      const allocate = !circTex || gw !== cgW || gh !== cgH
      if (allocate) {
        cgW = gw
        cgH = gh
        cloudStride = Math.min(gw, maxCellsPerRow)
        const rows = Math.ceil((gw * gh) / cloudStride)
        if (circTex) gl.deleteTexture(circTex)
        circTex = gl.createTexture()
        if (!circTex) throw new Error('Could not create cloud texture')
        gl.bindTexture(gl.TEXTURE_2D, circTex)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
        circBuf = new Float32Array(cloudStride * CIRC_K * rows * 4)
        circleCounts = new Uint8Array(gw * gh)
        cloudBounds = null
      }
      // 分到格子里（圆盖到的每个格子都放一份；一个格子放不下就留大的）
      const previous = cloudBounds
      const stride = cloudStride * CIRC_K
      if (previous) {
        for (let row = previous.top; row < previous.bottom; row++)
          circBuf.fill(0, (row * stride + previous.left) * 4, (row * stride + previous.right) * 4)
      }
      let left = stride,
        right = 0,
        top = Infinity,
        bottom = 0
      const cnt = circleCounts
      cnt.fill(0)
      const order = circleOrder
      order.length = 0
      for (let i = 0; i < list.length; i += 4) order.push(i)
      order.sort((a, b) => list[b + 2]! - list[a + 2]!)
      for (const i of order) {
        const x = list[i]!,
          y = list[i + 1]!,
          r = list[i + 2]! + 6
        const x0 = Math.max(0, Math.floor((x - r) / cellSize) + 4),
          x1 = Math.min(gw - 1, Math.floor((x + r) / cellSize) + 4)
        const y0 = Math.max(0, Math.floor((y - r) / cellSize) + 4),
          y1 = Math.min(gh - 1, Math.floor((y + r) / cellSize) + 4)
        for (let gy = y0; gy <= y1; gy++)
          for (let gx = x0; gx <= x1; gx++) {
            const ci = gy * gw + gx
            const nx = Math.max((gx - 4) * cellSize, Math.min(x, (gx - 3) * cellSize)),
              ny = Math.max((gy - 4) * cellSize, Math.min(y, (gy - 3) * cellSize))
            if ((nx - x) * (nx - x) + (ny - y) * (ny - y) > r * r) continue // 圆碰不到这个格子
            if (cnt[ci]! >= CIRC_K) continue
            const texel = ci * CIRC_K + cnt[ci]!++
            const column = texel % stride,
              row = Math.floor(texel / stride)
            left = Math.min(left, column)
            right = Math.max(right, column + 1)
            top = Math.min(top, row)
            bottom = Math.max(bottom, row + 1)
            const o = texel * 4
            circBuf[o] = x
            circBuf[o + 1] = y
            circBuf[o + 2] = list[i + 2]!
            circBuf[o + 3] = list[i + 3]!
          }
      }
      cloudBounds = right > left ? { left, right, top, bottom } : null
      if (allocate) {
        // Initialize every texel once to avoid the driver's lazy clear on the first partial upload.
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA32F,
          stride,
          circBuf.length / (stride * 4),
          0,
          gl.RGBA,
          gl.FLOAT,
          circBuf,
        )
        return
      }
      if (previous) {
        left = Math.min(left, previous.left)
        right = Math.max(right, previous.right)
        top = Math.min(top, previous.top)
        bottom = Math.max(bottom, previous.bottom)
      }
      if (right <= left) return
      gl.bindTexture(gl.TEXTURE_2D, circTex)
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, stride)
      gl.texSubImage2D(
        gl.TEXTURE_2D,
        0,
        left,
        top,
        right - left,
        bottom - top,
        gl.RGBA,
        gl.FLOAT,
        circBuf,
        (top * stride + left) * 4,
      )
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0)
    }

    // 人物和投影使用局部纹理，合成到云层之下。
    const characters = scene.characters?.createCharacters({
      gl,
      cv,
      resolution,
      program,
      assets: scene.characters.assets,
      pendingImages,
      isDisposed: () => disposed,
      getScene: () => ({ width: W, height: H, seed, regions, options: P }),
    })

    const cloudClearance = (x: number, y: number) => {
      let distance = FA && FB ? curS(x, y) - P.edge + 57 : 1000
      const gx = Math.floor(x / cellSize) + 4,
        gy = Math.floor(y / cellSize) + 4
      if (gx < 0 || gy < 0 || gx >= cgW || gy >= cgH) return distance
      const start = (gy * cgW + gx) * CIRC_K * 4
      for (let i = 0; i < CIRC_K; i++) {
        const offset = start + i * 4,
          radius = circBuf[offset + 2]!
        if (radius <= 0) break
        distance = Math.min(
          distance,
          Math.hypot(x - circBuf[offset]!, y - circBuf[offset + 1]!) - radius,
        )
      }
      return distance
    }
    const drawScene = (now: number, dt: number) => {
      // 隐藏人物时只保留路线状态，小猫仍能独立显示并避开人物再次出现的路线。
      const character =
        P.showCharacter || P.showCat
          ? characters?.prepareCharacter(now, P.showCharacter === 1, kiteParallax)
          : null
      const actor = P.showCharacter === 1 && character?.rect ? character : null
      const cats = P.showCat === 1 ? (characters?.prepareCat(character ?? null, now) ?? []) : []
      // 小猫的局部绘制共享本帧云数据，不额外重算、上传云团。
      uploadCircles()
      const t = now / 1000
      oceanCounts[0] = P.sailboats
      oceanCounts[1] = P.yachts
      oceanCounts[2] = P.whales
      oceanCounts[3] = P.birds
      const subjects =
        oceanMotion?.step(t, dt, W, H, oceanCounts, cloudClearance) ?? emptyOceanSubjects
      const wakeTexture = oceanWake?.draw(subjects, t, W, H)
      let actorCount = 0
      if (oceanActors) {
        const actors = oceanActors.reserve((subjects.length + ripples.length) * 2)
        for (const kind of oceanDrawOrder) {
          for (const subject of subjects) {
            if (subject.kind !== kind) continue
            const offset = actorCount++ * 8
            const { whale } = subject
            actors[offset] = subject.x
            actors[offset + 1] = subject.y
            actors[offset + 2] = whale?.bodyHeading ?? subject.heading
            actors[offset + 3] = subject.kind
            actors[offset + 4] = whale?.headSlope ?? subject.boom
            if (whale) {
              actors[offset + 5] = whale.tailSlope
              actors[offset + 6] = whale.tailPitch
            }
          }
        }
        for (let i = ripples.length - 1; i >= 0; i--) {
          const ripple = ripples[i]!
          const age = t - ripple.start
          if (age >= 4) ripples.splice(i, 1)
          else {
            const offset = actorCount++ * 8
            actors[offset] = ripple.x
            actors[offset + 1] = ripple.y
            actors[offset + 2] = 0
            actors[offset + 3] = 4
            actors[offset + 4] = age
          }
        }
        if (actorCount) oceanActors.upload(actorCount * 2)
      }
      const trail = ocean && waterTrail && oceanTrail ? waterTrail.pack(t, oceanTrail, true) : null
      const configurePass = (renderer: MeadowProgram) => {
        const { program: p, uniforms: U } = renderer
        gl.useProgram(p)
        gl.viewport(0, 0, cv.width, cv.height)
        gl.activeTexture(gl.TEXTURE9)
        gl.bindTexture(gl.TEXTURE_2D, groundTexture)
        gl.uniform1i(U.uMeadowGround!, 9)
        gl.activeTexture(gl.TEXTURE1)
        gl.bindTexture(gl.TEXTURE_2D, ftex[fromI]!)
        gl.activeTexture(gl.TEXTURE2)
        gl.bindTexture(gl.TEXTURE_2D, ftex[toI]!)
        gl.uniform1i(U.uFA!, 1)
        gl.uniform1i(U.uFB!, 2)
        gl.uniform2f(U.uRes!, cv.width / resolution.scale, cv.height / resolution.scale) // 和画布的实际像素对齐（innerWidth、innerHeight 是取整过的）
        gl.uniform2f(U.uGrid!, Gw, Gh)
        gl.uniform2f(U.uParallax!, px, py)
        gl.uniform1f(U.uScale!, resolution.scale)
        gl.uniform1f(U.uStep!, STEP)
        gl.uniform1f(U.uMix!, curMix)
        gl.activeTexture(gl.TEXTURE3)
        gl.bindTexture(gl.TEXTURE_2D, circTex ?? emptyCloudTexture)
        gl.uniform1i(U.uCirc!, 3)
        gl.uniform2f(U.uCGrid!, cgW, cgH)
        gl.uniform1i(U.uCloudStride!, cloudStride)
        gl.uniform1f(U.uCellG!, cellSize)
        gl.uniform1f(U.uEdge!, P.edge)
        gl.uniform1f(U.uNight!, P.night)
        if (ocean) {
          gl.activeTexture(gl.TEXTURE0)
          gl.bindTexture(gl.TEXTURE_2D, noiseTex)
          gl.uniform1i(U.uNoise!, 0)
          gl.uniform1f(U.uSeed!, (seed % 997) * 0.37)
          gl.uniform1f(U.uOceanTime!, now / 1000)
          gl.uniform1f(U.uOceanGlints!, P.waterCaustics ? 1 : 0)
          gl.uniform1f(U.uGlintPatchScale!, P.glintPatchScale)
          gl.activeTexture(gl.TEXTURE4)
          gl.bindTexture(gl.TEXTURE_2D, wakeTexture ?? null)
          gl.uniform1i(U.uOceanWake!, 4)
          gl.uniform2f(U.uOceanWakeSize!, W, H)
          if (renderer === oceanPR) {
            gl.activeTexture(gl.TEXTURE6)
            gl.bindTexture(gl.TEXTURE_2D, whaleTexture)
            gl.uniform1i(U.uOceanWhale!, 6)
            oceanActors?.bind()
            gl.uniform1i(U.uOceanActors!, 10)
            gl.uniform1i(U.uOceanCount!, actorCount)
            oceanTrail?.bind()
            gl.uniform1i(U.uOceanTrail!, 11)
            gl.uniform1i(U.uOceanTrailN!, trail?.count ?? 0)
            gl.uniform4f(
              U.uOceanTrailBounds!,
              trail ? trail.bounds[0] : 0,
              trail ? trail.bounds[1] : 0,
              trail ? trail.bounds[2] : 0,
              trail ? trail.bounds[3] : 0,
            )
          }
        }
        if (actor?.rect) {
          gl.activeTexture(gl.TEXTURE5)
          gl.bindTexture(gl.TEXTURE_2D, actor.actor ?? null)
          gl.uniform1i(U.uActor!, 5)
          gl.activeTexture(gl.TEXTURE6)
          gl.bindTexture(gl.TEXTURE_2D, actor.shadow ?? null)
          gl.uniform1i(U.uActorShadow!, 6)
          gl.uniform4f(U.uActorRect!, ...actor.rect)
        }
      }
      configurePass(actor ? meadowPass(true, false) : PR)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      const groundOffX = px * groundDepth,
        groundOffY = py * groundDepth
      if (ocean && (actorCount || (trail?.count ?? 0) > 0)) {
        oceanPR ??= program(
          source.replace('#version 300 es', '#version 300 es\n#define OCEAN_DETAIL'),
        )
        configurePass(oceanPR)
        gl.enable(gl.SCISSOR_TEST)
        try {
          const paint = (x: number, y: number, radius: number) => {
            if (setSceneScissor(gl, resolution.scale, x - radius, y - radius, x + radius, y + radius))
              gl.drawArrays(gl.TRIANGLES, 0, 3)
          }
          for (const subject of subjects) {
            // Include the displaced gull shadow and the rotated boat hull, rig and shadow.
            if (subject.kind === 3) {
              paint(subject.x + px * birdDepth, subject.y + py * birdDepth, 22)
              paint(subject.x + 34 + groundOffX, subject.y + 55 + groundOffY, 22)
            } else if (subject.kind === 2) {
              paint(subject.x + px * whaleDepth, subject.y + py * whaleDepth, 220)
            } else {
              paint(subject.x + groundOffX, subject.y + groundOffY, 46)
            }
          }
          for (const ripple of ripples)
            paint(ripple.x + groundOffX, ripple.y + groundOffY, (t - ripple.start) * 40 + 4)
          for (const rect of trail?.scissorRects ?? []) {
            if (
              setSceneScissor(
                gl,
                resolution.scale,
                rect.left + groundOffX,
                rect.top + groundOffY,
                rect.right + groundOffX,
                rect.bottom + groundOffY,
              )
            )
              gl.drawArrays(gl.TRIANGLES, 0, 3)
          }
        } finally {
          gl.disable(gl.SCISSOR_TEST)
        }
      }
      if (cats.length) {
        const catPass = meadowPass(Boolean(actor), true)
        configurePass(catPass)
        const { uniforms: U } = catPass
        gl.activeTexture(gl.TEXTURE8)
        gl.uniform1i(U.uCat!, 8)
        gl.enable(gl.SCISSOR_TEST)
        try {
          for (const cat of cats) {
            const [x, y, w, h] = cat.bounds
            if (
              !setSceneScissor(
                gl,
                resolution.scale,
                x + groundOffX,
                y + groundOffY,
                x + w + groundOffX,
                y + h + groundOffY,
              )
            )
              continue
            gl.bindTexture(gl.TEXTURE_2D, cat.texture)
            gl.uniform4f(U.uCatRect!, ...cat.rect)
            gl.uniform2f(U.uCatShadow!, ...cat.shadow)
            gl.uniform1f(U.uCatTail!, cat.tail)
            gl.uniform1f(U.uCatMirror!, cat.mirror ? 1 : 0)
            gl.drawArrays(gl.TRIANGLES, 0, 3)
          }
        } finally {
          gl.disable(gl.SCISSOR_TEST)
        }
      }
    }

    const resizeViewport = (trim = false) => {
      const {
        width: pixelWidth,
        height: pixelHeight,
        scale,
      } = canvasViewportSize(
        cv,
        Math.min(window.devicePixelRatio || 1, P.quality),
        resolution.scale,
        trim,
        maxTextureSize,
      )
      if (
        initialized &&
        resolution.scale === scale &&
        cv.width === pixelWidth &&
        cv.height === pixelHeight
      )
        return false
      resolution.scale = scale
      gl.activeTexture(gl.TEXTURE9)
      gl.bindTexture(gl.TEXTURE_2D, groundTexture)
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA8,
        pixelWidth,
        pixelHeight,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        null,
      )
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      gl.bindFramebuffer(gl.FRAMEBUFFER, groundFramebuffer)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, groundTexture, 0)
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        throw new Error('Could not create meadow framebuffer')
      gl.viewport(0, 0, pixelWidth, pixelHeight)
      gl.useProgram(groundPR.program)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, noiseTex)
      gl.uniform1i(groundPR.uniforms.uNoise!, 0)
      gl.uniform2f(groundPR.uniforms.uRes!, pixelWidth / scale, pixelHeight / scale)
      gl.uniform1f(groundPR.uniforms.uScale!, scale)
      gl.uniform1f(groundPR.uniforms.uSeed!, (seed % 997) * 0.37)
      gl.uniform1f(groundPR.uniforms.uNight!, P.night)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      // 保留旧画面直到新缓存准备好；修改画布尺寸后由调用方同一任务内立即重绘。
      if (cv.width !== pixelWidth) cv.width = pixelWidth
      if (cv.height !== pixelHeight) cv.height = pixelHeight
      setCanvasViewportStyle(cv, scale)
      initialized = true
      return true
    }

    const resize = (bounds: MeadowBounds | null) => {
      resizeViewport(true)
      const { width, height } = getCanvasHostSize(cv)
      if (FA && FB && W === width && H === height) return
      const oldGw = Gw,
        oldGh = Gh,
        oldFrom = FA,
        oldTo = FB,
        oldMix = curMix
      W = width
      H = height
      lastBounds = bounds
      regions = bounds ? [{ x: bounds.left, y: bounds.top, w: bounds.width, h: bounds.height }] : []
      ;({ cols: Gw, rows: Gh } = fieldGridSize(W, H, STEP))
      terrain.resize(Gw, Gh)
      fieldTextures.resize(Gw, Gh)
      if (oldFrom && oldTo) {
        FA = {
          s: snapshotResizedField(oldFrom.s, oldTo.s, oldMix, oldGw, oldGh, Gw, Gh, P.sigma, STEP),
        }
        FB = computeField(regionRects())
        fromI = 0
        toI = 1
        uploadField(fromI, FA)
        uploadField(toI, FB)
        morphT0 = sceneNow
        morphDur = MORPH_MS
        curMix = 0
      } else commit(true)
      massList = null
    }

    const draw = (
      time: number,
      bounds: MeadowBounds | null,
      options: MeadowOptions,
      avoidCenter: boolean,
      parallax: ParallaxOffset = ZERO_PARALLAX,
    ) => {
      sceneNow = time * 1000
      px = parallax.x * DYNAMIC_PARALLAX_STRENGTH
      py = parallax.y * DYNAMIC_PARALLAX_STRENGTH
      kiteParallax[0] = -parallax.x * MEADOW_KITE_LOCAL_SHIFT
      kiteParallax[1] = -parallax.y * MEADOW_KITE_LOCAL_SHIFT
      const nextNight = options.night ? 1 : 0
      if (P.night !== nextNight && initialized) {
        P.night = nextNight
        initialized = false
        resizeViewport()
      } else P.night = nextNight
      const changed =
        bounds?.left !== lastBounds?.left ||
        bounds?.top !== lastBounds?.top ||
        bounds?.width !== lastBounds?.width ||
        bounds?.height !== lastBounds?.height
      const sizeChanged =
        P.sigma !== options.navigationCloudSize ||
        P.showNavigationCloud !== (options.showNavigationCloud ? 1 : 0)
      P.showNavigationCloud = options.showNavigationCloud ? 1 : 0
      P.sigma = options.navigationCloudSize
      P.skyCloudSize = options.cloudSize
      P.cover = options.cloudCover
      P.flow = options.flow
      const characterOption = options.character ?? MeadowCharacter.None
      const activeCharacter: MeadowCharacterKind | null =
        !ocean && !options.night && characterOption !== MeadowCharacter.None
          ? characterOption === MeadowCharacter.Random
            ? randomCharacter
            : characterOption
          : null
      P.showCharacter = activeCharacter ? 1 : 0
      P.showCat = !ocean && options.showCat ? 1 : 0
      if (characters) {
        if (activeCharacter) characters.setCharacter(activeCharacter)
        characters.setCatCount(options.catCount ?? 2)
      }
      if (ocean) {
        P.sailboats = options.night ? 0 : (options.sailboats ?? 1)
        P.yachts = options.night ? 0 : (options.yachts ?? 1)
        P.whales = options.whales ?? 1
        P.birds = options.birds ?? 3
        P.waterCaustics = options.waterCaustics ?? true
        P.glintPatchScale = Math.sqrt((options.glintDensity ?? 100) / 100)
      }
      P.avoidCenter = avoidCenter
      if (changed || sizeChanged) {
        lastBounds = bounds
        regions = bounds
          ? [{ x: bounds.left, y: bounds.top, w: bounds.width, h: bounds.height }]
          : []
        commit(!FB)
        massList = null
      }
      const dt =
        lastSceneNow === null
          ? 0.03
          : Math.min(Math.max((sceneNow - lastSceneNow) / 1000, 0), MAX_FRAME_DELTA_SECONDS)
      lastSceneNow = sceneNow
      curMix = easeInOutQuad((sceneNow - morphT0) / morphDur)
      stepSkyClouds(dt)
      drawScene(sceneNow, dt)
      if (
        !entranceDone &&
        curMix >= 1 &&
        !firstClouds &&
        skyClouds.every((cloud) => cloud.dying || cloud.grow >= 1)
      ) {
        entranceDone = true
      }
    }
    const isOceanWater = (x: number, y: number) =>
      Boolean(
        ocean &&
        x >= 0 &&
        y >= 0 &&
        x < W &&
        y < H &&
        cloudClearance(
          x + px * (groundDepth - CLOUD_DEPTH),
          y + py * (groundDepth - CLOUD_DEPTH),
        ) >= 0,
      )
    const noiseTex = createNoiseTexture(gl, makeNoiseImage())
    return {
      // Context loss can invalidate a lazy shader before the canvas dispatches its loss event.
      isContextLost: () => gl.isContextLost(),
      isEntranceDone: () => entranceDone,
      resize,
      resizeViewport,
      draw,
      moveCharacter(x: number, y: number) {
        characters?.moveCharacter(x - px * groundDepth, y - py * groundDepth)
      },
      ripple(x: number, y: number) {
        const wx = x - px * groundDepth,
          wy = y - py * groundDepth
        if (!isOceanWater(wx, wy)) return
        if (ripples.length === 6) ripples.shift()
        ripples.push({ x: wx, y: wy, start: sceneNow / 1000 })
      },
      startWaveTrail(x: number, y: number) {
        waterTrail?.start(x - px * groundDepth, y - py * groundDepth, sceneNow / 1000, isOceanWater)
      },
      moveWaveTrail(x: number, y: number) {
        waterTrail?.move(x - px * groundDepth, y - py * groundDepth, sceneNow / 1000, isOceanWater)
      },
      endWaveTrail() {
        waterTrail?.end()
      },
      dispose(contextLost = false) {
        disposed = true
        cancelPendingImages(pendingImages)
        if (!contextLost) gl.getExtension('WEBGL_lose_context')?.loseContext()
      },
    }
  } catch (error) {
    disposed = true
    cancelPendingImages(pendingImages)
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    throw error
  }
}
