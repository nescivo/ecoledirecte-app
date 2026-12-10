// Indicateur « compte démo actif » de l'onglet, séparé du client démo (chargé seulement si besoin).
export const DEMO_FLAG = 'ed-demo';

export const demoActive = () => {
  try {
    return sessionStorage.getItem(DEMO_FLAG) === '1';
  } catch {
    return false;
  }
};

export const forgetDemo = () => {
  try {
    sessionStorage.removeItem(DEMO_FLAG);
  } catch {
    /* ignoré */
  }
};

export const loadDemo = () => import('./demo').then((m) => new m.DemoClient());
