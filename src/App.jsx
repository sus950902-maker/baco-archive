import { useCallback, useEffect, useRef, useState } from "react"
import { onAuthStateChanged, signInWithPopup, signOut } from "firebase/auth"
import { collection, doc, getDoc, getDocs, limit, query, where } from "firebase/firestore"
import BootSequenceModal, { bootAlreadyPlayed } from "./components/BootSequenceModal"
import Footer from "./components/Footer"
import CharacterEditor from "./components/CharacterEditor"
import CharacterModal from "./components/CharacterModal"
import Guidelines from "./components/Guidelines"
import Hero from "./components/Hero"
import AnnouncementHistory from "./components/AnnouncementHistory"
import Intranet from "./components/Intranet"
import DisasterBoard from "./components/DisasterBoard"
import PersonnelRoster from "./components/PersonnelRoster"
import ReviewDesk from "./components/ReviewDesk"
import IncidentControl from "./components/IncidentControl"
import EventOverview from "./components/EventOverview"
import RosterAdmin from "./components/RosterAdmin"
import IdentityCard from "./components/IdentityCard"
import NoticeStack from "./components/NoticeStack"
import ProfileModal from "./components/ProfileModal"
import SiteSections from "./components/SiteSections"
import TopBar from "./components/TopBar"
import { isStaffRole, roleFromClearance } from "./characters"
import { readStoredClearance, storeClearance } from "./clearance"
import { auth, db, googleProvider } from "./firebase"
import { writeOwnUser } from "./accountWrite"
import { adoptBoundRecord } from "./boundRoster"
import { issuePublicUid } from "./publicUid"
import { useScrollReveal } from "./scrollReveal"

const PAGES = {
  "#intranet": "intranet",
  "#announcements": "announcements",
  "#events": "events",
  "#staff": "staff",
  "#staff-admin": "staff-admin",
  "#review": "review",
  "#incident-control": "incident-control",
  "#disaster": "disaster",
  "#card": "card",
}

const INTERNAL_PAGES = new Set(["intranet", "announcements", "events", "staff", "staff-admin", "review", "incident-control", "disaster", "card"])

function clearanceLabel(role) {
  if (role === "admin") return "COUNCIL"
  if (role === "moderator") return "INTERMEDIATE"
  return "BASIC"
}

function readPage() {
  if (window.location.hash.startsWith("#event/")) return "events"
  if (window.location.hash.startsWith("#disaster/")) return "disaster"
  return PAGES[window.location.hash] || "archive"
}

export default function App() {
  const [booted, setBooted] = useState(bootAlreadyPlayed)
  const [authSequence, setAuthSequence] = useState(null)
  const loginPending = useRef(false)
  const [page, setPage] = useState(readPage)
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [authReady, setAuthReady] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [notices, setNotices] = useState([])
  const [viewedProfile, setViewedProfile] = useState(null)
  const [clearance, setClearance] = useState(null)
  const [openCharacter, setOpenCharacter] = useState(null)
  const [editingCharacter, setEditingCharacter] = useState(null)
  const [staffEntry, setStaffEntry] = useState({ filter: "我的檔案", token: 0 })
  const role = isStaffRole(profile?.role) ? profile.role : profile?.role === "low" ? "low" : roleFromClearance(clearance)
  const staff = isStaffRole(role)
  const domainAccess = role === "low" || staff
  const intranetHidden = authReady && (page === "intranet" || page === "announcements" || page === "events") && !domainAccess

  const finishBoot = useCallback(() => setBooted(true), [])
  useScrollReveal(booted)

  useEffect(() => {
    setClearance(readStoredClearance(user?.uid))
  }, [user])

  useEffect(() => {
    const onHash = () => setPage(readPage())
    window.addEventListener("hashchange", onHash)
    return () => window.removeEventListener("hashchange", onHash)
  }, [])

  useEffect(() => {
    const hidden = (authReady && !user && INTERNAL_PAGES.has(page)) || intranetHidden
    document.body.classList.toggle("page-dark", !hidden && (page === "intranet" || page === "announcements" || page === "events"))
    document.body.classList.toggle("page-roster", !hidden && page === "staff")
    return () => {
      document.body.classList.remove("page-dark")
      document.body.classList.remove("page-roster")
    }
  }, [page, authReady, user, intranetHidden])

  useEffect(() => {
    if (!authReady || user || !INTERNAL_PAGES.has(page)) return
    window.location.hash = ""
  }, [authReady, user, page])

  useEffect(() => {
    if (!intranetHidden) return
    window.location.hash = ""
  }, [intranetHidden])

  useEffect(() => {
    if (page === "staff") return
    setStaffEntry((current) => (current.filter === "我的檔案" ? current : { ...current, filter: "我的檔案" }))
  }, [page])

  useEffect(() => {
    if (page !== "archive") {
      window.scrollTo(0, 0)
      return
    }
    const id = window.location.hash.replace("#", "")
    if (!id) return
    requestAnimationFrame(() => {
      document.getElementById(id)?.scrollIntoView()
    })
  }, [page])

  const pushNotice = useCallback((notice) => {
    setNotices((current) => {
      const same = current.find((entry) => entry.code === notice.code && entry.message === notice.message)
      if (same) {
        return current.map((entry) => {
          if (entry.id === same.id) return { ...entry, leaving: false, refresh: (entry.refresh ?? 0) + 1 }
          return entry.leaving ? entry : { ...entry, leaving: true }
        })
      }
      const item = { id: crypto.randomUUID(), leaving: false, refresh: 0, ...notice }
      const active = current.filter((entry) => !entry.leaving)
      let next = [...current, item]
      if (active.length >= 1) {
        const oldest = active[0]
        next = next.map((entry) => (entry.id === oldest.id ? { ...entry, leaving: true } : entry))
      }
      return next
    })
  }, [])

  const dismissNotice = useCallback((id) => {
    setNotices((current) =>
      current.map((entry) => (entry.id === id && !entry.leaving ? { ...entry, leaving: true } : entry)),
    )
  }, [])

  const removeNotice = useCallback((id) => {
    setNotices((current) => current.filter((entry) => entry.id !== id))
  }, [])

  async function grantClearance(level) {
    if (!user) return
    const nextRole = roleFromClearance(level)
    const current = profile?.role
    if (current === "admin" || (current === "moderator" && nextRole !== "admin")) {
      pushNotice({
        code: "CLEARANCE // ISSUED",
        message: current === "admin" ? "目前已是高級管理權限。" : "中級管理權限已核發。",
      })
      return
    }
    storeClearance(user.uid, level)
    setClearance(level)
    try {
      const saved = await writeOwnUser({ role: nextRole, clearanceHold: false })
      setProfile((currentProfile) => ({ ...(currentProfile || {}), ...saved, role: nextRole, clearanceHold: false }))
    } catch (error) {
      pushNotice({ code: "CLEARANCE // DENIED", message: error.message || "權限寫入失敗" })
      return
    }
    pushNotice({
      code: "CLEARANCE // ISSUED",
      message: nextRole === "admin" ? "高級管理權限已核發。" : "中級管理權限已核發。",
    })
  }

  useEffect(() => {
    return onAuthStateChanged(auth, async (next) => {
      setUser(next)
      if (!next) {
        loginPending.current = false
        setProfile(null)
        setProfileOpen(false)
        setAuthReady(true)
        return
      }

      let assigned = "user"
      try {
        const snap = await getDoc(doc(db, "users", next.uid))
        if (snap.exists()) {
          const data = snap.data()
          const patch = {}
          const storedLevel = readStoredClearance(next.uid)
          if (storedLevel && !isStaffRole(data.role) && !data.clearanceHold) {
            patch.role = roleFromClearance(storedLevel)
            patch.clearanceHold = false
            data.role = patch.role
            data.clearanceHold = false
          }
          if (!isStaffRole(data.role) && data.role !== "low") {
            try {
              const owned = await getDocs(query(collection(db, "characters"), where("ownerUid", "==", next.uid), limit(1)))
              if (!owned.empty) {
                patch.role = "low"
                data.role = "low"
              }
            } catch {
              // 角色擁有狀態讀取失敗時保留原權限。
            }
          }
          if (!data.publicUid) {
            try {
              const publicUid = await issuePublicUid()
              patch.publicUid = publicUid
              data.publicUid = publicUid
            } catch {
              data.publicUid = ""
            }
          }
          if (Object.keys(patch).length) {
            try {
              const saved = await writeOwnUser(patch, data)
              Object.assign(data, saved)
            } catch {
              // 登入當下的補寫失敗時，先沿用這次讀到的檔案。
            }
          }
          assigned = data.role || "user"
          setProfile(data)
        } else {
          setProfile(null)
          setProfileOpen(true)
        }
      } catch (error) {
        setProfile(null)
        setProfileOpen(true)
        pushNotice({ code: "AUTH MODULE // DENIED", message: error.message || "檔案讀取失敗" })
      } finally {
        setAuthReady(true)
        if (loginPending.current) {
          loginPending.current = false
          setAuthSequence({
            subject: next.displayName || next.email || "UNKNOWN",
            clearance: clearanceLabel(assigned),
          })
        }
      }
    })
  }, [pushNotice])

  async function login() {
    loginPending.current = true
    try {
      await signInWithPopup(auth, googleProvider)
    } catch (error) {
      loginPending.current = false
      if (error.code === "auth/popup-closed-by-user" || error.code === "auth/cancelled-popup-request") return
      const blocked =
        error.code === "auth/popup-blocked" ||
        error.code === "auth/network-request-failed" ||
        error.code === "auth/internal-error" ||
        /popup-blocked|blocked by the browser/i.test(error.message || "")
      pushNotice({
        code: "AUTH MODULE // DENIED",
        message: blocked ? "請關閉阻擋彈窗或廣告攔截相關插件" : "GOOGLE 驗證未完成",
      })
    }
  }

  async function logout() {
    try {
      await signOut(auth)
    } catch (error) {
      pushNotice({ code: "AUTH MODULE // DENIED", message: error.message || "登出失敗" })
    }
  }

  async function searchProfiles(term) {
    const value = term.trim()
    if (!value) return []
    const found = new Map()
    try {
      const direct = await getDoc(doc(db, "users", value))
      if (direct.exists()) found.set(direct.id, { id: direct.id, ...direct.data() })
      const byCode = await getDocs(
        query(collection(db, "users"), where("publicUid", "==", value.toUpperCase()), limit(5)),
      )
      byCode.forEach((entry) => found.set(entry.id, { id: entry.id, ...entry.data() }))
      const byName = await getDocs(
        query(
          collection(db, "users"),
          where("displayName", ">=", value),
          where("displayName", "<=", `${value}\uf8ff`),
          limit(8),
        ),
      )
      byName.forEach((entry) => found.set(entry.id, { id: entry.id, ...entry.data() }))
    } catch {
      pushNotice({ code: "ARCHIVE // DENIED", message: "檔案索引未開放" })
      return []
    }
    const records = [...found.values()]
    if (!records.length) pushNotice({ code: "ARCHIVE // EMPTY", message: "查無相符檔案" })
    return records
  }

  function openEditor(character) {
    setEditingCharacter(character)
    setOpenCharacter(null)
    if (window.location.hash !== "#card") window.location.hash = "#card"
  }

  const shownClearance = role === "admin" ? "high" : role === "moderator" ? "mid" : null
  const view = authReady && !user && INTERNAL_PAGES.has(page) ? "archive" : intranetHidden ? "archive" : page

  return (
    <div className="relative flex min-h-screen flex-col">
      <div className="scanlines" />
      <div className="scanbar" />
      {(view === "announcements" || view === "events") && <div className="vignette" />}
      {(view === "archive" || view === "staff" || view === "intranet") && <div className="vignette vignette-paper" />}

      {!booted && <BootSequenceModal mode="boot" onDone={finishBoot} />}
      {authSequence && (
        <BootSequenceModal
          mode="auth"
          subject={authSequence.subject}
          clearance={authSequence.clearance}
          onDone={() => setAuthSequence(null)}
        />
      )}

      <TopBar
        page={view}
        user={user}
        profile={profile}
        authReady={authReady}
        onLogin={login}
        onLogout={logout}
        onEditProfile={() => setProfileOpen(true)}
        clearance={shownClearance}
        staff={staff}
        domainFirst={domainAccess}
        domainAccess={domainAccess}
        onSearch={searchProfiles}
        onGrantClearance={grantClearance}
        onViewProfile={setViewedProfile}
      />
      <div className="relative z-10 flex flex-1 flex-col" data-reveal-root="">
        <main className="flex flex-1 flex-col">
          {view === "intranet" ? (
            <Intranet user={user} />
          ) : view === "announcements" ? (
            <AnnouncementHistory staff={staff} onNotice={pushNotice} />
          ) : view === "events" ? (
            <EventOverview />
          ) : view === "staff" ? (
            <PersonnelRoster
              key={staffEntry.token}
              initialFilter={staffEntry.filter}
              user={user}
              profile={profile}
              onNotice={pushNotice}
              onOpen={setOpenCharacter}
              onEdit={openEditor}
            />
          ) : view === "staff-admin" ? (
            <RosterAdmin staff={staff} role={role} ready={authReady} onNotice={pushNotice} />
          ) : view === "review" ? (
            <ReviewDesk staff={staff} ready={authReady} onNotice={pushNotice} />
          ) : view === "incident-control" ? (
            <IncidentControl staff={staff} ready={authReady} onNotice={pushNotice} />
          ) : view === "disaster" ? (
            <DisasterBoard user={user} onNotice={pushNotice} />
          ) : view === "card" && editingCharacter ? (
            <CharacterEditor
              key={editingCharacter.id}
              character={editingCharacter}
              staff={staff}
              onNotice={pushNotice}
              onSaved={(record) => {
                adoptBoundRecord(record)
                setEditingCharacter(record)
                setStaffEntry((current) => ({ filter: "我的檔案", token: current.token + 1 }))
                if (window.location.hash !== "#staff") window.location.hash = "#staff"
              }}
              onCancel={() => {
                if (window.location.hash !== "#staff") window.location.hash = "#staff"
              }}
            />
          ) : view === "card" ? (
            <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
              <h2 className="text-2xl font-medium sm:text-3xl">編輯角色卡</h2>
              <p className="mt-4 font-mono text-xs tracking-wide text-ash">請先在檔案庫輸入綁定碼。</p>
            </section>
          ) : (
            <>
              <Hero user={user} onNotice={pushNotice} />
              <Guidelines />
              <SiteSections />
            </>
          )}
        </main>
        <Footer />
      </div>

      {user && profileOpen && (
        <ProfileModal
          user={user}
          profile={profile}
          onClose={() => setProfileOpen(false)}
          onSaved={(record) => {
            setProfile(record)
            setProfileOpen(false)
          }}
          onOpenCharacter={(character) => {
            setProfileOpen(false)
            setOpenCharacter(character)
          }}
        />
      )}

      {viewedProfile && (
        <IdentityCard
          profile={viewedProfile}
          onClose={() => setViewedProfile(null)}
          onOpenCharacter={(character) => {
            setViewedProfile(null)
            setOpenCharacter(character)
          }}
        />
      )}

      {openCharacter && (
        <CharacterModal
          character={openCharacter}
          user={user}
          staff={staff}
          onClose={() => setOpenCharacter(null)}
          onEdit={openEditor}
        />
      )}

      <NoticeStack notices={notices} onDismiss={dismissNotice} onRemove={removeNotice} />
    </div>
  )
}
