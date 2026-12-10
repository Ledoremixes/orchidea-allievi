import { useEffect, useMemo, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { supabase } from "../lib/supabaseClient.js";
import { formatTime } from "../lib/format.js";
import { displayLessonDate, videoLessonDate, compareVideosByLessonDate } from "../lib/videoLessonDates.js";
import { filterUnblockedEnrollments, getFullySuspendedCourseIds } from "../lib/videoAccess.js";
import "../styles/videoSuspendedCourses.css";

function isActiveEnrollment(enrollment) {
  if (enrollment?.stato !== "attivo" || enrollment?.rinnovo_attivo === false) return false;
  const today = new Date();
  const day = [today.getFullYear(), String(today.getMonth() + 1).padStart(2, "0"), String(today.getDate()).padStart(2, "0")].join("-");
  const start = String(enrollment.data_inizio || enrollment.data_iscrizione || "").slice(0, 10);
  const end = String(enrollment.data_fine || "").slice(0, 10);
  return (!start || start <= day) && (!end || end >= day);
}

function courseLabel(course) {
  return [course?.giorno_settimana, `${formatTime(course?.ora_inizio)}-${formatTime(course?.ora_fine)}`]
    .filter(Boolean)
    .join(" · ") || "Orario da definire";
}

function normalizeText(value) {
  return String(value || "").trim().toLowerCase();
}

const MOBILE_VIDEOS_PER_PAGE = 4;
const TABLET_VIDEOS_PER_PAGE = 6;
const DESKTOP_VIDEOS_PER_PAGE = 6;

function getVideosPerPage() {
  if (typeof window === "undefined") return DESKTOP_VIDEOS_PER_PAGE;
  if (window.innerWidth <= 680) return MOBILE_VIDEOS_PER_PAGE;
  if (window.innerWidth <= 1180) return TABLET_VIDEOS_PER_PAGE;
  return DESKTOP_VIDEOS_PER_PAGE;
}

export default function Video() {
  const { student, teacher, isAdmin } = useOutletContext();
  const teacherExperience = Boolean(teacher) && !isAdmin;
  const [enrollments, setEnrollments] = useState([]);
  const [videos, setVideos] = useState([]);
  const [selectedCourseId, setSelectedCourseId] = useState("all");
  const [search, setSearch] = useState("");
  const [selectedVideo, setSelectedVideo] = useState(null);
  const [openingVideoId, setOpeningVideoId] = useState(null);
  const [coursePages, setCoursePages] = useState({});
  const [videosPerPage, setVideosPerPage] = useState(getVideosPerPage);
  const [loading, setLoading] = useState(true);
  const [accessRefreshKey, setAccessRefreshKey] = useState(0);
  const [suspendedCourseIds, setSuspendedCourseIds] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    const refresh = () => setAccessRefreshKey((value) => value + 1);
    const refreshOnVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refreshOnVisible);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refreshOnVisible);
    };
  }, []);

  useEffect(() => {
    let mounted = true;

    async function loadVideos() {
      setLoading(true);
      setError("");
      setVideos([]);
      setEnrollments([]);
      setSuspendedCourseIds([]);

      let enrollmentsData = [];
      let enrollmentsError = null;

      if (teacherExperience) {
        const result = await supabase
          .from("app_teacher_profile_courses")
          .select("id, corso_id, corsi(id, nome, livello, giorno_settimana, ora_inizio, ora_fine, sala, attivo)")
          .eq("profile_id", teacher.profile_id);
        enrollmentsError = result.error;
        enrollmentsData = (result.data || []).filter((row) => row.corsi).map((row) => ({
          ...row,
          stato: "attivo",
          rinnovo_attivo: true,
          data_iscrizione: null,
        }));
      } else if (student?.id) {
        const result = await supabase
          .from("iscrizioni_corsi")
          .select("id, corso_id, stato, rinnovo_attivo, data_iscrizione, data_inizio, data_fine, corsi(id, nome, livello, giorno_settimana, ora_inizio, ora_fine, sala, attivo)")
          .eq("tesseramento_id", student.id)
          .eq("stato", "attivo")
          .neq("rinnovo_attivo", false)
          .order("data_iscrizione", { ascending: false });
        enrollmentsError = result.error;
        enrollmentsData = result.data || [];
      }

      if (!mounted) return;

      if (enrollmentsError) {
        setError(enrollmentsError.message);
        setLoading(false);
        return;
      }

      const candidateEnrollments = (enrollmentsData || [])
        .filter(isActiveEnrollment)
        .filter((enrollment) => enrollment.corso_id && enrollment.corsi);

      // Admin users also receive all video metadata through administrative RLS
      // policies. Filter by the independent video suspension table explicitly:
      // this screen is the student's library even if the user is an admin.
      let suspendedEnrollmentIds = [];
      if (!teacherExperience && candidateEnrollments.length > 0) {
        const ids = candidateEnrollments.map((row) => row.id).filter(Boolean);
        const { data: suspensions, error: suspensionError } = await supabase
          .from("app_video_access_suspensions")
          .select("enrollment_id")
          .in("enrollment_id", ids);
        if (!mounted) return;
        if (suspensionError) {
          setError("Non riesco a verificare l'accesso ai video. Riprova: " + suspensionError.message);
          setSelectedVideo(null);
          setEnrollments([]);
          setVideos([]);
          setLoading(false);
          return;
        }
        suspendedEnrollmentIds = (suspensions || []).map((item) => item.enrollment_id);
      }

      const activeEnrollments = teacherExperience
        ? candidateEnrollments
        : filterUnblockedEnrollments(candidateEnrollments, suspendedEnrollmentIds);

      // Keep ALL the student's Nova course tabs visible. Only unlocked courses
      // can load lesson videos; a suspended course shows the payment notice.
      setSuspendedCourseIds(
        teacherExperience ? [] : getFullySuspendedCourseIds(candidateEnrollments, activeEnrollments)
      );
      setEnrollments(candidateEnrollments);

      const courseIds = [...new Set(activeEnrollments.map((enrollment) => enrollment.corso_id).filter(Boolean))];

      if (courseIds.length === 0) {
        setSelectedVideo(null);
        setVideos([]);
        setLoading(false);
        return;
      }

      const { data: videosData, error: videosError } = await supabase
        .from("video_corsi")
        .select("id, corso_id, titolo, descrizione, video_url, storage_path, thumbnail_url, lesson_date, created_at, corsi(id, nome, livello)")
        .eq("pubblicato", true)
        .in("corso_id", courseIds)
        .order("lesson_date", { ascending: false })
        .order("created_at", { ascending: false });

      if (!mounted) return;

      if (videosError) {
        setError(videosError.message);
        setVideos([]);
        setLoading(false);
        return;
      }

      // Non generiamo più un signed URL per ogni video all'apertura della pagina.
      // Il link privato viene creato solo quando l'utente preme Play: meno richieste
      // e, soprattutto, nessun accesso ai file video durante lo scroll della libreria.
      const lightweightVideos = (videosData || [])
        .filter((video) => courseIds.includes(video.corso_id))
        .map((video) => ({
          ...video,
          play_url: video.storage_path ? null : video.video_url,
        }))
        .sort(compareVideosByLessonDate);

      if (!mounted) return;
      setVideos(lightweightVideos);
      setSelectedVideo((current) => current && !lightweightVideos.some((video) => video.id === current.id) ? null : current);
      setLoading(false);
    }

    loadVideos();

    return () => {
      mounted = false;
    };
  }, [student?.id, teacher?.profile_id, teacherExperience, accessRefreshKey]);

  useEffect(() => {
    setCoursePages({});
  }, [selectedCourseId, search, videos.length, videosPerPage]);
  useEffect(() => {
    function updateVideosPerPage() {
      setVideosPerPage(getVideosPerPage());
    }

    updateVideosPerPage();
    window.addEventListener("resize", updateVideosPerPage);
    return () => window.removeEventListener("resize", updateVideosPerPage);
  }, []);


  const enrolledCourses = useMemo(() => {
    const unique = new Map();

    enrollments.forEach((enrollment) => {
      if (enrollment.corsi?.id && !unique.has(enrollment.corsi.id)) {
        unique.set(enrollment.corsi.id, enrollment.corsi);
      }
    });

    return [...unique.values()].sort((a, b) => {
      const aName = `${a.nome || ""} ${a.livello || ""}`;
      const bName = `${b.nome || ""} ${b.livello || ""}`;
      return aName.localeCompare(bName, "it");
    });
  }, [enrollments]);

  const filteredVideos = useMemo(() => {
    const term = normalizeText(search);

    return videos.filter((video) => {
      if (selectedCourseId !== "all" && video.corso_id !== selectedCourseId) return false;
      if (!term) return true;

      const searchable = normalizeText([
        video.titolo,
        video.descrizione,
        video.corsi?.nome,
        video.corsi?.livello,
        displayLessonDate(videoLessonDate(video)),
      ].join(" "));

      return searchable.includes(term);
    });
  }, [videos, selectedCourseId, search]);

  const visibleCourses = useMemo(() => {
    if (selectedCourseId === "all") return enrolledCourses;
    return enrolledCourses.filter((course) => course.id === selectedCourseId);
  }, [enrolledCourses, selectedCourseId]);

  const selectedCourseIsSuspended = suspendedCourseIds.includes(selectedCourseId);
  const hasVisibleSuspendedCourse = visibleCourses.some((course) =>
    suspendedCourseIds.includes(course.id)
    && (!search || selectedCourseId !== "all"
      || normalizeText([course.nome, course.livello].join(" ")).includes(normalizeText(search)))
  );

  const videosByCourse = useMemo(() => {
    const groups = filteredVideos.reduce((acc, video) => {
      const key = video.corso_id;
      if (!acc[key]) acc[key] = [];
      acc[key].push(video);
      return acc;
    }, {});

    Object.keys(groups).forEach((key) => {
      groups[key].sort(compareVideosByLessonDate);
    });

    return groups;
  }, [filteredVideos]);

  const allVideosByCourse = useMemo(() => {
    const groups = videos.reduce((acc, video) => {
      const key = video.corso_id;
      if (!acc[key]) acc[key] = [];
      acc[key].push(video);
      return acc;
    }, {});

    Object.keys(groups).forEach((key) => {
      groups[key].sort(compareVideosByLessonDate);
    });

    return groups;
  }, [videos]);

  const latestVideo = videos[0] || null;


  function changeCoursePage(courseId, totalPages, direction) {
    setCoursePages((currentPages) => {
      const currentPage = currentPages[courseId] || 1;
      const nextPage = Math.min(Math.max(currentPage + direction, 1), totalPages);
      return { ...currentPages, [courseId]: nextPage };
    });
  }

  function hasPlayableVideo(video) {
    return Boolean(video?.storage_path || video?.video_url || video?.play_url);
  }

  async function canOpenCourseVideo(video) {
    if (teacherExperience) return true;
    if (!student?.id || !video?.corso_id) return false;

    // Check access again at playback, not just when the archive was loaded.
    // In particular, an admin using their own student profile must not bypass
    // the suspension through the admin-only Supabase SELECT policy.
    const { data: latestEnrollments, error: enrollmentError } = await supabase
      .from("iscrizioni_corsi")
      .select("id, corso_id, stato, rinnovo_attivo, data_inizio, data_iscrizione, data_fine")
      .eq("tesseramento_id", student.id)
      .eq("corso_id", video.corso_id)
      .eq("stato", "attivo")
      .neq("rinnovo_attivo", false);

    if (enrollmentError) throw enrollmentError;
    const valid = (latestEnrollments || []).filter(isActiveEnrollment);
    if (!valid.length) return false;

    const { data: suspended, error: suspensionError } = await supabase
      .from("app_video_access_suspensions")
      .select("enrollment_id")
      .in("enrollment_id", valid.map((row) => row.id));
    if (suspensionError) throw suspensionError;

    return filterUnblockedEnrollments(
      valid, (suspended || []).map((item) => item.enrollment_id)
    ).length > 0;
  }

  async function openVideo(video) {
    if (!hasPlayableVideo(video) || openingVideoId) return;

    // An external video may need a synchronous window.open to avoid popup
    // blockers after the asynchronous access check. Close it if access is denied.
    const externalUrl = !video.storage_path ? (video.play_url || video.video_url) : "";
    const externalWindow = externalUrl ? window.open("about:blank", "_blank") : null;
    if (externalWindow) externalWindow.opener = null;

    setOpeningVideoId(video.id);
    setError("");
    try {
      const allowed = await canOpenCourseVideo(video);
      if (!allowed) {
        externalWindow?.close();
        setSelectedVideo(null);
        setError("Accesso ai video di questo corso sospeso. Rivolgiti alla segreteria Orchidea.");
        setAccessRefreshKey((value) => value + 1);
        return;
      }

      if (externalUrl) {
        if (externalWindow && !externalWindow.closed) {
          externalWindow.location.replace(externalUrl);
        } else {
          window.open(externalUrl, "_blank", "noopener,noreferrer");
        }
        return;
      }

      const { data: signedData, error: signedError } = await supabase.storage
        .from("course-videos")
        .createSignedUrl(video.storage_path, 60 * 60);

      if (signedError || !signedData?.signedUrl) {
        setError(signedError?.message || "Non riesco ad aprire il video. Riprova.");
        return;
      }

      setSelectedVideo({ ...video, play_url: signedData.signedUrl });
    } catch (accessError) {
      externalWindow?.close();
      setError("Non riesco a verificare l'accesso al video. Riprova: " +
        (accessError?.message || "errore sconosciuto"));
    } finally {
      setOpeningVideoId(null);
    }
  }

  function renderVideoCard(video, index) {
    return (
      <article className="video-card video-card-v2 video-card-vertical video-card-compact" key={video.id}>
        <button
          type="button"
          className="video-phone-stage video-preview-button"
          onClick={() => openVideo(video)}
          disabled={!hasPlayableVideo(video) || openingVideoId === video.id}
          aria-label={`Guarda ${video.titolo}`}
        >
          {video.thumbnail_url ? (
            <img src={video.thumbnail_url} alt="" loading="lazy" decoding="async" />
          ) : (
            <div className="video-phone-placeholder video-phone-placeholder-compact">
              <span>▶</span>
              <small>{hasPlayableVideo(video) ? `Lezione #${index + 1}` : "Video non disponibile"}</small>
            </div>
          )}
          <span className="video-quick-play">▶</span>
        </button>

        <div className="video-body video-body-v2">
          <div className="video-card-title-row">
            <span className="eyebrow">Lezione del {displayLessonDate(videoLessonDate(video))}</span>
            <small>{video.corsi?.nome || "Corso"}</small>
          </div>
          <h3>{video.titolo}</h3>
          <p>{video.descrizione || "Video riservato agli iscritti del corso."}</p>

          {hasPlayableVideo(video) ? (
            <button type="button" className="primary-btn slim video-open-link" onClick={() => openVideo(video)} disabled={openingVideoId === video.id}>
              {openingVideoId === video.id ? "Apro…" : "▶ Ripassa"}
            </button>
          ) : (
            <div className="video-unavailable-box">Non disponibile</div>
          )}
        </div>
      </article>
    );
  }

  return (
    <section className="page-section video-page-v2 comfort-page">
      <div className="video-hero-card video-diary-hero content-card">
        <div>
          <span className="eyebrow">{teacherExperience ? "Libreria docente" : "Il tuo diario di ballo"}</span>
          <h2>{teacherExperience ? "Video e materiali dei tuoi corsi" : "Ripassa quello che hai fatto a lezione"}</h2>
          <p>
            {teacherExperience ? "Ritrova rapidamente i video pubblicati per i corsi che insegni e controlla cosa è disponibile agli allievi." : "Usa l’Archivio Ripassi per filtrare per corso, cercare una figura e ritrovare subito una lezione anche settimane dopo."}
          </p>
        </div>

        <div className="video-hero-stats">
          <div>
            <span>Corsi nel diario</span>
            <strong>{enrolledCourses.length}</strong>
          </div>
          <div>
            <span>Ripassi salvati</span>
            <strong>{videos.length}</strong>
          </div>
        </div>
      </div>

      {error && <div className="alert error">{error}</div>}
      {loading ? (
        <div className="content-card">Carico video…</div>
      ) : enrolledCourses.length === 0 ? (
        <div className="content-card empty-card video-empty-card">
          <h3>Nessun corso attivo collegato</h3>
          <p>I video sono disponibili solo per i corsi attivi in Nova con accesso abilitato dalla segreteria. Se un corso è sospeso, i suoi video non sono accessibili.</p>
        </div>
      ) : (
        <>
          <div className="video-toolbar content-card video-library-toolbar video-diary-toolbar">
            <div>
              <span className="eyebrow">Archivio ripassi</span>
              <h3>Trova una lezione</h3>
            </div>

            <div className="video-library-controls">
              <div className="video-course-tabs">
                <button
                  type="button"
                  className={selectedCourseId === "all" ? "video-course-tab active" : "video-course-tab"}
                  onClick={() => setSelectedCourseId("all")}
                >
                  Tutti
                  <small>{videos.length}</small>
                </button>

                {enrolledCourses.map((course) => {
                  const isSuspended = suspendedCourseIds.includes(course.id);
                  return (
                    <button
                      type="button"
                      key={course.id}
                      className={`video-course-tab${selectedCourseId === course.id ? " active" : ""}${isSuspended ? " video-course-tab-suspended" : ""}`}
                      aria-pressed={selectedCourseId === course.id}
                      onClick={() => setSelectedCourseId(course.id)}
                    >
                      {course.nome}
                      {isSuspended
                        ? <small className="video-tab-locked-count" aria-label="Video sospesi">🔒</small>
                        : <small>{allVideosByCourse[course.id]?.length || 0}</small>
                      }
                    </button>
                  );
                })}
              </div>

              <input
                className="video-search-input"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Cerca figura, titolo o data..."
              />
            </div>
          </div>

          {selectedCourseIsSuspended && (
            <div className="video-suspended-notice" role="status">
              <span className="video-suspended-notice-symbol" aria-hidden="true">🔒</span>
              <div>
                <strong>Video sospesi</strong>
                <p>Procedere al pagamento della quota.</p>
              </div>
            </div>
          )}

          {videos.length === 0 && suspendedCourseIds.length === 0 ? (
            <div className="content-card empty-card video-empty-card">
              <h3>Nessun video disponibile</h3>
              <p>Sei iscritto a {enrolledCourses.length} {enrolledCourses.length === 1 ? "corso" : "corsi"}, ma non sono ancora stati pubblicati video.</p>
            </div>
          ) : latestVideo && selectedCourseId === "all" && !search ? (
            <div className="video-featured-card video-diary-featured content-card">
              <button type="button" className="video-diary-featured-preview" onClick={() => openVideo(latestVideo)} disabled={!hasPlayableVideo(latestVideo) || openingVideoId === latestVideo.id}>
                {latestVideo.thumbnail_url ? (
                  <img src={latestVideo.thumbnail_url} alt="" loading="lazy" decoding="async" />
                ) : (
                  <span>▶</span>
                )}
                <b>▶</b>
              </button>
              <div className="video-diary-featured-copy">
                <span className="eyebrow">Continua da qui</span>
                <h3>{latestVideo.titolo}</h3>
                <p>{latestVideo.descrizione || "L'ultimo ripasso pubblicato dal tuo corso."}</p>
                <small>{latestVideo.corsi?.nome || "Corso"} · {displayLessonDate(videoLessonDate(latestVideo))}</small>
                {hasPlayableVideo(latestVideo) && (
                  <button type="button" className="primary-btn slim" onClick={() => openVideo(latestVideo)} disabled={openingVideoId === latestVideo.id}>
                    {openingVideoId === latestVideo.id ? "Apro…" : "▶ Ripassa ora"}
                  </button>
                )}
              </div>
            </div>
          ) : null}

          {filteredVideos.length === 0 && !hasVisibleSuspendedCourse ? (
            <div className="content-card empty-card video-empty-card">
              <h3>Nessun video trovato</h3>
              <p>Prova a cambiare corso o a cercare con un’altra parola chiave.</p>
            </div>
          ) : (
            <div className="video-course-sections">
              {visibleCourses.map((course) => {
                const isSuspended = suspendedCourseIds.includes(course.id);
                const courseVideos = videosByCourse[course.id] || [];
                if (search && courseVideos.length === 0 && !isSuspended) return null;
                if (search && isSuspended && selectedCourseId === "all"
                  && !normalizeText([course.nome, course.livello].join(" ")).includes(normalizeText(search))) return null;

                const totalPages = Math.max(1, Math.ceil(courseVideos.length / videosPerPage));
                const currentPage = Math.min(coursePages[course.id] || 1, totalPages);
                const startIndex = (currentPage - 1) * videosPerPage;
                const pageVideos = courseVideos.slice(startIndex, startIndex + videosPerPage);

                return (
                  <section className="video-course-section content-card video-course-section-compact" key={course.id}>
                    <div className="video-course-section-head">
                      <div>
                        <span className="eyebrow">Diario corso</span>
                        <h3>{course.nome} · {course.livello || "Livello da definire"}</h3>
                        <p>{courseLabel(course)}{course.sala ? ` · ${course.sala}` : ""}</p>
                      </div>

                      <div className="video-course-section-meta">
                        <span className={`section-counter${isSuspended ? " suspended-course-counter" : ""}`}>
                          {isSuspended ? "🔒" : courseVideos.length}
                        </span>
                        {courseVideos.length > 0 && (
                          <span className="video-page-badge">Pagina {currentPage} di {totalPages}</span>
                        )}
                      </div>
                    </div>

                    {isSuspended ? (
                      <div className="video-suspended-course-state" role="status">
                        <span className="video-suspended-course-lock" aria-hidden="true">🔒</span>
                        <strong>Video sospesi</strong>
                        <p>Procedere al pagamento della quota.</p>
                      </div>
                    ) : courseVideos.length === 0 ? (
                      <div className="video-course-empty">
                        <strong>Nessun video per questo corso</strong>
                        <span>Quando verrà pubblicato un ripasso, lo vedrai in questa sezione.</span>
                      </div>
                    ) : (
                      <>
                        <div className="video-list-v2 video-compact-grid">
                          {pageVideos.map((video, index) => renderVideoCard(video, startIndex + index))}
                        </div>

                        {totalPages > 1 && (
                          <div className="video-course-pagination">
                            <button
                              type="button"
                              className="video-page-btn"
                              onClick={() => changeCoursePage(course.id, totalPages, -1)}
                              disabled={currentPage === 1}
                            >
                              ← Più recenti
                            </button>

                            <span>
                              Video {startIndex + 1}-{Math.min(startIndex + videosPerPage, courseVideos.length)} di {courseVideos.length}
                            </span>

                            <button
                              type="button"
                              className="video-page-btn"
                              onClick={() => changeCoursePage(course.id, totalPages, 1)}
                              disabled={currentPage === totalPages}
                            >
                              Più vecchi →
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}

      {selectedVideo ? (
        <div className="video-watch-modal" role="dialog" aria-modal="true" aria-label={selectedVideo.titolo}>
          <button className="video-watch-backdrop" type="button" aria-label="Chiudi video" onClick={() => setSelectedVideo(null)} />
          <div className="video-watch-dialog">
            <div className="video-watch-head">
              <div>
                <span className="eyebrow">{selectedVideo.corsi?.nome || "Video corso"}</span>
                <h3>{selectedVideo.titolo}</h3>
                <p>{selectedVideo.descrizione || "Video riservato agli iscritti del corso."}</p>
              </div>
              <button className="ghost-btn slim-action" type="button" onClick={() => setSelectedVideo(null)}>Chiudi</button>
            </div>
            <div className="video-watch-phone">
              <video controls autoPlay playsInline preload="metadata" src={selectedVideo.play_url} />
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
