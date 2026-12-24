import {
  Activity,
  Bell,
  Bot,
  Brain,
  CheckSquare,
  Cpu,
  Crown,
  FileSpreadsheet,
  FlaskConical,
  KeyRound,
  LayoutDashboard,
  Lock,
  MessageSquare,
  ServerCog,
  Settings,
  Shield,
  ShieldCheck,
  Sliders,
  Smartphone,
  Tags,
  ToggleRight,
  Users,
  Workflow,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  path: string;
  label: string;
  icon: LucideIcon;
  group: 'Core' | 'AI Engine' | 'Operations' | 'Governance' | 'System' | 'Admin Control';
  description: string;
  adminOnly?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  {
    path: '/',
    label: 'Dashboard',
    icon: LayoutDashboard,
    group: 'Core',
    description: 'System status, active engine, conversations, and task overview',
  },
  {
    path: '/chat',
    label: 'AI Chat',
    icon: MessageSquare,
    group: 'Core',
    description: 'Multi-conversation AI chat workspace and history management',
  },
  {
    path: '/providers',
    label: 'Providers & Keys',
    icon: KeyRound,
    group: 'AI Engine',
    description: 'AI providers, masked credentials, default and fallback routing',
  },
  {
    path: '/playground',
    label: 'API Playground',
    icon: FlaskConical,
    group: 'AI Engine',
    description: 'Test API keys, discover models, inspect real latency & errors',
  },
  {
    path: '/models',
    label: 'Model Manager',
    icon: Cpu,
    group: 'AI Engine',
    description: 'Discovered and manual AI models, capabilities, defaults',
  },
  {
    path: '/ai-config',
    label: 'AI Configuration',
    icon: Sliders,
    group: 'AI Engine',
    description: 'System instructions, temperature, tokens, and fallback rules',
  },
  {
    path: '/tasks',
    label: 'Tasks',
    icon: CheckSquare,
    group: 'Operations',
    description: 'Pending, scheduled, and finished task workflows',
  },
  {
    path: '/automations',
    label: 'Automations',
    icon: Workflow,
    group: 'Operations',
    description: 'Authorized trigger rules, schedules, and execution history',
  },
  {
    path: '/excel',
    label: 'Excel Center',
    icon: FileSpreadsheet,
    group: 'Operations',
    description: 'OpenPyXL exports and validated configuration imports',
  },
  {
    path: '/analytics',
    label: 'Analytics',
    icon: Activity,
    group: 'Governance',
    description: 'Measurable usage counts, test history, errors, and latency',
  },
  {
    path: '/notifications',
    label: 'Notifications',
    icon: Bell,
    group: 'Governance',
    description: 'Provider alerts, key errors, security and task notices',
  },
  {
    path: '/privacy',
    label: 'Privacy Center',
    icon: ShieldCheck,
    group: 'Governance',
    description: 'Consents, data retention, export, and account deletion',
  },
  {
    path: '/security',
    label: 'Security Center',
    icon: Lock,
    group: 'Governance',
    description: 'MFA, active sessions, login history, and audit logs',
  },
  {
    path: '/devices',
    label: 'Devices (Prep)',
    icon: Smartphone,
    group: 'System',
    description: 'Future Flutter device pairing preparation (not connected)',
  },
  {
    path: '/settings',
    label: 'Settings',
    icon: Settings,
    group: 'System',
    description: 'Account, theme, language, retention, and sync preferences',
  },
  {
    path: '/subscription',
    label: 'Subscription',
    icon: Crown,
    group: 'System',
    description: 'Active plan, trial countdown, quotas, and payment history',
  },
  {
    path: '/memory',
    label: 'Personal Memory',
    icon: Brain,
    group: 'AI Engine',
    description: 'Isolated user preferences and persistent AI memory context',
  },
  {
    path: '/admin',
    label: 'Admin Dashboard',
    icon: Shield,
    group: 'Admin Control',
    description: 'Platform users, subscriptions, revenue, and provider health',
    adminOnly: true,
  },
  {
    path: '/admin/users',
    label: 'User Directory',
    icon: Users,
    group: 'Admin Control',
    description: 'Manage accounts, assign/extend plans, suspend/reactivate',
    adminOnly: true,
  },
  {
    path: '/admin/subscriptions',
    label: 'Plans & Billing',
    icon: Tags,
    group: 'Admin Control',
    description: 'Configure Free/Pro/Premium quotas, pricing, and refunds',
    adminOnly: true,
  },
  {
    path: '/admin/providers',
    label: 'Global Providers',
    icon: ServerCog,
    group: 'Admin Control',
    description: 'Admin-managed provider credentials and model tier access',
    adminOnly: true,
  },
  {
    path: '/admin/controls',
    label: 'App Controls',
    icon: ToggleRight,
    group: 'Admin Control',
    description: 'Maintenance mode, emergency AI stop, announcements & audit log',
    adminOnly: true,
  },
];

export const NAV_GROUPS: NavItem['group'][] = [
  'Core',
  'AI Engine',
  'Operations',
  'Governance',
  'System',
  'Admin Control',
];

export const BRAND_ICON = Bot;
