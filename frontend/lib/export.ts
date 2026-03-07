/**
 * Triggers a client-side CSV file download.
 * @param filename  e.g. "invoices-2026-03-02.csv"
 * @param cols      Column header labels
 * @param rows      2-D array of cell values (nullish → empty string)
 */
export function downloadCSV(
  filename: string,
  cols: string[],
  rows: (string | number | null | undefined)[][],
) {
  const escape = (v: string | number | null | undefined) =>
    `"${String(v ?? '').replace(/"/g, '""')}"`

  const csv = [cols, ...rows]
    .map(row => row.map(escape).join(','))
    .join('\n')

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url  = URL.createObjectURL(blob)
  const a    = document.createElement('a')
  a.href     = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

/** Returns today as YYYY-MM-DD for use in filenames */
export function today() {
  return new Date().toISOString().slice(0, 10)
}
