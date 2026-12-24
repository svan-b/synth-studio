import type { Metadata } from 'next';
import { PianoHelp } from '@/components/piano/About';

export const metadata: Metadata = {
  title: 'Support, Keyward',
  description: 'How to get help with Keyward.',
};

/** The support page for the App Store listing. The help with the piano is the same as in the app. */
export default function SupportPage() {
  return (
    <div className="mc-root" data-theme="light">
      <main className="mc-scroll h-full">
        <article className="mx-auto w-full max-w-2xl px-6 py-12">
          <p className="text-[0.95rem] font-semibold uppercase tracking-widest text-mc-muted">Keyward</p>
          <h1 className="mb-6 mt-1 font-mc-serif text-5xl">Support</h1>
          <p className="text-[1.25rem] leading-relaxed text-mc-ink">
            Questions, problems or ideas: write to{' '}
            <a className="underline" href="mailto:scott.vanbolhuis@gmail.com?subject=Keyward">scott.vanbolhuis@gmail.com</a>. Say which iPad and which piano you use and what happened, and you will get an answer.
          </p>
          <h2 className="mb-5 mt-10 font-mc-serif text-3xl">Help with your piano</h2>
          <p className="mb-6 text-[1.1rem] leading-relaxed text-mc-muted">
            Everything named here is in the app under Settings, Your piano, and the same help is there too.
          </p>
          <PianoHelp />
          <p className="mt-8 text-[1.05rem]">
            <a className="underline" href="/piano/privacy">Privacy</a>
          </p>
        </article>
      </main>
    </div>
  );
}
