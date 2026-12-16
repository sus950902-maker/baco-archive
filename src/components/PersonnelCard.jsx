const STATUS_TONE = {
  正常: { wrap: "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]", dot: "bg-[#22C55E]" },
  收容: { wrap: "border-[#CBD5E1] bg-[#F1F5F9] text-[#334155]", dot: "bg-[#64748B]" },
  失控: { wrap: "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]", dot: "bg-[#DC2626]" },
  精神崩潰: { wrap: "border-[#FED7AA] bg-[#FFF7ED] text-[#C2410C]", dot: "bg-[#F97316]" },
}

export default function PersonnelCard({
  as: Tag = "div",
  fileNo = "",
  name = "未命名",
  showDepartment = false,
  department = "",
  status = "正常",
  meter = null,
  art = null,
  frameRef = null,
  frameClass = "",
  onFramePointerDown,
  onFramePointerMove,
  onFramePointerUp,
  onFramePointerCancel,
  className = "",
  ...rest
}) {
  const tone = STATUS_TONE[status] || STATUS_TONE.正常
  const number = fileNo || "—"
  return (
    <Tag className={`id-card relative w-full min-w-0 max-w-full p-0 text-left ${className}`} {...rest}>
      <span className="id-head flex items-center justify-between bg-[#0F1115] px-4">
        <span className="font-mono text-sm font-bold tracking-[0.12em] text-white">{number}.</span>
        <span className="font-mono text-[10px] tracking-[0.16em] text-[#A7B0BE]">B.A.C.O. // PERSONNEL RECORD</span>
      </span>
      <span className="flex items-stretch gap-4 px-4 py-4 sm:px-5">
        <span
          ref={frameRef}
          className={`id-photo-box w-[30%] max-w-[11rem] shrink-0 ${frameClass}`}
          onPointerDown={onFramePointerDown}
          onPointerMove={onFramePointerMove}
          onPointerUp={onFramePointerUp}
          onPointerCancel={onFramePointerCancel}
        >
          {art}
          <span className="absolute right-1.5 bottom-1.5 z-10 bg-[rgba(15,17,21,0.85)] px-1.5 py-0.5 font-mono text-[10px] leading-none text-white">ID-{number}</span>
        </span>
        <span className="w-px shrink-0 self-stretch bg-[#CBD5E1]" aria-hidden="true" />
        <span className="flex min-w-0 flex-1 flex-col justify-center">
          <span className="flex items-center justify-between gap-3">
            <span className="min-w-0 truncate text-[22px] font-bold leading-none text-[#0F1115] sm:text-[26px]">{name || "未命名"}</span>
            <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium leading-none ${tone.wrap}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} aria-hidden="true" />
              {status}
            </span>
          </span>
          <span className="mt-3 block h-px bg-[#E2E8F0]" aria-hidden="true" />
          {showDepartment && (
            <span className="mt-3 block">
              <span className="block text-xs leading-none text-[#94A3B8]">所屬部門</span>
              <span className="mt-1.5 block truncate text-lg font-bold leading-none text-[#0F1115]">{department || "無 / 民間"}</span>
            </span>
          )}
          {meter && (
            <span className={`${showDepartment ? "mt-4" : "mt-3"} block`}>
              <span className="flex items-baseline justify-between gap-3">
                <span className="text-[13px] leading-none text-[#64748B]">{meter.label}</span>
                <span className="font-mono text-sm leading-none text-[#0F1115]">{meter.value} / {meter.cap}</span>
              </span>
              {meter.cap > 0 && (
                <span className="mt-2 flex gap-2">
                  {Array.from({ length: meter.cap }, (_, index) => (
                    <span
                      key={index}
                      className={`h-7 min-w-0 flex-1 rounded-md border ${index < meter.value ? meter.filled : "border-[#E2E8F0] bg-[#F1F5F9]"}`}
                    />
                  ))}
                </span>
              )}
            </span>
          )}
        </span>
      </span>
      <span className="id-glare" aria-hidden="true" />
    </Tag>
  )
}
