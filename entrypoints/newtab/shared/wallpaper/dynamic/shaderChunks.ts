// Shared GLSL helpers across beach, meadow, and ocean dynamic wallpapers.
export const glslFieldSampling = `
float fieldS(sampler2D t, vec2 p) {
  vec2 edge = clamp(p, vec2(0.0), (uGrid - 1.0) * uStep);
  return texture(t, (edge / uStep + 0.5) / uGrid).r + length(p - edge);
}
float visibleFieldS(vec2 p) {
  if (uMix == 0.0) return fieldS(uFA, p);
  if (uMix == 1.0) return fieldS(uFB, p);
  return mix(fieldS(uFA, p), fieldS(uFB, p), uMix);
}`

export const glslCommonHelpers = `
float hash2(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float ss(float a, float b, float x) {
  float t = clamp((x - a) / (b - a), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}
vec4 N(vec2 p, float scale) { return texture(uNoise, p / scale + uSeed * 0.013); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
float segD(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}`

export const glslDoubleRingRipple = `
float doubleRingRipple(float dist, float age) {
  float rad = age * 40.0;
  return max(
    (1.0 - ss(0.8, 2.0, abs(dist - rad))) * exp(-age * 1.4),
    (1.0 - ss(0.6, 1.6, abs(dist - rad * 0.6))) * exp(-age * 1.8) * 0.6
  );
}`
