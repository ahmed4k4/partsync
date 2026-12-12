// TEAM P03 | STEP P03-049 | Review this file, then remove this marker only.
import { Cpu, Fan, HardDrive, MemoryStick, Box, Plug, CircuitBoard, MonitorPlay } from 'lucide-react';
/** Canonical build order — also the order of the builder sidebar. */
export const CATEGORIES = [
  {
    id: 'cpu',
    label: 'Processor',
    shortLabel: 'CPU',
    icon: Cpu,
    description: 'Headroom for gaming, compiling and AI workloads',
    tone: 'primary',
  },
  {
    id: 'motherboard',
    label: 'Motherboard',
    shortLabel: 'Board',
    icon: CircuitBoard,
    description: 'Socket, chipset and expansion for your platform',
    tone: 'accent',
  },
  {
    id: 'gpu',
    label: 'Graphics Card',
    shortLabel: 'GPU',
    icon: MonitorPlay,
    description: 'Frames per second and AI inference throughput',
    tone: 'secondary',
  },
  {
    id: 'ram',
    label: 'Memory',
    shortLabel: 'RAM',
    icon: MemoryStick,
    description: 'Capacity and speed for heavy multi-tasking',
    tone: 'success',
  },
  {
    id: 'storage',
    label: 'Storage',
    shortLabel: 'SSD',
    icon: HardDrive,
    description: 'Fast NVMe for games, projects and model weights',
    tone: 'warning',
  },
  {
    id: 'psu',
    label: 'Power Supply',
    shortLabel: 'PSU',
    icon: Plug,
    description: 'Clean, quiet headroom above your peak draw',
    tone: 'danger',
  },
  {
    id: 'case',
    label: 'Case',
    shortLabel: 'Case',
    icon: Box,
    description: 'Airflow, clearance and the look of the build',
    tone: 'primary',
  },
  {
    id: 'cooling',
    label: 'Cooling',
    shortLabel: 'Cooling',
    icon: Fan,
    description: 'Keep boost clocks high and the build quiet',
    tone: 'accent',
  },
];
export const CATEGORY_MAP = CATEGORIES.reduce((acc, meta) => {
  acc[meta.id] = meta;
  return acc;
}, {});
export const USE_CASES = [
  { id: 'gaming', label: 'Gaming', description: 'High refresh 1440p / 4K play', gpuBias: 0.42 },
  { id: 'ai', label: 'AI & ML', description: 'Local LLMs, training, inference', gpuBias: 0.5 },
  { id: 'editing', label: 'Video Editing', description: 'Timeline scrubbing, 4K/8K exports', gpuBias: 0.35 },
  { id: 'programming', label: 'Programming', description: 'Compiles, containers, IDEs', gpuBias: 0.2 },
  { id: 'workstation', label: 'Workstation', description: 'CAD, simulation, rendering', gpuBias: 0.4 },
  { id: 'streaming', label: 'Streaming', description: 'Encode while you play', gpuBias: 0.38 },
];
export const USE_CASE_MAP = USE_CASES.reduce((acc, meta) => {
  acc[meta.id] = meta;
  return acc;
}, {});
/* -------------------------------------------------------------------------- */
/*  Currency                                                                   */
/* -------------------------------------------------------------------------- */
/**
 * Egypt is the target market: every price in the UI is EGP.
 *
 * All persisted component prices and live retailer offers must be normalized to EGP
 * before they reach the UI or AI tools. Legacy rows are converted by the
 * repair migration (`010_price_units.sql`) using `USD_EGP_RATE`.
 */
export const CURRENCY = 'EGP';
/* -------------------------------------------------------------------------- */
/*  Presets                                                                    */
/* -------------------------------------------------------------------------- */
/** Budget presets, all denominated in Egyptian pounds (EGP). */
export const BUDGET_PRESETS = [50_000, 75_000, 100_000, 150_000, 225_000];
export const RESOLUTIONS = ['1080p', '1440p', '4K'];
export const APP_NAME = 'partsync';
