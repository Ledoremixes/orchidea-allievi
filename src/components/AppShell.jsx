import { useEffect, useMemo, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate, useOutletContext } from "react-router-dom";
import { supabase } from "../lib/supabaseClient.js";
import "../styles/communitySocial.css";
import NotificationCenter from "./NotificationCenter.jsx";
import useDirectUnread from "../lib/useDirectUnread.js";
import {DirectBadge} from "./DirectIcon.jsx";
import QuickQrModal from "./QuickQrModal.jsx";
import ClubMode from "./ClubMode.jsx";
import InstallAppBanner from "./InstallAppBanner.jsx";
import StartupAdvertisement from "./StartupAdvertisement.jsx";
import { createProfilePhotoSignedUrl } from "../lib/profilePhoto.js";
import { heartbeatAppPresence, setAppPresenceOffline } from "../lib/appPresence.js";
import { jitter, retryDelay, timedQuery } from "../lib/resilience.js";

const studentNavItems = [
  { to: "/", label: "Home", icon: "home", end: true },
  { to: "/tessera", label: "Tessera", icon: "card" },
  { to: "/presenze", label: "Presenze", icon: "attendance" },
  { to: "/corsi", label: "Corsi", icon: "courses" },
  { to: "/pagamenti", label: "Quote", icon: "euro" },
  { to: "/video", label: "Video", icon: "play" },
  { to: "/eventi", label: "Eventi", icon: "events" },
];

const teacherNavItems = [
  { to: "/", label: "Home", icon: "home", end: true },
  { to: "/corsi", label: "Corsi", icon: "courses" },
  { to: "/insegnante", label: "Compensi", icon: "wallet" },
  { to: "/video", label: "Video", icon: "play" },
  { to: "/eventi", label: "Eventi", icon: "events" },
];
const adminNavItem = { to: "/admin", label: "Admin", icon: "admin" };

function NavIcon({ name }) {
  const common = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.9",
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": "true",
  };

  switch (name) {
    case "home":
      return (
        <svg {...common}>
          <path d="M3 11.5 12 4l9 7.5" />
          <path d="M5.5 10.5V20h4.8v-5.4h3.4V20h4.8v-9.5" />
        </svg>
      );
    case "card":
      return (
        <svg {...common}>
          <rect x="3.5" y="5.5" width="17" height="13" rx="2.3" />
          <path d="M3.5 9h17" />
          <path d="M7 14h4" />
          <path d="M15 14h2" />
        </svg>
      );
    case "courses":
      return (
        <svg {...common}>
          <path d="M4 7.5 12 4l8 3.5-8 3.5-8-3.5Z" />
          <path d="M7 10v4.2c0 1.35 2.25 2.8 5 2.8s5-1.45 5-2.8V10" />
          <path d="M20 8.2v5.3" />
        </svg>
      );
    case "euro":
      return (
        <svg {...common}>
          <path d="M17.5 6.2A6.6 6.6 0 0 0 12.4 4C8.9 4 6.2 6.7 6.2 12s2.7 8 6.2 8a6.6 6.6 0 0 0 5.1-2.2" />
          <path d="M4 10h10.3" />
          <path d="M4 14h9.3" />
        </svg>
      );
    case "play":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="m10 8.7 5.2 3.3-5.2 3.3V8.7Z" />
        </svg>
      );
    case "agenda": return <svg {...common} width="22" height="22"><rect x="3.5" y="5.5" width="17" height="15" rx="2.5"/><path d="M7.5 3.5v4m9-4v4M3.5 10h17"/><path d="M8 14h.1m3.9 0h.1m3.9 0h.1M8 17.5h.1m3.9 0h.1" strokeWidth="2.6"/></svg>;
    case "membership": return <svg {...common} width="22" height="22"><rect x="2.8" y="5" width="18.4" height="14" rx="2.8"/><circle cx="8.3" cy="10" r="2"/><path d="M4.9 15.9c.4-2 1.5-3 3.4-3s3 1 3.4 3M14 9.5h4.2M14 13h4.2M14 16h2.5"/></svg>;
    case "bell": return <svg {...common} width="22" height="22"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></svg>;
    case "sun": return <svg {...common}><circle cx="12" cy="12" r="4.3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.2 2.2m9.8 9.8 2.2 2.2M19.1 4.9l-2.2 2.2m-9.8 9.8-2.2 2.2"/></svg>;
    case "attendance": return <svg {...common}><rect x="5" y="5" width="14" height="16" rx="2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="m8.5 13 2.5 2.5 4.5-5"/></svg>;
    case "events":
      return (
        <svg {...common}>
          <path d="M5 5.5h14v13H5z" />
          <path d="M8 3.8v3.4M16 3.8v3.4M5 9h14" />
          <path d="m9.2 13.1 1.7 1.7 3.8-4" />
        </svg>
      );
    case "wallet":
      return (
        <svg {...common}>
          <rect x="3.5" y="6" width="17" height="13" rx="2.5" />
          <path d="M16 10h4.5v5H16a2.5 2.5 0 0 1 0-5Z" />
          <path d="M6.5 6V4.8h9V6" />
          <circle cx="17.3" cy="12.5" r=".65" fill="currentColor" stroke="none" />
        </svg>
      );
    case "admin":
      return (
        <svg {...common}>
          <g transform="translate(2 2) scale(0.83)">
            <circle cx="12" cy="12" r="3.15" />
            <path d="M19.4 15a1.7 1.7 0 0 0 .35 1.86l.05.05a2.05 2.05 0 0 1-2.9 2.9l-.05-.05A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 .36 1.7 1.7 0 0 0-.7 1.38V21a2.05 2.05 0 0 1-4.1 0v-.08a1.7 1.7 0 0 0-.7-1.38 1.7 1.7 0 0 0-1-.36 1.7 1.7 0 0 0-1.86.35l-.05.05a2.05 2.05 0 0 1-2.9-2.9l.05-.05A1.7 1.7 0 0 0 3.1 15a1.7 1.7 0 0 0-.36-1A1.7 1.7 0 0 0 1.36 13H1.3a2.05 2.05 0 0 1 0-4.1h.08A1.7 1.7 0 0 0 2.76 8.2a1.7 1.7 0 0 0 .36-1 1.7 1.7 0 0 0-.35-1.86l-.05-.05a2.05 2.05 0 0 1 2.9-2.9l.05.05A1.7 1.7 0 0 0 7.5 2.8a1.7 1.7 0 0 0 1-.36A1.7 1.7 0 0 0 9.2 1.06V1a2.05 2.05 0 0 1 4.1 0v.08a1.7 1.7 0 0 0 .7 1.38 1.7 1.7 0 0 0 1 .36 1.7 1.7 0 0 0 1.86-.35l.05-.05a2.05 2.05 0 0 1 2.9 2.9l-.05.05A1.7 1.7 0 0 0 19.4 7.2a1.7 1.7 0 0 0 .36 1 1.7 1.7 0 0 0 1.38.7H21a2.05 2.05 0 0 1 0 4.1h-.08a1.7 1.7 0 0 0-1.38.7 1.7 1.7 0 0 0-.14 1.3Z" />
          </g>
        </svg>
      );
    case "menu": return <svg {...common}><path d="M4 6h16M4 12h16M4 18h16"/></svg>;
    case "community":
      return (
        <svg {...common}>
          <circle cx="8" cy="8.5" r="2.5" />
          <circle cx="16" cy="8.5" r="2.5" />
          <path d="M3.8 19c.35-3.1 1.95-5 4.2-5s3.85 1.9 4.2 5" />
          <path d="M11.8 19c.35-3.1 1.95-5 4.2-5s3.85 1.9 4.2 5" />
        </svg>
      );
    case "documents": return <svg {...common}><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>;
    case "profile":
      return (
        <svg {...common}>
          <circle cx="12" cy="8.2" r="3.2" />
          <path d="M5.2 20c.7-4 3-6 6.8-6s6.1 2 6.8 6" />
        </svg>
      );
    case "logout":
      return (
        <svg {...common}>
          <path d="M10 17.5H6.8A2.8 2.8 0 0 1 4 14.7V9.3a2.8 2.8 0 0 1 2.8-2.8H10" />
          <path d="M14 8l4 4-4 4" />
          <path d="M8.5 12H18" />
        </svg>
      );
    default:
      return null;
  }
}

export default function AppShell() {
  const navigate = useNavigate();
  const location = useLocation();
  const { session } = useOutletContext() || {};
  const authUserId = session?.user?.id;
  const isAdminPath = location.pathname.startsWith("/admin");
  const isTeacherPath = location.pathname.startsWith("/insegnante");
  const [moreOpen,setMoreOpen]=useState(false);
  useEffect(()=>setMoreOpen(false),[location.pathname]);
  useEffect(()=>{if(!moreOpen)return;const close=e=>{if(e.key==="Escape")setMoreOpen(false)};document.addEventListener("keydown",close);return()=>document.removeEventListener("keydown",close)},[moreOpen]);
  const [sessionUser, setSessionUser] = useState(null);
  const [student, setStudent] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [slwAccess, setSlwAccess] = useState(null);
  const [teacher, setTeacher] = useState(null);
  const [loading, setLoading] = useState(true);
  const [studentError, setStudentError] = useState("");
  const [contextAttempt, setContextAttempt] = useState(0);
  const [contextOwner, setContextOwner] = useState(null);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [quickQrOpen, setQuickQrOpen] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const unreadDirect=useDirectUnread(sessionUser?.id,Boolean(student||teacher)&&!loading&&contextOwner===authUserId);
  const [profilePhotoUrl, setProfilePhotoUrl] = useState("");
  const presencePathRef = useRef(location.pathname);

  useEffect(() => {
    if (!authUserId) return;
    let mounted = true, timer, failures = 0;
    setLoading(true);
    setStudentError("");
    setStudent(null);
    setTeacher(null);
    setIsAdmin(false);
    setSlwAccess(null);
    setSessionUser(session.user);
    async function loadContext() {
      try {
        const { data, error } = await timedQuery(supabase.rpc("orchidea_app_context"), 12000);
        if (!mounted) return;
        if (error || !data) throw error || Error("Risposta non disponibile");
        setStudent(data.student?.is_corsista === true ? data.student : null);
        setTeacher(data.teacher || null);
        setIsAdmin(data.admin === true);
        setSlwAccess(data.slw?.allowed === true ? data.slw : null);
        setContextOwner(authUserId);
        setStudentError("");
        setLoading(false);
      } catch (error) {
        if (!mounted) return;
        setStudentError("Connessione temporaneamente instabile");
        setLoading(false);
        timer = setTimeout(loadContext, retryDelay(++failures));
      }
    }
    timer = setTimeout(loadContext, jitter(0, 900));
    return () => { mounted = false; clearTimeout(timer); };
  }, [authUserId, contextAttempt]);

  useEffect(() => { presencePathRef.current = location.pathname; }, [location.pathname]);

  useEffect(() => {
    if (!sessionUser?.id || loading || studentError || contextOwner!==authUserId || (!student && !teacher && !isAdmin)) return;
    let alive = true, timer, running = false, last = 0, failures = 0;
    function schedule(delay) {
      clearTimeout(timer);
      if (alive && document.visibilityState === "visible") timer = setTimeout(send, delay);
    }
    async function send() {
      if (!alive || document.visibilityState !== "visible") return;
      if (running) { schedule(5000); return; }
      running = true;
      try {
        await heartbeatAppPresence(presencePathRef.current, true);
        last = Date.now(); failures = 0;
      } catch { failures++; }
      finally { running = false; schedule(failures ? retryDelay(failures, 10000) : jitter(60000, 12000)); }
    }
    function onVisible() {
      clearTimeout(timer);
      if (document.visibilityState === "visible") schedule(Math.max(1000, 60000 - (Date.now() - last)) + Math.random()*3000);
    }
    schedule(jitter(8000, 14000));
    document.addEventListener("visibilitychange", onVisible);
    return () => { alive = false; clearTimeout(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [sessionUser?.id, loading, studentError, contextOwner, authUserId, student?.id, teacher?.account_id, isAdmin]);

  useEffect(() => {
    let active = true;

    async function loadProfilePhoto() {
      if (!student?.foto_profilo_path) {
        if (active) setProfilePhotoUrl("");
        return;
      }
      const url = await createProfilePhotoSignedUrl(student.foto_profilo_path);
      if (active) setProfilePhotoUrl(url);
    }

    loadProfilePhoto();

    function handleProfilePhotoUpdated(event) {
      if (!active) return;
      setProfilePhotoUrl(event?.detail?.url || "");
      if (event?.detail && Object.prototype.hasOwnProperty.call(event.detail, "path")) {
        setStudent((current) => current ? { ...current, foto_profilo_path: event.detail.path || null } : current);
      }
    }

    window.addEventListener("orchidea-profile-photo-updated", handleProfilePhotoUpdated);
    return () => {
      active = false;
      window.removeEventListener("orchidea-profile-photo-updated", handleProfilePhotoUpdated);
    };
  }, [student?.foto_profilo_path]);

  const displayName = useMemo(() => {
    if (student) {
      return `${student.nome || ""} ${student.cognome || ""}`.trim() || student.email || "Allievo Orchidea";
    }
    if (teacher) return `${teacher.nome || ""} ${teacher.cognome || ""}`.trim() || teacher.email || "Insegnante Orchidea";
    return sessionUser?.email || "Account Orchidea";
  }, [student, teacher, sessionUser]);

  const teacherExperience = Boolean(teacher) && !isAdmin;
  const navItems = teacherExperience
    ? [
        teacherNavItems[0],
        ...(student ? [{ to: "/tessera", label: "Tessera", icon: "card" }] : []),
        ...teacherNavItems.slice(1),
      ]
    : [
        ...studentNavItems,
        ...(isAdmin ? [adminNavItem] : []),
      ];

  const communityItem={to:"/community",label:"Community",icon:"community"};
  const attendanceItem=studentNavItems.find(x=>x.to==="/presenze");
  const showSlw = !loading && contextOwner===authUserId && slwAccess?.allowed === true;
  const sunItem = {to:"/sun-latin-week",label:"Sun LW",icon:"sun"};
  const primaryItems = [navItems.find(x=>x.to==="/"),showSlw?sunItem:navItems.find(x=>x.to==="/corsi"),student?attendanceItem:communityItem,navItems.find(x=>x.to==="/eventi"),...(isAdmin?[adminNavItem]:[])].filter(Boolean);
  const moreItems=[{to:"/game-night",label:"Game Night",icon:"play"},...(student?[communityItem]:[]),...navItems.filter(x=>!primaryItems.some(p=>p.to===x.to)),...(student?[{to:"/profilo",label:"Profilo",icon:"profile"},{to:"/dati-documenti",label:"Dati e documenti",icon:"documents"}]:[])];
  async function handleLogout() {
    await setAppPresenceOffline().catch(() => {});
    await supabase.auth.signOut();
    navigate("/login", { replace: true });
  }

  return (
    <div className={`app-layout app-layout-revolution orchidea-native-shell${moreOpen?" os-more-open":""}`}>
      <main className={`main-area ${isAdminPath ? "is-admin-area" : isTeacherPath ? "is-teacher-area" : "is-student-area"}`}>
        {(student || teacher) && !isAdminPath && <InstallAppBanner />}
        <header className="orchidea-app-header" aria-label="Intestazione Orchidea">
          <div className="orchidea-header-logo">
            <img src="/assets/logo.png" alt="Orchidea" />
          </div>

          <div className="orchidea-header-actions">
            {(student || teacher) && !isAdminPath && (
              <>
                <button type="button" className="orchidea-header-icon-btn" onClick={() => navigate(teacherExperience ? "/corsi" : "/agenda")} aria-label={teacherExperience ? "Apri agenda corsi" : "Apri agenda personale"} title="Agenda">
                  <NavIcon name="agenda"/>
                </button>
                {student && <button type="button" className="orchidea-header-icon-btn" onClick={() => setQuickQrOpen(true)} aria-label="Apri QR tessera" title="Tessera rapida">
                  <NavIcon name="membership"/>
                </button>}
                <button type="button" className="orchidea-header-icon-btn has-badge" onClick={() => setNotificationsOpen(true)} aria-label={`Notifiche${unreadNotifications ? `, ${unreadNotifications} non lette` : ""}`} title="Notifiche">
                  <NavIcon name="bell"/>
                  {unreadNotifications > 0 && <b>{unreadNotifications > 9 ? "9+" : unreadNotifications}</b>}
                </button>
                
                {student && (
                  <button type="button" className={`orchidea-header-icon-btn orchidea-profile-header-btn${profilePhotoUrl ? " has-photo" : ""}`} onClick={() => navigate("/profilo")} aria-label="Apri il mio profilo" title="Profilo">
                    {profilePhotoUrl ? <img src={profilePhotoUrl} alt="" /> : <NavIcon name="profile" />}
                  </button>
                )}
              </>
            )}
            <button type="button" className="orchidea-logout-button" onClick={handleLogout}>
              <NavIcon name="logout" />
              <span>Esci</span>
            </button>
          </div>
        </header>
        {location.pathname==="/" && (student||teacher) && !isAdminPath && <div id="orchidea-push-setup"/>}

        {loading || contextOwner !== authUserId && !studentError ? (
          <div className="content-card app-loading-card" role="status"><p>Sto caricando il mondo Orchidea…</p></div>
        ) : studentError ? (
          <div className="content-card error-card">
            <h2>Connessione temporaneamente instabile</h2>
            <p>Stiamo ripristinando il collegamento al tuo account. Non serve uscire o cambiare password.</p>
            <button type="button" className="primary-btn slim" onClick={() => setContextAttempt(a => a+1)}>Riprova connessione</button>
            <button type="button" className="secondary-btn slim" onClick={() => navigate("/game-night")}>Apri Game Night</button>
          </div>
        ) : !student && !teacher && !isAdminPath && !(isAdmin && location.pathname.startsWith("/community")) && !(showSlw && location.pathname==="/sun-latin-week") ? (
          <div className="content-card warning-card">
            <h2>Account non collegato</h2>
            <p>
              L’account non risulta associato a un corsista abilitato. Se sei iscritto ai corsi, contatta la segreteria per verificare il tuo tesseramento.
              Verifica che l’email sia la stessa usata nel modulo tesseramento.
            </p>
            {isAdmin && <button className="primary-btn slim" type="button" onClick={() => navigate("/admin")}>Vai al pannello admin</button>}
          </div>
        ) : (
          <Outlet context={{ student, teacher, isAdmin, sessionUser, displayName, unreadDirect, slwAccess: showSlw ? slwAccess : null }} />
        )}
      </main>

      {!loading && contextOwner===authUserId && sessionUser?.id && (student || teacher) && !isAdminPath && (
        <StartupAdvertisement userId={sessionUser.id} />
      )}

      {contextOwner===authUserId && (student || teacher) && !isAdminPath && (
        <>
          {(student || teacher) && <NotificationCenter student={student} teacher={teacher} showSetup={location.pathname==="/"} open={notificationsOpen} onClose={() => setNotificationsOpen(false)} onUnreadChange={setUnreadNotifications} />}
          {student && <QuickQrModal student={student} open={quickQrOpen} onClose={() => setQuickQrOpen(false)} />}
          <ClubMode student={student} teacher={teacher} />
        </>
      )}

      <nav className="bottom-nav orchidea-bottom-nav" aria-label="Menu principale" style={{ "--nav-items": primaryItems.length+1 }}>
        {primaryItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            aria-label={item.icon==="community"&&unreadDirect?`Community, ${unreadDirect} messaggi non letti`:item.label}
            className={({ isActive }) => `bottom-link ${item.icon === "admin" ? "is-admin-link" : ""} ${isActive ? "active" : ""}`.trim()}
          >
            {item.icon==="community"?<div className="os-nav-icon-wrap"><NavIcon name={item.icon}/><DirectBadge count={unreadDirect} small/></div>:<NavIcon name={item.icon}/> }
            <small>{item.label}</small>
          </NavLink>
        ))}
        {<button type="button" className={"bottom-link os-nav-more "+(moreOpen||moreItems.some(x=>x.to===location.pathname)?"active":"")} aria-expanded={moreOpen} aria-label={student&&unreadDirect?`Altro, ${unreadDirect} messaggi non letti`:"Altro"} onClick={()=>setMoreOpen(!moreOpen)}>{student?<div className="os-nav-icon-wrap"><NavIcon name="menu"/><DirectBadge count={unreadDirect} small/></div>:<NavIcon name="menu"/>}<small>Altro</small></button>}
      </nav>
      {moreOpen&&<><button type="button" className="os-more-backdrop" onClick={()=>setMoreOpen(false)} aria-label="Chiudi menu Altro"/><div className="os-more" role="dialog" aria-modal="true" aria-label="Altre sezioni"><div className="os-more-head"><strong>Il tuo mondo Orchidea</strong><button type="button" onClick={()=>setMoreOpen(false)} aria-label="Chiudi menu">×</button></div>{moreItems.map(item=><NavLink key={item.to} to={item.to} onClick={()=>setMoreOpen(false)} aria-label={item.icon==="community"&&unreadDirect?`Community, ${unreadDirect} messaggi non letti`:item.label}><NavIcon name={item.icon}/>{item.label}{item.icon==="community"&&unreadDirect>0&&<span style={{marginLeft:"auto",background:"#d92485",color:"#fff",borderRadius:20,minWidth:22,padding:"3px 6px",textAlign:"center",fontSize:12}} aria-hidden="true">{unreadDirect>9?"9+":unreadDirect}</span>}</NavLink>)}</div></>}
    </div>
  );
}

