import { useEffect, useState } from "react"
import { collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, updateDoc } from "firebase/firestore"
import { threatGrade } from "../anomaly"
import { db } from "../firebase"
import GradeMark from "./GradeMark"

const fieldClass = "w-24 border border-black/20 bg-white px-3 py-2 text-sm text-black outline-none focus:border-alert"
const buttonClass = "border border-black px-3 py-2 font-mono text-xs tracking-wide text-ink hover:border-alert hover:text-alert disabled:opacity-40"

function readIncident(id, data) {
  return {
    id,
    title: data.title || "未命名事件",
    authorName: data.authorName || "",
    status: data.status || "pending",
    threat: data.threat || 0,
    grade: data.grade || "",
  }
}

export default function IncidentControl({ staff, ready, onNotice }) {
  const [incidents, setIncidents] = useState([])
  const [threats, setThreats] = useState({})
  const [armed, setArmed] = useState("")
  const [busy, setBusy] = useState("")
  const [error, setError] = useState("")

  useEffect(() => {
    if (!staff) return undefined
    return onSnapshot(query(collection(db, "incidents"), orderBy("createdAt", "desc")), (snap) => {
      setIncidents(snap.docs.map((entry) => readIncident(entry.id, entry.data())))
      setError("")
    }, () => setError("事件讀取失敗"))
  }, [staff])

  async function updateThreat(incident) {
    const raw = threats[incident.id]
    const score = Number(raw === undefined ? incident.threat : raw)
    if (raw !== undefined && String(raw).trim() === "" || !Number.isInteger(score) || score < 0 || score > 999) {
      setError("請填寫 0～999 的整數危險程度")
      return
    }
    setBusy(incident.id)
    setError("")
    try {
      const next = {
        threat: score,
        grade: threatGrade(score),
        updatedAt: serverTimestamp(),
      }
      if (incident.status !== "pending") next.status = score === 0 ? "resolved" : "active"
      await updateDoc(doc(db, "incidents", incident.id), next)
      onNotice?.({ code: "INCIDENT // THREAT", message: `${incident.title} 的危險程度已改為 ${score}。` })
    } catch (updateError) {
      setError(updateError.message || "危險程度更新失敗")
    } finally {
      setBusy("")
    }
  }

  async function remove(incident) {
    setBusy(incident.id)
    setError("")
    try {
      await deleteDoc(doc(db, "incidents", incident.id))
      setArmed("")
      onNotice?.({ code: "INCIDENT // REMOVED", message: `${incident.title} 已刪除。` })
    } catch (removeError) {
      setError(removeError.message || "事件刪除失敗")
    } finally {
      setBusy("")
    }
  }

  if (!ready) {
    return (
      <section className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
        <h2 className="text-2xl font-medium sm:text-3xl">事件控制</h2>
        <p className="mt-4 font-mono text-xs tracking-wide text-ash">權限核對中</p>
      </section>
    )
  }

  if (!staff) {
    return (
      <section className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
        <div className="reveal-right mb-5">
          <p className="font-mono text-[11px] tracking-[0.22em] text-comment">ROSTER ADMIN // INCIDENTS</p>
          <h2 className="mt-2 text-2xl font-medium sm:text-3xl">事件控制</h2>
        </div>
        <div className="panel hud-corner p-5 sm:p-8">
          <p className="font-mono text-sm tracking-wide">權限不足。本區僅限中級以上管理權限調閱。</p>
        </div>
      </section>
    )
  }

  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
      <div className="reveal-right mb-5">
        <p className="font-mono text-[11px] tracking-[0.22em] text-comment">ROSTER ADMIN // INCIDENTS</p>
        <h2 className="mt-2 text-2xl font-medium sm:text-3xl">事件控制</h2>
      </div>
      {error && <p className="mb-4 font-mono text-[11px] text-alert">{error}</p>}
      <div className="grid gap-4">
        {incidents.map((incident) => (
          <article key={incident.id} className="panel hud-corner flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
            <div>
              <p className="font-mono text-[11px] tracking-[0.16em] text-ash">
                {incident.status === "pending" && "審核中　"}
                {incident.status === "resolved" && "已解決　"}
                {incident.grade && <><GradeMark grade={incident.grade} />　</>}
                {`威脅 ${incident.threat}`}
                {incident.authorName ? `　${incident.authorName}` : ""}
              </p>
              <h3 className="mt-2 text-lg font-medium">{incident.title}</h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={threats[incident.id] ?? String(incident.threat)}
                disabled={busy === incident.id}
                onChange={(event) => setThreats((current) => ({ ...current, [incident.id]: event.target.value }))}
                className={fieldClass}
                aria-label={`${incident.title} 危險程度`}
              />
              <button type="button" disabled={busy === incident.id} onClick={() => updateThreat(incident)} className={buttonClass}>[ 更新危險 ]</button>
              <button
                type="button"
                disabled={busy === incident.id}
                onClick={() => armed === incident.id ? remove(incident) : setArmed(incident.id)}
                className={buttonClass}
              >
                {armed === incident.id ? "[ 確認刪除 ]" : "[ 刪除 ]"}
              </button>
            </div>
          </article>
        ))}
        {!incidents.length && <div className="panel hud-corner p-5 sm:p-8"><p className="font-mono text-sm tracking-wide">尚無事件</p></div>}
      </div>
    </section>
  )
}
