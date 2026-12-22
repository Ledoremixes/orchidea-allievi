import { useEffect, useMemo, useRef, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { supabase } from "../lib/supabaseClient.js";
import { createProfilePhotoSignedUrl, createProfilePhotoBatch } from "../lib/profilePhoto.js";
import GameNight from "./GameNight.jsx";
import AdminSocial from "./admin/AdminSocial.jsx";
import { SocialFeed, SocialMessages } from "./CommunitySocial.jsx";
import ProfilePosts from "../components/ProfilePosts.jsx";
import SocialModal from "../components/SocialModal.jsx";
import DirectIcon,{DirectBadge} from "../components/DirectIcon.jsx";
import {cachedMedia,mediaUrl} from "../lib/socialMediaCache.js";
import { useLocation, useNavigate } from "react-router-dom";

function fullName(person = {}) {
  return `${person.nome || ""} ${person.cognome || ""}`.trim() || "Profilo Orchidea";
}

function initials(person = {}) {
  return `${person.nome?.[0] || ""}${person.cognome?.[0] || ""}`.trim().toUpperCase() || "O";
}

function dateLabel(value) {
  if (!value) return "";
  const date = new Date(`${String(value).slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("it-IT", { day: "2-digit", month: "short", year: "numeric" });
}

function rankingModeLabel(mode) {
  if (mode === "teacher_feedback") return "Aspetti da migliorare";
  if (mode === "teacher_scores") return "Valutazione insegnanti";
  if (mode === "manual_points") return "Punti Orchidea";
  return "Mi piace";
}

function scoreLabel(ranking, row) {
  if (row.score === null || row.score === undefined) return "Punteggio riservato";
  if (ranking?.scoring_mode === "teacher_scores") return `${Number(row.score).toLocaleString("it-IT", { maximumFractionDigits: 2 })} / 5`;
  if (ranking?.scoring_mode === "likes") return `${Number(row.score)} ${Number(row.score) === 1 ? "Mi piace" : "Mi piace"}`;
  return `${Number(row.score)} pt`;
}

function medalLabel(position) {
  if (position === 1) return "1°";
  if (position === 2) return "2°";
  if (position === 3) return "3°";
  return `${position}°`;
}

const IMPROVEMENT_CRITERIA=[["tempo","Tempo"],["tecnica","Tecnica"],["figura_completa","Figura completa"],["feeling","Feeling"]];
function ImprovementChoices({value=[],onChange}){
 return <div className="ranking-feedback-choices" role="group" aria-label="Aspetti da migliorare">{IMPROVEMENT_CRITERIA.map(([key,label])=><button type="button" key={key} aria-pressed={value.includes(key)} className={value.includes(key)?"selected":""} onClick={()=>onChange(value.includes(key)?value.filter(x=>x!==key):[...value,key])}><span aria-hidden="true">{value.includes(key)?"✓":"+"}</span>{label}</button>)}</div>
}
function RatingButtons({ value, onChange, label }) {
  return (
    <div className="teacher-rating-criterion">
      <span>{label}</span>
      <div className="teacher-rating-scale" role="group" aria-label={label}>
        {[1, 2, 3, 4, 5].map((number) => (
          <button
            type="button"
            key={number}
            className={Number(value) === number ? "is-selected" : ""}
            onClick={() => onChange(number)}
          >
            {number}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function Community() {
  const { student = null, teacher = null, isAdmin = false, unreadDirect = 0 } = useOutletContext() || {};
  const location = useLocation();
  const navigate = useNavigate();
  const getTab=()=>{const t=new URLSearchParams(location.search).get("tab");return ["games","rankings","people","messages","feed"].includes(t)?t:"feed"};
  const [tab,setTab]=useState(getTab);
  const [chatTarget,setChatTarget]=useState(null);
  const adminOnly=isAdmin&&!student&&!teacher;
  useEffect(()=>{setTab(getTab())},[location.search]);
  function openChat(id){setChatTarget(id);setSelectedProfile(null);setTab("messages")}
  const profileRequest=useRef(0);
  const [openingProfile,setOpeningProfile]=useState(null);
  async function findPerson(person){
    if(!person?.id)return;
    const request=++profileRequest.current;setError("");setOpeningProfile(person);
    try{
      const {data,error}=await supabase.rpc("orchidea_community_profile",{p_person:person.id});
      if(request!==profileRequest.current)return;
      if(error)throw error;
      if(!data)throw new Error("Questo profilo non è più disponibile.");
      const photo=data.foto_profilo_path;
      const cached=photo&&cachedMedia("profile-photos",photo);
      if(cached)setProfilePhotos(x=>({...x,[data.tesseramento_id]:cached.url}));
      setSelectedProfile(data);setOpeningProfile(null);
      if(photo&&!cached){const url=await mediaUrl("profile-photos",photo);if(url&&request===profileRequest.current)setProfilePhotos(x=>({...x,[data.tesseramento_id]:url}))}
    }catch(e){if(request===profileRequest.current){setOpeningProfile(null);setError(e.message)}}
  }
  const [search, setSearch] = useState("");
  const [profiles, setProfiles] = useState([]);
  const [profilePhotos, setProfilePhotos] = useState({});
  const [rankings, setRankings] = useState([]);
  const [selectedRankingId, setSelectedRankingId] = useState("");
  const [leaderboard, setLeaderboard] = useState([]);
  const [leaderboardPhotos, setLeaderboardPhotos] = useState({});
  const [teacherCandidates, setTeacherCandidates] = useState([]);
  const [candidatePhotos, setCandidatePhotos] = useState({});
  const [teacherSearch, setTeacherSearch] = useState("");
  const [loadingProfiles, setLoadingProfiles] = useState(true);
  const [loadingLeaderboard, setLoadingLeaderboard] = useState(false);
  const [loadingCandidates, setLoadingCandidates] = useState(false);
  const [voteBusyId, setVoteBusyId] = useState("");
  const [feedbackBusyId,setFeedbackBusyId]=useState("");
  const [myFeedback,setMyFeedback]=useState([]);
  useEffect(()=>{setMyFeedback([]);if(tab!=="rankings"||!selectedRankingId||!student?.id)return;let active=true;supabase.rpc("orchidea_my_ranking_feedback",{p_ranking_id:selectedRankingId}).then(({data,error})=>{if(active&&!error)setMyFeedback(data||[])});return()=>{active=false}},[tab,selectedRankingId,student?.id]);
  const [followBusyId, setFollowBusyId] = useState("");
  const [selectedProfile, setSelectedProfile] = useState(null);
  const [connections, setConnections] = useState({ open: false, kind: "followers", title: "", profileId: "", rows: [], loading: false, error: "" });
  const connectionsRequestId = useRef(0);
  const [connectionPhotos, setConnectionPhotos] = useState({});
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const selectedRanking = useMemo(() => rankings.find((row) => row.id === selectedRankingId) || null, [rankings, selectedRankingId]);

  useEffect(() => {
    if(tab!=="people")return;
    if(search.trim().length<2){setProfiles([]);setLoadingProfiles(false);return;}
    let active = true;
    const timer = window.setTimeout(async () => {
      setLoadingProfiles(true);
      const { data, error: queryError } = await supabase.rpc("get_community_profiles", { p_search: search.trim() });
      if (!active) return;
      if (queryError) {
        setProfiles([]);
        setError(queryError.message);
      } else {
        setProfiles(data || []);
      }
      setLoadingProfiles(false);
    }, 220);
    return () => { active = false; window.clearTimeout(timer); };
  }, [search,tab]);

  useEffect(() => {
    if (tab !== "rankings") return undefined;
    let active = true;
    async function loadRankings() {
      const { data, error: queryError } = await supabase.rpc("get_app_rankings");
      if (!active) return;
      if (queryError) {
        setError(queryError.message);
        setRankings([]);
        return;
      }
      const rows = data || [];
      setRankings(rows);
      setSelectedRankingId((current) => current && rows.some((row) => row.id === current) ? current : (rows.find((row) => row.status === "active")?.id || rows[0]?.id || ""));
    }
    loadRankings();
    return () => { active = false; };
  }, [tab]);

  useEffect(() => {
    if(tab!=="people"||!profiles.length)return;
    let active=true;
    const timer=window.setTimeout(async()=>{const photos=await createProfilePhotoBatch(profiles,()=>active);if(active)setProfilePhotos(photos);},500);
    return()=>{active=false;window.clearTimeout(timer);};
  }, [profiles,tab]);

  useEffect(() => {
    if (tab !== "rankings" || !selectedRankingId) {
      setLeaderboard([]);
      setTeacherCandidates([]);
      return undefined;
    }
    let active = true;
    async function loadLeaderboard() {
      setLoadingLeaderboard(true);
      const { data, error: queryError } = await supabase.rpc("get_ranking_leaderboard", { p_ranking_id: selectedRankingId, p_limit: 100 });
      if (!active) return;
      if (queryError) {
        setError(queryError.message);
        setLeaderboard([]);
      } else {
        setLeaderboard(data || []);
      }
      setLoadingLeaderboard(false);
    }
    loadLeaderboard();
    return () => { active = false; };
  }, [selectedRankingId, tab]);

  useEffect(() => {
    if(tab!=="rankings"||!leaderboard.length)return;
    let active=true;
    const timer=window.setTimeout(async()=>{const photos=await createProfilePhotoBatch(leaderboard,()=>active);if(active)setLeaderboardPhotos(photos);},500);
    return()=>{active=false;window.clearTimeout(timer);};
  }, [leaderboard,tab]);

  useEffect(() => {
    setTeacherCandidates([]);
    setTeacherSearch("");
  }, [selectedRankingId]);

  async function toggleLike(profile) {
    setError("");
    const { data, error: likeError } = await supabase.rpc("toggle_my_student_like", { p_target_tesseramento_id: profile.tesseramento_id });
    if (likeError || data?.ok === false) {
      setError(likeError?.message || data?.message || "Non riesco ad aggiornare il Mi piace.");
      return;
    }

    setProfiles((current) => current.map((row) => row.tesseramento_id === profile.tesseramento_id
      ? { ...row, liked_by_me: Boolean(data.liked), likes_count: Number(data.likes_count || 0) }
      : row));
    setSelectedProfile((current) => current?.tesseramento_id === profile.tesseramento_id
      ? { ...current, liked_by_me: Boolean(data.liked), likes_count: Number(data.likes_count || 0) }
      : current);

    // La notifica interna viene creata dalla RPC. Se il destinatario ha attivato
    // le push, chiediamo anche alla Edge Function di recapitarla sul telefono.
    if (data?.liked && data?.notification_id) {
      supabase.functions.invoke("send-push", { body: { notification_id: data.notification_id } }).catch(() => {});
    }

    if (selectedRanking?.scoring_mode === "likes") {
      const { data: rows } = await supabase.rpc("get_ranking_leaderboard", { p_ranking_id: selectedRanking.id, p_limit: 100 });
      setLeaderboard(rows || []);
    }
  }

  async function toggleFollow(profile) {
    if (!profile?.tesseramento_id) return;
    setFollowBusyId(profile.tesseramento_id);
    setError("");
    const { data, error: followError } = await supabase.rpc("toggle_my_profile_follow", { p_target_tesseramento_id: profile.tesseramento_id });
    setFollowBusyId("");
    if (followError || data?.ok === false) {
      setError(followError?.message || data?.message || "Non riesco ad aggiornare il follow.");
      return;
    }

    const patch = (row) => row.tesseramento_id === profile.tesseramento_id
      ? { ...row, followed_by_me: Boolean(data.following), followers_count: Number(data.followers_count || 0) }
      : row;
    setProfiles((current) => current.map(patch));
    setSelectedProfile((current) => current?.tesseramento_id === profile.tesseramento_id ? patch(current) : current);
    setConnections((current) => current.open ? { ...current, rows: current.rows.map(patch) } : current);

    if (data?.following && data?.notification_id) {
      supabase.functions.invoke("send-push", { body: { notification_id: data.notification_id } }).catch(() => {});
    }
  }

  async function openConnections(profile, kind = "followers") {
    if (!profile?.tesseramento_id) return;
    const title = kind === "following"
      ? `Seguiti da ${fullName(profile)}`
      : kind === "likes"
        ? `Chi ha messo Mi piace a ${fullName(profile)}`
        : `Follower di ${fullName(profile)}`;
    const requestId = ++connectionsRequestId.current;
    setConnections({ open: true, kind, title, profileId: profile.tesseramento_id, rows: [], loading: true, error: "" });
    setConnectionPhotos({});

    const { data, error: connectionError } = await supabase.rpc("get_profile_social_people", {
      p_target_tesseramento_id: profile.tesseramento_id,
      p_kind: kind,
    });
    if (requestId !== connectionsRequestId.current) return;
    if (connectionError) {
      setConnections((current) => ({ ...current, loading: false, rows: [], error: connectionError.message }));
      return;
    }
    const rows = data || [];
    setConnections((current) => ({ ...current, loading: false, rows, error: "" }));
    const entries = await Promise.all(rows.map(async (row) => [
      row.tesseramento_id,
      row.foto_profilo_path ? await createProfilePhotoSignedUrl(row.foto_profilo_path, 3600).catch(() => "") : "",
    ]));
    if (requestId === connectionsRequestId.current) setConnectionPhotos(Object.fromEntries(entries));
  }

  async function openTeacherVoting() {
    if (!selectedRanking?.can_teacher_vote) return;
    setLoadingCandidates(true);
    setError("");
    const [{data,error:queryError},{data:feedback,error:feedbackError}]=await Promise.all([supabase.rpc("get_teacher_ranking_candidates",{p_ranking_id:selectedRanking.id}),supabase.rpc("orchidea_teacher_feedback",{p_ranking_id:selectedRanking.id})]);
    if (queryError || feedbackError) {
      setError((queryError||feedbackError).message);
      setTeacherCandidates([]);
    } else {
      setTeacherCandidates((data || []).map((row) => ({
        ...row,
        tempo: row.tempo || 3,
        tecnica: row.tecnica || 3,
        figura_completa: row.figura_completa || 3,
        feeling: row.feeling || 3,
        improvement: feedback?.[row.tesseramento_id] || [],
      })));
      setTab("rankings");
    }
    setLoadingCandidates(false);
  }

  useEffect(() => {
    if(tab!=="rankings"||!teacherCandidates.length)return;
    let active=true;
    const timer=window.setTimeout(async()=>{const photos=await createProfilePhotoBatch(teacherCandidates,()=>active);if(active)setCandidatePhotos(photos);},500);
    return()=>{active=false;window.clearTimeout(timer);};
  }, [teacherCandidates,tab]);

  function changeCandidate(candidateId, field, value) {
    setTeacherCandidates((rows) => rows.map((row) => row.tesseramento_id === candidateId ? { ...row, [field]: value } : row));
  }

  async function saveTeacherVote(candidate) {
    setVoteBusyId(candidate.tesseramento_id);
    setError("");
    setMessage("");
    const { data, error: voteError } = await supabase.rpc("submit_teacher_ranking_vote", {
      p_ranking_id: selectedRanking.id,
      p_tesseramento_id: candidate.tesseramento_id,
      p_tempo: Number(candidate.tempo),
      p_tecnica: Number(candidate.tecnica),
      p_figura_completa: Number(candidate.figura_completa),
      p_feeling: Number(candidate.feeling),
    });
    setVoteBusyId("");
    if (voteError || data?.ok === false) {
      setError(voteError?.message || data?.message || "Non riesco a salvare la valutazione.");
      return;
    }
    setMessage(`Valutazione di ${fullName(candidate)} salvata.`);
    const { data: rows } = await supabase.rpc("get_ranking_leaderboard", { p_ranking_id: selectedRanking.id, p_limit: 100 });
    setLeaderboard(rows || []);
  }

  async function saveFeedback(candidate){
    setFeedbackBusyId(candidate.tesseramento_id);setError("");setMessage("");
    try{
      const {data,error}=await supabase.rpc("orchidea_save_teacher_feedback",{p_ranking_id:selectedRanking.id,p_tesseramento_id:candidate.tesseramento_id,p_criteria:candidate.improvement||[]});
      if(error||data?.ok===false)throw Error(error?.message||"Salvataggio non riuscito.");
      setMessage(candidate.improvement?.length? "Suggerimenti per "+fullName(candidate)+" salvati.":"Suggerimenti rimossi.");
    }catch(e){setError(e.message)}finally{setFeedbackBusyId("")}
  }
  const filteredCandidates = useMemo(() => {
    const term = teacherSearch.trim().toLowerCase();
    if (!term) return teacherCandidates;
    return teacherCandidates.filter((row) => fullName(row).toLowerCase().includes(term));
  }, [teacherCandidates, teacherSearch]);

  return (
    <section className="page-section orchidea-page community-page-v1">
      <header className="os-community-header">
        <button type="button" className="os-wordmark" onClick={()=>setTab("feed")}>Orchidea <span>community</span></button>
        <div className="os-head-actions">
          <button type="button" aria-label="Cerca persone" className={tab==="people"?"active":""} onClick={()=>setTab("people")}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg></button>
          {!adminOnly&&<button type="button" aria-label={unreadDirect?"Messaggi, "+unreadDirect+" non letti":"Messaggi"} className={"os-direct-btn "+(tab==="messages"?"active":"")} onClick={()=>setTab("messages")}><DirectIcon/><DirectBadge count={unreadDirect}/></button>}
        </div>
      </header>
      <div className="os-compact-tabs" role="tablist">
        {[[ "feed",adminOnly?"Moderazione":"Bacheca"],["rankings","Classifiche"],["games","Game Night"]].map(([key,label])=><button type="button" role="tab" aria-selected={tab===key} className={tab===key?"active":""} key={key} onClick={()=>{setError("");setMessage("");if(key==="games")navigate("/game-night");else setTab(key)}}>{label}</button>)}
      </div>

      {error && !(tab === "people" && profiles.length > 0 && /timeout/i.test(error)) && <div className="alert error">{error}</div>}
      {message && <div className="alert success">{message}</div>}

      {adminOnly && (tab === "feed" || tab === "messages") ? <AdminSocial/> : tab === "feed" ? <SocialFeed onSearch={()=>setTab("people")} onMessages={()=>setTab("messages")} onPerson={findPerson} onChat={openChat}/> : tab === "messages" ? <SocialMessages target={chatTarget} onClearTarget={()=>setChatTarget(null)} onSearch={()=>setTab("people")}/> : tab === "games" ? <GameNight isAdmin={isAdmin} /> : tab === "people" ? (
        <>
          <div className="community-search-card">
            <span>⌕</span>
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cerca un compagno, un insegnante, uno stile o una parola nella bio…" />
          </div>

          <div className="community-profile-grid">
            {loadingProfiles ? <div className="community-empty-card">Sto caricando la Community…</div> : profiles.map((profile) => {
              const isMe = profile.is_me === true || student?.id === profile.tesseramento_id;
              return (
                <article
                  className={`community-profile-card ${profile.is_teacher ? "is-teacher" : "is-student"}`}
                  key={profile.tesseramento_id}
                  role="button"
                  tabIndex={0}
                  aria-label={`Apri il profilo di ${fullName(profile)}`}
                  onClick={() => setSelectedProfile(profile)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      setSelectedProfile(profile);
                    }
                  }}
                >
                  <div className="community-profile-top">
                    <div className="community-avatar">
                      {profilePhotos[profile.tesseramento_id] ? <img src={profilePhotos[profile.tesseramento_id]} alt="" loading="lazy" /> : <span>{initials(profile)}</span>}
                    </div>
                    <div className="community-profile-name">
                      <span className="eyebrow">{profile.is_teacher ? "Insegnante Orchidea" : "Ballerino Orchidea"}</span>
                      <h2>{fullName(profile)}</h2>
                      <div className="community-style-chips">
                        {(profile.balli_preferiti || []).slice(0, 3).map((style) => <span key={style}>{style}</span>)}
                      </div>
                    </div>
                  </div>
                  <p className="community-profile-bio community-profile-bio--preview">{profile.bio_ballerino || (profile.is_teacher ? "Questo insegnante non ha ancora compilato il proprio curriculum ballerino." : "Questo allievo non ha ancora raccontato il suo percorso da ballerino.")}</p>
                  <div className="community-profile-read-more">Apri profilo <span>→</span></div>
                  <div className="community-profile-footer community-profile-footer--social">
                    <div className="community-social-stats">
                      <button type="button" onClick={(event) => { event.stopPropagation(); openConnections(profile, "followers"); }}><strong>{profile.followers_count || 0}</strong><span>Follower</span></button>
                      <button type="button" onClick={(event) => { event.stopPropagation(); openConnections(profile, "following"); }}><strong>{profile.following_count || 0}</strong><span>Seguiti</span></button>
                      <button type="button" onClick={(event) => { event.stopPropagation(); openConnections(profile, "likes"); }}><strong>{profile.likes_count || 0}</strong><span>Mi piace</span></button>
                    </div>
                    <div className="community-social-actions">
                      {!isMe && (
                        <button
                          type="button"
                          className={`community-follow-btn ${profile.followed_by_me ? "is-following" : ""}`}
                          onClick={(event) => { event.stopPropagation(); toggleFollow(profile); }}
                          disabled={followBusyId === profile.tesseramento_id}
                        >
                          {followBusyId === profile.tesseramento_id ? "…" : profile.followed_by_me ? "Segui già" : "Segui"}
                        </button>
                      )}
                      <button
                        type="button"
                        className={`community-like-btn ${profile.liked_by_me ? "is-liked" : ""}`}
                        onClick={(event) => { event.stopPropagation(); toggleLike(profile); }}
                        disabled={isMe}
                      >
                        <span>{profile.liked_by_me ? "♥" : "♡"}</span>{isMe ? "Tu" : profile.liked_by_me ? "Ti piace" : "Mi piace"}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
            {!loadingProfiles && !profiles.length && <div className="community-empty-card">{search.trim().length<2?"Cerca un compagno per nome o cognome.":"Nessun profilo trovato."}</div>}
          </div>
        </>
      ) : (
        <div className="community-rankings-layout">
          <aside className="community-ranking-selector">
            <div className="community-ranking-selector-head"><span className="eyebrow">Classifiche</span><h2>Scegli una classifica</h2></div>
            <div className="community-ranking-selector-list">
              {rankings.map((ranking) => (
                <button type="button" key={ranking.id} className={selectedRankingId === ranking.id ? "active" : ""} onClick={() => setSelectedRankingId(ranking.id)}>
                  <span><strong>{ranking.title}</strong><small>{rankingModeLabel(ranking.scoring_mode)}{ranking.course_name ? ` · ${ranking.course_name}` : ""}</small></span>
                  <b className={`ranking-status ${ranking.status}`}>{ranking.status === "active" ? "LIVE" : ranking.status === "upcoming" ? "PROSSIMA" : "CHIUSA"}</b>
                </button>
              ))}
              {!rankings.length && <div className="community-empty-card">Nessuna classifica pubblicata.</div>}
            </div>
          </aside>

          {selectedRanking && (
            <div className="community-ranking-stage">
              <div className="ranking-stage-head">
                <div>
                  <span className="eyebrow">{rankingModeLabel(selectedRanking.scoring_mode)}</span>
                  <h2>{selectedRanking.title}</h2>
                  <p>{selectedRanking.description || "Classifica Orchidea"}</p>
                </div>
                <div className="ranking-dates"><span>{dateLabel(selectedRanking.starts_on)}</span><i>→</i><span>{dateLabel(selectedRanking.ends_on)}</span></div>
              </div>

              {selectedRanking.can_teacher_vote && (
                <div className="teacher-vote-cta">
                  <div><strong>Valutazione insegnante</strong><span>{selectedRanking.scoring_mode==="teacher_feedback"?"Indica gli aspetti da migliorare, senza voti numerici.":"I voti restano privati. Puoi anche inviare suggerimenti senza assegnare voti."}</span></div>
                  <button type="button" onClick={openTeacherVoting} disabled={loadingCandidates || selectedRanking.status !== "active"}>{loadingCandidates ? "Carico…" : teacherCandidates.length ? "Aggiorna schede" : "Valuta allievi"}</button>
                </div>
              )}

              {teacherCandidates.length > 0 && selectedRanking.can_teacher_vote && (
                <div className="teacher-voting-panel">
                  <div className="teacher-voting-panel-head">
                    <div><span className="eyebrow">Scheda privata</span><h3>Valuta gli allievi del corso</h3></div>
                    <input value={teacherSearch} onChange={(event) => setTeacherSearch(event.target.value)} placeholder="Cerca allievo…" />
                  </div>
                  <div className="teacher-candidate-list">
                    {filteredCandidates.map((candidate) => (
                      <article className="teacher-candidate-card" key={candidate.tesseramento_id}>
                        <div className="teacher-candidate-identity">
                          <div className="community-avatar small">{candidatePhotos[candidate.tesseramento_id] ? <img src={candidatePhotos[candidate.tesseramento_id]} alt="" /> : <span>{initials(candidate)}</span>}</div>
                          <div><strong>{fullName(candidate)}</strong><span>{selectedRanking.scoring_mode==="teacher_feedback"?(candidate.improvement?.length?"Aspetti selezionati":"Nessun suggerimento"):(candidate.updated_at ? "Valutazione già salvata" : "Da valutare")}</span></div>
                        </div>
                        {selectedRanking.scoring_mode!=="teacher_feedback"&&<><div className="teacher-rating-grid">
                          <RatingButtons label="Tempo" value={candidate.tempo} onChange={(value) => changeCandidate(candidate.tesseramento_id, "tempo", value)} />
                          <RatingButtons label="Tecnica" value={candidate.tecnica} onChange={(value) => changeCandidate(candidate.tesseramento_id, "tecnica", value)} />
                          <RatingButtons label="Figura completa" value={candidate.figura_completa} onChange={(value) => changeCandidate(candidate.tesseramento_id, "figura_completa", value)} />
                          <RatingButtons label="Feeling" value={candidate.feeling} onChange={(value) => changeCandidate(candidate.tesseramento_id, "feeling", value)} />
                        </div>
                        <button type="button" className="primary-btn slim" onClick={() => saveTeacherVote(candidate)} disabled={voteBusyId === candidate.tesseramento_id}>{voteBusyId === candidate.tesseramento_id ? "Salvataggio…" : "Salva valutazione"}</button></>}
                        <section className="ranking-feedback-card"><div><strong>Da migliorare</strong><small>Seleziona gli aspetti su cui lavorare. Non modifica il punteggio.</small></div><ImprovementChoices value={candidate.improvement} onChange={value=>changeCandidate(candidate.tesseramento_id,"improvement",value)}/><button type="button" className="ghost-btn slim" disabled={Boolean(feedbackBusyId)||selectedRanking.status!=="active"} onClick={()=>saveFeedback(candidate)}>{feedbackBusyId===candidate.tesseramento_id?"Salvataggio…":"Salva suggerimenti"}</button></section>
                      </article>
                    ))}
                  </div>
                </div>
              )}

              {myFeedback.length>0&&<section className="ranking-feedback-card ranking-feedback-personal"><span className="eyebrow">SOLO PER TE</span><h3>Su cosa migliorare</h3><p>I suggerimenti dei tuoi insegnanti per continuare a crescere.</p>{myFeedback.map(row=><div key={row.teacher_account_id} className="ranking-feedback-received"><strong>{row.teacher_name||"Insegnante Orchidea"}</strong><div className="ranking-feedback-choices">{IMPROVEMENT_CRITERIA.filter(([key])=>row.criteria.includes(key)).map(([key,label])=><span className="ranking-feedback-tag" key={key}>{label}</span>)}</div></div>)}</section>}
              {selectedRanking.scoring_mode==="teacher_feedback"&&!myFeedback.length&&!selectedRanking.can_teacher_vote&&<div className="community-empty-card">Non hai ancora ricevuto suggerimenti per questa attività.</div>}
              {selectedRanking.scoring_mode!=="teacher_feedback"&&<div className="ranking-leaderboard">
                {loadingLeaderboard ? <div className="community-empty-card">Aggiorno la classifica…</div> : leaderboard.map((row) => (
                  <article className={`ranking-row rank-${row.position}`} key={row.tesseramento_id}>
                    <div className="ranking-position">{medalLabel(row.position)}</div>
                    <div className="community-avatar small">{leaderboardPhotos[row.tesseramento_id] ? <img src={leaderboardPhotos[row.tesseramento_id]} alt="" loading="lazy" /> : <span>{initials(row)}</span>}</div>
                    <div className="ranking-person"><strong>{fullName(row)}</strong><span>{(row.balli_preferiti || []).slice(0, 3).join(" · ") || "Allievo Orchidea"}</span></div>
                    <div className="ranking-score"><strong>{scoreLabel(selectedRanking, row)}</strong>{selectedRanking.scoring_mode === "teacher_scores" && Number(row.votes_count || 0) > 0 && <span>{row.votes_count} valutaz.</span>}</div>
                  </article>
                ))}
                {!loadingLeaderboard && !leaderboard.length && <div className="community-empty-card">{selectedRanking.scoring_mode === "likes" ? "Ancora nessun Mi piace: la classifica comparirà dopo il primo Like, senza mostrare nomi a punteggio zero." : "La classifica comparirà quando verrà registrato il primo punteggio."}</div>}
              </div>}
            </div>
          )}
        </div>
      )}

      {openingProfile&&!selectedProfile&&<SocialModal label="Profilo" onClose={()=>{profileRequest.current++;setOpeningProfile(null)}}><div className="os-sheet os-card os-stack"><div className="os-row os-between"><h3>{openingProfile.name}</h3><button type="button" onClick={()=>{profileRequest.current++;setOpeningProfile(null)}} aria-label="Chiudi">×</button></div><div className="os-photo-placeholder os-profile-loading" aria-busy="true"/></div></SocialModal>}
      {selectedProfile && (
        <SocialModal label={`Profilo di ${fullName(selectedProfile)}`} onClose={()=>setSelectedProfile(null)}><div className="os-sheet os-card os-public-profile"><div className="os-row os-between os-profile-modal-head"><h3>Profilo</h3><button type="button" onClick={()=>setSelectedProfile(null)} aria-label="Chiudi profilo">×</button></div><div className="os-profile-modal-scroll"><div className="os-public-profile-top"><div className="os-public-avatar">
              {profilePhotos[selectedProfile.tesseramento_id]
                ? <img src={profilePhotos[selectedProfile.tesseramento_id]} alt={`Foto profilo di ${fullName(selectedProfile)}`} />
                : <span>{initials(selectedProfile)}</span>}
            </div>
            <div className="os-public-profile-name">
              <span className="eyebrow">{selectedProfile.is_teacher ? "Insegnante Orchidea" : "Ballerino Orchidea"}</span>
              <h2>{fullName(selectedProfile)}</h2>
              {selectedProfile.follows_me && !selectedProfile.is_me && <span className="community-follows-you">Ti segue</span>}</div></div>
              <div className="community-profile-modal-stats">
                <button type="button" onClick={() => openConnections(selectedProfile, "followers")}><strong>{selectedProfile.followers_count || 0}</strong><span>Follower</span></button>
                <button type="button" onClick={() => openConnections(selectedProfile, "following")}><strong>{selectedProfile.following_count || 0}</strong><span>Seguiti</span></button>
                <button type="button" onClick={() => openConnections(selectedProfile, "likes")}><strong>{selectedProfile.likes_count || 0}</strong><span>Mi piace</span></button>
              </div>
              {(selectedProfile.balli_preferiti || []).length > 0 && (
                <div className="community-style-chips community-profile-modal-styles">
                  {(selectedProfile.balli_preferiti || []).map((style) => <span key={style}>{style}</span>)}
                </div>
              )}
              <div className="community-profile-modal-bio">
                <strong>Il mio percorso</strong>
                <p>{selectedProfile.bio_ballerino || (selectedProfile.is_teacher ? "Questo insegnante non ha ancora compilato il proprio curriculum ballerino." : "Questo allievo non ha ancora raccontato il suo percorso da ballerino.")}</p>
              </div>
              <div className="community-profile-modal-footer community-profile-modal-footer--social">
                {!selectedProfile.is_me && student?.id!==selectedProfile.tesseramento_id && <button type="button" className="community-follow-btn" onClick={()=>openChat(selectedProfile.tesseramento_id)}>✉ Messaggio</button>}
                {!(selectedProfile.is_me === true || student?.id === selectedProfile.tesseramento_id) && (
                  <button
                    type="button"
                    className={`community-follow-btn large ${selectedProfile.followed_by_me ? "is-following" : ""}`}
                    onClick={() => toggleFollow(selectedProfile)}
                    disabled={followBusyId === selectedProfile.tesseramento_id}
                  >
                    {followBusyId === selectedProfile.tesseramento_id ? "Aggiorno…" : selectedProfile.followed_by_me ? "✓ Segui già" : "+ Segui"}
                  </button>
                )}
                <button
                  type="button"
                  className={`community-like-btn ${selectedProfile.liked_by_me ? "is-liked" : ""}`}
                  onClick={() => toggleLike(selectedProfile)}
                  disabled={selectedProfile.is_me === true || student?.id === selectedProfile.tesseramento_id}
                >
                  <span>{selectedProfile.liked_by_me ? "♥" : "♡"}</span>
                  {(selectedProfile.is_me === true || student?.id === selectedProfile.tesseramento_id) ? "Il tuo profilo" : selectedProfile.liked_by_me ? "Ti piace" : "Mi piace"}
                </button>
              </div>
              <ProfilePosts personId={selectedProfile.tesseramento_id}/>
            </div>
          </div></SocialModal>
      )}

      {connections.open && (
        <SocialModal label={connections.title} onClose={()=>setConnections(current=>({...current,open:false}))}><div className="os-sheet os-card os-connections-sheet">
            <div className="community-connections-head">
              <div><span className="eyebrow">Orchidea Social</span><h3>{connections.title}</h3></div>
              <button type="button" onClick={() => setConnections((current) => ({ ...current, open: false }))} aria-label="Chiudi">×</button>
            </div>
            <div className="community-connections-list">
              {connections.loading && <div className="community-empty-card">Carico i profili…</div>}
              {!connections.loading && connections.error && <div className="community-empty-card" role="alert">Impossibile caricare la lista: {connections.error}</div>}
              {!connections.loading && connections.rows.map((person) => {
                const isMe = person.is_me === true || person.tesseramento_id === student?.id;
                return (
                  <article key={person.tesseramento_id}>
                    <div className="community-avatar small">{connectionPhotos[person.tesseramento_id] ? <img src={connectionPhotos[person.tesseramento_id]} alt="" loading="lazy" /> : <span>{initials(person)}</span>}</div>
                    <div className="community-connection-person"><strong>{fullName(person)}</strong><span>{connections.kind === "likes" ? "Ha messo Mi piace ♥" : person.is_teacher ? "Insegnante Orchidea" : person.follows_me ? "Ti segue" : "Ballerino Orchidea"}</span></div>
                    {!isMe && (
                      <button type="button" className={`community-follow-btn compact ${person.followed_by_me ? "is-following" : ""}`} onClick={() => toggleFollow(person)} disabled={followBusyId === person.tesseramento_id}>
                        {followBusyId === person.tesseramento_id ? "…" : person.followed_by_me ? "Segui già" : "Segui"}
                      </button>
                    )}
                  </article>
                );
              })}
              {!connections.loading && !connections.error && !connections.rows.length && <div className="community-empty-card">Nessuna persona da mostrare. I profili privati non sono visibili nelle liste pubbliche.</div>}
            </div>
          </div></SocialModal>
      )}
    </section>
  );
}
