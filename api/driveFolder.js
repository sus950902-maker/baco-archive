const MEDIA = /\.(png|jpe?g|gif|webp|avif|bmp|mp4|webm|mov|m4v|ogv)$/i
const VIDEO = /\.(mp4|webm|mov|m4v|ogv)$/i

function decodeName(value) {
  return String(value || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim()
    .slice(0, 120)
}

function mediaItem(fileId, name) {
  if (VIDEO.test(name)) {
    return { src: `https://drive.google.com/file/d/${fileId}/preview`, name, kind: "embed" }
  }
  return { src: `https://lh3.googleusercontent.com/d/${fileId}=s2000`, name, kind: "image" }
}

function collect(html) {
  const items = []
  const seen = new Set()
  const push = (fileId, name) => {
    if (!fileId || seen.has(fileId) || !MEDIA.test(name) || items.length >= 40) return
    seen.add(fileId)
    items.push(mediaItem(fileId, name))
  }
  for (const block of html.split('id="entry-').slice(1)) {
    push(block.match(/^([a-zA-Z0-9_-]+)/)?.[1], decodeName(block.match(/flip-entry-title[^>]*>([^<]+)/)?.[1]))
  }
  if (!items.length) {
    const loose = /\/file\/d\/([a-zA-Z0-9_-]+)\/[\s\S]{0,400}?([^<>"']+\.(?:png|jpe?g|gif|webp|avif|bmp|mp4|webm|mov|m4v|ogv))/gi
    for (const match of html.matchAll(loose)) push(match[1], decodeName(match[2]))
  }
  return items
}

export async function listDriveMedia(id) {
  if (!/^[a-zA-Z0-9_-]{10,80}$/.test(String(id || ""))) throw new Error("資料夾連結無效")
  const response = await fetch(`https://drive.google.com/embeddedfolderview?id=${id}`, {
    headers: { "User-Agent": "Mozilla/5.0" },
    redirect: "follow",
  })
  if (!response.ok || !String(response.url).includes("drive.google.com")) {
    throw new Error("無法讀取資料夾。請確認已設為知道連結的任何人可檢視。")
  }
  const items = collect((await response.text()).slice(0, 2_000_000))
  if (!items.length) throw new Error("資料夾裡沒有可讀取的圖片或影片。請確認連結已開放檢視。")
  return items
}
