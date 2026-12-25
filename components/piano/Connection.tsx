'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { piano } from '@/lib/piano/audio/engine';
import { instrument } from '@/lib/piano/audio/instrument';
import { noteBus } from '@/lib/piano/input/bus';
import { listener } from '@/lib/piano/input/listen';
import { midi, type MonitorLine } from '@/lib/piano/input/midi';
import { isNative, pairBluetooth, shareFile } from '@/lib/piano/native/bridge';
import { usePiano } from '@/lib/piano/learn/store';
import { midiLabel } from '@/lib/piano/music/theory';
import { PianoHelp } from './About';
import { startListening, stopListening, useInputMode, useListenStatus, useMidiStatus, useSound } from './hooks';
import SoundCheck, { LevelBar } from './SoundCheck';
import { Button, Card, Fold, Icon, Mark, Row, Segmented, Sheet, Toggle } from './ui';

/** A small light that blinks when a note arrives from any source. */
export function SignalDot({ className = 'h-2.5 w-2.5' }: { className?: string }) {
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
  return <span className={`inline-block shrink-0 rounded-full transition-colors ${on ? 'bg-mc-ok' : 'bg-mc-line'} ${className}`} />;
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

/** The key that was heard last, in a few words, or null before the first one. */
function useHeard(): string | null {
  const [text, setText] = useState<string | null>(null);
  useEffect(
    () =>
      noteBus.subscribe((ev) => {
        if (ev.type === 'on' && ev.source !== 'touch') setText(`Heard ${midiLabel(ev.midi, false, true)}${ev.source === 'midi' ? `, strength ${Math.round(ev.velocity * 127)}` : ''}`);
      }),
    [],
  );
  return text;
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

/** Something that is in the way, said where it can be put right. */
function Notice({ tone, title, children }: { tone: 'hint' | 'bad'; title: string; children?: ReactNode }) {
  return (
    <div role="status" className={`my-4 rounded-2xl px-5 py-3.5 leading-snug ${tone === 'hint' ? 'bg-mc-hint/10' : 'bg-mc-bad/10'}`}>
      <div className={`text-[1.15rem] font-semibold ${tone === 'hint' ? 'text-mc-hint-ink' : 'text-mc-bad'}`}>{title}</div>
      {children && <div className="mt-0.5 text-[1.1rem] text-mc-muted">{children}</div>}
    </div>
  );
}

/** Three notes, for hearing where the app's own playing comes from. */
async function sample(onPiano: boolean) {
  await piano.unlock();
  const from = piano.now() + 0.1;
  [60, 64, 67].forEach((n, i) => (onPiano ? midi.playNote(n, 0.6, instrument.level, from + i * 0.3) : piano.play(n, 0.9, 0.7, from + i * 0.3)));
  listener.suppress(from + 1.8);
}

/**
 * Getting notes from the piano into the app, in setup and in Settings. One
 * line says how things stand, and under it is only what this piano has a use
 * for. The long answers are behind Help with your piano.
 */
export default function ConnectionPanel({ compact }: { compact?: boolean }) {
  const m = useMidiStatus();
  const l = useListenStatus();
  const mode = useInputMode();
  const settings = usePiano((s) => s.settings);
  const setSettings = usePiano((s) => s.setSettings);
  const heard = useHeard();
  const sound = useSound();
  const [sheet, setSheet] = useState<'check' | 'help' | 'ways' | null>(null);
  const close = () => setSheet(null);
  // A piano that joins by cable while a sheet is open is the answer to what the sheet was asking.
  useEffect(() => {
    if (mode === 'midi') setSheet((s) => (s === 'help' ? s : null));
  }, [mode]);
  // Left alone, demonstrations go to the piano whenever it can play them.
  const onPiano = settings.demoChosen ? settings.demoOnPiano : true;
  // The iPad app has MIDI built in. It looks for the piano by itself, so there is nothing to switch on.
  const native = isNative();
  const names = m.inputs.map((p) => p.name).join(', ');

  const connect = async (how: () => Promise<unknown>) => {
    await piano.unlock();
    stopListening();
    await how();
  };

  const status: { icon: ReactNode; title: string; text: string } =
    mode === 'midi'
      ? {
          icon: m.transport === 'bluetooth' ? <Icon.Bluetooth size={24} /> : <Icon.Cable size={24} />,
          title: names,
          text: heard ?? (m.aside.length > 0 ? 'Connected. A second link to it is left alone.' : 'Connected. Play a key and the light blinks.'),
        }
      : mode === 'listen'
        ? { icon: <Icon.Mic size={24} />, title: 'Listening', text: heard ?? (names ? `${names} is connected too. Play a key on it to use it.` : 'Play a key and its name shows here') }
        : native
          ? { icon: <Icon.Piano size={24} />, title: 'Looking for your piano', text: 'Switch it on, and run a USB cable from it to the iPad' }
          : m.state === 'connected'
            ? { icon: <Icon.Piano size={24} />, title: 'No piano found yet', text: 'Switch it on and check its cable. It shows here by itself.' }
            : { icon: <Icon.Piano size={24} />, title: 'The keys on the screen', text: 'No piano is connected' };

  // The other ways to be heard, each with the one thing to know about it.
  const ways = (
    <>
      {native && (
        <Row
          icon={<Icon.Bluetooth size={24} />}
          title="Pair a Bluetooth piano"
          text="Choose the entry with MIDI in its name"
          onClick={() => {
            close();
            pairBluetooth();
          }}
        />
      )}
      {!native && m.webMidi && (
        <Row
          icon={<Icon.Cable size={24} />}
          title="Connect by cable or Bluetooth"
          text="The app sees every key"
          onClick={() => {
            close();
            void connect(() => midi.connect());
          }}
        />
      )}
      {m.bluetooth && (
        <Row
          icon={<Icon.Bluetooth size={24} />}
          title="Pair over Bluetooth"
          text="For a piano with Bluetooth MIDI built in"
          onClick={() => {
            close();
            void connect(() => midi.connectBluetooth());
          }}
        />
      )}
      {mode !== 'listen' && (
        <Row
          icon={<Icon.Mic size={24} />}
          title="Listen through the microphone"
          text="For an acoustic piano, or one with no socket"
          onClick={() => {
            close();
            void startListening();
          }}
        />
      )}
      {mode !== 'touch' && !native && (
        <Row
          icon={<Icon.Piano size={24} />}
          title="Use the keys on screen"
          text="Leaves the piano, and you tap the keys here"
          onClick={() => {
            close();
            midi.disconnect();
            stopListening();
            // A deliberate choice, so the piano is not reconnected behind the learner's back.
            setSettings({ autoMidi: false });
          }}
        />
      )}
    </>
  );

  return (
    <>
      <Card className="divide-y divide-mc-line px-6">
        <div>
          <div className="flex min-h-[6rem] items-center gap-5 py-4">
            <Mark tone={mode === 'touch' ? 'soft' : 'ok'} className={native && mode === 'touch' ? 'mc-pulse' : ''}>
              {status.icon}
            </Mark>
            <div className="min-w-0 flex-1" role="status">
              <div className="truncate font-mc-serif text-[1.6rem] leading-tight">{status.title}</div>
              <div className="mt-1 text-[1.15rem] leading-snug text-mc-muted">{status.text}</div>
            </div>
            {mode === 'listen' && (
              <>
                <LevelBar className="w-28" />
                <Button variant="soft" size="sm" onClick={stopListening} aria-label="Stop listening">
                  Stop
                </Button>
              </>
            )}
            {mode === 'midi' && <SignalDot className="mr-1 h-4 w-4" />}
          </div>
          {sound?.route === 'bluetooth' && (
            <Notice tone="hint" title={`The iPad's sound goes over Bluetooth${sound.name ? ` to ${sound.name}` : ''}, so it comes late`}>
              Disconnect it under Bluetooth in the iPad&apos;s own Settings. Your keys use another link and are not affected.
            </Notice>
          )}
          {mode === 'touch' && (m.state === 'denied' || m.state === 'error') && m.error && (
            <Notice tone="bad" title={m.state === 'denied' && !native ? 'The browser refused access to MIDI' : 'The piano could not be connected'}>
              {native ? 'Close Keyward and open it again.' : m.state === 'denied' ? 'Allow it in the browser settings for this page, then try again.' : m.error}
            </Notice>
          )}
          {(l.state === 'denied' || l.state === 'error') && (
            <Notice tone="bad" title={l.state === 'denied' ? 'The microphone is switched off' : 'The microphone could not be started'}>
              {l.state === 'denied'
                ? native
                  ? 'Allow it in the iPad\'s own Settings, under Keyward, then try again.'
                  : 'Allow it in the browser settings for this page, then try again.'
                : (l.error ?? 'Another app may be using it.')}
            </Notice>
          )}
          {!m.webMidi && !m.bluetooth && mode !== 'listen' && (
            <Notice tone="hint" title="This browser cannot reach a piano by cable">
              On a computer, Chrome and Edge can. On an iPad, MIDIWeb Browser can. Listening works here.
            </Notice>
          )}
        </div>

        {mode === 'touch' && ways}
        {mode === 'midi' && midi.hasOutput && !settings.keysOnIpad && (
          <Row title="Where demonstrations sound" text="Touch one to hear it">
            <Segmented
              value={onPiano ? 'piano' : 'ipad'}
              options={[
                { value: 'piano', label: 'The piano' },
                { value: 'ipad', label: 'The iPad' },
              ]}
              onChange={(v) => {
                setSettings({ demoChosen: true, demoOnPiano: v === 'piano' });
                void sample(v === 'piano');
              }}
            />
          </Row>
        )}
        {mode === 'midi' && (
          <Row title="Sound my keys on the iPad" text="For a keyboard with no sound of its own">
            <Toggle value={settings.keysOnIpad === true} onChange={(v) => setSettings({ keysOnIpad: v })} label="Sound my keys on the iPad" />
          </Row>
        )}
        {mode === 'listen' && (
          <Row title="Play along with me" text="Switch it off if the app takes its own sound for yours">
            <Toggle value={settings.alongByEar} onChange={(v) => setSettings({ alongByEar: v })} label="Play along with me" />
          </Row>
        )}
        {mode === 'listen' && <Row title="Sound check" text="Two keys tell the app how your piano is tuned" onClick={() => setSheet('check')} />}
        {mode !== 'touch' && !compact && <Row title="Connect another way" onClick={() => setSheet('ways')} />}
        <Row title="Help with your piano" onClick={() => setSheet('help')} />
      </Card>

      <Sheet open={sheet === 'check'} onClose={close} title="Sound check" wide>
        <SoundCheck onDone={() => setTimeout(() => setSheet((s) => (s === 'check' ? null : s)), 4200)} />
      </Sheet>
      <Sheet open={sheet === 'ways'} onClose={close} title="Connect another way">
        <div className="-mt-2 divide-y divide-mc-line">{ways}</div>
      </Sheet>
      <Sheet open={sheet === 'help'} onClose={close} title="Help with your piano" wide>
        <PianoHelp folded>
          <Fold title="Connection report">
            <ConnectionReport />
          </Fold>
        </PianoHelp>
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
    <div className="space-y-4">
      <p className="text-[1.1rem] leading-snug text-mc-muted">If something lags, this shows where the time goes. Play a few keys first.</p>
      <dl className="space-y-2 text-[1.1rem] leading-snug">
        {rows.map(([k, v]) => (
          <div key={k} className="flex gap-4">
            <dt className="w-48 shrink-0 text-mc-muted">{k}</dt>
            <dd className="min-w-0 text-mc-ink">{v}</dd>
          </div>
        ))}
      </dl>
      {midi.connected && <Monitor />}
      <Button variant="soft" size="sm" onClick={() => void send()}>
        {sent ? 'Sent' : isNative() ? 'Share it' : 'Copy it'}
      </Button>
    </div>
  );
}
