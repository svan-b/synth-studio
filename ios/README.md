# Keyward for iPad

The iPad app is a thin native shell around the piano teacher. The teacher is a web app (`/piano` in this repository). The shell carries it inside the app as plain files, so it opens with no connection, and gives it three things a web page on an iPad cannot have:

- **MIDI from the piano**, by USB cable or Bluetooth, through the iPad's own MIDI. No special browser is needed.
- **A file of its own for progress**, which survives the web view's storage being cleared. A dated copy also goes into the Files app under Keyward each day you practise.
- **The whole screen**, kept awake while it sits on the music stand.

## Putting it on your iPad

You need a Mac with Xcode (free from the Mac App Store), your iPad, and a cable between them.

1. Get the project onto the Mac, with the web app already inside it. Either use a ready made copy of this folder that already contains `MiddleC/web`, or clone this repository and run `./ios/build-web.sh` in Terminal (that route needs Node.js).
2. Open `MiddleC.xcodeproj` in Xcode.
3. In the left sidebar click the blue **MiddleC** at the top, then the **MiddleC** target, then the **Signing & Capabilities** tab. Tick **Automatically manage signing** and choose your name under **Team**. If no team is listed, choose **Add an Account** and sign in with your Apple ID.
4. If Xcode says the bundle identifier is not available, change `com.scottvanbolhuis.keyward` to anything of your own, i.e. `com.yourname.keyward`.
5. Plug the iPad into the Mac. On the iPad, tap **Trust** if asked. The first time, the iPad also needs **Developer Mode** switched on: Settings, Privacy & Security, Developer Mode, then restart.
6. At the top of the Xcode window choose your iPad as the place to run, then press the Play button.
7. The first time, the iPad may refuse to open the app. On the iPad go to Settings, General, VPN & Device Management, tap your Apple ID under Developer App, and tap **Trust**. Then open Keyward.

With a free Apple ID the app stops opening after 7 days. Plug the iPad in and press Play again to renew it. Progress is kept. With a paid Apple Developer membership it lasts a year.

On a Mac with an Apple chip you can also choose **My Mac (Designed for iPad)** as the place to run, to try the app on the Mac itself with the piano plugged into the Mac.

## Using it

Plug the piano's USB TO HOST socket into the iPad and open the app. It finds the piano by itself, whoever made it. A cable is the surest link and has the least delay.

An acoustic piano needs no cable. Stand the iPad on it and choose **An acoustic piano** in setup, or **Listen through the microphone** in Settings. Two keys tell the app how the piano is tuned. After that it hears you, plays along in tune with your piano, and listens again each time you open it.

Settings, Your piano, has **Help with your piano**, for every kind of piano and what can get in its way.

### Bluetooth

Many digital pianos have two separate Bluetooth links, and they are easy to mix up. On a Yamaha P-525 they are called P-525 MIDI and P-525 AUDIO.

- **Bluetooth MIDI** carries the keys. This is the one the app needs. It is joined inside the app: Settings, **Pair a Bluetooth piano**, then choose the entry that has MIDI in its name. Bluetooth has to be switched on at the piano first. This link never appears in the iPad's own Settings.
- **Bluetooth audio** carries sound from the iPad to the piano's speakers. This is what the iPad's own Settings shows. The app does not need it, and it makes the iPad's sound arrive late, so the click lags behind your hands. If the app says the iPad's sound is going over Bluetooth, switch that link off in the iPad's Settings.

If the piano is connected by cable and by Bluetooth at the same time, the app uses the cable and says so in Settings. Each key is heard once and each demonstration note is played once.

### Without touching the screen

The app is driven from the piano, so your hands can stay on the keys.

- The **top key** of the piano always means go on. It starts the day's session, turns a page, skips a step and goes on to the next part.
- The **bottom key** always means again. On a page of words it means back.
- On a page with no music, the **right pedal** means go on as well, as long as no key was played a moment before. With a three pedal unit the middle pedal means go on and the left pedal means again. While you are in the middle of playing something they stay pedals, so the soft pedal in a quiet passage starts nothing over.
- A Bluetooth page turning pedal, the kind used with sheet music apps, works too. Forward means go on and back means again.
- A question about notes is answered by playing the note itself. Other questions are answered with the keys C, D, E and F, shown beside each answer.
- The hint on a button names the key that does the same thing, and the button stands at that end of the bar above the keys. Settings, Buttons on the piano, can switch the end keys or the pedals off.

A session can be stopped at any point. The Today page then offers to carry on from where it stopped, for the rest of that day.

### Demonstrations

When the piano can receive notes, the app plays its demonstrations on the piano itself, as firmly as you tend to play, so they are as loud as your own playing. Settings has the choice between the piano and the iPad's speaker.

### If something lags

Open Settings, then **Help with your piano**. Its last line is the **Connection report**. It shows how long keys take to reach the app, where the iPad's sound is going and how late it is, and how smoothly the screen is drawing. **Share it** sends the figures on.

## How it is put together

```
MiddleC/MiddleCApp.swift     the app's entry point and its one window
MiddleC/WebScreen.swift      the web view, and the messages between page and app
MiddleC/AppFiles.swift       serves the web app from the `web` folder as middlec://localhost/piano
MiddleC/PianoLink.swift      the piano, over the iPad's MIDI
MiddleC/ProgressFile.swift   progress on disk, and the dated copies in Files
MiddleC/Bridge.js            runs in the page first: adds MIDI and says this is the app
MiddleC/SelfTest.swift       a check the app runs on itself when built in the cloud
MiddleC/web/                 the web app, written by build-web.sh (not kept in git)
```

The page and the app talk through one channel, described at the top of `Bridge.js`.

When the web app changes, run `./ios/build-web.sh` again and press Play in Xcode.

For work on the web app itself, a Debug build can load it from a computer instead of from inside the app: run `npm run dev` on the Mac, then in Xcode edit the scheme and add the launch argument `-MCDevURL http://your-mac.local:3000/piano`.

## Putting it on the App Store

`APP_STORE.md`, beside this file, has everything App Store Connect asks for: the listing text, the privacy answers, notes for App Review, and the steps to submit. Read its first section before anything else, about the app's name.

The privacy manifest Apple requires is `MiddleC/PrivacyInfo.xcprivacy`, already in the project.

## Building in the cloud

`cloud-build.yml` is a GitHub Actions workflow that builds the app on a Mac in the cloud, has it test itself in the iPad simulator, and offers the Xcode project with the web app inside as a download. It is not switched on. To switch it on, copy it to `.github/workflows/ios.yml`.
