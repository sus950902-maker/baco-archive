import { useEffect, useState } from "react"
import { collection, onSnapshot, orderBy, query } from "firebase/firestore"
import { readMedia } from "../cloudMedia"
import { db } from "../firebase"
import GradeMark from "./GradeMark"
import EventDetail from "./EventDetail"
import IncidentCover from "./IncidentCover"

const GRADES = ["D", "C", "B", "A", "S", "SS", "SSS"]

function readIncident(id, data) {
  return {
    id,
    title: data.title || "未命名事件",
    authorName: data.authorName || "",
    status: data.status || "pending",
    threat: data.threat || 0,
    grade: data.grade || "",
    media: readMedia(data),
  }
}

function statusLabel(status) {
  if (status === "pending") return "審核中"
  if (status === "resolved") return "已解決"
  return "處理中"
}

function eventIdFromHash() {
  const hash = window.location.hash
  if (!hash.startsWith("#event/")) return ""
  try {
    return decodeURIComponent(hash.slice("#event/".length))
  } catch {
    return ""
  }
}

function EventCard({ incident, onOpen }) {
  return (
    <article
      role="link"
      tabIndex={0}
      onClick={() => onOpen(incident.id)}
      onKeyDown={(event) => {
        if (event.key === "Enter") onOpen(incident.id)
      }}
      className="cursor-pointer overflow-hidden border border-white/15 bg-black transition-colors hover:border-white"
    >
      <IncidentCover media={incident.media} play={false} />
      <div className="p-4">
        <p className="font-mono text-[11px] tracking-[0.16em] text-white/70">
          {statusLabel(incident.status)}
          {incident.grade ? <>　<GradeMark grade={incident.grade} /></> : ""}
          {incident.status !== "pending" ? `　威脅 ${incident.threat}` : ""}
        </p>
        <h3 className="mt-2 text-base font-medium text-white">{incident.title}</h3>
        {incident.authorName && <p className="mt-1 font-mono text-[11px] tracking-wide text-white/70">{incident.authorName}</p>}
      </div>
    </article>
  )
}

export default function EventOverview() {
  const [incidents, setIncidents] = useState([])
  const [grade, setGrade] = useState("全部")
  const [error, setError] = useState("")
  const [eventId, setEventId] = useState(eventIdFromHash)

  useEffect(() => onSnapshot(query(collection(db, "incidents"), orderBy("createdAt", "desc")), (snap) => {
    setIncidents(snap.docs.map((entry) => readIncident(entry.id, entry.data())))
    setError("")
  }, () => setError("事件讀取失敗")), [])

  useEffect(() => {
    const sync = () => {
      setEventId(eventIdFromHash())
      window.scrollTo(0, 0)
    }
    window.addEventListener("hashchange", sync)
    return () => window.removeEventListener("hashchange", sync)
  }, [])

  function openIncident(id) {
    window.location.hash = `event/${encodeURIComponent(id)}`
  }

  if (eventId) return <EventDetail id={eventId} />

  const resolvedView = grade === "已解決"
  const shown = incidents.filter((incident) => {
    if (resolvedView) return incident.status === "resolved"
    if (incident.status === "resolved") return false
    return grade === "全部" || incident.grade === grade || (grade === "Ω" && incident.grade === "塗黑")
  })

  return (
    <section className="event-board mx-auto w-full max-w-6xl px-4 py-16 text-white sm:px-6 sm:py-24">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] tracking-[0.22em] text-white">INTERNAL DOMAIN // INCIDENTS</p>
          <h2 className="mt-2 text-2xl font-medium text-white sm:text-3xl">事件總覽</h2>
        </div>
        <a href="#intranet" className="border border-white/20 px-3 py-2 font-mono text-xs tracking-wide text-white hover:border-white">
          [ 返回內部網域 ]
        </a>
      </div>
      <div className="mb-8 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setGrade("全部")} className={`border px-3 py-1.5 font-mono text-[11px] tracking-wide ${grade === "全部" ? "border-white text-white" : "border-white/20 text-white/70 hover:border-white"}`}>
          全部
        </button>
        {GRADES.map((item) => (
          <button key={item} type="button" onClick={() => setGrade(item)} className={`border px-3 py-1.5 font-mono text-[11px] tracking-wide ${grade === item ? "border-white text-white" : "border-white/20 text-white/70 hover:border-white"}`}>
            {`${item} 級`}
          </button>
        ))}
        <span className="mx-2 h-5 w-px bg-white/35" aria-hidden="true" />
        <button type="button" onClick={() => setGrade("已解決")} className={`border px-3 py-1.5 font-mono text-[11px] tracking-wide ${grade === "已解決" ? "border-white text-white" : "border-white/20 text-white/70 hover:border-white"}`}>
          已解決
        </button>
      </div>
      {error && <p className="mb-4 font-mono text-[11px] text-alert">{error}</p>}
      <h3 className="font-mono text-[11px] tracking-[0.16em] text-white">{resolvedView ? "已解決" : "目前事件"}</h3>
      {shown.length === 0 ? (
        <p className="mt-4 font-mono text-xs tracking-wide text-white">{resolvedView ? "沒有已解決的事件" : "沒有符合的事件"}</p>
      ) : (
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((incident) => <EventCard key={incident.id} incident={incident} onOpen={openIncident} />)}
        </div>
      )}
    </section>
  )
}
