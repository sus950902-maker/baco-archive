import { useState } from "react"
import { driveId } from "../portrait"

function DriveFile({ src }) {
  const id = driveId(src)
  const [embed, setEmbed] = useState(!id)
  if (!id || embed) {
    return <iframe title="雲端影片" src={id ? `https://drive.google.com/file/d/${id}/preview` : src} className="aspect-video w-full border border-black/10" allow="autoplay" />
  }
  return (
    <img
      src={`https://lh3.googleusercontent.com/d/${id}=s2000`}
      alt=""
      referrerPolicy="no-referrer"
      onError={() => setEmbed(true)}
      className="max-h-80 w-full object-contain"
    />
  )
}

function MediaItem({ item }) {
  if (item.kind === "video") {
    return <video src={item.src} controls preload="metadata" className="max-h-80 w-full bg-black" />
  }
  if (item.kind === "embed") {
    return <iframe title={item.name || "雲端影片"} src={item.src} className="aspect-video w-full border border-black/10" allow="autoplay" />
  }
  if (item.kind === "drive") return <DriveFile src={item.src} />
  return <img src={item.src} alt={item.name || ""} referrerPolicy="no-referrer" className="max-h-80 w-full object-contain" />
}

export default function IncidentMedia({ media }) {
  if (!media?.items?.length) return null
  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      {media.items.map((item, index) => (
        <figure key={`${item.src}-${index}`} className="min-w-0">
          <MediaItem item={item} />
          {item.name && <figcaption className="mt-1 truncate font-mono text-[10px] text-ash">{item.name}</figcaption>}
        </figure>
      ))}
    </div>
  )
}
