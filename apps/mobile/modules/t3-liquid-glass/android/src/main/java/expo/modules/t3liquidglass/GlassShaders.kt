/*
   The pane's optics follow shaders/liquid_glass.frag of prism_ui (github.com/chen08209/prism_ui),
   FlClash's iOS 27 Liquid Glass, licensed GPL-3.0 (see LICENSE-prism_ui in this module): the
   bevel's refraction, the parted colors, the sharp-and-hazed frost, the tint that thickens over
   clashing content, and the rim's highlight and dark line. Changed: lengths in device pixels, a
   rounded rectangle instead of the engine's superellipse, a half-resolution pre-blurred haze
   backing in the atlas, and single-tap contrast probes on the already-blurred backdrop.
 */
package expo.modules.t3liquidglass

internal object GlassShaders {
  const val PANE = """
uniform shader content;
uniform float2 uOrigin;
uniform float2 uHazeOrigin;
uniform float uHazeScale;
uniform float2 uSize;
uniform float uRadius;
// Bevel width, refraction depth.
uniform float2 uOptics;
// Saturation, brightness.
uniform float2 uColor;
// Straight alpha.
uniform float4 uTint;
uniform float uContrast;
uniform float uHaze;
// Strength, width, the share of the faint tail, focus (0: tab bar, 1: controls).
uniform float4 uRim;
uniform float uRimAdded;
// Dark line along the top and bottom, and at the sides.
uniform float2 uHairline;
uniform float uDispersion;
uniform float uPx;

const float3 kLuma = float3(0.2126, 0.7152, 0.0722);

float boxDistance(float2 p, float2 halfSize, float radius) {
  float2 q = abs(p) - halfSize + radius;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
}

float2 boxNormal(float2 p, float2 halfSize, float radius) {
  float2 q = abs(p) - halfSize + radius;
  float2 n = (q.x > 0.0 && q.y > 0.0)
      ? normalize(q)
      : (q.x > q.y ? float2(1.0, 0.0) : float2(0.0, 1.0));
  return n * float2(p.x < 0.0 ? -1.0 : 1.0, p.y < 0.0 ? -1.0 : 1.0);
}

half4 sharpAt(float2 p) {
  return content.eval(uOrigin + clamp(p, float2(0.0), uSize));
}

half4 hazeAt(float2 p) {
  return content.eval(uHazeOrigin + clamp(p, float2(0.0), uSize) * uHazeScale);
}

// Both sharp (regular/menu) and haze (pill) are already hardware-blurred, so one tap per probe
// point is enough to measure backdrop luminance instead of four taps per probe.
half4 behindAt(float2 p) {
  return uHaze > 0.0 ? hazeAt(p) : sharpAt(p);
}

half4 main(float2 coord) {
  float2 p = coord - uOrigin;
  if (p.x < -1.0 || p.y < -1.0 || p.x > uSize.x + 1.0 || p.y > uSize.y + 1.0) {
    return half4(0.0);
  }
  float2 halfSize = uSize * 0.5;
  float halfMinor = min(halfSize.x, halfSize.y);
  float2 centered = p - halfSize;
  float radius = min(uRadius, halfMinor);
  float inset = max(-boxDistance(centered, halfSize, radius), 0.0);
  float2 normal = boxNormal(centered, halfSize, radius);

  // A bevel of circular profile: flat where it meets the face and steepening toward the rim, which
  // reads from so far inside that its outermost band shows the content squeezed and mirrored.
  float bevel = max(min(uOptics.x, halfMinor * 0.5), 0.001);
  float rise = 1.0 - clamp(inset / bevel, 0.0, 1.0);
  float depth = min(uOptics.y, halfMinor) * (1.0 - sqrt(1.0 - rise * rise));
  float2 shift = -normal * depth;

  half4 base = sharpAt(p + shift);
  float partReach = 10.0 * uPx;
  if (uDispersion > 0.0 && inset < partReach) {
    float partHold = 7.0 * uPx;
    float2 part = normal.yx * 0.5 * uDispersion
        * (0.6 + 0.4 * abs(normal.y) * max(1.0 - inset / partHold, 0.0))
        * (1.0 - smoothstep(partHold, partReach, inset));
    half4 red = sharpAt(p + shift + part);
    half4 blue = sharpAt(p + shift - part);
    base = half4(red.r, base.g, blue.b, max(base.a, max(red.a, blue.a)));
  }
  if (uHaze > 0.0) {
    base = mix(base, hazeAt(p + shift), uHaze);
  }
  float alpha = base.a;
  float3 color = float3(base.rgb) / max(alpha, 0.0001);
  color = mix(float3(dot(color, kLuma)), color, uColor.x) * uColor.y;

  // The tint thickens toward opaque over content much darker (or, negative, much lighter) than
  // it, so what stands on the glass stays legible.
  float clash = 0.0;
  if (uContrast != 0.0) {
    half4 behind = 0.2 * (behindAt(halfSize)
        + behindAt(halfSize * float2(0.4, 0.6))
        + behindAt(halfSize * float2(1.6, 0.6))
        + behindAt(halfSize * float2(0.4, 1.4))
        + behindAt(halfSize * float2(1.6, 1.4)));
    float behindLuma = dot(float3(behind.rgb) / max(float(behind.a), 0.0001), kLuma);
    clash = clamp(
      (sign(uContrast) * (dot(uTint.rgb, kLuma) - behindLuma) - 0.3) / 0.5, 0.0, 1.0);
  }
  float cover = uTint.a + (1.0 - uTint.a) * clash * abs(uContrast);
  float coverage = alpha * (1.0 - cover) + cover;
  float3 glass = color * alpha * (1.0 - cover) + uTint.rgb * cover;

  // Smooth continuous specular rim around the capsule. On a circular-arc rounded rect, high
  // powers of normal.y (like normal.y^32) drop abruptly at the corner tangency points and draw
  // two harsh horizontal bars along the flat top/bottom edges; a quadratic wrap stays C1-smooth
  // into the rounded ends, and outerEdge avoids a hard plateau at the outermost pixel.
  float line = 0.67 * uPx;
  float within = max(inset - line, 0.0);
  float rise2 = normal.y * normal.y;
  float facing = mix(0.22 + 0.78 * rise2, 0.16 + 0.64 * rise2, uRim.w);
  float outerEdge = smoothstep(0.0, 0.6 * uPx, inset);
  float band = clamp(1.0 - within / max(uRim.y, 0.001), 0.0, 1.0);
  float tail = clamp(1.0 - within / (4.5 * uPx), 0.0, 1.0);
  float shine = min(uRim.x * facing * outerEdge * mix(band, tail, uRim.z), 1.0);
  glass += (float3(coverage) - (1.0 - uRimAdded) * glass) * shine;

  // iOS 27 outlines its glass with a dark line, darkest at the sides; it takes the outermost
  // pixels, over the backdrop as it lies unbent.
  float darken = mix(uHairline.x, uHairline.y, pow(abs(normal.x), 3.0));
  float lineCover = clamp(line - inset + 0.5, 0.0, 1.0);
  if (darken > 0.0 && lineCover > 0.0) {
    half4 under = sharpAt(p);
    float3 underRgb = float3(under.rgb);
    float3 dark = max(underRgb - 0.298 * float(under.a), 0.22 * underRgb);
    glass = mix(glass, mix(underRgb, dark, darken), lineCover);
    coverage = mix(coverage, float(under.a), lineCover);
  }
  return half4(half3(min(glass, float3(coverage))), half(coverage));
}
"""
}
