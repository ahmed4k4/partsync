// TEAM P03 | STEP P03-056 | Review this file, then remove this marker only.
import { LayoutDashboard, LayoutTemplate, MessageSquareCode, Search, Sparkles, Users, Wrench, } from 'lucide-react';
export const NAV_ITEMS = [
    { labelKey: 'nav.builder', to: '/builder', icon: Wrench, primary: true },
    { labelKey: 'nav.search', to: '/search', icon: Search, primary: true },
    { labelKey: 'nav.smartBuilder', to: '/builder/ai', icon: Sparkles, badge: 'AI' },
    { labelKey: 'nav.advisor', to: '/ai-advisor', icon: MessageSquareCode },
    { labelKey: 'nav.prebuilt', to: '/prebuilt', icon: LayoutTemplate },
    { labelKey: 'nav.community', to: '/community', icon: Users },
    { labelKey: 'nav.dashboard', to: '/dashboard', icon: LayoutDashboard },
];
export const PREBUILT_FILTERS = [
    { id: 'all' },
    { id: 'gaming' },
    { id: 'ai' },
    { id: 'editing' },
    { id: 'programming' },
    { id: 'workstation' },
    { id: 'streaming' },
];
/* -------------------------------------------------------------------------- */
/*  Builder helpers                                                           */
/* -------------------------------------------------------------------------- */
/**
 * Components required for a complete, bootable build.
 *
 * `cooling` is here because a CPU without a cooler does not boot: measured on
 * the live Smart Builder, an AI build came back with 7 parts and no CPU cooler
 * while the page said "All compatible" — the compatibility engine only judges
 * the parts it is given, so a missing slot has to be caught here.
 */
export const ESSENTIAL_CATEGORIES = [
    'cpu',
    'motherboard',
    'ram',
    'psu',
    'storage',
    'case',
    'cooling',
];
export const BUILD_ORDER = [
    'cpu',
    'motherboard',
    'gpu',
    'ram',
    'storage',
    'psu',
    'case',
    'cooling',
];
