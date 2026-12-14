// Bridge to the Electron desktop app (exposed by electron/preload.js). In a normal browser these
// functions fall back to the browser's own behaviour.
const bridge = typeof window !== 'undefined' ? window.gramsheba : undefined;
export const isDesktop = Boolean(bridge);
export async function printPage() { if (bridge) return bridge.print(); window.print(); return { ok: true }; }
export async function savePdf(filename) {
  if (bridge) return bridge.savePdf(filename);
  window.print(); // browsers offer "Save as PDF" in the print dialog
  return { ok: true, viaPrintDialog: true };
}
export const appInfo = () => (bridge ? bridge.info() : Promise.resolve(null));
export const openDataFolder = () => (bridge ? bridge.openDataFolder() : Promise.resolve({ ok: false }));
