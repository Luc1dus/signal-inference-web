/* solid.js: the "solid" layer for the agent hero. Stations, lines and
   the agent are solid shapes that glow; data moves as light. Screen-space impostors: the caller projects its scene and
   passes device-pixel positions and sizes. Everything draws into an offscreen layer, which is then bloomed and composited
   over whatever the caller already drew (the floor/background), so the hero keeps its 3D table.
   Shapes (sh): 0 drum = system/data, 1 hex = tool, 2 card stack = document, 3 disc = person, 4 arch = approval gate,
   5 folder = output, 6 agent core, 7 box = sandbox/test copy, 8 tile = small document tile, 9 diamond = milestone.
   API: var S = SolidR(gl); S.resize(w, h); S.frame(time, shapes, tubes)  (draws, blooms and composites)
     shape = { x, y, s, sh, c:[r,g,b], hot:0..1, a:0..1, refl:0..1, ico:0..1, tilt:radians }  (agent: hot = energy, tilt = ring angle)
     tube  = { ax, ay, bx, by, r, c:[r,g,b], v:speed px/s (0 = plain, <0 = jammed), ph:phase, a:0..1, seam:0|1 }
             seam = flat ends, no end glow: consecutive segments join into one smooth path without beads
             neon = solid bright core instead of a glass tube with bright rails (lit paths)
     opt   = { bloom: strength (0 = off), px: device px per CSS px (pulse spacing) }
   SolidR.BASE[sh] = distance from a shape's centre to its floor contact, in units of s (callers anchor shapes on the floor). */
(function (win) {
  "use strict";

  var HEAD = "#version 300 es\nprecision highp float;\n";

  var VS_SHAPE = HEAD + [
    "layout(location=0) in vec2 aQ; layout(location=1) in vec4 iP; layout(location=2) in vec4 iC; layout(location=3) in vec4 iX;",
    "uniform vec2 uRes; out vec2 vL; flat out vec4 vP; flat out vec4 vC; flat out vec4 vX;",
    "void main() { float m = iP.w > 5.5 && iP.w < 6.5 ? 4.0 : 2.6; vec2 l = aQ * iP.z * m;",
    "  if (iX.y > 0.0) l.y = aQ.y < 0.0 ? -iP.z * 3.2 : l.y;",                        // room under the base for the reflection
    "  vL = l; vP = iP; vC = iC; vX = iX; vec2 px = iP.xy + l;",
    "  gl_Position = vec4(px / uRes * 2.0 - 1.0, 0.0, 1.0); }"
  ].join("\n");

  var FS_SHAPE = HEAD + [
    "in vec2 vL; flat in vec4 vP; flat in vec4 vC; flat in vec4 vX; uniform float uT; out vec4 o;",
    "float sdBox(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }",
    "float sdHex(vec2 p, float r) { const vec3 k = vec3(-0.866025404, 0.5, 0.577350269); p = abs(p); p -= 2.0 * min(dot(k.xy, p), 0.0) * k.xy;",
    "  p -= vec2(clamp(p.x, -k.z * r, k.z * r), r); return length(p) * sign(p.y); }",
    "float sdArch(vec2 p, float w, float h) { float b = sdBox(p - vec2(0.0, -h * 0.22), vec2(w, h * 0.78), 0.06 * w); return min(b, length(p - vec2(0.0, h * 0.56)) - w); }",
    "float baseOf(float sh) { return sh < 0.5 ? 0.80 : sh < 1.5 ? 1.10 : sh < 3.5 ? 0.92 : sh < 4.5 ? 0.98 : sh < 5.5 ? 0.70 : sh < 6.5 ? 1.0 : sh < 7.5 ? 0.78 : sh < 8.5 ? 0.80 : 0.88; }",
    "float sdSeg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }",
    "float shape(vec2 p, float sh, float s) {",
    "  if (sh < 0.5) return sdBox(p, vec2(0.90, 0.80) * s, 0.30 * s);",
    "  if (sh < 1.5) return sdHex(p.yx, 0.86 * s) - 0.12 * s;",
    "  if (sh < 2.5) return sdBox(p, vec2(0.70, 0.92) * s, 0.13 * s);",
    "  if (sh < 3.5) return length(p) - 0.92 * s;",
    "  if (sh < 4.5) return sdArch(p, 0.68 * s, 0.98 * s);",
    "  if (sh < 5.5) { float b = sdBox(p, vec2(1.0, 0.70) * s, 0.14 * s); float tab = sdBox(p - vec2(-0.55, 0.74) * s, vec2(0.36, 0.10) * s, 0.06 * s); return min(b, tab); }",
    "  if (sh < 6.5) return length(p) - s;",
    "  if (sh < 7.5) return sdBox(p, vec2(1.05, 0.78) * s, 0.10 * s);",
    "  if (sh < 8.5) return sdBox(p, vec2(0.62, 0.80) * s, 0.10 * s);",
    "  return sdBox(vec2((p.x + p.y) * 0.7071, (p.y - p.x) * 0.7071), vec2(0.66) * s, 0.12 * s); }",
    // engraved role icon (distance, negative inside the stroke)
    "float icon(vec2 p, float sh, float s) { float w = 0.045 * s;",
    "  if (sh < 0.5) return 1e3;",
    "  if (sh < 1.5) { float r = abs(sdHex(p.yx, 0.36 * s)) - w; return r; }",
    "  if (sh < 2.5 || (sh > 7.5 && sh < 8.5)) { float d = 1e3; for (int k = 0; k < 4; k++) { float y = (0.42 - 0.24 * float(k)) * s;",
    "      d = min(d, sdSeg(p, vec2(-0.40 * s, y), vec2((k == 3 ? 0.05 : 0.40) * s, y)) - w * 0.8); } return d; }",
    "  if (sh < 3.5) { float head = length(p - vec2(0.0, 0.20 * s)) - 0.24 * s; float body = sdBox(p - vec2(0.0, -0.40 * s), vec2(0.40, 0.20) * s, 0.20 * s); return min(head, body); }",
    "  if (sh < 4.5) { float ring = abs(length(p - vec2(0.0, 0.16 * s)) - 0.20 * s) - w; float bar = sdBox(p - vec2(0.0, -0.22 * s), vec2(0.26, 0.20) * s, 0.04 * s); return min(ring, bar); }",
    "  if (sh < 5.5) return sdSeg(p, vec2(-0.5, -0.05) * s, vec2(0.5, -0.05) * s) - w;",
    "  if (sh < 6.5) return 1e3;",
    "  if (sh < 7.5) { float a = abs(sdBox(p, vec2(0.72, 0.46) * s, 0.06 * s)) - w * 0.7; return a; }",
    "  return abs(length(p) - 0.22 * s) - w; }",
    "vec3 shade(vec2 p, float d, float sh, float s, vec3 rc, float hot, float pul, float ico) {",
    "  vec2 e = vec2(0.6, 0.0); vec2 g = vec2(shape(p + e.xy, sh, s) - shape(p - e.xy, sh, s), shape(p + e.yx, sh, s) - shape(p - e.yx, sh, s)) / (2.0 * e.x);",
    "  float bev = 0.17 * s; float h = clamp(-d / bev, 0.0, 1.0); vec3 n = normalize(vec3(-g * (1.0 - h) * 1.7, 1.0));",
    "  if (sh < 0.5) { float cx = clamp(p.x / (0.9 * s), -1.0, 1.0); n = normalize(vec3(cx * 0.85 - g.x * (1.0 - h), -g.y * (1.0 - h), sqrt(max(0.05, 1.0 - cx * cx * 0.72)))); }",
    "  vec3 L = normalize(vec3(-0.42, 0.60, 0.68)); vec3 Hh = normalize(L + vec3(0.0, 0.0, 1.0));",
    "  float dif = max(dot(n, L), 0.0), spe = pow(max(dot(n, Hh), 0.0), 70.0), fr = pow(max(0.0, 1.0 - n.z), 2.2);",
    "  float yy = clamp(p.y / s, -1.0, 1.0);",
    "  vec3 glass = mix(vec3(0.050, 0.038, 0.095), rc * 0.30, 0.55 + 0.25 * yy);",             // tinted glass, lighter at the top
    "  vec3 c = glass * (0.35 + 0.65 * dif);",
    "  c += rc * exp(d / (0.10 * s)) * (0.55 + 0.9 * hot * pul);",                            // inner edge light
    "  c += rc * fr * 0.9 + vec3(1.0, 0.97, 0.92) * spe * 0.65;",
    "  float streak = smoothstep(0.10 * s, 0.0, abs((p.x + p.y * 1.4) + 0.55 * s)) * smoothstep(0.0, -0.25 * s, d) * 0.10;",
    "  c += vec3(1.0, 0.98, 0.95) * streak;",                                                  // glass reflection streak
    "  if (sh < 0.5) { vec2 tq = (p - vec2(0.0, 0.50 * s)) / vec2(0.90 * s, 0.24 * s); float te = length(tq) - 1.0;",
    "    c = mix(c, rc * 0.62 + vec3(0.06), smoothstep(0.03, -0.03, te) * 0.85); c += rc * smoothstep(0.07, 0.0, abs(te)) * 0.9;",
    "    for (int k = 0; k < 2; k++) { float yk = (-0.05 - 0.34 * float(k)) * s - 0.14 * s * (1.0 - (p.x / (0.9 * s)) * (p.x / (0.9 * s)));",
    "      c += rc * smoothstep(0.022 * s, 0.0, abs(p.y - yk)) * 0.55; } }",
    "  if (ico > 0.0) { float di = icon(p, sh, s); c = mix(c, rc * 1.15 + vec3(0.10), smoothstep(1.0, -1.0, di) * ico * 0.9); }",
    "  return c; }",
    "void main() {",
    "  vec2 p = vL; float s = vP.z, sh = vP.w; vec3 rc = vC.rgb; float hot = vC.a, A = vX.x, refl = vX.y, ico = vX.z;",
    "  float pul = 0.5 + 0.5 * sin(uT * 3.4);",
    "  vec3 col = vec3(0.0); float a = 0.0;",
    "  if (sh > 5.5 && sh < 6.5) {",                                                         // the agent: lit solid sphere + orbit ring
    "    float d = length(p) - s; float cov = 1.0 - smoothstep(-1.0, 1.0, d);",
    "    vec2 q = p / s; float z = sqrt(max(0.0, 1.0 - dot(q, q))); vec3 n = vec3(q, z);",
    "    vec3 L = normalize(vec3(-0.4, 0.6, 0.7)); float dif = max(dot(n, L), 0.0); float spe = pow(max(dot(n, normalize(L + vec3(0, 0, 1))), 0.0), 50.0);",
    "    float en = clamp(hot, 0.0, 1.0); vec3 c = (mix(rc * 0.9, vec3(1.0, 0.97, 0.9), z * z * z * z * (0.35 + 0.65 * en)) * (0.55 + 0.6 * dif) + vec3(1.0) * spe * 0.8) * (0.42 + 0.58 * en);",
    "    float ang = vX.w; vec2 rq = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * p; float ring = abs(length(rq / vec2(1.0, 0.32)) - 1.75 * s) - 0.05 * s;",
    "    float rcov = (1.0 - smoothstep(-1.0, 1.0, ring)) * (rq.y < 0.0 || d > 0.0 ? 1.0 : 0.0);",
    "    col = mix(c, rc * 1.2, rcov * 0.0); col = c * cov; a = cov;",
    "    rcov *= 0.35 + 0.65 * en; col = col + (rc * 1.1 + 0.2) * rcov * (1.0 - a); a = max(a, rcov);",
    "    float halo = exp(-max(d, 0.0) / (0.9 * s)) * (0.18 + 0.6 * en); col += rc * halo * (1.0 - a);",
    "    o = vec4(col * A, a * A); return; }",
    "  float d = shape(p, sh, s);",
    "  if (sh > 1.5 && sh < 2.5) {",                                                       // document: two cards behind
    "    for (int k = 2; k >= 1; k--) { vec2 q = p - vec2(0.13, 0.11) * float(k) * s; float dk = sdBox(q, vec2(0.70, 0.92) * s, 0.13 * s);",
    "      float cv = 1.0 - smoothstep(-1.0, 1.0, dk); if (cv > 0.0) { vec3 ck = mix(vec3(0.045, 0.034, 0.085), rc * 0.24, 0.5) + rc * exp(dk / (0.06 * s)) * 0.45;",
    "        ck *= 1.0 - 0.22 * float(k); col = mix(col, ck, cv); a = max(a, cv); } } }",
    "  float cov = 1.0 - smoothstep(-1.0, 1.0, d);",
    "  if (cov > 0.0) { col = mix(col, shade(p, d, sh, s, rc, hot, pul, ico), cov); a = max(a, cov); }",
    "  float glow = exp(-max(d, 0.0) / (0.30 * s)) * (0.10 + 0.30 * hot * pul);",
    "  col += rc * glow * (1.0 - a);",
    "  if (refl > 0.0) {",                                                                   // mirrored copy on the glass floor
    "    float base = baseOf(sh) * s;",
    "    vec2 rp = vec2(p.x, -2.0 * base - p.y); float rd = shape(rp, sh, s); float fade = clamp(1.0 + (p.y + base) / (1.6 * s), 0.0, 1.0);",
    "    if (p.y < -base) { float rcv = (1.0 - smoothstep(-1.5, 1.5, rd)) * fade * fade * refl;",
    "      vec3 rcol = shade(rp, rd, sh, s, rc, hot, pul, 0.0) * 0.55; col += rcol * rcv * (1.0 - a); a = max(a, rcv * 0.6); } }",
    "  o = vec4(col * A, a * A); }"
  ].join("\n");

  var VS_TUBE = HEAD + [
    "layout(location=0) in vec2 aQ; layout(location=1) in vec4 iAB; layout(location=2) in vec4 iC; layout(location=3) in vec4 iF;",
    "uniform vec2 uRes; out vec2 vL; flat out vec4 vAB; flat out vec4 vC; flat out vec4 vF;",
    "void main() { vec2 a = iAB.xy, b = iAB.zw; vec2 t = normalize(b - a + vec2(1e-5, 0.0)); vec2 nn = vec2(-t.y, t.x); float w = iF.x * 6.0 + 2.0;",
    "  vec2 pos = mix(a - t * w, b + t * w, aQ.x * 0.5 + 0.5) + nn * aQ.y * w;",
    "  vL = pos; vAB = iAB; vC = iC; vF = iF; gl_Position = vec4(pos / uRes * 2.0 - 1.0, 0.0, 1.0); }"
  ].join("\n");

  var FS_TUBE = HEAD + [
    "in vec2 vL; flat in vec4 vAB; flat in vec4 vC; flat in vec4 vF; uniform float uT; uniform float uPx; out vec4 o;",
    "void main() {",
    "  vec2 a = vAB.xy, b = vAB.zw, pa = vL - a, ba = b - a; float len = max(length(ba), 1.0);",
    "  float hu = dot(pa, ba) / (len * len), h = clamp(hu, 0.0, 1.0); float r = vF.x; bool seam = mod(vF.w, 2.0) > 0.5, neon = vF.w > 1.5;",
    "  float dist = seam ? abs(dot(pa, vec2(-ba.y, ba.x))) / len : length(pa - ba * h); float d = dist - r;",
    "  float ends = seam ? step(0.0, hu) * step(hu, 1.0) : 1.0;",
    "  float cov = (1.0 - smoothstep(-0.8, 0.8, d)) * ends; float across = clamp(dist / r, 0.0, 1.0);",
    "  float rails = smoothstep(0.55, 0.95, across) * 0.55;",                                  // bright edges = solid glass tube
    "  float v = vF.y; float jam = v < 0.0 ? 1.0 : 0.0; float sp = 0.0;",
    "  if (abs(v) > 0.0) { float spacing = (jam > 0.5 ? 70.0 : 240.0) * uPx; float n = len / spacing; float x = h * len - uT * abs(v) - vF.z * spacing;",
    "    float u = fract(x / spacing) * spacing;",                                               // 0 at a pulse head; spacing - u = distance behind it
    "    float hu = min(u, spacing - u) / (r * 2.2); float head = exp(-hu * hu); float tail = exp(-(spacing - u) / (jam > 0.5 ? r * 3.0 : r * 16.0)) * 0.7;",
    "    sp = max(head, tail) * (seam ? 1.0 : smoothstep(0.0, 0.05, h) * smoothstep(1.0, 0.95, h)); }",
    "  vec3 c = vC.rgb; float core = 1.0 - across * across; if (any(isnan(vec2(sp, core)))) { sp = 0.0; core = 0.0; }",
    "  vec3 tube = neon ? c * (0.34 + 0.66 * core) + mix(c, vec3(1.0), 0.35) * core * core * 0.25 + c * rails * 0.35 : mix(vec3(0.05, 0.04, 0.09), c * 0.28, 0.7) * (0.6 + 0.4 * core) + c * rails;",
    "  tube += mix(c, vec3(1.0, 0.97, 0.9), 0.55) * sp * core * 1.6;",
    "  float glow = exp(-max(d, 0.0) / (r * 1.4)) * (0.08 + 0.45 * sp) * ends;",
    "  o = vec4((tube * cov + c * glow * (1.0 - cov)) * vC.a, cov * vC.a); }"
  ].join("\n");

  var VS_FULL = "#version 300 es\nout vec2 vU; void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); vU = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }";
  var FS_BRIGHT = HEAD + "in vec2 vU; uniform sampler2D uS; out vec4 o; void main(){ vec4 c = texture(uS, vU); if (any(isnan(c)) || any(isinf(c))) c = vec4(0.0); float l = max(c.r, max(c.g, c.b)); o = vec4(c.rgb * smoothstep(0.30, 0.95, l), 1.0); }";
  var FS_BLUR = HEAD + "in vec2 vU; uniform sampler2D uS; uniform vec2 uD; out vec4 o; void main(){ vec3 c = texture(uS, vU).rgb * 0.227;" +
    " c += (texture(uS, vU + uD * 1.385).rgb + texture(uS, vU - uD * 1.385).rgb) * 0.316; c += (texture(uS, vU + uD * 3.231).rgb + texture(uS, vU - uD * 3.231).rgb) * 0.070; o = vec4(c, 1.0); }";
  var FS_COMP = HEAD + "in vec2 vU; uniform sampler2D uS; uniform sampler2D uB1; uniform sampler2D uB2; uniform float uK; out vec4 o;" +
    " void main(){ vec4 s = texture(uS, vU); vec3 b = texture(uB1, vU).rgb * 0.9 + texture(uB2, vU).rgb * 1.2; o = vec4(s.rgb + b * uK, s.a); }";

  function SolidR(gl) {
    function sh(t, src) { var x = gl.createShader(t); gl.shaderSource(x, src); gl.compileShader(x);
      if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error("solid.js shader: " + gl.getShaderInfoLog(x)); return x; }
    function prog(vs, fs) { var p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error("solid.js link: " + gl.getProgramInfoLog(p));
      var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (var i = 0; i < n; i++) { var nm = gl.getActiveUniform(p, i).name; u[nm] = gl.getUniformLocation(p, nm); }
      return { p: p, u: u }; }
    var PS = prog(VS_SHAPE, FS_SHAPE), PT = prog(VS_TUBE, FS_TUBE), PB = prog(VS_FULL, FS_BRIGHT), PL = prog(VS_FULL, FS_BLUR), PC = prog(VS_FULL, FS_COMP);
    var quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    function vao(nAttr) { var v = gl.createVertexArray(); gl.bindVertexArray(v);
      gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
      for (var i = 0; i < nAttr; i++) { gl.enableVertexAttribArray(i + 1); gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, nAttr * 16, i * 16); gl.vertexAttribDivisor(i + 1, 1); }
      gl.bindVertexArray(null); return { v: v, b: b, n: nAttr * 4 }; }
    var VS = vao(3), VT = vao(3), EMPTY = gl.createVertexArray();
    var hdr = !!gl.getExtension("EXT_color_buffer_half_float") || !!gl.getExtension("EXT_color_buffer_float");
    function target(w, h) { var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, hdr ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      var f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && hdr) { hdr = false; gl.deleteFramebuffer(f); gl.deleteTexture(t); return target(w, h); }
      return { t: t, f: f, w: w, h: h }; }
    function drop(x) { if (x) { gl.deleteFramebuffer(x.f); gl.deleteTexture(x.t); } }
    var W = 0, H = 0, RT = null, B = [], bloomOn = true;

    function resize(w, h) {
      if (w === W && h === H) return; W = w; H = h; drop(RT); B.forEach(drop);
      RT = target(w, h); B = [target(Math.max(1, w >> 1), Math.max(1, h >> 1)), target(Math.max(1, w >> 2), Math.max(1, h >> 2)),
        target(Math.max(1, w >> 2), Math.max(1, h >> 2)), target(Math.max(1, w >> 3), Math.max(1, h >> 3)), target(Math.max(1, w >> 3), Math.max(1, h >> 3))];
    }
    function pass(P, dst, src, uni) { gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.f : null); gl.viewport(0, 0, dst ? dst.w : W, dst ? dst.h : H);
      gl.useProgram(P.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.t); gl.uniform1i(P.u.uS, 0);
      if (uni) uni(); gl.bindVertexArray(EMPTY); gl.drawArrays(gl.TRIANGLES, 0, 3); }

    var fS = new Float32Array(0), fT = new Float32Array(0);
    function frame(t, shapes, tubes, opt) {
      opt = opt || {};
      if (!RT) return;
      gl.bindFramebuffer(gl.FRAMEBUFFER, RT.f); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      if (tubes.length) {
        if (fT.length < tubes.length * 12) fT = new Float32Array(tubes.length * 12 + 48);
        for (var i = 0; i < tubes.length; i++) { var u = tubes[i], k = i * 12;
          fT[k] = u.ax; fT[k + 1] = u.ay; fT[k + 2] = u.bx; fT[k + 3] = u.by; fT[k + 4] = u.c[0]; fT[k + 5] = u.c[1]; fT[k + 6] = u.c[2];
          fT[k + 7] = u.a == null ? 1 : u.a; fT[k + 8] = u.r; fT[k + 9] = u.v || 0; fT[k + 10] = u.ph || 0; fT[k + 11] = (u.seam ? 1 : 0) + (u.neon ? 2 : 0); }
        gl.useProgram(PT.p); gl.uniform2f(PT.u.uRes, W, H); gl.uniform1f(PT.u.uT, t); gl.uniform1f(PT.u.uPx, opt.px || 1);
        gl.bindVertexArray(VT.v); gl.bindBuffer(gl.ARRAY_BUFFER, VT.b); gl.bufferData(gl.ARRAY_BUFFER, fT.subarray(0, tubes.length * 12), gl.DYNAMIC_DRAW);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, tubes.length);
      }
      if (shapes.length) {
        if (fS.length < shapes.length * 12) fS = new Float32Array(shapes.length * 12 + 48);
        for (var j = 0; j < shapes.length; j++) { var s = shapes[j], q = j * 12;
          fS[q] = s.x; fS[q + 1] = s.y; fS[q + 2] = s.s; fS[q + 3] = s.sh; fS[q + 4] = s.c[0]; fS[q + 5] = s.c[1]; fS[q + 6] = s.c[2]; fS[q + 7] = s.hot || 0;
          fS[q + 8] = s.a == null ? 1 : s.a; fS[q + 9] = s.refl || 0; fS[q + 10] = s.ico == null ? 1 : s.ico; fS[q + 11] = s.tilt || 0; }
        gl.useProgram(PS.p); gl.uniform2f(PS.u.uRes, W, H); gl.uniform1f(PS.u.uT, t);
        gl.bindVertexArray(VS.v); gl.bindBuffer(gl.ARRAY_BUFFER, VS.b); gl.bufferData(gl.ARRAY_BUFFER, fS.subarray(0, shapes.length * 12), gl.DYNAMIC_DRAW);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, shapes.length);
      }
      gl.disable(gl.BLEND);
      if (bloomOn && opt.bloom !== 0) {                                                  // bright pass at 1/2, blur at 1/4 and 1/8
        pass(PB, B[0], RT);
        pass(PL, B[1], B[0], function () { gl.uniform2f(PL.u.uD, 1 / B[0].w, 0); }); pass(PL, B[2], B[1], function () { gl.uniform2f(PL.u.uD, 0, 1 / B[1].h); });
        pass(PL, B[3], B[2], function () { gl.uniform2f(PL.u.uD, 2 / B[2].w, 0); }); pass(PL, B[4], B[3], function () { gl.uniform2f(PL.u.uD, 0, 2 / B[3].h); });
      }
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);                  // composite over the caller's background
      pass(PC, null, RT, function () { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, B[2].t); gl.uniform1i(PC.u.uB1, 1);
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, B[4].t); gl.uniform1i(PC.u.uB2, 2);
        gl.uniform1f(PC.u.uK, bloomOn && opt.bloom !== 0 ? (opt.bloom || 1) : 0); gl.activeTexture(gl.TEXTURE0); });
      gl.bindVertexArray(null);
    }
    return { resize: resize, frame: frame, setBloom: function (on) { bloomOn = !!on; } };
  }
  SolidR.BASE = [0.80, 1.10, 0.92, 0.92, 0.98, 0.70, 1.0, 0.78, 0.80, 0.88];
  win.SolidR = SolidR;
})(window);
