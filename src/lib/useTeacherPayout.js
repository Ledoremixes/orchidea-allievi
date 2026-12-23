import { useEffect, useState } from 'react'
import { supabase } from './supabaseClient.js'
import { checkedSnapshot, romeMonth } from './teacherSnapshot.js'

// La home segue il mese corrente. Nel dettaglio si può scegliere un mese storico.
export function useTeacherPayout(selectedMonth, owner, withHistory = false) {
  const [result, setResult] = useState(null)
  const [revision, setRevision] = useState(0)
  const refresh = () => setRevision(n => n + 1)
  const month = selectedMonth || romeMonth()

  useEffect(() => {
    if (!owner) return
    let disposed = false
    let sequence = 0
    let controller
    async function read(background = false) {
      if (document.hidden || disposed) return
      if (background && controller) return
      const request = ++sequence
      controller?.abort()
      controller = new AbortController()
      const current = controller
      const timeout = setTimeout(() => current.abort(), 20000)
      const key = selectedMonth || romeMonth()
      if (!background) setResult(null)
      try {
        const [response, history] = await Promise.all([
          supabase.rpc('get_my_teacher_payout_snapshot', { p_month: key }).abortSignal(current.signal),
          withHistory ? supabase.rpc('get_my_teacher_payout_history', { p_months: 12 }).abortSignal(current.signal) : null,
        ])
        if (disposed || request !== sequence) return
        if (response.error) throw response.error
        const snapshot = checkedSnapshot(response.data, key)
        // Il riepilogo e lo storico possono essere letti ai due lati di un aggiornamento.
        const items = (history?.data || []).map(row => row.mese === key
          ? { ...row, sincronizzato: !!snapshot, totale: snapshot?.totale }
          : row)
        setResult({ owner, key, revision, snapshot, history: items, historyError: !!history?.error })
      } catch {
        if (!disposed && request === sequence) {
          setResult({ owner, key, revision, error: 'Impossibile verificare il riepilogo di Nova.' })
        }
      } finally {
        clearTimeout(timeout)
        if (request === sequence) controller = null
      }
    }
    const resume = () => { if (!document.hidden) void read() }
    const timer = window.setInterval(() => void read(true), 30000)
    document.addEventListener('visibilitychange', resume)
    for (const event of ['focus', 'pageshow', 'online']) window.addEventListener(event, resume)
    void read()
    return () => {
      disposed = true
      controller?.abort()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', resume)
      for (const event of ['focus', 'pageshow', 'online']) window.removeEventListener(event, resume)
    }
  }, [selectedMonth, owner, revision, withHistory])

  const ready = result && result.owner === owner && result.key === month && result.revision === revision
  return { ...(ready ? result : {}), loading: !ready, month, refresh }
}
