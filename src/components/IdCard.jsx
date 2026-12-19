import { factionHasDepartment } from "../characters"
import PortraitArt from "./PortraitArt"

const SOCIALS = [
  { key: "facebook", label: "Facebook" },
  { key: "discord", label: "Discord" },
  { key: "instagram", label: "Instagram" },
]

function safeLink(value) {
  const text = String(value || "").trim()
  if (!text) return ""
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`)
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : ""
  } catch {
    return ""
  }
}

function SocialIcon({ name }) {
  if (name === "facebook") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M14.5 8.5V6.2c0-.7.5-1.2 1.2-1.2H18V2h-2.6C12.6 2 11 3.7 11 6.4v2.1H8.5V12H11v10h3.4V12h2.5l.5-3.5h-3z" />
      </svg>
    )
  }
  if (name === "discord") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M18.6 5.4A16 16 0 0 0 14.9 4l-.4.8a13.5 13.5 0 0 1 3.4 1.4 14.6 14.6 0 0 0-12.8 0A11 11 0 0 1 8.5 4.8L8.1 4a16 16 0 0 0-3.7 1.4C2.2 8.6 1.5 11.7 1.8 14.8a16 16 0 0 0 4.9 2.5l.6-1a10.4 10.4 0 0 1-1.6-.8l.4-.3a12.2 12.2 0 0 0 10.2 0l.4.3c-.5.3-1 .6-1.6.8l.6 1a16 16 0 0 0 4.9-2.5c.4-3.6-.6-6.7-2.4-9.4zM8.7 13.8c-.9 0-1.7-.8-1.7-1.9s.8-1.9 1.7-1.9 1.7.8 1.7 1.9-.8 1.9-1.7 1.9zm6.6 0c-.9 0-1.7-.8-1.7-1.9s.8-1.9 1.7-1.9 1.7.8 1.7 1.9-.8 1.9-1.7 1.9z" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8 3.5h8A4.5 4.5 0 0 1 20.5 8v8a4.5 4.5 0 0 1-4.5 4.5H8A4.5 4.5 0 0 1 3.5 16V8A4.5 4.5 0 0 1 8 3.5zm8 1.8H8A2.7 2.7 0 0 0 5.3 8v8A2.7 2.7 0 0 0 8 18.7h8A2.7 2.7 0 0 0 18.7 16V8A2.7 2.7 0 0 0 16 5.3zM12 8.2A3.8 3.8 0 1 1 8.2 12 3.8 3.8 0 0 1 12 8.2zm0 1.7A2.1 2.1 0 1 0 14.1 12 2.1 2.1 0 0 0 12 9.9zM16.8 7.1a1 1 0 1 1-1 1 1 1 0 0 1 1-1z" />
    </svg>
  )
}

const STATUS_TONE = {
  正常: "正常",
  精神崩潰: "精神崩潰",
  失控: "失控",
  收容: "收容",
}

function cardStatus(faction, sanity, anomaly) {
  if (sanity) return sanity.condition
  if (faction === "異常" && !(anomaly?.open > 0)) return "收容"
  return "正常"
}

export default function IdCard({
  as: Tag = "div",
  mode = "roster",
  fileNo = "",
  name = "",
  faction = "",
  department = "",
  line = "",
  facebook = "",
  discord = "",
  instagram = "",
  avatarUrl = "",
  portraitUrl = "",
  portraitX,
  portraitY,
  portraitScale,
  portraitNode = null,
  sanity = null,
  anomaly = null,
  tags = [],
  className = "",
  frameRef,
  onStandPointerDown,
  onStandPointerMove,
  onStandPointerUp,
  onClick,
}) {
  const number = fileNo || ""
  const status = cardStatus(faction, sanity, anomaly)
  const tone = STATUS_TONE[status] || "正常"
  const hasDepartment = factionHasDepartment(faction)
  const quote = line.trim().replace(/^[「『“"']+|[」』”"']+$/g, "")
  const social = SOCIALS.flatMap((item) => {
    const raw = String({ facebook, discord, instagram }[item.key] || "").trim()
    if (!raw) return []
    return [{ ...item, href: raw === "on" ? "" : safeLink(raw) }]
  })
  const hasStand = Boolean(portraitUrl || portraitNode)
  const open = anomaly?.open || 0
  const resolved = anomaly?.resolved || 0
  const classes = [
    "id-card",
    "relative",
    "w-full",
    "text-left",
    hasStand ? "id-has-stand" : "",
    mode === "preview" ? "id-preview" : "",
    mode === "edit" ? "id-edit" : "",
    status === "精神崩潰" ? "is-break" : "",
    status === "失控" ? "is-lost" : "",
    quote ? "has-quote" : "",
    social.length ? "has-social" : "",
    faction === "議會" ? "is-council" : "",
    className,
  ].filter(Boolean).join(" ")

  const stand = hasStand && (
    mode === "edit" ? (
      <div
        ref={frameRef}
        className={`id-stand ${portraitNode ? "cursor-grab touch-none" : ""}`}
        onPointerDown={onStandPointerDown}
        onPointerMove={onStandPointerMove}
        onPointerUp={onStandPointerUp}
        onPointerCancel={onStandPointerUp}
      >
        <span className="id-stand-frame portrait-frame">{portraitNode}</span>
      </div>
    ) : (
      <span className="id-stand">
        {portraitNode ? (
          <span className="id-stand-frame portrait-frame">{portraitNode}</span>
        ) : (
          <PortraitArt
            url={portraitUrl}
            ratio={{ x: portraitX, y: portraitY }}
            scale={portraitScale}
            frameClass="id-stand-frame"
          />
        )}
      </span>
    )
  )

  return (
    <Tag type={Tag === "button" ? "button" : undefined} onClick={onClick} className={classes}>
      <span className="id-face">
      <span className="id-head">
        <span className="id-no">{number ? `${number}.` : "—"}</span>
        <span className="id-brand">B.A.C.O. // PERSONNEL RECORD</span>
      </span>
      <span className="id-body">
        <img src="/logo3.png" alt="" className="id-mark" />
        {mode !== "edit" && (
          <span className="id-avatar">
            <span className="id-shot">
              {avatarUrl ? (
                <img src={avatarUrl} alt="" />
              ) : (
                <span className="id-shot-empty">頭貼</span>
              )}
            </span>
          </span>
        )}
        {mode !== "edit" && <span className="id-rule" aria-hidden="true" />}
        <span className="id-copy">
          <span className="id-name-row">
            <span className="id-name">{name || "未命名"}</span>
            <span className="id-pill" data-tone={tone}>
              <i aria-hidden="true" />
              {status}
            </span>
          </span>
          <span className="id-line" aria-hidden="true" />
          {(hasDepartment || quote) && (
            <span className="id-slot">
              {hasDepartment && (
                <span className="id-field id-dept-block">
                  <span className="id-kicker">所屬部門</span>
                  <span className="id-dept">{department || "無 / 民間"}</span>
                </span>
              )}
              {quote && <span className="id-quote">{`「${quote}」`}</span>}
            </span>
          )}
          {sanity ? (
            <span className="id-meter">
              <span className="id-meter-row">
                <span className="id-kicker">當前理智</span>
                <span className="id-meter-value id-meter-fraction">{`${sanity.value} / ${sanity.cap}`}</span>
              </span>
              <span className="id-bars">
                {Array.from({ length: sanity.cap }, (_, index) => (
                  <span key={index} className={index < sanity.value ? "is-on" : ""} />
                ))}
              </span>
            </span>
          ) : faction === "異常" ? (
            <span className="id-meter">
              <span className="id-meter-row">
                <span className="id-kicker">未解決事件</span>
                <span className="id-meter-value">{open}</span>
              </span>
              {open + resolved > 0 && (
                <span className="id-bars id-bars-event">
                  {Array.from({ length: open }, (_, index) => (
                    <span key={`open-${index}`} className="is-event" />
                  ))}
                  {Array.from({ length: resolved }, (_, index) => (
                    <span key={`resolved-${index}`} />
                  ))}
                </span>
              )}
            </span>
          ) : null}
          {tags.length > 0 && (
            <span className="id-tags">
              {tags.map((tag) => (
                <span key={tag} className={tag === "不可互動" ? "is-stop" : ""}>{tag}</span>
              ))}
            </span>
          )}
        </span>
        {hasStand && <span className="id-stand-gap" aria-hidden="true" />}
      </span>
      {stand}
      </span>
      {status === "精神崩潰" && <span className="id-noise" aria-hidden="true" />}
      {status === "失控" && <span className="id-static" aria-hidden="true" />}
      <span className="id-glare" aria-hidden="true" />
      {social.length > 0 && (
        <span className="id-social">
          {social.map((item) => (
            <a
              key={item.key}
              href={item.href || undefined}
              target={item.href ? "_blank" : undefined}
              rel={item.href ? "noreferrer" : undefined}
              aria-label={item.label}
              className="id-social-link"
              onClick={(event) => {
                event.preventDefault()
                event.stopPropagation()
                if (item.href) window.open(item.href, "_blank", "noopener,noreferrer")
              }}
              onPointerDown={(event) => event.stopPropagation()}
            >
              <SocialIcon name={item.key} />
            </a>
          ))}
        </span>
      )}
    </Tag>
  )
}
