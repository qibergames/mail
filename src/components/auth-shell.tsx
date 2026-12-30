import { LocaleControl, ThemeControl } from './preference-controls'

export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-background sm:bg-canvas">
      <main className="grid flex-1 place-items-center sm:p-4">
        <div className="w-full max-w-[27rem]">
          <div className="flex items-center gap-3 px-8 pb-2 text-2xl tracking-tight text-muted-foreground sm:justify-center sm:px-0 sm:pb-6"><img src="/icon.svg" alt="" className="size-9" />QiberMail</div>
          {children}
        </div>
      </main>
      <footer className="flex flex-wrap items-center justify-center gap-3 p-6"><LocaleControl /><ThemeControl /></footer>
    </div>
  )
}
