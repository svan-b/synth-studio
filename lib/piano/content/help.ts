/**
 * Help with a piano of any kind and any maker. The same words are shown in
 * the app, where the piano is connected, and on the support page, so the two
 * cannot drift apart. In the app each heading is a line that opens, so a
 * heading has to say which trouble it is about. Names in bold are names of
 * buttons and settings, in the app or on the piano.
 */

import type { AboutSection } from './about';

export const PIANO_HELP: AboutSection[] = [
  {
    heading: 'Which piano you need',
    text: 'Any piano. An upright or a grand is heard through the iPad’s microphone. A digital piano or keyboard of any maker is joined by a cable or Bluetooth, and then the app sees every key, how firmly it was struck, and the pedals. That is exact, so where you have both, choose it.\n\nSixty one keys are enough for the whole course, and nearly all of it fits on 49. A note beyond the ends of your keyboard is moved to where you have a key.',
  },
  {
    heading: 'An acoustic piano',
    text: 'Stand the iPad on the piano’s music stand and choose **Listen through the microphone**. The **Sound check** takes two keys, and from them the app learns how your piano is tuned. A piano that has slipped by as much as a key is fine, since the app plays in tune with it. Run the check again once it has been tuned.\n\nThe app takes its own sound out of what it hears, so it can play along with you. If it still takes itself for you, use headphones in the iPad, or switch off **Play along with me**.\n\nA quiet room and an open lid help. Hardest to hear are very soft playing, a lot of pedal, and thick chords played fast. How firmly you strike a key and how long you hold it cannot be heard this way, so the app does not judge them.\n\nIf the iPad sounds quiet while it listens, turn it up, or use headphones or a speaker with a cable. Over Bluetooth the sound comes late.',
  },
  {
    heading: 'An electric piano without a computer socket',
    text: 'An old electric piano with an amplifier is heard like an acoustic one. Stand the iPad near the amplifier, and leave tremolo and echo off to begin with.\n\nThe same goes for a digital piano with no socket for a computer. Choose a plain piano sound, turn it up, and take out its headphones, or there is nothing for the app to hear. If it has fewer than 88 keys, say how many in the **Sound check**, and the music is fitted to them.',
  },
  {
    heading: 'A digital piano the app does not find',
    text: 'The cable goes into the socket meant for a computer, often marked **USB TO HOST**. The flat one that takes a memory stick is another. A square socket takes a printer cable, USB B at one end and USB C at the other. A small flat one takes USB C at both ends. Some cables only carry power, so if nothing happens try another cable. An iPad with a Lightning socket needs Apple’s Lightning to USB Camera Adapter, and a piano with only round MIDI sockets needs a USB MIDI interface.\n\nSome pianos have a setting for their USB driver. Set it to **Generic**.\n\nA Bluetooth piano is paired inside the app, with **Pair a Bluetooth piano**. What the iPad’s own Settings show is the piano’s speaker and not its keys. Some pianos need their maker’s Bluetooth adapter first.',
  },
  {
    heading: 'Keys that make no sound',
    text: 'A keyboard with no sound of its own can sound from the iPad. Switch on **Sound my keys on the iPad**.\n\nIf a piano that used to sound has gone silent, look among its settings for **Local Control** and switch it on.',
  },
  {
    heading: 'Other notes than you play',
    text: 'If every key is off by the same distance, the piano is transposed or its octave is shifted. Set **Transpose** and **Octave** on the piano back to zero, then find the top and bottom keys again in Settings, under Buttons on the piano.',
  },
  {
    heading: 'Every key equally loud',
    text: 'Look on the keyboard for a setting called **Touch** or **Touch Response** and switch it on. Some small keyboards have none. Everything works without it, only soft and firm playing cannot be told apart, so the app does not judge it.',
  },
  {
    heading: 'Sound that comes late',
    text: 'Sound sent over Bluetooth arrives late, whether it goes to headphones, a speaker or the piano. Use the iPad’s own speaker or a cable. Bluetooth MIDI, which carries the keys, is a different link and is quick enough to play with.\n\nA piano that plays its own keys may hold back what the app sends it, by about half a second. Look for a setting for the delay of MIDI coming in, or have the iPad play the demonstrations.',
  },
  {
    heading: 'A silent system or a sensor strip',
    text: 'An acoustic piano with a silent system, or with a sensor strip fitted at its keys, sends MIDI like a digital piano. Join it by cable or Bluetooth and the app sees every key. If you cannot hear the demonstrations, choose the iPad under **Where demonstrations sound**.',
  },
];
