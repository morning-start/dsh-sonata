export const records = [ { id: 'r1', reviewed: false } ]

export function markReviewed(id) {
  const record = records.find((row) => row.id === id)
  if (!record) throw new Error('not found')
  record.reviewed = true
  return record
}

export function exportRows() {
  return records.map((row) => ({ id: row.id }))
}
