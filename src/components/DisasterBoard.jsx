import { useEffect, useState } from "react"
import { addDoc, collection, doc, onSnapshot, orderBy, query, serverTimestamp, updateDoc } from "firebase/firestore"
import { intelBonus, sanityCost } from "../anomaly"
import { isInvestigatorFaction } from "../characters"
import { peekBoundRoster, subscribeBoundRoster } from "../boundRoster"
import { readActiveCharacterId, subscribeActiveCharacter } from "./TopBar"
import { readMedia, resolveCloudMedia } from "../cloudMedia"
import IncidentCover from "./IncidentCover"
import IncidentMedia from "./IncidentMedia"
import GradeMark from "./GradeMark"
import WorldMap from "./WorldMap"
import { db } from "../firebase"

const fieldClass = "mt-2 w-full border border-black/20 bg-white px-3 py-2 text-sm text-black outline-none focus:border-alert"
const buttonClass = "border border-black px-3 py-2 font-mono text-xs tracking-wide text-ink hover:border-alert hover:text-alert disabled:opacity-40"

function readIncident(id, data) {
  return {
    id,
    title: data.title || "",
    text: data.text || "",
    authorName: data.authorName || "",
    authorCharacterId: data.authorCharacterId || "",
    victims: Array.isArray(data.victims) ? data.victims : [],
    clues: Array.isArray(data.clues) ? data.clues : [],
    media: readMedia(data),
    revealed: data.revealed || 0,
    status: data.status || "pending",
    threat: data.threat || 0,
    initialThreat: data.initialThreat || 0,
    grade: data.grade || "",
    handlings: Array.isArray(data.handlings) ? data.handlings : [],
    pendingHandling: data.pendingHandling || null,
    createdAt: data.createdAt?.toMillis?.() || 0,
  }
}

function outcomeLabel(outcome) {
  if (outcome === "success") return "處理成功"
  if (outcome === "failure") return "處理失敗"
  return "處理持平"
}

export default function DisasterBoard({ user, onNotice }) {
  const [records, setRecords] = useState(() => peekBoundRoster().records)
  const [activeId, setActiveId] = useState(() => readActiveCharacterId(user?.uid))
  const [incidents, setIncidents] = useState([])
  const [title, setTitle] = useState("")
  const [text, setText] = useState("")
  const [clues, setClues] = useState([""])
  const [victims, setVictims] = useState([])
  const [point, setPoint] = useState(null)
  const [mediaLink, setMediaLink] = useState("")
  const [mediaPreview, setMediaPreview] = useState(null)
  const [mediaNote, setMediaNote] = useState("")
  const [handlingText, setHandlingText] = useState({})
  const [composing, setComposing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => subscribeBoundRoster((snapshot) => setRecords(snapshot.records)), [])
  useEffect(() => subscribeActiveCharacter(setActiveId), [])
  useEffect(() => {
    setActiveId(readActiveCharacterId(user?.uid))
  }, [user?.uid])
  useEffect(() => onSnapshot(query(collection(db, "incidents"), orderBy("createdAt", "desc")), (snap) => {
    setIncidents(snap.docs.map((entry) => readIncident(entry.id, entry.data())))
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

  const owned = records.filter((record) => user && record.ownerUid === user.uid)
  const active = owned.find((record) => record.id === activeId) || owned[0] || null
  const targets = records.filter((record) => record.faction === "民眾" || isInvestigatorFaction(record.faction))
  const canAuthor = active?.faction === "異常"
  const canParse = isInvestigatorFaction(active?.faction) && active?.department === "情報監測部"
  const canHandle = isInvestigatorFaction(active?.faction)
  const mine = incidents.filter((incident) => active && incident.authorCharacterId === active.id)

  function toggleVictim(record) {
    setVictims((current) => current.some((item) => item.id === record.id)
      ? current.filter((item) => item.id !== record.id)
      : [...current, { id: record.id, name: record.name || "未命名", faction: record.faction }])
  }

  async function publish(event) {
    event.preventDefault()
    const hidden = clues.map((item) => item.trim()).filter(Boolean)
    if (!title.trim() || !text.trim()) {
      setError("請填寫事件名稱與描述")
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
      await updateDoc(doc(db, "incidents", incident.id), {
        revealed: incident.revealed + 1,
        parserId: active.id,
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
    if (!note) {
      setError("請填寫異常處理")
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
        },
        updatedAt: serverTimestamp(),
      })
      setHandlingText((current) => ({ ...current, [incident.id]: "" }))
      onNotice?.({ code: "INCIDENT // HANDLING", message: "異常處理已投稿，等待工作人員評分。" })
    } catch (fileError) {
      setError(fileError.message || "異常處理投稿失敗")
    } finally {
      setBusy(false)
    }
  }

  if (canAuthor && !composing) {
    return (
      <section className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-16 sm:px-6 sm:py-24">
        <div className="reveal-right mb-5">
          <p className="font-mono text-[11px] tracking-[0.22em] text-comment">ANOMALY // INCIDENT</p>
          <h2 className="mt-2 text-2xl font-medium sm:text-3xl">異常災害</h2>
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
          <button type="button" onClick={() => { setError(""); setComposing(true) }} className={buttonClass}>[ 製造新異常災害 ]</button>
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
            <input value={title} maxLength={40} disabled={busy} onChange={(event) => setTitle(event.target.value)} className={fieldClass} />
          </label>
          <label className="font-mono text-[11px] tracking-[0.16em] text-ash">
            事件描述
            <textarea value={text} maxLength={600} disabled={busy} onChange={(event) => setText(event.target.value)} className={`${fieldClass} min-h-24`} />
          </label>
          <div>
            <p className="font-mono text-[11px] tracking-[0.16em] text-ash">受害者</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {targets.map((record) => {
                const picked = victims.some((item) => item.id === record.id)
                return (
                  <button key={record.id} type="button" disabled={busy} onClick={() => toggleVictim(record)} className={`border px-2 py-1 font-mono text-[11px] ${picked ? "border-alert text-alert" : "border-black/20 text-ink"}`}>
                    {record.faction} {record.name || "未命名"}
                  </button>
                )
              })}
            </div>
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
          <div>
            <p className="font-mono text-[11px] tracking-[0.16em] text-ash">隱藏信息</p>
            {clues.map((clue, index) => (
              <input key={index} value={clue} maxLength={80} disabled={busy} onChange={(event) => setClues((current) => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} className={fieldClass} />
            ))}
            {clues.length < 3 && (
              <button type="button" disabled={busy} onClick={() => setClues((current) => [...current, ""])} className="mt-2 font-mono text-[11px] text-ash hover:text-ink">
                [ 增加一條信息 ]
              </button>
            )}
          </div>
          {error && <p className="font-mono text-[11px] text-alert">{error}</p>}
          <button type="submit" disabled={busy} className={`w-fit ${buttonClass}`}>[ 投稿 ]</button>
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
              <IncidentMedia media={incident.media} />
              {incident.victims.length > 0 && <p className="mt-2 font-mono text-[11px] text-ash">受害者　{incident.victims.map((item) => `${item.faction} ${item.name}`).join("、")}</p>}
              <ul className="mt-2 grid gap-1">
                {incident.clues.map((clue, index) => (
                  <li key={index} className="font-mono text-[11px] text-ash">{index < incident.revealed ? clue : "未解析"}</li>
                ))}
              </ul>
              {incident.handlings.map((item, index) => (
                <p key={index} className="mt-2 font-mono text-[11px] text-ash">
                  {item.name}　{outcomeLabel(item.outcome)}　處理 {item.total}（力度 {item.score}＋情報 {item.bonus}）　威脅 {item.threatAfter}　理智 -{item.cost}
                </p>
              ))}
              {incident.pendingHandling && <p className="mt-2 font-mono text-[11px] text-ash">{incident.pendingHandling.name} 的異常處理等待評分</p>}
              {incident.status === "active" && canParse && incident.revealed < incident.clues.length && (
                <button type="button" disabled={busy} onClick={() => reveal(incident)} className={`mt-4 ${buttonClass}`}>[ 解析信息 ]</button>
              )}
              {incident.status === "active" && canHandle && !incident.pendingHandling && (
                <div className="mt-4">
                  <textarea value={handlingText[incident.id] || ""} maxLength={300} disabled={busy} onChange={(event) => setHandlingText((current) => ({ ...current, [incident.id]: event.target.value }))} className={`${fieldClass} min-h-20`} />
                  <button type="button" disabled={busy} onClick={() => fileHandling(incident)} className={`mt-2 ${buttonClass}`}>[ 投稿異常處理 ]</button>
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
