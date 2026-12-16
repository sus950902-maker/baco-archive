import { useEffect, useRef, useState } from "react"
import { addDoc, collection, doc, onSnapshot, orderBy, query, serverTimestamp, Timestamp, updateDoc } from "firebase/firestore"
import { intelBonus, intelStep, sanityCost } from "../anomaly"
import { FACTION_COLOR, isInvestigatorFaction } from "../characters"
import { peekBoundRoster, subscribeBoundRoster } from "../boundRoster"
import { readActiveCharacterId, subscribeActiveCharacter } from "./TopBar"
import { readMedia, resolveCloudMedia } from "../cloudMedia"
import IncidentCover from "./IncidentCover"
import GradeMark from "./GradeMark"
import WorldMap from "./WorldMap"
import { db } from "../firebase"

const fieldClass = "mt-2 w-full border border-black/20 bg-white px-3 py-2 text-sm text-black outline-none focus:border-alert"
const buttonClass = "border border-black px-3 py-2 font-mono text-xs tracking-wide text-ink hover:border-alert hover:text-alert disabled:opacity-40"

function asText(value) {
  return typeof value === "string" || typeof value === "number" ? String(value) : ""
}

function asList(value) {
  return Array.isArray(value) ? value.filter((item) => item && typeof item === "object") : []
}

function readIncident(id, data) {
  const source = data && typeof data === "object" ? data : {}
  const pending = source.pendingHandling && typeof source.pendingHandling === "object" ? source.pendingHandling : null
  return {
    id,
    title: asText(source.title),
    text: asText(source.text),
    authorName: asText(source.authorName),
    authorCharacterId: asText(source.authorCharacterId),
    victims: asList(source.victims),
    clues: Array.isArray(source.clues) ? source.clues.map((item) => asText(item)) : [],
    media: readMedia(source),
    revealed: Number(source.revealed) || 0,
    parses: asList(source.parses),
    status: asText(source.status) || "pending",
    threat: Number(source.threat) || 0,
    initialThreat: Number(source.initialThreat) || 0,
    grade: asText(source.grade),
    handlings: asList(source.handlings).map((item) => ({
      ...item,
      name: asText(item.name),
      outcome: asText(item.outcome),
      total: Number(item.total) || 0,
      score: Number(item.score) || 0,
      bonus: Number(item.bonus) || 0,
      threatAfter: Number(item.threatAfter) || 0,
      cost: Number(item.cost) || 0,
    })),
    pendingHandling: pending,
    createdAt: source.createdAt?.toMillis?.() || 0,
  }
}

function readFocusId() {
  const hash = window.location.hash
  if (!hash.startsWith("#disaster/")) return ""
  try {
    return decodeURIComponent(hash.slice("#disaster/".length))
  } catch {
    return ""
  }
}

function outcomeLabel(outcome) {
  if (outcome === "success") return "處理成功"
  if (outcome === "failure") return "處理失敗"
  return "處理持平"
}

function isHandlingImage(media) {
  const item = media?.items?.[0]
  return media?.items?.length === 1 && item && (item.kind === "image" || item.kind === "drive")
}

function HandlingImage({ value, disabled, onChange, onMedia }) {
  const [preview, setPreview] = useState(null)
  const [note, setNote] = useState("")
  const report = useRef(onMedia)
  report.current = onMedia

  useEffect(() => {
    const link = value.trim()
    if (!link) {
      setPreview(null)
      setNote("")
      report.current(null)
      return undefined
    }
    let ignore = false
    setPreview(null)
    setNote("讀取預覽")
    const timer = setTimeout(async () => {
      try {
        const media = await resolveCloudMedia(link)
        if (ignore) return
        if (!isHandlingImage(media)) {
          setPreview(null)
          setNote("請貼上一張圖片連結")
          report.current(null)
          return
        }
        setPreview(media)
        setNote("")
        report.current(media)
      } catch (previewError) {
        if (ignore) return
        setPreview(null)
        setNote(previewError.message || "無法預覽圖片")
        report.current(null)
      }
    }, 450)
    return () => {
      ignore = true
      clearTimeout(timer)
    }
  }, [value])

  return (
    <div>
      <label className="font-mono text-[11px] tracking-[0.16em] text-ash">
        處理圖片連結
        <input value={value} disabled={disabled} placeholder="貼上圖片連結後才能投稿" onChange={(event) => onChange(event.target.value)} className={fieldClass} />
      </label>
      {preview && (
        <div className="mx-auto mt-3 w-full max-w-3xl overflow-hidden border border-black/10">
          <IncidentCover media={preview} fit />
        </div>
      )}
      {note && <p className={`mt-2 font-mono text-[11px] ${note === "讀取預覽" ? "text-ash" : "text-alert"}`}>{note}</p>}
    </div>
  )
}

export default function DisasterBoard({ user, onNotice }) {
  const [records, setRecords] = useState(() => peekBoundRoster().records)
  const [activeId, setActiveId] = useState(() => readActiveCharacterId(user?.uid))
  const [incidents, setIncidents] = useState([])
  const [title, setTitle] = useState("")
  const [text, setText] = useState("")
  const [clues, setClues] = useState([""])
  const [victims, setVictims] = useState([])
  const [victimQuery, setVictimQuery] = useState("")
  const [victimOpen, setVictimOpen] = useState(false)
  const victimBox = useRef(null)
  const [point, setPoint] = useState(null)
  const [mediaLink, setMediaLink] = useState("")
  const [mediaPreview, setMediaPreview] = useState(null)
  const [mediaNote, setMediaNote] = useState("")
  const [handlingText, setHandlingText] = useState({})
  const [handlingLink, setHandlingLink] = useState({})
  const [handlingMedia, setHandlingMedia] = useState({})
  const [composing, setComposing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [focusId, setFocusId] = useState(() => readFocusId())

  useEffect(() => subscribeBoundRoster((snapshot) => setRecords(Array.isArray(snapshot.records) ? snapshot.records : [])), [])
  useEffect(() => subscribeActiveCharacter(setActiveId), [])
  useEffect(() => {
    const syncFocus = () => setFocusId(readFocusId())
    window.addEventListener("hashchange", syncFocus)
    return () => window.removeEventListener("hashchange", syncFocus)
  }, [])
  useEffect(() => {
    setActiveId(readActiveCharacterId(user?.uid))
  }, [user?.uid])
  useEffect(() => onSnapshot(query(collection(db, "incidents"), orderBy("createdAt", "desc")), (snap) => {
    setIncidents(snap.docs.flatMap((entry) => {
      try {
        return [readIncident(entry.id, entry.data())]
      } catch {
        return []
      }
    }))
  }, () => setError("異常事件讀取失敗")), [])
  useEffect(() => {
    const link = mediaLink.trim()
    if (!link) {
      setMediaPreview(null)
      setMediaNote("")
      return undefined
    }
    let ignore = false
    setMediaPreview(null)
    setMediaNote("讀取預覽")
    const timer = setTimeout(async () => {
      try {
        const media = await resolveCloudMedia(link)
        if (ignore) return
        setMediaPreview(media)
        setMediaNote("")
      } catch (previewError) {
        if (ignore) return
        setMediaPreview(null)
        setMediaNote(previewError.message || "無法預覽雲端連結")
      }
    }, 450)
    return () => {
      ignore = true
      clearTimeout(timer)
    }
  }, [mediaLink])

  const roster = Array.isArray(records) ? records.filter((record) => record && typeof record === "object") : []
  const owned = roster.filter((record) => user && record.ownerUid === user.uid)
  const active = owned.find((record) => record.id === activeId) || owned[0] || null
  const victimChoices = roster.filter((record) => record.faction === "調查員" || record.faction === "議會" || record.faction === "民眾")
  const victimQueryText = victimQuery.trim().toLowerCase()
  const victimMatches = victimChoices.filter((record) => {
    if (!victimQueryText) return true
    return `${record.faction} ${record.fileNo || ""} ${record.name || ""}`.toLowerCase().includes(victimQueryText)
  })
  const canAuthor = active?.faction === "異常"
  const canParse = isInvestigatorFaction(active?.faction) && active?.department === "情報監測部"
  const canHandle = isInvestigatorFaction(active?.faction)
  const mine = incidents.filter((incident) => active && incident.authorCharacterId === active.id)

  function toggleVictim(record) {
    setVictims((current) => {
      if (current.some((item) => item.id === record.id)) return current.filter((item) => item.id !== record.id)
      if (current.length >= 8) return current
      return [...current, { id: record.id, name: record.name || "未命名", faction: record.faction, fileNo: record.fileNo || "" }]
    })
  }

  useEffect(() => {
    if (!victimOpen) return undefined
    const close = (event) => {
      if (!victimBox.current?.contains(event.target)) setVictimOpen(false)
    }
    document.addEventListener("pointerdown", close)
    return () => document.removeEventListener("pointerdown", close)
  }, [victimOpen])

  async function publish(event) {
    event.preventDefault()
    const hidden = clues.map((item) => item.trim()).filter(Boolean)
    if (!title.trim()) {
      setError("請填寫事件名稱")
      return
    }
    if (!hidden.length || hidden.length > 3) {
      setError("請設置 1～3 條隱藏信息")
      return
    }
    if (!point) {
      setError("請在地圖上選擇災害位置")
      return
    }
    if (!mediaLink.trim()) {
      setError("請貼上雲端連結")
      return
    }
    setBusy(true)
    setError("")
    try {
      const media = mediaPreview?.url === mediaLink.trim() ? mediaPreview : await resolveCloudMedia(mediaLink)
      await addDoc(collection(db, "incidents"), {
        title: title.trim(),
        text: text.trim(),
        authorUid: user.uid,
        authorCharacterId: active.id,
        authorName: active.name || "未命名",
        victims,
        clues: hidden,
        point,
        media,
        revealed: 0,
        status: "pending",
        threat: 0,
        initialThreat: 0,
        grade: "",
        handlings: [],
        pendingHandling: null,
        parserId: "",
        parses: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
      setTitle("")
      setText("")
      setClues([""])
      setVictims([])
      setPoint(null)
      setMediaLink("")
      setComposing(false)
      onNotice?.({ code: "INCIDENT // FILED", message: "異常災害已投稿。" })
    } catch (publishError) {
      setError(publishError.message || "異常災害投稿失敗")
    } finally {
      setBusy(false)
    }
  }

  async function reveal(incident) {
    setBusy(true)
    setError("")
    try {
      const bonus = intelStep(incident.clues.length)
      await updateDoc(doc(db, "incidents", incident.id), {
        revealed: incident.revealed + 1,
        parserId: active.id,
        parses: [...(incident.parses || []), {
          characterId: active.id,
          name: active.name || "未命名",
          faction: active.faction,
          bonus,
          at: Timestamp.now(),
        }],
        updatedAt: serverTimestamp(),
      })
      onNotice?.({ code: "INCIDENT // PARSED", message: "已解析 1 條隱藏信息。" })
    } catch (revealError) {
      setError(revealError.message || "信息解析失敗")
    } finally {
      setBusy(false)
    }
  }

  async function fileHandling(incident) {
    const note = (handlingText[incident.id] || "").trim()
    const image = handlingMedia[incident.id]
    if (!note) {
      setError("請填寫異常處理")
      return
    }
    if (!isHandlingImage(image)) {
      setError("請貼上處理圖片")
      return
    }
    setBusy(true)
    setError("")
    try {
      await updateDoc(doc(db, "incidents", incident.id), {
        pendingHandling: {
          characterId: active.id,
          name: active.name || "未命名",
          department: active.department || "",
          faction: active.faction,
          ownerUid: user.uid,
          text: note,
          image,
          at: Timestamp.now(),
        },
        updatedAt: serverTimestamp(),
      })
      setHandlingText((current) => ({ ...current, [incident.id]: "" }))
      setHandlingLink((current) => ({ ...current, [incident.id]: "" }))
      onNotice?.({ code: "INCIDENT // HANDLING", message: "異常處理已投稿，等待工作人員評分。" })
    } catch (fileError) {
      setError(fileError.message || "異常處理投稿失敗")
    } finally {
      setBusy(false)
    }
  }

  const focused = focusId ? incidents.find((incident) => incident.id === focusId) : null
  if (focusId) {
    const bonus = focused ? intelBonus(focused.clues.length, focused.revealed) : 0
    return (
      <section className="mx-auto w-full max-w-3xl px-4 py-16 text-[#1a1a1a] sm:px-6 sm:py-24">
        <button type="button" onClick={() => { window.location.hash = "#intranet" }} className="mb-5 font-mono text-[11px] tracking-wide text-ash hover:text-ink">
          [ 返回地圖 ]
        </button>
        {!focused && <p className="font-mono text-xs tracking-wide text-ash">{error || "事件讀取中"}</p>}
        {focused && (
          <article className="panel hud-corner p-5 sm:p-6">
            <div>
              <p className="font-mono text-[11px] tracking-[0.16em] text-ash">
                {focused.status === "pending" ? "審核中" : focused.status === "resolved" ? "已解決" : <GradeMark grade={focused.grade} />}
                {focused.status !== "pending" ? `　威脅 ${focused.threat}　初始 ${focused.initialThreat}　理智消耗 ${sanityCost(focused.initialThreat)}　情報加成 +${bonus}` : ""}
              </p>
              <h3 className="mt-2 text-lg font-medium">{focused.title}</h3>
              <p className="mt-2 text-sm leading-7">{focused.text}</p>
              <ul className="mt-2 grid gap-1">
                {focused.clues.map((clue, index) => (
                  <li key={index} className="font-mono text-[11px] text-ash">{index < focused.revealed ? clue : "未解析"}</li>
                ))}
              </ul>
              {focused.handlings.map((item, index) => (
                <p key={index} className="mt-2 font-mono text-[11px] text-ash">
                  {item.name}　{outcomeLabel(item.outcome)}　處理 {item.total}（力度 {item.score}＋情報 {item.bonus}{item.penalty ? `＋醫療 ${item.penalty}` : ""}）　威脅 {item.threatAfter}　理智 -{item.cost}
                </p>
              ))}
              {focused.pendingHandling && <p className="mt-2 font-mono text-[11px] text-ash">{asText(focused.pendingHandling.name) || "未命名"} 的異常處理等待評分</p>}
              {focused.status === "active" && canParse && focused.revealed < focused.clues.length && (
                <button type="button" disabled={busy} onClick={() => reveal(focused)} className={`mt-4 ${buttonClass}`}>[ 解析信息 ]</button>
              )}
              {focused.pendingHandling?.image && <IncidentCover media={focused.pendingHandling.image} fit />}
              {focused.status === "active" && canHandle && !focused.pendingHandling && (
                <div className="mt-4 grid gap-4">
                  <textarea value={handlingText[focused.id] || ""} maxLength={300} disabled={busy} onChange={(event) => setHandlingText((current) => ({ ...current, [focused.id]: event.target.value }))} className={`${fieldClass} min-h-20`} />
                  <HandlingImage
                    value={handlingLink[focused.id] || ""}
                    disabled={busy}
                    onChange={(next) => setHandlingLink((current) => ({ ...current, [focused.id]: next }))}
                    onMedia={(media) => setHandlingMedia((current) => ({ ...current, [focused.id]: media }))}
                  />
                  <button type="button" disabled={busy || !(handlingText[focused.id] || "").trim() || !isHandlingImage(handlingMedia[focused.id])} onClick={() => fileHandling(focused)} className={`mt-2 ${buttonClass}`}>[ 投稿異常處理 ]</button>
                </div>
              )}
              {error && <p className="mt-3 font-mono text-[11px] text-alert">{error}</p>}
            </div>
          </article>
        )}
      </section>
    )
  }

  if (canAuthor && !composing) {
    return (
      <section className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-16 sm:px-6 sm:py-24">
        <div className="reveal-right mb-5">
          <p className="font-mono text-[11px] tracking-[0.22em] text-comment">ANOMALY // INCIDENT</p>
          <h2 className="mt-2 text-2xl font-medium sm:text-3xl">已投稿異常災害</h2>
        </div>
        {error && <p className="mb-4 font-mono text-[11px] text-alert">{error}</p>}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {mine.map((incident) => (
            <article key={incident.id} className="panel hud-corner overflow-hidden">
              <IncidentCover media={incident.media} />
              <div className="p-4">
                <p className="font-mono text-[11px] tracking-[0.16em] text-ash">
                  {incident.status === "pending" ? "審核中" : incident.status === "resolved" ? "已解決" : <GradeMark grade={incident.grade} />}
                </p>
                <h3 className="mt-2 text-base font-medium">{incident.title}</h3>
              </div>
            </article>
          ))}
        </div>
        {!mine.length && <p className="font-mono text-xs tracking-wide text-ash">尚無你造成的異常事件</p>}
        <div className="mt-auto flex justify-center pt-10">
          <button type="button" onClick={() => { setError(""); setComposing(true) }} className={`mx-auto block w-fit ${buttonClass} hover:!border-black hover:!bg-black hover:!text-white`}>[ 製造新異常災害 ]</button>
        </div>
      </section>
    )
  }

  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
      <div className="reveal-right mb-5">
        <p className="font-mono text-[11px] tracking-[0.22em] text-comment">ANOMALY // INCIDENT</p>
        <h2 className="mt-2 text-2xl font-medium sm:text-3xl">異常災害</h2>
      </div>
      {canAuthor && (
        <button type="button" onClick={() => { setError(""); setComposing(false) }} className="mb-5 font-mono text-[11px] tracking-wide text-ash hover:text-ink">
          [ 返回總覽 ]
        </button>
      )}
      <div className="panel hud-corner mb-6 p-5 sm:p-6">
        <p className="font-mono text-[11px] leading-6 tracking-wide text-ash">
          理智消耗 0：初始 1～40　理智消耗 1：41～60　理智消耗 2：61～80　理智消耗 3：81 以上
        </p>
        <p className="mt-1 font-mono text-[11px] leading-6 tracking-wide text-ash">
          隱藏信息 1 條每解析 +20　2 條每條 +10　3 條每條 +5。處理分高於威脅一半則成功，低於則威脅上升。
        </p>
      </div>
      {canAuthor && (
        <form onSubmit={publish} className="panel hud-corner mb-6 grid gap-4 p-5 sm:p-6">
          <label className="font-mono text-[11px] tracking-[0.16em] text-ash">
            事件名稱
            <input value={title} maxLength={40} disabled={busy} placeholder="造成的事件名稱" onChange={(event) => setTitle(event.target.value)} className={fieldClass} />
          </label>
          <label className="font-mono text-[11px] tracking-[0.16em] text-ash">
            事件描述
            <textarea value={text} disabled={busy} placeholder="為你的事件進行一段介紹，不限字數，可不填" onChange={(event) => setText(event.target.value)} className={`${fieldClass} min-h-24`} />
          </label>
          <div>
            <p className="font-mono text-[11px] tracking-[0.16em] text-ash">受害者</p>
            <div ref={victimBox} className="relative">
              <input
                value={victimQuery}
                disabled={busy}
                placeholder="搜尋調查員、議會或民眾"
                onFocus={() => setVictimOpen(true)}
                onChange={(event) => { setVictimQuery(event.target.value); setVictimOpen(true) }}
                className={fieldClass}
              />
              {victimOpen && (
                <ul className="absolute z-20 mt-1 max-h-52 w-full overflow-y-auto border border-black/20 bg-white">
                  {victimMatches.map((record) => {
                    const picked = victims.some((item) => item.id === record.id)
                    return (
                      <li key={record.id}>
                        <button type="button" disabled={busy} onClick={() => toggleVictim(record)} className={`block w-full px-3 py-2 text-left font-mono text-[11px] hover:bg-black/5 ${picked ? "text-alert" : "text-ink"}`}>
                          {record.faction} {record.fileNo ? `${record.fileNo} ` : ""}{record.name || "未命名"}
                        </button>
                      </li>
                    )
                  })}
                  {!victimMatches.length && <li className="px-3 py-2 font-mono text-[11px] text-ash">沒有符合的調查員、議會或民眾</li>}
                </ul>
              )}
            </div>
            {victims.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {victims.map((item) => (
                  <button key={item.id} type="button" disabled={busy} onClick={() => toggleVictim(item)} className="inline-flex items-center gap-1.5 border px-2 py-1 font-mono text-[11px] text-white" style={{ backgroundColor: FACTION_COLOR[item.faction] || "#5c5854", borderColor: FACTION_COLOR[item.faction] || "#5c5854" }}>
                    <span aria-hidden="true">×</span>
                    {item.faction}{item.fileNo ? ` ${item.fileNo}` : ""} {item.name}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div>
            <p className="font-mono text-[11px] tracking-[0.16em] text-ash">隱藏信息</p>
            {clues.map((clue, index) => (
              <div key={index} className="flex items-center gap-2">
                <input value={clue} maxLength={80} disabled={busy} placeholder={index === 0 ? "為你的事件填寫1~3條隱藏信息或規則 ( 例：使用酸性物質能有效抑制活性 )" : ""} onChange={(event) => setClues((current) => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} className={`${fieldClass} min-w-0 flex-1`} />
                {clues.length > 1 && (
                  <button type="button" disabled={busy} onClick={() => setClues((current) => current.filter((_, itemIndex) => itemIndex !== index))} className="mt-2 shrink-0 font-mono text-[11px] text-ash hover:text-alert">
                    [ 刪除 ]
                  </button>
                )}
              </div>
            ))}
            {clues.length < 3 && (
              <button type="button" disabled={busy} onClick={() => setClues((current) => [...current, ""])} className="mt-2 font-mono text-[11px] text-ash hover:text-ink">
                [ 增加一條信息 ]
              </button>
            )}
          </div>
          <div>
            <p className="font-mono text-[11px] tracking-[0.16em] text-ash">災害位置{point ? "　已選定" : ""}</p>
            <WorldMap selecting light live tips={false} point={point} onPick={setPoint} className="mt-2 block h-auto w-full" />
          </div>
          <div>
            <label className="font-mono text-[11px] tracking-[0.16em] text-ash">
              雲端連結
              <input value={mediaLink} disabled={busy} placeholder="圖片、影片，或已開放檢視的 Google 雲端資料夾" onChange={(event) => setMediaLink(event.target.value)} className={fieldClass} />
            </label>
            {mediaPreview && (
              <div className="mx-auto mt-3 w-full max-w-3xl overflow-hidden border border-black/10">
                <IncidentCover media={mediaPreview} fit />
              </div>
            )}
            {mediaNote && <p className={`mt-2 text-center font-mono text-[11px] ${mediaNote === "讀取預覽" ? "text-ash" : "text-alert"}`}>{mediaNote}</p>}
          </div>
          {error && <p className="font-mono text-[11px] text-alert">{error}</p>}
          <button type="submit" disabled={busy} className={`mx-auto block w-fit ${buttonClass} hover:!border-black hover:!bg-black hover:!text-white`}>[ 投稿 ]</button>
        </form>
      )}
      {error && !canAuthor && <p className="mb-4 font-mono text-[11px] text-alert">{error}</p>}
      {(canHandle || canParse) && <div className="grid gap-4">
        {incidents.map((incident) => {
          const bonus = intelBonus(incident.clues.length, incident.revealed)
          return (
            <article key={incident.id} className="panel hud-corner p-5 sm:p-6">
              <p className="font-mono text-[11px] tracking-[0.16em] text-ash">
                {incident.status === "pending" ? "審核中" : incident.status === "resolved" ? "已解決" : <GradeMark grade={incident.grade} />}
                {incident.status !== "pending" ? `　威脅 ${incident.threat}　初始 ${incident.initialThreat}　理智消耗 ${sanityCost(incident.initialThreat)}　情報加成 +${bonus}` : ""}
              </p>
              <h3 className="mt-2 text-lg font-medium">{incident.title}</h3>
              <p className="mt-2 text-sm leading-7">{incident.text}</p>
              {incident.victims.length > 0 && <p className="mt-2 font-mono text-[11px] text-ash">受害者　{incident.victims.map((item) => `${asText(item.faction)} ${asText(item.name)}`).join("、")}</p>}
              <ul className="mt-2 grid gap-1">
                {incident.clues.map((clue, index) => (
                  <li key={index} className="font-mono text-[11px] text-ash">{index < incident.revealed ? clue : "未解析"}</li>
                ))}
              </ul>
              {incident.handlings.map((item, index) => (
                <p key={index} className="mt-2 font-mono text-[11px] text-ash">
                  {item.name}　{outcomeLabel(item.outcome)}　處理 {item.total}（力度 {item.score}＋情報 {item.bonus}{item.penalty ? `＋醫療 ${item.penalty}` : ""}）　威脅 {item.threatAfter}　理智 -{item.cost}
                </p>
              ))}
              {incident.pendingHandling && <p className="mt-2 font-mono text-[11px] text-ash">{asText(incident.pendingHandling.name) || "未命名"} 的異常處理等待評分</p>}
              {incident.status === "active" && canParse && incident.revealed < incident.clues.length && (
                <button type="button" disabled={busy} onClick={() => reveal(incident)} className={`mt-4 ${buttonClass}`}>[ 解析信息 ]</button>
              )}
              {incident.pendingHandling?.image && <div className="mt-3"><IncidentCover media={incident.pendingHandling.image} fit /></div>}
              {incident.status === "active" && canHandle && !incident.pendingHandling && (
                <div className="mt-4 grid gap-4">
                  <textarea value={handlingText[incident.id] || ""} maxLength={300} disabled={busy} onChange={(event) => setHandlingText((current) => ({ ...current, [incident.id]: event.target.value }))} className={`${fieldClass} min-h-20`} />
                  <HandlingImage
                    value={handlingLink[incident.id] || ""}
                    disabled={busy}
                    onChange={(next) => setHandlingLink((current) => ({ ...current, [incident.id]: next }))}
                    onMedia={(media) => setHandlingMedia((current) => ({ ...current, [incident.id]: media }))}
                  />
                  <button type="button" disabled={busy || !(handlingText[incident.id] || "").trim() || !isHandlingImage(handlingMedia[incident.id])} onClick={() => fileHandling(incident)} className={`mt-2 ${buttonClass}`}>[ 投稿異常處理 ]</button>
                </div>
              )}
            </article>
          )
        })}
        {!incidents.length && <p className="font-mono text-xs tracking-wide text-ash">尚無異常事件</p>}
      </div>}
    </section>
  )
}