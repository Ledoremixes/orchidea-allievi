import "../styles/homeMusic.css";

const PLAYLISTS = [
  {
    "name": "Bachata",
    "url": "https://open.spotify.com/playlist/1AzluhiKUZlpBvlWPTHZnD",
    "cover": "https://mosaic.scdn.co/300/ab67616d00001e0237183e62d8e6d34c1a34a187ab67616d00001e02b2bbc1c1007dbd5a9991c8eaab67616d00001e02c80c5250bbf0812e0c3dad0eab67616d00001e02eb22847568b6f206d371690e"
  },
  {
    "name": "Salsa",
    "url": "https://open.spotify.com/playlist/3hemUFlJaMAw5ctxNqJvpG",
    "cover": "https://mosaic.scdn.co/300/ab67616d00001e0213f70aeb341ebb92c8813b79ab67616d00001e029de75c2b37fd3ede8377b622ab67616d00001e02b648ff0361203055d4f22fceab67616d00001e02b74db21e2951b303593b6b7a"
  }
];

export default function HomeMusic() {
  return (
    <section className="orchidea-music-panel" aria-labelledby="orchidea-music-title">
      <div className="orchidea-music-heading">
        <div>
          <h3 id="orchidea-music-title">Le nostre playlist</h3>
          <p>Balla anche fuori dal corso con la musica selezionata da Manuel e Laura.</p>
        </div>
        <span className="orchidea-music-brand">Spotify</span>
      </div>
      <div className="orchidea-music-grid">
        {PLAYLISTS.map((playlist) => (
          <a
            key={playlist.name}
            className="orchidea-music-link"
            href={playlist.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Apri la playlist ${playlist.name} su Spotify (nuova scheda)`}
          >
            <div className="orchidea-music-cover">
              <span aria-hidden="true">♫</span>
              <img src={playlist.cover} alt="" width="300" height="300" loading="lazy" decoding="async" onError={(event) => { event.currentTarget.hidden = true; }} />
            </div>
            <div className="orchidea-music-copy">
              <strong>{playlist.name}</strong>
              <span>Apri su Spotify</span>
            </div>
            <span className="orchidea-music-play" aria-hidden="true">▶</span>
          </a>
        ))}
      </div>
      <p className="orchidea-music-hint">Apri una playlist e tocca “+” su Spotify per salvarla nella tua libreria.</p>
    </section>
  );
}
