// One preparation clock for server simulation, prediction and the authored pose.
export const REVOLVER_LOWER_TIME = .1;
export const revolverLead = (w, ads) => w.id === 'revolver' && ads < .999 ? REVOLVER_LOWER_TIME : 0;
