import { driveId, portraitSources } from "./portrait"

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|avif|bmp)(?:$|[?#])/i
const VIDEO_EXT = /\.(mp4|webm|mov|m4v|ogv)(?:$|[?#])/i

function fileName(url) {
  const name = decodeURIComponent(url.pathname.split("/").filter(Boolean).pop() || "")
  return name.slice(0, 120)
}

function folderId(url) {
  const host = url.hostname.replace(/^www\./, "")
  if (host !== "drive.google.com" && host !== "docs.google.com") return ""
  return url.pathname.match(/\/folders\/([^/?#]+)/)?.[1]
    || (url.pathname.includes("folderview") ? url.searchParams.get("id") || "" : "")
}

function youtubeId(url) {
  const host = url.hostname.replace(/^www\./, "")
  if (host === "youtu.be") return url.pathname.split("/").filter(Boolean)[0] || ""
  if (host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com") {
    if (url.pathname === "/watch") return url.searchParams.get("v") || ""
    return url.pathname.match(/\/(?:shorts|embed)\/([^/?#]+)/)?.[1] || ""
  }
  return ""
}

export function readMedia(data) {
  const items = Array.isArray(data?.media?.items)
    ? data.media.items.filter((item) => item && typeof item.src === "string" && typeof item.kind === "string")
    : []
  if (!items.length) return null
  return { url: data.media.url || "", items }
}

export async function resolveCloudMedia(value) {
  const raw = String(value || "").trim()
  let url
  try {
    url = new URL(raw)
  } catch {
    throw new Error("請貼上圖片、影片或 Google 雲端資料夾連結")
  }
  if (url.protocol !== "https:") throw new Error("雲端連結需要是 https")
  const folder = folderId(url)
  if (folder) {
    const response = await fetch(`/api/drive-folder?id=${encodeURIComponent(folder)}`)
    const payload = await response.json().catch(() => ({}))
    if (!response.ok || !Array.isArray(payload.items) || !payload.items.length) {
      throw new Error(payload.error || "無法讀取資料夾")
    }
    return { url: raw, items: payload.items }
  }
  const host = url.hostname.replace(/^www\./, "")
  const youtube = youtubeId(url)
  if (youtube) return { url: raw, items: [{ src: `https://www.youtube.com/embed/${youtube}`, name: "", kind: "embed" }] }
  const vimeo = host === "vimeo.com" || host === "player.vimeo.com" ? url.pathname.match(/(\d{6,})/)?.[1] : ""
  if (vimeo) return { url: raw, items: [{ src: `https://player.vimeo.com/video/${vimeo}`, name: "", kind: "embed" }] }
  const direct = portraitSources(raw)[0] || raw
  if (VIDEO_EXT.test(url.pathname) || VIDEO_EXT.test(direct)) {
    return { url: raw, items: [{ src: direct, name: fileName(url), kind: "video" }] }
  }
  const id = driveId(raw)
  if (id && (host === "drive.google.com" || host === "docs.google.com" || host === "lh3.googleusercontent.com")) {
    return { url: raw, items: [{ src: `https://drive.google.com/file/d/${id}/view`, name: fileName(url), kind: "drive" }] }
  }
  if (IMAGE_EXT.test(url.pathname) || host.endsWith("dropbox.com") || host.endsWith("dropboxusercontent.com") || host.includes("cloudinary.com") || host.endsWith("googleusercontent.com")) {
    return { url: raw, items: [{ src: direct, name: fileName(url), kind: "image" }] }
  }
  throw new Error("請貼上圖片、影片或已開放檢視的 Google 雲端資料夾連結")
}
