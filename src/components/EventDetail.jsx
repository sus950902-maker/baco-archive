import { useEffect, useState } from "react"
import { doc, onSnapshot } from "firebase/firestore"
import { readMedia } from "../cloudMedia"
import { db } from "../firebase"
import GradeMark from "./GradeMark"
import IncidentCover from "./IncidentCover"

function readIncident(data) {
  return {
    title: data.title || "未命名事件",
    text: data.text || "",
    grade: data.grade || "",
    threat: Number(data.threat) || 0,
    status: data.status || "pending",
    clues: Array.isArray(data.clues) ? data.clues : [],
    revealed: Number(data.revealed) || 0,
    media: readMedia(data),
  }
}

export default function EventDetail({ id }) {
  const [incident, setIncident] = useState(null)
  const [missing, setMissing] = useState(false)

  useEffect(() => {
    if (!id) return undefined
    return onSnapshot(doc(db, "incidents", id), (snap) => {
      if (!snap.exists()) {
        setIncident(null)
        setMissing(true)
        return
      }
      setIncident(readIncident(snap.data()))
      setMissing(false)
    }, () => setMissing(true))
  }, [id])

  const scored = incident && incident.status !== "pending"

  return (
    <section className="flex flex-1 flex-col px-4 py-6 text-white sm:px-8 sm:py-8">
      <div className="mb-6 flex justify-end">
        <a href="#events" className="border border-white/20 px-3 py-2 font-mono text-xs tracking-wide text-white hover:border-white">
          [ 返回事件總覽 ]
        </a>
      </div>
      {missing && <p className="font-mono text-xs tracking-wide text-white">找不到這個事件</p>}
      {incident && (
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-[minmax(0,1.35fr)_minmax(0,0.65fr)]">
          <div className="flex min-w-0 flex-col items-end gap-5">
            {incident.media?.items?.length > 0 && (
              <IncidentCover media={incident.media} fit pack frameClass="h-[min(48vh,26rem)] w-full" />
            )}
            <div className="w-full">
              <p className="font-mono text-[11px] tracking-[0.16em] text-white/70">名稱</p>
              <h2 className="mt-2 text-xl font-medium text-white">{incident.title}</h2>
              <p className="mt-4 font-mono text-[11px] tracking-[0.16em] text-white/70">
                危險度　<GradeMark grade={incident.grade} />
                {scored ? `　　分數　${incident.threat}` : ""}
              </p>
              <p className="mt-6 font-mono text-[11px] tracking-[0.16em] text-white/70">事件介紹</p>
              <p className="mt-2 text-sm leading-7 whitespace-pre-wrap">{incident.text}</p>
              {incident.clues.length > 0 && (
                <div className="mt-6">
                  <p className="font-mono text-[11px] tracking-[0.16em] text-white/70">隱藏信息</p>
                  <ul className="mt-3 grid gap-2">
                    {incident.clues.map((clue, index) => (
                      <li key={index}>
                        {index < incident.revealed ? (
                          <p className="text-sm leading-7 whitespace-pre-wrap">{clue}</p>
                        ) : (
                          <span className="relative inline-block max-w-full select-none text-sm leading-7" aria-label="未解析">
                            <span className="invisible whitespace-pre-wrap" aria-hidden="true">{clue}</span>
                            <span className="absolute inset-0 bg-black" />
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
          <div />
        </div>
      )}
    </section>
  )
}
