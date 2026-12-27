// Orthographic measurements in the 1024 x 1536 front/rear atlas.
// Y points down in the patterns, Z toward the front. Output is Y-up in metres.
import fs from 'node:fs'
const pi = Math.PI,
  { sin, cos, abs, exp, sqrt } = Math
const center = 275,
  mirror = 1030
const mix = (a, b, t) => a + (b - a) * t,
  clamp = (a, b, t) => Math.min(b, Math.max(a, t))
const satin = [0.57, 0.055],
  steel = [0.31, 0.45],
  glass = [0.22, 0.31],
  cloth = [0.74, 0.01],
  hair = [0.53, 0.04],
  porcelain = [0.58, 0]
const pieces = new Map()
function group(name, material) {
  if (!pieces.has(name)) pieces.set(name, { name, material, P: [], N: [], U: [], I: [] })
  return pieces.get(name)
}
function vertex(g, p, uv) {
  const [x, y, z] = p
  g.P.push([(x - center) / 800, (1476 - y) / 800, z / 800])
  g.N.push([0, 0, 0])
  g.U.push([(uv[0] + 0.5) / 1024, (uv[1] + 0.5) / 1536])
  return g.P.length - 1
}
function tri(g, a, b, c) {
  const A = g.P[a],
    B = g.P[b],
    D = g.P[c]
  const [x, y, z] = B.map((v, i) => v - A[i]),
    [u, v, w] = D.map((t, i) => t - A[i])
  const n = [y * w - z * v, z * u - x * w, x * v - y * u]
  if (Math.hypot(...n) < 1e-12) return
  for (let j of [a, b, c]) for (let i = 0; i < 3; i++) g.N[j][i] += n[i]
  g.I.push(a, b, c)
}
function smooth(rows, div) {
  let out = []
  for (let i = 0; i < rows.length - 1; i++) {
    const a = rows[Math.max(0, i - 1)],
      b = rows[i],
      c = rows[i + 1],
      d = rows[Math.min(rows.length - 1, i + 2)]
    for (let j = 0; j < div; j++) {
      let t = j / div
      out.push(
        b.map((v, k) => {
          let m = (c[k] - a[k]) * 0.5,
            n = (d[k] - v) * 0.5
          if ((v - a[k]) * (c[k] - v) <= 0) m = 0
          if ((d[k] - c[k]) * (c[k] - v) <= 0) n = 0
          return mix(v, c[k], t * t * (3 - 2 * t)) + t * (1 - t) * ((1 - t) * m - t * n)
        }),
      )
    }
  }
  return [...out, rows.at(-1)]
}
// Each row is height, screen centre, depth centre, half width, half depth.
// Separate UV islands share normals along the side seams.
function loft(name, mat, rows, opt = {}) {
  const g = group(name, mat),
    n = opt.n || 24,
    strips = smooth(rows, opt.div || 3)
  let edges = []
  for (let back of [0, 1]) {
    const start = g.P.length
    for (let i = 0; i < strips.length; i++) {
      let row = strips[i],
        [y, x, z, w, d] = row
      for (let j = 0; j <= n; j++) {
        const a = pi * (j / n - 0.5 + back),
          s = sin(a),
          c = cos(a)
        const p = [x + w * s, y, z + d * c]
        if (opt.shape) opt.shape(p, s, c, row, a)
        const uv = opt.map ? opt.map(p, s, c, row, back, a) : [back ? mirror - p[0] : p[0], p[1]]
        const l = vertex(g, p, uv)
        if (i > 0 && j > 0) {
          tri(g, l - n - 2, l - 1, l - n - 1)
          tri(g, l - 1, l, l - n - 1)
        }
        if (j === 0 || j === n) {
          const k = i * 2 + (j === 0 ? 0 : 1)
          if (!back) edges.push(l)
          else {
            let r = edges[k ^ 1]
            if (!g.join) g.join = []
            g.join.push([l, r])
          }
        }
      }
    }
    for (let end of [0, 1]) {
      const off = start + end * (strips.length - 1) * (n + 1)
      for (let j = 1; j < n; j++)
        if (end) tri(g, off, off + j + 1, off + j)
        else tri(g, off, off + j, off + j + 1)
    }
  }
}
function oval(name, mat, x, y, z, w, h, d, map, steps = 12, n = 14) {
  const rows = Array.from({ length: steps + 1 }, (_, i) => {
    let a = 0.015 + ((pi - 0.03) * i) / steps
    return [y - h * cos(a), x, z, w * sin(a), d * sin(a)]
  })
  loft(name, mat, rows, { n, div: 1, map })
}
const spot = (x, y) => () => [x, y]
const front = (p) => [p[0], p[1]]
function pair(s) {
  return (rows) => rows.map(([y, x, z, w, d]) => [y, center + s * x, z, w, d])
}
function central(rows) {
  return rows.map(([y, w, z, d]) => [y, center, z, w, d])
}
const gauss = (x, y, a, b) => exp(-((x * x) / a / a + (y * y) / b / b))
// Face: recessed eye sockets, cheek planes, nose bridge, tip, lips and tapered chin.
loft(
  'Face',
  porcelain,
  central([
    [102, 4, 0, 10],
    [123, 48, 3, 53],
    [159, 58, 5, 68],
    [187, 55, 8, 66],
    [210, 51, 13, 60],
    [230, 43, 20, 50],
    [246, 29, 33, 34],
    [256, 14, 46, 16],
    [259, 5, 52, 5],
  ]),
  {
    n: 62,
    div: 8,
    shape(p, s, c) {
      if (c <= 0) return
      let x = p[0] - 273,
        y = p[1],
        u = abs(x)
      p[2] +=
        c *
        (9 * gauss(x, y - 200, 8, 24) +
          9 * gauss(x, y - 211, 10, 7) +
          5 * gauss(x, y - 230, 15, 5) -
          6 * gauss(u - 24, y - 182, 15, 11) +
          5 * gauss(u - 28, y - 205, 19, 14) +
          4 * gauss(x, y - 247, 12, 8))
    },
    map: (p, s, c, r, b) => (b ? [754 + 50 * s, 177] : [p[0], Math.min(p[1], 256)]),
  },
)
loft(
  'Neck',
  porcelain,
  central([
    [208, 30, 4, 32],
    [249, 34, 4, 35],
    [280, 33, 1, 39],
    [310, 51, 0, 43],
  ]),
  { map: (p, u) => [219 + 14 * u, 745] },
)
loft(
  'Collar',
  satin,
  central([
    [255, 36, 0, 39],
    [264, 39, 0, 41],
    [278, 39, 0, 40],
    [299, 42, 0, 45],
    [310, 48, 0, 45],
  ]),
  { map: (p, u) => [275 + 32 * u, clamp(267, 302, p[1])] },
)
loft(
  'Flight jacket',
  cloth,
  central([
    [289, 38, -2, 40],
    [304, 77, 0, 50],
    [322, 106, 0, 62],
    [345, 109, 0, 73],
    [386, 100, 6, 89],
    [404, 96, 7, 90],
    [424, 88, 7, 85],
    [457, 80, 4, 75],
    [480, 72, 3, 67],
    [498, 69, 2, 63],
  ]),
  {
    n: 42,
    div: 4,
    shape(p, s, c) {
      p[1] -= Math.max(0, c) * clamp(0, 1, (p[1] - 371) / 122) * 82
      p[2] += Math.max(0, c) * gauss(abs(p[0] - 275) - 43, p[1] - 390, 28, 45) * 9
    },
  },
)
loft(
  'Iridescent cuirass',
  glass,
  central([
    [389, 86, 4, 84],
    [420, 83, 4, 81],
    [455, 77, 1, 73],
    [498, 66, 0, 62],
    [519, 68, 0, 61],
    [557, 84, -1, 69],
    [592, 107, -2, 79],
    [619, 111, -4, 83],
    [655, 92, -7, 81],
    [684, 66, -8, 74],
    [710, 24, -3, 53],
    [714, 7, 0, 39],
  ]),
  { n: 36, div: 4 },
)
// Front opening, first and second rows of the pleated overskirt.
for (let s of [-1, 1]) {
  const R = pair(s)
  loft(
    'Belt',
    steel,
    R([
      [540, 80, 25, 6, 10],
      [555, 80, 35, 12, 21],
      [578, 79, 46, 25, 24],
      [593, 68, 58, 33, 21],
      [607, 62, 69, 24, 14],
      [614, 51, 71, 10, 6],
    ]),
    { map: front },
  )
  loft(
    'Sleeves',
    cloth,
    R([
      [308, 96, 0, 1, 9],
      [319, 99, 0, 25, 34],
      [340, 104, 0, 34, 43],
      [374, 111, 0, 38, 47],
      [412, 119, -4, 38, 47],
      [468, 132, -5, 50, 53],
      [517, 138, -4, 52, 59],
      [556, 154, 2, 58, 63],
      [585, 165, 11, 56, 66],
      [609, 168, 13, 49, 60],
      [626, 171, 17, 50, 65],
      [646, 185, 22, 55, 66],
      [666, 190, 27, 48, 52],
      [685, 193, 31, 34, 37],
      [695, 194, 33, 21, 30],
    ]),
    {
      n: 28,
      div: 4,
      shape(p, u, c, row, a) {
        let fold = clamp(0, 1, (p[1] - 440) / 130) * (2 * sin(a * 7 + p[1] / 29) + 3 * sin(a * 3 + p[1] / 8))
        p[2] += c * fold
      },
      map(p, u, c, r, b) {
        const edge = clamp(0, 1, (p[1] - 525) / 55)
        let x = r[1] + u * r[3] * 0.91 - s * (2 + 9 * edge)
        return [b ? mirror - x - 5 : x, p[1]]
      },
    },
  )
  loft(
    'Cuffs',
    satin,
    R([
      [667, 193, 32, 28, 33],
      [686, 195, 34, 26, 31],
      [707, 201, 36, 23, 26],
      [724, 206, 40, 23, 25],
      [732, 206, 41, 20, 21],
    ]),
    { map: (p, u, c, r) => [r[1] + u * 17 - s * 8, p[1] - 4] },
  )
  loft(
    'Palms',
    steel,
    R([
      [720, 206, 40, 15, 16],
      [740, 207, 42, 17, 17],
      [761, 213, 45, 20, 15],
      [775, 216, 47, 19, 14],
      [785, 220, 47, 12, 11],
    ]),
    { map: (p, u, c, r) => [r[1] + u * 10 - s * 5, p[1]] },
  )
  for (let i = 0; i < 4; i++) {
    let h = [-5, 0, -3, -12][i],
      depth = 61 - 10 * i,
      o = 4 - i * 3
    loft(
      'Articulated digits',
      steel,
      R([
        [772, 222 + o, depth, 5, 5],
        [785, 222 + o, depth, 5.5, 5],
        [803 + h / 3, 220 + o, depth, 4.6, 4.8],
        [821 + h * 0.6, 214 + o, depth, 4.5, 4.3],
        [840 + h, 201 + o, depth, 3.8, 4],
        [845 + h, 198 + o, depth, 1, 2],
      ]),
      {
        n: 9,
        div: 2,
        map(p, u, c) {
          return [47 + clamp(0, 22, (p[1] - 792) ** 2 * 0.009) + u * 3, p[1]]
        },
      },
    )
    for (let [y, x] of [
      [783, 222],
      [803 + h / 3, 220],
      [821 + h * 0.6, 214],
    ])
      oval('Knuckles', steel, 275 + s * (x + o), y, depth, 5.2, 3.7, 5.2, spot(225, 1324), 6, 7)
  }
  loft(
    'Thumbs',
    steel,
    R([
      [741, 201, 49, 5, 6],
      [756, 201, 58, 8, 8],
      [772, 200, 62, 6, 7],
      [796, 201, 66, 5, 5],
      [805, 201, 68, 2, 2],
    ]),
    { n: 12, map: front },
  )
  // Legs, straps, shin guards and soles
  loft(
    'Legs',
    porcelain,
    R([
      [585, 53, -10, 47, 48],
      [621, 59, -11, 60, 74],
      [675, 62, -4, 64, 76],
      [715, 65, -3, 63, 70],
      [771, 65, 0, 60, 65],
      [821, 65, 4, 55, 59],
      [875, 65, 7, 47, 53],
      [930, 65, 12, 40, 43],
      [979, 65, 13, 36, 39],
      [1000, 66, 7, 34, 35],
    ]),
    {
      n: 32,
      div: 3,
      map(p, u, c, r, b) {
        let x = 275 + s * (65 + clamp(-43, s < 0 ? 40 : 23, s * u * r[3]))
        return [x, clamp(716, s < 0 ? 817 : 855, p[1])]
      },
    },
  )
  let start = s < 0 ? 820 : 870
  loft(
    s < 0 ? 'Porcelain stocking' : 'Holographic stocking',
    s < 0 ? satin : glass,
    R([
      [start, 65, 5, s < 0 ? 56 : 49, s < 0 ? 61 : 56],
      [904, 65, 11, 45, 49],
      [956, 64, 13, 39, 43],
      [987, 65, 12, 37, 42],
      [1006, 68, 7, 35, 39],
      [1049, 74, -7, 38, 42],
      [1092, 76, -14, 40, 44],
      [1129, 75, -12, 37, 41],
      [1174, 74, -8, 30, 33],
      [1220, 74, -3, 25, 27],
      [1276, 73, 3, 22, 26],
      [1300, 73, 3, 21, 24],
    ]),
    {
      n: 26,
      div: 4,
      map(p, u, c, r, b) {
        const y = p[1],
          k = gauss(0, y - 964, 1, 77),
          h = gauss(0, y - 1092, 1, 68)
        const x = 275 + s * (74 - 16 * k + 3 * h - 7 * gauss(0, y - 873, 1, 48)) + u * r[3] * 0.61
        return [b ? 755 - s * (73 - 15 * k + 4 * h) - u * r[3] * 0.55 : x, y]
      },
    },
  )
  for (const [y, w, d] of s < 0
    ? [
        [775, 61, 66],
        [830, 56, 61],
      ]
    : [
        [877, 50, 55],
        [896, 48, 52],
      ]) {
    loft(
      'Fastenings',
      steel,
      R([
        [y - 7, 65, 5, w, d],
        [y - 5, 65, 5, w + 1, d + 2],
        [y + 5, 65, 5, w + 1, d + 2],
        [y + 7, 65, 5, w, d],
      ]),
      { n: 24, div: 1, map: (p, u, c, r, b) => [b ? mirror - p[0] : p[0], p[1]] },
    )
  }
  loft(
    'Greaves',
    steel,
    R([
      [1163, 74, -9, 30, 34],
      [1181, 74, -6, 30, 34],
      [1224, 74, -3, 26, 30],
      [1260, 74, 0, 24, 28],
      [1292, 73, 3, 26, 33],
      [1333, 72, 6, 29, 36],
    ]),
    {
      shape(p, u, c) {
        p[1] += Math.max(0, c) * Math.max(0, 1 - (p[1] - 1163) / 54) * 36
      },
      map: (p, u, c, r, b) => [b ? 755 - s * 72 - u * 18 : 275 + s * 74 + u * 18, p[1]],
    },
  )
  loft(
    'Boots',
    satin,
    R([
      [1270, 73, 3, 21, 30],
      [1292, 73, 0, 30, 39],
      [1317, 72, 2, 32, 43],
      [1341, 72, 3, 36, 48],
      [1371, 71, 13, 40, 60],
      [1399, 70, 25, 44, 74],
      [1421, 69, 33, 42, 84],
      [1443, 68, 40, 46, 94],
      [1454, 68, 41, 48, 95],
      [1470, 68, 41, 49, 96],
      [1476, 68, 41, 45, 92],
    ]),
    {
      n: 32,
      div: 3,
      map(p, u, c, r, b) {
        let x = r[1] + u * r[3] * (0.83 - 0.39 * gauss(0, p[1] - 1313, 1, 38))
        return [b ? mirror - x : x, Math.min(p[1], 1473)]
      },
    },
  )
  for (let i of [-1, 1]) oval('Crystal toes', glass, 275 + s * 67 + 17 * i, 1398, 91, 17, 18, 19, front)
  oval('Ankle hinge', steel, 275 + s * 101, 1280, 2, 8, 19, 19, spot(225, 1324))
  oval('Ankle hinge', glass, 275 + s * 107, 1280, 2, 5, 14, 14, spot(173, 1343))
  oval('Boot motor', steel, 275 + s * 109, 1363, -4, 9, 36, 37, spot(224, 1390))
  oval('Boot motor', glass, 275 + s * 114, 1363, -4, 7, 28, 29, spot(173, 1343))
  oval('Boot motor', glass, 275 + s * 119, 1363, -4, 4, 16, 17, spot(220, 1396))
}
// Wrap the open skirt around the hips rather than closing its front with a disk.
for (let layer of [0, 1]) {
  const g = group('Dichroic pleats', glass)
  for (let [from, to, n, back] of [
    [0.76 + layer * 0.05, pi / 2, 36, false],
    [pi / 2, 1.5 * pi, 120, true],
    [1.5 * pi, pi * 2 - 0.76 - layer * 0.05, 36, false],
  ])
    for (let j = 0; j <= 16; j++)
      for (let i = 0; i <= n; i++) {
        const t = j / 16,
          a = mix(from, to, i / n)
        const fold = (sin(29 * a) * 5 + sin(58 * a) * 1.3) * t
        const w = 104 + t * 68 + fold + layer * 7
        const x = 275 + sin(a) * w,
          z = (86 + t * 58 + fold + layer * 9) * cos(a) - 8
        const y = 578 + t * (296 - 51 * layer - Math.max(0, cos(a)) * 45 - 14 * sin(a) ** 2 + 3 * cos(29 * a))
        const u = back
          ? 755 - sin(a) * (72 + t * 84)
          : 275 + Math.sign(sin(a)) * (88 + t * 22 + (abs(sin(a)) - 0.68) * (19 + 131 * t))
        const l = vertex(g, [x, y, z], [u, back ? 601 + t * (242 - 28 * sin(a) ** 2) : Math.min(823, y)])
        if (i && j) {
          tri(g, l - n - 2, l - 1, l - n - 1)
          tri(g, l - 1, l, l - n - 1)
        }
      }
}
// Swept crown, separate fringe, headset and translucent ear inserts
loft(
  'Crown',
  hair,
  central([
    [79, 6, -14, 10],
    [85, 32, -14, 40],
    [100, 54, -13, 62],
    [122, 66, -11, 75],
    [153, 73, -9, 80],
    [182, 74, -12, 78],
    [220, 68, -19, 69],
    [249, 56, -23, 54],
    [276, 30, -21, 34],
  ]),
  {
    n: 46,
    div: 5,
    shape(p, s, c, r) {
      if (c > 0) p[1] -= Math.pow(c, 0.53) * clamp(0, 1, (r[0] - 115) / 160) * 128
    },
    map(p, s, c, r, b) {
      return [b ? mirror - p[0] : p[0], Math.max(83, p[1])]
    },
  },
)
loft(
  'Forelock',
  hair,
  [
    [94, 258, 41, 3, 7],
    [115, 261, 53, 18, 14],
    [142, 272, 66, 23, 10],
    [159, 281, 73, 23, 9],
    [175, 294, 75, 15, 7],
    [188, 307, 70, 6, 6],
    [192, 312, 69, 1, 1],
  ],
  { map: front },
)
for (let s of [-1, 1]) {
  const R = pair(s)
  loft(
    'Ears',
    steel,
    R([
      [34, 88, -12, 2, 3],
      [47, 86, -10, 7, 9],
      [72, 79, -8, 16, 16],
      [100, 71, -5, 25, 20],
      [128, 73, -6, 21, 17],
      [149, 78, -7, 11, 11],
    ]),
    {
      n: 20,
      div: 4,
      map(p, u, c, r, b) {
        let x = p[0] - u * 2 - s * 2
        return [b ? mirror - x : x, p[1] + 1]
      },
    },
  )
  loft(
    'Ear insets',
    glass,
    R([
      [48, 87, 1, 1, 1],
      [80, 78, 7, 10, 5],
      [106, 74, 13, 16, 5],
      [128, 77, 11, 9, 3],
      [136, 77, 9, 3, 2],
    ]),
    { map: front },
  )
  oval('Headphones', steel, 275 + s * 79, 178, -3, 17, 50, 45, (p, u, c, r, b) => [
    b ? mirror - p[0] : p[0],
    p[1],
  ])
  oval('Ear disks', glass, 275 + s * 95, 175, -4, 9, 20, 26, (p, u, c, r, b) => [
    b ? mirror - p[0] : p[0],
    p[1],
  ])
  oval('Ear disks', steel, 275 + s * 92, 203, -5, 8, 13, 14, front)
  oval('Receiver', steel, 275 + s * 93, 174, -3, 9, 30, 31, spot(219, 1390))
  oval('Receiver', glass, 275 + s * 99, 174, -3, 7, 25, 26, spot(167, 1340))
  oval('Receiver', glass, 275 + s * 103, 174, -3, 6, 18, 19, spot(194, 1394))
  for (let i = 0; i < 12; i++) {
    const a = (pi * i) / 6
    oval(
      'Receiver trim',
      steel,
      275 + s * 104,
      174 + 22 * cos(a),
      -3 + 22 * sin(a),
      2.6,
      2.1,
      2.1,
      spot(202, 1396),
      6,
      7,
    )
  }
  for (let i = 0; i < 7; i++) {
    const f = i / 6
    loft(
      'Temple layers',
      hair,
      R([
        [107, 42 + f * 10, 34, 2, 2],
        [145, 51 + f * 8, 45, 3, 3],
        [190, 48 + f * 11, 46, 2, 2],
        [238, 45 + f * 14, 44, 2, 2],
        [280, 49 + f * 16, 51, 1.5, 2],
        [325 - i * 6, 57 + f * 19, 61, 0.2, 0.3],
      ]),
      { n: 6, map: (p, u) => [724 + i * 9 + 2 * u, p[1]] },
    )
  }
  loft(
    'Face framing locks',
    hair,
    R([
      [112, 45, 29, 6, 7],
      [151, 55, 42, 12, 17],
      [190, 53, 46, 9, 16],
      [224, 51, 46, 7, 11],
      [258, 49, 49, 6, 9],
      [291, 52, 61, 6, 7],
      [320, 59, 71, 4, 4],
      [349, 76, 74, 0.6, 1],
    ]),
    { map: front },
  )
  // Physical, overlapping long locks. The rear texture supplies the surface under the jacket.
  for (let i = 0; i < 9; i++) {
    const t = i / 8,
      h = 1110 - 48 * t + 61 * sin(i * 4),
      z = -102 - 27 * cos(i * 2.2)
    loft(
      'Tresses',
      hair,
      R([
        [125, 27 + t * 22, -40, 12, 14],
        [203, 24 + t * 47, -64, 21, 25],
        [304, 15 + t * 76, -86, 23, 27],
        [425, 18 + t * 99, z - 6, 29, 26],
        [553, 11 + t * 131, z - 39, 30, 27],
        [680, 17 + t * 146, z - 68, 24, 28],
        [801, 17 + t * 157, z - 69, 21, 25],
        [894, 14 + t * 157, z - 56, 22, 22],
        [942, 12 + t * 169, z - 32 + 9 * sin(i), 18, 20],
        [h - 46, 8 + t * 144, z - 17, 10, 12],
        [h, 8 + t * 134 + 18 * sin(i), z, 0.25, 0.3],
      ]),
      {
        n: 12,
        div: 4,
        shape(p, u, c, r) {
          p[0] += s * clamp(0, 1, (p[1] - 350) / 600) * 13 * sin(p[1] * 0.023 + i * 1.72)
        },
        map(p, u, c, r, b) {
          return [755 - s * (8 + t * 32 + u * 11 + 4 * sin(i + p[1] * 0.012)), 128 + (p[1] - 125) * 0.3]
        },
      },
    )
  }
  // Slim individual flyaways cross the outer silhouette and separate at the tips.
  for (let i = 0; i < 24; i++) {
    const h = 1010 + 112 * sin(i * 28.29),
      z = -124 + 48 * sin(2.4 * i),
      w = 0.45 + (i % 5) * 0.53
    const f = i / 23
    let rows = []
    for (let j = 0; j <= 32; j++) {
      let t = j / 32,
        y = 155 + t * (h - 155),
        off = Math.sin(t * pi)
      let x =
        53 +
        122 * sin(t * 1.98) +
        26 * sin(i * 6.92 + t * 8) * t +
        (f - 0.5) * 53 * t +
        15 * sin(i + t * 21) * t
      let r = w * (0.06 + sqrt(off))
      rows.push([y, x, z * (0.37 + 0.86 * off + 0.38 * t) + 22 * sin(t * 14 + i), r, r])
    }
    loft('Hair filaments', hair, R(rows), {
      div: 1,
      n: 4,
      map: (p) => [743 + 34 * sin(i * 2.77), 122 + 0.28 * p[1]],
    })
  }
}
// Long back locks between the two fans.
loft(
  'Back fall',
  hair,
  central([
    [116, 38, -56, 31],
    [207, 65, -72, 32],
    [349, 71, -109, 37],
    [468, 53, -136, 31],
    [560, 16, -172, 10],
  ]),
  { map: (p, s, c, r, b) => [755 + 50 * s, clamp(130, 432, p[1])] },
)
// Export a single glTF scene, one material per part and a shared embedded PNG.
const doc = {
  asset: { version: '2.0', generator: 'Aurora studio' },
  scene: 0,
  scenes: [{ nodes: [] }],
  nodes: [],
  meshes: [],
  materials: [],
  textures: [{ source: 0 }],
  images: [],
  accessors: [],
  bufferViews: [],
}
const buffers = []
let size = 0
function view(bytes) {
  let id = doc.bufferViews.length
  doc.bufferViews.push({ buffer: 0, byteOffset: size, byteLength: bytes.length })
  const pad = Buffer.alloc((4 - (bytes.length % 4)) % 4)
  buffers.push(bytes, pad)
  size += bytes.length + pad.length
  return id
}
function accessor(a, type) {
  const index = type === 'SCALAR'
  const data = index ? new Uint32Array(a) : new Float32Array(a.flat())
  if (!data.every(Number.isFinite)) throw Error('Nonfinite coordinate')
  const info = {
    bufferView: view(Buffer.from(data.buffer)),
    componentType: index ? 5125 : 5126,
    count: a.length,
    type,
  }
  if (type === 'VEC3')
    for (let op of ['min', 'max'])
      info[op] = [0, 1, 2].map((k) =>
        a.reduce((b, x) => Math[op](b, Math.fround(x[k])), Math.fround(a[0][k])),
      )
  return doc.accessors.push(info) - 1
}
let triangles = 0
for (let {
  name,
  material: [roughnessFactor, metallicFactor],
  P,
  N,
  U,
  I,
  join = [],
} of pieces.values()) {
  for (let [a, b] of join) N[a] = N[b] = N[a].map((x, i) => x + N[b][i])
  N = N.map((n) => {
    let l = Math.hypot(...n)
    return l ? n.map((x) => x / l) : [0, 1, 0]
  })
  let id = doc.meshes.length
  doc.materials.push({
    name,
    doubleSided: true,
    pbrMetallicRoughness: { baseColorTexture: { index: 0 }, roughnessFactor, metallicFactor },
  })
  doc.meshes.push({
    name,
    primitives: [
      {
        attributes: {
          POSITION: accessor(P, 'VEC3'),
          NORMAL: accessor(N, 'VEC3'),
          TEXCOORD_0: accessor(U, 'VEC2'),
        },
        material: id,
        indices: accessor(I, 'SCALAR'),
      },
    ],
  })
  doc.nodes.push({ name, mesh: id })
  doc.scenes[0].nodes.push(id)
  triangles += I.length / 3
}
doc.images.push({ mimeType: 'image/png', bufferView: view(fs.readFileSync('studio/atlas.png')) })
doc.buffers = [{ byteLength: size }]
const json = JSON.stringify(doc),
  header = Buffer.from(json.padEnd(Math.ceil(json.length / 4) * 4))
function words(...a) {
  return Buffer.from(new Uint32Array(a).buffer)
}
fs.writeFileSync(
  'renders/aurora-studio.glb',
  Buffer.concat([
    words(0x46546c67, 2, 28 + header.length + size, header.length, 0x4e4f534a),
    header,
    words(size, 0x004e4942),
    ...buffers,
  ]),
)
console.log(doc.meshes.length, 'meshes,', triangles, 'triangles')
