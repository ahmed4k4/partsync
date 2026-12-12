// TEAM P03 | STEP P03-017 | Review this file, then remove this marker only.
import { Component } from 'react';
import { HeroSceneStatic } from './HeroSceneStatic';
import { markSceneContextLost } from '@/hooks/useSceneCapability';
export class SceneErrorBoundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error) {
    // One line, deliberately: a lost GPU context is a device fact, not a bug to
    // investigate from a screenshot of console noise.
    console.warn('[partsync] 3D hero disabled — falling back to the static render.', error.message);
    // Remember the failure for the rest of the session (Module 4). Without
    // this the scene is re-mounted on every navigation and on every re-render
    // of the hero, so a driver that cannot create a context throws again and
    // again — which is what a phone with WebGL disabled by its browser did.
    markSceneContextLost();
    this.props.onError?.(error);
  }
  render() {
    if (this.state.error) return <HeroSceneStatic className="h-full w-full" />;
    return this.props.children;
  }
}
export default SceneErrorBoundary;
