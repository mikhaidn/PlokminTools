/** As much WebGL as this game needs: one kind of mesh, one shader, one light with shadows. Knows nothing about golf. */
export type V3 = readonly [x: number, y: number, z: number];
export type Mat4 = Float32Array;

/** Column by column, as WebGL wants it: where x, y and z go, and the origin. */
export const basis = (x: V3, y: V3, z: V3, at: V3): Mat4 => new Float32Array([...x, 0, ...y, 0, ...z, 0, ...at, 1]);
export const place = ([x, y, z]: V3, sx = 1, sy = sx, sz = sx): Mat4 => basis([sx, 0, 0], [0, sy, 0], [0, 0, sz], [x, y, z]);

export function times(a: Mat4, b: Mat4): Mat4 {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r]! += a[k * 4 + r]! * b[c * 4 + k]!;
  return out;
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => {
  const n = Math.hypot(...a) || 1;
  return [a[0] / n, a[1] / n, a[2] / n];
};
/** For a world with x right, y up and z ahead. */
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function look(eye: V3, at: V3): Mat4 {
  const f = unit(sub(at, eye));
  const r = unit(cross([0, 1, 0], f));
  const u = cross(f, r);
  return new Float32Array([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, eye), -dot(u, eye), dot(f, eye), 1]);
}

/** `tall` is the tangent of half the angle seen from top to bottom. */
export function perspective(eye: V3, at: V3, tall: number, aspect: number, near: number, far: number): Mat4 {
  return times(new Float32Array([1 / (tall * aspect), 0, 0, 0, 0, 1 / tall, 0, 0, 0, 0, -(far + near) / (far - near), -1, 0, 0, (-2 * far * near) / (far - near), 0]), look(eye, at));
}
/** Parallel rays from `eye`, covering `half` to every side of what it looks at. */
export function parallel(eye: V3, at: V3, half: number, far: number): Mat4 {
  return times(new Float32Array([1 / half, 0, 0, 0, 0, 1 / half, 0, 0, 0, 0, -2 / far, 0, 0, 0, -1, 1]), look(eye, at));
}

/** Where a point in the world lands: -1 to 1 across and up, and whether it is in front. */
export function project(m: Mat4, [x, y, z]: V3): { x: number; y: number; seen: boolean } {
  const row = (r: number) => m[r]! * x + m[4 + r]! * y + m[8 + r]! * z + m[12 + r]!;
  const w = row(3);
  return { x: row(0) / w, y: row(1) / w, seen: w > 0 };
}

/** Hex colour to what the shader takes. */
export const rgb = (hex: string): V3 => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as unknown as V3;

/** Collects triangles: place, normal and colour for each corner. */
export class Shape {
  readonly data: number[] = [];

  tri(a: V3, b: V3, c: V3, color: V3, na?: V3, nb?: V3, nc?: V3): this {
    const n = na ?? unit(cross(sub(b, a), sub(c, a)));
    this.data.push(...a, ...n, ...color, ...b, ...(nb ?? n), ...color, ...c, ...(nc ?? n), ...color);
    return this;
  }
  quad(a: V3, b: V3, c: V3, d: V3, color: V3): this {
    return this.tri(a, b, c, color).tri(a, c, d, color);
  }
  /** A box around the middle of its floor. */
  box([x, y, z]: V3, [w, h, d]: V3, color: V3, top = color): this {
    const [x0, x1, y1, z0, z1] = [x - w / 2, x + w / 2, y + h, z - d / 2, z + d / 2];
    return this.quad([x0, y, z0], [x0, y1, z0], [x1, y1, z0], [x1, y, z0], color)
      .quad([x1, y, z1], [x1, y1, z1], [x0, y1, z1], [x0, y, z1], color)
      .quad([x0, y, z1], [x0, y1, z1], [x0, y1, z0], [x0, y, z0], color)
      .quad([x1, y, z0], [x1, y1, z0], [x1, y1, z1], [x1, y, z1], color)
      .quad([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], top);
  }
  /** Upright and round, with its own radius at both ends. Inside out, it is a hole. */
  tube([x, y, z]: V3, r0: number, r1: number, h: number, color: V3, { sides = 24, inward = false, lid = null as V3 | null } = {}): this {
    const lean = (r0 - r1) / h;
    const way = inward ? -1 : 1;
    for (let i = 0; i < sides; i++) {
      const [a, b] = [(i / sides) * 2 * Math.PI, ((i + 1) / sides) * 2 * Math.PI];
      const at = (t: number, r: number, up: number): V3 => [x + Math.sin(t) * r, y + up, z + Math.cos(t) * r];
      const n = (t: number): V3 => unit([way * Math.sin(t), way * lean, way * Math.cos(t)]);
      this.tri(at(a, r0, 0), at(a, r1, h), at(b, r1, h), color, n(a), n(a), n(b)).tri(at(a, r0, 0), at(b, r1, h), at(b, r0, 0), color, n(a), n(b), n(b));
      if (lid) this.tri([x, y + h, z], at(a, r1, h), at(b, r1, h), lid, [0, 1, 0], [0, 1, 0], [0, 1, 0]);
    }
    return this;
  }
  ball([x, y, z]: V3, r: number, color: V3, rows = 12, squash = 1): this {
    const at = (i: number, j: number): V3 => {
      const [a, b] = [(i / rows) * Math.PI, (j / (2 * rows)) * 2 * Math.PI];
      return [Math.sin(a) * Math.sin(b), Math.cos(a), Math.sin(a) * Math.cos(b)];
    };
    const p = (n: V3): V3 => [x + n[0] * r, y + n[1] * r * squash, z + n[2] * r];
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < 2 * rows; j++) {
        const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
        this.tri(p(a), p(b), p(c), color, a, b, c).tri(p(a), p(c), p(d), color, a, c, d);
      }
    return this;
  }
}

export interface Mesh {
  vao: WebGLVertexArrayObject;
  buffer: WebGLBuffer;
  count: number;
}

/** How a thing is painted: by its own colours, with the map of the green, as a ball, or glowing. */
export type Paint = 'plain' | 'green' | 'ball' | 'glow' | 'water';
const PAINTS: readonly Paint[] = ['plain', 'green', 'ball', 'glow', 'water'];

export interface Thing {
  mesh: Mesh;
  at?: Mat4;
  paint?: Paint;
  /** Instead of its own colours, and how solid it is. */
  tint?: V3;
  alpha?: number;
  /** Casts no shadow. */
  light?: boolean;
}

export interface View {
  camera: Mat4;
  /** Its part of the canvas in pixels, from the bottom left. */
  box: { x: number; y: number; w: number; h: number };
  things: readonly Thing[];
}

export interface Light {
  /** From where it shines, and everything it has to reach. */
  from: V3;
  on: V3;
  half: number;
}

const VERTEX = `#version 300 es
layout(location=0) in vec3 aAt; layout(location=1) in vec3 aNormal; layout(location=2) in vec3 aColor;
uniform mat4 uCamera, uPlace, uSun;
out vec3 vAt, vNormal, vColor, vOwn; out vec4 vShade; out float vFar;
void main() {
  vec4 at = uPlace * vec4(aAt, 1.);
  vAt = at.xyz; vOwn = aAt; vColor = aColor;
  vNormal = mat3(uPlace) * aNormal;
  vShade = uSun * at;
  gl_Position = uCamera * at;
  vFar = gl_Position.w;
}`;
const FRAGMENT = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 vAt, vNormal, vColor, vOwn; in vec4 vShade; in float vFar;
uniform int uPaint; uniform vec4 uTint; uniform vec3 uFrom, uHaze, uCup; uniform vec4 uMapBox; uniform float uTime;
uniform sampler2D uMap; uniform sampler2DShadow uShadow;
out vec4 color;
float lit() {
  vec3 p = vShade.xyz * .5 + .5;
  if (any(lessThan(p, vec3(0.))) || any(greaterThan(p, vec3(1.)))) return 1.;
  float s = 0.; vec2 e = 1. / vec2(textureSize(uShadow, 0));
  for (int i = 0; i < 4; i++) s += texture(uShadow, vec3(p.xy + e * (vec2(i & 1, i >> 1) * 1.6 - .8), p.z - .0012));
  return s * .25;
}
void main() {
  vec3 base = uTint.a < 0. ? vColor : uTint.rgb;
  float alpha = abs(uTint.a);
  vec3 n = normalize(vNormal);
  if ((uPaint == 1 || uPaint == 4) && distance(vAt.xz, uCup.xy) < uCup.z) discard;
  if (uPaint == 1) {
    vec4 map = texture(uMap, (vAt.xz - uMapBox.xy) / uMapBox.zw);
    if (map.a < .5) discard;
    base = map.rgb / map.a;
  }
  if (uPaint == 2) {
    float band = abs(normalize(vOwn).y);
    // White around every ball, and dark around a white one, or nobody would see it roll.
    vec3 around = min(base.r, min(base.g, base.b)) > .85 ? vec3(.24, .27, .42) : vec3(1., .99, .96);
    base = mix(around, base, smoothstep(.36, .39, band));
  }
  if (uPaint == 4) {
    float w = sin(vAt.x * 21. + uTime * 1.3 + sin(vAt.z * 9. + uTime)) * sin(vAt.z * 17. - uTime * 1.1);
    base = mix(base, vec3(1.), smoothstep(.72, .8, w) * .5);
  }
  if (uPaint == 3) { color = vec4(base * alpha, alpha); return; }
  float sun = max(0., dot(n, uFrom)) * (uPaint == 4 ? 1. : lit());
  vec3 shade = mix(vec3(.42, .47, .66), vec3(.62, .66, .74), n.y * .5 + .5) + vec3(.62, .54, .4) * sun;
  vec3 c = base * shade;
  c = mix(c, uHaze, smoothstep(9., 34., vFar));
  color = vec4(c * alpha, alpha);
}`;
const FLAT = `#version 300 es
precision highp float;
void main() {}`;

const SHADOW = 2048;

export class Painter {
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly shading: WebGLProgram;
  private readonly at = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  private readonly shadow: WebGLFramebuffer;
  private readonly depth: WebGLTexture;
  private readonly map: WebGLTexture;
  private mapBox: readonly [number, number, number, number] = [0, 0, 1, 1];
  private cup: V3 = [0, 0, 0];

  /** Null where there is no WebGL. */
  static on(canvas: HTMLCanvasElement): Painter | null {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
    return gl && new Painter(gl);
  }

  private constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.program = this.build(VERTEX, FRAGMENT);
    this.shading = this.build(VERTEX, FLAT);
    this.map = gl.createTexture()!;
    this.depth = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.depth);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.shadow = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadow);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.depth, 0);
    gl.drawBuffers([gl.NONE]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  private build(vertex: string, fragment: string): WebGLProgram {
    const { gl } = this;
    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`Shader: ${gl.getProgramInfoLog(program)}`);
    this.at.set(program, new Map());
    return program;
  }

  private uniform(program: WebGLProgram, name: string): WebGLUniformLocation | null {
    const known = this.at.get(program)!;
    if (!known.has(name)) known.set(name, this.gl.getUniformLocation(program, name));
    return known.get(name)!;
  }

  mesh(shape: Shape): Mesh {
    const { gl } = this;
    const vao = gl.createVertexArray()!;
    const buffer = gl.createBuffer()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(shape.data), gl.STATIC_DRAW);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 36, i * 12);
    }
    gl.bindVertexArray(null);
    return { vao, buffer, count: shape.data.length / 9 };
  }

  free({ vao, buffer }: Mesh): void {
    this.gl.deleteVertexArray(vao);
    this.gl.deleteBuffer(buffer);
  }

  /** The picture laid over the green, where it lies (x, z, width, depth), and the hole cut out of it. */
  lay(picture: HTMLCanvasElement, box: readonly [number, number, number, number], cup: V3): void {
    const { gl } = this;
    this.mapBox = box;
    this.cup = cup;
    gl.bindTexture(gl.TEXTURE_2D, this.map);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
    if (sharp) gl.texParameteri(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(sharp.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number));
  }

  /** Everything in `shaded` throws shadows in every view. */
  draw(views: readonly View[], shaded: readonly Thing[], light: Light, haze: V3, seconds: number): void {
    const { gl } = this;
    const from = unit(light.from);
    const eye: V3 = [light.on[0] + from[0] * 12, light.on[1] + from[1] * 12, light.on[2] + from[2] * 12];
    const sun = parallel(eye, light.on, light.half, 24);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadow);
    gl.viewport(0, 0, SHADOW, SHADOW);
    gl.disable(gl.SCISSOR_TEST);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.shading);
    gl.uniformMatrix4fv(this.uniform(this.shading, 'uCamera'), false, sun);
    for (const t of shaded) if (!t.light) this.put(this.shading, t);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const p = this.program;
    gl.useProgram(p);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.depth);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.map);
    gl.uniform1i(this.uniform(p, 'uMap'), 0);
    gl.uniform1i(this.uniform(p, 'uShadow'), 1);
    gl.uniformMatrix4fv(this.uniform(p, 'uSun'), false, sun);
    gl.uniform3fv(this.uniform(p, 'uFrom'), from);
    gl.uniform3fv(this.uniform(p, 'uHaze'), haze);
    gl.uniform3fv(this.uniform(p, 'uCup'), this.cup);
    gl.uniform4fv(this.uniform(p, 'uMapBox'), this.mapBox);
    gl.uniform1f(this.uniform(p, 'uTime'), seconds);
    gl.enable(gl.SCISSOR_TEST);
    gl.clearColor(...(haze as [number, number, number]), 1);
    for (const { camera, box, things } of views) {
      gl.viewport(box.x, box.y, box.w, box.h);
      gl.scissor(box.x, box.y, box.w, box.h);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix4fv(this.uniform(p, 'uCamera'), false, camera);
      for (const t of things) {
        gl.uniform1i(this.uniform(p, 'uPaint'), PAINTS.indexOf(t.paint ?? 'plain'));
        // A negative alpha says: use the mesh's own colours.
        gl.uniform4f(this.uniform(p, 'uTint'), ...(t.tint ?? ([0, 0, 0] as const)), t.tint ? (t.alpha ?? 1) : -(t.alpha ?? 1));
        this.put(p, t);
      }
    }
    gl.bindVertexArray(null);
  }

  private put(program: WebGLProgram, { mesh, at }: Thing): void {
    this.gl.uniformMatrix4fv(this.uniform(program, 'uPlace'), false, at ?? place([0, 0, 0]));
    this.gl.bindVertexArray(mesh.vao);
    this.gl.drawArrays(this.gl.TRIANGLES, 0, mesh.count);
  }
}
