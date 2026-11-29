import { useEffect, useState } from "react"
import { driveId } from "../portrait"

const playerAllow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"

function drivePreviewId(src) {
  return String(src || "").match(/drive\.google\.com\/file\/d\/([^/?#]+)/)?.[1] || ""
}

function DriveFilm({ id, name, pack = false }) {
  const [frame, setFrame] = useState(false)
  if (frame) {
    return <iframe title={name || "雲端影片"} src={`https://drive.google.com/file/d/${id}/preview`} className="h-full w-full bg-black" allow={playerAllow} allowFullScreen />
  }
  return (
    <video
      key={id}
      src={`https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download`}
      poster={`https://lh3.googleusercontent.com/d/${id}=s800`}
      controls
      playsInline
      preload="metadata"
      onError={() => setFrame(true)}
      className={`h-full w-full bg-black object-contain${pack ? " object-right" : ""}`}
    />
  )
}

function DriveCover({ src, fit = false, pack = false }) {
  const id = driveId(src)
  const [player, setPlayer] = useState(false)
  const frame = `${fit ? "h-full w-full bg-black object-contain" : "h-full w-full bg-black/5 object-cover"}${pack ? " object-right" : ""}`
  if (!id) return <iframe title="雲端影片" src={src} className="h-full w-full bg-black" allow={playerAllow} allowFullScreen />
  if (player) return <DriveFilm id={id} pack={pack} />
  return (
    <button type="button" onClick={() => setPlayer(true)} className="relative block h-full w-full">
      <img src={`https://lh3.googleusercontent.com/d/${id}=${fit ? "s1600" : "s800"}`} alt="" referrerPolicy="no-referrer" onError={() => setPlayer(true)} className={frame} />
      <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 border border-white/70 bg-black/60 px-3 py-1 font-mono text-xs text-white">播放</span>
    </button>
  )
}

function CoverFrame({ item, fit = false, pack = false }) {
  const frame = `${fit ? "h-full w-full bg-black object-contain" : "h-full w-full bg-black/5 object-cover"}${pack ? " object-right" : ""}`
  if (!item) return <div className={frame} />
  if (item.kind === "video") return <video src={item.src} controls playsInline preload="metadata" className={`h-full w-full bg-black object-contain${pack ? " object-right" : ""}`} />
  const previewId = item.kind === "embed" ? drivePreviewId(item.src) : ""
  if (previewId) return <DriveFilm id={previewId} name={item.name} pack={pack} />
  if (item.kind === "embed") return <iframe title={item.name || "影片"} src={item.src} className="h-full w-full bg-black" allow={playerAllow} allowFullScreen />
  if (item.kind === "drive") return <DriveCover src={item.src} fit={fit} pack={pack} />
  return <img src={item.src} alt="" referrerPolicy="no-referrer" className={frame} />
}

export default function Cover({ media, fit = false, pack = false, frameClass = "" }) {
  const items = media?.items || []
  const [index, setIndex] = useState(0)
  const [motion, setMotion] = useState(null)
  const current = items.length ? index % items.length : 0
  const arrowClass = "absolute top-1/2 z-10 -translate-y-1/2 border border-white/70 bg-black/60 px-2 py-1 font-mono text-sm text-white hover:border-alert hover:text-alert disabled:opacity-40"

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

  function go(dir) {
    if (motion || items.length < 2) return
    const from = current
    const to = (from + dir + items.length) % items.length
    setMotion({ from, to, dir, run: false })
  }

  function placed(dir, run, incoming) {
    if (!run) return incoming ? (dir > 0 ? "100%" : "-100%") : "0%"
    if (incoming) return "0%"
    return dir > 0 ? "-100%" : "100%"
  }

  return (
    <div
      className={`relative overflow-hidden bg-black ${frameClass || (fit ? "h-[min(70vh,32rem)]" : "aspect-[4/3]")}`}
      onClick={(event) => {
        if (event.target.closest("button, video, iframe")) event.stopPropagation()
      }}
    >
      {!motion && (
        <div className="absolute inset-0">
          <CoverFrame item={items[current]} fit={fit} pack={pack} />
        </div>
      )}
      {motion && (
        <>
          <div
            className="absolute inset-0"
            style={{ transform: `translateX(${placed(motion.dir, motion.run, false)})`, transition: motion.run ? "transform 360ms ease" : "none" }}
            onTransitionEnd={(event) => {
              if (event.propertyName !== "transform" || event.target !== event.currentTarget || !motion.run) return
              setIndex(motion.to)
              setMotion(null)
            }}
          >
            <CoverFrame item={items[motion.from]} fit={fit} pack={pack} />
          </div>
          <div
            className="absolute inset-0"
            style={{ transform: `translateX(${placed(motion.dir, motion.run, true)})`, transition: motion.run ? "transform 360ms ease" : "none" }}
          >
            <CoverFrame item={items[motion.to]} fit={fit} pack={pack} />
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
