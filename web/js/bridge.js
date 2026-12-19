// Talks to the Mac side. In a plain browser (development only) it uses an in-memory stand-in
// that is not part of the app bundle.
const handler = window.webkit?.messageHandlers?.ephemeris;
export const isNative = !!handler;
let stand = null;

export async function call(action, args = {}) {
  try {
    if (handler) return await handler.postMessage({ action, args });
    stand ??= await import('/dev/mock.js');
    return structuredClone(await stand.call(action, structuredClone(args)));
  } catch (e) {
    throw new Error(String(e?.message ?? e));
  }
}

export const assetUrl = path => (isNative ? `ephemeris://vault/${path.split('/').map(encodeURIComponent).join('/')}` : null);
// A picture of the first page of a document, made by Quick Look on the Mac.
export const thumbUrl = path => (isNative ? `ephemeris://thumb/${path.split('/').map(encodeURIComponent).join('/')}` : null);
