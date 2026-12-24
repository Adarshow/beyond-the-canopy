import {
  Activity, ArrowDownToLine, ArrowRight, ArrowUpRight, AudioLines, Bell, Binoculars,
  Calendar, Camera, ChartColumn, Check, CheckCheck, ChevronDown, ChevronLeft, ChevronRight,
  CircleCheck, CircleHelp, Clock, Database, Download, Ellipsis, FileCheck, FileText,
  Filter, Folder, Globe, Image, ImageOff, Layers, LayoutDashboard, Leaf, LoaderCircle,
  MapPin, Menu, Mic, Minus, Network, PanelLeftClose, PawPrint, Play, Plus, Radar,
  RefreshCw, Search, Settings, ShieldCheck, SlidersHorizontal, Sparkles, TreePine,
  TriangleAlert, Upload, User, Volume2, X, type LucideIcon,
} from "lucide-react";

const icons: Record<string, LucideIcon> = {
  grid_view: LayoutDashboard, biotech: Binoculars, graphic_eq: AudioLines,
  photo_camera: Camera, travel_explore: Sparkles, hub: Network, forest: TreePine,
  radar: Radar, dataset: Database, lab_profile: FileText, settings: Settings,
  menu: Menu, close: X, dock_to_left: PanelLeftClose, search: Search,
  database: Database, manage_accounts: User, upload: Upload, download: Download,
  summarize: FileText, fact_check: FileCheck, check_circle: CircleCheck, check: Check,
  verified: ShieldCheck, verified_user: ShieldCheck, warning: TriangleAlert,
  arrow_forward: ArrowRight, arrow_outward: ArrowUpRight, arrow_downward: ArrowDownToLine,
  expand_more: ChevronDown, chevron_right: ChevronRight, chevron_left: ChevronLeft,
  refresh: RefreshCw, add: Plus, remove: Minus, folder: Folder, image: Image,
  image_not_supported: ImageOff, no_photography: ImageOff, my_location: MapPin,
  location_on: MapPin, pets: PawPrint, scatter_plot: ChartColumn, query_stats: Activity,
  schedule: Clock, hourglass_top: LoaderCircle, filter_list: Filter, tune: SlidersHorizontal,
  more_horiz: Ellipsis, notifications: Bell, eco: Leaf, public: Globe, layers: Layers,
  calendar_month: Calendar, play_arrow: Play, mic: Mic, volume_up: Volume2,
  done_all: CheckCheck, air: Volume2, analytics: ChartColumn, auto_awesome: Sparkles,
  bolt: Activity, error: TriangleAlert, progress_activity: LoaderCircle, science: Binoculars,
  sensors: Radar, show_chart: Activity, spatial_audio_off: AudioLines,
  arrow_back: ChevronLeft, arrow_drop_down: ChevronDown, calendar_today: Calendar,
  info: CircleHelp, help: CircleHelp, visibility: Binoculars, link: Network,
  open_in_new: ArrowUpRight, trending_up: Activity, water_drop: Leaf, filter_alt: Filter,
  cloud_upload: Upload, delete: X, save: Check, copy_all: Layers, content_copy: Layers,
  play_circle: Play, pause: Minus, stop: X, map: MapPin, description: FileText,
  science_off: CircleHelp, download_done: CheckCheck, history: Clock,

};

export function Icon({ name, className = "" }: { name: string; className?: string }) {
  const Component = icons[name] ?? CircleHelp;
  return <Component aria-hidden="true" strokeWidth={1.65} className={`canopy-icon shrink-0 ${className}`} />;
}
