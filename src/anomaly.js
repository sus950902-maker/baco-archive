export function threatGrade(score) {
  const value = Number(score)
  if (!Number.isFinite(value) || value < 1) return ""
  if (value > 300) return "SSS"
  if (value <= 20) return "D"
  if (value <= 40) return "C"
  if (value <= 60) return "B"
  if (value <= 80) return "A"
  if (value <= 100) return "S"
  return "SS"
}

export function sanityCost(score) {
  const value = Number(score)
  if (!Number.isFinite(value) || value <= 40) return 0
  if (value <= 60) return 1
  if (value <= 80) return 2
  return 3
}

export function intelStep(clueCount) {
  const count = Number(clueCount) || 0
  if (count === 1) return 20
  if (count === 2) return 10
  if (count === 3) return 5
  return 0
}

export function intelBonus(clueCount, revealed) {
  const count = Number(clueCount) || 0
  const found = Math.max(0, Math.min(Number(revealed) || 0, count))
  return intelStep(count) * found
}

export function threatRadius(threat) {
  const score = Math.max(0, Number(threat) || 0)
  if (score <= 40) return 0.9
  return Math.min(72, 2.2 + (score - 40) * 0.18)
}

export function threatFill(threat) {
  const score = Math.max(0, Number(threat) || 0)
  const t = Math.min(1, Math.max(0, (score - 40) / 360))
  const red = Math.round(140 + t * 80)
  const rest = Math.round(48 - t * 22)
  const alpha = (0.16 + t * 0.14).toFixed(3)
  return `rgba(${red}, ${rest}, ${rest}, ${alpha})`
}

export function handlingPenalty(department) {
  return department === "醫療救援部" ? -5 : 0
}

export function settleHandling(threat, score, bonus, penalty = 0) {
  const current = Math.max(0, Number(threat) || 0)
  const total = Math.max(0, Number(score) || 0) + Math.max(0, Number(bonus) || 0) + (Number(penalty) || 0)
  if (total > 0 && total * 2 > current) {
    const threatAfter = Math.max(0, current - total)
    return { total, outcome: "success", threatAfter, resolved: threatAfter === 0 }
  }
  if (total * 2 < current) {
    const rise = total < 0 ? -total : total
    return { total, outcome: "failure", threatAfter: current + rise, resolved: false }
  }
  return { total, outcome: "tie", threatAfter: current, resolved: false }
}
