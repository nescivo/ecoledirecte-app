// "Demo account active" flag for the tab, separate from the demo client (loaded only when needed).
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
    /* ignored */
  }
};

export const loadDemo = () => import('./demo').then((m) => new m.DemoClient());
