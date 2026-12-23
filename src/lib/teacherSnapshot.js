const cents = value => {
  const number = Number(value)
  if (value == null || value === '' || !Number.isFinite(number) || number < 0 ||
      Math.abs(number * 100 - Math.round(number * 100)) > 1e-6) {
    throw new Error('Importo Nova non valido.')
  }
  return Math.round(number * 100)
}

export function checkedSnapshot(data, month) {
  if (data?.status !== 'synced') return null
  if (data.mese !== month || !Array.isArray(data.breakdown) ||
      !Number.isFinite(Date.parse(data.synced_at)) ||
      cents(data.totale) !== data.breakdown.reduce((sum, item) => sum + cents(item.compenso), 0)) {
    throw new Error('Riepilogo Nova incoerente. Aggiorna i compensi.')
  }
  return data
}

export function syncLabel(snapshot) {
  if (!snapshot) return 'In attesa del riepilogo Nova'
  return 'Nova · ' + new Date(snapshot.synced_at).toLocaleString('it-IT', {
    timeZone: 'Europe/Rome', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'
  })
}

export function romeMonth() {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' }).slice(0, 7)
}
