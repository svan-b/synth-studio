#!/bin/sh
# Fetch recordings of open guitar strings for lib/guitar/tuning/strings.eval.test.ts.
#
#   scripts/fetch-guitar-strings.sh /path/to/strings
#
# They come from two public sample libraries on GitHub and are converted to WAV with ffmpeg.
# They are for testing on your own machine and are not part of this repository: see each
# project for the terms its samples are shared under.
#
#   https://github.com/nbrosowsky/tonejs-instruments   (guitar-acoustic, guitar-nylon)
#   https://github.com/gleitz/midi-js-soundfonts       (FluidR3_GM and MusyngKite acoustic guitars)
set -e
OUT="${1:?Give a folder to put the recordings in}"
NOTES="E2 A2 D3 G3 B3 E4"
get() { # name url-prefix
  mkdir -p "$OUT/$1"
  for n in $NOTES; do
    curl -fsSL -o "$OUT/$1/$n.mp3" "$2/$n.mp3"
    ffmpeg -v error -y -i "$OUT/$1/$n.mp3" -ac 1 -ar 48000 -c:a pcm_s16le "$OUT/$1/$n.wav"
    rm "$OUT/$1/$n.mp3"
  done
  echo "$1"
}
get tonejs-acoustic https://raw.githubusercontent.com/nbrosowsky/tonejs-instruments/master/samples/guitar-acoustic
get tonejs-nylon https://raw.githubusercontent.com/nbrosowsky/tonejs-instruments/master/samples/guitar-nylon
for sf in FluidR3_GM MusyngKite; do
  for kind in steel nylon; do
    name=$(echo "$sf" | sed 's/FluidR3_GM/fluid/; s/MusyngKite/musyng/')-$kind
    get "$name" "https://raw.githubusercontent.com/gleitz/midi-js-soundfonts/gh-pages/$sf/acoustic_guitar_$kind-mp3"
  done
done
