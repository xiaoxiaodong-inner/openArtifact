/** Formats a byte count into a compact human-readable size (`0 B`, `420 KB`, `12.4 MB`, `1.8 GB`). */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${Math.round(bytes)} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb >= 100 ? Math.round(kb) : Math.round(kb * 10) / 10} KB`
  const mb = kb / 1024
  if (mb < 1024) return `${mb >= 100 ? Math.round(mb) : Math.round(mb * 10) / 10} MB`
  const gb = mb / 1024
  return `${Math.round(gb * 100) / 100} GB`
}
