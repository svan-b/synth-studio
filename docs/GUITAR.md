# Fretward

A guitar teacher for an acoustic guitar and an iPad on a stand. It lives at `/guitar` in this app and is self contained, like the piano teacher beside it, so it can be moved to its own project later without untangling anything.

## What it does

- **Music in the first minute.** The app opens on a guitar drawn on the glass. Strum it with a finger, and after a few strums a band joins in. The first lesson then does the same with the real guitar: one finger, one chord, and a piece with a band.
- **Listens through the microphone.** No cable, no pickup. It hears single notes, every strum, and the chord in a strum, and has a tuner that takes you string by string.
- **Small chords first.** Every chord starts with a finger or two on the thin strings, so there are three chords on the first day and a shelf of songs by the third. The same fingers stay in place when the chord's own lesson brings the rest of it. Any chord can be held small or full, anywhere in the app, whenever the learner likes. See *Small chords* below.
- **A course of 44 short lessons.** The core course has 27 in six stages: first sounds, strumming, the campfire chords, melodies and tab, fingerpicking, and going further, which ends with a concert of your own songs. After it come four roads to take in any order: the sound of the records, taking a solo, a guitar on its own, and up the neck.
- **Any song you own.** Play a record in the room, or open a recording from Files, and the app writes out its chords, puts a capo where the learner's own chords will play it, and teaches it like any other song. The record itself plays along, slowed down with its pitch kept. Any bar can be put right with a touch. The recording never leaves the iPad. See *The ear for records* below.
- **A songbook of 104 songs**: the 41 that belong to the course and its roads, and 63 more on shelves. Old songs that belong to everyone, with their tunes and words. New songs written for this app in the sound of the records of the learner's youth. Jams, the few rounds of chords that sit under hundreds of songs. Pieces and riffs, short things that sound like something, to play round and round. Each song has a sleeve of its own, drawn from its chords. The songbook leads with a short list of songs ready tonight, names the one chord that would open each of the next ones, and puts the songs of the learner's own youth first.
- **A band to play along with.** A recorded drum kit and bass behind the learner, and the song's tune over their chords on a soft pipe, at a speed that suits their hands and with the microphone closed so the band can play at full strength. It is there from the first day: every lesson that brings a song ends by playing it with the band. The band never stops, and a learner who loses their place joins in again at the next bar. Nothing is judged. How it went is the learner's own word at the end, and it sets what the band offers next time. A voice can call out each chord just before it comes.
- **The Jam.** Strum any chords you like, round and round. Once they have come round twice the band joins in, in your key and at your speed. Change the style, the speed or a chord, and it follows from the next bar. Then take a solo over it, on five notes that all sound right. A jam can be kept as a song.
- **A teacher you can hear.** The app reads out what to do and how it went, in a natural voice that comes with it, so the learner's eyes can stay on their hands. It is quiet while they play. See *The voice* below.
- **A hand on the neck.** A drawn hand holds any chord, goes along through any change, and says what a teacher would: which finger stays, which one slides, and when the whole shape moves over.
- **Your key.** Sing one low note and one high one, and every song with a tune says which fret the capo goes on for your voice.
- **A concert.** Choose three songs and an evening. There is a poster to send, the last week rehearses the bill, and the night itself has a door, applause and a bow.
- **Speed loops.** A short piece played round and round, a few beats a minute faster after each clean time, with the best speed kept. The first time, the notes are learned with no click at all.
- **Songs written in by hand.** A learner can also write in a song from music they own, its chords bar by bar with the words under them, or a tune as tab, or load a file of such songs. Songs of the learner's own are kept on the iPad only. The songbook must not copy songs that belong to someone else.
- **Chord changes practised as changes.** Most beginners can hold a chord. What stops a song is getting to the next one in time. So new chords come with back and forth changes, and an exercise counts clean changes in a minute and keeps your best for each pair. The You page shows each change getting quicker over the weeks.
- **A practice coach for songs.** First the chord changes in your own time, since the music waits for you. Then the whole song with one strum a bar, then a strum on every beat, then the song's own strum, and speed last of all. The beat is set from how long the learner's own changes take. A change that keeps catching is taken out, practised on its own, and put back. See *How a song is learned* below.
- **Feedback that says what to fix.** Which chord a strum sounded like when it was not the one asked for, which strings did not ring, changes that came late, and strums that rushed ahead of the click.
- **Each new chord checked one string at a time**, so a muted string is told apart from a wrong note.
- **Hear yourself.** The first time through each learned song is recorded and kept, with your latest, to play back or send to family.
- **Exercises**: a chord check from names (spaced review), one minute changes, strumming with the click, and ear training.
- **A daily session** sized to the time you have, or only five minutes on a full day. It starts by tuning up, brings the new lesson early, gives most of the time to songs, and ends on a set: two to four songs the learner can already get through, one after another with the band, the ones left longest first. Two songs are in hand at a time and take turns, the one nearest to being theirs and the newest. While songs pile up, lessons leave a day or two for them, and never more than three. Every third day a jam takes the place of the exercise.
- **Made to keep you playing.** The week shows the days you played, not a run of days that one missed day would wipe out. After a break the app says welcome back and picks up where you were. After the first session you choose a time to play, and inside the iPad app a reminder comes at that time on days you have not played yet. Each session ends with what changed, and what tomorrow holds.
- **For those who have played before.** They say which chords they can play, and the course begins with what is new to them.
- **A sound check that needs no guitar.** The app plays its guitar, then its click, and you turn the iPad up until each is easy to hear from your chair, with the iPad's own volume shown.
- **The method page** in the app sets out each teaching choice, the studies behind it, and how strong the evidence is.

## How a song is learned

What stops a beginner's song is the chord change. A first try at a change takes five or six seconds, and even after some weeks of practice two seconds is good going. A strum on every beat at a slow 70 a minute leaves less than one. So a song that starts with every beat asks, on the fourth day, for something most people take months to reach.

The ladder is built around that (`lib/guitar/learn/coach.ts`):

1. **The changes, in your own time.** The music waits for each chord.
2. **One strum a bar, the whole song.** The rest of the bar is there to move.
3. **A strum on every beat.**
4. **The song's own strum.** Two good runs of it, or one clean one, at an easy speed, and the song is learned.
5. **Faster**, a step at a time, on the days the song comes back.

**The beat fits the hands.** Every change the app hears is timed, in lessons, in songs and in the minute of changes, and the time for each pair of chords is kept (`lib/guitar/learn/hands.ts`). A change not heard yet is judged from how many fingers move and from how quick the hands are elsewhere. The speed of every run with a beat comes from those times, in the coach, in the lessons and with the band. Runs with the beat then say whether the time they gave was enough, and the times are put right.

**Room is written into the music.** Where a change needs more time than a beat gives, the last strums before it are taken out, up to two beats, and the screen shows the space as the place to move, with the name of the chord to move to. The spaces close by themselves as the change gets quicker. A strum let go just before a change is never marked as missed, which is how players do it.

**A bad day ends well.** Runs that fall short are counted by the step they were of, over the whole day, whatever comes off in between, so no step goes round in circles. After three of them, or four for a tune, the step is put by until tomorrow. A part taken out to practise is let go in the same way. The day then ends on something that works: the band at one strum a bar, or once more in your own time. A learned song that has gone rusty is treated no differently. Nobody is held at a step: a change that will not get quicker is warmed up on two days, and then the beat comes in regardless.

**A delay in the sound is not the learner's.** Through Bluetooth hearing aids or a Bluetooth speaker the click arrives late, and someone playing right with it is late by the same amount on every strum. Taken at its word, that would say their hands are slow and their timing poor. So a run that is right but off by the same amount from end to end counts for nothing the first time (`lib/guitar/learn/delay.ts`). When the next one is off in the same way, the app allows for that much from then on, and says so. It finds its way back by itself too, when the speaker is changed. The timing check in Settings does the same at once.

## Small chords

What stops most people in their first weeks is the hand: a full chord asks three fingers to land together on strings that hurt. So the first shape for G, C, D, E, Em, A, Am and the other common chords is one or two fingers on the three or four thinnest strings (`lib/guitar/music/chords.ts`, `lib/guitar/learn/shapes.ts`). It is the same chord with fewer notes, and it plays any song with the band.

- **Nothing is unlearned.** The fingers of the small chord are ones the full chord keeps, on the same strings and frets. A test holds every small shape to that.
- **A chord grows with its lesson.** Until then its small shape is shown everywhere, and afterwards the full one. The learner can hold any chord either way, for a song, or for good.
- **The times are kept apart.** A small G and a full G are not the same change, so the beat is worked out from the shape in the hand. When a chord grows, the first time with the band goes easier on it.
- **Heard for what it is.** A small chord is meant for the thin strings, but a beginner's strum often takes in all six, and open bass strings that do not belong to the chord then ring along. The check goes by the notes the fingers hold. Measured on strums made with the app's own strings, quick and slow, near and at arm's length: strummed as asked, nearly every small chord is taken as right, and across all six strings 95 in a hundred. There is a price for that. Where all six strings ring, a hand that has stayed on the chord before still passes 24 times in a hundred, against 8 on the chord's own strings. A line at the end of a run says when the thick strings rang along.

There is teaching advice behind this and no study that we know of, and the method page says so.

## The voice

The voice was made ahead of time with Kokoro 82M, an open speech model (Apache licence), and comes with the app as recordings (`public/guitar/voice/`), so it needs no connection and no model on the iPad. Each text of a lesson is one recording. What the coach says is put together from sentences and clauses (`lib/guitar/audio/words.ts`): "One change took longest," and then "G to D." So its lines are written with whatever varies in a clause of its own. A line that no recording says, such as one with the name of a song of the learner's own in it, is left to the voice built into the iPad.

- An instruction is said once for each screen, and the word after a run each time. Nothing is said during a run.
- A run, an example or the next step waits until the voice has finished. *I am ready* on the main button, or the pedal, cuts it short.
- On an iPad the microphone steps aside while it speaks, for the reason given under *Sound on an iPad* below. Exercises that listen go on from where they were.
- With the band, a voice can call each chord a beat before it comes, or two beats where the music goes by quickly. It leaves out the ones that would fall on top of each other. For as long as the word lasts, the music steps back in the range where words are told apart (`makeRoom` in `lib/guitar/audio/engine.ts`), and the drums and bass go on as they were. Without that the word stood some 8 dB under the band there. With it, it stands about 13 dB over.

`scripts/guitar-voice/lines.ts` lists everything there is to say, from the lessons, the songs, the coach's own source and a list for the rooms. `scripts/guitar-voice/make.py` records what is missing and can listen to every recording with a speech recogniser and print the ones that do not sound like their words. The model learned from sentences, and a word on its own can come out wrong: a lone "E" had the vowel of "A", which would not do for the name of a chord. So a line of a word or two is said after a sentence and cut out of it. When a text changes, run it again:

```bash
python3 scripts/guitar-voice/make.py MODEL_DIR
```

Tests hold every line of every lesson, and everything the coach says to the pretend beginners in four weeks, to having its recordings.

## Made for hands on the guitar

The learner sits with a guitar on the lap and the iPad on a stand about an arm's length away. Both hands are busy, and the eyes move between the fretting hand and the screen. Every playing screen is built around that.

- **One line at the top** says what to do, or how the last try went. It is set large enough to read from the chair. Text size is a choice made at the first start and in Settings (standard, large, largest), and large is where it begins.
- **One bar along the bottom** holds every control, in the same places on every screen. Back, again and hearing it sit on one side. The next thing to do sits on the other side and is the largest button on the screen. For a left handed player the sides swap.
- **The app moves on by itself.** After a step that went well, the next one begins in a few seconds, shown as a count on the button. A touch anywhere else holds it there for as long as the learner wants to read.
- **A strum starts things.** Where the app waits to begin a run, one strum begins it. Between the parts of a session a strum carries on to the next part.
- **A foot pedal works.** Bluetooth page turning pedals are small keyboards, so the keys they send are answered: right arrow, down arrow, page down, return and space go forward, and left arrow, up arrow and page up go back or play it again. A keyboard works the same way. The pedal only ever does the plain next thing. It never skips a step, since leaving something undone should take a deliberate touch.
- **Nobody gets stuck.** Every step can be skipped with a touch. A step that is not heard right after three tries is let go and the lesson carries on, and after two failed runs the main button becomes Move on. In a song, the plan opens to show every step, and a tap on any of them goes there. Going back in the plan asks first, since it gives up steps already held.
- **Skipping is honest.** A lesson gone through without playing any of it is kept as one you know, not as one taken today: it adds no chords to your reviews and claims no milestone. A session with every part skipped does not count as the day's session. A one minute test that is stopped part way keeps no score.
- **A stray press does no harm.** For a moment after a screen changes, a press that would move on is taken to be meant for the screen before and is let pass. A strum only carries a session on when it is a real strum of several strings, not one plucked note or a knock on the guitar.
- **Leaving and coming back.** A lesson closed part way opens at the same step. A session left part way is carried on from the same part later that day, and Today shows it as it was begun, with what was done ticked. Time at the guitar is saved every half minute and whenever the app is put away, so it is never lost and never lands on the wrong day. A run with the click that is cut into by the iPad being put away is dropped, not judged.
- **Eyes on the music.** While a run with the click is under way, the words at the top step back and only the chord, the next chord, the strum and the bar stay. The chord to play is the largest thing on the screen, the next chord sits beside it and lights up in the beat before the change, and the count in fills the middle of the screen.
- **The tuner follows the string that is plucked**, so there is nothing to tap between strings, and it says Tighten or Loosen in large words.
- **Eyes on the hands.** The voice reads out each instruction and result, and a button at the top of each lesson and song turns it on and off. It is on for new learners. Those who come from an earlier version meet it on a page of what is new.

These choices follow what the best known music apps do well, and what their users complain about. Sheet music readers take page turns from a pedal. Song trainers show the next chord beside the current one, with the strum under it. Tuners find the string by ear. The most common complaint about listening apps is being held on a step the app did not hear right, which is why skipping is always one press away here.

## The iPad app

`ios-guitar/` holds a native iPad app that carries the guitar teacher inside it. It needs no connection, keeps progress in a file of its own with a dated copy in the Files app, saves recordings to the Files app, sets the reminder at your time to play, reports the iPad's volume for the sound check, and holds the screen awake on its stand. `ios-guitar/README.md` has the steps for putting it on an iPad from a Mac.

The web app does not care which of the two it runs in, with one exception: `lib/guitar/native/bridge.ts` asks the shell for the few things only the shell can do.

In a browser the app works too, including Safari on the iPad. Microphone access needs a tap there, and the reminder and the Files folder are not available.

## The sound of the app's guitar

The app's guitar is made on the device from a model of a plucked string (extended Karplus Strong, in `lib/guitar/audio/synth.ts`), with the body of an acoustic guitar as a few resonances. The pluck was shaped against real recordings: on GuitarSet, the low strings of an acoustic show their second and third harmonics about as strong as the fundamental, so the model's pluck includes the snap of a pick letting go, most on the wound strings.

The model on its own is much darker than a real guitar. Set beside 72 recordings of strummed acoustic guitar in GuitarSet, it carried about 9 dB more of its energy below 100 Hz, and 6 to 13 dB less in every band above 800 Hz, which is where the ear hears a pick on a string and where a small speaker does its work. Through an iPad that came out dull and quiet, since most of the level sat where the speaker gives nothing. So what the app plays is voiced after the model (`VOICE` and `APP_PLUCK` in `synth.ts`): plucked a little nearer the bridge, with the bottom trimmed and the upper range lifted until the balance matches the recordings. Measured as played, the share of energy in each band is now within about 2 dB of the real guitars from 100 Hz to 6.4 kHz:

| Band | Real strummed guitar | The app before | The app now |
| --- | --- | --- | --- |
| below 100 Hz | -19 dB | -11 dB | -14 dB |
| 100 to 400 Hz | -1 dB | -1 dB | -1 dB |
| 400 to 800 Hz | -13 dB | -12 dB | -11 dB |
| 800 Hz to 1.6 kHz | -16 dB | -22 dB | -16 dB |
| 1.6 to 3.2 kHz | -18 dB | -29 dB | -20 dB |
| 3.2 to 6.4 kHz | -23 dB | -35 dB | -22 dB |
| above 6.4 kHz | -30 dB | -42 dB | -27 dB |

A test holds the voicing to this, so it cannot drift back.

For loudness, every note is brought to the same level as a small speaker would give it, so a low string is as easy to hear as a high one. The sound is then evened out by a compressor, the first instant of each pick is rounded off, and a limiter guards the top, so the whole thing sits within a decibel of full scale without distorting. The click is a single tone at nearly full scale, since it has to be heard over the learner's own strumming.

## Sound on an iPad while the microphone is open

This is the main reason the app holds the microphone only while the learner is playing.

While a web page on an iPad or iPhone holds the microphone, the system plays all of that page's sound the way it would for a video call. It uses the call volume, which is lower and is set apart from the ordinary one, and a thin tone made for voices. WebKit sets this up itself and gives neither the page nor the app around the web view a way to change it. Turning echo cancellation off does not avoid it. It has been reported for years and is still so on current iPadOS (WebKit bugs 218012, 236219 and 311451). The web view's sound also lives in a process of its own, with its own audio session, so nothing the iPad shell does to the app's audio session reaches it.

An earlier build opened the microphone once and kept it. Every example was then played at the call volume with the voice tone, which is what made the app sound quiet and wrong.

So now (`lib/guitar/input/listen.ts`):

- **Screens that do not listen do not hold the microphone.** Today, Learn, Songs and You play at the iPad's ordinary volume, and the orange microphone dot is off.
- **The microphone steps aside for anything the learner should hear well.** Before an example, a note to tune to, an ear training sound, the band, a record or the voice plays, the microphone is let go and sound is put back to its ordinary strength. This takes about a third of a second. When the sound ends, listening picks up again.
- **What is played while it is coming back still counts.** It needs up to half a second to open, and that is just when somebody with their fingers in place plays. So the ear looks at what is ringing as it opens, as told under *How the listening works*.
- **Only the click, the count in and the chime play while it is open.** Those are short, bright sounds that carry in the call mode.
- **The sound check plays each the way it will be heard.** The guitar at the ordinary volume, the click with the microphone open, so each can be set with the volume buttons while it sounds.

On a computer, where none of this applies, the microphone stays open as before. For checks, `?osdebug=1&osaside=1` makes a computer behave as an iPad does, and `&osslow=400` lets the microphone take four tenths of a second to open.

## How the listening works

- **Level**: an iPad on a stand an arm's length away hears the guitar about thirty decibels more quietly than a studio microphone. The listener brings the playing up to the level the detector works at. It follows the room by its quietest moments over the last few seconds, and the playing by the level of the strikes it hears, never by the loudest sound in the room, which on an iPad is the app's own click a few centimetres from the microphone. The gain never lifts the room's hiss above a ceiling, and it is kept from one session to the next, so it starts near the right place.
- **Tuner**: YIN pitch detection on a decimated copy of the input (`lib/guitar/dsp/pitch.ts`). A bass string whose fundamental is faint can read an octave up, or once its odd harmonics fade, an octave down, so each reading carries the lower pitch that also fits, and the tuning session settles which it is over several readings (`lib/guitar/tuning/`).
- **Strikes and notes**: onsets from spectral flux, then each new sound is compared with what was ringing just before it, and notes are scored by how well their harmonics explain the new peaks (`lib/guitar/dsp/tracker.ts`). Notes the music expects next get a gentler test, so a right note is confirmed quickly. New sound that is far softer than this player ever strikes is not a strike, only two strings swelling and fading against each other as a chord rings on.
- **The guitar's own tuning**: a guitar can be well in tune with itself and still sit a fifth of the way to the next note, and the ear has to know. Nearly every strong overtone of a note or a chord falls on a note of the scale, so each strike says by itself where the guitar sits, and the last ten or so decide. What the notes were taken for has no part in it. Until 2.0 it had, and that was a trap: a long run of low notes, which say least about it, could lead the ear astray, and once it was half a note out it called right notes wrong until the app was opened again.
- **Chords**: the app always knows which chord it asked for. A strum's pitch content, read from a longer window once all six strings have sounded, is compared with that chord, with the chord before it, which is the likeliest slip, and with the other chords of the same song, which must fit more clearly to be named (`lib/guitar/dsp/chordmatch.ts`). The check is lenient by design: a chord that is nearly right passes, a chord that only adds one note to the one asked for (A7 for A) is not counted as a mistake, and a chord a fifth above the one asked for (D for G) must win clearly, since the right chord's own harmonics fall on its notes. A retry costs nothing, and Move on is always there.
- **A chord strummed again**: a chord that still rings when it is strummed again gains little but overtones, and those of a G look like a D7. So each strum is judged twice, by what is new in it and by all that sounds just after it. The whole may speak for the chord asked for only where a good part of that chord was struck afresh, since a knock on the guitar or a word said over a ringing chord leaves the whole just as it was. Where it fits another chord better it may always say so, and that is how the chord just left is caught when it is strummed again. Where hardly anything was struck afresh, it was no strum, and while the music waits nothing is said. Of 339 knocks and taps made over a ringing chord, more than half used to be called a wrong chord, and now none is. One in eight still passes for a strum of the chord that rings, about as before. Of the sounds in loud talk that are taken for a strum at all, one in four now passes, where it was one in thirteen, and one in seven is called a wrong chord, where it was more than half. A noise that passes only ever counts one more strum of the chord that rings.
- **A slow strum**: a beginner's thumb takes its time over six strings, and they can be heard one after another. The ear waits for the last of them before it looks at the chord, as far as the music leaves room. It used to take the later strings for the next strum, and to judge the chord from the first two or three.
- **What is ringing as the ear opens**: the strike of a chord played a moment too early is lost, but the strings still sound. Once at each opening the ear looks at them. By how loud they are, against this player's usual strike and against the room as it was when the ear closed, it tells a chord just played from one that has been dying away since before the app spoke. On real strums whose beginning was cut off by up to a fifth of a second it let the right chord in nine times in ten, and by up to half a second four times in five. The others were too faint by then, and were asked for again. The opening itself is never taken for a strum. What it finds can count for the learner and never against them: a wrong chord there says nothing, since they were only early.
- **The click** is pitched between frets, so the detector can tell it from a string, and the app's own demonstrations are ignored while they play. Where the iPad hears it, the click is far louder than the guitar, and a strum right on the click used to be lost under it. So while the click plays, the detector measures what is new away from the click's pitch, and a click counts as a strike too when enough new sound beside it stands clearly above the room.

## The ear for records

The listening above knows what it asked for. A record is another matter, with a singer, a bass, drums and guitars at once and nothing known about any of it. So a second ear listens to whole recordings (`lib/guitar/ear/`). It runs on the iPad, takes a few seconds for a song, and no recording leaves the device.

1. **The notes.** The spectrum is laid out by pitch, the tuning of the record is read off it, and the notes are found that together explain what is there, each with its overtones, after Mauch and Dixon (`chroma.ts`).
2. **The beat.** A small network taps its foot, and its guesses are read as the one steady row of beats that explains them best, then grouped into bars of four or three (`mel.ts`, `net.ts`, `beats.ts`).
3. **The chords.** A second small network says which chord each moment sounds like. Then the chords are chosen that fit the sound and the habits of songs at once, bar by bar, with verses that repeat helping one another (`harmony.ts`).
4. **The chart.** Every place for the capo is tried, and the one that asks least of this learner's hands is taken (`chart.ts`). The chart stays tied to the recording, so the record can play along with it, slowed down with its pitch kept (`lib/guitar/audio/stretch.ts`).
5. **Put right by hand.** One tap changes a bar's chord, moves the first beat of the bar, or counts twice as fast or half as fast (`edit.ts`).

The two networks were trained for this app, on open data, and hold some eighty thousand numbers between them. The chord network learned from the features and annotations of the McGill Billboard set (CC0). The beat network learned from the spectrograms published with *Beat This!* (CC BY 4.0). On music neither had heard:

| What is measured | Result |
| --- | --- |
| Chords, on 69 songs of the Billboard set held out: right, as a share of the time | 88 percent |
| Beats, on 42 whole songs held out, within 70 milliseconds: F measure | 0.91 |
| The first beat of the bar, on the same songs | 0.73 |
| The whole chain from sound to chart, on 50 made up pieces from the AAM set: chords right | 89 percent |
| and beats, F measure | 0.82, or 0.92 where counting twice as fast or half as fast is allowed |

So a chart is a good first draft and not the last word, which is what the app says too. It knows major and minor chords only: a seventh is written as its plain chord. It counts in fours and threes.

**The Jam** uses the same ear on somebody strumming (`lib/guitar/jam/`). The last seven seconds are listened to again with each new strum, and the shortest round of chords that explains everything so far is believed once it has come back. On 402 strums from GuitarSet the ear named the chord in 93 percent. In 200 pretend jams each, the round was right in every bar for 96 percent of steady players, 84 percent of beginners and 79 percent of shaky ones, and any chord can be put right with a touch while the band plays.

**A learner's sung note** is read by the same pitch detector as the tuner. On 40 notes held by 20 singers it agreed with Praat, the program phoneticians use, on 39.

## Evaluation on real guitars

The detector is measured against GuitarSet (Xi, Bittner, Pauwels, Ye and Bello, 2018, CC BY 4.0): six players on an acoustic guitar, recorded with a microphone, every note annotated string by string. The recordings are not stored in the repository.

1. Download GuitarSet from Zenodo (record 3371780): `annotation.zip` and `audio_mono-mic.zip`.
2. Unpack the annotations into `<dir>/ann` and the audio into `<dir>/audio`.
3. `python3 -I scripts/convert_guitarset.py <dir> <dir>/notes.json`
4. `GUITARSET_DIR=<dir> npx vitest run lib/guitar/dsp/tracker.eval.test.ts`

The recordings were made close to the guitar. To hear them as an iPad an arm's length away would, add `GUITARSET_GAIN_DB=-30 GUITARSET_HP_HZ=120 GUITARSET_NOISE_DB=-80`: thirty decibels quieter, through a small microphone with little below 120 Hz, over the hiss of a room. `GUITARSET_CLICK_DB=-24` adds the app's click on every beat of the player, six decibels above the guitar, as the iPad's own speaker puts it into its microphone.

Results on the evaluation set, as last run:

| What is measured | Close to the guitar | At arm's length | At arm's length, with a loud click on every beat |
| --- | --- | --- | --- |
| Tuner, on 124 sustained notes: right pitch | 95 percent | 94 percent | 94 percent |
| Tuner: an octave out | 1.6 percent | 1.6 percent | 1.6 percent |
| Notes in melodies, with the music to follow, as in the app: heard | 77 percent | 81 percent | 79 percent |
| and of what was named, right | 76 percent | 80 percent | 78 percent |
| Notes in melodies, without the music to follow: heard | 68 percent | 70 percent | 68 percent |
| Strums heard, every strum | 85 percent | 83 percent | 80 percent |
| Strums heard, a quarter second or more apart, as a beginner strums | 98 percent | 96 percent | 96 percent |
| The right chord passes the chord check | 92 percent | 94 percent | 93 percent |
| A wrong chord passes the chord check, against four wrong chords for each strum | 0.9 percent | 0.8 percent | 1.2 percent |
| A plain chord taken for its seventh, such as A for A7 | never, in 182 | never | never |
| How far the guitar sits from concert pitch, on 40 recordings: the middle error | 2 cents | 2 cents | 2 cents |
| and nine times in ten within | 5 cents | 5 cents | 5 cents |

Before the level control was added, at arm's length the detector heard 43 percent of melody notes and about half the strums it hears now. A loud click on every beat cut strikes found from 79 percent to 46 percent, and now costs about five points.

Until late in the making of 2.0 a chord was judged only by what was new in the strum, and from a short look where its strings came one after another. Then 77 percent of right chords passed close to the guitar, 84 at arm's length and 83 with the click, and three wrong ones in a hundred.

The chord check is set to let very few wrong chords through, at the cost of sometimes asking for a right chord again. When it does, the app still takes the chord if the detector named three of its notes on their own, and in wait mode a step that is not heard after a few tries is let go, so a learner is never held on a chord the microphone keeps mishearing.

These recordings are harder than a beginner's playing: fast jazz, rock and singer songwriter lines, and comping with quick changes. The test material in the course is slow and plain by comparison.

## Checked with pretend beginners

Every part of a course can do just what it says and the whole still be wrong for a beginner. So a test plays the course through (`lib/guitar/dev/beginner.test.ts`). The app's own planner, coach, lessons and follower run day after day in pretend time, and only the hands are made up: changes that take several seconds at first and quicken with every one practised, strums that sometimes do not ring, and a strumming hand that is never quite on the beat. There are three pairs of hands, slow, usual and quick.

This is how version 1.3 was found wanting. Over 35 days of fifteen minutes, played through several times with the luck falling differently each time:

| | Slow hands, 1.3 | 1.4 | 2.0 | Usual hands, 1.3 | 1.4 | 2.0 | Quick hands, 1.3 | 1.4 | 2.0 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Runs with a beat that came off, percent | 26 to 33 | 74 to 99 | 70 to 89 | 18 to 27 | 95 to 100 | 93 to 99 | 37 | 100 | 100 |
| Different songs played | 2 | 11 to 13 | 14 | 3 | 15 to 17 | 15 to 17 | 8 | 17 to 18 | 20 to 21 |
| Songs that are theirs | 1 | 4 to 9 | 6 to 11 | 2 | 12 to 14 | 13 to 14 | 7 | 15 to 16 | 18 |
| Lessons taken | 7 | 14 to 16 | 15 to 16 | 8 | 17 | 17 | 12 | 18 to 19 | 19 to 20 |
| Most days in a row with no new lesson | 20 | 3 | 3 | 15 | 2 to 3 | 2 | 10 | 2 | 2 |

In 1.3 the first step with a beat was a strum on every beat, and a song was learned only at full speed, with the next song and the next lesson waiting behind it. A song is now theirs once its own strum comes off at an easy speed, or once it goes well with the band near three quarters speed with a strum on every beat, so part of the third row is the change of rule. The hands are a guess at real ones, set from what guitar teachers tell students to expect. They show where the course asks for too much. They do not prove how a person will learn.

Two more checks go with it. Two weeks are played through a pretend Bluetooth speaker, with every click late, and must go as well as any others. And hands that take the same time over every change, however long they practise, sit down with a song until the coach ends the day, which it must do within a dozen runs or so. Before that was checked, some songs went on for ever at some speeds of hands.

`npm test` plays four weeks with each pair of hands, with the same luck every time, and fails if they come out worse than a set least. For slow hands that is eight runs in ten with a beat coming off, four songs that are theirs and twelve lessons, with never more than four days between one new lesson and the next. To read every day of a month:

```bash
REPORT=1 HANDS=slow npx vitest run lib/guitar/dev/beginner.test.ts
```

## Checked with a pretend guitarist

Nothing puts a learner off like playing it right and being told it was wrong. So every piece in the app, the 104 songs and every playing step of the lessons, is also played just as it is written, on the synthesised guitar, to the app's own ear and its own follower (`lib/guitar/dev/player.ts`). Each is played as a microphone close by hears it, and as an iPad on a stand an arm's length away does, 520 times through in all. Whatever the app then calls wrong or does not hear is the app's own mistake:

| | With the beat: called wrong | not heard | With the music waiting: called wrong | had to be played again |
| --- | --- | --- | --- | --- |
| Strummed songs | 0 to 0.1 percent | 0.3 to 0.4 | 0 | 0 |
| Tunes | 0.2 | 0.1 | 0 to 0.1 | 0.3 to 0.5 |
| Picked chords | 0 | 0 | 0.2 to 0.7 | 0.2 to 1 |
| Bass notes between brushes | 0 | 0 | 0 | 0 |

It has to catch real slips as well. With one single note in seven played a fret or two out, or on the string beside it, the app caught 573 of 574 while the music waited, and 88 percent with the beat going. Nearly all the rest were counted from a pluck in time whose pitch could not be made out, and 1 in 390 was taken for the right note. In a strummed song with a beat the bass notes are only timed. Their pitch is not judged.

The same pieces are played on a guitar that sits a third of the way to the next note, and to an ear that begins with a wrong idea of the tuning, nearly half a note out. It has to find its way within half a dozen notes and say nothing against right ones after that.

A few pieces of each kind are played by `npm test`. To play all of them, or some, or with slips:

```bash
EVERY=1 npx vitest run lib/guitar/dev/played.test.ts
```

```bash
EVERY=1 ONLY=lamplight,steady-thumb SLIPS=0.15 npx vitest run lib/guitar/dev/played.test.ts
```

## Checked end to end

The development robot (`?osdebug=1`) plays the running app as a learner would. What the app asks for goes in as sound at the listening input, each string stopped when it is plucked again as on a real guitar, and the robot presses only what is on the screen. It is run on the very files that go into the iPad app, with the voice on and the microphone stepping aside whenever the app speaks or plays, as it does there (`&osaside=1`).

- **All 44 lessons** go through from the first step to the last, with their bands, jams and quizzes. In about two hours of playing, a handful of strums played right were called wrong or unclear.
- **Songs of every kind** go from the first play through to learned and recorded: strummed songs, a waltz, a tune, a picked piece, bass notes between the strums, and power chords. So does one with every strum reaching the app a fifth of a second late, as through a Bluetooth speaker. After the second run the app allows for it and says so.
- **Four days of a new learner**, from the first lesson on, each session as the planner lays it out, with its lesson, its song and its set.
- **The rest of the rooms**: the four exercises, the speed loops, the Jam with its solo, finding the key of a voice, and a concert from the plan to the bow.
- **A record**, from a file, and played in a room through a microphone with nothing below 180 Hz. Of the ten bars it heard that way every chord was right.
- **Progress saved by 1.4** opens with every lesson, song, review and recording in its place.
- **A stand in for the iPad app's bridge.** From the first screen on, listening starts without a tap, and progress, the backup and a concert's poster reach the app. The page half of the app's own self test passes.

These runs find what unit tests do not. Version 2.0 had several faults that only showed on an iPad, where the microphone rests while the app speaks: the Jam and the key page did nothing at all, and a run with the beat began again under its own verdict and wiped the marks. They also brought to light the ear that lost the guitar's tuning, a touch on a chord picture that left the app deaf for five seconds, the first strum after the voice, which was lost whenever a learner was quicker than the microphone, and a chord that could be called another one when it was strummed again while it rang. Earlier versions had bass notes in waltz patterns that could never be matched, plain chords taken for their seventh, every known chord compared with every strum, and fingerpicking judged too harshly.

What they cannot show is how it sounds in a room, and how a real guitar and a real iPad get along. `ios-guitar/README.md` has a list for that.

## Code map

```
app/guitar/                 route, theme, page shell
components/guitar/          screens, the tuner, chord pictures, the hand, tab, the playing surface, sleeves
lib/guitar/music/           pitches and strings, chord shapes, the score model and text notation
lib/guitar/audio/           the plucked string model, the engine, metronome, scheduling, the band, records slowed down, the voice
lib/guitar/input/           listening, the note and strike bus
lib/guitar/dsp/             pitch, note and strike detection, chord matching
lib/guitar/ear/             whole recordings: their beat, bars and chords, and a chart to play
lib/guitar/jam/             finding a round of chords in somebody strumming, a band that goes round, notes for a solo
lib/guitar/engine/          the follower (wait and tempo modes), which records each run
lib/guitar/learn/           progress store, spaced review, how quick the hands are, how each chord is held, coach, planner, concerts, the singing voice, milestones, recordings, the songbook, songs of your own
lib/guitar/content/         lessons, songs, the method
lib/guitar/content/shelves/ the songbook's shelves, and the check every song on them must pass
lib/guitar/native/          the few calls into the iPad app
lib/guitar/dev/             a robot guitarist that plays the running app, a pretend one that plays every piece to the ear, and pretend beginners who go through the course
ios-guitar/                 the iPad app: web view shell, progress file, recordings, reminders
public/guitar/              icons, manifest, audio worklet, the band's sounds, the two networks, the voice, applause, the title type
public/guitar-sw.js         offline cache
scripts/guitar-voice/       what the voice says, and the program that records it
scripts/convert_guitarset.py   GuitarSet annotations to one file, for the evaluation
```

Music is written in a compact text notation, described at the top of `lib/guitar/music/score.ts`: single notes with their string (`E4q@1`), chords by the beat (`G . . . | C . G .`), strum patterns (`D.DU.UDU`) and picking patterns (`p 3 2 1 2 3`). Every song and lesson is checked by tests: measures must add up, every note must be playable in first position or have a string given, the words must line up with the chords, and no song asks for a chord before the lesson that teaches it.

## Tests

```bash
npm test
```

runs the unit tests, including the listening chain on the app's own synthesised guitar. Adding `?osdebug=1` to the address loads development tools, including a robot guitarist that plays whatever the app is waiting for, as sound into the listening input, the way a microphone would hear a real guitar.

## Credits

`public/guitar/credits.txt` lists everything in the app that others made, with its licence, and the app shows it in Settings, under Who to thank: the drums (DRSKit by DrumGizmo.org, CC BY 4.0), the bass (FluidR3 by Frank Wen, MIT), the voice (Kokoro 82M by hexgrad, Apache 2.0), the applause (recordings given to the public domain), the data the ear learned from, and the type of the titles (Bricolage Grotesque, SIL Open Font License). Note detection was evaluated on GuitarSet, Creative Commons Attribution 4.0. Review scheduling: ts-fsrs. Every song in the app is traditional, in the public domain, or written for it. A song counts as public domain here only when it was published in 1930 or earlier and every named writer died in 1955 or earlier, so it is free in the United States, Canada and Europe alike. Songs still under copyright are never stored in this repository. A learner may write in or load the chords of songs from music they own, and those stay on their own iPad.
