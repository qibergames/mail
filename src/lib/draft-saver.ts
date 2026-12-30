export type DraftText = { mailboxId: string; to: string; subject: string; text: string }
export type DraftState = 'saving' | 'saved' | 'failed'

/** Keeps the draft on the server in step with what is being written. */
export class DraftSaver {
  private written: DraftText | null = null
  private stored: DraftText | null = null
  /** Saves run one after the other: a second one started before the first has an id would create another draft. */
  private saving = Promise.resolve()
  /** On its way out or thrown away: nothing may be saved any more. */
  private stopped = false

  constructor(
    /** The draft on the server, once there is one. */
    public id: string | undefined,
    private readonly events: { onState: (state: DraftState) => void; onCreated: (id: string) => void },
  ) {}

  /** Takes note of the newest text. It counts as unsaved until the server has this very version. */
  write(text: DraftText) {
    this.written = text
  }

  /** Saves whatever the server does not have yet. Tells whether it has everything afterwards. */
  async save() {
    this.saving = this.saving.then(() => this.post())
    await this.saving
    return this.stored === this.written
  }

  /** Saves nothing more, and waits for a save that is under way. */
  async stop() {
    this.stopped = true
    await this.saving
  }

  resume() {
    this.stopped = false
  }

  /** Throws the draft away, even one that is only just being created. */
  async discard() {
    await this.stop()
    if (this.id) await fetch(`/api/drafts?id=${encodeURIComponent(this.id)}`, { method: 'DELETE' }).catch(() => undefined)
  }

  private async post(): Promise<void> {
    // The newest text by the time its turn comes, which may be newer than when the save was asked for.
    const text = this.written
    if (this.stopped || !text || text === this.stored) return
    this.events.onState('saving')
    const response = await fetch('/api/drafts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: this.id, ...text }),
      // A request that hangs would keep the window from closing.
      signal: AbortSignal.timeout(30_000),
    }).catch(() => null)
    // The draft was thrown away together with its conversation; what is being written here becomes a new one.
    if (response?.status === 404 && this.id) { this.id = undefined; return this.post() }
    const draft = response?.ok ? await response.json<{ id: string }>().catch(() => null) : null
    if (!draft) return this.events.onState('failed')
    this.stored = text
    if (this.id !== draft.id) { this.id = draft.id; this.events.onCreated(draft.id) }
    this.events.onState('saved')
  }
}
