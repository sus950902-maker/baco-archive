import { forwardRef, useImperativeHandle, useLayoutEffect, useRef, useState } from "react"
import { clampPortrait, fitPortrait, portraitOffset, portraitRatio, portraitSources } from "../portrait"
import IdCard from "./IdCard"

const PortraitField = forwardRef(function PortraitField({ existingUrl = "", ratio, scale = 1, disabled = false, fileNo = "", avatarUrl = "", name = "", faction = "", department = "", line = "", facebook = "", discord = "", instagram = "", sanity = null, tags = [] }, ref) {
  const frameRef = useRef(null)
  const drag = useRef(null)
  const [link, setLink] = useState(existingUrl)
  const [sources, setSources] = useState(() => portraitSources(existingUrl))
  const [sourceIndex, setSourceIndex] = useState(0)
  const preview = sources[sourceIndex] || ""
  const [natural, setNatural] = useState({ width: 0, height: 0 })
  const [frame, setFrame] = useState({ width: 0, height: 0 })
  const [offset, setOffset] = useState(null)
  const [zoom, setZoom] = useState(scale >= 1 ? scale : 1)
  const [error, setError] = useState("")
  const size = fitPortrait(natural, frame, zoom)
  const placed = offset || portraitOffset(ratio, frame, size)

  useLayoutEffect(() => {
    const node = frameRef.current
    if (!node) return undefined
    const measure = () => {
      const box = node.getBoundingClientRect()
      setFrame((current) => (current.width === box.width && current.height === box.height ? current : { width: box.width, height: box.height }))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [preview])

  useImperativeHandle(ref, () => ({
    url() {
      const next = portraitSources(link)
      if (!link.trim()) return ""
      if (!preview || next[0] !== sources[0]) throw new Error("請先讀取立繪")
      return preview
    },
    ratio() {
      if (!frame.width || !size.width) return { ...(ratio || { x: 0, y: 0 }), scale: zoom }
      return { ...portraitRatio(placed, frame), scale: zoom }
    },
  }))

  function loadLink() {
    const next = portraitSources(link)
    if (!link.trim()) {
      setError("")
      setSources([])
      setSourceIndex(0)
      setNatural({ width: 0, height: 0 })
      setOffset(null)
      return
    }
    if (!next.length) {
      setError("請貼上有效的雲端圖片網址")
      return
    }
    setError("")
    setOffset(null)
    setNatural({ width: 0, height: 0 })
    setSources(next)
    setSourceIndex(0)
  }

  function onPointerDown(event) {
    if (!preview || disabled) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { px: event.clientX, py: event.clientY, x: placed.x, y: placed.y }
  }

  function onPointerMove(event) {
    if (!drag.current) return
    setOffset(
      clampPortrait(
        drag.current.x + event.clientX - drag.current.px,
        drag.current.y + event.clientY - drag.current.py,
        frame,
        size,
      ),
    )
  }

  const portraitImage = preview ? (
    <img
      src={preview}
      alt=""
      draggable={false}
      referrerPolicy="no-referrer"
      onLoad={(event) => {
        setError("")
        setNatural({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })
      }}
      onError={() => {
        if (sourceIndex + 1 < sources.length) {
          setSourceIndex(sourceIndex + 1)
          return
        }
        setSources([])
        setSourceIndex(0)
        setError("無法從這個雲端網址讀取立繪。請確認連結已開放檢視，並貼上檔案分享網址。")
      }}
      className="absolute max-w-none select-none"
      style={{ width: size.width || undefined, height: size.height || undefined, left: placed.x, top: placed.y }}
    />
  ) : (
    <span className="flex h-full items-center justify-center px-2 text-center font-mono text-[10px] text-[#8a8a8a]">立繪</span>
  )

  return (
    <div className="min-w-0 max-w-full">
      <div className="flex min-w-0 flex-wrap items-end gap-3">
        <label className="min-w-0 flex-1 font-mono text-[11px] tracking-[0.16em] text-ash sm:min-w-48">
          雲端網址
          <input
            value={link}
            disabled={disabled}
            placeholder="https://"
            onChange={(event) => setLink(event.target.value)}
            className="mt-2 w-full border border-black/20 bg-white px-3 py-2 font-mono text-sm text-black outline-none focus:border-alert"
          />
        </label>
        <button type="button" disabled={disabled} onClick={loadLink} className="border border-black/20 px-3 py-2 font-mono text-xs tracking-wide text-ink hover:border-alert hover:text-alert">
          [ 讀取立繪 ]
        </button>
      </div>
      {preview && (
        <label className="mt-3 block font-mono text-[11px] tracking-[0.16em] text-ash">
          放大
          <input
            type="range"
            min="1"
            max="12"
            step="0.01"
            value={zoom}
            disabled={disabled}
            onChange={(event) => {
              const nextZoom = Number(event.target.value)
              const current = fitPortrait(natural, frame, zoom)
              const upcoming = fitPortrait(natural, frame, nextZoom)
              const centerX = placed.x + current.width / 2
              const centerY = placed.y + current.height / 2
              setZoom(nextZoom)
              setOffset(clampPortrait(centerX - upcoming.width / 2, centerY - upcoming.height / 2, frame, upcoming))
            }}
            className="mt-2 block w-full max-w-full accent-alert"
          />
        </label>
      )}
      <p className="mt-2 font-mono text-[10px] tracking-wide text-ash">在右側立繪編輯卡上放大並拖曳。超出框線的部分會被裁切。</p>
      {error && <p className="mt-2 font-mono text-[11px] text-alert">{error}</p>}
      <div className="mt-4 grid items-start gap-6 sm:grid-cols-2">
      <div>
        <p className="text-center font-mono text-[11px] tracking-[0.16em] text-ash">角色卡預覽</p>
        <div className="roster-slot mt-2">
        <div
          className="id-stage"
          onPointerMove={(event) => {
            if (event.pointerType !== "mouse") return
            const node = event.currentTarget
            const box = node.getBoundingClientRect()
            const x = (event.clientX - box.left) / box.width - 0.5
            const y = (event.clientY - box.top) / box.height - 0.5
            node.style.setProperty("--tilt-x", `${(y * 16).toFixed(2)}deg`)
            node.style.setProperty("--tilt-y", `${(-x * 18).toFixed(2)}deg`)
            node.style.setProperty("--shade-x", `${(-x * 10).toFixed(1)}px`)
            node.style.setProperty("--shade-y", `${(-y * 8).toFixed(1)}px`)
            node.style.setProperty("--edge-x", `${(x * 3).toFixed(2)}px`)
            node.style.setProperty("--edge-y", `${(Math.max(0, y) * 3).toFixed(2)}px`)
            node.style.setProperty("--glare-x", `${(84 + x * 28).toFixed(1)}%`)
            node.style.setProperty("--glare-y", `${(10 + y * 24).toFixed(1)}%`)
            node.style.setProperty("--glare", Math.min(0.68, Math.max(0.2, 0.38 + x * 0.26 - y * 0.26)).toFixed(2))
          }}
          onPointerLeave={(event) => {
            const node = event.currentTarget
            node.style.removeProperty("--tilt-x")
            node.style.removeProperty("--tilt-y")
            node.style.removeProperty("--shade-x")
            node.style.removeProperty("--shade-y")
            node.style.removeProperty("--edge-x")
            node.style.removeProperty("--edge-y")
            node.style.removeProperty("--glare-x")
            node.style.removeProperty("--glare-y")
            node.style.removeProperty("--glare")
          }}
        >
        <div className="id-shade" aria-hidden="true" />
        <div className="id-tilt">
        <span className="id-edge" aria-hidden="true"><span className="id-edge-shape"></span></span>
        <IdCard
          mode="preview"
          fileNo={fileNo}
          name={name}
          faction={faction}
          department={department}
          line={line}
          facebook={facebook}
          discord={discord}
          instagram={instagram}
          avatarUrl={avatarUrl}
          portraitNode={portraitImage}
          sanity={sanity}
          tags={tags}
        />
        </div>
        </div>
        </div>
      </div>
      <div>
        <p className="text-center font-mono text-[11px] tracking-[0.16em] text-ash">立繪編輯</p>
        <div className="roster-slot mt-2">
          <IdCard
            mode="edit"
            fileNo={fileNo}
            name={name}
            faction={faction}
            department={department}
            line={line}
            facebook={facebook}
            discord={discord}
            instagram={instagram}
            avatarUrl={avatarUrl}
            portraitNode={portraitImage}
            sanity={sanity}
            tags={tags}
            frameRef={frameRef}
            onStandPointerDown={onPointerDown}
            onStandPointerMove={onPointerMove}
            onStandPointerUp={() => {
              drag.current = null
            }}
          />
        </div>
      </div>
      </div>
    </div>
  )
})

export default PortraitField
