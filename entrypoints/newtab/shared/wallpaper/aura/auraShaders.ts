export const auraFragmentShader = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uRes;
uniform float uTime;
uniform float uNight;
uniform float uEntrance;

uniform vec3 uBaseLin;
uniform vec3 uOrbLin[4];
uniform vec4 uOrbPos[4];   // [cx, cy, radius, rotationAngle]
uniform vec4 uOrbShape[4]; // [stretch, morphPhaseA, morphPhaseB, activeWeight]

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

mat2 rot2(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

float evalOrbField(vec2 p, vec4 orb, vec4 shape) {
  if (shape.w <= 0.002) return 0.0;
  vec2 d = rot2(orb.w) * (p - orb.xy);
  float stretch = shape.x;
  d.x /= stretch;
  d.y *= sqrt(stretch);

  float theta = atan(d.y, d.x);
  float lobeMorph = 1.0 + 0.16 * sin(2.0 * theta + shape.y) + 0.10 * cos(3.0 * theta - shape.z);

  float r = length(d) / max(0.05, orb.z * lobeMorph);
  float r2 = r * r;
  float core = exp(-r2 * 2.10);
  float halo = exp(-r2 * 0.72) * 0.32;
  return clamp(core * 0.78 + halo, 0.0, 1.0) * smoothstep(2.15, 0.1, r) * shape.w;
}

void main() {
  vec2 screenUv = vec2(vUv.x, 1.0 - vUv.y);
  float aspect = uRes.x / max(uRes.y, 1.0);
  vec2 p = (screenUv - 0.5) * vec2(aspect, 1.0);

  vec2 pw = p + vec2(
    sin(p.y * 2.3 + uTime * 0.34) * 0.048 + cos(p.x * 1.5 - uTime * 0.21) * 0.022,
    cos(p.x * 2.0 - uTime * 0.29) * 0.048 + sin(p.y * 1.6 + uTime * 0.19) * 0.022
  );

  float w[4];
  float activeTotal = 0.0;
  for (int i = 0; i < 4; i++) {
    w[i] = evalOrbField(pw, uOrbPos[i], uOrbShape[i]);
    activeTotal += uOrbShape[i].w;
  }
  float gain = mix(1.12, 0.90, clamp((activeTotal - 2.0) * 0.5, 0.0, 1.0)) * uEntrance;

  vec3 darkBlend = uBaseLin;
  if (uNight > 0.001) {
    vec3 addGlow = vec3(0.0);
    for (int i = 0; i < 4; i++) {
      float wi = w[i] * gain;
      darkBlend = mix(darkBlend, uOrbLin[i], clamp(wi * 0.66, 0.0, 0.78));
      addGlow += uOrbLin[i] * wi;
    }
    darkBlend += addGlow * 0.055;
  }

  vec3 lightBlend = uBaseLin;
  if (uNight < 0.999) {
    float sumW = 0.0;
    vec3 sumCol = vec3(0.0);
    for (int i = 0; i < 4; i++) {
      sumW += w[i];
      sumCol += uOrbLin[i] * w[i];
    }
    vec3 lightMix = (uBaseLin * 0.52 + sumCol) / (sumW + 0.52);
    lightBlend = mix(uBaseLin, lightMix, clamp(sumW * 0.86 * gain, 0.0, 0.92));
  }

  vec3 linCol = mix(lightBlend, darkBlend, uNight);

  vec2 edge = screenUv - 0.5;
  float edgeDist = dot(edge, edge);
  linCol *= clamp(mix(1.0 - edgeDist * 0.06, 1.0 - edgeDist * 0.24, uNight), 0.78, 1.0);

  vec3 col = pow(max(linCol, 0.0), vec3(1.0 / 2.2));
  float n1 = hash21(gl_FragCoord.xy + fract(uTime * 0.13));
  float n2 = hash21(gl_FragCoord.xy + 19.37 - fract(uTime * 0.17));
  fragColor = vec4(clamp(col + (n1 - n2) / 255.0, 0.0, 1.0), 1.0);
}`
