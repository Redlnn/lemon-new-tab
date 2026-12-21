import { beachGullShader } from '../dynamic/gullShader'
import { glslDoubleRingRipple } from '../dynamic/shaderChunks'
import { glslWaterTrailWave } from '../dynamic/waterTrail'

export const OCEAN_PARALLAX = {
  whale: 1.15,
  sea: 0.9,
  bird: 0.55,
} as const

// Small, scissored detail passes all composite the same scene, so overlapping
// subjects keep their correct order instead of erasing each other.
export const oceanShader = `
#ifdef OCEAN
uniform float uOceanTime, uOceanGlints, uGlintPatchScale;
uniform sampler2D uOceanWake;
uniform vec2 uOceanWakeSize;
float oceanGlint(vec2 p) {
  if (uOceanGlints < .5) return 0.;
  vec2 drift = uOceanTime * vec2(2.4, .8);
  vec2 surface = (p + drift) * uGlintPatchScale;
  float light = .65 * N(surface, 740.).g + .35 * N(surface + 170., 325.).r;
  float coverage = smoothstep(.515, .72, light);
  if (coverage <= 0.) return 0.;

  float glint = 0.;
  for (int layer = 0; layer < 2; layer++) {
    float offset = float(layer) * 31.7;
    vec2 size = layer == 0 ? vec2(25., 10.) : vec2(35., 14.);
    vec2 q = rot(layer == 0 ? -.18 : .11) * (p + drift * .5) / size + offset;
    vec2 seed = floor(q) + offset + uSeed * .1;
    if (hash2(seed) > .38) continue;
    vec2 center = .25 + .5 * vec2(hash2(seed + 1.3), hash2(seed + 2.9));
    vec2 local = (fract(q) - center) * size;
    float phase = uOceanTime * (2.2 + 1.5 * hash2(seed + 8.1)) + 6.28 * hash2(seed + 5.7);
    local.y += .22 * sin(local.x * .38 + phase);
    float halfLength = .9 + 2.3 * hash2(seed + 3.3);
    float halfWidth = .24 + .23 * hash2(seed + 4.1);
    float aa = .5 / uScale;
    float specular = (1. - smoothstep(halfLength - aa, halfLength + aa, abs(local.x)))
      * (1. - smoothstep(max(0., halfWidth - aa), halfWidth + aa, abs(local.y)));
    glint = max(glint, specular * smoothstep(.05, .96, sin(phase)));
  }
  return coverage * glint * mix(.78, .58, uNight);
}
#ifdef OCEAN_DETAIL
uniform highp sampler2D uOceanActors; // two texels per actor: pose and extra data
uniform int uOceanCount;
uniform highp sampler2D uOceanTrail;
uniform int uOceanTrailN;
uniform vec4 uOceanTrailBounds;
uniform sampler2D uOceanWhale;
float oceanEllipse(vec2 p, vec2 r) { return (length(p / r) - 1.) * min(r.x, r.y); }
float oceanBox(vec2 p, vec2 halfSize, float r) {
  vec2 d = abs(p) - halfSize + r;
  return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - r;
}
float oceanTriangle(vec2 p, vec2 a, vec2 b, vec2 c) {
  vec2 ab = b-a, bc = c-b, ca = a-c;
  float area = ab.x * (c.y-a.y) - ab.y * (c.x-a.x);
  float dist = min(segD(p,a,b), min(segD(p,b,c), segD(p,c,a)));
  if (abs(area) < .01) return dist;
  float s = sign(area);
  bool inside = s*(ab.x*(p.y-a.y)-ab.y*(p.x-a.x)) >= 0. &&
    s*(bc.x*(p.y-b.y)-bc.y*(p.x-b.x)) >= 0. &&
    s*(ca.x*(p.y-c.y)-ca.y*(p.x-c.x)) >= 0.;
  return inside ? -dist : dist;
}
float oceanHull(vec2 q, float length, float width) {
  float front = clamp((q.x + length * .1) / (length * 1.1), 0., 1.);
  float halfWidth = width * (1. - pow(front, 1.45));
  return max(abs(q.y) - halfWidth, max(q.x - length, -q.x - length * .8));
}
${beachGullShader}
${glslDoubleRingRipple}
${glslWaterTrailWave}
vec3 oceanOne(vec3 col, vec2 p, vec2 pSea, vec4 actor, vec3 extra) {
  float kind = actor.w;
  if (kind > 2.5 && kind < 3.5) {
    vec2 dShadow = pSea - actor.xy - vec2(34., 55.);
    if (dot(dShadow, dShadow) < 400.) {
      col = applyGullShadow(col, gullSD(rot(-actor.z) * dShadow, .8));
    }
    vec2 dBody = (p - uParallax * float(${OCEAN_PARALLAX.bird})) - actor.xy;
    if (dot(dBody, dBody) < 400.) {
      col = applyGullBody(col, gullSD(rot(-actor.z) * dBody, .68 + .32 * cos(uOceanTime * 4.)));
    }
    return col;
  }
  vec2 pLayer = kind > 1.5 && kind < 2.5 ? p - uParallax * float(${OCEAN_PARALLAX.whale}) : pSea;
  vec2 d = pLayer - actor.xy;
  if (kind < 4. && dot(d,d) > (kind > 1.5 && kind < 2.5 ? 48400. : 12000.)) return col;
  vec2 q = rot(-actor.z) * d;
  if (kind < 1.5) {
    float len = kind < .5 ? 25. : 30.;
    float width = kind < .5 ? 7. : 10.;
    float shadow = oceanHull(q - rot(-actor.z) * vec2(4., 8.), len, width);
    col = mix(col, col * vec3(.55,.65,.8), ss(3.,-2.,shadow) * .32);
    float hull = oceanHull(q, len, width);
    col = mix(col, vec3(.52,.62,.69), ss(1.,-.5,hull));
    col = mix(col, vec3(.97,.97,.93), ss(-.2,-1.6,hull));
    // Dark waterline, clean pale deck and small cockpit details.
    col = mix(col, vec3(.69,.77,.79), ss(-1.8,-2.4,hull) * (1. - ss(-2.6,-3.4,hull)));
    if (kind < .5) {
      float cockpit = oceanBox(q - vec2(-10.,0.), vec2(6.,3.), 1.5);
      col = mix(col, vec3(.48,.59,.62), ss(.5,-.5,cockpit));
      col = mix(col, vec3(.90,.91,.85), ss(-.5,-1.2,cockpit));
      // The boom responds gradually to wind; the upright mast projects towards the light.
      vec2 mast = vec2(1.,0.);
      vec2 mastTip = mast + rot(-actor.z) * vec2(-4.,-23.);
      vec2 boom = mast + rot(extra.x) * vec2(-18.,0.);
      float sail = oceanTriangle(q,mastTip,mast,boom);
      col = mix(col, vec3(.67,.73,.73), ss(.9,-.5,sail));
      col = mix(col, vec3(1.,.99,.94), ss(-.2,-1.1,sail));
      float fore = oceanTriangle(q,mastTip,vec2(22.,0.),mast);
      col = mix(col, vec3(.76,.82,.82), ss(.6,-.4,fore));
      col = mix(col, vec3(.99,.99,.96), ss(-.3,-1.1,fore));
      float spar = min(segD(q,mast,mastTip),segD(q,mast,boom));
      col = mix(col, vec3(.47,.54,.57), 1. - ss(.3,1.,spar));
    } else {
      float cockpit = oceanBox(q - vec2(-14.,0.), vec2(7.,6.), 2.);
      col = mix(col, vec3(.38,.55,.61), ss(.6,-.5,cockpit));
      col = mix(col, vec3(.89,.90,.84), ss(-1.,-2.,cockpit));
      float cabin = oceanBox(q - vec2(1.,0.), vec2(9.,6.), 2.);
      col = mix(col, vec3(.45,.65,.70), ss(.6,-.5,cabin));
      col = mix(col, vec3(.97,.97,.92), ss(-1.2,-2.2,cabin));
      float window = oceanBox(q - vec2(6.,0.), vec2(2.,4.5), 1.);
      col = mix(col, vec3(.25,.48,.58), ss(.5,-.5,window));
      float hatch = oceanBox(q - vec2(16.,0.), vec2(2.,2.), .8);
      col = mix(col, vec3(.75,.83,.82), ss(.4,-.5,hatch));
    }
  } else if (kind < 2.5) {
    // Integrate a smooth change in slope from the torso to the head and tail.
    // Project across that curve so the flukes rotate with the tail.
    float endSlope = q.x >= 0. ? extra.x : extra.y;
    float t = min(abs(q.x) / 150., 1.);
    float centerY = sign(q.x) * endSlope *
      (150. * t*t*t * (1. - .5*t) + max(abs(q.x) - 150., 0.));
    float slope = endSlope * t*t * (3. - 2.*t);
    vec2 tangent = normalize(vec2(1., slope));
    float across = q.y - centerY;
    q.x += across * tangent.x * tangent.y;
    q.y = across * tangent.x;
    // The vertical fluke stroke is foreshortened in the overhead view.
    float pitchWeight = ss(-60., -110., q.x);
    q.x = mix(q.x, -60. + (q.x + 60.) / extra.z, pitchWeight);
    float inside = step(-150., q.x) * step(q.x, 150.) * step(-50., q.y) * step(q.y, 50.);
    vec4 whale = texture(uOceanWhale, vec2(
      ((.5 - q.x / 300.) * 1086. - 60.) / 973.,
      ((.5 + q.y / 100.) * 362. - 2.) / 357.
    ));
    col = mix(col, vec3(.035,.14,.34), whale.a * inside * .32);
    col += whale.rgb * whale.a * inside * .045;
  } else {
    float ripple = doubleRingRipple(length(q), extra.x);
    col = mix(col,vec3(.92,.98,1.),ripple*.6);
  }
  return col;
}
vec3 oceanDetail(vec3 col, vec2 p, vec2 pSea) {
  if (
    uOceanTrailN > 0 &&
    pSea.x >= uOceanTrailBounds.x &&
    pSea.x <= uOceanTrailBounds.z &&
    pSea.y >= uOceanTrailBounds.y &&
    pSea.y <= uOceanTrailBounds.w
  ) {
    float wave = waterTrailWave(pSea, uOceanTrail, uOceanTrailN);
    col = mix(col, vec3(.92, .98, 1.), wave * .6);
  }
  for (int i = 0; i < uOceanCount; i++) {
    vec4 actor = texelFetch(uOceanActors, ivec2(i * 2, 0), 0);
    vec3 extra = texelFetch(uOceanActors, ivec2(i * 2 + 1, 0), 0).xyz;
    col = oceanOne(col, p, pSea, actor, extra);
  }
  return col;
}
#endif
#endif
`
