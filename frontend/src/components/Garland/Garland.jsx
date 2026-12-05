import './Garland.css';

const colors = [
  { light: '#ff6575', edge: '#b82742' },
  { light: '#ffc858', edge: '#ad6419' },
  { light: '#57e3ab', edge: '#168362' },
  { light: '#83c5ff', edge: '#406bb0' },
];

export default function Garland({ count = 12 }) {
  return (
    <div className="garland" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => {
        const { light, edge } = colors[index % colors.length];
        const position = (index + .5) / count;
        return (
          <span
            key={index}
            className="garland__bulb"
            style={{
              '--bulb-light': light,
              '--bulb-edge': edge,
              '--bulb-delay': -index * .24 + 's',
              '--bulb-drop': Math.sin(Math.PI * position) * 7 + 'px',
            }}
          >
            <span className="garland__light" />
          </span>
        );
      })}
    </div>
  );
}
