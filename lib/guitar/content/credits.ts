/**
 * Who the app has to thank. The same is written out in full, with the
 * licences, in `public/guitar/credits.txt`, which goes wherever the app goes.
 */

export interface Credit {
  what: string;
  who: string;
  /** The terms it is used under. */
  terms: string;
}

export const CREDITS: Credit[] = [
  {
    what: 'The voice',
    who: 'Made ahead of time with Kokoro, an open speech model by hexgrad, huggingface.co/hexgrad/Kokoro-82M. It is not the voice of a real person.',
    terms: 'Apache License 2.0',
  },
  {
    what: 'The drums',
    who: 'DRSKit 2.1 by DrumGizmo.org and DRSDrums, drumgizmo.org. The sounds were mixed down, trimmed, evened in level and made smaller for this app.',
    terms: 'Creative Commons Attribution 4.0, creativecommons.org/licenses/by/4.0',
  },
  {
    what: 'The bass',
    who: 'From the FluidR3 GM SoundFont, copyright 2000 to 2002 and 2008 Frank Wen.',
    terms: 'MIT licence',
  },
  {
    what: 'The applause',
    who: 'Real people clapping in small rooms, recorded by qubodup, ehohnke, jessepash and peridactyloptrix, who shared it on freesound.org.',
    terms: 'CC0, given to the public domain',
  },
  {
    what: 'The ear for records',
    who: 'The part that hears the chords and the beat of a record was trained on open data. The McGill Billboard annotations are by John Ashley Burgoyne, Jonathan Wild and Ichiro Fujinaga. The spectrograms and beat annotations of Beat This! were gathered by Francesco Foscarin, Jan Schlüter and Gerhard Widmer. It was measured on the Artificial Audio Multitracks dataset. No recording is in the app.',
    terms: 'CC0, and Creative Commons Attribution 4.0',
  },
  {
    what: 'The ear for your guitar',
    who: 'Checked against GuitarSet, recordings of real acoustic guitars made by the Music and Audio Research Lab at New York University.',
    terms: 'Used for measuring only. None of it is in the app.',
  },
  {
    what: 'The type',
    who: 'Titles are set in Bricolage Grotesque, copyright 2022 The Bricolage Grotesque Project Authors, github.com/ateliertriay/bricolage.',
    terms: 'SIL Open Font License 1.1',
  },
  {
    what: 'The songs',
    who: 'Traditional, in the public domain, or written for the course. For songs known from records the book holds only the chords and the shape of the song.',
    terms: 'The tunes and words of those songs belong to the people who wrote them',
  },
];
