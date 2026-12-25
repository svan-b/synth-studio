# Submitting Keyward to the App Store

Everything App Store Connect asks for, ready to paste, and what is already done in the project.

## The name

The app is called **Keyward**. It was renamed from Middle C on 25 November 2026, because an iPhone app called *Middle C: Piano Scales & Chords* is already on the App Store and MIDDLE C is a registered US trademark (6014537) in class 41. Searches found no app called Keyward. App Store Connect checks the name when the app record is created; if it is refused there, choose another and change it in the places listed below.

The name is in a handful of places: the home screen name in `ios/MiddleC/Info.plist` (`CFBundleDisplayName`), the web app's title in `app/piano/layout.tsx` and `public/piano/manifest.webmanifest`, the welcome screen in `components/piano/Onboarding.tsx`, and the wording of a few screens and documents. The project and folder are still called MiddleC, which nobody sees. The saved progress key `middle-c-v1` must not change, or progress already on an iPad would be lost. The musical note middle C in the lessons is not the app's name and stays as it is.

## What is already done

- **Privacy manifest.** `ios/MiddleC/PrivacyInfo.xcprivacy` says the app does no tracking and collects no data, and gives Apple's reasons for the two APIs that need one. These are UserDefaults (reason CA92.1, the app's own settings) and the system clock CoreMIDI times notes with (reason 35F9.1, measuring time between events in the app). It is in the Xcode project and is copied into the app.
- **Privacy policy.** In the app under Settings, About, Privacy. On the web at `/piano/privacy` (see below). Both show the same text, from `lib/piano/content/about.ts`.
- **Credits and licences.** In the app under Settings, About, Acknowledgements, with the full licence texts a tap away. The texts are in `public/piano/licences.txt`, written by `node scripts/piano-notices.mjs` from what the app's code actually includes. The iPad build runs it each time, and a test fails if it falls behind.
- **Encryption.** `ITSAppUsesNonExemptEncryption` is set to false in `Info.plist`, so App Store Connect will not ask about export compliance for each build.
- **Files.** `Info.plist` names the two MusicXML file types the way the MusicXML specification asks for, so the iPad's file picker can offer them. The app opens files the learner picks and never looks for any itself.
- **Nothing from elsewhere in this repository ships in the app.** The build leaves out the code of the site's other pages.

## App Store Connect

**Name** (30 characters at most). Keyward

**Subtitle** (30). A piano teacher for your stand

**Primary category.** Education. **Secondary category.** Music.

**Privacy Policy URL.** https://synth-studio.vercel.app/piano/privacy

The site is on Vercel's free Hobby plan, which is meant for non commercial use. If the app will be sold, consider a paid plan or a domain of your own for this page and the support page.

**Support URL.** https://synth-studio.vercel.app/piano/support

**Copyright.** 2026 Scott Van Bolhuis

**App Privacy** (the privacy label). Answer that you do not collect data from this app. The result shown on the store is "Data Not Collected".

**Content rights.** Answer yes, the app contains third party content, and yes, you have the rights to use it. That content is the piano recordings (Creative Commons Attribution, credited in the app), the music font (SIL Open Font License, credited in the app), and music that is traditional or in the public domain.

**Age rating.** None of the content questions apply. No unrestricted web access, no user generated content, no messaging. The result should be 4+.

**Price.** Your decision.

**Promotional text** (170)

> Play the opening of the Moonlight Sonata tonight, on whatever piano you have. You take the bass, one key at a time, and Keyward plays the rest and waits for you.

**Keywords** (100, separated by commas, with no words repeated from the name or subtitle)

> lessons,learn,sheet music,sight reading,MIDI,keyboard,practice,beginner,chords,scales,notes,theory

Leave out piano makers' names, such as Yamaha, and other apps' names. Apple rejects keywords that use trademarks you do not own.

**Description** (4000)

> Play the opening of the Moonlight Sonata tonight, on your own piano or on the screen. You take the bass, one key at a time, and Keyward plays the rest and waits where you wait. Phrase by phrase more of it becomes yours, until the app has nothing left to play.
>
> Keyward is a piano teacher for the music stand, and it works with the piano you have. It listens to an upright or a grand and plays along in tune with it. A digital piano or keyboard of any maker it follows key by key, over a cable or Bluetooth. Your hands stay on the piano and your eyes on the music.
>
> A PIECE YOU CHOOSE
> After your first tune you pick a piece, and every session opens with it until you have learned it. The songbook has the opening of the Moonlight Sonata, the part of Für Elise that everyone knows, the opening of Clair de lune, all of Chopin's Prelude in E minor, the tunes everyone can hum from The Entertainer and the Turkish March, and more. The longer ones come in parts you learn one at a time, and some famous openings take one sitting.
>
> OPEN YOUR OWN MUSIC
> Sheet music you have as a MusicXML or MIDI file, i.e. from MuseScore on a computer, can go on the stand too. Keyward suggests a fingering, finds you a part you can play, and teaches it like any other piece.
>
> LEARN FROM THE FIRST NOTE
> The first lesson is a tune. From there a course of 39 short lessons goes as far as Bach, Beethoven and Satie. You learn tunes by ear and by shape first, then read them on the staff. Reading, rhythm, sharps and flats, chords, scales, the pedal, playing by ear and making music up each have lessons of their own. If you already play, start further in.
>
> A COACH THAT LISTENS
> It finds what you already know and skips it, breaks the rest into phrases, brings the hands together early, and speeds up only once a passage holds. When something goes wrong it says where and what, such as slips in measure 3, quick notes running ahead, or long notes let go too early. When a spot will not come, it leaves it for another day. A page in the app sets out the research behind each choice, and how strong it is.
>
> STRINGS THAT FOLLOW YOU
> From your first tune, a few strings and a bass play with you. With a beat they keep it. Without one they wait for you and change chord when you get there.
>
> THEN MAKE IT MUSIC
> Once a piece is learned, bring its tune out over the other hand, shape its phrases and play it by heart. The app shows how strongly you played each hand and says where to change it.
>
> YOUR HANDS STAY ON THE KEYS
> On a connected piano the top key means go on and the bottom key means again. The pedals and Bluetooth page turners work too. A question about a note is answered by playing it.
>
> A SESSION FOR TODAY
> One button starts it. Your own piece comes first, and then a lesson or an exercise for the time you have. If you are called away, it picks up where you stopped. If you were away for weeks, it welcomes you back with your piece, a step easier than you left it.
>
> HEAR YOURSELF
> Play back your own playing with the music following along. The first time through each piece is kept beside the latest, so you can hear how far you have come.
>
> EXERCISES
> Note reading with spaced review, rhythm, playing by ear, sight reading, scales and arpeggios, and chords from symbols. Each opens once a lesson has prepared you for it.
>
> WHAT YOU NEED
> Any piano. An upright, a grand or an old electric piano is heard through the iPad's microphone, even when it is well out of tune. A digital piano or keyboard with USB or Bluetooth MIDI is followed exactly, and the app can play on the piano itself, as firmly as you do. Sixty one keys are enough for the whole course, and a keyboard with no sound of its own can sound from the iPad. Hearing your own playing back, shaping by touch and running the app from the keys need a piano that is connected. No piano yet? Play on the screen.
>
> PRIVATE
> No account, no advertising, no tracking. Your progress and your music stay on your iPad.

**Notes for App Review**

> No account or sign in is needed, and the app works without an internet connection.
>
> The app is meant to be used at a piano, a digital one connected over MIDI by USB cable or Bluetooth, or an acoustic one heard through the microphone. Without a piano, the whole course can be reviewed with the keys on the screen. On first launch there is one large key. Tap it about sixteen times and it becomes a short piece of music, or tap Skip. Then choose No, this is new, and on the page What will you play on? choose No piano yet. The first lesson opens by itself. The connection is under Settings, Your piano.
>
> The microphone is used only to work out which notes are played on an acoustic piano. The app asks for permission only when the learner chooses that way of playing. The sound is worked on as it arrives, on the iPad, and is never recorded or sent anywhere.
>
> All music in the app is traditional, in the public domain, or written for the app. Under Pieces, Open your own music, a learner can open a sheet music file of their own (MusicXML or MIDI) with the system's file picker. The app offers no music to download and has no way to search for or share any. A file is read on the iPad and goes nowhere else.
>
> Bluetooth is used only to connect to a piano's Bluetooth MIDI.

## What's new in 1.3

For the update's "What's New in This Version" field.

> Play the whole piece from the first day. Choose any piece and take a part you can play, such as the bass, one low note at a time. The app plays all the rest and waits where you wait. Each phrase you learn becomes yours, until the app has nothing left to play.
>
> Open your own music. Sheet music saved as MusicXML or MIDI, i.e. from MuseScore on a computer, goes on the stand with a suggested fingering and the same coach as any other piece.
>
> A new beginning. The first thing you do is make music, the first lesson is a tune, and after it you choose a piece of your own.
>
> The app plays more like a pianist. The pedal lets the harmony ring, and it plays as softly or as firmly as you do.
>
> Your piano, whichever it is. Stand the iPad on an upright or a grand and the app hears what you play, plays along, and tunes itself to your piano. Digital pianos and keyboards of every maker work too, down to a small one with no sound of its own, and Settings has help for each kind.
>
> A calmer app. The music is larger and Today is about one thing, your piece. Every screen says less, Settings is a page of short lines, and at the piano all buttons stand in one place, right above the keys.

## What's new in 1.2

If 1.2 was never released, put this under the text for 1.3.

> You no longer play alone. A few strings and a bass now play with you, from your first tune on. When there is a beat they keep it, and when there is none they follow you, however long you take.
>
> A learned piece now has more to give. Bring its tune out over the other hand, shape its phrases, then play it by heart. The app draws how strongly you played each hand and tells you where to change it. The lesson on touch teaches both. Shaping and balance need a piano connected by cable or Bluetooth.

## What's new in 1.1

If 1.1 was never released, put this under the text for 1.2.

> A songbook of famous music. Moonlight Sonata, Für Elise, Clair de lune, The Entertainer, Rondo alla Turca, the Toccata in D minor and more, with longer works in short parts you can finish. Choose a piece and it gets time in every session. Progress now counts the days you played this week instead of days in a row. Some scores are drawn more cleanly.

## Screenshots

App Store Connect needs screenshots for the 13 inch iPad, 2752 by 2064 pixels in landscape. A set at that size is made by the browser tests in this project and is sent with this guide. Smaller iPads use the same set.

## The submission itself

1. Bring this version to `main` first, because the site shows what is there. Then open the privacy and support addresses. The date on the privacy page has to be the one in `lib/piano/content/about.ts`, 24 December 2026 for version 1.3, and the support page has to show Help with your piano.
2. Build the web app into the project, `ios/build-web.sh`, then open `ios/MiddleC.xcodeproj` in Xcode.
3. Under Signing and Capabilities, choose your team. The bundle identifier is `com.scottvanbolhuis.keyward`. It cannot change after the first upload.
4. Product, Archive, then Distribute App to App Store Connect.
5. In App Store Connect, fill in the fields above, add the screenshots, choose the build, and submit for review.
