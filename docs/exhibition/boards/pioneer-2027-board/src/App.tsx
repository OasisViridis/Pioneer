import { useEffect, useState } from 'react'
import './board.css'

const ACCENT = '#D2574A'
const INK = '#1C2330'

const W = 900
const H = 1800
const PAD = 32

type BoardIdentity = {
  name?: string
  studentId?: string
  advisor?: string
  photo?: string
  scoreQr?: string
  workQr?: string
}

function readIdentity(): BoardIdentity {
  if (typeof window === 'undefined') return {}
  const params = new URLSearchParams(window.location.search)
  const pick = (key: string) => params.get(key)?.trim() || undefined
  return {
    name: pick('name'),
    studentId: pick('studentId'),
    advisor: pick('advisor'),
    photo: pick('photo'),
    scoreQr: pick('scoreQr'),
    workQr: pick('workQr'),
  }
}

function useFitScale() {
  const calc = () => Math.min((window.innerWidth - PAD) / W, (window.innerHeight - PAD) / H)
  const [scale, setScale] = useState(calc)
  useEffect(() => {
    const onResize = () => setScale(calc())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return scale
}

function Hex() {
  return (
    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 2.5l8.2 4.75v9.5L12 21.5l-8.2-4.75v-9.5z" />
      <circle cx="12" cy="12" r="3.6" />
    </svg>
  )
}

function Spark({ x, y, size, color = INK, z = 6 }: { x: number; y: number; size: number; color?: string; z?: number }) {
  return <div className="spark" style={{ left: x - size / 2, top: y - size / 2, width: size, height: size, color, zIndex: z }} />
}

function SectionHead({ n, a, b, ml = -6 }: { n: string; a: string; b: string; ml?: number }) {
  return (
    <div className="hd" style={{ marginLeft: ml }}>
      <span className="n2">{n}</span>
      <span className="sl">/</span>
      <span className="l2">
        {a}
        <br />
        {b}
      </span>
    </div>
  )
}

function Moon() {
  // Moon disc in the source image has a radius of ~38% of its width.
  // Large disc that sits over the chevron and the 01 side panels (but under the app window),
  // blending into them so the shapes read as one composite.
  const r = 215
  const size = Math.round(r / 0.38)
  const cx = 880
  const cy = 404
  const mask = `radial-gradient(circle ${r}px at 50% 50%, #000 98%, transparent 100%)`
  const layer = { position: 'absolute', inset: 0, width: '100%', height: '100%', WebkitMaskImage: mask, maskImage: mask } as const
  return (
    <div style={{ position: 'absolute', left: cx - size / 2, top: cy - size / 2, width: size, height: size, zIndex: 3, pointerEvents: 'none' }}>
      <img src="/assets/moon.png" alt="" style={{ ...layer, filter: 'grayscale(1) contrast(1.15) brightness(1.06)', mixBlendMode: 'multiply' }} />
      {/* lifts the crater texture where the moon crosses the dark side strip */}
      <img src="/assets/moon.png" alt="" style={{ ...layer, filter: 'grayscale(1) contrast(1.4)', mixBlendMode: 'soft-light', opacity: 0.55 }} />
      {/* terminator shadow on the lower-left limb */}
      <div style={{ ...layer, background: `radial-gradient(circle ${r}px at 64% 34%, transparent 62%, rgba(28,35,48,.22) 100%)`, mixBlendMode: 'multiply' }} />
    </div>
  )
}

/** Bold red block that bridges the intro column and the app window. */
function RedBlock() {
  return (
    <div style={{ position: 'absolute', left: 206, top: 538, width: 150, height: 86, zIndex: 3, pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', inset: 0, background: ACCENT, mixBlendMode: 'multiply' }} />
      {/* off-register keyline crossing the block */}
      <div style={{ position: 'absolute', left: 12, top: -12, width: 150, height: 86, border: `1.5px solid ${INK}` }} />
      <div style={{ position: 'absolute', left: -2, top: -1, width: 48, height: 7, background: INK }} />
    </div>
  )
}

/** Shared print/drawing texture filters (referenced via url(#id) from SVG and CSS). */
function Textures() {
  // alpha row for a threshold mask: keep pixels where noise R < cut
  const thresh = (k: number, cut: number) => `0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  ${-k} 0 0 0 ${k * cut}`
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <defs>
        {/* riso ink: ragged edges, pin-holes and uneven coverage */}
        <filter id="riso" x="-4%" y="-4%" width="108%" height="108%" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="3" seed="4" result="w" />
          <feDisplacementMap in="SourceGraphic" in2="w" scale="6" xChannelSelector="R" yChannelSelector="G" result="r" />
          <feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="2" seed="9" result="g" />
          <feColorMatrix in="g" type="matrix" values={thresh(18, 0.69)} result="m" />
          <feComposite in="r" in2="m" operator="in" result="c" />
          <feTurbulence type="fractalNoise" baseFrequency="0.012 0.022" numOctaves="2" seed="2" result="b" />
          <feColorMatrix in="b" type="matrix" values="0 0 0 0 1  0 0 0 0 0.96  0 0 0 0 0.92  -1.7 0 0 0 0.95" result="bm" />
          <feComposite in="bm" in2="c" operator="atop" />
        </filter>
        {/* graphite: wobbling, grainy strokes (two seeds for double passes) */}
        {[
          ['pencil', 11, 5],
          ['pencil2', 23, 8],
        ].map(([id, seed, scale]) => (
          <filter key={id} id={String(id)} x="-3%" y="-3%" width="106%" height="106%">
            <feTurbulence type="fractalNoise" baseFrequency="0.018" numOctaves="2" seed={seed} result="w" />
            <feDisplacementMap in="SourceGraphic" in2="w" scale={scale} xChannelSelector="R" yChannelSelector="G" result="d" />
            <feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="1" seed={Number(seed) + 1} result="g" />
            <feColorMatrix in="g" type="matrix" values={thresh(7, 0.62)} result="m" />
            <feComposite in="d" in2="m" operator="in" />
          </filter>
        ))}
        {/* speckled ink fill clipped to the source alpha */}
        <filter id="speck" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="5" result="g" />
          <feColorMatrix in="g" type="matrix" values="0 0 0 0 0.11  0 0 0 0 0.14  0 0 0 0 0.19  -12 0 0 0 6.4" result="ink" />
          <feComposite in="ink" in2="SourceAlpha" operator="in" />
        </filter>
      </defs>
    </svg>
  )
}

function SchoolHeader() {
  return (
    <div className="school-band school-header" aria-hidden="true">
      <img className="band-image" src="/school/header.jpg" alt="" />
    </div>
  )
}

function SchoolFooter({ identity }: { identity: BoardIdentity }) {
  return (
    <div className="school-band school-footer">
      <img className="band-image" src="/school/footer.jpg" alt="" />
      {identity.photo ? <img className="school-photo" src={identity.photo} alt="" /> : null}
      {identity.name || identity.studentId ? (
        <div className="school-field school-name">
          {identity.name ? <span className="school-name-value">{identity.name}</span> : null}
          {identity.studentId ? <span className="school-name-id">学号 {identity.studentId}</span> : null}
        </div>
      ) : null}
      {identity.advisor ? <div className="school-field school-advisor">{identity.advisor}</div> : null}
    </div>
  )
}

function QrSlot({ label, src }: { label: string; src?: string }) {
  return (
    <div style={{ width: 48, textAlign: 'center' }}>
      {src ? (
        <img src={src} alt={`${label}二维码`} style={{ width: 48, height: 48, display: 'block', objectFit: 'contain' }} />
      ) : (
        <svg viewBox="-1 -1 23 23" width="48" height="48" shapeRendering="crispEdges" role="img" aria-label={`${label}二维码占位`}>
          <path fillRule="evenodd" d="M0 0h7v7H0zM1 1v5h5V1zM2 2h3v3H2zM14 0h7v7h-7zM15 1v5h5V1zM16 2h3v3h-3zM0 14h7v7H0zM1 15v5h5v-5zM2 16h3v3H2z" />
          <path d="M9 0h3v1H9zM8 2h2v1H8zM11 3h2v2h-2zM8 5h1v2H8zM10 6h2v1h-2zM0 8h2v1H0zM3 8h3v1H3zM7 8h1v3H7zM9 9h3v1H9zM13 8h2v2h-2zM16 8h1v1h-1zM18 9h3v1h-3zM0 10h1v2H0zM2 11h3v1H2zM5 10h1v2H5zM8 12h2v2H8zM11 11h2v1h-2zM14 12h3v1h-3zM18 12h2v2h-2zM9 15h1v3H9zM11 14h3v1h-3zM12 16h2v2h-2zM15 15h1v3h-1zM17 16h3v1h-3zM10 19h3v1h-3zM14 19h1v2h-1zM17 18h1v3h-1zM19 19h2v1h-2z" />
        </svg>
      )}
      <div style={{ marginTop: 4, fontSize: 10, fontWeight: 600, lineHeight: 1.2, letterSpacing: 0.5 }}>{label}</div>
    </div>
  )
}

function Fig04() {
  const cx = 196
  const cy = 124
  const rays = [0, 30, 90, 150]
  const sketch = (
    <>
      <path d="M0 0L392 238M392 0L0 238" strokeOpacity=".45" />
      <circle cx={cx} cy={cy} r="150" strokeWidth="1.2" />
      <circle cx={cx} cy={cy} r="132" strokeOpacity=".35" />
      <circle cx={cx} cy={cy} r="112" strokeWidth="2.4" />
      <circle cx={cx} cy={cy} r="90" strokeDasharray="5 4" />
      <circle cx={cx} cy={cy} r="62" strokeWidth="1.5" />
      <circle cx={cx} cy={cy} r="34" strokeOpacity=".4" />
      <rect x={cx - 112} y={cy - 112} width="224" height="224" strokeOpacity=".3" />
      {rays.map((a) => {
        const t = (a * Math.PI) / 180
        const dx = Math.cos(t) * 170
        const dy = Math.sin(t) * 170
        return <line key={a} x1={cx - dx} y1={cy - dy} x2={cx + dx} y2={cy + dy} strokeOpacity={a % 90 === 0 ? 0.7 : 0.35} />
      })}
    </>
  )
  return (
    <div className="grid" style={{ position: 'absolute', left: 14, top: 26, width: 392, height: 238, backgroundColor: '#D6E4D3', boxShadow: '0 0 0 1px rgba(28,35,48,.12) inset' }}>
      <img src="/screens/v22-permission-detail.png" alt="V22 权限等待面板" style={{ position: 'absolute', left: 16, top: 36, width: 360, height: 167, objectFit: 'contain', background: '#FDFCFA', border: '1px solid rgba(28,35,48,.35)', boxShadow: '0 1px 0 rgba(255,255,255,.6) inset,0 2px 4px rgba(28,35,48,.14)' }} />
      <div style={{ position: 'absolute', inset: 0, opacity: 0.4, pointerEvents: 'none' }}>
      <svg viewBox="0 0 392 238" width="392" height="238" style={{ position: 'absolute', inset: 0 }} aria-hidden="true">
        {/* loose under-drawing, slightly off the final line */}
        <g fill="none" stroke={INK} opacity=".35" transform="translate(1.6 -1.2)" filter="url(#pencil2)">
          {sketch}
        </g>
        <g fill="none" stroke={INK} filter="url(#pencil)">
          {sketch}
          {Array.from({ length: 72 }, (_, i) => {
            const t = (i * 5 * Math.PI) / 180
            const l = i % 6 === 0 ? 10 : 4
            return <line key={i} x1={cx + Math.cos(t) * 112} y1={cy + Math.sin(t) * 112} x2={cx + Math.cos(t) * (112 - l)} y2={cy + Math.sin(t) * (112 - l)} strokeOpacity=".6" />
          })}
          {/* rulers */}
          <path d="M11 22V238M22 11H392" strokeOpacity=".6" />
          {Array.from({ length: 36 }, (_, i) => (
            <line key={`v${i}`} x1="11" x2={i % 5 === 0 ? 19 : 15} y1={26 + i * 6} y2={26 + i * 6} strokeOpacity=".55" />
          ))}
          {Array.from({ length: 62 }, (_, i) => (
            <line key={`h${i}`} y1="11" y2={i % 5 === 0 ? 19 : 15} x1={26 + i * 6} x2={26 + i * 6} strokeOpacity=".55" />
          ))}
          {/* registration crosses */}
          {[
            [cx + 112, cy],
            [cx - 79, cy - 79],
            [cx + 79, cy + 79],
            [cx, cy - 150],
          ].map(([x, y]) => (
            <path key={`${x}-${y}`} d={`M${x - 5} ${y}H${x + 5}M${x} ${y - 5}V${y + 5}`} strokeWidth="1.3" />
          ))}
        </g>
        <path filter="url(#riso)" fill={INK} d={`M${cx} ${cy - 24}L${cx + 4.5} ${cy - 4.5}L${cx + 24} ${cy}L${cx + 4.5} ${cy + 4.5}L${cx} ${cy + 24}L${cx - 4.5} ${cy + 4.5}L${cx - 24} ${cy}L${cx - 4.5} ${cy - 4.5}Z`} />
        {/* film strip with speckled emulsion */}
        <defs>
          <linearGradient id="fade" x1="0" x2="1">
            <stop offset="0" stopColor="#000" />
            <stop offset="1" stopColor="#000" stopOpacity="0" />
          </linearGradient>
        </defs>
        <rect x="24" y="132" width="52" height="106" fill="url(#fade)" filter="url(#speck)" />
        <g filter="url(#riso)">
          <rect x="0" y="130" width="26" height="108" fill={INK} />
          {Array.from({ length: 9 }, (_, i) => (
            <rect key={i} x="5" y={135 + i * 11.5} width="5" height="7" rx="1" fill="#D6E4D3" />
          ))}
        </g>
        <g stroke={INK} strokeWidth="1.2" filter="url(#pencil2)">
          {Array.from({ length: 24 }, (_, i) => (
            <line key={i} x1="26" y1={136 + i * 4.4} x2={58 - (i % 4) * 6} y2={136 + i * 4.4 - 12} strokeOpacity={0.35 + (i % 3) * 0.2} />
          ))}
        </g>
      </svg>
      <div className="M" style={{ position: 'absolute', left: 34, top: 20, fontSize: 7.5, color: '#55665A' }}>FIG.04 — 2/4</div>
      <div className="M" style={{ position: 'absolute', right: 14, top: 20, fontSize: 7.5, color: '#55665A' }}>SC 1:2 · 2/1/3</div>
      <div className="M" style={{ position: 'absolute', left: 84, bottom: 10, fontSize: 7, color: '#55665A', letterSpacing: 0.5 }}>ELECTRON / REACT / TS</div>
      <div style={{ position: 'absolute', right: 14, bottom: 9, width: 86, height: 18, filter: 'url(#riso)', background: `repeating-linear-gradient(90deg,${INK} 0 1.5px,transparent 1.5px 3px,${INK} 3px 5px,transparent 5px 6.5px,${INK} 6.5px 7.5px,transparent 7.5px 10px)` }} />

      </div>    </div>
  )
}

function Board({ identity, bodyOnly = false }: { identity: BoardIdentity; bodyOnly?: boolean }) {
  return (
    <div className={`board${bodyOnly ? ' body-only' : ''}`}>
      {bodyOnly ? null : <SchoolHeader />}
      <div className="board-body">
        <Textures />
        {/* Hero wordmark */}
        <div style={{ height: 200, flex: 'none', position: 'relative' }}>
          <svg width="690" height="200" viewBox="0 0 690 200" style={{ position: 'absolute', left: 32, top: 0 }} role="img" aria-label="PIONEER">
            <text x="2" y="194" textLength="670" lengthAdjust="spacingAndGlyphs" fontFamily="Anton,Impact,sans-serif" fontSize="224" fill={INK} stroke={INK} strokeWidth="3" strokeLinejoin="round">
              PIONEER
            </text>
          </svg>
        </div>
        {/* crisp chevron + four-point star; the moon multiplies over its lower arm */}
        <svg width="900" height="420" viewBox="0 0 900 420" style={{ position: 'absolute', left: 0, top: -66, zIndex: 2, pointerEvents: 'none' }} aria-hidden="true">
          <defs>
            <clipPath id="belowHeader">
              <rect x="0" y="67.5" width="900" height="400" />
            </clipPath>
          </defs>
          <g fill={ACCENT} clipPath="url(#belowHeader)">
            <path d="M712 130L800 42H872L784 130L1040 386H968Z" />
            <path d="M729 70L738 124L768 132L738 140L731 198L722 140L697 132L722 124Z" />
          </g>
        </svg>
        <Moon />
        <RedBlock />
        <Spark x={852} y={110} size={24} />
        <Spark x={884} y={38} size={10} color="rgba(28,35,48,.6)" />

        {/* 01 */}
        <div style={{ height: 406, flex: 'none', display: 'grid', gridTemplateColumns: '301px 1fr', borderBottom: `1px solid ${INK}`, position: 'relative' }}>
          <div style={{ position: 'relative', padding: '20px 32px' }}>
            <h2 style={{ margin: 0, fontSize: 40, fontWeight: 900, lineHeight: 1.15, letterSpacing: -1.5, whiteSpace: 'nowrap' }}>
              模块化智能体
              <br />
              交互系统
            </h2>
            <div className="rl" style={{ margin: '22px 0 14px' }} />
            <div style={{ fontSize: 19, lineHeight: 1.3, fontWeight: 500 }}>
              A New Interface
              <br />
              for Modular Intelligence.
            </div>
            <div className="rl" style={{ margin: '14px 0 18px' }} />
            <p className="p">Pioneer 是一款模块化 Harness 工程驱动的桌面端智能体工作台，将子代理调度、上下文管理与 Workflow Session 管理转化为可理解、可操作的工作流体验。</p>
            <div style={{ position: 'absolute', left: 32, bottom: 50, fontSize: 30, fontWeight: 300, letterSpacing: 4, lineHeight: 1 }}>/////</div>
            <svg width="44" height="14" viewBox="0 0 44 14" style={{ position: 'absolute', left: 33, bottom: 24, opacity: 0.45 }} fill="none" stroke={INK} strokeWidth="1.2" aria-hidden="true">
              <path d="M1 1V13M1 7H14M30 2L26 12" />
            </svg>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', borderLeft: '1px solid rgba(28,35,48,.5)', position: 'relative' }}>
            <div style={{ height: 80, flex: 'none', display: 'flex', alignItems: 'center', gap: 10, padding: '0 20px', position: 'relative', zIndex: 5 }}>
              <span className="n2" style={{ fontSize: 64 }}>01</span>
              <span className="sl">/</span>
              <span className="l2" style={{ fontSize: 24 }}>
                PRODUCT
                <br />
                OVERVIEW
              </span>
              <div style={{ width: 1.5, height: 50, background: INK, marginLeft: 12 }} />
              <p className="p" style={{ marginLeft: 8, width: 170, fontSize: 14, lineHeight: 1.5 }}>让智能体真正融入工作流，成为你的效率伙伴。</p>
            </div>
            <div className="grid" style={{ flex: 1, position: 'relative', backgroundColor: '#C8D9C4' }}>
              <div style={{ position: 'absolute', right: 0, top: 22, width: 27, bottom: 0, background: 'linear-gradient(90deg,#161C27,#222A37)' }} />
              <div style={{ position: 'absolute', zIndex: 5, left: 21, top: 15, width: 552, height: 310, background: '#F5F2EA', borderRadius: 10, border: '1px solid rgba(28,35,48,.12)', boxShadow: '0 1px 0 rgba(255,255,255,.8) inset,0 1px 2px rgba(28,35,48,.14),0 14px 24px -10px rgba(28,35,48,.3),0 34px 60px -24px rgba(28,35,48,.34)', overflow: 'hidden' }}>
                <img src="/screens/v22-home.png" alt="V22 工作区首页" style={{ display: 'block', width: '100%', height: '100%', objectFit: 'contain' }} />
              </div>
            </div>
          </div>
        </div>

        {/* 02 */}
        <div style={{ height: 310, flex: 'none', display: 'grid', gridTemplateColumns: '301px 1fr', borderBottom: '1px solid rgba(28,35,48,.5)', overflow: 'hidden' }}>
          <div style={{ padding: '22px 32px', borderRight: '1px solid rgba(28,35,48,.5)' }}>
            <SectionHead n="02" a="SYSTEM" b="ARCHITECTURE" ml={0} />
            <h3 className="h">模块化 Harness 工程</h3>
            <div className="rl" />
            <p className="p" style={{ fontSize: 13.5, lineHeight: 1.6 }}>基于 Electron + React + TypeScript 的模块化 Harness，统一子代理调度、上下文管理与 Workflow Session 管理。</p>
            <div style={{ marginTop: 4, display: 'grid', gap: 5, fontSize: 12.5, fontWeight: 500 }}>
              <div className="lg"><i style={{ background: INK }} />Agent UI</div>
              <div className="lg"><i style={{ background: ACCENT }} />Harness</div>
              <div className="lg"><i style={{ background: '#B9D3BC' }} />Core Services</div>
            </div>
          </div>
          <div className="grid" style={{ padding: '10px 0 0 50px' }}>
            <div className="r4">
              {[['Plugins', '扩展插件'], ['Tools', '工具系统'], ['MCP', '协议支持'], ['APIs', '开放接口']].map(([t, d]) => (
                <div key={t} className="nd"><Hex /><b>{t}</b>{d}</div>
              ))}
            </div>
            <svg width="495" height="28" viewBox="0 0 495 28" fill="none" stroke={INK} strokeWidth="1.5" aria-hidden="true">
              <path d="M52.5 0V8Q52.5 16 60 16H240Q247.5 16 247.5 24V28M182.5 0V8Q182.5 16 190 16H247.5M312.5 0V8Q312.5 16 305 16H247.5M442.5 0V8Q442.5 16 435 16H255Q247.5 16 247.5 24" />
              <g fill={INK} stroke="none">
                <circle cx="52.5" cy="2" r="2.5" /><circle cx="182.5" cy="2" r="2.5" /><circle cx="312.5" cy="2" r="2.5" /><circle cx="442.5" cy="2" r="2.5" />
              </g>
            </svg>
            <div style={{ width: 418, marginLeft: 38, height: 58, background: 'linear-gradient(#242C39,#19202B)', color: '#F2EFE7', borderRadius: 4, boxShadow: '0 1px 0 rgba(255,255,255,.14) inset,0 2px 3px rgba(28,35,48,.3),0 16px 24px -10px rgba(28,35,48,.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
              <div className="star" style={{ width: 38, height: 38 }} />
              <div>
                <b style={{ fontSize: 22, fontWeight: 600, display: 'block', lineHeight: 1.15 }}>Pioneer Harness</b>
                <span style={{ fontSize: 9, color: '#B9BCC2' }}>统一的智能体运行时与任务调度</span>
              </div>
            </div>
            <div className="r4"><div className="ln" /><div className="ln" /><div className="ln" /><div className="ln" /></div>
            <div className="r4">
              {[['Agent UI', '智能体界面'], ['Context', '上下文管理'], ['Session', '会话控制'], ['Permission', '权限管理']].map(([t, d]) => (
                <div key={t} className="nd g"><Hex /><b>{t}</b>{d}</div>
              ))}
            </div>
          </div>
        </div>

        {/* 03 */}
        <div style={{ height: 340, flex: 'none', display: 'grid', gridTemplateColumns: '254px 434px 212px', borderBottom: '1px solid rgba(28,35,48,.5)', overflow: 'hidden' }}>
          <div style={{ padding: '24px 32px 0', borderRight: '1px solid rgba(28,35,48,.5)' }}>
            <SectionHead n="03" a="CORE" b="FEATURES" />
            <h3 className="h">核心功能，全面覆盖</h3>
            <div className="rl" />
            <div style={{ display: 'grid', gap: 12, marginTop: 20 }}>
              <div className="ck"><svg className="fi" viewBox="0 0 24 24"><path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z" /></svg>子代理调度</div>
              <div className="ck"><svg className="fi" viewBox="0 0 24 24"><path d="M12 3l9 5-9 5-9-5zM3 12.5l9 5 9-5M3 16.5l9 5 9-5" /></svg>上下文管理</div>
              <div className="ck"><svg className="fi" viewBox="0 0 24 24"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9" /></svg>模块化 Harness 工程</div>
              <div className="ck"><svg className="fi" viewBox="0 0 24 24"><path d="M3 4h18v16H3zM3 9h18M8 4v5" /></svg>自定义交互界面</div>
              <div className="ck"><svg className="fi" viewBox="0 0 24 24"><path d="M5 5h6v6H5zM13 13h6v6h-6zM11 8h4v5" /></svg>Session 管理</div>
            </div>
          </div>
          <div style={{ position: 'relative' }}>
            <div className="cd tl" style={{ left: 16, top: 30, width: 190, height: 150, display: 'flex', flexDirection: 'column', padding: '11px 0 0' }}>
              <span className="tab" />
              <b className="ct" style={{ flex: 'none', padding: '0 14px' }}>Sub-agent Dispatch</b>
              <div style={{ flex: 1, minHeight: 0, marginTop: 6, overflow: 'hidden', borderRadius: '0 0 6px 6px', background: '#FDFCFA' }}>
                <img src="/screens/v22-task.png" alt="V22 子代理调度界面" style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top center' }} />
              </div>
            </div>
            <div className="cd" style={{ left: 221, top: 30, width: 192, height: 150, display: 'flex', flexDirection: 'column', padding: '11px 0 0' }}>
              <span className="tab" />
              <b className="ct" style={{ flex: 'none', padding: '0 14px' }}>Context Management <span style={{ background: '#DAD6CA', borderRadius: 9, padding: '0 7px', marginLeft: 6, fontSize: 10 }}>3</span><span className="M" style={{ marginLeft: 'auto', fontSize: 8, color: '#9A9C9F', fontWeight: 400 }}>33</span></b>
              <div style={{ flex: 1, minHeight: 0, marginTop: 6, overflow: 'hidden', borderRadius: '0 0 6px 6px', background: '#FDFCFA' }}>
                <img src="/screens/v22-context.png" alt="V22 上下文管理界面" style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top center' }} />
              </div>
            </div>
            <div className="cd" style={{ left: 16, top: 200, width: 190, height: 124, display: 'flex', flexDirection: 'column', padding: '11px 0 0' }}>
              <span className="tab" />
              <b className="ct" style={{ flex: 'none', padding: '0 14px' }}>Custom Interface</b>
              <div style={{ flex: 1, minHeight: 0, marginTop: 6, overflow: 'hidden', borderRadius: '0 0 6px 6px', background: '#FDFCFA' }}>
                <img src="/screens/v22-custom.png" alt="V22 自定义交互界面" style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top center' }} />
              </div>
            </div>
            <div className="cd" style={{ left: 221, top: 200, width: 192, height: 124, background: 'linear-gradient(#222A37,#19202B)', color: '#E8E4D8', border: 0, borderRadius: 6, display: 'flex', flexDirection: 'column', padding: '11px 0 0' }}>
              <span className="tab" style={{ background: '#3A4352' }} />
              <b className="ct" style={{ color: '#F2EFE7', flex: 'none', padding: '0 14px' }}>Workflow Session</b>
              <div style={{ flex: 1, minHeight: 0, marginTop: 6, overflow: 'hidden', borderRadius: '0 0 6px 6px', background: '#141A24' }}>
                <img src="/screens/v22-session.png" alt="V22 Workflow Session 管理界面" style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'bottom center' }} />
              </div>
            </div>
          </div>
          <div style={{ margin: '18px 0 0', height: 322, position: 'relative', overflow: 'hidden', boxShadow: '0 0 0 1px rgba(28,35,48,.08) inset' }}>
            <img src="/assets/building.jpg" alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top center' }} />
            <Spark x={186} y={38} size={30} color="#F4E9E2" />
          </div>
        </div>

        {/* 04 / 05 */}
        <div style={{ height: 264, flex: 'none', display: 'grid', gridTemplateColumns: '254px 416px 230px', overflow: 'hidden' }}>
          <div style={{ padding: '18px 32px 0', borderRight: '1px solid rgba(28,35,48,.5)' }}>
            <SectionHead n="04" a="TECHNICAL" b="HIGHLIGHTS" />
            <h3 className="h">技术亮点，稳定可靠</h3>
            <div className="rl" />
            <div style={{ display: 'grid', gap: 11, marginTop: 20 }}>
              {['现代化技术栈', '完善的测试体系', '严格的安全策略'].map((t) => (
                <div key={t} className="ck"><span className="cb">✓</span>{t}</div>
              ))}
            </div>
          </div>
          <div style={{ position: 'relative', borderRight: '1px solid rgba(28,35,48,.5)' }}>
            <Fig04 />
          </div>
          <div style={{ padding: '18px 20px 0 20px' }}>
            <SectionHead n="05" a="TRY" b="PIONEER" />
            <h3 className="h">立即体验</h3>
            <div className="rl" style={{ width: 74 }} />
            <div style={{ margin: '16px 0 0 auto', width: 190, display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
              <QrSlot label="评分码" src={identity.scoreQr} />
              <QrSlot label="作品码" src={identity.workQr} />
            </div>
            <div style={{ marginTop: 8, fontSize: 11.5, fontWeight: 500, whiteSpace: 'nowrap', textAlign: 'right', marginRight: -2 }}>github.com/OasisViridis/Pioneer</div>
          </div>
        </div>

        <div className="gr" />
      </div>
      {bodyOnly ? null : <SchoolFooter identity={identity} />}
    </div>
  )
}

export default function App() {
  const identity = readIdentity()
  const params =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null
  const isExport = Boolean(params?.has('export'))
  const isBody = Boolean(params?.has('body'))
  const scale = useFitScale()
  if (isExport || isBody) {
    return (
      <div className={`export-root${isBody ? ' body-export' : ''}`}>
        <Board identity={identity} bodyOnly={isBody} />
      </div>
    )
  }
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: PAD / 2 }}>
      <div style={{ width: W * scale, height: H * scale, boxShadow: '0 30px 80px -20px rgba(0,0,0,.6)' }}>
        <div style={{ transform: `scale(${scale})`, transformOrigin: '0 0', width: W, height: H }}>
          <Board identity={identity} />
        </div>
      </div>
    </div>
  )
}
