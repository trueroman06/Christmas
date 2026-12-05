import Snowfall from '../Snowfall/Snowfall';
import SleighCanvas from './SleighCanvas';
import Clouds from './Clouds';
import './Scene.css';

export default function Scene() {
  return (
    <div className="santa-scene" aria-hidden="true">
      <div className="sky-bg">
        <div className="sky-stars" />
        <div className="waning-crescent" />
      </div>

      <SleighCanvas />

      <Clouds />

      <Snowfall />

      {/* Уменьшенная стена из ёлок на фоне */}
      <div className="pine-wall">
        {Array.from({ length: 22 }).map((_, idx) => (
          <div key={idx} className={`pine pine--${idx % 3}`} />
        ))}
      </div>
    </div>
  );
}
