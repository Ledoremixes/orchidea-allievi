import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { createPortal } from "react-dom";
import { supabase } from "../lib/supabaseClient.js";
import { loadUpcomingEvents, formatEventDate } from "../lib/events.js";
import { formatDate, formatTime } from "../lib/format.js";
import { getCurrentPushSubscription, subscribeToPush, unsubscribeFromPush, pushOptedOut } from "../lib/pushNotifications.js";

const DAY_ORDER = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];
const SWIPE_DELETE_WIDTH = 88;

function daysBetween(a, b) {
  const one = new Date(a);
  const two = new Date(b);
  one.setHours(0, 0, 0, 0);
  two.setHours(0, 0, 0, 0);
  return Math.round((two - one) / 86400000);
}

function categoryIcon(category) {
  if (category === "course") return "◷";
  if (category === "event") return "✦";
  if (category === "payment") return "€";
  if (category === "video") return "▶";
  if (category === "important") return "!";
  return "•";
}

function buildAutomaticNotifications({ courses, payments, videos, events }) {
  const now = new Date();
  const weekday = DAY_ORDER[now.getDay()];
  const items = [];

  courses.forEach((row) => {
    const course = row.corsi || {};
    if (String(course.giorno_settimana || "").toLowerCase() !== weekday) return;
    items.push({
      key: `course-today:${row.id}:${now.toISOString().slice(0, 10)}`,
      title: `Oggi hai ${course.nome || "lezione"}`,
      body: `${course.livello ? `${course.livello} · ` : ""}${formatTime(course.ora_inizio)}${course.sala ? ` · ${course.sala}` : ""}`,
      category: "course",
      link: "/corsi",
      createdAt: now.toISOString(),
      automatic: true,
    });
  });

  payments.filter((payment) => !["pagato", "annullato"].includes(payment.stato)).slice(0, 3).forEach((payment) => {
    const due = payment.scadenza || payment.periodo_inizio;
    const delta = due ? daysBetween(now, due) : null;
    if (delta !== null && delta > 7) return;
    items.push({
      key: `payment:${payment.id}:${payment.updated_at || payment.created_at || "open"}`,
      title: delta !== null && delta < 0 ? "Hai una quota scaduta" : "Quota da controllare",
      body: `${payment.descrizione || "Quota Orchidea"}${due ? ` · ${formatDate(due)}` : ""}`,
      category: "payment",
      link: "/pagamenti",
      createdAt: payment.updated_at || payment.created_at || now.toISOString(),
      automatic: true,
    });
  });

  videos.forEach((video) => {
    const age = daysBetween(video.created_at, now);
    if (age < 0 || age > 7) return;
    items.push({
      key: `video:${video.id}`,
      title: "Nuovo ripasso disponibile",
      body: `${video.titolo}${video.corsi?.nome ? ` · ${video.corsi.nome}` : ""}`,
      category: "video",
      link: "/video",
      createdAt: video.created_at,
      automatic: true,
    });
  });

  events.slice(0, 4).forEach((event) => {
    const delta = daysBetween(now, event.date);
    if (delta < 0 || delta > 3) return;
    items.push({
      key: `event-soon:${event.id}`,
      title: delta === 0 ? "Stasera a Orchidea" : "Serata in arrivo",
      body: `${event.title} · ${formatEventDate(event.date)}`,
      category: "event",
      link: "/eventi",
      createdAt: event.date,
      automatic: true,
    });
  });

  return items;
}

function SwipeNotificationRow({ item, unread, onRead, onDismiss, onClose }) {
  const [offset, setOffset] = useState(0);
  const startXRef = useRef(null);
  const startYRef = useRef(null);
  const offsetStartRef = useRef(0);
  const draggedRef = useRef(false);

  function beginSwipe(clientX, clientY) {
    startXRef.current = clientX;
    startYRef.current = clientY;
    offsetStartRef.current = offset;
    draggedRef.current = false;
  }

  function moveSwipe(clientX, clientY) {
    if (startXRef.current === null) return;
    const dx = clientX - startXRef.current;
    const dy = clientY - startYRef.current;

    // Se il gesto e chiaramente verticale, lasciamo lo scroll della lista al browser.
    if (!draggedRef.current && Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) {
      startXRef.current = null;
      startYRef.current = null;
      return;
    }

    if (Math.abs(dx) > 6) draggedRef.current = true;
    const next = Math.max(-SWIPE_DELETE_WIDTH, Math.min(0, offsetStartRef.current + dx));
    setOffset(next);
  }

  function endSwipe() {
    if (startXRef.current === null) return;
    setOffset((current) => current <= -42 ? -SWIPE_DELETE_WIDTH : 0);
    startXRef.current = null;
    startYRef.current = null;
  }

  // Mouse/pen: utile anche da desktop. Sui dispositivi touch usiamo invece
  // gli handler touch espliciti qui sotto: sono piu affidabili nelle PWA iOS.
  function handlePointerDown(event) {
    if (event.pointerType !== "mouse" && event.pointerType !== "pen") return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    beginSwipe(event.clientX, event.clientY);
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* noop */ }
  }

  function handlePointerMove(event) {
    if (event.pointerType !== "mouse" && event.pointerType !== "pen") return;
    moveSwipe(event.clientX, event.clientY);
  }

  function handlePointerUp(event) {
    if (event?.pointerType && event.pointerType !== "mouse" && event.pointerType !== "pen") return;
    endSwipe();
  }

  function handleTouchStart(event) {
    const touch = event.touches?.[0];
    if (!touch) return;
    beginSwipe(touch.clientX, touch.clientY);
  }

  function handleTouchMove(event) {
    const touch = event.touches?.[0];
    if (!touch) return;
    moveSwipe(touch.clientX, touch.clientY);
  }

  function handleTouchEnd() {
    endSwipe();
  }

  function handleRowClick(event) {
    if (draggedRef.current || offset < 0) {
      event.preventDefault();
      event.stopPropagation();
      draggedRef.current = false;
      setOffset(0);
      return;
    }
    onRead(item.key);
    if (item.link) onClose?.();
  }

  const content = (
    <>
      <span className={`notification-symbol is-${item.category}`}>{categoryIcon(item.category)}</span>
      <div><strong>{item.title}</strong><p>{item.body}</p></div>
      {unread && <i className="notification-unread-dot" />}
    </>
  );

  const interactiveProps = {
    className: `notification-row ${unread ? "is-unread" : ""}`,
    style: { transform: `translate3d(${offset}px,0,0)` },
    onPointerDown: handlePointerDown,
    onPointerMove: handlePointerMove,
    onPointerUp: handlePointerUp,
    onPointerCancel: handlePointerUp,
    onTouchStart: handleTouchStart,
    onTouchMove: handleTouchMove,
    onTouchEnd: handleTouchEnd,
    onTouchCancel: handleTouchEnd,
    onClick: handleRowClick,
  };

  return (
    <div className={`notification-swipe-shell ${offset < 0 ? "is-open" : ""}`}>
      <button
        type="button"
        className="notification-swipe-delete"
        onClick={(event) => {
          event.stopPropagation();
          onDismiss(item.key);
        }}
        aria-label={`Elimina notifica: ${item.title}`}
      >
        <span aria-hidden="true">×</span>
        <small>Elimina</small>
      </button>
      {item.link ? (
        <Link to={item.link} {...interactiveProps}>{content}</Link>
      ) : (
        <button type="button" {...interactiveProps}>{content}</button>
      )}
    </div>
  );
}

export default function NotificationCenter({ student, teacher, open, onClose, onUnreadChange, showSetup = false }) {
  const [items, setItems] = useState([]);
  const [readKeys, setReadKeys] = useState(new Set());
  const [loading, setLoading] = useState(false);
  const [pushState, setPushState] = useState({ loading: true, supported: true, subscription: null, permission: "default", requiresInstall: false, vapidConfigured: true, synced: false, syncError: "" });
  const [pushMessage, setPushMessage] = useState("");
  const [pushTesting, setPushTesting] = useState(false);
  const [pushBusy,setPushBusy]=useState(false);
  const [setupDismissed,setSetupDismissed]=useState(false);
  const pushBusyRef=useRef(false);
  const notificationFlight=useRef(false);
  const pushRefreshAt=useRef(0);
  const pushRefreshBusy=useRef(false);
  const [deleteMessage, setDeleteMessage] = useState("");
  const teacherAccountId = teacher?.account_id || null;
  const isTeacherExperience = Boolean(teacherAccountId);
  // STEP 40: se la persona è sia tesserata sia insegnante registriamo ENTRAMBI
  // i riferimenti sullo stesso endpoint. Così le push personali funzionano anche
  // quando l'app sta mostrando l'esperienza docente.
  const pushOwner = (student?.id || teacherAccountId)
    ? { studentId: student?.id || null, teacherAccountId: teacherAccountId || null }
    : null;

  const ownerFilter = useMemo(() => teacherAccountId
    ? { column: "teacher_account_id", value: teacherAccountId }
    : student?.id
      ? { column: "tesseramento_id", value: student.id }
      : null, [student?.id, teacherAccountId]);

  const loadNotifications = useCallback(async () => {
    if ((!student?.id && !teacherAccountId) || notificationFlight.current) return;
    notificationFlight.current=true;
    try {
    setLoading(true);
    setDeleteMessage("");

    const [adminResult, eventsResult, socialResult] = await Promise.all([
      // La RPC filtra lato database le notifiche pertinenti alla persona loggata.
      // In particolare una notifica Community Like non può mai finire ad altri utenti.
      supabase.rpc("get_my_app_notifications", { p_limit: 40 }),
      loadUpcomingEvents({ limit: 8 }),
      supabase.rpc('orchidea_social_action',{p_action:'notifications',p_data:{}}),
    ]);

    if (adminResult.error || eventsResult.error || socialResult.error) throw adminResult.error || eventsResult.error || socialResult.error;
    let readsQuery = supabase.from("app_notification_reads").select("notification_key");
    readsQuery = teacherAccountId
      ? readsQuery.eq("teacher_account_id", teacherAccountId)
      : readsQuery.eq("tesseramento_id", student.id);

    let dismissalsQuery = supabase.from("app_notification_dismissals").select("notification_key");
    dismissalsQuery = teacherAccountId
      ? dismissalsQuery.eq("teacher_account_id", teacherAccountId)
      : dismissalsQuery.eq("tesseramento_id", student.id);

    const [readsResult, dismissalsResult] = await Promise.all([readsQuery, dismissalsQuery]);

    if (readsResult.error || dismissalsResult.error) throw readsResult.error || dismissalsResult.error;
    let courses = [];
    let payments = [];
    let videos = [];

    if (teacherAccountId && teacher?.profile_id) {
      const courseResult = await supabase
        .from("app_teacher_profile_courses")
        .select("id, corso_id, corsi(id, nome, livello, giorno_settimana, ora_inizio, sala)")
        .eq("profile_id", teacher.profile_id);
      courses = (courseResult.data || []).map((row) => ({ ...row, rinnovo_attivo: true }));
      const courseIds = courses.map((row) => row.corso_id).filter(Boolean);
      if (courseIds.length) {
        const videoResult = await supabase
          .from("video_corsi")
          .select("id, titolo, created_at, corso_id, corsi(nome)")
          .eq("pubblicato", true)
          .in("corso_id", courseIds)
          .order("created_at", { ascending: false })
          .limit(20);
        videos = videoResult.data || [];
      }
    } else if (student?.id) {
      const [coursesResult, paymentsResult, videosResult] = await Promise.all([
        supabase.from("iscrizioni_corsi").select("id, stato, rinnovo_attivo, corsi(id, nome, livello, giorno_settimana, ora_inizio, sala)").eq("tesseramento_id", student.id).eq("stato", "attivo"),
        supabase.from("pagamenti").select("id, descrizione, stato, scadenza, periodo_inizio, created_at, updated_at").eq("tesseramento_id", student.id).order("created_at", { ascending: false }).limit(20),
        supabase.from("video_corsi").select("id, titolo, created_at, corsi(nome)").order("created_at", { ascending: false }).limit(20),
      ]);
      courses = (coursesResult.data || []).filter((row) => row.rinnovo_attivo !== false);
      payments = paymentsResult.data || [];
      videos = videosResult.data || [];
    }

    const adminItems = [...(adminResult.data || []), ...(socialResult.data || [])].map((row) => ({
      key: `admin:${row.id}`,
      title: row.title,
      body: row.body,
      category: row.category,
      link: row.link || "",
      createdAt: row.starts_at || row.created_at,
      automatic: false,
    }));

    const automatic = buildAutomaticNotifications({
      courses,
      payments,
      videos,
      events: eventsResult.events || [],
    });

    const dismissedKeys = new Set((dismissalsResult.data || []).map((row) => row.notification_key));
    const merged = [...adminItems, ...automatic]
      .filter((item, index, array) => array.findIndex((entry) => entry.key === item.key) === index)
      .filter((item) => !dismissedKeys.has(item.key))
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

    setItems(merged);
    setReadKeys(new Set((readsResult.data || []).map((row) => row.notification_key)));
    } catch { /* Keep the last successfully loaded notification list. */ }
    finally { notificationFlight.current=false;setLoading(false); }
  }, [student?.id, teacherAccountId, teacher?.profile_id]);

  const refreshPushState = useCallback(async () => {
    if (!pushOwner || pushBusyRef.current || pushRefreshBusy.current) return;
    pushRefreshBusy.current=true;
    pushRefreshAt.current=Date.now();
    try {
      const state = await getCurrentPushSubscription(pushOwner);
      setPushState({ ...state, loading: false });
    } catch (error) {
      console.warn(error);
      setPushState((current) => ({ ...current, loading: false }));
    } finally {pushRefreshBusy.current=false;}
  }, [student?.id, teacherAccountId]);

  useEffect(()=>{
    // Defer background notifications and push sync so Home/auth can load first.
    const init=window.setTimeout(()=>{if(document.visibilityState==="visible")loadNotifications()},18000+Math.random()*18000);
    const push=window.setTimeout(()=>{if(document.visibilityState==="visible")refreshPushState()},30000+Math.random()*20000);
    const refresh=()=>{if(document.visibilityState==="visible"&&Date.now()-pushRefreshAt.current>1800000)refreshPushState()};
    document.addEventListener("visibilitychange",refresh);
    return()=>{clearTimeout(init);clearTimeout(push);document.removeEventListener("visibilitychange",refresh)};
  },[loadNotifications,refreshPushState]);
  useEffect(()=>{setSetupDismissed(false)},[student?.id,teacherAccountId]);
  useEffect(()=>{
    if(open){loadNotifications();refreshPushState();}
  },[open,loadNotifications,refreshPushState]);
  useEffect(()=>{
    const timer=window.setInterval(()=>{if(document.visibilityState==="visible")loadNotifications()},(open?45000:180000)+Math.random()*15000);
    return()=>window.clearInterval(timer);
  },[open,loadNotifications]);

  const unreadCount = useMemo(() => items.filter((item) => !readKeys.has(item.key)).length, [items, readKeys]);

  useEffect(() => {
    onUnreadChange?.(unreadCount);
  }, [onUnreadChange, unreadCount]);

  async function markRead(key) {
    if (readKeys.has(key) || (!student?.id && !teacherAccountId)) return;
    setReadKeys((current) => new Set(current).add(key));
    const payload = teacherAccountId
      ? { teacher_account_id: teacherAccountId, notification_key: key }
      : { tesseramento_id: student.id, notification_key: key };
    const conflict = teacherAccountId ? "teacher_account_id,notification_key" : "tesseramento_id,notification_key";
    await supabase.from("app_notification_reads").upsert(payload, { onConflict: conflict });
  }

  async function markAllRead() {
    const unread = items.filter((item) => !readKeys.has(item.key));
    if (!unread.length || (!student?.id && !teacherAccountId)) return;
    setReadKeys(new Set(items.map((item) => item.key)));
    const rows = unread.map((item) => teacherAccountId
      ? { teacher_account_id: teacherAccountId, notification_key: item.key }
      : { tesseramento_id: student.id, notification_key: item.key });
    const conflict = teacherAccountId ? "teacher_account_id,notification_key" : "tesseramento_id,notification_key";
    await supabase.from("app_notification_reads").upsert(rows, { onConflict: conflict });
  }

  async function persistDismissed(keys) {
    if (!keys.length || !ownerFilter) return;
    const rows = keys.map((key) => ({ [ownerFilter.column]: ownerFilter.value, notification_key: key }));
    const conflict = `${ownerFilter.column},notification_key`;
    const { error } = await supabase
      .from("app_notification_dismissals")
      .upsert(rows, { onConflict: conflict, ignoreDuplicates: true });
    if (error) throw error;
  }

  async function dismissNotification(key) {
    const previous = items;
    setItems((current) => current.filter((item) => item.key !== key));
    setDeleteMessage("");
    try {
      await persistDismissed([key]);
    } catch (error) {
      console.warn("dismiss notification:", error);
      setItems(previous);
      setDeleteMessage("Non sono riuscito a eliminare la notifica. Riprova.");
    }
  }

  async function dismissAllNotifications() {
    if (!items.length || !ownerFilter) return;
    const confirmed = window.confirm("Eliminare tutte le notifiche visualizzate? Le nuove notifiche continueranno ad arrivare normalmente.");
    if (!confirmed) return;

    const previous = items;
    const keys = items.map((item) => item.key);
    setItems([]);
    setDeleteMessage("");
    try {
      await persistDismissed(keys);
    } catch (error) {
      console.warn("dismiss all notifications:", error);
      setItems(previous);
      setDeleteMessage("Non sono riuscito a eliminare tutte le notifiche. Riprova.");
    }
  }

  async function enablePush() {
    if(pushBusyRef.current)return;
    pushBusyRef.current=true;setPushBusy(true);setPushMessage("");
    try {
      await subscribeToPush(pushOwner);
      setPushMessage("Notifiche push attivate su questo dispositivo.");
    } catch (error) {
      setPushMessage(error.message || "Non è stato possibile attivare le notifiche.");
    } finally {pushBusyRef.current=false;setPushBusy(false);await refreshPushState();}
  }

  async function disablePush() {
    if(pushBusyRef.current)return;
    pushBusyRef.current=true;setPushBusy(true);setPushMessage("");
    try {
      await unsubscribeFromPush(pushOwner);
      setPushMessage("Notifiche push disattivate su questo dispositivo.");
    } catch (error) {
      setPushMessage(error.message || "Non è stato possibile disattivare le notifiche.");
    } finally {pushBusyRef.current=false;setPushBusy(false);await refreshPushState();}
  }

  async function testPush() {
    if (!pushOwner || pushTesting) return;
    setPushTesting(true);
    setPushMessage("");
    try {
      // Prima risincronizza sempre il dispositivo: il test deve verificare il
      // percorso reale browser -> DB -> Edge Function -> Web Push.
      await subscribeToPush(pushOwner);
      const { data: notificationId, error: createError } = await supabase.rpc("create_my_push_test_notification");
      if (createError) throw createError;
      if (!notificationId) throw new Error("Non sono riuscito a creare la notifica di test.");

      const { data: result, error: invokeError } = await supabase.functions.invoke("send-push", {
        body: { notification_id: notificationId },
      });
      if (invokeError) throw invokeError;
      if (result?.ok === false) throw new Error(result.error || "La Edge Function ha rifiutato il test.");

      if (Number(result?.sent || 0) > 0) {
        setPushMessage(`Test riuscito: push inviata a ${result.sent} dispositivo${Number(result.sent) === 1 ? "" : "i"}. Ora puoi chiudere l'app: le prossime notifiche arriveranno comunque.`);
      } else if (result?.reason === "no_active_push_subscription") {
        setPushMessage("La Edge Function funziona, ma non trova questo telefono nel database. Premi Riattiva notifiche e riprova.");
      } else {
        const failure = result?.failures?.[0];
        setPushMessage(failure?.message
          ? `Edge Function raggiunta, ma il servizio push ha risposto con errore: ${failure.message}`
          : `Edge Function raggiunta ma nessuna push consegnata (${result?.reason || "nessun destinatario"}).`);
      }
      await refreshPushState();
    } catch (error) {
      console.warn("Push test:", error);
      setPushMessage(error?.message || "Test push non riuscito.");
      await refreshPushState();
    } finally {
      setPushTesting(false);
    }
  }

  const browserHasSubscription = Boolean(pushState.subscription && pushState.permission === "granted");
  const pushActive = Boolean(browserHasSubscription && pushState.synced);
  let pushDescription = "Ricevi avvisi di Orchidea anche quando l’app è chiusa.";
  if (!pushState.vapidConfigured) pushDescription = "Configurazione push da completare sul server.";
  else if (!pushState.supported) pushDescription = "Questo browser non supporta le notifiche push.";
  else if (pushState.requiresInstall) pushDescription = "Su iPhone installa prima Orchidea nella schermata Home, poi aprila dall’icona.";
  else if (pushActive) pushDescription = "Questo telefono è registrato nel database e può ricevere notifiche anche ad app chiusa.";
  else if (browserHasSubscription && pushState.syncError) pushDescription = `Il browser ha il permesso, ma il telefono non è sincronizzato con il tuo account: ${pushState.syncError}`;
  else if (pushState.permission === "denied") pushDescription = "Le notifiche sono bloccate nelle impostazioni del dispositivo/browser.";

  if(!open){
    const host=showSetup?document.getElementById("orchidea-push-setup"):null;
    if(!host||!pushOwner||pushState.loading||!pushState.vapidConfigured||pushActive||pushOptedOut(pushOwner)||setupDismissed||(!pushState.supported&&!pushState.requiresInstall))return null;
    return createPortal(<section className="orchidea-push-setup-card" aria-label="Notifiche sul telefono"><div className="orchidea-push-setup-head"><span className="push-status-icon" aria-hidden="true">♢</span><div><strong>Non perdere gli avvisi Orchidea</strong><p>Ricevi promemoria delle quote, aggiornamenti dei corsi e comunicazioni anche ad app chiusa.</p></div><button type="button" className="orchidea-push-dismiss" onClick={()=>setSetupDismissed(true)} aria-label="Non ora">×</button></div>{pushState.requiresInstall?<p>Aggiungi Orchidea alla schermata Home di iPhone, poi aprila dall’icona per consentire le notifiche.</p>:pushState.permission==="denied"?<p>Consenti le notifiche nelle impostazioni del dispositivo o del browser.</p>:<button type="button" className="primary-btn slim" disabled={pushBusy} onClick={enablePush}>{pushBusy?"Attivazione…":"Consenti notifiche"}</button>}{pushMessage&&<p role="status">{pushMessage}</p>}</section>,host);
  }

  return (
    <div className="notification-drawer-backdrop" onMouseDown={onClose}>
      <aside className="notification-drawer" onMouseDown={(event) => event.stopPropagation()} aria-label="Notifiche Orchidea">
        <div className="notification-drawer-head">
          <div><span>Per te</span><h3>Notifiche</h3></div>
          <button type="button" className="notification-close" onClick={onClose}>×</button>
        </div>

        <div className="push-status-card">
          <span className="push-status-icon" aria-hidden="true">♢</span>
          <div className="push-status-copy">
            <strong>{pushActive ? "Notifiche push attive" : "Notifiche sul telefono"}</strong>
            <span>{pushDescription}</span>
          </div>
          <div className="push-status-actions">
            {!pushState.loading && pushState.supported && pushState.vapidConfigured && !pushState.requiresInstall && pushState.permission !== "denied" && (
              <button type="button" className={`push-status-action ${pushActive ? "is-off" : ""}`} disabled={pushBusy||pushTesting} onClick={pushActive ? disablePush : enablePush}>
                {pushActive ? "Disattiva" : browserHasSubscription ? "Riattiva" : "Attiva"}
              </button>
            )}
            {pushActive && (
              <button type="button" className="push-status-action push-test-action" onClick={testPush} disabled={pushTesting}>
                {pushTesting ? "Test…" : "Prova push"}
              </button>
            )}
          </div>
          {pushMessage && <p className="push-status-message">{pushMessage}</p>}
        </div>

        <div className="notification-tools">
          <button type="button" onClick={markAllRead} disabled={!unreadCount}>Segna tutte come lette</button>
          <button type="button" className="notification-delete-all" onClick={dismissAllNotifications} disabled={!items.length}>Elimina tutte</button>
          {pushActive && <span>Push telefono attive ✓</span>}
        </div>

        <div className="notification-swipe-hint" aria-hidden="true">← Scorri una notifica verso sinistra per eliminarla</div>
        {deleteMessage && <div className="notification-delete-message">{deleteMessage}</div>}

        <div className="notification-list">
          {loading ? <div className="notification-empty">Carico notifiche…</div> : items.length === 0 ? <div className="notification-empty">Nessuna novità al momento.</div> : items.map((item) => (
            <SwipeNotificationRow
              key={item.key}
              item={item}
              unread={!readKeys.has(item.key)}
              onRead={markRead}
              onDismiss={dismissNotification}
              onClose={onClose}
            />
          ))}
        </div>
      </aside>
    </div>
  );
}
