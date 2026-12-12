// TEAM P03 | STEP P03-039 | Review this file, then remove this marker only.
import { useEffect, useState } from 'react';
/**
 * Set for the rest of the session once a GPU context has been lost.
 *
 * The context-loss event fires on the canvas, not the page, so it cannot be
 * caught by a React boundary on its own — and re-mounting the scene after a loss
 * usually just loses it again (the driver is in a bad state). Once seen, every
 * later visit in this tab renders the static image.
 */
let contextLostForSession = false;
export function markSceneContextLost() {
    contextLostForSession = true;
}
function detect() {
    if (typeof window === 'undefined')
        return { use3d: false, pending: true, reason: 'no-webgl' };
    if (contextLostForSession)
        return { use3d: false, pending: false, reason: 'context-lost' };
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        return { use3d: false, pending: false, reason: 'reduced-motion' };
    }
    const nav = navigator;
    const cores = nav.hardwareConcurrency ?? 4;
    const memory = nav.deviceMemory ?? 8;
    // Probe WebGL once. A throw or null context means the scene cannot run.
    let hasWebGl = false;
    try {
        const canvas = document.createElement('canvas');
        hasWebGl = Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
    }
    catch {
        hasWebGl = false;
    }
    if (!hasWebGl)
        return { use3d: false, pending: false, reason: 'no-webgl' };
    if (window.innerWidth < 768)
        return { use3d: false, pending: false, reason: 'mobile' };
    if (cores <= 4 || memory <= 4)
        return { use3d: false, pending: false, reason: 'low-end' };
    return { use3d: true, pending: false, reason: 'desktop' };
}
export function useSceneCapability() {
    // Start `pending` so the server/first paint shows nothing rather than the
    // heavy variant, then resolve in an effect (matchMedia is not SSR-safe).
    const [capability, setCapability] = useState({
        use3d: false,
        pending: true,
        reason: 'no-webgl',
    });
    useEffect(() => {
        setCapability(detect());
    }, []);
    return capability;
}
export default useSceneCapability;
