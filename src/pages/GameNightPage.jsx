import {Link} from "react-router-dom";
import GameNight from "./GameNight.jsx";
import "./GameNightPage.css";

export default function GameNightPage() {
  return <main className="orchidea-game-page">
    <header className="orchidea-game-header">
      <Link to="/" aria-label="Torna alla Home Orchidea"><img src="/assets/logo.png" alt="Orchidea" /></Link>
      <Link to="/community" className="gn-back">← Community</Link>
    </header>
    <GameNight />
  </main>;
}
