// Stands in for client/js/idb.js: the same four calls on a Map, so that nothing waits for a real database.
// page.js puts the seed's saved entries in it before the app loads.
const db = window.fuzzDb;
export const get = async k => structuredClone(db.get(k));
export const set = async (k, v) => { db.set(k, structuredClone(v)); };
export const del = async k => { db.delete(k); };
export const clear = async () => { db.clear(); };
