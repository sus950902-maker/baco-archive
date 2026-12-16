import { useEffect, useRef, useState } from "react"
import { driveId } from "../portrait"

const playerAllow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"

function drivePreviewId(src) {
  return String(src || "").match(/drive\.google\.com\/file\/d\/([^/?#]+)/)?.[1] || ""
}

function AutoVideo({ src, pack = false }) {
  const filmRef = useRef(null)
  useEffect(() => {
    startFilm(filmRef.current)
  }, [src])
  return (
    <video
      ref={filmRef}
      src={src}
      autoPlay
      controls
      playsInline
      preload="auto"
      className={`h-full w-full bg-black object-contain${pack ? " object-right" : ""}`}
    />
  )
}

function startFilm(node) {
  if (!node) return
  node.play().catch(() => {
    node.muted = true
    node.play().catch(() => {})
  })
}

function DriveFilm({ id, name, pack = false }) {
  const filmRef = useRef(null)
  const [frame, setFrame] = useState(false)
  useEffect(() => {
    startFilm(filmRef.current)
  }, [id, frame])
  if (frame) {
    return <iframe title={name || "雲端影片"} src={`https://drive.google.com/file/d/${id}/preview?autoplay=1`} className="h-full w-full bg-black" allow={playerAllow} allowFullScreen />
  }
  return (
    <video
      key={id}
      ref={filmRef}
      src={`https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download`}
      poster={`https://lh3.googleusercontent.com/d/${id}=s800`}
      autoPlay
      controls
      playsInline
      preload="auto"
      onError={() => setFrame(true)}
      className={`h-full w-full bg-black object-contain${pack ? " object-right" : ""}`}
    />
  )
}

function DriveCover({ src, pack = false }) {
  const id = driveId(src)
  if (!id) return <iframe title="雲端影片" src={src} className="h-full w-full bg-black" allow={playerAllow} allowFullScreen />
  return <DriveFilm id={id} pack={pack} />
}

function drivePoster(id, frame) {
  return <img src={`https://lh3.googleusercontent.com/d/${id}=s800`} alt="" referrerPolicy="no-referrer" className={frame} />
}

function CoverFrame({ item, fit = false, pack = false, play = true }) {
  const frame = `${fit ? "h-full w-full bg-black object-contain" : "h-full w-full bg-black/5 object-cover"}${pack ? " object-right" : ""}`
  if (!item || typeof item.src !== "string") return <div className={frame} />
  if (item.kind === "video") {
    if (!play) return <video src={item.src} muted playsInline preload="metadata" className={frame} />
    return <AutoVideo src={item.src} pack={pack} />
  }
  const previewId = item.kind === "embed" ? drivePreviewId(item.src) : ""
  if (previewId) return play ? <DriveFilm id={previewId} name={item.name} pack={pack} /> : drivePoster(previewId, frame)
  if (item.kind === "embed") {
    if (!play) return <div className={frame} />
    return <iframe title={item.name || "影片"} src={item.src} className="h-full w-full bg-black" allow={playerAllow} allowFullScreen />
  }
  if (item.kind === "drive") {
    const id = driveId(item.src)
    if (!play) return id ? drivePoster(id, frame) : <div className={frame} />
    return <DriveCover src={item.src} fit={fit} pack={pack} />
  }
  return <img src={item.src} alt="" referrerPolicy="no-referrer" className={frame} />
}

function canZoom(item) {
  return item?.kind === "image" || item?.kind === "drive"
}

export default function Cover({ media, fit = false, pack = false, play = true, frameClass = "" }) {
  const items = media?.items || []
  const shellRef = useRef(null)
  const [index, setIndex] = useState(0)
  const [motion, setMotion] = useState(null)
  const [scale, setScale] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const pointers = useRef(new Map())
  const pinch = useRef(null)
  const drag = useRef(null)
  const current = items.length ? index % items.length : 0
  const zoomable = canZoom(items[current])
  const arrowClass = "absolute top-1/2 z-10 -translate-y-1/2 border border-white/70 bg-black/60 px-2 py-1 font-mono text-sm text-white hover:border-alert hover:text-alert disabled:opacity-40"
  const viewStyle = { transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`, transformOrigin: "center center" }

  useEffect(() => {
    if (!motion || motion.run) return undefined
    let inner = 0
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => {
        setMotion((value) => (value && !value.run ? { ...value, run: true } : value))
      })
    })
    return () => {
      cancelAnimationFrame(outer)
      cancelAnimationFrame(inner)
    }
  }, [motion])

  useEffect(() => {
    setScale(1)
    setPan({ x: 0, y: 0 })
  }, [current])

  useEffect(() => {
    const node = shellRef.current
    if (!node) return undefined
    const onWheel = (event) => {
      if (!canZoom(items[current])) return
      event.preventDefault()
      event.stopPropagation()
      const next = Math.min(4, Math.max(1, scale * (event.deltaY < 0 ? 1.12 : 1 / 1.12)))
      setScale(next)
      if (next === 1) setPan({ x: 0, y: 0 })
    }
    node.addEventListener("wheel", onWheel, { passive: false })
    return () => node.removeEventListener("wheel", onWheel)
  }, [current, items, scale])

  function onPointerDown(event) {
    if (event.target.closest("button, video, iframe")) return
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, scale }
      drag.current = null
      return
    }
    if (scale <= 1) return
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, pan }
    event.stopPropagation()
  }

  function onPointerMove(event) {
    if (!pointers.current.has(event.pointerId)) return
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pointers.current.size >= 2 && pinch.current && canZoom(items[current])) {
      const [a, b] = [...pointers.current.values()]
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1
      const next = Math.min(4, Math.max(1, pinch.current.scale * (dist / pinch.current.dist)))
      setScale(next)
      if (next === 1) setPan({ x: 0, y: 0 })
      event.stopPropagation()
      return
    }
    const state = drag.current
    if (!state || state.id !== event.pointerId) return
    setPan({ x: state.pan.x + event.clientX - state.x, y: state.pan.y + event.clientY - state.y })
    event.stopPropagation()
  }

  function onPointerUp(event) {
    pointers.current.delete(event.pointerId)
    if (pointers.current.size < 2) pinch.current = null
    if (drag.current?.id === event.pointerId) drag.current = null
  }

  function go(dir) {
    if (motion || items.length < 2) return
    const from = current
    const to = (from + dir + items.length) % items.length
    setScale(1)
    setPan({ x: 0, y: 0 })
    setMotion({ from, to, dir, run: false })
  }

  function placed(dir, run, incoming) {
    if (!run) return incoming ? (dir > 0 ? "100%" : "-100%") : "0%"
    if (incoming) return "0%"
    return dir > 0 ? "-100%" : "100%"
  }

  return (
    <div
      ref={shellRef}
      className={`relative z-0 isolate overflow-hidden bg-black ${zoomable && scale > 1 ? "cursor-grab" : ""} ${frameClass || (fit ? "h-[min(70vh,32rem)]" : "aspect-[4/3]")}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onClick={(event) => {
        if (event.target.closest("button, video, iframe")) event.stopPropagation()
      }}
    >
      {!motion && (
        <div className="absolute inset-0" style={viewStyle}>
          <CoverFrame item={items[current]} fit={fit} pack={pack} play={play} />
        </div>
      )}
      {motion && (
        <>
          <div
            className="absolute inset-0"
            style={{ ...viewStyle, transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale}) translateX(${placed(motion.dir, motion.run, false)})`, transition: motion.run ? "transform 360ms ease" : "none" }}
            onTransitionEnd={(event) => {
              if (event.propertyName !== "transform" || event.target !== event.currentTarget || !motion.run) return
              setIndex(motion.to)
              setMotion(null)
            }}
          >
            <CoverFrame item={items[motion.from]} fit={fit} pack={pack} play={play} />
          </div>
          <div
            className="absolute inset-0"
            style={{ ...viewStyle, transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale}) translateX(${placed(motion.dir, motion.run, true)})`, transition: motion.run ? "transform 360ms ease" : "none" }}
          >
            <CoverFrame item={items[motion.to]} fit={fit} pack={pack} play={play} />
          </div>
        </>
      )}
      {items.length > 1 && (
        <>
          <button type="button" aria-label="上一張" disabled={!!motion} onClick={() => go(-1)} className={`${arrowClass} left-2`}>‹</button>
          <button type="button" aria-label="下一張" disabled={!!motion} onClick={() => go(1)} className={`${arrowClass} right-2`}>›</button>
        </>
      )}
    </div>
  )
}
