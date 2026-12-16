import { useCallback, useEffect, useRef, useState } from "react"
import { collection, limit, onSnapshot, orderBy, query, Timestamp, where } from "firebase/firestore"
import { readAnnouncement } from "../characters"
import { db } from "../firebase"
import AnnouncementLine from "./AnnouncementLine"
import WorldMap from "./WorldMap"
import { peekBoundRoster, subscribeBoundRoster } from "../boundRoster"
import { isInvestigatorFaction } from "../characters"
import { publishMapLock, readActiveCharacterId, requestMapHome, subscribeActiveCharacter } from "./TopBar"

const POP_MS = 3000

function formatStamp(millis) {
  if (!millis) return ""
  const date = new Date(millis)
  const pad = (value) => String(value).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

export function AnnouncementTicker() {
  const [popup, setPopup] = useState(null)
  const ready = useRef(false)
  const known = useRef(new Set())

  useEffect(() => {
    const since = Timestamp.fromMillis(Date.now())
    const live = query(
      collection(db, "announcements"),
      where("createdAt", ">", since),
      orderBy("createdAt", "desc"),
      limit(1),
    )
    return onSnapshot(live, (snap) => {
      const next = snap.docs
        .map((entry) => readAnnouncement(entry.id, entry.data()))
        .sort((left, right) => right.createdAt - left.createdAt || right.id.localeCompare(left.id))
      const stampOf = (item) => `${item.id}:${item.createdAt}`
      if (!ready.current) {
        ready.current = true
        next.forEach((item) => known.current.add(stampOf(item)))
        return
      }
      const added = next.filter((item) => !known.current.has(stampOf(item)))
      next.forEach((item) => known.current.add(stampOf(item)))
      if (added[0]) setPopup(added[0])
    })
  }, [])

  const dismissPopup = useCallback(() => setPopup(null), [])

  return popup ? <AnnouncementPop key={popup.id} item={popup} onDone={dismissPopup} /> : null
}

const ACTIONS = ["異常災害", "異常衝突&聯合", "突破收容", "返回"]
const actionButtonClass =
  "action-choice shrink-0 border border-line bg-panel px-2 py-1.5 font-mono text-[10px] tracking-wide whitespace-nowrap transition-colors hover:border-alert focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-alert sm:px-3 sm:py-2 sm:text-xs"

export default function Intranet({ user }) {
  const [records, setRecords] = useState(() => peekBoundRoster().records)
  const [activeId, setActiveId] = useState(() => readActiveCharacterId(user?.uid))
  const [acting, setActing] = useState(false)
  const [mapLocked, setMapLocked] = useState(false)

  useEffect(() => subscribeBoundRoster((snapshot) => setRecords(snapshot.records)), [])
  useEffect(() => subscribeActiveCharacter(setActiveId), [])
  useEffect(() => {
    setActiveId(readActiveCharacterId(user?.uid))
  }, [user?.uid])

  const owned = records.filter((record) => user && record.ownerUid === user.uid)
  const active = owned.find((record) => record.id === activeId) || owned[0] || null
  const showAction = active?.faction === "異常"
  const showHandling = isInvestigatorFaction(active?.faction)

  useEffect(() => {
    if (!showAction) setActing(false)
  }, [showAction])

  useEffect(() => {
    publishMapLock(mapLocked)
    return () => publishMapLock(false)
  }, [mapLocked])

  const previousActive = useRef(activeId)
  useEffect(() => {
    if (previousActive.current === activeId) return
    previousActive.current = activeId
    if (mapLocked) requestMapHome()
  }, [activeId, mapLocked])

  return (
    <section className="relative flex w-full flex-1 flex-col">
      <AnnouncementTicker />
      <WorldMap live clear fullscreen onLock={setMapLocked} canHandle={showHandling} />
      {showHandling && !mapLocked && (
        <div data-map-controls="" className={`relative z-10 ${showAction ? "" : "mt-auto"} flex justify-center px-4 pt-8 pb-8`}>
          <button type="button" className={actionButtonClass} onClick={() => { window.location.hash = "#disaster" }}>
            [ 異常處理 ]
          </button>
        </div>
      )}
      {showAction && !mapLocked && (
        <div data-map-controls="" className="relative z-10 mt-auto overflow-x-clip px-4 pt-8 pb-8">
          {acting ? (
            <div className="flex flex-wrap justify-center gap-2">
              {ACTIONS.map((label, index) => (
                <button
                  key={label}
                  type="button"
                  className={`action-slide ${actionButtonClass}`}
                  style={{ animationDelay: `${index * 80}ms` }}
                  onClick={() => {
                    if (label === "返回") setActing(false)
                    else if (label === "異常災害") window.location.hash = "#disaster"
                  }}
                >
                  {`[ ${label} ]`}
                </button>
              ))}
            </div>
          ) : (
            <div className="flex justify-center">
              <button type="button" className={actionButtonClass} onClick={() => setActing(true)}>
                [ 開始行動 ]
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  )
}

function AnnouncementPop({ item, onDone }) {
  const barRef = useRef(null)
  const [open, setOpen] = useState(false)
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setOpen(true))
    const hold = window.setTimeout(() => setLeaving(true), POP_MS)
    return () => {
      window.cancelAnimationFrame(frame)
      window.clearTimeout(hold)
    }
  }, [])

  useEffect(() => {
    if (!leaving) return undefined
    const bar = barRef.current
    if (!bar) return undefined
    const width = bar.offsetWidth
    bar.style.transition = "none"
    bar.style.width = `${width}px`
    bar.getBoundingClientRect()
    bar.style.transition = "width 0.4s ease, padding 0.4s ease, border-width 0.4s ease"
    bar.style.width = "0px"
    bar.style.paddingLeft = "0px"
    bar.style.paddingRight = "0px"
    bar.style.borderWidth = "0px"
    const done = window.setTimeout(onDone, 420)
    return () => window.clearTimeout(done)
  }, [leaving, onDone])

  return (
    <div className={`announcement-reveal ${open ? "is-open" : ""}`} style={{ top: "calc(var(--header-h, 6.5rem) + 1.25rem)" }}>
      <div className="announcement-reveal-clip">
        <div ref={barRef} className="announcement-bar">
          <span className="shrink-0 text-xs leading-5 tracking-wide text-white">[  機構公告  ]</span>
          <AnnouncementLine item={item} className="text-xs leading-5 whitespace-nowrap" />
          <span className="shrink-0 font-mono text-[10px] tracking-[0.12em] text-white">{formatStamp(item.createdAt)}</span>
        </div>
      </div>
    </div>
  )
}
