// The same indexed triangles drive WebGL and the CPU depth-buffer fallback.
// Each vertex contains position, surface normal, UV, roughness and metallic.
globalThis.AuroraRenderer = (() => {
  const rad = Math.PI / 180
  async function unpack(base64) {
    const compressed = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
    const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'))
    const buffer = await new Response(stream).arrayBuffer()
    const sections = []
    let cursor = 0
    while (cursor < buffer.byteLength) {
      const header = new DataView(buffer, cursor, 12)
      const length = header.getUint32(0, true),
        count = header.getUint16(4, true)
      const mask = header.getUint16(6, true)
      const rough = header.getUint16(8, true) / 65535,
        metal = header.getUint16(10, true) / 65535
      cursor += 12
      const packed = new Int16Array(buffer, cursor, count * 8)
      cursor += packed.byteLength
      const indices = new Uint16Array(buffer, cursor, length)
      cursor += indices.byteLength
      for (let j = 1; j < length; j++) indices[j] += indices[j - 1]
      const verts = new Float32Array(count * 10)
      for (let i = 0; i < count; i++) {
        for (let k = 0; k < 8; k++) verts[i * 10 + k] = packed[i * 8 + k] / 32767
        verts[i * 10 + 8] = rough
        verts[i * 10 + 9] = metal
      }
      sections.push({ mask, count, verts, indices })
    }
    return sections
  }

  function combine(sections, bit) {
    const parts = sections.filter((p) => p.mask & bit)
    const verts = new Float32Array(parts.reduce((n, p) => n + p.verts.length, 0))
    const indices = new Uint32Array(parts.reduce((n, p) => n + p.indices.length, 0))
    let base = 0,
      offset = 0
    for (const part of parts) {
      verts.set(part.verts, base * 10)
      for (const index of part.indices) indices[offset++] = index + base
      base += part.count
    }
    return { verts, indices }
  }

  const vs = `#version 300 es
    layout(location=0) in vec3 position;
    layout(location=1) in vec3 normal;
    layout(location=2) in vec2 uv;
    layout(location=3) in vec2 finish;
    uniform mat3 rotation;
    uniform vec2 offset;
    uniform vec2 projection;
    out vec3 n;
    out vec2 texcoord;
    out vec2 surface;
    void main(){
      vec3 p=rotation*(position+vec3(0.,offset.y,0.));
      p.x+=offset.x;
      gl_Position=vec4(p.xy*projection,-p.z*.33,1.-p.z/7.);
      texcoord=uv;
      n=rotation*normal;
      surface=finish;
    }`
  const fs = `#version 300 es
    precision highp float;
    uniform sampler2D atlas;
    uniform bool clay;
    in vec3 n;
    in vec2 texcoord;
    in vec2 surface;
    out vec4 pixel;
    void main(){
      vec3 N=normalize(n);
      if(N.z<0.)N=-N;
      float rough=clay?.68:surface.x;
      float metallic=clay?0.:surface.y;
      vec3 key=normalize(vec3(-.60,.76,.87));
      vec3 fill=normalize(vec3(.82,.31,.52));
      vec3 V=vec3(0.,0.,1.);
      float k=max(0.,dot(N,key));
      float f=max(0.,dot(N,fill));
      float rim=pow(1.-clamp(N.z,0.,1.),3.);
      float spec=pow(max(0.,dot(N,normalize(key+V))),mix(95.,12.,rough));
      float bounce=pow(max(0.,dot(N,normalize(fill+V))),55.);
      vec3 albedo=texture(atlas,texcoord).rgb;
      vec3 light=vec3(.69,.69,.74)+k*vec3(.30,.29,.26)+f*vec3(.12,.14,.18);
      vec3 base=clay?vec3(.83,.85,.94)*(.47+.46*k+.22*f):albedo*light;
      vec3 sheen=mix(vec3(1.),albedo,metallic)*(spec+.53*bounce)*(.025+.21*metallic+.09*(1.-rough));
      pixel=vec4(base+sheen+vec3(.12,.16,.22)*rim,1.);
    }`

  function hardware(gl, mesh, texture) {
    const program = gl.createProgram()
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
    ]) {
      const shader = gl.createShader(type)
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
      gl.attachShader(program, shader)
      gl.deleteShader(shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
    gl.useProgram(program)
    const uniform = (name) => gl.getUniformLocation(program, name)
    const rotation = uniform('rotation'),
      offset = uniform('offset'),
      projection = uniform('projection'),
      clay = uniform('clay')
    for (const [target, data] of [
      [gl.ARRAY_BUFFER, mesh.verts],
      [gl.ELEMENT_ARRAY_BUFFER, mesh.indices],
    ]) {
      gl.bindBuffer(target, gl.createBuffer())
      gl.bufferData(target, data, gl.STATIC_DRAW)
    }
    for (const [loc, size, start] of [
      [0, 3, 0],
      [1, 3, 12],
      [2, 2, 24],
      [3, 2, 32],
    ]) {
      gl.enableVertexAttribArray(loc)
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 40, start)
    }
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.enable(gl.DEPTH_TEST)
    gl.clearColor(0, 0, 0, 0)
    return (camera) => {
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      gl.uniformMatrix3fv(rotation, false, camera.matrix)
      gl.uniform2f(offset, camera.dx, camera.dy)
      gl.uniform2f(projection, (2 * camera.scale) / camera.w, (2 * camera.scale) / camera.h)
      gl.uniform1i(clay, camera.clay ? 1 : 0)
      gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_INT, 0)
    }
  }

  // Software path for embedded browsers with GPU acceleration disabled.
  // Cache transformed vertices, color and depth storage between frames.
  function software(canvas, mesh, texture) {
    const ctx = canvas.getContext('2d')
    const image = document.createElement('canvas')
    const tw = (image.width = texture.naturalWidth),
      th = (image.height = texture.naturalHeight)
    const source = image.getContext('2d')
    source.drawImage(texture, 0, 0)
    const texels = source.getImageData(0, 0, tw, th).data
    const v = mesh.verts,
      indices = mesh.indices,
      vertices = new Float32Array((v.length / 10) * 7)
    let target, depth
    return ({ matrix: m, dx, dy, w, h, scale, clay }) => {
      if (!target || target.width !== w || target.height !== h) {
        target = ctx.createImageData(w, h)
        depth = new Float32Array(w * h)
      }
      const rgba = target.data
      rgba.fill(0)
      depth.fill(-Infinity)
      for (let i = 0, j = 0; i < v.length; i += 10, j += 7) {
        const x = v[i],
          y = v[i + 1] + dy,
          z = v[i + 2]
        const d = m[2] * x + m[5] * y + m[8] * z
        const k = scale / (1 - d / 7)
        vertices[j] = w * 0.5 + (m[0] * x + m[6] * z + dx) * k
        vertices[j + 1] = h * 0.5 - (m[1] * x + m[4] * y + m[7] * z) * k
        vertices[j + 2] = d
        vertices[j + 3] = v[i + 6] * (tw - 1)
        vertices[j + 4] = v[i + 7] * (th - 1)
        const nx = m[0] * v[i + 3] + m[6] * v[i + 5]
        const ny = m[1] * v[i + 3] + m[4] * v[i + 4] + m[7] * v[i + 5]
        const nz = m[2] * v[i + 3] + m[5] * v[i + 4] + m[8] * v[i + 5]
        const sign = nz < 0 ? -1 : 1
        const key = Math.max(0, sign * (-0.46 * nx + 0.58 * ny + 0.67 * nz))
        const fill = Math.max(0, sign * (0.8 * nx + 0.3 * ny + 0.51 * nz))
        vertices[j + 5] = clay ? 0.47 + 0.46 * key + 0.22 * fill : 0.69 + 0.3 * key + 0.13 * fill
        vertices[j + 6] =
          30 * (1 - Math.abs(nz)) ** 3 +
          Math.max(0, sign * (-0.25 * nx + 0.32 * ny + 0.914 * nz)) ** 28 * (16 + v[i + 9] * 55)
      }
      const p = vertices
      for (let i = 0; i < indices.length; i += 3) {
        const a = indices[i] * 7,
          b = indices[i + 1] * 7,
          c = indices[i + 2] * 7
        const x = p[a],
          y = p[a + 1],
          bx = p[b] - x,
          by = p[b + 1] - y,
          cx = p[c] - x,
          cy = p[c + 1] - y
        const det = bx * cy - cx * by
        if (Math.abs(det) < 0.00001) continue
        const x0 = Math.max(0, Math.ceil(Math.min(x, p[b], p[c]))),
          x1 = Math.min(w - 1, Math.max(x, p[b], p[c]))
        const y0 = Math.max(0, Math.ceil(Math.min(y, p[b + 1], p[c + 1]))),
          y1 = Math.min(h - 1, Math.max(y, p[b + 1], p[c + 1]))
        if (x1 < x0 || y1 < y0) continue
        for (let py = y0; py <= y1; py++)
          for (let px = x0; px <= x1; px++) {
            const u = ((px - x) * cy - (py - y) * cx) / det,
              t = ((py - y) * bx - (px - x) * by) / det,
              r = 1 - u - t
            if (u < 0 || t < 0 || r < 0) continue
            const at = py * w + px,
              z = r * p[a + 2] + u * p[b + 2] + t * p[c + 2]
            if (z < depth[at]) continue
            depth[at] = z
            const tx = Math.round(r * p[a + 3] + u * p[b + 3] + t * p[c + 3])
            const ty = Math.round(r * p[a + 4] + u * p[b + 4] + t * p[c + 4])
            const color = (tx + ty * tw) * 4
            const light = r * p[a + 5] + u * p[b + 5] + t * p[c + 5]
            const spec = r * p[a + 6] + u * p[b + 6] + t * p[c + 6]
            rgba[4 * at] = (clay ? 212 : texels[color]) * light + spec
            rgba[4 * at + 1] = (clay ? 217 : texels[color + 1]) * light + spec
            rgba[4 * at + 2] = (clay ? 240 : texels[color + 2]) * (light + 0.035) + spec
            rgba[4 * at + 3] = 255
          }
      }
      ctx.putImageData(target, 0, 0)
    }
  }
  const clampShadow = (sine) => Math.max(0, Math.min(1, 1 + sine * 4))
  function mount(panel, mesh, texture, refresh) {
    let canvas = panel.querySelector('canvas'),
      draw
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true })
    if (gl) {
      try {
        draw = hardware(gl, mesh, texture)
        canvas.addEventListener('webglcontextlost', (event) => event.preventDefault())
        canvas.addEventListener('webglcontextrestored', () => {
          draw = hardware(gl, mesh, texture)
          refresh()
        })
      } catch (error) {
        console.warn(error)
        const next = canvas.cloneNode()
        canvas.replaceWith(next)
        canvas = next
      }
    }
    const gpu = !!draw
    if (!draw) draw = software(canvas, mesh, texture)
    canvas.dataset.engine = gpu ? 'webgl2' : 'cpu'
    canvas.dataset.triangles = mesh.indices.length / 3
    // A soft contact patch follows each skate or boot on the ground plane.
    const shadows = [-1, 1].map(() => {
      const seat = document.createElement('span')
      seat.className = 'contact'
      seat.setAttribute('aria-hidden', 'true')
      panel.prepend(seat)
      return seat
    })
    return (camera) => {
      if (panel.hidden) return
      const { matrix: m, dx, dy, scale } = camera
      for (const [i, shadow] of shadows.entries()) {
        const foot = (i ? 1 : -1) * 0.086
        const base = dy - 0.905
        const z = foot * m[2] + base * m[5] + 0.045 * m[8]
        const k = scale / (1 - z / 7)
        const x = (foot * m[0] + 0.045 * m[6] + dx) * k
        const y = -(foot * m[1] + base * m[4] + 0.045 * m[7]) * k
        shadow.style.width = k * (0.34 + 0.1 * Math.abs(m[6])) + 'px'
        shadow.style.height = k * (0.06 + 0.29 * Math.abs(m[5])) + 'px'
        shadow.style.opacity = clampShadow(m[5])
        shadow.style.transform = 'translate(-50%, -50%) translate(' + x + 'px,' + y + 'px)'
      }
      const quality = gpu ? Math.min(2, Math.max(1.25, devicePixelRatio || 1)) : camera.moving ? 1 : 2
      const budget = gpu ? 3300000 : camera.moving ? 580000 : 1700000
      const ratio = Math.min(quality, Math.sqrt(budget / (panel.clientWidth * panel.clientHeight)))
      const w = Math.max(1, Math.round(panel.clientWidth * ratio)),
        h = Math.max(1, Math.round(panel.clientHeight * ratio))
      if (canvas.width !== w) canvas.width = w
      if (canvas.height !== h) canvas.height = h
      draw({ ...camera, w, h, scale: camera.scale * ratio })
    }
  }
  return async (panels, refresh) => {
    const data = globalThis.auroraData
    const image = new Image()
    image.src = data.texture
    const [sections] = await Promise.all([unpack(data.mesh), image.decode()])
    const views = panels.map((panel) =>
      mount(panel, combine(sections, panel.id === 'original' ? 1 : 2), image, refresh),
    )
    delete globalThis.auroraData
    return ({ angle, tilt, zoom, x, y, height, clay, moving }) => {
      const c = Math.cos(rad * angle),
        s = Math.sin(rad * angle),
        a = Math.cos(rad * tilt),
        b = Math.sin(rad * tilt)
      const matrix = [c, s * b, -s * a, 0, a, b, s, -c * b, c * a]
      const camera = {
        matrix,
        dx: (0.5 - x) * 0.98,
        dy: (y - 0.5) * 1.96,
        scale: (height * zoom) / 1.96,
        clay,
        moving,
      }
      for (const draw of views) draw(camera)
    }
  }
})()
