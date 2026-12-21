import type { IconName } from './page-shell.ts'

/** The settings sections visible to every signed-in workspace member: personal first, then the workspace. */
export const SETTINGS_SECTIONS = ['profile', 'agents', 'members', 'workspace'] as const

/** Additional workspace sections visible only to workspace admins. */
export const WORKSPACE_ADMIN_SETTINGS_SECTIONS = ['content', 'audit'] as const

/** All settings sections, including workspace-admin and instance-admin sections. */
export const ALL_SETTINGS_SECTIONS = ['profile', 'agents', 'members', 'workspace', 'content', 'audit', 'deployment'] as const
export type SettingsSection = (typeof ALL_SETTINGS_SECTIONS)[number]

/** Settings sections shown to one person in both the account menu and the settings sidebar, in the same order. */
export function visibleSettingsSections(options: { isWorkspaceAdmin: boolean; isInstanceAdmin: boolean }): SettingsSection[] {
  return [
    'profile',
    'agents',
    'members',
    'workspace',
    ...(options.isWorkspaceAdmin ? WORKSPACE_ADMIN_SETTINGS_SECTIONS : []),
    ...(options.isInstanceAdmin ? (['deployment'] as const) : []),
  ]
}

export const SETTINGS_SECTION_ICONS: Record<SettingsSection, IconName> = {
  profile: 'UserRound',
  agents: 'Bot',
  members: 'Users',
  workspace: 'Settings',
  content: 'FileText',
  audit: 'History',
  deployment: 'ShieldCheck',
}

/** Sections that hold wide data tables and use a wider container than form pages. */
export const WIDE_SETTINGS_SECTIONS: ReadonlySet<SettingsSection> = new Set(['agents', 'members', 'content', 'audit'])

/** The colour schemes a person can pick; the vendored kit stores the choice per browser and follows the OS for 'system'. */
export const THEME_CHOICES = ['system', 'light', 'dark'] as const
export type ThemeChoice = (typeof THEME_CHOICES)[number]
