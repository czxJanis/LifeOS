import { transact } from '../store.js';

/** Persist a synchronous API mutation before Express sends its JSON response. */
export function writeJSON(action) {
  return (req, res) => res.json(transact(context => action(req, context)));
}
