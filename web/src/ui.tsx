import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';

// ---------- Icônes (traits 1.75px, style iOS / Lucide-like, dessinées ici) ----------

const PATHS: Record<string, ReactNode> = {
  home: (
    <>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5" />
    </>
  ),
  chart: (
    <>
      <path d="M4 20V10" />
      <path d="M10 20V4" />
      <path d="M16 20v-7" />
      <path d="M22 20H2" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="4.5" width="18" height="16.5" rx="3" />
      <path d="M3 9.5h18M8 2.5v4M16 2.5v4" />
    </>
  ),
  book: (
    <>
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5v-15Z" />
      <path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5" />
      <path d="M9 8h7" />
    </>
  ),
  mail: (
    <>
      <rect x="2.5" y="4.5" width="19" height="15" rx="3" />
      <path d="m3.5 6.5 8.5 6.5 8.5-6.5" />
    </>
  ),
  logout: (
    <>
      <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" />
      <path d="M10 16 6 12l4-4M6 12h10" />
    </>
  ),
  left: <path d="m15 18-6-6 6-6" />,
  right: <path d="m9 18 6-6-6-6" />,
  down: <path d="m6 9 6 6 6-6" />,
  inbox: (
    <>
      <path d="M22 12h-6l-2 3h-4l-2-3H2" />
      <path d="M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1Z" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 11a8 8 0 0 0-14.9-3.9L3 9.5" />
      <path d="M3 4v5.5h5.5" />
      <path d="M4 13a8 8 0 0 0 14.9 3.9L21 14.5" />
      <path d="M21 20v-5.5h-5.5" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  pin: (
    <>
      <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </>
  ),
  eye: (
    <>
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  eyeOff: (
    <>
      <path d="M3 3l18 18" />
      <path d="M10.6 5.1A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.1 3.9M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </>
  ),
  alert: (
    <>
      <path d="M12 3 2 20h20L12 3Z" />
      <path d="M12 10v4M12 17h.01" />
    </>
  ),
  sparkle: (
    <>
      <path d="M12 3v4M12 17v4M3 12h4M17 12h4" />
      <path d="m6 6 2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6" />
    </>
  ),
  lock: (
    <>
      <rect x="4" y="10.5" width="16" height="10.5" rx="2.5" />
      <path d="M8 10.5V7a4 4 0 0 1 8 0v3.5" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.9 7.5-9.5V6L12 3Z" />
      <path d="m8.8 12 2.3 2.3 4.2-4.6" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </>
  ),
  paperclip: <path d="m21 11.5-8.6 8.6a5 5 0 0 1-7-7l8.6-8.6a3.3 3.3 0 0 1 4.7 4.7L10 17.9a1.7 1.7 0 0 1-2.3-2.3l8-8" />,
  flag: (
    <>
      <path d="M5 21V4" />
      <path d="M5 4h11l-2 4 2 4H5" />
    </>
  ),
  file: (
    <>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" />
      <path d="M14 3v5h5M9 13h6M9 17h4" />
    </>
  ),
  download: (
    <>
      <path d="M12 4v11" />
      <path d="m7 10.5 5 5 5-5" />
      <path d="M5 20h14" />
    </>
  ),
  grid: (
    <>
      <rect x="4" y="4" width="6.5" height="6.5" rx="1.5" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" />
    </>
  ),
  more: (
    <>
      <circle cx="5.5" cy="12" r="1.3" />
      <circle cx="12" cy="12" r="1.3" />
      <circle cx="18.5" cy="12" r="1.3" />
    </>
  ),
  folder: <path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-10Z" />,
  link: (
    <>
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </>
  ),
  award: (
    <>
      <circle cx="12" cy="9" r="5.5" />
      <path d="m8.5 13.5-1.5 7 5-2.5 5 2.5-1.5-7" />
    </>
  ),
  clipboard: (
    <>
      <rect x="5" y="4.5" width="14" height="16.5" rx="2" />
      <path d="M9 4.5V3.5h6v1M9 11h6M9 15h4" />
    </>
  ),
  utensils: (
    <>
      <path d="M7 3v8M4.5 3v5a2.5 2.5 0 0 0 5 0V3M7 11v10" />
      <path d="M17 21V3c-2 1-3.5 3.5-3.5 7v3H17" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8.5" r="3.5" />
      <path d="M3 20c.6-3.4 3-5.5 6-5.5s5.4 2.1 6 5.5" />
      <path d="M16 5.2a3.5 3.5 0 0 1 0 6.6M18 14.8c1.6.8 2.6 2.6 3 5.2" />
    </>
  ),
  cloud: <path d="M7 19a4.5 4.5 0 0 1-.6-9 6 6 0 0 1 11.6 1.5A3.8 3.8 0 0 1 17.5 19H7Z" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.5M12 7.6v.1" />
    </>
  ),
  bell: (
    <>
      <path d="M6 8.5a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 14.5 6 8.5Z" />
      <path d="M10 20a2.2 2.2 0 0 0 4 0" />
    </>
  ),
  bellOff: (
    <>
      <path d="M8.7 3.6A6 6 0 0 1 18 8.5c0 2.6.5 4.4 1 5.6M17 16H3.5S6 14.5 6 8.5c0-.6.1-1.2.3-1.8" />
      <path d="M10 20a2.2 2.2 0 0 0 4 0M3 3l18 18" />
    </>
  ),
  printer: (
    <>
      <path d="M7 8V3h10v5" />
      <rect x="3" y="8" width="18" height="9" rx="2" />
      <path d="M7 14h10v7H7z" />
    </>
  ),
  calendarPlus: (
    <>
      <rect x="3" y="4.5" width="18" height="16.5" rx="3" />
      <path d="M3 9.5h18M8 2.5v4M16 2.5v4M12 12.5v5M9.5 15h5" />
    </>
  ),
  keyboard: (
    <>
      <rect x="2.5" y="6" width="19" height="12" rx="2.5" />
      <path d="M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M8 14h8" />
    </>
  ),
  calculator: (
    <>
      <rect x="4.5" y="2.5" width="15" height="19" rx="2.5" />
      <path d="M8 6.5h8M8 11h.01M12 11h.01M16 11h.01M8 14.5h.01M12 14.5h.01M16 14.5h.01M8 18h4M16 18h.01" />
    </>
  ),
};

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}

// ---------- États de chargement / vide / erreur ----------

export function Skeleton({ rows = 3, card = true }: { rows?: number; card?: boolean }) {
  const content = (
    <div className="skeleton-group" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton" style={{ width: `${90 - ((i * 17) % 40)}%` }} />
      ))}
    </div>
  );
  return (
    <div role="status" aria-label="Chargement">
      {card ? <div className="card">{content}</div> : content}
    </div>
  );
}

export function Empty({ icon, title, text }: { icon: IconName; title: string; text?: string }) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <Icon name={icon} size={28} />
      </div>
      <strong>{title}</strong>
      {text && <p className="muted">{text}</p>}
    </div>
  );
}

export function ErrorBox({ message }: { message: string }) {
  return (
    <div className="error-box" role="alert">
      <Icon name="alert" />
      <span>{message}</span>
    </div>
  );
}

// ---------- Divers ----------

export function initials(name: string) {
  return name
    .replace(/^(M\.|Mme|Mlle|Mr)\s+/i, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');
}

/** Pastille d'initiales. `color` = couleur d'identité (enfant) ; sinon teinte dérivée du nom. */
export function Avatar({ name, size = 40, color }: { name: string; size?: number; color?: string }) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
  return (
    <span
      className={`avatar ${color ? 'avatar-kid' : ''}`}
      style={{ width: size, height: size, fontSize: size * 0.38, ['--h' as string]: h, ...(color ? { ['--kid' as string]: color } : {}) }}
    >
      {initials(name) || '?'}
    </span>
  );
}

export const num = (s?: string | number) => (typeof s === 'number' ? s : s ? parseFloat(s.replace(',', '.')) : NaN);
export const fmtAvg = (n?: number) => (n === undefined || isNaN(n) ? '–' : n.toFixed(2).replace('.', ','));

/** Niveau d'une note ramenée sur 20 — toujours affiché avec la valeur, jamais la couleur seule. */
export function tier(on20: number): 'top' | 'good' | 'mid' | 'low' | 'none' {
  if (isNaN(on20)) return 'none';
  if (on20 >= 16) return 'top';
  if (on20 >= 12) return 'good';
  if (on20 >= 10) return 'mid';
  return 'low';
}

export function parseDate(s: string) {
  return new Date(s.replace(' ', 'T'));
}

export function isoDay(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** "Aujourd'hui", "Demain", "Hier", sinon "jeudi 12 décembre". */
export function relDay(s: string) {
  const day = s.slice(0, 10);
  const today = new Date();
  const t = isoDay(today);
  const tomorrow = isoDay(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1));
  const yesterday = isoDay(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1));
  if (day === t) return "Aujourd'hui";
  if (day === tomorrow) return 'Demain';
  if (day === yesterday) return 'Hier';
  return parseDate(day).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
}

export function shortDate(s: string) {
  return parseDate(s).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

/**
 * Mini-courbe d'évolution (une seule série, une teinte, trait 2px, dernier point marqué).
 * Chaque point a une infobulle native (valeur + date).
 */
export function Sparkline({
  points,
  width = 96,
  height = 32,
}: {
  points: { value: number; label: string }[];
  width?: number;
  height?: number;
}) {
  if (points.length < 2) return <span className="spark-empty" style={{ width, height }} />;
  const pad = 5;
  const xs = (i: number) => pad + (i * (width - 2 * pad)) / (points.length - 1);
  // Échelle resserrée sur les notes de l'élève (±2 pts, bornée à 0–20) pour que la tendance se lise.
  const vals = points.map((p) => p.value);
  const lo = Math.max(0, Math.min(...vals) - 2);
  const hi = Math.min(20, Math.max(...vals) + 2);
  const ys = (v: number) => height - pad - ((v - lo) / (hi - lo || 1)) * (height - 2 * pad);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${xs(i).toFixed(1)},${ys(p.value).toFixed(1)}`).join(' ');
  const last = points[points.length - 1];
  return (
    <svg className="spark" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Évolution : ${points.map((p) => p.value.toFixed(1)).join(', ')}`}>
      {lo < 10 && hi > 10 && <line x1={pad} x2={width - pad} y1={ys(10)} y2={ys(10)} className="spark-ref" />}
      <path d={d} className="spark-line" />
      {points.map((p, i) => (
        <circle key={i} cx={xs(i)} cy={ys(p.value)} r={8} className="spark-hit">
          <title>{p.label}</title>
        </circle>
      ))}
      <circle cx={xs(points.length - 1)} cy={ys(last.value)} r={4} className="spark-dot" />
    </svg>
  );
}

/** Jauge circulaire pour la moyenne générale (0–20). */
export function Ring({ value, size = 120 }: { value: number; size?: number }) {
  const r = size / 2 - 8;
  const c = 2 * Math.PI * r;
  const pct = isNaN(value) ? 0 : Math.max(0, Math.min(1, value / 20));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className={`ring tier-${tier(value)}`} aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={r} className="ring-track" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        className="ring-value"
        strokeDasharray={`${c * pct} ${c}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
    </svg>
  );
}

// ---------- Identité des enfants ----------

/** Couleur d'identité par enfant (ordre fixe ; toujours accompagnée du prénom). */
// Couleurs assez foncées pour un texte blanc lisible (contraste AA).
export const KID_COLORS = ['#5652f0', '#c92f68', '#0f766e', '#b45309'];

export function Tag({ label, color }: { label: string; color?: string }) {
  return (
    <span className="tag" style={color ? { ['--tag' as string]: color } : undefined}>
      <i aria-hidden="true" />
      {label}
    </span>
  );
}

// ---------- Case à cocher animée ----------

export function Check({ checked, onChange, label, busy }: { checked: boolean; onChange: () => void; label: string; busy?: boolean }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      className={`checkbox ${checked ? 'on' : ''} ${busy ? 'busy' : ''}`}
      onClick={(e) => {
        e.stopPropagation();
        onChange();
      }}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="m5 12.5 4.5 4.5L19 7.5" />
      </svg>
    </button>
  );
}

// ---------- Notifications (toasts) ----------


interface ToastItem {
  id: number;
  text: string;
  tone?: 'ok' | 'error';
  action?: { label: string; run: () => void };
}

const ToastCtx = createContext<(t: Omit<ToastItem, 'id'>) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);
  const show = useCallback((t: Omit<ToastItem, 'id'>) => {
    const id = ++seq.current;
    setItems((list) => [...list.slice(-2), { ...t, id }]);
    setTimeout(() => setItems((list) => list.filter((x) => x.id !== id)), t.action ? 5000 : 3200);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.tone ?? ''}`}>
            <Icon name={t.tone === 'error' ? 'alert' : 'check'} size={18} />
            <span>{t.text}</span>
            {t.action && (
              <button
                onClick={() => {
                  t.action!.run();
                  setItems((list) => list.filter((x) => x.id !== t.id));
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
