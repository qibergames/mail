import { createFileRoute, redirect } from '@tanstack/react-router'
import { SettingsApp } from '@/components/settings-app'
import type { SettingsSection } from '@/components/settings-app'

const sections: Array<string> = ['profile', 'appearance', 'mailboxes', 'folders', 'rules'] satisfies Array<SettingsSection>
const text = (value: unknown) => typeof value === 'string' && value ? value : undefined

export const Route = createFileRoute('/settings/$section')({
  /** A sender handed over from the mail, to start a rule with. */
  validateSearch: (search: Record<string, unknown>): { sender?: string; mailbox?: string } => ({ sender: text(search.sender), mailbox: text(search.mailbox) }),
  beforeLoad: ({ params }) => { if (!sections.includes(params.section)) throw redirect({ to: '/settings/$section', params: { section: 'profile' } }) },
  component: SettingsPage,
})

function SettingsPage() {
  const { section } = Route.useParams()
  const { sender, mailbox } = Route.useSearch()
  return <SettingsApp section={section as SettingsSection} rule={sender ? { sender, mailboxId: mailbox } : undefined} />
}
