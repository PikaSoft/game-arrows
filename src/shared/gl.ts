/** Small WebGL 2 helpers shared by the games that draw in 3D. */

type V3 = [number, number, number];

/** Compile and link a shader pair. */
export function program(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const p = gl.createProgram()!;
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new Error(gl.getAttachedShaders(p)!.map((s) => gl.getShaderInfoLog(s)).join('\n') || 'Shader link failed');
  }
  return p;
}

/** A matrix (columns first) from three rows of [x, y, z, offset] and one for w. */
export const matrix = (rows: number[][]): Float32Array => new Float32Array([0, 1, 2, 3].flatMap((c) => rows.map((r) => r[c])));
/** One row for matrix(): how far a point lies along `dir` from `at`, times k. */
export const row = (dir: V3, at: V3, k: number, add = 0): number[] => [dir[0] * k, dir[1] * k, dir[2] * k, -(dir[0] * at[0] + dir[1] * at[1] + dir[2] * at[2]) * k + add];
