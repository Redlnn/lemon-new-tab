// Shared bird silhouette and shading for the beach and ocean.
export const beachGullShader = `vec3 gullSD(vec2 q, float span) {
  float body = (length((q - vec2(0.8, 0.0)) / vec2(6.2, 1.9)) - 1.0) * 1.9;
  float tail = max(abs(q.y) - 1.4 - (-q.x - 4.0) * 0.25, max(-q.x - 8.5, q.x + 4.0));
  float y = abs(q.y), reach = 15.0 * span;
  float u = clamp((y - 1.0) / reach, 0.0, 1.0);
  float lead = 1.0 + 1.3 * sin(u * 3.14159) - 4.0 * u * u;
  float chord = mix(4.4, 1.3, u);
  float wing = max(max(q.x - lead, lead - chord - q.x), y - reach - 1.0);
  return vec3(min(body, tail), wing, u);
}
vec3 applyGullShadow(vec3 col, vec3 g) {
  return mix(col, col * mix(vec3(0.70, 0.74, 0.84), vec3(0.38, 0.48, 0.65), uNight), ss(1.8, -1.8, min(g.x, g.y)) * 0.28);
}
vec3 applyGullBody(vec3 col, vec3 g) {
  vec3 wingC = mix(
    mix(vec3(0.80, 0.84, 0.88), vec3(0.20, 0.22, 0.26), ss(0.72, 0.8, g.z)),
    mix(vec3(0.35, 0.43, 0.56), vec3(0.12, 0.17, 0.27), ss(0.72, 0.8, g.z)),
    uNight
  );
  col = mix(col, wingC, ss(0.6, -0.6, g.y));
  return mix(col, mix(vec3(0.99, 0.99, 0.98), vec3(0.58, 0.67, 0.80), uNight), ss(0.6, -0.6, g.x));
}`
