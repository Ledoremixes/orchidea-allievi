import { useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabaseClient.js";
import { formatDate, formatTime } from "../../lib/format.js";
import "./AdminVideoAccess.css";

const PAGE_SIZE = 30;

function normalize(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function nameFor(row) {
  const student = row.tesseramenti || {};
  return [student.nome, student.cognome].filter(Boolean).join(" ").trim() || "Allievo senza nome";
}

function courseFor(row) {
  const course = row.corsi || {};
  return [course.nome || "Corso", course.livello].filter(Boolean).join(" · ");
}

function initialsFor(row) {
  const student = row.tesseramenti || {};
  return [student.nome?.[0], student.cognome?.[0]]
    .filter(Boolean).join("").toUpperCase() || "O";
}

function canViewVideosInNova(row) {
  return row.stato === "attivo" && row.rinnovo_attivo !== false;
}

function statusFor(row, suspended) {
  if (!canViewVideosInNova(row)) {
    if (row.stato === "terminato") return "Corso terminato in Nova";
    return "Iscrizione non attiva in Nova";
  }
  return suspended ? "Video sospesi" : "Video abilitati";
}

export default function AdminVideoAccess({ enrollments = [], onRefresh }) {
  const [blockedIds, setBlockedIds] = useState(new Set());
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState("");
  const [actionError, setActionError] = useState("");
  const [success, setSuccess] = useState("");
  const [busyId, setBusyId] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  useEffect(() => {
    let alive = true;
    async function load() {
      const { data, error } = await supabase
        .from("app_video_access_suspensions")
        .select("enrollment_id");
      if (!alive) return;
      if (error) {
        setFetchError(error.message);
      } else {
        setFetchError("");
        setBlockedIds(new Set((data || []).map((item) => item.enrollment_id)));
      }
      setLoading(false);
    }
    void load();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [query, statusFilter]);

  const filtered = useMemo(() => {
    const search = normalize(query);
    return enrollments.filter((row) => {
      const blocked = blockedIds.has(row.id);
      const activeInNova = canViewVideosInNova(row);

      if (statusFilter === "enabled" && (!activeInNova || blocked)) return false;
      if (statusFilter === "suspended" && !blocked) return false;
      if (statusFilter === "nova" && activeInNova) return false;

      if (!search) return true;
      const student = row.tesseramenti || {};
      const course = row.corsi || {};
      const full = nameFor(row);
      const searchable = normalize([
        full,
        student.cognome,
        student.nome,
        student.email,
        student.cf,
        student.numero_tessera,
        course.nome,
        course.livello,
      ].join(" "));
      return searchable.includes(search);
    }).sort((a, b) => nameFor(a).localeCompare(nameFor(b), "it", { sensitivity: "base" }) ||
      courseFor(a).localeCompare(courseFor(b), "it", { sensitivity: "base" }));
  }, [enrollments, query, statusFilter, blockedIds]);

  const enabledCount = enrollments.filter((row) =>
    canViewVideosInNova(row) && !blockedIds.has(row.id)).length;
  const suspendedCount = enrollments.filter((row) => blockedIds.has(row.id)).length;
  const inactiveNovaCount = enrollments.filter((row) => !canViewVideosInNova(row)).length;

  async function toggleVideoAccess(row) {
    if (!row?.id || busyId || loading || fetchError || !canViewVideosInNova(row)) return;
    const currentlyBlocked = blockedIds.has(row.id);
    setBusyId(row.id);
    setActionError("");
    setSuccess("");

    try {
      if (currentlyBlocked) {
        const { data, error } = await supabase
          .from("app_video_access_suspensions")
          .delete()
          .eq("enrollment_id", row.id)
          .select("enrollment_id");
        if (error) throw error;
        if (!data || !data.some((item) => item.enrollment_id === row.id)) {
          throw new Error("Impossibile riattivare i video. Verifica i permessi amministratore.");
        }
      } else {
        const { data, error } = await supabase
          .from("app_video_access_suspensions")
          .insert({ enrollment_id: row.id })
          .select("enrollment_id")
          .single();
        if (error) throw error;
        if (data?.enrollment_id !== row.id) {
          throw new Error("Impossibile sospendere i video. Verifica i permessi amministratore.");
        }
      }
      setBlockedIds((old) => {
        const next = new Set(old);
        if (currentlyBlocked) next.delete(row.id);
        else next.add(row.id);
        return next;
      });
      setSuccess(currentlyBlocked
        ? "Video riattivati per " + nameFor(row) + " · " + courseFor(row) + "."
        : "Video sospesi per " + nameFor(row) + " · " + courseFor(row) + ". Le iscrizioni e le quote in Nova non sono state modificate.");
    } catch (error) {
      setActionError(error?.message || "Impossibile modificare l'accesso ai video.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <div className="admin-video-access">
      <section className="content-card admin-card video-access-intro">
        <div className="video-access-intro-copy">
          <span className="video-access-kicker"><span aria-hidden="true">✦</span> GESTIONE CONTENUTI</span>
          <h3>Accesso ai video</h3>
          <p>Gestisci in pochi tocchi i video riservati agli allievi. Sospendi l'accesso a un singolo corso e riattivalo quando la quota sarà regolarizzata.</p>
          <div className="video-access-nova-note"><span aria-hidden="true">↗</span> Le iscrizioni e i pagamenti rimangono gestiti esclusivamente su Nova.</div>
        </div>
        <div className="video-access-summary" aria-label="Riepilogo degli accessi">
          <div className="video-access-stat is-enabled">
            <span className="video-access-stat-icon" aria-hidden="true">✓</span>
            <strong>{enabledCount}</strong>
            <span>Video abilitati</span>
          </div>
          <div className="video-access-stat is-suspended">
            <span className="video-access-stat-icon" aria-hidden="true">⊘</span>
            <strong>{suspendedCount}</strong>
            <span>Video sospesi</span>
          </div>
          <div className="video-access-stat is-nova">
            <span className="video-access-stat-icon" aria-hidden="true">◷</span>
            <strong>{inactiveNovaCount}</strong>
            <span>Non attivi in Nova</span>
          </div>
        </div>
      </section>

      <section className="content-card admin-card video-access-register">
        <div className="video-access-register-head">
          <div>
            <span className="eyebrow">Registro accessi</span>
            <h3>Cerca un allievo</h3>
            <p className="admin-help-text">Trova rapidamente un tesserato e gestisci l'accesso ai video dei suoi corsi.</p>
          </div>
          <button type="button" className="mini-btn video-access-sync-button" onClick={onRefresh}>
            <span aria-hidden="true">↻</span> Aggiorna elenco
          </button>
        </div>

        <div className="video-access-filters">
          <label htmlFor="admin-video-access-search">Ricerca rapida
            <span className="video-access-search-wrap">
              <span className="video-access-search-icon" aria-hidden="true">⌕</span>
              <input id="admin-video-access-search" type="search" autoComplete="off"
                value={query} onChange={(event) => setQuery(event.target.value)}
                placeholder="Nome, cognome, email o corso…" />
              {query && <button type="button" className="video-access-clear" aria-label="Cancella ricerca" onClick={() => setQuery("")}>×</button>}
            </span>
          </label>
          <label htmlFor="admin-video-access-status">Stato accesso
            <select id="admin-video-access-status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="all">Tutti gli accessi</option>
              <option value="enabled">Video abilitati</option>
              <option value="suspended">Video sospesi</option>
              <option value="nova">Non attivi in Nova</option>
            </select>
          </label>
        </div>

      {fetchError && <div className="alert error" role="alert">Non riesco a leggere le sospensioni: {fetchError}</div>}
        {actionError && <div className="alert error" role="alert">{actionError}</div>}
        {success && <div className="alert success" role="status">{success}</div>}
        <div className="video-access-results" aria-live="polite">
          <span>{loading ? "Caricamento in corso…" : filtered.length + (filtered.length === 1 ? " iscrizione trovata" : " iscrizioni trovate")}</span>
          {!loading && <small>{query ? "Risultati filtrati per la tua ricerca" : "Dati delle iscrizioni da Nova"}</small>}
        </div>

        {!loading && (
          <div className="compact-list video-access-rows">
            {filtered.slice(0, visibleCount).map((row) => {
              const blocked = blockedIds.has(row.id);
              const activeInNova = canViewVideosInNova(row);
              const disabled = Boolean(fetchError || busyId || !activeInNova);
              return (
                <article className={`video-access-row ${blocked ? "is-suspended" : activeInNova ? "is-enabled" : "is-nova-inactive"}`} key={row.id}>
                  <div className="video-access-row-identity">
                    <div className="video-access-avatar" aria-hidden="true">{initialsFor(row)}</div>
                    <div className="video-access-row-main">
                      <strong>{nameFor(row)}</strong>
                      <span className="video-access-course-label">{courseFor(row)}</span>
                      <small>{row.tesseramenti?.email || "Email non presente"}</small>
                      <small>{row.corsi?.giorno_settimana || "Giorno da definire"} {formatTime(row.corsi?.ora_inizio)} · Iscritto dal {formatDate(row.data_inizio || row.data_iscrizione || row.created_at)}</small>
                    </div>
                  </div>
                  <div className="video-access-row-actions">
                    <span className={`video-access-status ${blocked ? "is-suspended" : activeInNova ? "is-enabled" : "is-nova-inactive"}`}>
                      <span className="video-access-status-dot" aria-hidden="true" />
                      {statusFor(row, blocked)}
                    </span>
                    {activeInNova ? (
                      <button type="button" className={`video-access-action ${blocked ? "is-reactivate" : "is-suspend"}`}
                        disabled={disabled} onClick={() => toggleVideoAccess(row)}
                        aria-label={(blocked ? "Riattiva" : "Sospendi") + " i video per " + nameFor(row) + " nel corso " + courseFor(row)}>
                        {busyId === row.id ? "Salvataggio…" : blocked ? "✓ Riattiva" : "⊘ Sospendi"}
                      </button>
                    ) : (
                      <small className="video-access-nova-hint">Gestione da Nova</small>
                    )}
                  </div>
                </article>
              );
            })}
            {filtered.length === 0 && (
              <div className="video-access-empty">Nessun allievo trovato. Prova con un altro nome o modifica il filtro.</div>
            )}
          </div>
        )}

        {!loading && filtered.length > visibleCount && (
          <button type="button" className="mini-btn video-access-more"
            onClick={() => setVisibleCount((value) => value + PAGE_SIZE)}>
            Mostra altri {Math.min(PAGE_SIZE, filtered.length - visibleCount)} corsi
          </button>
        )}
      </section>
    </div>
  );
}
