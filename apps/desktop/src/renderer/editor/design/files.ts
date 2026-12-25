export function saveFile(name: string, content: string): void {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([content], { type: 'application/json' }))
  link.download = `${name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'design'}.json`
  link.click()
  URL.revokeObjectURL(link.href)
}
