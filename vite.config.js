import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { listDriveMedia } from './api/driveFolder.js'

function driveFolderDev() {
  return {
    name: "drive-folder-dev",
    configureServer(server) {
      server.middlewares.use("/api/drive-folder", async (request, response) => {
        const id = new URL(request.url || "/", "http://local").searchParams.get("id")
        try {
          const items = await listDriveMedia(id)
          response.setHeader("Content-Type", "application/json")
          response.end(JSON.stringify({ items }))
        } catch (error) {
          response.statusCode = 400
          response.setHeader("Content-Type", "application/json")
          response.end(JSON.stringify({ error: error.message || "無法讀取資料夾" }))
        }
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), driveFolderDev()],
})
