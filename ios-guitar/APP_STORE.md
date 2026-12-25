# Submitting Fretward to the App Store

Everything App Store Connect asks for, ready to paste, and what is already done in the project.

## The name

The app is called **Fretward**. It was renamed from Open String on 25 November 2026, because a guitar app called *Open String Guitar Chords* is already on the App Store for iPad. Searches found no app called Fretward. App Store Connect checks the name when the app record is created; if it is refused there, choose another and change it in the places listed below.

The name is in a handful of places: the home screen name in `ios-guitar/OpenString/Info.plist` (`CFBundleDisplayName`), the web app's title in `app/guitar/layout.tsx` and `public/guitar/manifest.webmanifest`, the welcome screen in `components/guitar/Onboarding.tsx`, the reminder title in `ios-guitar/OpenString/Reminders.swift`, and the wording of a few screens and documents. The project and folder are still called OpenString, which nobody sees. Saved progress and recordings keep their old storage names, so nothing already on an iPad is lost.

## What is already done

- **Privacy manifest.** `ios-guitar/OpenString/PrivacyInfo.xcprivacy` says the app does no tracking and collects no data, and gives Apple's reason for the one API that needs one: UserDefaults (reason CA92.1, the app's own settings). It is in the Xcode project and is copied into the app.
- **Privacy policy.** On the web at `/guitar/privacy`.
- **Support page.** On the web at `/guitar/support`.
- **Encryption.** `ITSAppUsesNonExemptEncryption` is set to false in `Info.plist`, so App Store Connect will not ask about export compliance for each build.

## App Store Connect

**Name** (30 characters at most). Fretward

**Subtitle** (30). A guitar teacher that listens

**Primary category.** Education. **Secondary category.** Music.

**Privacy Policy URL.** https://synth-studio.vercel.app/guitar/privacy

**Support URL.** https://synth-studio.vercel.app/guitar/support

The site is on Vercel's free Hobby plan, which is meant for non commercial use. If the app will be sold, consider a paid plan or a domain of your own for these pages.

**Copyright.** 2026 Scott Van Bolhuis

**App Privacy** (the privacy label). Answer that you do not collect data from this app. Recordings and progress stay on the iPad and leave it only when the user shares them, which Apple does not count as collection. The result shown on the store is "Data Not Collected".

**Content rights.** From 2.0 answer yes, the app contains third party content, and yes, you have the rights to it. The drums, the bass, the voice, the applause and the type of the titles were made by others and come under open licences that allow a paid app (CC BY 4.0, MIT, Apache 2.0, public domain, SIL Open Font License). `public/guitar/credits.txt` has each of them, and the app shows it in Settings, under Who to thank. The songs are traditional, in the public domain or written for the app. A song the learner brings is their own copy and stays on their iPad.

**Age rating.** None of the content questions apply. No unrestricted web access, no user generated content shared with others, no messaging. The result should be 4+.

**Price.** Your decision.

**Promotional text** (170)

> Play it any record you own and it writes out the chords, then teaches you the song. Strum a few chords and a band joins in. Music on the first day, with one finger.

**Keywords** (100, separated by commas, with no words repeated from the name or subtitle)

> learn,lessons,chords,tuner,strumming,acoustic,beginner,songs,jam,capo,fingerpicking,tab,practice

**Description** (4000)

> Fretward is a guitar teacher that listens. Set your iPad on a stand, sit with your guitar, and it hears you play through the microphone, with nothing to plug in.
>
> MUSIC ON THE FIRST DAY
> One finger, one chord, and a band comes in behind you. Every chord starts small, with a finger or two, so you play songs while your fingertips are still getting used to the strings. The rest of each chord joins in when you are ready for it.
>
> ANY SONG YOU OWN
> Play a record in the room, or open a recording from Files, and Fretward writes out its chords. It puts the capo where the chords you know will play the song, and finds a speed that suits your hands. Then you play along with the record itself, slowed down and still in tune. If a chord came out wrong, touch it and put it right.
>
> THE JAM
> Strum any chords you like, round and round, and a drummer and a bass player join in, in your key and at your speed. Change the style, the speed or a chord, and they follow. Then take a solo on five notes that always fit.
>
> A TEACHER YOU CAN HEAR
> A natural voice tells you what to do and how it went, so your eyes can stay on your hands. A drawn hand shows any chord and goes along with you through every change, and says which finger can stay where it is.
>
> A BEAT THAT FITS YOUR HANDS
> What stops a song is getting to the next chord in time. Fretward hears how long each change takes you and sets the beat so that your changes fit inside it. First one strum a bar, then a strum on every beat, then the song's own strum. A change that keeps catching is taken out, practised and put back.
>
> A SONGBOOK TO GROW INTO
> 104 songs, with the ones you can play tonight at the top. Old songs everyone knows, new songs in the sound of the records you grew up with, rounds of chords to jam on, and pieces to pick, from Für Elise to a Bach bourrée.
>
> 44 SHORT LESSONS
> 27 of them take you from your first chord to a concert of your own songs. After that there are four roads to take in any order: the sound of the records, taking a solo, a guitar on its own, and up the neck.
>
> A CONCERT OF YOUR OWN
> Choose three songs and an evening. Fretward makes the poster, rehearses you through the week, and opens the doors on the night.
>
> SING IT IN YOUR KEY
> Sing one low note and one high one, and each song with a tune says where the capo goes for your voice.
>
> A SESSION FOR TODAY
> Each day has a short session planned for the time you have, even when that is five minutes. It begins with tuning up and ends with a set, a few of your own songs with the band.
>
> HANDS STAY ON THE GUITAR
> Large text you can read from your chair. The app moves on by itself after a step that goes well, one strum starts the next, and a Bluetooth page turning pedal works too.
>
> HEAR YOURSELF
> The first time through each song you learn is recorded and kept, to play back or send to family.
>
> PRIVATE
> No account, no advertising, no tracking, and no connection needed. Your progress, your recordings and the songs you bring stay on your iPad.

**Notes for App Review**

Paste the whole of `ios-guitar/REVIEW_NOTES.txt`.

**What's New in This Version** (2.0)

> The biggest update yet, with a new look throughout.
>
> Any song you own. Play a record in the room or open one from Files. Fretward writes out its chords, puts the capo where the chords you know will play it, and lets you play along with the record, slowed down and still in tune.
> The Jam. Strum any chords, round and round, and a drummer and a bass player join in. Then take a solo.
> Small chords. Every chord now starts with a finger or two, so there are songs from the first day. The rest of the chord comes later.
> A teacher you can hear. A natural voice says what to do and how it went. Turn it on or off at the top of any lesson.
> A hand that shows any chord, and any change.
> A real drum kit and bass in the band, and a voice that can call out the chords.
> Seventeen new lessons on four roads after the course, and nineteen new songs.
> A concert of your own, with a poster to send.
> Your key. Sing two notes, and each song says where the capo goes for your voice.
> Only five minutes? There is a session for that.
> A sharper ear. Slow strums and chords played over and over are heard for what they are, and a knock on the guitar is no longer called a wrong chord.
> The app now finds its way with a guitar tuned a little high or low, and no longer loses the tuning in the middle of a session.
> In songs you added yourself, the app's own guitar now follows the capo.
> The dated copies of your progress in the Files app can be opened again, from Settings.
>
> Your progress, songs and recordings are all still here.

If 1.4 was never released, add its notes, which follow, and those of 1.3 in the same way.

**What was new in 1.4**

> The beat now fits your hands. The app hears how long each chord change takes you and sets the beat to match, with room in the music to move.
> New songs start with one strum a bar, then a strum on every beat, then the song's own strum. Speed comes last, and a song is yours before it is perfect.
> The band is there from the first day, and plays the tune over your chords.
> Each session ends with a set, a few of your songs one after another with the band.
> New lessons and songs come steadily, and yesterday's song makes way for another.
> With Bluetooth hearing aids or a Bluetooth speaker the click arrives a little late. The app now notices by itself and allows for it.

**What was new in 1.3**

> A songbook of 85 songs to grow into, with the songs you can play tonight at the top. Choose one and it gets a few minutes of every session.
> Play a song with a band behind you, at the speed you choose.
> Speed loops: a short riff played round and round, a little faster each clean time.
> Add songs of your own from music you own.
> The app hears your guitar better from a stand an arm's length away, and hears strums that land right on the click.
> Chord charts no longer print two chords over each other.

## Screenshots

App Store Connect needs screenshots for the 13 inch iPad, 2752 by 2064 pixels in landscape. Smaller iPads use the same set. The app looks new in 2.0, so the old set has to go. `ios-guitar/screenshots/` has a new one, ten pictures taken from the app itself in a browser at that size. Ten is the most the store takes, and the first three are the ones people see in a search, so upload them in this order.

1. `01-jam.png`, four chords going round with the band.
2. `02-record.png`, a record written out as chords, with the choice of capo. The band and the record are made up for the picture.
3. `03-today.png`, the session for today.
4. `04-song.png`, a song with the band, just before a change of chord.
5. `05-lesson.png`, the hand that shows a chord.
6. `06-solo.png`, the notes that fit a solo.
7. `07-songs.png`, the songs a learner can play.
8. `08-concert.png`, the concert and its poster.
9. `09-learn.png`, the lessons.
10. `10-you.png`, days played, and hands getting quicker.

Every song named in them is in the public domain, or was written for the app.

The screen recording named in the review notes shows an earlier version. Make a new one on an iPad before submitting, and change the address or the file behind it.

## The submission itself

1. Put the website of this version online first. The privacy page has changed, since the app now also listens to records and to a sung note. Then open the privacy and support addresses and check they show the pages, with the date of this version on the first.
2. Build the web app into the project, `ios-guitar/build-web.sh`, then open `ios-guitar/OpenString.xcodeproj` in Xcode.
3. Under Signing and Capabilities, choose your team. The bundle identifier is `com.scottvanbolhuis.fretward`. It cannot change after the first upload.
4. Product, Archive, then Distribute App to App Store Connect.
5. In App Store Connect, fill in the fields above, add the screenshots, choose the build, and submit for review.
