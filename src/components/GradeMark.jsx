export default function GradeMark({ grade, missing = "未分級" }) {
  if (!grade) return missing
  return `${grade === "塗黑" ? "Ω" : grade} 級`
}
