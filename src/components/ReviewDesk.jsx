import { useEffect, useState } from "react"
import { collection, doc, getDoc, onSnapshot, orderBy, query, serverTimestamp, setDoc, Timestamp, updateDoc, writeBatch } from "firebase/firestore"
import { handlingPenalty, intelBonus, sanityCost, settleHandling, threatGrade } from "../anomaly"
import { readMedia } from "../cloudMedia"
import IncidentCover from "./IncidentCover"
import IncidentMedia from "./IncidentMedia"
import GradeMark from "./GradeMark"
import { markRosterDirty } from "../boundRoster"
import { applySanityCost, publicCharacter } from "../characters"
import { db } from "../firebase"

const fieldClass = "mt-2 w-full border border-black/20 bg-white px-3 py-2 text-sm text-black outline-none focus:border-alert"
const buttonClass = "border border-black px-3 py-2 font-mono text-xs tracking-wide text-ink hover:border-alert hover:text-alert disabled:opacity-40"

function readIncident(id, data) {
  return {
    id,
    title: data.title || "",
    authorCharacterId: data.authorCharacterId || "",
    authorName: data.authorName || "",
    grade: data.grade || "",
    clues: Array.isArray(data.clues) ? data.clues : [],
    revealed: data.revealed || 0,
    status: data.status || "pending",
    threat: data.threat || 0,
    initialThreat: data.initialThreat || 0,
    handlings: Array.isArray(data.handlings) ? data.handlings : [],
    media: readMedia(data),
    pendingHandling: data.pendingHandling || null,
  }
}

export default function ReviewDesk({ staff, ready, onNotice }) {
  const [incidents, setIncidents] = useState([])
  const [scores, setScores] = useState({})
  const [forces, setForces] = useState({})
  const [busy, setBusy] = useState("")
  const [error, setError] = useState("")

  useEffect(() => {
    if (!staff) return undefined
    return onSnapshot(query(collection(db, "incidents"), orderBy("createdAt", "desc")), (snap) => {
      setIncidents(snap.docs.map((entry) => readIncident(entry.id, entry.data())))
      setError("")
    }, () => setError("異常事件讀取失敗"))
  }, [staff])

  async function approve(incident) {
    const score = Number(scores[incident.id])
    if (!Number.isInteger(score) || score < 1) {
      setError("請填寫 1 以上的整數威脅分數")
      return
    }
    setBusy(incident.id)
    setError("")
    try {
      const label = threatGrade(score)
      const title = incident.title || ""
      const authorSnap = await getDoc(doc(db, "characters", incident.authorCharacterId))
      if (!authorSnap.exists()) throw new Error("找不到發布此事件的異常")
      const author = authorSnap.data()
      const text = `檢測到異常${author.fileNo || ""}${author.name || ""}造成${title}請調查員前往處理`
      await updateDoc(doc(db, "incidents", incident.id), {
        status: "active",
        threat: score,
        initialThreat: score,
        grade: label,
        updatedAt: serverTimestamp(),
      })
      try {
        await setDoc(doc(db, "announcements", `incident-${incident.id}`), {
          text,
          kind: "incident",
          incidentId: incident.id,
          faction: "異常",
          createdAt: serverTimestamp(),
        })
      } catch (announceError) {
        const denied = announceError.code === "permission-denied"
        setError(denied ? "事件已發布，公告被拒絕。請先發布最新的 Firestore 規則。" : `事件已發布，公告失敗：${announceError.message || "公告失敗"}`)
      }
      onNotice?.({ code: "INCIDENT // OPEN", message: `${title} 已發布為 ${label} 級。` })
    } catch (approveError) {
      const denied = approveError.code === "permission-denied"
      setError(denied ? "核准被拒絕。請先發布最新的 Firestore 規則。" : (approveError.message || "核准失敗"))
    } finally {
      setBusy("")
    }
  }

  async function settle(incident) {
    const raw = forces[incident.id]
    const score = Number(raw)
    if (raw === undefined || String(raw).trim() === "" || !Number.isInteger(score) || score < 0) {
      setError("請填寫 0 以上的整數處理力度")
      return
    }
    const handling = incident.pendingHandling
    setBusy(incident.id)
    setError("")
    try {
      const characterSnap = await getDoc(doc(db, "characters", handling.characterId))
      if (!characterSnap.exists()) throw new Error("找不到處理此事件的調查員")
      const record = publicCharacter(characterSnap.id, characterSnap.data())
      const cost = sanityCost(incident.initialThreat || incident.threat)
      const sanity = applySanityCost(record, cost)
      if (!sanity) throw new Error("該調查員的理智不足")
      const bonus = intelBonus(incident.clues.length, incident.revealed)
      const penalty = handlingPenalty(record.department)
      const result = settleHandling(incident.threat, score, bonus, penalty)
      const batch = writeBatch(db)
      batch.update(doc(db, "incidents", incident.id), {
        pendingHandling: null,
        handlings: [...incident.handlings, {
          characterId: handling.characterId,
          name: handling.name || "未命名",
          faction: handling.faction || "",
          department: handling.department || "",
          text: handling.text || "",
          ...(handling.image ? { image: handling.image } : {}),
          score,
          bonus,
          penalty,
          total: result.total,
          outcome: result.outcome,
          threatAfter: result.threatAfter,
          cost,
          at: handling.at || Timestamp.now(),
        }],
        threat: result.threatAfter,
        status: result.resolved ? "resolved" : "active",
        updatedAt: serverTimestamp(),
      })
      batch.update(doc(db, "characters", handling.characterId), {
        sanity: sanity.value,
        sanityCap: sanity.cap,
        condition: sanity.condition,
        updatedAt: serverTimestamp(),
      })
      await batch.commit()
      markRosterDirty()
      const verdict = result.outcome === "success" ? "處理成功" : result.outcome === "failure" ? "處理失敗" : "處理持平"
      const stateNote = sanity.condition === "正常" ? "" : `${sanity.condition}。`
      onNotice?.({ code: "INCIDENT // SETTLED", message: `${verdict}。威脅 ${result.threatAfter}。理智 -${cost}。${stateNote}` })
    } catch (settleError) {
      setError(settleError.message || "結算失敗")
    } finally {
      setBusy("")
    }
  }

  if (!ready) {
    return (
      <section className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
        <h2 className="text-2xl font-medium sm:text-3xl">審核區</h2>
        <p className="mt-4 font-mono text-xs tracking-wide text-ash">權限核對中</p>
      </section>
    )
  }

  if (!staff) {
    return (
      <section className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
        <div className="reveal-right mb-5">
          <p className="font-mono text-[11px] tracking-[0.22em] text-comment">ROSTER ADMIN // REVIEW</p>
          <h2 className="mt-2 text-2xl font-medium sm:text-3xl">審核區</h2>
        </div>
        <div className="panel hud-corner p-5 sm:p-8">
          <p className="font-mono text-sm tracking-wide">權限不足。本區僅限中級以上管理權限調閱。</p>
        </div>
      </section>
    )
  }

  const pending = incidents.filter((incident) => incident.status === "pending")
  const scoring = incidents.filter((incident) => incident.status === "active" && incident.pendingHandling)

  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
      <div className="reveal-right mb-5">
        <p className="font-mono text-[11px] tracking-[0.22em] text-comment">ROSTER ADMIN // REVIEW</p>
        <h2 className="mt-2 text-2xl font-medium sm:text-3xl">審核區</h2>
      </div>
      {error && <p className="mb-4 font-mono text-[11px] text-alert">{error}</p>}
      <div className="grid gap-4">
        {pending.map((incident) => {
          const score = Number(scores[incident.id])
          const grade = threatGrade(score)
          return (
            <article key={incident.id} className="panel hud-corner p-5 sm:p-6">
              <p className="font-mono text-[11px] tracking-[0.16em] text-ash">待評初始威脅</p>
              <h3 className="mt-2 text-lg font-medium">{incident.title}</h3>
              <IncidentMedia media={incident.media} />
              <label className="mt-3 block font-mono text-[11px] tracking-[0.16em] text-ash">
                初始威脅分數
                <input value={scores[incident.id] || ""} disabled={busy === incident.id} onChange={(event) => setScores((current) => ({ ...current, [incident.id]: event.target.value }))} className={fieldClass} />
              </label>
              <p className="mt-2 font-mono text-[11px] text-ash">
                {grade ? <>
                  <GradeMark grade={grade} />
                  {`　理智消耗 ${sanityCost(score)}`}
                </> : <>
                  1～20 D，21～40 C，41～60 B，61～80 A，81～100 S，100 以上 SS，300 以上 SSS
                </>}
              </p>
              {error && <p className="mt-3 font-mono text-[11px] text-alert">{error}</p>}
              <button type="button" disabled={busy === incident.id} onClick={() => approve(incident)} className={`mt-4 ${buttonClass}`}>[ 核准發布 ]</button>
            </article>
          )
        })}
        {scoring.map((incident) => {
          const bonus = intelBonus(incident.clues.length, incident.revealed)
          const penalty = handlingPenalty(incident.pendingHandling?.department)
          const raw = forces[incident.id]
          const force = Number(raw)
          const result = raw !== undefined && String(raw).trim() !== "" && Number.isInteger(force) && force >= 0 ? settleHandling(incident.threat, force, bonus, penalty) : null
          return (
            <article key={incident.id} className="panel hud-corner p-5 sm:p-6">
              <p className="font-mono text-[11px] tracking-[0.16em] text-ash">待評處理力度　當前威脅 {incident.threat}　情報加成 +{bonus}{penalty ? `　醫療救援 ${penalty}` : ""}</p>
              <h3 className="mt-2 text-lg font-medium">{incident.title}</h3>
              {incident.pendingHandling.image && <div className="mt-3"><IncidentCover media={incident.pendingHandling.image} fit /></div>}
              <p className="mt-2 text-sm leading-7">{incident.pendingHandling.text}</p>
              <p className="mt-2 font-mono text-[11px] text-ash">{incident.pendingHandling.name}</p>
              <label className="mt-3 block font-mono text-[11px] tracking-[0.16em] text-ash">
                處理力度
                <input value={forces[incident.id] || ""} disabled={busy === incident.id} onChange={(event) => setForces((current) => ({ ...current, [incident.id]: event.target.value }))} className={fieldClass} />
              </label>
              {result && <p className="mt-2 font-mono text-[11px] text-ash">合計 {result.total}　{result.outcome === "success" ? "成功" : result.outcome === "failure" ? "失敗" : "持平"}　結算後威脅 {result.threatAfter}</p>}
              <button type="button" disabled={busy === incident.id} onClick={() => settle(incident)} className={`mt-4 ${buttonClass}`}>[ 結算 ]</button>
            </article>
          )
        })}
        {!pending.length && !scoring.length && <div className="panel hud-corner p-5 sm:p-8"><p className="font-mono text-sm tracking-wide">尚無待審事件</p></div>}
      </div>
    </section>
  )
}
