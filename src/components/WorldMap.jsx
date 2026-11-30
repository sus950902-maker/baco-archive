import { useEffect, useId, useLayoutEffect, useRef, useState } from "react"
import { collection, doc, getDoc, onSnapshot, query, where } from "firebase/firestore"
import { threatFill, threatRadius } from "../anomaly"
import { FACTION_COLOR } from "../characters"
import { readMedia } from "../cloudMedia"
import { db } from "../firebase"
import { driveId } from "../portrait"
import GradeMark from "./GradeMark"
import IncidentCover from "./IncidentCover"
import { MAP_FRAME, WORLD_LAND } from "./worldLand"

const MAX_ZOOM = 12

function RangeScan({ x, y, radius }) {
  const clipId = useId().replace(/:/g, "")
  const gap = Math.max(radius * 0.62, 1.4)
  const angle = -0.68
  const nx = Math.cos(angle)
  const ny = Math.sin(angle)
  const span = radius * 3
  const count = Math.ceil((radius * 2) / gap) + 3
  return (
    <g pointerEvents="none">
      <defs>
        <clipPath id={clipId}>
          <circle cx={x} cy={y} r={radius} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <g>
          <animateTransform attributeName="transform" type="translate" from="0 0" to={`${nx * gap} ${ny * gap}`} dur="1.15s" repeatCount="indefinite" />
          {Array.from({ length: count * 2 + 1 }, (_, index) => index - count).map((step) => {
            const cx = x + nx * gap * step
            const cy = y + ny * gap * step
            return (
              <line
                key={step}
                x1={cx - ny * span}
                y1={cy + nx * span}
                x2={cx + ny * span}
                y2={cy - nx * span}
                stroke="rgba(220, 38, 38, 0.62)"
                strokeWidth={Math.max(radius * 0.2, 0.45)}
              />
            )
          })}
        </g>
      </g>
    </g>
  )
}

function ripplePhase(id) {
  let hash = 0
  const text = String(id)
  for (let index = 0; index < text.length; index += 1) hash = (hash * 33 + text.charCodeAt(index)) >>> 0
  return (hash % 1000) / 1000 * 2.4
}

function fillParts(fill) {
  const match = String(fill).match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/)
  if (!match) return { color: fill, alpha: 1 }
  return { color: `rgb(${match[1]}, ${match[2]}, ${match[3]})`, alpha: Number(match[4] ?? 1) }
}

function MapMark({ x, y, radius, solid = false, fill = "rgba(220, 38, 38, 0.32)", stroke = "#dc2626", ring = stroke, rippleClass = "map-ripple", strokeWidth = 0.28, rippleWidth = strokeWidth, hitRadius = radius, phase = 0, scan = false, onEnter, onLeave }) {
  const fadeId = useId().replace(/:/g, "")
  const tone = fillParts(fill)
  const center = Math.min(0.72, tone.alpha * 2.2)
  return (
    <g onMouseEnter={onEnter} onMouseLeave={onLeave}>
      {!solid && (
        <defs>
          <radialGradient id={fadeId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={tone.color} stopOpacity={Math.max(0.1, tone.alpha * 0.55)} />
            <stop offset="58%" stopColor={tone.color} stopOpacity={Math.max(0.1, tone.alpha * 0.55)} />
            <stop offset="82%" stopColor={tone.color} stopOpacity={tone.alpha} />
            <stop offset="100%" stopColor={tone.color} stopOpacity={center} />
          </radialGradient>
        </defs>
      )}
      {[0, 1, 2].map((index) => (
        <circle
          key={index}
          className={rippleClass}
          style={{ animationDelay: `${-(phase + index * 0.7)}s` }}
          cx={x}
          cy={y}
          r={radius}
          fill="none"
          stroke={stroke}
          strokeWidth={rippleWidth}
          pointerEvents="none"
        />
      ))}
      <circle
        cx={x}
        cy={y}
        r={radius}
        fill={solid ? stroke : `url(#${fadeId})`}
        stroke={solid ? "none" : ring}
        strokeWidth={solid ? 0 : strokeWidth}
        pointerEvents="none"
      />
      {scan && !solid && <RangeScan x={x} y={y} radius={radius} />}
      {onEnter && (
        <circle cx={x} cy={y} r={hitRadius} fill="transparent" stroke="none" pointerEvents="auto" />
      )}
    </g>
  )
}

function previewSrc(data) {
  const items = readMedia(data)?.items || []
  const item = items.find((entry) => entry.kind === "image") || items[0]
  if (!item) return ""
  if (item.kind === "image") return item.src
  const id = item.kind === "drive" ? driveId(item.src) : item.src.match(/\/file\/d\/([^/?#]+)/)?.[1] || ""
  if (id) return `https://lh3.googleusercontent.com/d/${id}=s800`
  const youtube = item.src.match(/youtube\.com\/embed\/([^/?#]+)/)?.[1]
  return youtube ? `https://i.ytimg.com/vi/${youtube}/hqdefault.jpg` : ""
}

function readMark(id, data) {
  const point = data.point
  const x = Number(point?.x)
  const y = Number(point?.y)
  const threat = Number(data.threat) || 0
  if (!Number.isFinite(x) || !Number.isFinite(y) || threat <= 0) return null
  return {
    id,
    x,
    y,
    threat,
    title: data.title || "未命名事件",
    text: data.text || "",
    grade: data.grade || "",
    authorName: data.authorName || "",
    authorCharacterId: data.authorCharacterId || "",
    victims: Array.isArray(data.victims) ? data.victims : [],
    handlings: Array.isArray(data.handlings) ? data.handlings : [],
    pendingHandling: data.pendingHandling || null,
    parserId: data.parserId || "",
    clues: Array.isArray(data.clues) ? data.clues : [],
    revealed: Number(data.revealed) || 0,
    media: readMedia(data),
    preview: previewSrc(data),
  }
}

const GRADE_RANK = { D: 0, C: 1, B: 2, A: 3, S: 4, SS: 5, "Ω": 6, "塗黑": 6 }

function gradeLetter(grade) {
  if (!grade) return "—"
  return grade === "塗黑" ? "Ω" : grade
}

function gradeTone(grade) {
  const t = (GRADE_RANK[grade] ?? 0) / 6
  const rest = Math.round(255 - t * 239)
  return `rgb(255, ${rest}, ${rest})`
}

function castGroups(mark) {
  const handlers = []
  const seenHandlers = new Set()
  for (const item of mark.handlings) {
    if (!item?.characterId || seenHandlers.has(item.characterId)) continue
    seenHandlers.add(item.characterId)
    handlers.push({ id: item.characterId, name: item.name || "" })
  }
  if (mark.pendingHandling?.characterId && !seenHandlers.has(mark.pendingHandling.characterId)) {
    handlers.push({ id: mark.pendingHandling.characterId, name: mark.pendingHandling.name || "" })
  }
  const victims = []
  const seenVictims = new Set()
  for (const item of mark.victims) {
    if (!item?.id || seenVictims.has(item.id)) continue
    seenVictims.add(item.id)
    victims.push({ id: item.id, name: item.name || "" })
  }
  return [
    { label: "災害源", people: mark.authorCharacterId ? [{ id: mark.authorCharacterId, name: mark.authorName || "" }] : [] },
    { label: "處理者", people: handlers },
    { label: "幫助者", people: mark.parserId ? [{ id: mark.parserId, name: "" }] : [] },
    { label: "受害者", people: victims },
  ].filter((group) => group.people.length > 0)
}

function ThreatReadout({ mark, at }) {
  const reach = Math.max(at.radius, 36)
  return (
    <div className="pointer-events-none absolute z-20" style={{ left: at.x, top: at.y }}>
      <span className="absolute top-0 h-px bg-[#dc2626]" style={{ width: reach, transform: "translateY(-50%)" }} />
      <span
        className="absolute text-5xl leading-none font-bold tracking-tight text-[#dc2626]"
        style={{ left: reach + 10, top: 0, transform: "translateY(-50%)", fontFamily: "var(--font-display)", WebkitTextStroke: "1.5px #dc2626", paintOrder: "stroke fill", textShadow: "0 2px 10px rgba(0,0,0,0.85)" }}
      >
        {mark.threat}
      </span>
    </div>
  )
}

function EventCast({ mark, at }) {
  const groups = castGroups(mark)
  const castKey = groups.map((group) => group.people.map((person) => person.id).join(",")).join("|")
  const [faces, setFaces] = useState({})
  const [shift, setShift] = useState(0)
  const [settling, setSettling] = useState(false)
  const [caption, setCaption] = useState(null)
  const shellRef = useRef(null)
  const scroller = useRef(null)
  const rowRef = useRef(null)
  const drag = useRef(null)

  useEffect(() => {
    setShift(0)
  }, [castKey])

  useEffect(() => {
    const ids = [...new Set(castKey.split(/[|,]/).filter(Boolean))]
    let cancel = false
    Promise.all(ids.map(async (id) => {
      try {
        const snap = await getDoc(doc(db, "characters", id))
        if (!snap.exists()) return [id, null]
        const data = snap.data()
        return [id, { name: data.name || "", avatarUrl: data.avatarUrl || "", faction: data.faction || "", fileNo: data.fileNo || "" }]
      } catch {
        return [id, null]
      }
    })).then((entries) => {
      if (!cancel) setFaces(Object.fromEntries(entries))
    })
    return () => {
      cancel = true
    }
  }, [castKey])

  if (groups.length === 0) return null

  function slideLimit() {
    const frame = scroller.current
    const row = rowRef.current
    if (!frame || !row) return 0
    return Math.abs(frame.clientWidth - row.offsetWidth) / 2
  }

  function fitsInside() {
    const frame = scroller.current
    const row = rowRef.current
    return Boolean(frame && row && row.offsetWidth < frame.clientWidth - 1)
  }

  function moveTo(next) {
    const span = slideLimit()
    setShift(Math.min(span, Math.max(-span, next)))
  }

  function onPointerDown(event) {
    if (event.button !== 0) return
    const node = scroller.current
    if (!node) return
    setSettling(false)
    setCaption(null)
    drag.current = { id: event.pointerId, x: event.clientX, shift }
    node.setPointerCapture(event.pointerId)
  }

  function onPointerMove(event) {
    const state = drag.current
    if (!state || state.id !== event.pointerId) return
    moveTo(state.shift + event.clientX - state.x)
  }

  function onPointerUp(event) {
    if (drag.current?.id !== event.pointerId) return
    drag.current = null
    if (fitsInside()) {
      setSettling(true)
      setShift(0)
    }
  }

  function showCaption(node, text) {
    const shell = shellRef.current
    if (!node || !shell) {
      setCaption(null)
      return
    }
    const frame = shell.getBoundingClientRect()
    const box = node.getBoundingClientRect()
    setCaption({ text, x: box.left + box.width / 2 - frame.left, y: box.top - frame.top })
  }

  return (
    <div
      ref={shellRef}
      className="pointer-events-none absolute z-20"
      style={{ left: at.x, top: at.y, width: "min(28rem, 42vw)", transform: "translate(-50%, 2.5rem)" }}
    >
      <div
        ref={scroller}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={(event) => {
          event.stopPropagation()
          moveTo(shift - (event.deltaY || event.deltaX))
        }}
        className="cast-rail pointer-events-auto cursor-grab touch-pan-x overflow-hidden py-6 overscroll-contain active:cursor-grabbing"
      >
        <div
          ref={rowRef}
          className="flex w-max items-end"
          style={{ marginLeft: "50%", transform: `translateX(calc(-50% + ${shift}px))`, transition: settling ? "transform 0.42s cubic-bezier(0.2, 1.35, 0.4, 1)" : "none", filter: "drop-shadow(0 3px 4px rgba(0,0,0,0.95)) drop-shadow(0 14px 24px rgba(0,0,0,0.95))" }}
        >
          {groups.map((group, index) => (
            <div key={group.label} className={`flex items-end gap-1.5 ${index > 0 ? "ml-5" : ""}`}>
              {group.people.map((person, personIndex) => (
                <div key={person.id} className="flex flex-col items-center">
                  {personIndex === 0 && <span className="mb-1 font-mono text-[10px] tracking-[0.14em] whitespace-nowrap text-white/80">{group.label}</span>}
                  <CastFace person={person} face={faces[person.id]} onHover={showCaption} />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
      {caption && (
        <p
          className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-full bg-black/80 px-2 py-1 font-mono text-[11px] tracking-wide whitespace-nowrap text-white"
          style={{ left: caption.x, top: caption.y - 6 }}
        >
          {caption.text}
        </p>
      )}
    </div>
  )
}

function castCaption(person, face) {
  const name = face?.name || person.name || "未命名"
  return [face?.faction, face?.fileNo, name].filter(Boolean).join(" ")
}

function CastFace({ person, face, onHover }) {
  const faceRef = useRef(null)
  const [failed, setFailed] = useState(false)
  const name = face?.name || person.name || "未命名"
  const src = face?.avatarUrl || ""
  const color = FACTION_COLOR[face?.faction] || "#ffffff"
  const cut = { clipPath: "polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px)" }
  return (
    <span
      ref={faceRef}
      className="block shrink-0 p-px"
      style={{ background: color, ...cut }}
      onMouseEnter={() => onHover?.(faceRef.current, castCaption(person, face))}
      onMouseLeave={() => onHover?.(null)}
    >
      <span className="block aspect-[7/9] h-16 overflow-hidden bg-white/10" style={cut}>
        {src && !failed ? (
          <img src={src} alt={name} draggable={false} referrerPolicy="no-referrer" className="h-full w-full object-cover" onError={() => setFailed(true)} />
        ) : (
          <span className="flex h-full w-full items-center justify-center font-mono text-xs text-white">{name.slice(0, 1)}</span>
        )}
      </span>
    </span>
  )
}

function FocusDossier({ mark }) {
  const scroller = useRef(null)
  const drag = useRef(null)

  function onPointerDown(event) {
    if (event.button !== 0) return
    if (event.target.closest("button, a, video, iframe, input, textarea")) return
    const node = scroller.current
    if (!node) return
    drag.current = { id: event.pointerId, y: event.clientY, top: node.scrollTop }
    node.setPointerCapture(event.pointerId)
  }

  function onPointerMove(event) {
    const state = drag.current
    const node = scroller.current
    if (!state || state.id !== event.pointerId || !node) return
    node.scrollTop = state.top - (event.clientY - state.y)
  }

  function onPointerUp(event) {
    if (drag.current?.id === event.pointerId) drag.current = null
  }

  return (
    <aside
      ref={scroller}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onWheel={(event) => event.stopPropagation()}
      className="map-dossier pointer-events-auto fixed z-20 flex w-[min(38rem,calc(100vw-1.5rem))] cursor-grab touch-pan-y flex-col overflow-y-auto overscroll-contain border border-white/25 bg-[#111318]/45 p-3 text-white backdrop-blur-xl active:cursor-grabbing sm:w-[min(42rem,60vw)] sm:p-4"
      style={{ top: "calc(var(--header-h, 6.5rem) + 0.75rem)", bottom: "5.5rem", right: "18%" }}
    >
      {mark.media?.items?.length > 0 && <IncidentCover media={mark.media} fit frameClass="mx-auto h-[28rem] w-[38rem] max-w-full shrink-0" />}
      <div className="mt-4 flex items-start gap-6">
        <div className="min-w-0 flex-1">
          <p className="font-mono text-[11px] tracking-[0.16em] text-white/70">事件名稱</p>
          <h2 className="mt-2 text-lg font-medium text-white">{mark.title}</h2>
          <p className="mt-3 font-mono text-[11px] tracking-[0.16em] text-white/70">分數　{mark.threat}</p>
          {mark.authorName && <p className="mt-2 font-mono text-[11px] tracking-wide text-white/70">{mark.authorName}</p>}
          <p className="mt-5 font-mono text-[11px] tracking-[0.16em] text-white/70">事件介紹</p>
          <p className="mt-2 text-sm leading-7 whitespace-pre-wrap">{mark.text}</p>
          {mark.clues.length > 0 && (
            <div className="mt-5">
              <p className="font-mono text-[11px] tracking-[0.16em] text-white/70">隱藏信息</p>
              <ul className="mt-3 grid gap-2">
                {mark.clues.map((clue, index) => (
                  <li key={index}>
                    {index < mark.revealed ? (
                      <p className="text-sm leading-7 whitespace-pre-wrap">{clue}</p>
                    ) : (
                      <span className="block h-4 bg-black" aria-label="未解析" />
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <div className="shrink-0 text-right">
          <p className="font-mono text-[11px] tracking-[0.16em] text-white/70">級別</p>
          <p className="mt-2 text-7xl leading-none font-black tracking-tight whitespace-nowrap" style={{ color: gradeTone(mark.grade) }}>
            {gradeLetter(mark.grade)}
          </p>
        </div>
      </div>
    </aside>
  )
}

function visibleRect(svg) {
  const section = svg?.closest("section")
  const rect = section?.getBoundingClientRect()
  if (rect?.width > 0 && rect.height > 0) {
    let bottom = rect.bottom
    section.querySelectorAll("[data-map-controls]").forEach((node) => {
      const box = node.getBoundingClientRect()
      if (box.height > 0) bottom = Math.min(bottom, box.top)
    })
    return { left: rect.left, top: rect.top, width: rect.width, height: Math.max(1, bottom - rect.top) }
  }
  const header = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--header-h")) || 0
  const footer = document.querySelector("footer")?.getBoundingClientRect().height || 0
  return {
    left: 0,
    top: header,
    width: window.innerWidth,
    height: Math.max(1, window.innerHeight - header - footer),
  }
}

function screenHome(width, height, svg) {
  const screenW = window.innerWidth
  const screenH = window.innerHeight
  const visible = visibleRect(svg)
  if (!(visible.width > 0) || !(visible.height > 0) || !(screenW > 0) || !(screenH > 0)) {
    return { x: 0, y: 0, w: width, h: height }
  }
  const mapRatio = width / height
  const landPixW = Math.min(visible.width, visible.height * mapRatio)
  const unit = width / landPixW
  const px = visible.left + (visible.width - landPixW) / 2
  const py = visible.top + (visible.height - landPixW / mapRatio) / 2
  return { x: -px * unit, y: -py * unit, w: unit * screenW, h: unit * screenH }
}

export default function WorldMap({ selecting = false, point = null, onPick, onLock, live = false, tips = true, light = false, clear = false, fullscreen = false, className = "mt-10 block h-auto w-full sm:mt-14" }) {
  const onLockRef = useRef(onLock)
  onLockRef.current = onLock
  const { width, height } = MAP_FRAME
  const opening = fullscreen ? screenHome(width, height) : { x: 0, y: 0, w: width, h: height }
  const svgRef = useRef(null)
  const homeRef = useRef(opening)
  const viewRef = useRef(opening)
  const dragRef = useRef(null)
  const pointersRef = useRef(new Map())
  const pinchRef = useRef(null)
  const [view, setView] = useState(opening)
  const [dragging, setDragging] = useState(false)
  const [marks, setMarks] = useState([])
  const [hover, setHover] = useState(null)

  function commitView(next) {
    viewRef.current = next
    setView(next)
  }

  function clampView(x, y, w, h) {
    const home = homeRef.current
    return {
      x: Math.min(home.x + home.w - w, Math.max(home.x, x)),
      y: Math.min(home.y + home.h - h, Math.max(home.y, y)),
      w,
      h,
    }
  }

  useEffect(() => {
    if (!live) return undefined
    return onSnapshot(query(collection(db, "incidents"), where("status", "==", "active")), (snap) => {
      setMarks(snap.docs.map((entry) => readMark(entry.id, entry.data())).filter(Boolean).sort((left, right) => right.threat - left.threat))
    }, () => setMarks([]))
  }, [live])

  useLayoutEffect(() => {
    if (!fullscreen) return undefined
    const section = svgRef.current?.closest("section")
    function fit() {
      const next = screenHome(width, height, svgRef.current)
      homeRef.current = next
      if (aimingRef.current) return
      commitView(focusFrameRef.current() || next)
    }
    fit()
    const observer = new ResizeObserver(fit)
    if (section) observer.observe(section)
    window.addEventListener("resize", fit)
    return () => {
      observer.disconnect()
      window.removeEventListener("resize", fit)
    }
  }, [fullscreen, width, height])

  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return undefined
    function onWheel(event) {
      event.preventDefault()
      const current = viewRef.current
      const home = homeRef.current
      const box = svg.getBoundingClientRect()
      if (!box.width || !box.height || aimingRef.current) return
      cancelAnimationFrame(flyRef.current)
      focusRef.current = null
      setFocusId("")
      setDossierId("")
      onLockRef.current?.(false)
      const px = (event.clientX - box.left) / box.width
      const py = (event.clientY - box.top) / box.height
      const factor = event.deltaY < 0 ? 1 / 1.18 : 1.18
      let nextW = current.w * factor
      let nextH = current.h * factor
      const minW = home.w / MAX_ZOOM
      if (nextW >= home.w) {
        focusRef.current = null
        setFocusId("")
        setDossierId("")
        commitView(home)
        return
      }
      if (nextW < minW) {
        nextW = minW
        nextH = home.h / MAX_ZOOM
      }
      const worldX = current.x + px * current.w
      const worldY = current.y + py * current.h
      commitView(clampView(worldX - px * nextW, worldY - py * nextH, nextW, nextH))
    }
    svg.addEventListener("wheel", onWheel, { passive: false })
    function blockTouch(event) {
      if (event.touches.length >= 2) event.preventDefault()
    }
    svg.addEventListener("touchmove", blockTouch, { passive: false })
    return () => {
      svg.removeEventListener("wheel", onWheel)
      svg.removeEventListener("touchmove", blockTouch)
    }
  }, [width, height])

  function zoomAt(base, factor, clientX, clientY) {
    const home = homeRef.current
    const box = svgRef.current?.getBoundingClientRect()
    if (!box?.width || !box.height) return
    if (Math.abs(factor - 1) > 0.02) {
      focusRef.current = null
      setFocusId("")
      setDossierId("")
      onLockRef.current?.(false)
    }
    let nextW = base.w * factor
    let nextH = base.h * factor
    const minW = home.w / MAX_ZOOM
    if (nextW >= home.w) {
      focusRef.current = null
      setFocusId("")
      setDossierId("")
      onLockRef.current?.(false)
      commitView(home)
      return
    }
    if (nextW < minW) {
      nextW = minW
      nextH = home.h / MAX_ZOOM
    }
    const px = (clientX - box.left) / box.width
    const py = (clientY - box.top) / box.height
    const worldX = base.x + ((pinchRef.current?.originX ?? px) * base.w)
    const worldY = base.y + ((pinchRef.current?.originY ?? py) * base.h)
    commitView(clampView(worldX - px * nextW, worldY - py * nextH, nextW, nextH))
  }

  function onPointerDown(event) {
    if (aimingRef.current || event.button !== 0) return
    cancelAnimationFrame(flyRef.current)
    svgRef.current?.setPointerCapture(event.pointerId)
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pointersRef.current.size >= 2) {
      const [a, b] = [...pointersRef.current.values()]
      const box = svgRef.current?.getBoundingClientRect()
      const midX = (a.x + b.x) / 2
      const midY = (a.y + b.y) / 2
      pinchRef.current = {
        dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
        view: { ...viewRef.current },
        originX: box?.width ? (midX - box.left) / box.width : 0.5,
        originY: box?.height ? (midY - box.top) / box.height : 0.5,
      }
      dragRef.current = null
      setDragging(false)
      return
    }
    dragRef.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      viewX: viewRef.current.x,
      viewY: viewRef.current.y,
      moved: false,
    }
  }

  function onPointerMove(event) {
    if (aimingRef.current) return
    if (pointersRef.current.has(event.pointerId)) {
      pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    }
    if (pointersRef.current.size >= 2 && pinchRef.current) {
      const [a, b] = [...pointersRef.current.values()]
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1
      const midX = (a.x + b.x) / 2
      const midY = (a.y + b.y) / 2
      zoomAt(pinchRef.current.view, pinchRef.current.dist / dist, midX, midY)
      return
    }
    const drag = dragRef.current
    if (!drag || drag.id !== event.pointerId) {
      if (fullscreen && !selecting) {
        const hit = Boolean(markAt(event))
        setOverMark((current) => (current === hit ? current : hit))
      }
      return
    }
    cancelAnimationFrame(flyRef.current)
    const box = svgRef.current?.getBoundingClientRect()
    if (!box?.width || !box.height) return
    const dx = event.clientX - drag.x
    const dy = event.clientY - drag.y
    if (Math.hypot(dx, dy) > 4) {
      drag.moved = true
      setDragging(true)
    }
    const current = viewRef.current
    commitView(clampView(
      drag.viewX - (dx / box.width) * current.w,
      drag.viewY - (dy / box.height) * current.h,
      current.w,
      current.h,
    ))
  }

  function endPointer(event) {
    pointersRef.current.delete(event.pointerId)
    if (pinchRef.current) {
      if (pointersRef.current.size >= 2) return
      pinchRef.current = null
      dragRef.current = null
      setDragging(false)
      const leftover = [...pointersRef.current.entries()][0]
      if (leftover) {
        dragRef.current = {
          id: leftover[0],
          x: leftover[1].x,
          y: leftover[1].y,
          viewX: viewRef.current.x,
          viewY: viewRef.current.y,
          moved: true,
        }
      }
      return
    }
    const drag = dragRef.current
    dragRef.current = null
    setDragging(false)
    if (aimingRef.current || !drag || drag.moved || event.type === "pointercancel") return
    if (fullscreen && !selecting) {
      const mark = markAt(event)
      if (mark) {
        lockOnto(mark)
        return
      }
    }
    if (!selecting || !onPick) return
    const box = svgRef.current?.getBoundingClientRect()
    const current = viewRef.current
    if (!box?.width || !box.height) return
    const x = current.x + ((event.clientX - box.left) / box.width) * current.w
    const y = current.y + ((event.clientY - box.top) / box.height) * current.h
    onPick({
      x: Math.round(Math.min(width, Math.max(0, x)) * 10) / 10,
      y: Math.round(Math.min(height, Math.max(0, y)) * 10) / 10,
    })
  }

  const lineScale = view.w / (homeRef.current.w || view.w)
  const coast = 0.42 * lineScale
  const frameRef = useRef(null)
  const tipRef = useRef(null)
  const focusRef = useRef(null)
  const focusFrameRef = useRef(() => null)
  const flyRef = useRef(0)
  const motionRef = useRef(0)
  const aimingRef = useRef(false)
  const timersRef = useRef([])
  const [callout, setCallout] = useState(null)
  const [aim, setAim] = useState(null)
  const [focusId, setFocusId] = useState("")
  const [dossierId, setDossierId] = useState("")
  const [overMark, setOverMark] = useState(false)
  const cursor = dragging ? " cursor-grabbing" : selecting ? " cursor-crosshair" : overMark ? " cursor-pointer" : " cursor-grab"

  useEffect(() => {
    if (focusId || aim) setHover(null)
  }, [focusId, aim])

  function stopMotion() {
    motionRef.current += 1
    timersRef.current.forEach((id) => clearTimeout(id))
    timersRef.current = []
    cancelAnimationFrame(flyRef.current)
  }

  function later(fn, ms) {
    const id = window.setTimeout(fn, ms)
    timersRef.current.push(id)
  }

  function markAt(event) {
    const svg = svgRef.current
    const box = svg?.getBoundingClientRect()
    const current = viewRef.current
    if (!box?.width || !box.height) return null
    const x = current.x + ((event.clientX - box.left) / box.width) * current.w
    const y = current.y + ((event.clientY - box.top) / box.height) * current.h
    const pad = (36 / box.width) * current.w
    for (let index = marks.length - 1; index >= 0; index -= 1) {
      const mark = marks[index]
      const point = mark.threat <= 40
      const visual = point ? 0.9 : threatRadius(mark.threat)
      const radius = point ? Math.max(visual + pad, (42 / box.width) * current.w) : visual
      if (Math.hypot(mark.x - x, mark.y - y) <= radius) return mark
    }
    return null
  }

  function screenOf(mark) {
    const box = svgRef.current?.getBoundingClientRect()
    const current = viewRef.current
    if (!box?.width || !box.height) return { x: 0, y: 0 }
    const radius = mark.threat <= 40 ? 0.9 : threatRadius(mark.threat)
    return {
      x: box.left + ((mark.x - current.x) / current.w) * box.width,
      y: box.top + ((mark.y - current.y) / current.h) * box.height,
      radius: (radius / current.w) * box.width,
    }
  }

  function focusFrame(mark) {
    const home = homeRef.current
    const radius = mark.threat <= 40 ? 0.9 : threatRadius(mark.threat)
    const zoom = Math.min(9, Math.max(1.8, (0.22 * home.h) / (2 * radius)))
    const w = home.w / zoom
    const h = home.h / zoom
    const box = svgRef.current?.getBoundingClientRect()
    const visible = visibleRect(svgRef.current)
    const anchorX = visible.left + visible.width * 0.22
    const anchorY = visible.top + visible.height * 0.5
    const fx = box?.width ? (anchorX - box.left) / box.width : 0.22
    const fy = box?.height ? (anchorY - box.top) / box.height : 0.5
    return clampView(mark.x - fx * w, mark.y - fy * h, w, h)
  }

  function flyTo(target, onDone) {
    const from = viewRef.current
    const start = performance.now()
    const duration = 900
    function step(now) {
      const t = Math.min(1, (now - start) / duration)
      const e = t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2
      commitView({
        x: from.x + (target.x - from.x) * e,
        y: from.y + (target.y - from.y) * e,
        w: from.w + (target.w - from.w) * e,
        h: from.h + (target.h - from.h) * e,
      })
      if (t < 1) flyRef.current = requestAnimationFrame(step)
      else onDone?.()
    }
    cancelAnimationFrame(flyRef.current)
    flyRef.current = requestAnimationFrame(step)
  }

  function lockOnto(mark) {
    const screen = screenOf(mark)
    stopMotion()
    const token = motionRef.current
    aimingRef.current = true
    onLockRef.current?.(true)
    setHover(null)
    setDossierId("")
    setAim({ x: -72, y: -72, live: false, flash: false })
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (motionRef.current !== token) return
        setAim({ x: screen.x, y: screen.y, live: true, flash: false })
      })
    })
    later(() => {
      if (motionRef.current !== token) return
      setAim((current) => (current ? { ...current, flash: true } : current))
    }, 280)
    later(() => {
      if (motionRef.current !== token) return
      aimingRef.current = false
      setAim(null)
      focusRef.current = mark
      setFocusId(mark.id)
      flyTo(focusFrame(mark), () => {
        if (motionRef.current !== token) return
        setDossierId(mark.id)
      })
    }, 620)
  }

  focusFrameRef.current = () => (focusRef.current ? focusFrame(focusRef.current) : null)

  useEffect(() => () => stopMotion(), [])

  useLayoutEffect(() => {
    if (!hover) {
      setCallout(null)
      return undefined
    }
    function layout() {
      const frame = frameRef.current
      const tip = tipRef.current
      if (!frame || !tip) return
      const box = frame.getBoundingClientRect()
      const tipBox = tip.getBoundingClientRect()
      if (!box.width || !box.height || !tipBox.width || !tipBox.height) return
      const headerBottom = document.querySelector("header")?.getBoundingClientRect().bottom ?? 0
      const footerTop = document.querySelector("footer")?.getBoundingClientRect().top ?? window.innerHeight
      const margin = 10
      const visibleLeft = margin
      const visibleRight = window.innerWidth - margin
      const visibleTop = Math.max(0, headerBottom) + margin
      const visibleBottom = Math.min(window.innerHeight, footerTop) - margin
      const worldR = hover.threat <= 40 ? 0.9 : threatRadius(hover.threat)
      const radiusPx = (worldR / view.h) * box.height
      const markerX = box.left + ((hover.x - view.x) / view.w) * box.width
      const markerY = box.top + ((hover.y - view.y) / view.h) * box.height
      const gapY = 16
      const inset = 8
      const minRun = 28
      const rise = radiusPx + gapY + inset
      const gapX = Math.max(gapY, minRun + Math.max(rise / Math.sqrt(3), radiusPx + 14, 18) - radiusPx)
      const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
      const cornerBox = (dx, dy) => ({
        dx,
        dy,
        left: dx > 0 ? markerX + radiusPx + gapX : markerX - radiusPx - gapX - tipBox.width,
        top: dy > 0 ? markerY + radiusPx + gapY : markerY - radiusPx - gapY - tipBox.height,
      })
      const fits = (item) => item.left >= visibleLeft && item.left + tipBox.width <= visibleRight && item.top >= visibleTop && item.top + tipBox.height <= visibleBottom
      const place = [cornerBox(1, -1), cornerBox(-1, -1), cornerBox(1, 1), cornerBox(-1, 1)].find(fits) || (() => {
        const preferred = cornerBox(1, -1)
        const left = clamp(preferred.left, visibleLeft, Math.max(visibleLeft, visibleRight - tipBox.width))
        const top = clamp(preferred.top, visibleTop, Math.max(visibleTop, visibleBottom - tipBox.height))
        const centerY = top + tipBox.height / 2
        const beside = Math.abs(centerY - markerY) < tipBox.height / 2
        return {
          left,
          top,
          dx: left + tipBox.width / 2 >= markerX ? 1 : -1,
          dy: beside ? (markerY - visibleTop > visibleBottom - markerY ? -1 : 1) : centerY >= markerY ? 1 : -1,
        }
      })()
      const tipLeft = place.left
      const tipTop = place.top
      const endX = place.dx > 0 ? tipLeft : tipLeft + tipBox.width
      const edgeNear = tipTop + inset
      const edgeFar = tipTop + tipBox.height - inset
      const preferY = place.dy > 0 ? edgeNear : edgeFar
      const spanX = place.dx * (endX - markerX)
      const preferDy = Math.abs(preferY - markerY)
      const maxOffset = spanX - minRun
      const absDy = maxOffset >= preferDy / Math.sqrt(3)
        ? preferDy
        : Math.min(preferDy, Math.max(20, maxOffset * Math.sqrt(3)))
      const endY = clamp(markerY + Math.sign(preferY - markerY || place.dy) * Math.max(absDy, 20), edgeNear, edgeFar)
      const dy = endY - markerY
      let offset = Math.max(Math.abs(dy) / Math.sqrt(3), 16)
      if (offset <= Math.abs(dy) * 0.34) offset = Math.max(Math.abs(dy) * 0.42, 12)
      if (spanX > 24) offset = Math.min(offset, spanX - 16)
      const end = { x: endX, y: endY }
      const elbow = { x: markerX + place.dx * offset, y: endY }
      const dyAbs = Math.abs(dy)
      const chord = dyAbs >= radiusPx ? 0 : Math.sqrt(radiusPx * radiusPx - dyAbs * dyAbs)
      const clearX = markerX + place.dx * (chord + 14)
      if (place.dx > 0) {
        elbow.x = Math.max(elbow.x, clearX)
        if (endX - 12 > clearX) elbow.x = Math.min(elbow.x, endX - 12)
      } else {
        elbow.x = Math.min(elbow.x, clearX)
        if (endX + 12 < clearX) elbow.x = Math.max(elbow.x, endX + 12)
      }
      const span = Math.hypot(elbow.x - markerX, elbow.y - markerY) || 1
      const start = {
        x: markerX + ((elbow.x - markerX) / span) * radiusPx,
        y: markerY + ((elbow.y - markerY) / span) * radiusPx,
      }
      const points = [start, elbow, end].map((point) => `${point.x - box.left},${point.y - box.top}`).join(" ")
      setCallout({ left: tipLeft - box.left, top: tipTop - box.top, points })
    }
    layout()
    window.addEventListener("resize", layout)
    return () => window.removeEventListener("resize", layout)
  }, [hover, view])

  return (
    <div ref={frameRef} className={fullscreen ? "fixed inset-0 z-0" : "relative"}>
      <svg
        ref={svgRef}
        viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
        role="img"
        aria-label="世界地圖"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        className={fullscreen ? `block h-full w-full${cursor}` : `${className}${cursor}`}
        style={{ touchAction: "none" }}
      >
        {!clear && <rect x={homeRef.current.x} y={homeRef.current.y} width={homeRef.current.w} height={homeRef.current.h} fill={light ? "#b5b5b5" : "#121212"} />}
        <path
          d={WORLD_LAND}
          fill={light ? "#d4d4d4" : "#1c1c1c"}
          stroke={light ? "#a3a3a3" : "#505050"}
          strokeWidth={coast}
          strokeLinejoin="round"
          strokeLinecap="round"
          shapeRendering="geometricPrecision"
          fillRule="evenodd"
        />
        {marks.map((mark) => {
          const muted = Boolean(focusId) && mark.id !== focusId
          const point = mark.threat <= 40
          const visual = point ? 0.9 : threatRadius(mark.threat)
          const hitPad = (36 / Math.max(svgRef.current?.clientWidth || window.innerWidth, 1)) * view.w
          return (
            <MapMark
              key={mark.id}
              x={mark.x}
              y={mark.y}
              radius={visual}
              solid={point}
              fill={muted ? "rgba(154, 154, 154, 0.22)" : threatFill(mark.threat)}
              stroke={muted ? "#9a9a9a" : "#dc2626"}
              ring={muted ? "#9a9a9a" : "#ff0000"}
              rippleClass={point ? "map-ripple" : "map-range-ripple"}
              strokeWidth={point ? 0.22 : 0.4 * lineScale}
              rippleWidth={(point ? 0.22 : 0.4 * lineScale) * (focusId === mark.id ? 2.4 : 1)}
              hitRadius={point ? Math.max(visual + hitPad, (42 / Math.max(svgRef.current?.clientWidth || window.innerWidth, 1)) * view.w) : visual}
              phase={ripplePhase(mark.id)}
              scan={focusId === mark.id}
              onEnter={tips && !focusId && !aim ? () => setHover(mark) : undefined}
              onLeave={tips && !focusId && !aim ? () => setHover((current) => current?.id === mark.id ? null : current) : undefined}
            />
          )
        })}
        {point && <MapMark x={point.x} y={point.y} radius={0.9} solid />}
      </svg>
      {hover && !focusId && !aim && (
        <>
          {callout && (
            <svg className="pointer-events-none absolute inset-0 z-10 overflow-visible" aria-hidden="true">
              <polyline points={callout.points} fill="none" stroke="#dc2626" strokeWidth="1.25" strokeLinejoin="round" strokeLinecap="round" />
            </svg>
          )}
          <div
            ref={tipRef}
            className="map-tip pointer-events-none absolute z-20 px-3 py-2 font-mono text-[11px] leading-5 tracking-wide"
            style={callout ? { left: callout.left, top: callout.top } : { left: 0, top: 0, visibility: "hidden" }}
          >
            {hover.preview && (
              <img src={hover.preview} alt="" referrerPolicy="no-referrer" className="mb-2 h-28 w-44 bg-black object-contain" />
            )}
            <p>{hover.title}</p>
            <p><GradeMark grade={hover.grade} />　威脅 {hover.threat}</p>
          </div>
        </>
      )}
      {aim && (
        <div className={`map-lock${aim.flash ? " map-lock-flash" : ""}`} aria-hidden="true">
          <div
            className="map-lock-h"
            style={{
              top: aim.y,
              transition: aim.live ? "top 260ms cubic-bezier(0.2, 0.8, 0.2, 1)" : "none",
            }}
          />
          <div
            className="map-lock-v"
            style={{
              left: aim.x,
              transition: aim.live ? "left 260ms cubic-bezier(0.2, 0.8, 0.2, 1)" : "none",
            }}
          />
          <div
            className="map-lock-scope"
            style={{
              left: aim.x,
              top: aim.y,
              transition: aim.live ? "left 260ms cubic-bezier(0.2, 0.8, 0.2, 1), top 260ms cubic-bezier(0.2, 0.8, 0.2, 1)" : "none",
            }}
          />
        </div>
      )}
      {fullscreen && dossierId && !aim && marks.some((mark) => mark.id === dossierId) && (
        <>
          <ThreatReadout mark={marks.find((mark) => mark.id === dossierId)} at={screenOf(marks.find((mark) => mark.id === dossierId))} />
          <EventCast mark={marks.find((mark) => mark.id === dossierId)} at={screenOf(marks.find((mark) => mark.id === dossierId))} />
          <FocusDossier mark={marks.find((mark) => mark.id === dossierId)} />
        </>
      )}
    </div>
  )
}
