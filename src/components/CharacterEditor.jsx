import { useEffect, useRef, useState } from "react"
import { doc, onSnapshot, serverTimestamp, updateDoc } from "firebase/firestore"
import { reserveCharacterWrite } from "../accountWrite"
import { markRosterDirty } from "../boundRoster"
import { assignFileNumbers, CHARACTER_TAGS, characterTags, departmentOptions, FACTION_COLOR, factionHasDepartment, NUMBERED_FACTIONS, publishCharacterAnnouncement, sanityStat } from "../characters"
import { db } from "../firebase"
import { subscribeSiteControls, taipeiDay } from "../siteControls"
import { deleteStoredImage, publicIdFromUrl, uploadImage } from "../media"
import ImageField from "./ImageField"
import PortraitField from "./PortraitField"

const fieldClass = "mt-2 w-full border border-black/20 bg-white px-3 py-2 text-sm text-black outline-none focus:border-alert"

const SOCIAL_FIELDS = [
  ["facebook", "Facebook", "這裡可以貼上你FB的個人檔案連結"],
  ["discord", "Discord", "這裡可以貼上你Discord社團內建立的討論串連結"],
  ["instagram", "Instagram", "這裡可以貼上你IG的個人檔案連結"],
]

function normalizeSocialLink(value) {
  const text = String(value || "").trim()
  if (!text) return ""
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`)
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : ""
  } catch {
    return ""
  }
}

export default function CharacterEditor({ character, staff = false, onNotice, onSaved, onCancel }) {
  const [name, setName] = useState(character.name === "未命名" ? "" : character.name)
  const faction = character.faction
  const hasDepartment = factionHasDepartment(faction)
  const departmentChoices = departmentOptions(faction)
  const [department, setDepartment] = useState(() => {
    const options = departmentOptions(character.faction)
    if (options.includes(character.department)) return character.department
    return character.faction === "調查員" || character.faction === "議會" ? options[0] : options[options.length - 1]
  })
  const [line, setLine] = useState(character.line || "")
  const [links, setLinks] = useState(() => ({
    facebook: character.facebook || "",
    discord: character.discord || "",
    instagram: character.instagram || "",
  }))
  const [linkOn, setLinkOn] = useState(() => ({
    facebook: Boolean(character.facebook),
    discord: Boolean(character.discord),
    instagram: Boolean(character.instagram),
  }))
  const [tags, setTags] = useState(() => characterTags(character.tags))
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState("")
  const [error, setError] = useState("")
  const [fileNo, setFileNo] = useState(character.fileNo || "")
  const [editCount, setEditCount] = useState(0)
  const [editDay, setEditDay] = useState("")
  const [editQuota, setEditQuota] = useState(false)
  const avatarRef = useRef(null)
  const portraitRef = useRef(null)
  const slim = !("bio" in character)
  const storedRef = useRef({
    ready: !slim,
    avatarPublicId: character.avatarPublicId || "",
    portraitPublicId: character.portraitPublicId || "",
  })
  const lineEdited = useRef(false)
  const linksEdited = useRef(false)
  const quotaOn = editQuota && !staff
  const tagsSeeded = useRef(false)
  const quotaBlocked = quotaOn && editCount >= 5 && editDay === taipeiDay()
  const departmentChanged = hasDepartment && department !== (character.department || "")
  const sanity = sanityStat({ ...character, faction, department })

  useEffect(() => subscribeSiteControls((controls) => setEditQuota(controls.editQuota)), [])

  useEffect(() => {
    if (NUMBERED_FACTIONS.includes(faction)) assignFileNumbers(faction).catch(() => {})
    return onSnapshot(doc(db, "characters", character.id), (snap) => {
      const data = snap.exists() ? snap.data() : {}
      setFileNo(data.fileNo || "")
      setEditCount(data.editCount || 0)
      setEditDay(data.editDay || "")
      if (!lineEdited.current) setLine(typeof data.line === "string" ? data.line : "")
      if (!linksEdited.current) {
        const next = {
          facebook: typeof data.facebook === "string" ? data.facebook : "",
          discord: typeof data.discord === "string" ? data.discord : "",
          instagram: typeof data.instagram === "string" ? data.instagram : "",
        }
        setLinks(next)
        setLinkOn({ facebook: Boolean(next.facebook), discord: Boolean(next.discord), instagram: Boolean(next.instagram) })
      }
      if (!tagsSeeded.current) {
        tagsSeeded.current = true
        setTags(characterTags(data.tags))
      }
      storedRef.current = {
        ready: true,
        avatarPublicId: data.avatarPublicId || storedRef.current.avatarPublicId,
        portraitPublicId: data.portraitPublicId || storedRef.current.portraitPublicId,
      }
    })
  }, [character.id, faction])

  async function save(event) {
    event.preventDefault()
    const nextName = name.trim()
    if (!nextName) {
      setError("請填寫角色名稱")
      return
    }
    if (quotaBlocked) {
      setError("今日的修改次數已用完")
      return
    }
    if (!storedRef.current.ready) {
      setError("檔案讀取中")
      return
    }
    const savedLinks = {}
    for (const [key, label] of [["facebook", "Facebook"], ["discord", "Discord"], ["instagram", "Instagram"]]) {
      if (!linkOn[key]) {
        savedLinks[key] = ""
        continue
      }
      const href = normalizeSocialLink(links[key])
      if (!href) {
        setError(`請填寫${label}連結`)
        return
      }
      savedLinks[key] = href
    }
    setBusy(true)
    setError("")
    try {
      setStatus("影像壓縮中")
      const avatarFile = await avatarRef.current?.prepare()
      const patch = {
        name: nextName,
        line: line.trim(),
        ...savedLinks,
        updatedAt: serverTimestamp(),
        tags,
      }
      if (hasDepartment) patch.department = department
      if (departmentChanged && sanity) {
        patch.sanity = sanity.value
        patch.sanityCap = sanity.cap
        patch.condition = sanity.condition
      }
      if (avatarFile) {
        setStatus("頭像上傳中")
        const uploaded = await uploadImage(avatarFile)
        patch.avatarUrl = uploaded.secure_url
        patch.avatarPublicId = uploaded.public_id
      }
      const portraitUrl = portraitRef.current?.url() || ""
      if (portraitUrl) {
        const next = portraitRef.current.ratio()
        patch.portraitUrl = portraitUrl
        patch.portraitPublicId = ""
        patch.portraitX = next.x
        patch.portraitY = next.y
        patch.portraitScale = next.scale
      } else if (character.portraitUrl) {
        patch.portraitUrl = ""
        patch.portraitPublicId = ""
      }
      const previousAvatarId = storedRef.current.avatarPublicId
      const previousPortraitId = storedRef.current.portraitPublicId
      setStatus("檔案寫入中")
      await reserveCharacterWrite(character.id)
      const firstSave = !character.name || character.name === "未命名"
      if (quotaOn) {
        if (editCount < 5) patch.editCount = editCount + 1
        else {
          patch.editCount = editCount
          patch.editDay = taipeiDay()
        }
      }
      await updateDoc(doc(db, "characters", character.id), patch)
      markRosterDirty()
      if (firstSave) {
        try {
          await publishCharacterAnnouncement({ id: character.id, name: nextName, fileNo, faction })
        } catch {
          // 檔案已儲存。公告寫入失敗時不撤回這次儲存。
        }
      }
      if (avatarFile) deleteStoredImage(previousAvatarId || publicIdFromUrl(character.avatarUrl))
      if (character.portraitUrl && portraitUrl !== character.portraitUrl) {
        deleteStoredImage(previousPortraitId || publicIdFromUrl(character.portraitUrl))
      }
      onSaved({
        ...character,
        ...patch,
        avatarUrl: patch.avatarUrl || character.avatarUrl,
        avatarPublicId: patch.avatarPublicId || previousAvatarId,
        portraitUrl: patch.portraitUrl ?? character.portraitUrl,
        portraitPublicId: patch.portraitPublicId ?? previousPortraitId,
        portraitX: patch.portraitX ?? character.portraitX,
        portraitY: patch.portraitY ?? character.portraitY,
        portraitScale: patch.portraitScale ?? character.portraitScale,
        updatedAt: Date.now(),
      })
      setStatus("")
      onNotice({ code: "CHARACTER // UPDATED", message: "角色卡已更新。舊頭像已由新圖取代。" })
    } catch (saveError) {
      setError(saveError.message || "角色卡更新失敗")
      setStatus("")
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="roster-section mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
      <div className="reveal-right mb-5">
        <p className="font-mono text-[11px] tracking-[0.22em]" style={{ color: FACTION_COLOR[faction] || "#246b3d" }}>
          UID：{character.uid} // {faction}
        </p>
        <h2 className="mt-2 text-2xl font-medium sm:text-3xl">編輯角色卡</h2>
      </div>
      <form onSubmit={save} className="panel editor-sheet hud-corner grid min-w-0 max-w-full gap-4 p-5 sm:p-6">
        <div className="grid items-end gap-4 sm:grid-cols-[minmax(0,1fr)_9rem]">
          <label className="font-mono text-[11px] tracking-[0.16em] text-ash">
            角色名稱
            <input value={name} maxLength={32} disabled={busy} onChange={(event) => setName(event.target.value)} className={fieldClass} />
          </label>
          <label className="font-mono text-[11px] tracking-[0.16em] text-ash">
            {faction === "議會" ? "代號" : "編號"}
            <input value={fileNo || "—"} readOnly disabled className={`${fieldClass} cursor-default disabled:opacity-100`} />
          </label>
        </div>
        <p className="font-mono text-[11px] tracking-[0.16em] text-ash">
          陣營 // <span style={{ color: FACTION_COLOR[faction] || "#1a1a1a" }}>{faction}</span>
        </p>
        {hasDepartment && (
          <label className="font-mono text-[11px] tracking-[0.16em] text-ash">
            所屬部門
            <select value={department} disabled={busy} onChange={(event) => setDepartment(event.target.value)} className={fieldClass}>
              {departmentChoices.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
        )}
        <div>
          <p className="font-mono text-[11px] tracking-[0.16em] text-ash">詞條　最多 3 條</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {CHARACTER_TAGS.map((item) => {
              const picked = tags.includes(item)
              return (
                <button
                  key={item}
                  type="button"
                  disabled={busy || (!picked && tags.length >= 3)}
                  onClick={() => setTags((current) => picked ? current.filter((entry) => entry !== item) : [...current, item])}
                  className={`rounded-full border px-3 py-1 font-mono text-[11px] disabled:opacity-40 ${picked ? (item === "不可互動" ? "border-[#a81010] bg-[#a81010] text-white" : "border-black bg-black text-white") : "border-black/25 text-ash hover:border-black hover:text-ink"}`}
                >
                  {item}
                </button>
              )
            })}
          </div>
        </div>
        <label className="font-mono text-[11px] tracking-[0.16em] text-ash">
          想說的一句話
          <input value={line} maxLength={32} disabled={busy} placeholder="滑鼠移上角卡時顯示，不必輸入引號" onChange={(event) => { lineEdited.current = true; setLine(event.target.value) }} className={`${fieldClass} relative z-10`} />
        </label>
        <div>
          <p className="font-mono text-[11px] tracking-[0.16em] text-ash">社群圖示</p>
          <div className="mt-2 flex flex-col gap-3">
            {SOCIAL_FIELDS.map(([key, label, hint]) => (
              <div key={key}>
                <div className="flex items-center gap-3">
                  <label className="flex w-28 shrink-0 items-center gap-2 font-mono text-[11px] tracking-[0.12em] text-ink">
                    <input
                      type="checkbox"
                      checked={linkOn[key]}
                      disabled={busy}
                      onChange={(event) => {
                        linksEdited.current = true
                        setLinkOn((current) => ({ ...current, [key]: event.target.checked }))
                      }}
                      className="accent-black"
                    />
                    {label}
                  </label>
                  {linkOn[key] && (
                    <input
                      value={links[key]}
                      disabled={busy}
                      placeholder="https://"
                      onChange={(event) => {
                        linksEdited.current = true
                        setLinks((current) => ({ ...current, [key]: event.target.value }))
                      }}
                      className="min-w-0 flex-1 border border-black/20 bg-white px-3 py-2 text-sm text-black outline-none focus:border-alert"
                    />
                  )}
                </div>
                {linkOn[key] && (
                  <p className="mt-1 pl-[7.75rem] font-mono text-[11px] leading-relaxed tracking-wide text-ash">{hint}</p>
                )}
              </div>
            ))}
          </div>
        </div>
        <ImageField ref={avatarRef} label="兩吋照片" kind="avatar" existingUrl={character.avatarUrl} disabled={busy} />
        {status && <p className="font-mono text-[11px] text-signal">{status}</p>}
        {error && <p className="font-mono text-[11px] text-alert">{error}</p>}
        <PortraitField
          ref={portraitRef}
          existingUrl={character.portraitUrl}
          ratio={{ x: character.portraitX, y: character.portraitY }}
          scale={character.portraitScale}
          fileNo={fileNo}
          avatarUrl={character.avatarUrl}
          name={name.trim() || "未命名"}
          faction={faction}
          department={hasDepartment ? department : ""}
          line={line}
          facebook={linkOn.facebook ? links.facebook.trim() || "on" : ""}
          discord={linkOn.discord ? links.discord.trim() || "on" : ""}
          instagram={linkOn.instagram ? links.instagram.trim() || "on" : ""}
          sanity={sanity}
          tags={tags}
          disabled={busy}
        />
        {quotaOn && (
          <p className="text-center font-mono text-[11px] tracking-wide text-ash">
            {editCount < 5 ? `剩餘修改 ${5 - editCount} 次` : quotaBlocked ? "今日的修改次數已用完" : "今日可修改 1 次"}
          </p>
        )}
        <div className="flex justify-center gap-3">
          <button type="submit" disabled={busy || quotaBlocked} className="w-fit border border-black px-3 py-2 font-mono text-xs tracking-wide text-ink hover:border-alert hover:text-alert disabled:opacity-40">
            [ 儲存檔案 ]
          </button>
          <button type="button" disabled={busy} onClick={onCancel} className="w-fit border border-alert px-3 py-2 font-mono text-xs tracking-wide text-alert hover:bg-alert hover:text-white disabled:opacity-40">
            [ 取消 ]
          </button>
        </div>
      </form>
    </section>
  )
}
