/**
 * The teaching method, with the studies behind each choice and an honest
 * note on how strong the evidence is. Shown on the Method page.
 */

export type Strength = 'strong' | 'moderate' | 'limited';

export interface Principle {
  title: string;
  what: string;
  evidence: string;
  strength: Strength;
  sources: string[];
}

export const PRINCIPLES: Principle[] = [
  {
    title: 'Hear it before you play it',
    what: 'Every new phrase is played for you first, and the Hear it button is always there.',
    evidence:
      'Beginners who heard a model performance before practising improved more during practice and were still ahead the next day.',
    strength: 'moderate',
    sources: ['Cash, Allen, Simmons and Duke, 2014, Journal of Research in Music Education'],
  },
  {
    title: 'Right notes first, then the beat, then speed',
    what: 'New notes are learned with no time pressure, because the music waits for you. A slow beat comes next, and the tempo rises after two good passes in a row, or after one that is clean.',
    evidence:
      'Among 17 advanced pianists, practice time and number of repetitions did not predict how well a passage was played the next day. The share of correct attempts did, along with slowing down to get things right and fixing errors at once. This is one small study of advanced players, and no controlled trial has compared slow then faster against practising at speed.',
    strength: 'moderate',
    sources: ['Duke, Simmons and Cash, 2009, Journal of Research in Music Education', 'Allingham and Wöllner, 2022, Psychology of Music'],
  },
  {
    title: 'Practise what you cannot yet play',
    what: 'The first time you open a piece you play it through once, all of it or a part that suits you. Phrases you already have are not drilled again, and a clean pass moves you on without a repeat. Only the last tempo always asks for two good passes, so that the piece is known to be stable.',
    evidence:
      'Accounts of how experts practise put the work on what cannot yet be done, not on what is already comfortable, and in the pianist study above neither time nor repetitions predicted the result. Across many studies, hours of this kind of practice explain about a fifth of the differences between musicians, so it matters a great deal without being everything. No trial has tested skipping ahead like this with beginners, which is why the final tempo is kept strict.',
    strength: 'limited',
    sources: [
      'Ericsson, Krampe and Tesch-Römer, 1993, Psychological Review',
      'Macnamara, Hambrick and Oswald, 2014, Psychological Science',
      'Duke, Simmons and Cash, 2009',
    ],
  },
  {
    title: 'Take trouble spots out and fix them',
    what: 'After a run the coach says where the slips were and, when the playing shows it, why, such as long notes let go early, quick notes running ahead, or one hand slipping. When the same measure trips you twice, the coach isolates it, has you play it right twice, and puts it back. If it will not come, it goes down to one hand, and after a few more tries it is left for another day.',
    evidence:
      'The best practisers in the same study stopped at errors, located their source precisely, and repeated the spot until it was correct and stable. Beginners left alone mostly play pieces straight through.',
    strength: 'moderate',
    sources: ['Duke, Simmons and Cash, 2009', 'McPherson and Renwick, 2001, Music Education Research'],
  },
  {
    title: 'Hands together early',
    what: 'Each hand gets one pass alone, then they play together. Early two hand pieces keep one part very simple.',
    evidence:
      'Older studies found learning hands together more efficient. A modern experiment found that what is learned one handed transfers only a little to two handed playing, about a tenth of the gain. There is no good trial with beginners, so this is a reasoned choice more than a proven one.',
    strength: 'limited',
    sources: ['Yokoi, Bai and Diedrichsen, 2017, Journal of Neurophysiology', 'Brown, 1933, Journal of Experimental Psychology'],
  },
  {
    title: 'A little on most days',
    what: 'Sessions are short and daily. The app stops you when the time for a piece is up and tells you to come back tomorrow. After a week or more away, the day holds only your own piece, and it goes a step easier than you left it.',
    evidence:
      'Spreading practice out beats cramming across hundreds of memory experiments, and across movement tasks as well. Keyboard studies show gains after a night that includes sleep, though whether sleep adds skill or only protects it is debated. One piano study found no benefit from gaps of a few minutes, so the spacing that matters is across days.',
    strength: 'strong',
    sources: [
      'Cepeda and colleagues, 2006, Psychological Bulletin',
      'Simmons and Duke, 2006, Journal of Research in Music Education',
      'Pan and Rickard, 2015, Psychological Bulletin',
      'Wiseheart, D\'Souza and Chae, 2017, PLoS ONE',
    ],
  },
  {
    title: 'One new thing at a time',
    what: 'A session brings one new lesson at most, and then goes back to pieces you are already learning. The next lesson waits while two pieces are still being learned, so that what a lesson teaches is played before more is added, and with little time lessons and pieces take the days in turn. The one exception is a first day with the microphone, where the app cannot play along. It has two lessons, because the first is only six minutes long. You can take the next lesson early if you want to, and the app says plainly that it is your call.',
    evidence:
      'In one study, learning a second melody straight after the first wiped out the overnight gain on the first, unless the first was played again before stopping. Moving on only once the last thing is secure raised results in a review of 108 controlled studies, though those were school and college courses, not music.',
    strength: 'limited',
    sources: ['Allen, 2013, Psychology of Music', 'Kulik, Kulik and Bangert-Drowns, 1990, Review of Educational Research'],
  },
  {
    title: 'Help that fades',
    what: 'While something is quite new the key to press lights up. After that it does so only when you have paused for long or tried twice, and a pause to think is not counted as a mistake. Fingering and note names appear early and are withdrawn later.',
    evidence:
      'The old claim that constant guidance harms learning is weaker than textbooks say, and guidance helps beginners with complex tasks. What does look useful is guidance that fades as skill grows. A recent piano study found it beat fixed guidance when the help was taken away.',
    strength: 'limited',
    sources: ['Sigrist and colleagues, 2013, Psychonomic Bulletin and Review', 'McKay and colleagues, 2022, Psychology of Sport and Exercise', 'Hsieh and colleagues, 2026, preprint'],
  },
  {
    title: 'By ear as well as by eye',
    what: 'From the first lesson you copy short patterns by ear, and the first tunes are learned before any notation.',
    evidence:
      'Students taught to play by ear did better on every listening measure in a matched comparison, and a three year study of young beginners found that how they thought about music mattered more than how long they practised. Most of this evidence comes from children.',
    strength: 'moderate',
    sources: ['Baker and Green, 2013, Research Studies in Music Education', 'McPherson, 2005, Psychology of Music'],
  },
  {
    title: 'Read shapes, and look ahead',
    what: 'Reading starts from two landmark notes on each staff and then moves by step and skip. Notation is first shown for tunes you can already play.',
    evidence:
      'Skilled readers take in groups of notes and look ahead of their hands. Training studies show small gains overall, with ear training and reading in patterns among the things that help. No study shows this approach beating others for beginners, so it is used because it fits how fluent readers work.',
    strength: 'limited',
    sources: ['Furneaux and Land, 1999, Proceedings of the Royal Society B', 'Kopiez and Lee, 2008, Music Education Research', 'Mishra, 2014, Psychology of Music'],
  },
  {
    title: 'Count, and keep the click audible',
    what: 'Rhythm is taught by counting the beat, and the metronome is a sound, not a flashing light.',
    evidence: 'Counting systems with movement or drill are among the rhythm teaching methods that hold up across studies. People keep time more steadily to a sound than to a light.',
    strength: 'moderate',
    sources: ['Mishra, 2016, Psychology of Music', 'Repp and Su, 2013, Psychonomic Bulletin and Review'],
  },
  {
    title: 'Judge it yourself first',
    what: 'After a timed run the app pauses and asks you to decide how it went before it shows the result.',
    evidence: 'In a classic experiment, instant feedback after every attempt hurt later retention, while estimating your own error first helped.',
    strength: 'limited',
    sources: ['Swinnen and colleagues, 1990, Journal of Experimental Psychology: Learning, Memory, and Cognition'],
  },
  {
    title: 'Hear yourself from the outside',
    what: 'After a run you can hear your own playing back, key for key, next to the model. The first time you play a piece from beginning to end is kept, whatever it was like, and so is the latest one since, so you can hear how far you have come.',
    evidence:
      'Players judge their own playing differently once they hear a recording of it. In a study of 112 school musicians, ratings of their own pitch and rhythm changed after listening back, mostly toward the more critical. Whether listening back makes anyone improve faster is less clear. In a trial with young band players, judging their own playing helped when they also had a model to compare with. So the two buttons sit side by side.',
    strength: 'limited',
    sources: ['Silveira and Gavin, 2016, Psychology of Music', 'Hewitt, 2001, Journal of Research in Music Education'],
  },
  {
    title: 'Spaced review, for reading',
    what: 'Notes you have learned to read come back for review on a schedule that stretches as you get them right.',
    evidence:
      'Recalling something at growing intervals is one of the best supported findings about memory for facts. A direct test of it for memorising melodies found no benefit, so the app uses it for note reading and for keeping learned pieces alive, not as a general rule for movement.',
    strength: 'strong',
    sources: ['Roediger and Karpicke, 2006, Psychological Science', 'Telesco and colleagues, 2021, College Music Symposium'],
  },
  {
    title: 'Listen to the sound',
    what: 'Instructions point you to how the music should sound more than to what your fingers are doing.',
    evidence:
      'Music students played a passage more evenly when they attended to the sound than to their fingers. The wider claim that this always helps has shrunk under scrutiny, so it is used as a cue, not a rule.',
    strength: 'limited',
    sources: ['Duke, Cash and Allen, 2011, Journal of Research in Music Education', 'McKay and colleagues, 2024, Psychological Bulletin'],
  },
  {
    title: 'Play with others from the first day',
    what: 'A few strings and a bass play along with the pieces that have a part for them, starting with your first tune. With a beat they keep it. Without one they follow you, so there is no falling behind. You can turn them off at any time.',
    evidence:
      'Whether playing along helps people improve is not settled. In one study of college players, those who practised with an accompaniment were rated lower at their second performance than at their first, and those who practised without one were rated higher. So the strings are here to make five notes feel like music, not to teach the notes. They sit out when you first play a piece through, when a hard spot is being mended, and when the app is playing the rest of the piano part.',
    strength: 'limited',
    sources: ['Sheldon, Reese and Grashel, 1999, Journal of Research in Music Education'],
  },
  {
    title: 'The whole piece from the first day',
    what: 'In a piece that is still beyond you, you play a part you can, such as one low note in each measure, and the app plays all the rest on the piano. At first it waits wherever you wait. Then there is a slow beat. Each phrase you learn is played by you alone, until the app has nothing left to do.',
    evidence:
      'Whether a skill is better practised whole or in parts is not settled. A review of that research found just 20 studies it could measure, too few for several of its questions, and none of this has been tested on beginners at the piano. So it is not here because it teaches faster. It is here so that your first evening with a piece sounds like the piece. The notes themselves are still learned a phrase at a time, with the app silent.',
    strength: 'limited',
    sources: ['Fontana, Furtado, Mazzardo and Gallagher, 2009, Perceptual and Motor Skills'],
  },
  {
    title: 'Then make it music',
    what: 'A learned piece has more to give. Bring its tune out over the other hand, shape its phrases so that they grow and settle, then play it by heart. A piano on a cable or Bluetooth reports how hard you strike each key, so the app can show you how it sounded.',
    evidence:
      'In an experiment with 36 guitar players, feedback from a computer program did more than feedback from teachers, or repeating with none, to improve how well their playing carried an emotion. That was another instrument and a program that listened for emotion, not for loudness, so this is a reasoned step from it. Playing by heart is here for its own sake. The study that tested recall as a way to memorise piano melodies did not find the benefit it looked for.',
    strength: 'limited',
    sources: ['Juslin and colleagues, 2006, Journal of Experimental Psychology: Applied', 'Telesco and colleagues, 2021, College Music Symposium'],
  },
  {
    title: 'Your choices and your progress',
    what: 'You can open any piece at any time, practise your own way, take a lesson early, see which phrases are yours already, and look back over the path you have travelled.',
    evidence:
      'Belief in your own ability is the strongest predictor of how music students perform, and people tend to give up an instrument when they feel neither capable nor in control of what they play.',
    strength: 'moderate',
    sources: ['McPherson and McCormick, 2006, Psychology of Music', 'Evans, McPherson and Davidson, 2013, Psychology of Music'],
  },
  {
    title: 'A song of your own',
    what: 'The songbook holds famous pieces, the longest in parts you learn one at a time, and pieces written for this course in the styles of today. You can also open sheet music of your own. Where it can play along, the app asks for yours on the first day, right after your first tune, and every session opens with it until you have learned it. Nothing is locked, and each piece says which part of it you could play today.',
    evidence:
      'In a close study of one young clarinettist, practice on a piece she chose for herself was longer and more thoughtful than on pieces set for her. A review of experiments on choice found that being given one raised people\'s interest in a task by a modest amount. Neither looked at a learning app, so this is a reasoned step from them.',
    strength: 'moderate',
    sources: ['Renwick and McPherson, 2002, British Journal of Music Education', 'Patall, Cooper and Robinson, 2008, Psychological Bulletin'],
  },
  {
    title: 'End on something that goes well',
    what: 'When there is time, a session closes with a piece you have already learned.',
    evidence:
      'People judge an experience largely by how it ended, and are more willing to repeat one that ended well. That finding comes from studies of discomfort, not of music practice, so this is a reasoned choice about wanting to come back tomorrow, not a tested one.',
    strength: 'limited',
    sources: ['Kahneman, Fredrickson, Schreiber and Redelmeier, 1993, Psychological Science'],
  },
];

export const NOT_USED: Array<{ title: string; why: string }> = [
  {
    title: 'A count of days in a row',
    why: 'Such counters reset to zero after one gap, which makes a missed day feel like a loss, and studies of streaks found that people do less once a run is broken. One missed day does not slow a habit forming, so the app counts the days you played this week instead.',
  },
  {
    title: 'Points, badges and prizes',
    why: 'Rewards that people come to expect for doing something lower how long they keep at it once the rewards stop, while plain word of how they did raises it. Points and badges in apps have been found to lift effort without making the task itself more enjoyable. So a learned piece is simply marked as learned, with your recording of it to keep.',
  },
  {
    title: 'Forced rests between tries',
    why: 'A well known study suggested that most early gains in a finger sequence happen during ten second rests. Later work argues that the rests only let fatigue clear and add no extra learning. The app lets you pause when you like and does not make you wait.',
  },
  {
    title: 'A fixed success rate',
    why: 'The idea that learning is fastest at 85 percent success was derived for learning algorithms, not hands, and a recent movement study found lower success rates taught more. Difficulty here simply follows how you are doing.',
  },
  {
    title: 'Falling notes',
    why: 'No controlled study shows that following falling blocks builds playing that survives when the blocks are gone. Reading and listening are the skills that last, so those are what the app trains.',
  },
];
