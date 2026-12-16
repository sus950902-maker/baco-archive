import { factionHasDepartment } from "../characters"
import PortraitArt from "./PortraitArt"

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
      <span className="id-head">
        <span className="id-no">{number ? `${number}.` : "—"}</span>
        <span className="id-brand">B.A.C.O. // PERSONNEL RECORD</span>
      </span>
      <span className="id-body">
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
          {hasDepartment && (
            <span className="id-field">
              <span className="id-kicker">所屬部門</span>
              <span className="id-dept">{department || "無 / 民間"}</span>
            </span>
          )}
          {sanity ? (
            <span className="id-meter">
              <span className="id-meter-row">
                <span className="id-kicker">當前理智</span>
                <span className="id-meter-value">{`${sanity.value} / ${sanity.cap}`}</span>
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
      {status === "精神崩潰" && <span className="id-noise" aria-hidden="true" />}
      {status === "失控" && <span className="id-static" aria-hidden="true" />}
      <span className="id-glare" aria-hidden="true" />
    </Tag>
  )
}
