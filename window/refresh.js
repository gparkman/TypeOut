let steps = [];
export const setRefreshSteps = list => { steps = list; };
export function refresh() { for (const step of steps) step(); }
