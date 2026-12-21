import { useCallback, useEffect, useState } from 'react';
import type { DevoirResume, EDClient, Mailbox } from './api/ed';
import { KID_COLORS, useToast } from './ui';

type Devoirs = Record<string, DevoirResume[]>;

// If EcoleDirecte refuses to check homework (e.g. parent account), checkmarks are kept on the device.
const LOCAL_ONLY_KEY = 'ed-hw-local-only';
const localKey = (eleveId: number) => `ed-hw-local:${eleveId}`;

function readLocal(eleveId: number): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(localKey(eleveId)) ?? '{}');
  } catch {
    return {};
  }
}
function writeLocal(eleveId: number, id: number, fait: boolean) {
  try {
    const o = readLocal(eleveId);
    o[id] = fait;
    localStorage.setItem(localKey(eleveId), JSON.stringify(o));
  } catch {
    /* storage unavailable */
  }
}
const isLocalOnly = (client: EDClient) => {
  try {
    return !client.isDemo && localStorage.getItem(`${LOCAL_ONLY_KEY}:${client.account?.id}`) === '1';
  } catch {
    return false;
  }
};
const setLocalOnly = (client: EDClient) => {
  try {
    localStorage.setItem(`${LOCAL_ONLY_KEY}:${client.account?.id}`, '1');
  } catch {
    /* ignored */
  }
};

/**
 * A student's homework + "mark as done" action:
 * immediate (optimistic) update, can be undone.
 * If EcoleDirecte refuses (possible with parent accounts), the checkmark is kept on the device.
 */
export function useDevoirs(client: EDClient, eleveId: number) {
  const [state, setState] = useState<{ data?: Devoirs; error?: string; loading: boolean }>({ loading: true });
  const [pending, setPending] = useState<Set<number>>(new Set());
  const toast = useToast();

  useEffect(() => {
    let alive = true;
    setState({ loading: true });
    client.devoirs(eleveId).then(
      (raw) => {
        if (!alive) return;
        const data: Devoirs = structuredClone(raw);
        const local = isLocalOnly(client) ? readLocal(eleveId) : {};
        for (const list of Object.values(data)) for (const d of list) if (d.idDevoir in local) d.effectue = local[d.idDevoir];
        setState({ data, loading: false });
      },
      (e) => alive && setState({ error: e?.message ?? String(e), loading: false }),
    );
    return () => {
      alive = false;
    };
  }, [client, eleveId]);

  const apply = (id: number, fait: boolean) =>
    setState((s) => {
      if (!s.data) return s;
      const data: Devoirs = {};
      for (const [k, list] of Object.entries(s.data)) data[k] = list.map((d) => (d.idDevoir === id ? { ...d, effectue: fait } : d));
      return { ...s, data };
    });

  const toggle = useCallback(
    async function run(d: DevoirResume, fait = !d.effectue, silent = false) {
      apply(d.idDevoir, fait);
      const undo = { label: 'Annuler', run: () => run(d, !fait, true) };
      const label = fait ? `${d.matiere} : fait ✓` : `${d.matiere} : à faire`;

      if (isLocalOnly(client)) {
        writeLocal(eleveId, d.idDevoir, fait);
        if (!silent) toast({ text: label, tone: 'ok', action: undo });
        return;
      }

      setPending((p) => new Set(p).add(d.idDevoir));
      try {
        await client.setDevoirFait(eleveId, d.idDevoir, fait);
        if (!silent) toast({ text: label, tone: 'ok', action: undo });
      } catch (e: any) {
        const code = e?.code;
        if (code === 520 || code === 525 || code === 502 || code === 0 || code === undefined) {
          // Session expired or network error: revert.
          apply(d.idDevoir, !fait);
          toast({ text: `Impossible de mettre à jour : ${e?.message ?? e}`, tone: 'error' });
        } else {
          // EcoleDirecte refuses the action for this account: track it on the device.
          setLocalOnly(client);
          writeLocal(eleveId, d.idDevoir, fait);
          toast({ text: 'EcoleDirecte ne permet pas de cocher depuis ce compte : le suivi est enregistré sur cet appareil.', tone: 'ok', action: undo });
        }
      } finally {
        setPending((p) => {
          const n = new Set(p);
          n.delete(d.idDevoir);
          return n;
        });
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [client, eleveId, toast],
  );

  return { ...state, toggle, pending };
}

/** A child's identity color (based on their position in the account). */
/** True if the media query matches (follows screen size changes). */
export function useMedia(query: string) {
  const [match, setMatch] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const update = () => setMatch(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, [query]);
  return match;
}

export function kidColor(client: EDClient, eleveId?: number) {
  const i = client.students().findIndex((s) => s.id === eleveId);
  return i >= 0 ? KID_COLORS[i % KID_COLORS.length] : undefined;
}

/** Label and color of a mailbox ("Famille", "Léo"…). */
export function boxInfo(client: EDClient, boxes: Mailbox[], key?: string) {
  const b = boxes.find((x) => x.key === key);
  if (!b) return undefined;
  return { label: b.kind === 'famille' ? 'Famille' : b.label, color: b.kind === 'eleve' ? kidColor(client, b.eleveId) : undefined };
}
