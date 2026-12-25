# Keyward

A piano teacher that runs on an iPad on the music stand. It lives at `/piano` in this app and is self contained, so it can be moved to its own project later without untangling anything.

## What it does

- **Follows your playing on any piano.** Over MIDI it sees every key, how hard it was struck, when it was released, and the pedals. An acoustic piano is heard through the microphone, and the app plays along with it just the same.
- **A first minute that is music.** On first opening there is one key on the page and nothing else. Each time it is pressed the app answers with the next chord of a small piece in sixteen chords, written so that the one note belongs to all of them, and the page draws back until a whole piano is there. It works with any key of a connected piano, and a key that is not in the next chord gets a chord that it is in. The same page then asks one question, whether they have played before. A piano that is connected by then is asked for its highest and lowest keys. Otherwise the learner says what they will play on, and connects a digital piano, plays two keys for the microphone to hear, or goes on with the keys on the screen. Then a beginner goes straight on into the first tune with nothing more to press. Someone who used to read music says where to begin, and anyone who has played before arrives at the songbook. The key that is theirs is amber and what the app plays is blue, here and everywhere after it.
- **A first day that ends with their own piece.** After the first tune the learner chooses any piece in the book, or opens one of their own, and plays a part of it that same day. If they close it before playing a note of it, the choice is there again. Whoever would rather go on with the lessons can. Where the app was told not to play along while it listens, the second lesson follows and the day ends with a melody by Beethoven.
- **A course in six stages**, 39 short lessons, from a first tune to Bach, Beethoven and Satie. Tunes are learned by ear and by shape first, and notation is introduced through music you can already play. Reading has a stage of its own. Sharps and flats, chords, chord progressions by number, and arpeggios each have lessons of their own. No lesson opens with more than two pages of reading before something is played, and no page runs much past fifty words.
- **A songbook to choose from.** Sixteen pieces on shelves beside the course. The famous ones, among them the opening of the Moonlight Sonata, the part of Für Elise everyone knows, the opening of Clair de lune, Chopin's Prelude in E minor, The Entertainer and Rondo alla Turca, the longest in parts learned one at a time. Famous moments short enough to learn in one sitting, such as the openings of Beethoven's Fifth and the Toccata in D minor. Two pieces written for the app in the styles of today, and songs for the winter, which stand in front in December. Every card plays the piece at a touch and says which part of it you could play today, and none is locked. The one you choose opens every session until it is learned. The classical pieces were checked note by note against published editions.
- **Music of your own.** Pieces, Open your own music takes a sheet music file, as MusicXML (also the compressed kind, .mxl) or as MIDI, from MuseScore or any other notation program. The app reads it on the iPad, writes it out for two hands, works out a fingering where the file has none and how hard it is, divides it into phrases, and from then on it is a piece like any other, with the same coach, plan and recordings, and it goes into the backup. Where a file holds more than two staves the learner is asked which ones to play. What it cannot open it answers in words that say what to do instead. The fingering is a careful guess and says so. Against the fingerings checked by hand in the app's own pieces it picks the same finger about three times in four.
- **The whole piece from the first day.** In a piece that leans on lessons still ahead, the learner plays a part that suits them (the bass one low note at a time, the tune, or one hand) and the app plays all the rest on the piano sound, or on their own piano. At first it waits wherever they wait, and plays as softly or as firmly as they do. Then it keeps a slow beat. After that the coach takes the phrases one by one, and each phrase that is learned is theirs from end to end the next time they play the whole. A visit ends on the piece as it stands that day. The part given is never one in octaves before a hand has been opened that far in the lessons, nor one that sits silent for two measures before its first note. Every note of it, with both hands, the music waiting for them, is a choice beside the parts. What the app plays rings on until the pedal changes, as it would on a real piano, and follows how firmly the learner has been playing over the last few notes. It works by microphone too, since the app takes its own sound out of what it hears. Where it was told not to play along, the piece still opens with one part of it, and the rest is to be heard in the head.
- **Nothing is locked.** Any lesson opens, and any step of a lesson can be reached from the row of marks at its top. Someone who already plays picks a starting stage in setup. What comes before it is marked as known, shown as such on the Learn page, and can be unmarked there.
- **A practice coach for pieces.** The first time you open a piece you play it through, and whatever you already know is skipped, even if your hand started on the wrong C. For the rest it works the way studies of effective practice describe: hear the phrase, learn the notes with no time pressure, put the hands together early, add a slow beat, speed up after two good passes or one clean one, and take a trouble spot out to fix it. A spot of two hands that does not come after three tries goes down to one, and after three tries with one hand it is left for another day, so nobody is kept at it. Where the music waits, a pause to think is not counted as a mistake. Which phrases are the learner's already can be seen at any time, and a touch on one opens it.
- **Players who follow you.** A small string section, a plucked bass and a harp play with the learner in the pieces that have a part for them, from the first tune of the first lesson. With a beat they keep it. Without one they follow, so each chord sounds when the learner reaches it and is held for as long as they need. They play under demonstrations and under Hear yourself as well. They sit out in a first play through, in a trouble spot, in pieces meant for piano alone, while the app plays the rest of the piano part, and where the app was told not to play along while it listens. Over a Bluetooth speaker the delay is too long to follow anyone, so there they only play with a beat. The practice room and Settings can turn them off.
- **A learned piece becomes music.** After its play through, a learned piece asks for one more thing at a time, with no click and three tries at most in a visit. Bring the tune out over the other hand. Shape the phrases, so that each grows and settles. Play it by heart, with the page put away. The first two need a connected piano, which reports how hard each key was struck, and wait for the lesson on touch. The reply says which hand, which measure or which phrase, and draws how strongly each hand was played. What counts is the difference the learner makes on purpose, never a set loudness, and tests hold the bar above what uneven fingers reach by chance. The day each was first done is kept.
- **Feedback that says what went wrong.** Over MIDI the app knows how far each note fell from the beat and how long each key was held. So it can say that the slips were in measure 3, that the quick notes ran ahead, that you came in early after the long notes, or that long notes were let go early. It says so after a run that passed as well, tells a right note in the wrong octave from a wrong note, and sends you back to the count if you start before it is over.
- **Hear yourself.** After a run, a button plays your own take back, key for key, with the cursor following, and what the app played beside it. It is the first thing offered after a play through with the app, with one thing to listen for, and also at the end of a lesson that ended on a tune and when a piece is learned. The first time a piece is played from beginning to end is kept, whatever it was like, with the latest one since, on the Progress page, and Today offers the last one to hear before you begin.
- **Exercises** for note reading (spaced review), rhythm, playing by ear, sight reading, scales and arpeggios (judged for evenness), and chords from symbols in any position, with fresh material every time. Each opens once the lesson that prepares it is done, and climbs only as far as the lessons have gone.
- **A daily session** sized to the time you have. The Today page is about one thing, the piece you chose, and one button starts it. After a week or more away it holds only that piece. It opens with the music as far as they had come, with no beat and nothing judged, and goes on a step easier than they left it. Nothing is said about the gap. It opens straight into its first part, and the screen that closes each part names the next and leads on to it. It can be stopped at any point and carried on later the same day from where it stopped, also after the app has been closed. A part can be skipped, and a part that was skipped or closed early is never counted as done. Every session ends with a short account of what changed, and when there is time it closes on a piece you already play well. New lessons wait while two pieces are still being learned, so the course moves as fast as the playing does, and the next lesson can always be taken early. A tap on any part in Today's list takes that part within the session. A learned piece that slipped at its last play through comes back the next day for a little work. When nothing is waiting to be learned, the time goes to pieces already known and to more exercises, and for a learner who began further in, to the pieces of the part marked as known, one at a time. The Today page turns to the new day by itself if the app is left open overnight.
- **Demonstrations on your own piano.** When the piano can receive notes, the app plays on the piano itself and as firmly as you tend to play, so a demonstration is as loud as your own playing.
- **Hands on the keys.** The top key of the piano always means go on and the bottom key always means again, or back on a page of words. The buttons stand in one bar right above the keys, the one the bottom key presses at its left end and the one the top key presses at its right end. Setup finds the two keys by having them pressed, so they work on a piano of any size, and Settings can find them again, under Buttons on the piano. Where one of them is a note of the music being played it is a note, not a button. With a three pedal unit the middle and left pedals do the same, except in the middle of playing something, where they stay pedals. After any screen changes, the keys and pedals are ignored for half a second, and a little longer on a screen that closes a lesson, an exercise or a piece, so a press already on its way never skips it. On a page with no music the right pedal means go on too, unless keys were played in the last moment. A press of a pedal counts once, however the pedal reports it. A Bluetooth page turning pedal works as well. A question about notes is answered by playing the note itself, and other questions with the keys C, D, E and F. A demonstration that has been heard goes on to the playing by itself. The hint on a button names the key that does the same thing, and it follows Settings.
- **How Keyward teaches**, a page under Settings, sets out each teaching choice and how strong the evidence for it is.

## The iPad app

`ios/` holds a native iPad app that carries the piano teacher inside it. It needs no connection, reads the piano over the iPad's own MIDI by USB cable or Bluetooth, keeps progress in a file of its own with a dated copy in the Files app, and holds the whole screen awake on the music stand. This is the way to use Keyward on an iPad. `ios/README.md` has the steps for putting it on an iPad from a Mac.

The web app does not know or care which of the two it is running in, with one exception: `lib/piano/native/bridge.ts` asks the shell for the few things only the shell can do.

## Connecting a digital piano in a browser

Safari on iPad has no MIDI support, and neither does any iPad browser built on it. Outside the iPad app there are three ways to connect.

| Route | What you need | Result |
| --- | --- | --- |
| MIDI in a browser that adds it | iPad, the piano's USB TO HOST socket or Bluetooth MIDI, and a browser app such as MIDIWeb Browser | Exact. The recommended setup on iPad. |
| Bluetooth MIDI directly | A browser with Web Bluetooth, such as Bluefy on iPad or Chrome on a computer or Android | Exact, no cable. |
| Listening | Any browser, including Safari and the home screen app | For an acoustic piano. Follows notes and chords, and the app plays along. Cannot hear note length or strength. |

On a computer, Chrome and Edge read MIDI directly.

Any piano with a socket for a computer, often marked USB TO HOST, or with Bluetooth MIDI will do. With some, such as the Yamaha P-525, a cable also carries the iPad's sound to the piano's speakers. In Settings, **Where demonstrations sound** has the app's examples played by the piano itself over MIDI, or by the iPad.

### Digital pianos and keyboards of every kind

What the app has to know about them, and where it is dealt with:

- **Channels.** Keys may come on any of the first eight, since a split or a second voice uses more than one, and a key that arrives on two of them counts once. Drums on channel 10 are not the learner's, and neither is what an instrument sends on channels 9 to 16 when its keys come on the lower ones, since that is its own accompaniment. Keyboards that give every key a channel of its own (MPE) go through all sixteen. They are told by setting a channel up just before its note, and every note of theirs is heard. (`lib/piano/input/channels.ts`)
- **Its own notes sent back.** Some pianos and interfaces return what they are sent. A note that comes back with the same key and strength within a quarter of a second is ignored.
- **Size.** On a keyboard with fewer than 88 keys the music is fitted while it is read. A note beyond the ends moves by octaves to the nearest key of its name, or is left out where the hand has that key down already, as with the lower note of an octave. 61 keys need this in six pieces and in no lesson, 49 keys in nine. The sheet of such a piece says that it was fitted. (`lib/piano/music/reach.ts`)
- **Transpose.** Pianos end on white keys, and those of a common size begin on the same one. Two end keys that do not fit mean that the piano is transposed, and setup says so. A keyboard that is only heard cannot be measured like that, so the sound check has a line where the learner says how many keys it has. (`lib/piano/input/ends.ts`)
- **No touch.** When every key arrives at the same strength, soft and firm playing are not judged, and the lesson on touch says why and goes on. The lesson on the pedal lets a keyboard without one move on.
- **No sound.** A keyboard that makes no sound of its own can be sounded by the iPad, with its pedal. (`lib/piano/audio/keys.ts`)

**Help with your piano**, in Settings and on the support page, says what to look for on the piano when something is not right. Both show the text in `lib/piano/content/help.ts`. In the app the connection report is there too, as its last line.

### Listening

Listening is for acoustic pianos, and for electric ones that have nothing but an amplifier. Once chosen, it begins each time the app is opened, until it is stopped or a key arrives over MIDI. It takes whatever sound input the iPad is using, which the connection report names. As a rule that is the iPad's own microphone.

**The app plays along.** Its own sound reaches the microphone as well. The detector is handed that sound beside what the microphone hears, learns how the speaker and the room change it, and takes it out (`lib/piano/dsp/echo.ts`). What slips through is told from the learner by when the app played it and by how far it lies from the key that was due (`lib/piano/input/whose.ts`). With a beat the detector knows which notes are due, and it listens more finely for those, so that a soft key is not lost under the app's strings and bass. If the app is much louder than the piano it turns itself down. **Play along with me**, in Settings, is the way out for a room where all this fails. Demonstrations, where the learner only listens, are not listened to. The metronome click is pitched a quarter tone above D and A, between two keys where no string sounds, so the detector can tell a click from a key being struck and still hear a note that lands just after it.

**Any tuning.** Few pianos stand at concert pitch. A piano that has slipped by a whole key sounds like its neighbour, and only a key that is known beforehand can tell the two apart. So the sound check asks for two keys, middle C and the G above it (`lib/piano/input/check.ts`). From then on the detector listens at that pitch, follows it as it drifts, and the app plays in tune with the piano, the click included.

**What it cannot hear.** How firmly a key is struck and how long it is held are not judged. The lowest seven keys and the highest five are too faint or too short to be trusted, so the music does not wait for them. Because a microphone still mishears the odd note, a pass judged by ear is given a little more room than one judged over MIDI.

This was measured on a bench and not yet with an iPad on a real piano. The bench holds recordings of three pianos, and an echo of the app's own sound made up to resemble an iPad's speaker in a room. Of the notes and chords the music asks for, about 99 in 100 are heard, a tenth of a second after they are struck. Every piece in the book was tried as well, with the app playing along as loudly as the piano. There it is between 98 and 99 in 100, both where the music waits and with a beat. With the app clearly louder than the piano, and a beat, it is 97. Each piece was tried with a detector that had never heard the room. In the app it keeps what it has learned for as long as the microphone is open, so the second run is heard better than the first. Someone who plays every note right with a beat is told of a slip about three times in a thousand notes.

Progress is stored in the browser where the app is used. Settings has **Save a backup** and **Restore from a backup** for moving between browsers or devices. Restore first shows what the backup holds, turns away a file that is not a backup of this app, keeps this device's own timing settings, and can be undone until the page is closed. The first page of setup can restore a backup too. Practice time is written down every half minute, on the day it was spent, and stops counting two and a half minutes after the last key or tap.

## Installing on the home screen

Open `/piano` in Safari, tap Share, then **Add to Home Screen**. It then opens full screen and works without a connection after the first visit. The home screen app uses listening, since it runs on Safari.

## How the screens are made

The app is read from a piano bench, so a screen says little and says it large. These rules keep it that way. The pieces they name are in `components/piano/ui.tsx`.

- **A list is made of rows.** A round mark with an icon, a number or a tick, then a title, one short line under it, and at most one small thing at the right. A line that is a single sentence has no full stop.
- **One dark button.** It is the one to press next. The others are soft, outlined or plain.
- **Help and figures wait behind a tap**, in a `Fold` or a `Sheet`.
- **At the piano, words are at the top and buttons are at the keys.** `Say` holds the words over the full width and `Foot` is the one bar above the keys. What the bottom key presses stands at its left end, what the top key presses at its right end, and how the run is going in the middle. A screen that closes something, or stands between two parts, is a `Moment` with the same bar.
- **The music never moves.** A reply takes the place of the words it answers, and the bar keeps its height.

## Code map

```
app/piano/                 route, theme, page shell
components/piano/          screens and the playing surface
lib/piano/music/           pitches, scales, chords, the score model and text notation, fitting music to a shorter keyboard
lib/piano/audio/           sampled piano, metronome, scheduling, playing back a take, the strings and bass that accompany
lib/piano/input/           MIDI, Bluetooth MIDI, listening, the sound check, the note bus, hands free control
lib/piano/dsp/             note detection from audio, and taking the app's own sound out of it
lib/piano/engine/          the score follower (wait and tempo modes), which also records each run
lib/piano/learn/           progress store, spaced review, coach, what a learned piece asks for next, planner, generators, milestones
lib/piano/content/         lessons, pieces, the songbook, the learner's own music, the method, help with a piano
lib/piano/import/          reading MusicXML and MIDI files, setting them for two hands, fingering, level
lib/piano/native/          the few calls into the iPad app
ios/                       the iPad app: web view shell, MIDI, progress file
public/piano/              piano samples, icons, manifest, audio worklet
public/piano-sw.js         offline cache
```

Music is authored in a compact text notation, for example `E4q:3 D4q C4h | C4+E4+G4w:135`, described at the top of `lib/piano/music/score.ts`. Every piece and lesson is checked by tests: measures must add up, hands must not cross, and every reference must resolve. A piece can carry harmony for the players in `players`, which is heard and never shown, and tests check it against the tune. It can also carry the rhythm of its pedal changes in `pedal`, in the letters the notes use, i.e. `w | h h`. That is heard and never shown either, and it decides how long what the app plays rings on.

## Tests

```bash
npm test
```

runs the unit tests. The note detector also has an evaluation against real grand piano recordings, which are not stored in the repository. See the top of `lib/piano/dsp/tracker.eval.test.ts` for how to run it.

Adding `?mcdebug=1` to the address loads development tools, including a robot pianist that plays whatever the app is waiting for, over MIDI or as sound for the listening input.

## Credits

The piano sound is Salamander Grand Piano V3 by Alexander Holm, under Creative Commons Attribution 3.0, with one loudness layer used and each recording shortened, faded and encoded again as MP3. The music symbols come from Bravura by Steinberg, as converted for VexFlow, under the SIL Open Font License 1.1. Notation is drawn with VexFlow, and reviews are scheduled with ts-fsrs. The strings, bass and harp are made in the app from plain waves, with no recordings. Every piece is traditional, in the public domain, or written for the course.

The app shows these credits under Settings, About, Acknowledgements, with the full licence texts of every open source package its code includes. Those texts are in `public/piano/licences.txt`, written by `node scripts/piano-notices.mjs` from what the bundler actually pulls in. A test fails if the file falls behind the code.

## Privacy

The app collects nothing. Its privacy policy is in the app under Settings, About, Privacy, and on the web at `/piano/privacy`. Both show the text in `lib/piano/content/about.ts`, which has to stay true of the code. The iPad app's privacy manifest is `ios/MiddleC/PrivacyInfo.xcprivacy`.
