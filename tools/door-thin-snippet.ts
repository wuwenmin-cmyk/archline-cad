/*
 * 尺间 · Thin 门样式片段
 *
 * 注意：这是 build() 内部的片段，不是独立模块。
 * 单独用 VS Code 打开时，最后一行的 return 会报
 * “A 'return' statement can only be used within a function body”，这是正常的。
 * 粘进 build() 后就不报错；不要删掉最后一行。
 *
 * 放到：
 *   opencalque-src/opencalque-main/packages/ext-architecture/src/openings.ts
 *   build() 内，`if (type === 'Single' && style === 'Thin') { ... }` 里。
 *
 * 这是在现有代码基础上抽出参数后的版本，只改数字就能微调门套位置。
 */

// 门套：左侧偏移、右侧偏移、统一前后偏移、墙面
const JX_LEFT = -52   // 左门套沿 X 偏移：正数向右，负数向左
const JX_RIGHT = 75   // 右门套沿 X 偏移
const JY = 0          // 两个门套沿 Y 偏移：正数向 +Y，负数向 -Y
const SIDE = 1        // 1 = 当前墙面；-1 = 墙的另一面
// 'outside' 从墙面往外；'inside' 从墙面往墙里；'through' 贯穿整个墙厚
const WALL_MODE = 'outside' as 'outside' | 'inside' | 'through'

// 门套尺寸
const JW = 75         // 宽（沿门洞）
const JD = 122        // 深（垂直墙面）
const ND = 24         // 顶部缺口深
const NH = 35         // 顶部缺口高

// 门扇 / 把手
const T = 44          // 门扇厚
const GAP = 27        // 把手离门扇侧面的间距
const HR = 25         // 把手半径
const ALONG = 79      // 沿门扇方向：正数向铰链内收，负数向自由端外移

const hingePoint = pt(0, h)
const tip = arcPoints(hingePoint, w, open, open, 1)[0]
const ux = (tip.x - hingePoint.x) / w
const uy = (tip.y - hingePoint.y) / w
const nx = -uy
const ny = ux

/**
 * 一个门套块：矩形，靠门洞一侧的顶部切一个缺口。
 * x   = 门洞端点（左 0，右 w）
 * dir = +1 左门套，-1 右门套
 * jx  = 这个门套沿 X 的偏移
 */
const jamb = (x: number, dir: 1 | -1, jx = 0): Primitive[] => {
  const xo = x + jx
  const xi = xo + dir * JW
  const xn = xi - dir * ND
  const face = SIDE * h
  const y0 = (WALL_MODE === 'through' ? -h : face) + JY
  const dirY = WALL_MODE === 'inside' ? -SIDE : SIDE
  const depth = WALL_MODE === 'through' ? 2 * h : JD

  return [outline([
    pt(xo, y0),
    pt(xn, y0),
    pt(xn, y0 + dirY * NH),
    pt(xi, y0 + dirY * NH),
    pt(xi, y0 + dirY * depth),
    pt(xo, y0 + dirY * depth),
  ], THIN)]
}

let thin: Primitive[] = [
  // 左右门套
  ...jamb(0, 1, JX_LEFT),
  ...jamb(w, -1, JX_RIGHT),

  // 细门扇
  outline([
    pt(hingePoint.x + nx * T / 2, hingePoint.y + ny * T / 2),
    pt(tip.x + nx * T / 2, tip.y + ny * T / 2),
    pt(tip.x - nx * T / 2, tip.y - ny * T / 2),
    pt(hingePoint.x - nx * T / 2, hingePoint.y - ny * T / 2),
  ], THIN),

  // 虚线开启弧
  line(arcPoints(hingePoint, w, 0, open), { strokeWidth: 0.5, dash: OPEN }),

  // 自由端两个圆把手：沿门扇收进 ALONG，横向偏移 T/2 + GAP
  circle(tip.x - ux * ALONG + nx * (T / 2 + GAP), tip.y - uy * ALONG + ny * (T / 2 + GAP), HR, THIN),
  circle(tip.x - ux * ALONG - nx * (T / 2 + GAP), tip.y - uy * ALONG - ny * (T / 2 + GAP), HR, THIN),
]

if (hinge === 'Right') thin = mirrorAlong(thin, w)
return flip ? mirrorAcross(thin) : thin
