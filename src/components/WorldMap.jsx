import { useEffect, useId, useLayoutEffect, useRef, useState } from "react"
import { collection, onSnapshot, query, where } from "firebase/firestore"
import { threatFill, threatRadius } from "../anomaly"
import { readMedia } from "../cloudMedia"
import { db } from "../firebase"
import { driveId } from "../portrait"
import GradeMark from "./GradeMark"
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
    grade: data.grade || "",
    preview: previewSrc(data),
  }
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

export default function WorldMap({ selecting = false, point = null, onPick, live = false, tips = true, light = false, clear = false, fullscreen = false, className = "mt-10 block h-auto w-full sm:mt-14" }) {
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
      const px = (event.clientX - box.left) / box.width
      const py = (event.clientY - box.top) / box.height
      const factor = event.deltaY < 0 ? 1 / 1.18 : 1.18
      let nextW = current.w * factor
      let nextH = current.h * factor
      const minW = home.w / MAX_ZOOM
      if (nextW >= home.w) {
        focusRef.current = null
        setFocusId("")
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
    let nextW = base.w * factor
    let nextH = base.h * factor
    const minW = home.w / MAX_ZOOM
    if (nextW >= home.w) {
      focusRef.current = null
      setFocusId("")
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
    return {
      x: box.left + ((mark.x - current.x) / current.w) * box.width,
      y: box.top + ((mark.y - current.y) / current.h) * box.height,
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

  function flyTo(target) {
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
    }
    cancelAnimationFrame(flyRef.current)
    flyRef.current = requestAnimationFrame(step)
  }

  function lockOnto(mark) {
    const screen = screenOf(mark)
    stopMotion()
    const token = motionRef.current
    aimingRef.current = true
    setHover(null)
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
      flyTo(focusFrame(mark))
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
    </div>
  )
}
