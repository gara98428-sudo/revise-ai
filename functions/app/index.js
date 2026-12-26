import { serveSpa } from '../_spa.js';

export function onRequest(context) {
  return serveSpa(context);
}
