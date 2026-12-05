import './Button.css';

export default function Button({
  children,
  variant = 'red', // 'red' | 'green' | 'cream' | 'ghost'
  type = 'button',
  onClick,
  disabled = false,
  className = '',
}) {
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={`santa-btn santa-btn--${variant} ${className}`.trim()}
    >
      {children}
    </button>
  );
}