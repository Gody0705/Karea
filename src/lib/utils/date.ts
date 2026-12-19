export function formatMessageTime(dateString: string): string {
  try {
    const date = new Date(dateString)
    return date.toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return ''
  }
}

const isSameDay = (a: Date, b: Date) =>
  a.getDate() === b.getDate() && a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()

/**
 * Date courte d'une liste (messages, visiteurs), dans la langue de la personne :
 * l'heure aujourd'hui, « Hier », le jour de la semaine, puis jour/mois.
 */
export function formatListDate(dateString: string | null | undefined, locale: string, yesterdayLabel: string): string {
  if (!dateString) return ''
  const date = new Date(dateString)
  if (Number.isNaN(date.getTime())) return ''

  try {
    const now = new Date()
    if (isSameDay(date, now)) {
      return date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
    }

    const yesterday = new Date(now)
    yesterday.setDate(now.getDate() - 1)
    if (isSameDay(date, yesterday)) return yesterdayLabel

    const diffDays = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24))
    if (diffDays < 7) return date.toLocaleDateString(locale, { weekday: 'short' })

    return date.toLocaleDateString(locale, { day: '2-digit', month: '2-digit' })
  } catch {
    return ''
  }
}
