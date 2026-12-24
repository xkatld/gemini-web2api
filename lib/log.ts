import { mkdirSync, appendFileSync } from "node:fs"
import { join } from "node:path"
import type { Logger } from "./types.ts"

export function create_logger(log_dir: string): Logger {
  mkdirSync(log_dir, { recursive: true })
  const file = join(log_dir, "gemini-web2api.log")
  const write = (level: string, message: string) => {
    const line = `${new Date().toISOString()} ${level} ${message}\n`
    try {
      appendFileSync(file, line)
    } catch {}
    if (level === "error" || level === "warn") process.stderr.write(line)
  }
  return {
    info: (m) => write("info", String(m)),
    warn: (m) => write("warn", String(m)),
    error: (m) => write("error", String(m)),
  }
}