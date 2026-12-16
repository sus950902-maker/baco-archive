export default function GradeMark({ grade, missing = "未分級" }) {
  if (!grade) return missing
  const letter = grade === "塗黑" || grade === "Ω" ? "SSS" : grade
  return `${letter} 級`
}
