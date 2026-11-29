import { listDriveMedia } from "./driveFolder.js"

export default async function handler(request, response) {
  if (request.method !== "GET") {
    response.status(405).json({ error: "方法不允許" })
    return
  }
  try {
    const items = await listDriveMedia(request.query?.id)
    response.status(200).json({ items })
  } catch (error) {
    response.status(400).json({ error: error.message || "無法讀取資料夾" })
  }
}
