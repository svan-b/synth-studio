'use client';

import { useEffect, useState } from 'react';
import { piano } from '@/lib/piano/audio/engine';
import { instrument } from '@/lib/piano/audio/instrument';
import { noteBus } from '@/lib/piano/input/bus';
import { tuningWords } from '@/lib/piano/input/check';
import { midi, type MonitorLine } from '@/lib/piano/input/midi';
import { isNative, pairBluetooth, shareFile } from '@/lib/piano/native/bridge';
import { usePiano } from '@/lib/piano/learn/store';
import { midiLabel } from '@/lib/piano/music/theory';
import { PianoHelp } from './About';
import { startListening, stopListening, useInputMode, useListenStatus, useMidiStatus, useSound } from './hooks';
import SoundCheck, { LevelBar } from './SoundCheck';
import { Button, Icon, Pill, Sheet, Toggle } from './ui';

/** A small light that blinks when a note arrives from any source. */
export function SignalDot() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const unsub = noteBus.subscribe((ev) => {
      if (ev.type !== 'on') return;
      setOn(true);
      if (t) clearTimeout(t);
      t = setTimeout(() => setOn(false), 180);
    });
    return () => {
      unsub();
      if (t) clearTimeout(t);
    };
  }, []);
  return <span className={`inline-block h-2.5 w-2.5 rounded-full transition-colors ${on ? 'bg-mc-ok' : 'bg-mc-line'}`} />;
}

/** One line saying how the piano is connected, for headers. */
export function ConnectionChip({ onClick }: { onClick?: () => void }) {
  const mode = useInputMode();
  const m = useMidiStatus();
  const label = mode === 'midi' ? (m.inputs[0]?.name ?? 'Piano') : mode === 'listen' ? 'Listening' : 'Screen keys';
  const icon = mode === 'midi' ? m.transport === 'bluetooth' ? <Icon.Bluetooth size={16} /> : <Icon.Cable size={16} /> : mode === 'listen' ? <Icon.Mic size={16} /> : <Icon.Piano size={16} />;
  return (
    <button onClick={onClick} className="flex h-10 items-center gap-2 rounded-full border border-mc-line bg-mc-surface px-4 text-[1.05rem] font-semibold text-mc-ink">
      {icon}
      <span className="max-w-[160px] truncate">{label}</span>
      <SignalDot />
    </button>
  );
}

function LastNote() {
  const [text, setText] = useState<string | null>(null);
  useEffect(
    () =>
      noteBus.subscribe((ev) => {
        if (ev.type === 'on') setText(`${midiLabel(ev.midi, false, true)}${ev.source === 'midi' ? `, strength ${Math.round(ev.velocity * 127)}` : ''}`);
      }),
    [],
  );
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-mc-raised px-4 py-3">
      <SignalDot />
      <span className="text-[1.1rem] text-mc-muted">{text ? <>Heard <strong className="text-mc-ink">{text}</strong></> : 'Play any key to check the connection'}</span>
    </div>
  );
}

function Monitor() {
  const [lines, setLines] = useState<MonitorLine[]>([]);
  useEffect(() => midi.monitor.subscribe((l) => setLines((prev) => [l, ...prev].slice(0, 6))), []);
  if (lines.length === 0) return null;
  return (
    <div className="rounded-2xl bg-mc-raised px-4 py-3 font-mono text-[0.85rem] leading-relaxed text-mc-muted">
      {lines.map((l, i) => (
        <div key={`${l.time}-${i}`} style={{ opacity: 1 - i * 0.14 }}>
          {l.text}
        </div>
      ))}
    </div>
  );
}

/**
 * Everything about getting notes from the piano into the app, used both
 * in first run setup and in settings.
 */
export default function ConnectionPanel({ compact }: { compact?: boolean }) {
  const m = useMidiStatus();
  const l = useListenStatus();
  const mode = useInputMode();
  const settings = usePiano((s) => s.settings);
  const setSettings = usePiano((s) => s.setSettings);
  const [tested, setTested] = useState(false);
  const [checking, setChecking] = useState(false);
  const [helping, setHelping] = useState(false);
  const sound = useSound();
  // Left alone, demonstrations go to the piano whenever it can play them.
  const onPiano = settings.demoChosen ? settings.demoOnPiano : true;
  const noMidiAtAll = !m.webMidi && !m.bluetooth;
  // The iPad app has MIDI built in. It looks for the piano by itself, so there is nothing to switch on.
  const native = isNative();

  const connectMidi = async () => {
    await piano.unlock();
    stopListening();
    await midi.connect();
  };
  const connectBluetooth = async () => {
    await piano.unlock();
    stopListening();
    await midi.connectBluetooth();
  };
  const testOutput = async () => {
    await piano.unlock();
    const now = piano.now();
    [60, 64, 67].forEach((n, i) => midi.playNote(n, 0.5, instrument.level, now + 0.1 + i * 0.3));
    setTested(true);
  };

  return (
    <>
      <div className="space-y-4">
        {mode === 'midi' && (
          <div className="rounded-2xl border border-mc-ok/40 bg-mc-ok/10 px-5 py-4">
            <div className="flex items-center gap-2 font-semibold text-mc-ok-ink">
              <Icon.Check size={20} />
              Connected to {m.inputs.map((p) => p.name).join(', ')}
            </div>
            <p className="mt-1 text-[1.1rem] text-mc-muted">
              The app sees every key you press, how firmly, and the pedals. The keyboard on screen mirrors your playing.
            </p>
            {m.aside.length > 0 && (
              <p className="mt-2 text-[1.1rem] text-mc-muted">
                The piano is joined a second way as well, as <span className="font-semibold text-mc-ink">{m.aside.map((p) => p.name).join(', ')}</span>.
                One link is enough, so that one is left alone and each key is heard once.
              </p>
            )}
          </div>
        )}
        {native && m.inputs.length === 0 && mode !== 'listen' && (
          <div className="rounded-2xl border border-mc-line bg-mc-surface px-5 py-4">
            <div className="flex items-center gap-2.5 font-semibold">
              <span className="mc-pulse inline-block h-2.5 w-2.5 rounded-full bg-mc-accent" />
              Looking for your piano
            </div>
            <p className="mt-1 text-[1.1rem] text-mc-muted">
              Switch the piano on and run a USB cable to the iPad from the socket that is meant for a computer. It is often marked USB TO HOST. The
              piano appears here by itself, usually within a few seconds.
            </p>
            <p className="mt-2 text-[1.1rem] text-mc-muted">
              <strong className="font-semibold text-mc-ink">No cable yet?</strong> Look at that socket first. A square one takes the kind of cable
              printers use, USB B at one end and USB C at the other. A small flat one takes USB C at both ends. An iPad with a Lightning socket needs
              Apple&apos;s Lightning to USB Camera Adapter as well. An older piano with nothing but round MIDI sockets needs a USB MIDI interface.
            </p>
          </div>
        )}
        {!native && m.state === 'connected' && m.inputs.length === 0 && (
          <div className="rounded-2xl border border-mc-hint/40 bg-mc-hint/10 px-5 py-4 text-[1.1rem] text-mc-muted">
            <strong className="text-mc-ink">MIDI is on, but no piano was found.</strong> Check that the piano is switched on and the cable is in the
            socket meant for a computer, often marked USB TO HOST. For Bluetooth, pair the piano first. It will appear here as soon as it is seen.
          </div>
        )}
        {mode === 'listen' && (
          <div className="rounded-2xl border border-mc-accent/30 bg-mc-accent/10 px-5 py-4">
            <div className="flex items-center gap-2 font-semibold text-mc-accent">
              <Icon.Mic size={20} />
              Listening through the microphone
            </div>
            <p className="mt-1 text-[1.1rem] text-mc-muted">
              The app follows the notes you play and listens again each time you open it. It cannot tell how firmly you strike a key or how long you
              hold it, and very fast or thick passages can be misheard. A digital piano is heard exactly over a cable or Bluetooth.
            </p>
            <LevelBar className="mt-3" />
            {l.tuning !== null && <p className="mt-3 text-[1.1rem] text-mc-muted">{tuningWords(l.tuning)}</p>}
            {m.inputs.length > 0 && (
              <p className="mt-2 text-[1.1rem] text-mc-muted">
                <span className="font-semibold text-mc-ink">{m.inputs.map((p) => p.name).join(', ')}</span> is connected as well. Play a key on it and
                the app goes over to it.
              </p>
            )}
            <div className="mt-4 flex items-center justify-between gap-6 border-t border-mc-accent/20 pt-4">
              <div className="min-w-0">
                <div className="font-semibold">Play along with me</div>
                <div className="text-[1.1rem] text-mc-muted">
                  The app takes its own sound out of what it hears. Switch this off if it takes its own playing for yours. Headphones in the iPad help
                  as well.
                </div>
              </div>
              <Toggle value={settings.alongByEar} onChange={(v) => setSettings({ alongByEar: v })} label="Play along with me" />
            </div>
            <div className="mt-4 flex flex-wrap gap-3">
              <Button variant="soft" size="sm" onClick={() => setChecking(true)}>
                Sound check
              </Button>
              <Button variant="soft" size="sm" onClick={stopListening}>
                Stop listening
              </Button>
            </div>
          </div>
        )}

        {(mode === 'midi' || mode === 'listen') && <LastNote />}
        {mode === 'midi' && !compact && <Monitor />}

        {sound?.route === 'bluetooth' && (
          <div className="rounded-2xl border border-mc-hint/40 bg-mc-hint/10 px-5 py-4">
            <div className="font-semibold text-mc-hint-ink">The iPad&apos;s sound is going over Bluetooth{sound.name ? ` to ${sound.name}` : ''}</div>
            <p className="mt-1 text-[1.1rem] text-mc-muted">
              Sound sent over Bluetooth arrives late, so the click and anything the iPad plays will lag behind your hands. That link carries sound only.
              It is not how the app hears your keys. For playing in time, switch it off under Bluetooth in the iPad&apos;s own Settings and{' '}
              {mode === 'midi' && midi.hasOutput ? 'let the piano play demonstrations itself' : 'use its own speaker, or headphones with a cable'}.
            </p>
          </div>
        )}

        {mode === 'midi' && (
          <div className="flex items-center justify-between gap-6 rounded-2xl border border-mc-line bg-mc-surface px-5 py-4">
            <div className="min-w-0">
              <div className="font-semibold">Sound my keys on the iPad</div>
              <div className="text-[1.1rem] text-mc-muted">For a keyboard that makes no sound of its own.</div>
            </div>
            <Toggle value={settings.keysOnIpad === true} onChange={(v) => setSettings({ keysOnIpad: v })} label="Sound my keys on the iPad" />
          </div>
        )}
        {mode === 'midi' && midi.hasOutput && !settings.keysOnIpad && (
          <div className="rounded-2xl border border-mc-line bg-mc-surface px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
              <div className="min-w-0 flex-1">
                <div className="font-semibold">Where demonstrations sound</div>
                <div className="text-[1.1rem] text-mc-muted">
                  {onPiano
                    ? 'Your piano plays them itself, as loudly as you play, since it is the same instrument.'
                    : 'The iPad plays them through its own speaker, which is much quieter than a piano.'}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Button size="sm" variant={onPiano ? 'primary' : 'soft'} onClick={() => setSettings({ demoChosen: true, demoOnPiano: true })}>
                  The piano
                </Button>
                <Button size="sm" variant={!onPiano ? 'primary' : 'soft'} onClick={() => setSettings({ demoChosen: true, demoOnPiano: false })}>
                  The iPad
                </Button>
              </div>
            </div>
            <div className="mt-3 flex items-center gap-3 border-t border-mc-line pt-3">
              <Button variant="soft" size="sm" onClick={() => void testOutput()}>
                Test the piano
              </Button>
              <span className="text-[1.1rem] text-mc-muted">
                {tested ? 'Three notes were sent. If the piano stayed silent, choose the iPad.' : 'Sends three notes for the piano to play.'}
              </span>
            </div>
          </div>
        )}

        {/* During setup, once the piano is connected there is nothing left to choose. The other ways stay in Settings. */}
        <div className={`grid gap-3 sm:grid-cols-2 ${compact && mode === 'midi' ? 'hidden' : ''}`}>
          {native && (
            <button onClick={() => pairBluetooth()} className="flex flex-col justify-start rounded-2xl border border-mc-line bg-mc-surface p-5 text-left active:bg-mc-raised">
              <div className="flex items-center gap-2 font-semibold">
                <Icon.Bluetooth size={20} />
                Pair a Bluetooth piano
              </div>
              <p className="mt-1 text-[1.1rem] text-mc-muted">
                Switch Bluetooth on at the piano, then choose it in the list that opens. Its entry usually has MIDI in its name. Do not look for it in the
                iPad&apos;s own Settings. What shows there is the piano&apos;s speaker, not its keys.
              </p>
            </button>
          )}
          {!native && m.webMidi && (
            <button onClick={() => void connectMidi()} className="flex flex-col justify-start rounded-2xl border border-mc-line bg-mc-surface p-5 text-left active:bg-mc-raised">
              <div className="flex items-center gap-2 font-semibold">
                <Icon.Cable size={20} />
                Connect by cable or Bluetooth
                {mode === 'midi' && m.transport === 'webmidi' && <Pill tone="ok">On</Pill>}
              </div>
              <p className="mt-1 text-[1.1rem] text-mc-muted">MIDI from your piano. Exact, and the best way to use this app.</p>
            </button>
          )}
          {m.bluetooth && (
            <button onClick={() => void connectBluetooth()} className="flex flex-col justify-start rounded-2xl border border-mc-line bg-mc-surface p-5 text-left active:bg-mc-raised">
              <div className="flex items-center gap-2 font-semibold">
                <Icon.Bluetooth size={20} />
                Pair over Bluetooth
                {mode === 'midi' && m.transport === 'bluetooth' && <Pill tone="ok">On</Pill>}
              </div>
              <p className="mt-1 text-[1.1rem] text-mc-muted">A direct Bluetooth MIDI link to a piano that has it built in.</p>
            </button>
          )}
          {mode !== 'listen' && (
            <button onClick={() => void startListening()} className="flex flex-col justify-start rounded-2xl border border-mc-line bg-mc-surface p-5 text-left active:bg-mc-raised">
              <div className="flex items-center gap-2 font-semibold">
                <Icon.Mic size={20} />
                Listen through the microphone
              </div>
              <p className="mt-1 text-[1.1rem] text-mc-muted">
                For an acoustic piano, or one with no socket for a cable. Stand the iPad on it, and the app hears what you play and plays along.
              </p>
            </button>
          )}
          {mode !== 'touch' && !native && (
            <button
              onClick={() => {
                midi.disconnect();
                stopListening();
                // A deliberate choice, so the piano is not reconnected behind the learner's back.
                setSettings({ autoMidi: false });
              }}
              className="flex flex-col justify-start rounded-2xl border border-mc-line bg-mc-surface p-5 text-left active:bg-mc-raised"
            >
              <div className="flex items-center gap-2 font-semibold">
                <Icon.Piano size={20} />
                Use the keys on screen
              </div>
              <p className="mt-1 text-[1.1rem] text-mc-muted">Disconnect and tap the keyboard on the iPad instead.</p>
            </button>
          )}
        </div>

        {(m.state === 'denied' || m.state === 'error') && m.error && (
          <p className="rounded-2xl bg-mc-bad/10 px-4 py-3 text-[1.1rem] text-mc-bad">
            {m.state === 'denied' ? 'The browser refused access to MIDI. Allow it in the browser settings for this page, then try again.' : m.error}
          </p>
        )}
        {(l.state === 'denied' || l.state === 'error') && (
          <p className="rounded-2xl bg-mc-bad/10 px-4 py-3 text-[1.1rem] text-mc-bad">
            {l.state === 'denied'
              ? native
                ? 'The microphone is switched off for Keyward. Allow it in the iPad Settings app, under Keyward, then try again.'
                : 'The microphone is blocked for this page. Allow it in the browser settings, then try again.'
              : (l.error ?? 'The microphone could not be started.')}
          </p>
        )}

        {noMidiAtAll && (
          <div className="rounded-2xl border border-mc-line bg-mc-surface px-5 py-4 text-[1.1rem] leading-relaxed text-mc-muted">
            <strong className="text-mc-ink">This browser cannot receive MIDI.</strong> Safari on iPad has no MIDI support, and neither do other browsers
            built on it. To plug your piano in on an iPad, open this same page in a browser app that adds MIDI, such as MIDIWeb Browser from the App
            Store. On a computer, Chrome and Edge work directly. Until then, listening through the microphone works here.
          </div>
        )}

        {!(compact && mode === 'midi') && (
          <Button variant="soft" size="sm" onClick={() => setHelping(true)}>
            Help with your piano
          </Button>
        )}
      </div>
      <Sheet open={checking} onClose={() => setChecking(false)} title="Sound check" wide>
        <SoundCheck onDone={() => setTimeout(() => setChecking(false), 4200)} />
      </Sheet>
      <Sheet open={helping} onClose={() => setHelping(false)} title="Help with your piano" wide>
        <PianoHelp />
      </Sheet>
    </>
  );
}

/**
 * What the app can measure about the connection, in plain words, with a way
 * to send it on. For finding out where a delay comes from: the keys reaching
 * the app, the iPad's sound reaching the ear, or the screen.
 */
export function ConnectionReport() {
  const m = useMidiStatus();
  const l = useListenStatus();
  const sound = useSound();
  const settings = usePiano((s) => s.settings);
  const [frames, setFrames] = useState<number | null>(null);
  const [tick, setTick] = useState(0);
  const [sent, setSent] = useState(false);

  // How smoothly the screen is drawing, counted over one second.
  useEffect(() => {
    let n = 0;
    let raf = 0;
    const start = performance.now();
    const step = () => {
      n++;
      if (performance.now() - start >= 1000) setFrames(n);
      else raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [tick]);
  // The figures move as the learner plays, so the panel looks again every two seconds.
  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 2000);
    return () => clearInterval(t);
  }, []);

  const keys = midi.keyDelay;
  const total = Math.round(piano.outputLatency() * 1000);
  const onPiano = instrument.onPiano;
  const heard = l.state === 'listening';
  const rows: Array<[string, string]> = [
    ...(heard
      ? ([
          ['Listening through', l.source || 'The microphone'],
          ['Tuning', l.tuning === null ? 'Play a few keys to measure' : `${l.tuning > 0 ? '+' : ''}${Math.round(l.tuning)} cents from concert pitch`],
        ] as Array<[string, string]>)
      : []),
    ['Piano', m.inputs.length > 0 ? `${m.inputs.map((p) => p.name).join(', ')}${m.outputs.length > 0 ? ', and it can be played by the app' : ', keys only'}` : heard ? 'Heard, not connected' : 'Not connected'],
    ...(m.aside.length > 0 ? ([['Second link, left alone', m.aside.map((p) => p.name).join(', ')]] as Array<[string, string]>) : []),
    ...(heard && !keys
      ? []
      : ([['Keys reach the app in', keys ? `${keys.usual} ms as a rule, ${keys.worst} ms at worst, over the last ${keys.keys} keys` : 'Play a few keys to measure']] as Array<[string, string]>)),
    [
      'The iPad\'s sound',
      sound
        ? `${sound.route === 'bluetooth' ? 'Over Bluetooth' : sound.route === 'speaker' ? 'Its own speaker' : sound.route === 'headphones' ? 'Headphones' : 'Another output'}${
            sound.name ? ` (${sound.name})` : ''
          }, heard about ${total} ms after it is sent`
        : `Heard about ${total} ms after it is sent, as far as the browser says`,
    ],
    ...(settings.keysOnIpad ? ([['Your keys', 'Sounded by the iPad']] as Array<[string, string]>) : []),
    ['Demonstrations', onPiano ? `Played by the piano, at strength ${Math.round(instrument.level * 127)} of 127` : 'Played by the iPad'],
    ['Timing check', settings.latencyMs === 0 ? 'Not run' : `${settings.latencyMs > 0 ? '+' : ''}${settings.latencyMs} ms`],
    ['Screen', frames === null ? 'Measuring' : `${frames} frames a second`],
  ];
  const text = () =>
    [
      'Keyward connection report',
      new Date().toISOString(),
      isNative() ? 'iPad app' : 'Browser',
      ...rows.map(([k, v]) => `${k}: ${v}`),
      `Window: ${window.innerWidth} by ${window.innerHeight}`,
      navigator.userAgent,
    ].join('\n');
  const send = async () => {
    const body = text();
    if (!shareFile('keyward-connection.txt', body)) {
      try {
        await navigator.clipboard.writeText(body);
      } catch {
        return;
      }
    }
    setSent(true);
  };

  return (
    <div className="rounded-2xl border border-mc-line bg-mc-surface px-5 py-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="font-semibold">Connection report</div>
          <div className="text-[1.1rem] text-mc-muted">If something lags, this shows where the time goes.</div>
        </div>
        <Button variant="soft" size="sm" onClick={() => void send()}>
          {sent ? 'Sent' : isNative() ? 'Share it' : 'Copy it'}
        </Button>
      </div>
      <dl className="mt-3 space-y-1.5 border-t border-mc-line pt-3 text-[1.1rem]">
        {rows.map(([k, v]) => (
          <div key={k} className="flex gap-3">
            <dt className="w-52 shrink-0 text-mc-muted">{k}</dt>
            <dd className="min-w-0 text-mc-ink">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
