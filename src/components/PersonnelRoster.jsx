import { useEffect, useState } from "react"
import { collection, onSnapshot } from "firebase/firestore"
import { adoptBoundRecord, markRosterDirty, peekBoundRoster, subscribeBoundRoster } from "../boundRoster"
import { db } from "../firebase"
import { primeTouch } from "../primeTouch"
import { bindLimit, claimCharacter, INVESTIGATOR_DEPARTMENTS, sanityStat } from "../characters"
import IdCard from "./IdCard"

const FILTERS = ["我的檔案", "調查員", "異常", "民眾", "議會"]

function fileNoValue(record) {
  const value = Number(record.fileNo)
  return Number.isInteger(value) && value > 0 ? value : Number.POSITIVE_INFINITY
}

function byFileNo(left, right) {
  const leftNo = fileNoValue(left)
  const rightNo = fileNoValue(right)
  const leftNumbered = leftNo !== Number.POSITIVE_INFINITY
  const rightNumbered = rightNo !== Number.POSITIVE_INFINITY
  if (leftNumbered || rightNumbered) {
    if (!leftNumbered) return 1
    if (!rightNumbered) return -1
    if (leftNo !== rightNo) return leftNo - rightNo
  }
  return (left.createdAt || 0) - (right.createdAt || 0) || (left.id || "").localeCompare(right.id || "")
}

const MINE_ORDER = ["議會", "調查員", "民眾", "異常"]

function byMine(left, right) {
  const leftRank = MINE_ORDER.indexOf(left.faction)
  const rightRank = MINE_ORDER.indexOf(right.faction)
  const leftIndex = leftRank === -1 ? MINE_ORDER.length : leftRank
  const rightIndex = rightRank === -1 ? MINE_ORDER.length : rightRank
  if (leftIndex !== rightIndex) return leftIndex - rightIndex
  return byFileNo(left, right)
}

export default function PersonnelRoster({ user, profile, onNotice, onOpen, onEdit, initialFilter = "我的檔案" }) {
  const cached = peekBoundRoster()
  const [records, setRecords] = useState(cached.records)
  const [filter, setFilter] = useState(initialFilter)
  const [departmentFilter, setDepartmentFilter] = useState("全部")
  const [menuOpen, setMenuOpen] = useState(false)
  const [code, setCode] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [loadError, setLoadError] = useState(cached.error)
  const [entrance, setEntrance] = useState(0)
  const [search, setSearch] = useState("")
  const [caused, setCaused] = useState({})

  useEffect(() => {
    if (!menuOpen) return undefined
    const close = () => setMenuOpen(false)
    window.addEventListener("pointerdown", close)
    return () => window.removeEventListener("pointerdown", close)
  }, [menuOpen])

  useEffect(() => subscribeBoundRoster((snapshot) => {
    setRecords(snapshot.records)
    setLoadError(snapshot.error)
  }), [])

  useEffect(() => onSnapshot(collection(db, "incidents"), (snap) => {
    const counts = {}
    snap.forEach((entry) => {
      const data = entry.data()
      const id = data.authorCharacterId
      if (!id) return
      const current = counts[id] || { open: 0, resolved: 0 }
      if (data.status === "resolved") current.resolved += 1
      else current.open += 1
      counts[id] = current
    })
    setCaused(counts)
  }), [])

  const needle = search.trim().toLowerCase()
  const visible = records.filter((record) => {
    const inFaction = filter === "我的檔案" ? Boolean(user) && record.ownerUid === user.uid : record.faction === filter
    if (!inFaction) return false
    if (filter === "調查員" && departmentFilter !== "全部" && record.department !== departmentFilter) return false
    if (!needle) return true
    const name = (record.name || "").toLowerCase()
    const fileNo = (record.fileNo || "").toLowerCase()
    const sanity = sanityStat(record)
    const anomaly = record.faction === "異常" ? caused[record.id] : null
    const status = sanity ? sanity.condition : record.faction === "異常" && !(anomaly?.open > 0) ? "收容" : "正常"
    return name.includes(needle) || fileNo.includes(needle) || status.toLowerCase().includes(needle)
  })
  const ordered = [...visible].sort(filter === "我的檔案" ? byMine : byFileNo)
  const ownedCount = user ? records.filter((record) => record.ownerUid === user.uid).length : 0
  const slotLimit = bindLimit(profile?.role)
  const slotsLeft = Number.isFinite(slotLimit) ? slotLimit - ownedCount : null

  async function claim(event) {
    event.preventDefault()
    if (!user) {
      onNotice({ code: "BINDING // DENIED", message: "請先接入終端後再設定檔案。" })
      return
    }
    setBusy(true)
    setError("")
    try {
      const record = await claimCharacter(code, user, profile)
      setCode("")
      adoptBoundRecord(record)
      markRosterDirty()
      setFilter("我的檔案")
      setEntrance((current) => current + 1)
      onNotice({ code: "BINDING // CONFIRMED", message: "身份綁定成功！已取得該角色卡編輯與使用權限" })
      onEdit(record)
    } catch (bindError) {
      const denied = bindError.code === "permission-denied"
      const message = denied ? "該檔案已被其他帳號綁定" : bindError.message || "綁定碼無效，檔案不存在"
      setError(message)
      onNotice({ code: "BINDING // DENIED", message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="roster-section mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-16 sm:px-6 sm:py-24">
      <div className="reveal-right mb-5">
        <p className="font-mono text-[11px] tracking-[0.22em] text-comment">PERSONNEL ROSTER // 內部名冊</p>
        <h2 className="mt-2 text-2xl font-medium sm:text-3xl">檔案庫</h2>
      </div>

      <form onSubmit={claim} className="panel hud-corner p-5 sm:p-6">
        <p className="font-mono text-[11px] tracking-[0.18em] text-ash">輸入綁定碼（BINDING CODE）設定檔案</p>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row">
          <input
            value={code}
            disabled={busy}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
            placeholder="A7X9-K2M4"
            aria-label="角色綁定碼"
            className="w-full border border-black/20 bg-white px-3 py-2 font-mono text-sm tracking-[0.18em] text-black outline-none focus:border-alert"
          />
          <button
            type="submit"
            disabled={busy || !code.trim()}
            className="shrink-0 border border-black px-3 py-2 font-mono text-xs tracking-wide text-ink hover:border-alert hover:text-alert disabled:opacity-40"
          >
            [ 執行權限綁定 ]
          </button>
        </div>
        {!user && <p className="mt-3 font-mono text-[11px] text-ash">設定檔案前需先完成 GOOGLE 驗證。</p>}
        {error && <p className="mt-3 font-mono text-[11px] text-alert">{error}</p>}
      </form>

      <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="flex gap-1 sm:contents sm:gap-2">
          {FILTERS.map((item) => (
            <div key={item} className={item === "調查員" ? "relative min-w-0 flex-1 sm:flex-none" : "contents"}>
            <button
              type="button"
              onPointerDown={(event) => {
                if (item === "調查員") event.stopPropagation()
              }}
              onClick={() => {
                setFilter(item)
                if (item === "調查員") setMenuOpen(true)
                else {
                  setMenuOpen(false)
                  setDepartmentFilter("全部")
                }
                setEntrance((current) => current + 1)
              }}
              className={`min-w-0 w-full flex-1 whitespace-nowrap border px-1 py-1.5 text-center font-mono text-[clamp(0.58rem,2.45vw,0.75rem)] tracking-wide sm:w-auto sm:flex-none sm:px-3 sm:text-xs ${filter === item ? "border-black bg-black text-white" : "border-black/20 bg-white text-ink"}`}
            >
              {item}
            </button>
            {item === "調查員" && menuOpen && (
              <div className="absolute top-0 left-full z-20 ml-1 flex w-max flex-col border border-black bg-white" onPointerDown={(event) => event.stopPropagation()}>
                {["全部", ...INVESTIGATOR_DEPARTMENTS].map((department) => (
                  <button
                    key={department}
                    type="button"
                    onClick={() => {
                      setFilter("調查員")
                      setDepartmentFilter(department)
                      setMenuOpen(false)
                      setEntrance((current) => current + 1)
                    }}
                    className={`px-3 py-1.5 text-left font-mono text-xs tracking-wide ${departmentFilter === department ? "bg-black text-white" : "text-ink hover:bg-black/5"}`}
                  >
                    {department}
                  </button>
                ))}
              </div>
            )}
            </div>
          ))}
        </div>
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="搜索名稱、編號或狀態"
          aria-label="搜索名稱、編號或狀態"
          className="w-full min-w-0 border border-black/20 bg-white px-3 py-1.5 font-mono text-xs text-black outline-none focus:border-alert sm:ml-auto sm:w-52"
        />
      </div>
      {filter === "我的檔案" && user && slotsLeft !== null && (
        <p className={`mt-3 font-mono text-[11px] tracking-wide ${slotsLeft > 0 ? "text-ash" : "text-alert"}`}>
          {slotsLeft > 0 ? `剩餘可綁定角色卡：${slotsLeft}` : "目前可綁定檔案數量已到達上限"}
        </p>
      )}

      <div className="roster-dark mt-16 flex-1">
      {loadError ? (
        <p className="font-mono text-xs tracking-wide text-alert">{loadError}</p>
      ) : ordered.length === 0 ? (
        <p className="font-mono text-xs tracking-wide text-ash">
          {needle ? "沒有符合的檔案" : filter === "我的檔案" ? (user ? "尚無你的檔案" : "請先接入終端後再查看我的檔案。") : "尚無已綁定人員"}
        </p>
      ) : (
        <ul className="roster-grid min-w-0 pt-10 pr-3 pb-3 pl-3">
          {ordered.map((record, index) => {
            const sanity = sanityStat(record)
            return (
            <li key={`${entrance}-${record.id}`} className="roster-card" style={{ animationDelay: `${Math.min(index, 8) * 70}ms` }}>
              <div
                className="id-stage"
                onPointerMove={(event) => {
                  if (event.pointerType !== "mouse") return
                  const node = event.currentTarget
                  const box = node.getBoundingClientRect()
                  const x = (event.clientX - box.left) / box.width - 0.5
                  const y = (event.clientY - box.top) / box.height - 0.5
                  node.style.setProperty("--tilt-x", `${(y * 16).toFixed(2)}deg`)
                  node.style.setProperty("--tilt-y", `${(-x * 18).toFixed(2)}deg`)
                  node.style.setProperty("--shade-x", `${(-x * 10).toFixed(1)}px`)
                  node.style.setProperty("--shade-y", `${(-y * 8).toFixed(1)}px`)
                  node.style.setProperty("--edge-x", `${(x * 3).toFixed(2)}px`)
                  node.style.setProperty("--edge-y", `${(Math.max(0, y) * 3).toFixed(2)}px`)
                  node.style.setProperty("--glare-x", `${(84 + x * 28).toFixed(1)}%`)
                  node.style.setProperty("--glare-y", `${(10 + y * 24).toFixed(1)}%`)
                  node.style.setProperty("--glare", Math.min(0.68, Math.max(0.2, 0.38 + x * 0.26 - y * 0.26)).toFixed(2))
                }}
                onPointerLeave={(event) => {
                  const node = event.currentTarget
                  node.style.removeProperty("--tilt-x")
                  node.style.removeProperty("--tilt-y")
                  node.style.removeProperty("--shade-x")
                  node.style.removeProperty("--shade-y")
                  node.style.removeProperty("--edge-x")
                  node.style.removeProperty("--edge-y")
                  node.style.removeProperty("--glare-x")
                  node.style.removeProperty("--glare-y")
                  node.style.removeProperty("--glare")
                }}
              >
              <div className="id-shade" aria-hidden="true" />
              <div className="id-tilt">
              <span className="id-edge" aria-hidden="true"><span className="id-edge-shape"></span></span>
              <IdCard
                as="button"
                fileNo={record.fileNo}
                name={record.name}
                faction={record.faction}
                department={record.department}
                line={record.line}
                facebook={record.facebook}
                discord={record.discord}
                instagram={record.instagram}
                avatarUrl={record.avatarUrl}
                portraitUrl={record.portraitUrl}
                portraitX={record.portraitX}
                portraitY={record.portraitY}
                portraitScale={record.portraitScale}
                sanity={sanity}
                anomaly={record.faction === "異常" ? caused[record.id] : null}
                tags={record.tags || []}
                onClick={(event) => { if (primeTouch(event)) return; onOpen(record) }}
              />
              </div>
              </div>
            </li>
            )
          })}
        </ul>
      )}
      </div>
    </section>
  )
}
