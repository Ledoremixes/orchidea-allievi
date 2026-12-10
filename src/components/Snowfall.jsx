import "./Snowfall.css";

// Posizioni e velocità predefinite: nessun timer, canvas o calcolo continuo in JavaScript.
// I fiocchi sono decorativi e non interferiscono con tocchi, pulsanti o modali.
const FLAKES = Array.from({ length: 42 }, (_, index) => {
  const offset = (index * 73 + 19) % 101;
  const speed = 13 + ((index * 11) % 17);
  const size = 8 + ((index * 7) % 13);
  const sway = -70 + ((index * 31) % 140);
  return {
    id: index,
    symbol: index % 4 === 0 ? "✦" : "❄︎",
    style: {
      "--snow-left": `${offset}%`,
      "--snow-size": `${size}px`,
      "--snow-duration": `${speed}s`,
      "--snow-delay": `-${(index * 5.61) % speed}s`,
      "--snow-drift": `${sway}px`,
      "--snow-opacity": 0.21 + ((index * 13) % 39) / 100,
    },
  };
});

export default function Snowfall() {
  return (
    <div className="orchidea-snowfall" aria-hidden="true">
      {FLAKES.map((flake) => (
        <span key={flake.id} className="orchidea-snowflake" style={flake.style}>
          {flake.symbol}
        </span>
      ))}
    </div>
  );
}
