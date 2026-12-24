import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Support, Fretward',
  description: 'How to get help with Fretward.',
};

/** The support page for the App Store listing. */
export default function SupportPage() {
  return (
    <div className="os-root" data-theme="light">
      <main className="os-scroll h-full">
        <article className="mx-auto w-full max-w-2xl px-6 py-12">
          <p className="text-[0.95rem] font-semibold uppercase tracking-widest text-os-muted">Fretward</p>
          <h1 className="mb-6 mt-1 os-title text-5xl">Support</h1>
          <p className="text-[1.25rem] leading-relaxed text-os-ink">
            Questions, problems or ideas: write to{' '}
            <a className="underline" href="mailto:scott.vanbolhuis@gmail.com?subject=Fretward">scott.vanbolhuis@gmail.com</a>. Say which iPad you use and what happened, and you will get an answer.
          </p>
          <h2 className="mt-8 os-title text-2xl">If the app cannot hear your guitar</h2>
          <p className="mt-2 text-[1.05rem] leading-relaxed text-os-ink">
            Check that Fretward is allowed to use the microphone, in the iPad’s Settings under Fretward. Set the iPad about an arm’s length in front of you, and run the sound check again from the app’s Settings.
          </p>
          <h2 className="mt-8 os-title text-2xl">If the chords of a song you brought are wrong</h2>
          <p className="mt-2 text-[1.05rem] leading-relaxed text-os-ink">
            Touch any bar of the song to put it right. A recording opened from Files works better than one played across the room. Fretward writes out major and minor chords, so a seventh comes out as its plain chord.
          </p>
          <h2 className="mt-8 os-title text-2xl">To turn the voice on or off</h2>
          <p className="mt-2 text-[1.05rem] leading-relaxed text-os-ink">
            Touch the speaker at the top of any lesson or song. It is in the app’s Settings too.
          </p>
          <h2 className="mt-8 os-title text-2xl">Moving to another iPad</h2>
          <p className="mt-2 text-[1.05rem] leading-relaxed text-os-ink">
            In the app’s Settings, save a backup on the old iPad and restore it on the new one. The recordings of songs you brought do not travel with it. Open such a song on the new iPad and give it its recording again.
          </p>
          <p className="mt-8 text-[1.05rem]">
            <a className="underline" href="/guitar/privacy">Privacy</a>
          </p>
        </article>
      </main>
    </div>
  );
}
