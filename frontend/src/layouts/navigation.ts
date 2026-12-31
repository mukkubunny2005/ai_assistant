import {
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  CreditCard,
  FileClock,
  HeartPulse,
  Layers,
  LifeBuoy,
  MessageSquare,
  Plug,
  ServerCog,
  Shield,
  ShieldCheck,
  Tags,
  ToggleRight,
  UserCheck,
  Users,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  path: string;
  label: string;
  icon: LucideIcon;
  group: 'Overview' | 'Core Operations' | 'Security & Governance' | 'Platform & System';
  description: string;
  adminOnly: true;
  sectionNumber: number;
}

/**
 * Exact 16 Top-Level Navigation Sections from AI Controller Master Project Blueprint (pp. 10–11).
 * Single Super Admin Console — zero access to private user chats, files, memories, or OTPs.
 */
export const NAV_ITEMS: NavItem[] = [
  {
    sectionNumber: 1,
    path: '/admin',
    label: 'Dashboard',
    icon: Shield,
    group: 'Overview',
    description: 'Aggregate platform metrics, user totals, revenue, model health & recent admin actions',
    adminOnly: true,
  },
  {
    sectionNumber: 17,
    path: '/admin/chatbot',
    label: 'Chatbot',
    icon: MessageSquare,
    group: 'Overview',
    description: 'Chat directly with your added AI models via the composer model selector',
    adminOnly: true,
  },
  {
    sectionNumber: 3,
    path: '/admin/providers',
    label: 'AI Engine',
    icon: ServerCog,
    group: 'Overview',
    description: '14 predefined providers, Add Model wizard, masked keys, test runs & plan mapping',
    adminOnly: true,
  },
  {
    sectionNumber: 2,
    path: '/admin/users',
    label: 'User Management',
    icon: Users,
    group: 'Core Operations',
    description: 'User list, search/filter, account status, plan status & safe support metadata',
    adminOnly: true,
  },
  {
    sectionNumber: 4,
    path: '/admin/subscriptions',
    label: 'Subscription Management',
    icon: Tags,
    group: 'Core Operations',
    description: 'Plans, pricing, trial rules, quotas, model/agent access & expiry lifecycle',
    adminOnly: true,
  },
  {
    sectionNumber: 5,
    path: '/admin/billing',
    label: 'Payments & Billing',
    icon: CreditCard,
    group: 'Core Operations',
    description: 'Gateway orders, invoices & refund requests (zero raw card storage)',
    adminOnly: true,
  },
  {
    sectionNumber: 6,
    path: '/admin/security',
    label: 'Security & Permissions',
    icon: ShieldCheck,
    group: 'Security & Governance',
    description: 'Privacy boundary verifier, MFA policy, consents & agent permission catalogue',
    adminOnly: true,
  },
  {
    sectionNumber: 7,
    path: '/admin/tasks',
    label: 'Tasks & Automation',
    icon: Layers,
    group: 'Core Operations',
    description: 'Background queues, workers, retries & opaque file task metadata',
    adminOnly: true,
  },
  {
    sectionNumber: 8,
    path: '/admin/analytics',
    label: 'Analytics & Reports',
    icon: BarChart3,
    group: 'Overview',
    description: 'Aggregate usage, adoption, latency & cohort-protected reports',
    adminOnly: true,
  },
  {
    sectionNumber: 9,
    path: '/admin/notifications',
    label: 'Notifications',
    icon: Bell,
    group: 'Platform & System',
    description: 'Templates, system broadcasts & delivery status logs',
    adminOnly: true,
  },
  {
    sectionNumber: 10,
    path: '/admin/support',
    label: 'Support Management',
    icon: LifeBuoy,
    group: 'Core Operations',
    description: 'User-submitted support tickets, replies & internal triage notes',
    adminOnly: true,
  },
  {
    sectionNumber: 11,
    path: '/admin/controls',
    label: 'System Settings',
    icon: ToggleRight,
    group: 'Platform & System',
    description: 'Maintenance mode, emergency AI stop, feature flags & config versions',
    adminOnly: true,
  },
  {
    sectionNumber: 12,
    path: '/admin/profile',
    label: 'Admin Profile',
    icon: UserCheck,
    group: 'Security & Governance',
    description: 'Single Super Admin profile, TOTP MFA & active admin sessions',
    adminOnly: true,
  },
  {
    sectionNumber: 13,
    path: '/admin/audit',
    label: 'Activity & Audit Logs',
    icon: FileClock,
    group: 'Security & Governance',
    description: 'Admin action audit trail, security events & sanitized system errors',
    adminOnly: true,
  },
  {
    sectionNumber: 14,
    path: '/admin/integrations',
    label: 'Integrations',
    icon: Plug,
    group: 'Platform & System',
    description: 'Payment, email, push, storage connectors & signed webhooks',
    adminOnly: true,
  },
  {
    sectionNumber: 15,
    path: '/admin/docs',
    label: 'Help & Documentation',
    icon: BookOpen,
    group: 'Platform & System',
    description: 'Operational runbooks, API notes, release notes & mobile FAQs',
    adminOnly: true,
  },
  {
    sectionNumber: 16,
    path: '/admin/health',
    label: 'System Health',
    icon: HeartPulse,
    group: 'Overview',
    description: 'API/DB latency, worker heartbeats, provider status, incidents & backups',
    adminOnly: true,
  },
];

export const NAV_GROUPS: NavItem['group'][] = [
  'Overview',
  'Core Operations',
  'Security & Governance',
  'Platform & System',
];

export const BRAND_ICON = Bot;
