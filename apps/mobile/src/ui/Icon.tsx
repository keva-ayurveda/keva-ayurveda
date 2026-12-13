import {
  ArrowRight,
  BadgePercent,
  Bell,
  Calendar,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleX,
  Clock,
  CreditCard,
  FileText,
  FlaskConical,
  Heart,
  HeartPulse,
  Hospital,
  House,
  Image as ImageIcon,
  Info,
  Leaf,
  Lock,
  LogOut,
  Mail,
  MapPin,
  MessageCircle,
  Minus,
  Navigation,
  Package,
  Pencil,
  Phone,
  Pill,
  Plus,
  Receipt,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Sprout,
  Star,
  Stethoscope,
  Store,
  Sun,
  Moon,
  Tag,
  Trash,
  TriangleAlert,
  Truck,
  Upload,
  User,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react-native';
import { useTheme } from '../theme';
import type { ColorRoles } from '../theme';

/** The app's icon vocabulary. Screens name an icon; the set behind it can change in one place. */
const ICONS = {
  arrowRight: ArrowRight,
  offer: BadgePercent,
  bell: Bell,
  calendar: Calendar,
  camera: Camera,
  check: Check,
  chevronDown: ChevronDown,
  back: ChevronLeft,
  chevronRight: ChevronRight,
  success: CircleCheck,
  error: CircleX,
  clock: Clock,
  card: CreditCard,
  document: FileText,
  lab: FlaskConical,
  heart: Heart,
  care: HeartPulse,
  clinic: Hospital,
  home: House,
  image: ImageIcon,
  info: Info,
  leaf: Leaf,
  lock: Lock,
  logout: LogOut,
  mail: Mail,
  pin: MapPin,
  chat: MessageCircle,
  minus: Minus,
  locate: Navigation,
  package: Package,
  edit: Pencil,
  phone: Phone,
  medicine: Pill,
  plus: Plus,
  receipt: Receipt,
  search: Search,
  settings: Settings,
  shield: ShieldCheck,
  bag: ShoppingBag,
  mobile: Smartphone,
  sparkle: Sparkles,
  sprout: Sprout,
  star: Star,
  doctor: Stethoscope,
  store: Store,
  sun: Sun,
  moon: Moon,
  tag: Tag,
  trash: Trash,
  warning: TriangleAlert,
  truck: Truck,
  upload: Upload,
  user: User,
  wallet: Wallet,
  close: X,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICONS;

export type IconTone = keyof Pick<
  ColorRoles,
  'text' | 'textMuted' | 'textOnPrimary' | 'textInverse' | 'accent' | 'accentText' | 'danger' | 'success' | 'warning' | 'primary'
>;

export interface IconProps {
  name: IconName;
  size?: number;
  tone?: IconTone;
  /** Overrides tone, for icons inside a component that already resolved its colour. */
  color?: string;
  strokeWidth?: number;
}

export function Icon({ name, size, tone = 'text', color, strokeWidth = 1.8 }: IconProps) {
  const t = useTheme();
  const Cmp = ICONS[name];
  return <Cmp size={size ?? t.size.icon} color={color ?? t.colors[tone]} strokeWidth={strokeWidth} />;
}
