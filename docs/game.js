/* Chucking Out Time - rules engine. Game 4 of Data Team Games: squads of bar snacks fight
   across a flooded beer cellar, one turn at a time. An original game in the turn-based
   artillery genre: its own cast, weapons, numbers and look.
   No page code in here, so it runs in the browser and under node (test.js).

   Everything that decides the game runs through G.step(), one tick (1/60 s) at a time, from a
   turn's opening position plus the turn player's inputs. The same position and the same inputs
   give the same result on every PC: the sums use only + - * / and Math.sqrt, the random numbers
   are whole-number arithmetic, and angles go through the sine below, never Math.sin. That is
   what lets everyone at the table watch a turn by replaying it. */
(function (root) {
  'use strict';

  var G = {};
  var R = 9, TPS = 60, DT = 1 / 60, GRAV = 700;
  G.W = 960; G.H = 540;       // what fits on screen at once, and the size of the smallest cellar
  G.R = R; G.TPS = TPS; G.GRAV = GRAV;
  G.HAZ0 = 500;               // where the flood starts in the smallest cellar: the y of its surface
  G.HP = 100;
  G.MAX_SQUADS = 4;
  G.SIZES = [2, 3, 4]; G.SIZE = 3;                 // snacks a squad
  G.TIMES = [20, 25, 30, 35, 40, 45]; G.TURN_SECS = 30;
  G.RETREAT = 4 * TPS;        // after a shot, this long to get clear
  G.SETTLE_MIN = 40; G.SETTLE_MAX = 14 * TPS;
  G.CHARGE = 75;              // ticks of holding fire for full power
  G.FLOOD_AFTER = 480;        // seconds of play before the flood starts to rise
  G.FLOODS = [240, 360, 480, 600, 720, 900];
  G.LATE_AFTER = 240; G.LATES = [120, 180, 240, 300, 360];     // when the late weapons unlock
  G.RISE = 20; G.RISE_MORE = 2;       // how far the flood comes up at the end of a turn, and how much further each time
  G.RISE_RATE = 0.125;                // and how fast, a tick: slow enough to watch (the first rise takes about 3 seconds)
  var LEAD_T = 156;                   // ticks that pass between turns, for the match clock (the page's pause before a turn)
  G.CRATE_HP = 25; G.MAX_CRATES = 4;
  var BROLLY_FALL = 70, BROLLY_WIND = 0.75, BROLLY_STEER = 110, BROLLY_EASE = 0.05;      // a brolly: how fast it comes down, how much the draught and the keys move it
  var FALL_SAFE = 480, WIND_K = 1.6, WALK = 0.75, CRATE_FALL = 160, CRATE_H = 8, WALL = 12;
  /* A knocked-out snack takes KO_HOLD ticks to go, and the turn waits for it. */
  var KO_HOLD = 140;
  /* A snack knocked out on dry land swells up and goes off like a small bang (POP_R, POP_DMG),
     hurting and shoving whoever is near: POP_FAST ticks after a big hit, POP_SLOW after a small one. */
  var POP_R = 22, POP_DMG = 20, POP_FAST = 17, POP_SLOW = 57;
  /* What makes a knock-out worth a replay: a shot that went at least LONG_SHOT, or bounced
     SKILL_BOUNCES times on the way. */
  var LONG_SHOT = 450, SKILL_BOUNCES = 3;
  var BOUNCE = [0.25, 0.45, 0.65];                   // a thrown thing's bounce: soft, normal, lively
  var PLANK_L = 38, PLANK_T = 5, TILTS = [0, 15, 30, 45, 60, 75, 90, 105, 120, 135, 150, 165];       // a shelf turns in twelve steps, flat round to flat
  /* Fire, from Flaming Shots. A flame keeps n, the turn ends it has left: it starts with one more
     than there are squads in, so it burns for the rest of its own turn and the whole next round.
     It shrinks as n runs down. A snack that touches one loses FIRE_DMG and hops out of it, and is
     not burnt again for FIRE_GAP ticks. Being burnt does not end the turn. */
  var FIRE_R = [0, 11, 15, 19, 22], FIRE_DMG = 5, FIRE_GAP = 30, MAX_FIRES = 40;
  // a flame goes out once it has burnt snacks FIRE_BURNS times in a turn (no batting a snack between two
  // flames until it is out), and at the end of each turn a settled flame scorches a hole under itself,
  // so it sinks slowly through the ground and burns through a bridge by the next round
  var FIRE_BURNS = 3, SCORCH_R = 5, SCORCH_DY = 4;
  function fireR(f) { return FIRE_R[Math.min(f.n, FIRE_R.length - 1)]; }
  G.fireR = fireR;
  G.FIRE_DMG = FIRE_DMG; G.FIRE_BURNS = FIRE_BURNS; G.SCORCH_R = SCORCH_R;
  /* A flame in the air, as it comes off a bang or when the ground goes from under it: it falls
     slower than anything else, and the draught pushes it about until it lands. */
  var FLAME_DRIFT = 2.2, FLAME_FALL = 240;
  /* Bottle tops, the mine. One lies where it was dropped. It sets itself CAP_ARM ticks later;
     from then a snack (or a flame) coming within CAP_NEAR starts it fizzing, and it goes off at
     once (one time in CAP_SNAP) or anything from CAP_MIN to CAP_MAX ticks later. Nobody can tell
     which, so walking past one is a gamble. A bang close by blows it about and sets it fizzing too, so they can go
     off one after another. The host can have a few scattered on the floor at the start, nobody's.
     The fuse only counts down once the bottle top has stopped: knocked about, it bounces like a
     rugby ball and rolls down any slope first, so nobody knows where it will go off. */
  /* Snacks keep their speed when they come down hard: knocked about, a snack skids along the
     ground and slows to a stop (SKID), and keeps sliding down anything steep. A snack cannot stand
     on ground steeper than about 65 degrees (STEADY) or hang over an edge: it slips off (SLIP). */
  var SKID = 560, SKID_DRAG = 0.98, STEADY = 0.42, SLIP = 60, LOB_R = 4;
  var CAP_ARM = 2 * TPS, CAP_FUSE = 72, CAP_NEAR = 24, CAP_CHAIN = 20, CAP_CHAIN2 = 70, MAX_CAPS = 30, CAP_SNAP = 0.25, CAP_MIN = 20, CAP_MAX = 5 * TPS;
  /* A bottle top on the move tumbles (angle a in degrees, 0 lying flat, 90 on its edge, spun at av
     a second). Landing on its edge it kicks up high and off to either side; flat, it skids. On
     ground steeper than CAP_SLOPE it rolls downhill, flipping over and hopping as it goes; on the
     flat it slows and stops once slower than CAP_STOP. After CAP_ROLL ticks on the move it stops
     the next time it touches the ground. */
  var CAP_BOUNCE = 70, CAP_STOP = 40, CAP_SLOPE = 0.18, CAP_ROLL = 5 * TPS;
  G.CAPS = [0, 1, 2, 3, 4, 5]; G.CAPS_DEF = 3;
  /* Spirit casks stood about the cellar: 0 none, 1 a few, 2 plenty (one for every so many pixels
     of cellar width). Any bang near one, a flame or a squirt sets it off a moment later: it goes off
     like a cork and throws burning spirits out across the floor either side. */
  G.CASKS = [0, 1, 2]; G.CASKS_DEF = 1;
  var CASK_EVERY = [0, 640, 400], CASK_R = 38, CASK_DMG = 32, CASK_FLAMES = 6, CASK_FUSE = 10, MAX_CASKS = 12, CASK_W = 8, CASK_H = 18;
  G.CASK = { W: CASK_W, H: CASK_H, R: CASK_R, DMG: CASK_DMG };
  /* The Beer Line: cast the way you aim, it catches on the first ground within ROPE_REACH and you
     swing from it. It bends round any ground it swings against, up to ROPE_BENDS times, and comes
     off again as you swing back. Up and down take line in or let it out (ROPE_PULL a tick, down to
     ROPE_MIN, or ROPE_NIP below a bend). Left and right push you round, right being the way that
     is right when you hang straight down, so pushing in time with the swing builds it up until you
     go right over the top. Next to nothing is lost on the way (ROPE_DRAG), up to ROPE_TOP a second,
     and you keep all of it when you let go. It bounces you off walls (ROPE_SPRING). It uses up one
     of the squad's lines the first time in a turn; after that you can let go and cast again as
     often as you like that turn. */
  var ROPE_REACH = 330, ROPE_MIN = 24, ROPE_NIP = 13, ROPE_MAX = 340, ROPE_PULL = 1.5, ROPE_SWING = 380, ROPE_TOP = 820, ROPE_DRAG = 0.9995, ROPE_SPRING = 0.5, ROPE_BENDS = 40;
  /* The Tap Turret: TU_HP of bangs it can take, then it goes off (TU_R, TU_BANG). Once a turn,
     the first snack of the other side that moves within TU_RANGE in its sight gets TU_SHOTS
     squirts, TU_GAP ticks apart, TU_DMG each. */
  var TU_HP = 50, TU_RANGE = 260, TU_SHOTS = 3, TU_DMG = 8, TU_GAP = 14, TU_R = 40, TU_BANG = 40, MAX_TU = 6;
  /* The Fridge Magnet: within MAG_R it pulls (or pushes) shots, bottle tops on the move and
     snacks in the air, harder the closer they are. It lasts two rounds; two bangs knock it down. */
  var MAG_R = 230, MAG_PULL = 1100, MAX_MAG = 4;
  /* The Runaway Pork Pie trots PIE_WALK a tick, hopping every PIE_HOP ticks. Up in the air it
     flies at PIE_V, turning PIE_TURN degrees a tick. PIE_T ticks on the ground or in the air, and it goes off. */
  var PIE_WALK = 1.4, PIE_HOP = 70, PIE_T = 5 * TPS, PIE_V = 270, PIE_TURN = 3, PIE_R = 6;
  /* The Stink Bomb's cloud: GAS_N puffs for GAS_T ticks, drifting on the draught. A snack inside
     one (GAS_R) takes GAS_DMG and feels rough: SICK_DMG off at the end of each of its squad's
     turns, never below 1, until a Hair of the Dog or a first aid crate. */
  var GAS_T = 4 * TPS, GAS_N = 12, GAS_R = 24, GAS_DMG = 10, SICK_DMG = 5;
  G.ROPE = { reach: ROPE_REACH, min: ROPE_MIN, max: ROPE_MAX }; G.TU = { hp: TU_HP, range: TU_RANGE, shots: TU_SHOTS, dmg: TU_DMG };
  /* The Landlord's Bat reaches BAT_R round a spot just in front. The Knuckle Sandwich leaves the
     ground at PUNCH_V, catches anyone within PUNCH_R of the fist on the way up, and takes up to
     PUNCH_DIG bites out of whatever is overhead. */
  var BAT_R = 27, PUNCH_V = 400, PUNCH_R = 25, PUNCH_DIG = 5;
  G.MAG_R = MAG_R; G.PIE_T = PIE_T; G.GAS = { t: GAS_T, r: GAS_R, dmg: GAS_DMG, sick: SICK_DMG };
  G.CAP = { arm: CAP_ARM, fuse: CAP_FUSE, near: CAP_NEAR, snap: CAP_SNAP, min: CAP_MIN, max: CAP_MAX };
  G.PLANK = { L: PLANK_L, T: PLANK_T, TILTS: TILTS };
  G.KO_HOLD = KO_HOLD; G.CRATE_H = CRATE_H;
  G.POP = { r: POP_R, dmg: POP_DMG, fast: POP_FAST, slow: POP_SLOW }; G.LONG_SHOT = LONG_SHOT; G.SKILL_BOUNCES = SKILL_BOUNCES;
  G.WALL = WALL;

  /* The cellars. Every one is built from the match's seed, so no two matches are alike.
     theme: how it looks (the page paints it; the rules are the same everywhere). fits: the most
     snacks it has room for, which Surprise me goes by. rise: how much faster than usual the
     flood comes up, for the tall ones. New cellars go on the end, so saved matches keep theirs. */
  G.MAPS = [
    { id: 'snug', name: 'The Snug', W: 960, H: 540, theme: 'cellar', fits: 6, tip: 'Small and close: one hill and a few shelves.' },
    { id: 'long', name: 'The Long Cellar', W: 1680, H: 600, theme: 'cellar', fits: 12, tip: 'A long run of ground with gaps to fall down.' },
    { id: 'isles', name: 'Three Barrels', W: 1800, H: 620, theme: 'cellar', fits: 12, tip: 'Three islands with beer between them.' },
    { id: 'racks', name: 'The Racks', W: 1440, H: 780, theme: 'cellar', fits: 10, tip: 'Ground below, two tiers of racking above.' },
    { id: 'deep', name: 'The Deep Cellar', W: 2000, H: 1100, theme: 'cellar', fits: 16, rise: 2, edge: 900, tip: 'Big and solid: deep packed earth with tunnels and caverns to fight through.' },
    { id: 'garden', name: 'The Beer Garden', W: 2600, H: 820, theme: 'garden', fits: 16, rise: 1.3, edge: 600, tip: 'Out the back after dark: a wide rolling lawn cut by two ditches, with trees and picnic benches.' },
    { id: 'brew', name: 'The Brewhouse', W: 2400, H: 960, theme: 'brewery', fits: 16, rise: 1.5, edge: 750, tip: 'Hills of malt round the coppers, pipework overhead, and a dark flood of porter.' },
    { id: 'drop', lay: 'cliffs', name: 'The Long Drop', W: 2200, H: 960, theme: 'garden', fits: 16, rise: 1.5, tip: 'Level tops, sheer cliffs and cracks down to the beer. Mind your back.' },
    { id: 'stairs', lay: 'ledges', name: 'The Back Stairs', W: 2000, H: 980, theme: 'cellar', fits: 16, rise: 1.6, tip: 'Floors stacked one over another, open at the sides, with shelter under each.' },
    { id: 'stillage', lay: 'stacks', name: 'The Stillage', W: 2000, H: 860, theme: 'brewery', fits: 14, rise: 1.4, tip: 'Tall flat-topped stacks standing in the beer. One good shove and they are in it.' }
  ];
  G.THEMES = { cellar: 'The cellar', garden: 'The beer garden', brewery: 'The brewhouse' };
  /* Cellars built to order from the start menu: a size, a look, and a layout dealt at random
     (or the two towers, for tower defence). The choices travel as one map number from 1000 up:
     1000 + 500 for towers + 100 x size + 10 x theme + layout, and 1000 more for a layout past the
     tenth. The seed lays it out. */
  G.LEVEL_SIZES = [
    { id: 'small', name: 'Small', W: 1200, H: 640, fits: 8, rise: 1 },
    { id: 'medium', name: 'Medium', W: 1800, H: 760, fits: 12, rise: 1.2 },
    { id: 'large', name: 'Large', W: 2400, H: 900, fits: 16, rise: 1.5 },
    { id: 'xl', name: 'XL', W: 3200, H: 1080, fits: 16, rise: 2 }
  ];
  G.THEME_IDS = ['cellar', 'garden', 'brewery'];
  G.LAYOUTS = [
    { id: 'hills', name: 'rolling ground' }, { id: 'islands', name: 'islands in the beer' },
    { id: 'tiers', name: 'tiers of racking' }, { id: 'caverns', name: 'tunnels and caverns' },
    { id: 'floating', name: 'floating islands' }, { id: 'mountain', name: 'one big mountain' },
    { id: 'cavern', name: 'a cave with a rock roof' }, { id: 'archipelago', name: 'lots of little islands' },
    { id: 'canyon', name: 'a deep canyon' }, { id: 'cliffs', name: 'sheer cliffs' },
    { id: 'ledges', name: 'floors stacked up' }, { id: 'stacks', name: 'tall stacks in the beer' },
    { id: 'arches', name: 'rock arches' }
  ];
  var THEME_NOUN = { cellar: 'cellar', garden: 'beer garden', brewery: 'brewhouse' }, DEFS = {};
  G.levelCode = function (size, theme, layout, td) { return 1000 + (td ? 500 : layout > 9 ? 990 : 0) + size * 100 + theme * 10 + (td ? 0 : layout); };
  G.mapDef = function (code) {
    if (code === Math.floor(code) && code >= 0 && code < G.MAPS.length) { return G.MAPS[code]; }
    if (DEFS[code]) { return DEFS[code]; }
    if (code !== Math.floor(code) || code < 1000 || code >= 2500) { return null; }
    var far = code >= 2000 ? 1 : 0, td = !far && code >= 1500 ? 1 : 0, rest = code - 1000 - td * 500 - far * 1000, size = Math.floor(rest / 100), theme = Math.floor((rest % 100) / 10), lay = rest % 10 + far * 10;
    if (size >= G.LEVEL_SIZES.length || theme >= G.THEME_IDS.length || lay >= G.LAYOUTS.length || (td && lay)) { return null; }
    var Z = G.LEVEL_SIZES[size], th = G.THEME_IDS[theme], L = td ? { id: 'towers', name: 'two towers across the beer' } : G.LAYOUTS[lay];
    DEFS[code] = { id: L.id, gen: true, td: !!td, size: size, W: Z.W, H: Z.H, theme: th, fits: Z.fits, rise: Z.rise, edge: Math.round(Z.H * 0.75),
      name: (size === 3 ? 'An ' : 'A ') + Z.name.toLowerCase().replace('xl', 'XL') + ' ' + THEME_NOUN[th] + ': ' + L.name, tip: 'Built to order.' };
    return DEFS[code];
  };
  // the cellar Surprise me deals for this many snacks: any with room for them, else the roomiest
  G.pickMap = function (snacks, rand) {
    var ok = [], best = 0, i;
    for (i = 0; i < G.MAPS.length; i++) { if (G.MAPS[i].fits >= snacks) { ok.push(i); } if (G.MAPS[i].fits > G.MAPS[best].fits) { best = i; } }
    return ok.length ? ok[Math.min(ok.length - 1, Math.floor(rand() * ok.length))] : best;
  };
  G.SKILLS = ['Low', 'Medium', 'High', 'Pro']; G.SKILL = 1;

  G.CASTS = [
    { id: 'eggs', name: 'Pickled Eggs', names: ['Shelly', 'Yolko', 'Brine', 'Albie'] },
    { id: 'olives', name: 'Olives', names: ['Pip', 'Stoney', 'Marti', 'Queenie'] },
    { id: 'scotch', name: 'Scotch Eggs', names: ['Crumb', 'Angus', 'Morag', 'Hamish'] },
    { id: 'cheese', name: 'Cheese Balls', names: ['Gouda', 'Colby', 'Edam', 'Brie'] }
  ];

  /* kind: shot (flies, goes off on landing), lob (bounces until its fuse runs out), ray (straight
     squirt), prod (a jab at whoever is beside you), strike (drops from above where you point),
     dig (bores a tunnel), hop (moves you where you point), heal, build (puts up a shelf),
     homing (flies like a shot, then turns after a snack), quake (shakes the whole cellar),
     brolly (a brolly to drift down on), burst (a quick run of little straight shots).
     ammo -1 is as many as you like. sec: its section of the rack. wind: the draught carries it.
     fuses: the fuse lengths you can pick, in seconds. bouncy: its bounce can be set. slant: which
     way it comes in can be set. turns: it can be turned (a shelf). late: it starts locked unless
     the host says otherwise. */
  G.SECTIONS = [          // short: the name on the shut rack, where room is tight
    { id: 'launch', name: 'Launchers', short: 'Launch' }, { id: 'throw', name: 'Lobbed', short: 'Lobbed' }, { id: 'close', name: 'Close up', short: 'Close' }, { id: 'sky', name: 'Airstrikes', short: 'Air' },
    { id: 'all', name: 'Whole cellar', short: 'Cellar' }, { id: 'heal', name: 'Healing', short: 'Heal' }, { id: 'def', name: 'Defence', short: 'Defend' }, { id: 'move', name: 'Getting about', short: 'Moving' }
  ];
  G.WEAPONS = [
    { id: 'cork', sec: 'launch', name: 'Cork Popper', kind: 'shot', wind: 1, r: 34, dmg: 50, v0: 140, v1: 1000, ammo: -1, tip: 'A cork that goes off where it lands. The draught carries it.' },
    { id: 'fizz', sec: 'throw', name: 'Fizz Bomb', kind: 'lob', fuse: 180, fuses: [1, 2, 3, 4, 5], fuseDef: 2, bouncy: 1, e: 0.45, fr: 0.8, r: 54, dmg: 55, v0: 120, v1: 900, ammo: -1, tip: 'A shaken bottle on a fuse. Bounces, ignores the draught.' },
    { id: 'syphon', sec: 'close', name: 'Soda Syphon', kind: 'ray', shots: 2, dmg: 20, r: 9, reach: 420, ammo: -1, tip: 'Two straight squirts a turn. Small bite, big shove.' },
    { id: 'stick', sec: 'close', name: 'Cocktail Stick', kind: 'prod', dmg: 15, ammo: -1, tip: 'Jab the snack beside you and send it flying.' },
    { id: 'nuts', sec: 'launch', name: 'Nut Scatter', kind: 'shot', wind: 1, r: 20, dmg: 20, v0: 140, v1: 1000, cluster: 5, ammo: 2, tip: 'Bursts into five peanuts that each go off. The draught carries it.' },
    { id: 'keg', sec: 'throw', name: 'Keg Roll', kind: 'lob', fuse: 300, fuses: [3, 5, 7], fuseDef: 1, e: 0.2, fr: 0.985, r: 52, dmg: 65, v0: 60, v1: 450, touch: 1, ammo: 1, tip: 'Rolls downhill until its fuse runs out or it meets a snack. Big bang.' },
    { id: 'bank', sec: 'sky', name: 'Flaming Shots', kind: 'strike', wind: 1, slant: 1, n: 5, gap: 20, r: 16, dmg: 12, fire: 1, ammo: 1, tip: 'Click a spot. Five shots of spirits drop in a row across it, the middle one on the spot, and catch light where they land. The flames burn until the next round is over.' },
    { id: 'opener', sec: 'move', name: 'Bottle Opener', kind: 'dig', len: 70, r: 11, dmg: 10, ammo: 2, tip: 'Bores a tunnel the way you are aiming.' },
    { id: 'hop', sec: 'move', name: 'Straw Hop', kind: 'hop', ammo: 1, tip: 'Click an empty spot to move there. Ends your turn.' },
    { id: 'dog', sec: 'heal', name: 'Hair of the Dog', kind: 'heal', hp: 30, ammo: 1, tip: 'A quick one for the nerves: 30 health back for the snack in hand.' },
    { id: 'shelf', sec: 'def', name: 'Spare Shelf', kind: 'build', turns: 1, reach: 260, ammo: 2, tip: 'Click a spot near you to put up a shelf: a bridge, a step, a roof or, stood on end, a wall. Turn it a step at a time, a full half turn in twelve steps.' },
    { id: 'bell', sec: 'throw', name: 'Last Orders Bell', kind: 'lob', fuse: 240, ring: 80, e: 0.35, fr: 0.8, r: 80, dmg: 90, v0: 110, v1: 760, ammo: 1, late: 1, special: 1, tip: 'The big one. It rings, then everything nearby is leaving. 4 second fuse.' },
    { id: 'darts', sec: 'sky', name: 'Darts Night', kind: 'strike', wind: 1, slant: 1, n: 7, gap: 33, r: 15, dmg: 16, ammo: 1, tip: 'Click a spot. Seven darts come down in a row across it, the middle one on the spot.' },
    { id: 'cap', sec: 'def', name: 'Bottle Top', kind: 'mine', r: 30, dmg: 40, ammo: 2, tip: 'Drops a bottle top at your feet. It sets itself in two seconds. After that any snack that comes near it, yours included, sets it fizzing, and it goes off straight away or up to five seconds later: nobody can tell which. A bang close by sets it off too. Knocked about, it bounces like a rugby ball and rolls down any slope, and only goes off once it stops.' },
    { id: 'pints', sec: 'sky', name: 'Round on the House', kind: 'strike', wind: 1, slant: 1, late: 1, n: 5, gap: 24, r: 13, dmg: 10, beer: 160, ammo: 1, tip: 'Click a spot. Five full pints come down in a row across it, slopping beer as they fall, more of it in a strong draught. Each smashes where it lands and the beer runs downhill and pools. A snack under it drowns.' },
    { id: 'hose', sec: 'close', name: 'Beer Hose', kind: 'hose', dmg: 0, ammo: 2, tip: 'Two seconds of beer from a hose, in an arc with a short reach. It shoves snacks along the ground and off edges, runs downhill and fills holes. Aim up and down while it sprays.' },
    { id: 'slops', sec: 'throw', name: 'Slops Bucket', kind: 'lob', splat: 1, e: 0.2, fr: 0.8, r: 12, dmg: 12, beer: 1120, v0: 90, v1: 700, ammo: 1, tip: 'Thrown. Bursts where it lands and tips a bucket of slops out: a wave of beer that runs downhill and pools in the low spots. Deep enough, and snacks drown in it.' },
    { id: 'line', sec: 'move', name: 'Beer Line', kind: 'rope', ammo: 3, tip: 'Space fires a line the way you aim. It catches on the first ground it reaches and bends round corners as you swing. Left and right swing you: push in time with it to build up speed, right over the top if there is room. Up and down climb or let out line, and climbing speeds up the swing. Space or Enter lets go and you keep your speed. Cast again in the air as often as you like. Your turn goes on after. Uses one line a turn.' },
    { id: 'turret', sec: 'def', name: 'Tap Turret', kind: 'turret', ammo: 1, tip: 'Puts a beer tap down at your feet to guard the spot. Once a turn it squirts three shots at the first snack of the other side that moves near it in its sight. It takes a couple of good bangs, then goes off.' },
    { id: 'magnet', sec: 'def', name: 'Fridge Magnet', kind: 'magnet', reach: 300, pole: 1, ammo: 1, tip: 'Click a spot near you to stick a fridge magnet there for two rounds. Set to pull, it drags shots, bottle tops and snacks in the air towards it; set to push, it turns them away. Two bangs knock it down.' },
    { id: 'pie', sec: 'launch', name: 'Runaway Pork Pie', kind: 'pie', r: 52, dmg: 70, ammo: 1, late: 1, special: 1, tip: 'Sets off from your feet the way you face, trotting and hopping. Space makes it take off, left and right steer it, Space again sets it off. It goes off when it hits anything, or after five seconds.' },
    { id: 'bin', sec: 'sky', name: 'Wheelie Bin', kind: 'strike', slant: 1, n: 1, gap: 0, r: 34, dmg: 35, smash: 4, ammo: 1, late: 1, tip: 'Click a spot. A wheelie bin drops on it from a great height and smashes down through the ground, going off each time it lands, four times in all, unless it reaches the beer first.' },
    { id: 'stink', sec: 'throw', name: 'Stink Bomb', kind: 'lob', fuses: [1, 2, 3, 4, 5], fuseDef: 2, bouncy: 1, e: 0.4, fr: 0.8, r: 16, dmg: 8, gas: 1, v0: 120, v1: 880, ammo: 2, tip: 'A bottle of something that went off weeks ago, on a fuse. It bursts into a green cloud that drifts on the draught. A snack it touches feels rough: 10 off at once, then 5 at the end of each of its own turns, until a Hair of the Dog or a first aid crate puts it right.' },
    { id: 'wasp', sec: 'launch', name: 'Angry Wasp', kind: 'homing', wind: 1, r: 30, dmg: 45, v0: 140, v1: 760, ammo: 1, late: 1, tip: 'Click a snack to pick it out, then fire like a cork. It flies the way you send it for half a second, then goes after that snack (or, if you picked none, the nearest one of the other side), turning as hard as it can. The draught still pushes it, it cannot turn on the spot, and it goes off on the first thing it touches, ground included.' },
    { id: 'rumble', sec: 'all', name: 'Jukebox Rumble', kind: 'quake', dmg: 10, ammo: 1, late: 1, special: 1, tip: 'Someone puts the loud one on. The whole cellar shakes for two and a half seconds and bounces every snack about, mostly towards lower ground. Any near an edge may well go over, and every snack of the other side loses 10. Ends your turn.' },
    { id: 'brolly', sec: 'move', name: 'Beer Garden Brolly', kind: 'brolly', ammo: 2, tip: 'Space puts a beer garden brolly up, on the ground or in the air, and Space again takes it down. With it up you float down slowly from any height and land without a scratch. The draught carries you: in a light draught left and right steer you a fair way, in a strong one hardly at all. It folds when you land or get knocked about. Your turn goes on.' },
    { id: 'spit', sec: 'close', name: 'Shell Spitter', kind: 'burst', n: 12, every: 4, dmg: 4, push: 70, r: 3, reach: 300, spread: 4, ammo: 1, tip: 'A short burst of twelve peanut shells, spat the way you aim. Each one only stings, but every one that hits shoves the snack a bit further, so a full burst can see one off an edge. Short range. Aim up and down while it spits.' },
    { id: 'bat', sec: 'close', name: "Landlord's Bat", kind: 'bat', dmg: 30, v: 620, lo: 0, hi: 75, ammo: 2, tip: 'The one kept under the bar. Hits whoever is right in front of you and sends them flying the way you aim, from level up to steep. Around 45 degrees carries furthest, and a good hit clears a cliff edge with ease. It knocks bottle tops away without setting them off, and lights a spirit cask as it sends it flying.' },
    { id: 'punch', sec: 'close', name: 'Knuckle Sandwich', kind: 'punch', dmg: 30, ammo: 3, tip: 'A leaping uppercut. You go up fist first, straight up through a thin shelf or a crust of ground if there is one over you, and any snack you catch on the way goes up higher still. Stand right next to them, facing them.' },
    { id: 'curry', sec: 'close', name: 'Vindaloo Blast', kind: 'ball', dmg: 30, lo: -30, hi: 30, ammo: 3, tip: 'A ball of last night\'s vindaloo, thrown off both hands. It goes dead straight the way you aim, whatever the draught, for about eight snack widths, and goes off on the first snack it reaches: 30, and a shove a good way along the ground, though not up as high as the bat or the punch would send it. It lights spirit casks and starts bottle tops fizzing on its way past. Beer puts it out.' },
  ];
  G.ROPE_W = 17; G.TURRET_W = 18; G.MAGNET_W = 19; G.PIE_W = 20; G.BIN_W = 21; G.STINK_W = 22; G.WASP_W = 23; G.RUMBLE_W = 24; G.BROLLY_W = 25; G.SPIT_W = 26; G.BAT_W = 27; G.PUNCH_W = 28; G.BALL_W = 29;
  var CAP_W = G.WEAPONS.map(function (x) { return x.id; }).indexOf('cap');      // the Bottle Top
  G.CAP_W = CAP_W;
  var BIT = { r: 18, dmg: 18 };                      // one peanut from a Nut Scatter
  var BIT_FLY = { kind: 'shot', wind: 1 };
  var CRATE_WEAPONS = [4, 5, 6, 7, 8, 9, 10, 12, 4, 6, 7, 10, 11, 13, 13, 14, 15, 16, 17, 17, 18, 19, 20, 21, 22, 22, 23, 23, 24, 25, 26, 26, 27, 27, 28, 29, 29];
  G.BOUNCE = BOUNCE;
  /* How each weapon starts a match: 0 left out, 1 there from the start, 2 unlocks later. */
  G.ARM_DEF = G.WEAPONS.map(function (x) { return x.late ? 2 : 1; });
  // modes (0, 1, 2 as above) to the second of play each weapon unlocks at: -1 never. The Cork Popper is always in.
  G.armTimes = function (modes, lateSecs) {
    return G.WEAPONS.map(function (x, i) {
      var m = i === 0 ? 1 : modes && modes[i] != null ? modes[i] : G.ARM_DEF[i];
      return m === 0 ? -1 : m === 2 ? (lateSecs || G.LATE_AFTER) : 0;
    });
  };
  G.CODES = { L: 1, R: 2, U: 3, D: 4, JUMP: 5, FLIP: 6, WEAPON: 7, AIM: 8, PRESS: 9, FIRE: 10, POINT: 11, SKIP: 12, SET: 13, DROP: 14 };
  G.POLES = ['Pull', 'Push'];

  // ---------- numbers that come out the same on every PC ----------
  function rnd(w) {
    w.rng = (w.rng + 0x6D2B79F5) >>> 0;
    var t = w.rng;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  G.rnd = rnd;
  function hash(seed, i) { return rnd({ rng: (seed ^ Math.imul(i | 0, 0x9E3779B1)) >>> 0 }); }
  function noise(seed, x) { var i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash(seed, i) * (1 - u) + hash(seed, i + 1) * u; }
  var RAD = 0.017453292519943295;
  function sinDeg(d) {
    d = ((d % 360) + 360) % 360;
    var sign = 1;
    if (d >= 180) { d -= 180; sign = -1; }
    if (d > 90) { d = 180 - d; }
    var x = d * RAD, x2 = x * x;
    return sign * x * (1 - x2 / 6 * (1 - x2 / 20 * (1 - x2 / 42 * (1 - x2 / 72 * (1 - x2 / 110)))));
  }
  function cosDeg(d) { return sinDeg(d + 90); }
  G.sinDeg = sinDeg; G.cosDeg = cosDeg;
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function r2(v) { return Math.round(v * 100) / 100; }

  // ---------- the cellar ----------
  /* The cellar is a grid of cells: 0 air, 1 ground that can be blown away, 2 brick that cannot. */
  function carve(w, cx, cy, r) {
    var W = w.W, H = w.H, m = w.mask;
    var x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(W - 1, Math.ceil(cx + r));
    var y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(H - 1, Math.ceil(cy + r)), rr = r * r, x, y;
    for (y = y0; y <= y1; y++) {
      for (x = x0; x <= x1; x++) { if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= rr && m[y * W + x] === 1) { m[y * W + x] = 0; } }
    }
    wake(w);
  }
  // a shelf put up at x, y, turned TILTS[tilt] degrees: 0 flat, 6 stood on end, 11 nearly flat again
  function plank(w, x, y, tilt) {
    var a = TILTS[tilt] || 0, ux = cosDeg(a), uy = sinDeg(a), px, py, pad = PLANK_L + PLANK_T + 1;
    for (py = Math.max(0, y - pad); py <= Math.min(w.H - 1, y + pad); py++) {
      for (px = Math.max(0, x - pad); px <= Math.min(w.W - 1, x + pad); px++) {
        var s = clamp((px - x) * ux + (py - y) * uy, -PLANK_L, PLANK_L), dx = x + s * ux - px, dy = y + s * uy - py;
        if (dx * dx + dy * dy <= PLANK_T * PLANK_T && w.mask[py * w.W + px] === 0) { w.mask[py * w.W + px] = 1; }
      }
    }
    wake(w);
  }
  /* One change to the cellar from the match's list of them: x, y, r. r above nothing is a hole
     of that size; below, a shelf (-1 to -12 for its twelve turns). */
  function edit(w, x, y, r) { if (r > 0) { carve(w, x, y, r); } else { plank(w, x, y, -r - 1); } }

  function shelfInto(m, W, H, sx, sy, L, th, tilt) {
    var ax = sx - L, ay = sy - tilt * L, bx = sx + L, by = sy + tilt * L, vx = bx - ax, vy = by - ay, vv = vx * vx + vy * vy, x, y;
    for (y = Math.floor(sy - L * 0.3 - th * 2); y <= sy + L * 0.3 + th * 2; y++) {
      for (x = Math.floor(ax - th * 2); x <= bx + th * 2; x++) {
        if (x < 0 || x >= W || y < 0 || y >= H) { continue; }
        var s = clamp(((x - ax) * vx + (y - ay) * vy) / vv, 0, 1), px = ax + s * vx - x, py = ay + s * vy - y;
        var fat = th * (1 + 0.35 * (1 - (2 * s - 1) * (2 * s - 1)));
        if (px * px + py * py <= fat * fat) { m[y * W + x] = 1; }
      }
    }
  }
  /* Things stood in the cellar: barrels on their ends, kegs, crates, a stack of casks and big
     vats on their sides. Each stands on the ground, its foot bedded in a little, with the ground
     under it all the way across (small gaps are packed with soil, and a spot where the ground
     falls away is passed over), so none of it hangs over a drop. The whole of it is marked, the
     bedded part too, so the page draws it in front of the ground. It becomes part of the cellar:
     it can be stood on and blown apart like the rest. Which ones,
     and how many, go by the cellar. They have random numbers of their own, so the ground under
     them comes out as it always did. m.prop marks the cells they added, for the page to paint;
     m.props lists them. */
  var PROP_SETS = {
    snug: ['crate', 'keg', 'barrel', 'stack', 'crate'],
    long: ['barrel', 'keg', 'crate', 'stack', 'vat', 'barrel'],
    isles: ['barrel', 'vat', 'keg', 'crate', 'stack', 'vat'],
    racks: ['crate', 'keg', 'barrel', 'crate', 'keg'],
    deep: ['barrel', 'keg', 'crate', 'stack', 'vat', 'barrel'],
    garden: ['barrel', 'keg', 'crate', 'barrel', 'crate'],
    brew: ['keg', 'crate', 'barrel', 'stack', 'keg', 'vat']
  };
  var PROP_N = { snug: [3, 2], long: [6, 4], isles: [5, 3], racks: [5, 3], deep: [6, 4], garden: [6, 3], brew: [7, 4] };      // at least, and up to this many more
  function propShape(p, x, y) {
    var dx = x - p.x, dy = y - p.y, u = dx * p.c + dy * p.s, v = dy * p.c - dx * p.s, qx, qy, t, r, h, rr;
    if (p.k === 'barrel') { return dx * dx + dy * dy <= p.r * p.r; }
    if (p.k === 'stack') {
      r = p.r; h = r * 0.866; rr = r * r;
      return (dx + r) * (dx + r) + (dy - h) * (dy - h) <= rr || (dx - r) * (dx - r) + (dy - h) * (dy - h) <= rr || dx * dx + (dy + h) * (dy + h) <= rr;
    }
    if (p.k === 'vat') {
      if (u < -p.hw || u > p.hw) { return false; }
      t = u / p.hw; h = p.hh * (1 - 0.2 * t * t);
      return v >= -h && v <= h;
    }
    // a keg or a crate: a box with rounded corners
    qx = (u < 0 ? -u : u) - (p.hw - p.cr); qy = (v < 0 ? -v : v) - (p.hh - p.cr);
    if (qx > p.cr || qy > p.cr) { return false; }
    return qx <= 0 || qy <= 0 || qx * qx + qy * qy <= p.cr * p.cr;
  }
  G.propShape = propShape;
  function buildProps(m, W, H, seed, M, haz0, walls) {
    var r = { rng: (seed ^ 0x2C1B3C6D) >>> 0 }, set = PROP_SETS[M.gen || M.lay ? { cellar: 'long', garden: 'garden', brewery: 'brew' }[M.theme] : M.id] || PROP_SETS.long;
    var nn = M.gen || M.lay ? [Math.round(M.W / 330), Math.round(M.W / 600)] : PROP_N[M.id] || PROP_N.long;
    var want = nn[0] + Math.floor(rnd(r) * (nn[1] + 1)), out = [], tries, i, small = M.id === 'snug' ? 0.85 : 1, ceil = walls ? WALL + 34 : 40;
    if (!m.prop) { m.prop = new Uint8Array(W * H); }
    function top(x, from) {
      x = Math.round(x);
      if (x < 0 || x >= W) { return -1; }
      for (var y = Math.max(1, Math.round(from)); y < H; y++) { if (m[y * W + x] && !m[(y - 1) * W + x]) { return y; } }
      return -1;
    }
    function ground(x, y) { x = Math.round(x); y = Math.round(y); return x >= 0 && x < W && y >= 0 && y < H && m[y * W + x] === 1 && !m.prop[y * W + x]; }
    for (tries = 0; tries < want * 16 && out.length < want; tries++) {
      var kind = set[Math.floor(rnd(r) * set.length)], x = 110 + rnd(r) * (W - 220), from = M.id === 'racks' || M.id === 'tiers' ? rnd(r) * H * 0.62 : 0, sink = 0.05 + rnd(r) * 0.08, lean = rnd(r) - 0.5;
      var p = { k: kind, x: x, y: 0, r: 0, hw: 0, hh: 0, cr: 0, a: 0, c: 1, s: 0, br: 0 };
      if (kind === 'barrel') { p.r = (17 + rnd(r) * 12) * small; p.hw = p.r; p.hh = p.r; p.br = p.r; }
      else if (kind === 'stack') { p.r = (13 + rnd(r) * 5) * small; p.hw = p.r * 2; p.hh = p.r * 1.87; p.br = p.r * 2; }
      else if (kind === 'keg') { p.hw = (12 + rnd(r) * 4) * small; p.hh = p.hw * (1.45 + rnd(r) * 0.2); p.cr = 5; p.br = Math.sqrt(p.hw * p.hw + p.hh * p.hh); }
      else if (kind === 'crate') { p.hw = (15 + rnd(r) * 10) * small; p.hh = p.hw * (0.8 + rnd(r) * 0.25); p.cr = 2; p.br = Math.sqrt(p.hw * p.hw + p.hh * p.hh); }
      else { p.hw = 46 + rnd(r) * 26; p.hh = p.hw * (0.42 + rnd(r) * 0.08); p.br = p.hw; }
      var sy = top(x, from);
      if (sy < 0) { continue; }
      var sl = top(x - p.hw * 0.7, sy - 60), sr = top(x + p.hw * 0.7, sy - 60);
      if (sl < 0 || sr < 0 || Math.abs(sl - sy) > p.hh || Math.abs(sr - sy) > p.hh) { continue; }
      if (kind !== 'barrel' && kind !== 'stack') {
        var lim = kind === 'vat' ? 9 : 16;
        p.a = clamp((sr - sl) / (p.hw * 1.4) * 50 + lean * 8, -lim, lim); p.c = cosDeg(p.a); p.s = sinDeg(p.a);
      }
      p.y = (sl + sy + sr) / 3 - p.hh + 2 * p.hh * sink;
      if (p.y - p.br < ceil || p.y + p.hh > haz0 - 14) { continue; }
      // solid ground under the middle (not a thin shelf), and nothing in the way of the rest of it
      if (!ground(x, p.y + p.hh + 4) || !ground(x, p.y + p.hh + 10)) { continue; }
      var clear = true;
      for (i = 0; i < out.length && clear; i++) { var o = out[i]; if ((o.x - x) * (o.x - x) + (o.y - p.y) * (o.y - p.y) < (o.br + p.br) * (o.br + p.br) * 0.7) { clear = false; } }
      if (!clear) { continue; }
      var x0 = Math.max(0, Math.floor(x - p.br - 1)), x1 = Math.min(W - 1, Math.ceil(x + p.br + 1)), y0 = Math.max(0, Math.floor(p.y - p.br - 1)), y1 = Math.min(H - 1, Math.ceil(p.y + p.br + 1)), px, py;
      var bot = [], miss = 0, inUpper = 0, cells = 0;
      for (px = x0; px <= x1 && clear; px++) {
        var b2 = -1;
        for (py = y0; py <= y1; py++) {
          if (!propShape(p, px, py)) { continue; }
          cells++; b2 = py;
          var v0 = m.prop[py * W + px];
          if (v0 > 1 || (v0 === 1 && m[py * W + px])) { clear = false; break; }     // a tower, a bridge, another prop
          if (m[py * W + px] && py < p.y) { inUpper++; }                             // ground or a shelf through its top half
        }
        if (b2 < 0) { bot.push(-1); continue; }
        var g2 = m[b2 * W + px] ? b2 : -1;
        for (py = b2 + 1; g2 < 0 && py <= b2 + 12 && py < H; py++) { if (m[py * W + px]) { g2 = py; } }
        if (g2 < 0) { miss++; }
        bot.push(b2);
      }
      if (!clear || miss > 2 || inUpper > cells * 0.04) { continue; }
      for (px = x0; px <= x1; px++) {            // pack soil into any small gap under its foot
        var bb = bot[px - x0];
        if (bb < 0) { continue; }
        for (py = bb + 1; py <= bb + 12 && py < H && !m[py * W + px]; py++) { m[py * W + px] = 1; }
      }
      for (py = y0; py <= y1; py++) {
        for (px = x0; px <= x1; px++) { if (propShape(p, px, py)) { m[py * W + px] = 1; m.prop[py * W + px] = 1; } }
      }
      out.push(p);
    }
    return out;
  }
  // an oval hollowed out of the ground
  function hollow(m, W, H, cx, cy, rx, ry) {
    var x, y, x0 = Math.max(0, Math.floor(cx - rx)), x1 = Math.min(W - 1, Math.ceil(cx + rx)), y0 = Math.max(0, Math.floor(cy - ry)), y1 = Math.min(H - 1, Math.ceil(cy + ry));
    for (y = y0; y <= y1; y++) { for (x = x0; x <= x1; x++) { if (((x - cx) * (x - cx)) / (rx * rx) + ((y - cy) * (y - cy)) / (ry * ry) <= 1) { m[y * W + x] = 0; } } }
  }
  /* A tunnel wandering through the ground, mostly level, from x, y: a run of overlapping ovals
     tall enough to walk along. It keeps between floor (the top of the ground) and the flood. */
  function tunnel(m, W, H, r, tops, x, y, len, haz0) {
    var a = rnd(r) < 0.5 ? 0 : 180, step, ry = 15 + rnd(r) * 6, rx = ry * 1.5;
    for (step = 0; step < len; step += 12) {
      hollow(m, W, H, x, y, rx, ry);
      a += (rnd(r) - 0.5) * 22;
      var c = cosDeg(a), sn = sinDeg(a);
      if (sn > 0.4) { a -= 12 * (c >= 0 ? 1 : -1); } else if (sn < -0.4) { a += 12 * (c >= 0 ? 1 : -1); }
      x += c * 12; y += sn * 12;
      if (x < 60 || x > W - 60) { a = 180 - a; x = clamp(x, 60, W - 60); }
      var lo = tops[Math.floor(clamp(x, 0, W - 1))] + 60, hi = haz0 - 50;
      if (y < lo) { y = lo; a = -a * 0.5; } else if (y > hi) { y = hi; a = -a * 0.5; }
    }
  }
  /* A thin bridge from one land mass to the next: a sagging span a few pixels thick, solid like
     the rest (it can be walked on and blown through) and marked 7 for the page to paint. */
  function span(m, W, H, xa, ya, xb, yb, th) {
    var L = xb - xa, sag = Math.min(34, L * 0.07), x, y, t, yy;
    for (x = Math.floor(xa); x <= xb; x++) {
      t = (x - xa) / L; yy = ya + (yb - ya) * t + sag * 4 * t * (1 - t);
      for (y = Math.round(yy); y < yy + th; y++) { mark(m, W, H, x, y, 7); }
    }
    m.bridges.push({ xa: xa, ya: ya, xb: xb, yb: yb, sag: sag, th: th });
  }
  /* A tower for tower defence: a plinth down to the ground, three rooms one above the other with
     doorways (alternate sides) and a window each, and a pointed roof. Body marked 8, roof 9. */
  function towerInto(m, W, H, r, cx, tops, ceil) {
    var hw = 52, x, y, k, gy = H;
    for (x = cx - hw; x <= cx + hw; x++) { gy = Math.min(gy, tops[clamp(x, 0, W - 1)]); }
    gy = Math.round(gy);
    var th = 206 + Math.floor(rnd(r) * 50), rh = 78;
    if (gy - th - rh < ceil + 44) { th = Math.max(120, gy - rh - ceil - 44); }        // room above the roof for its flag
    for (y = Math.max(0, gy - th - rh - 4); y < gy; y++) {           // clear the spot first: no shelf runs through a tower
      for (x = Math.max(0, cx - hw - 12); x <= Math.min(W - 1, cx + hw + 12); x++) { if (y < tops[x] - 1) { m[y * W + x] = 0; m.prop[y * W + x] = 0; } }
    }
    for (x = cx - hw; x <= cx + hw; x++) {
      for (y = gy - th; y < Math.min(H - 1, tops[clamp(x, 0, W - 1)] + 6); y++) { mark(m, W, H, x, y, 8); }
    }
    var rooms = [];
    for (k = 0; k < 3; k++) {
      var rb = gy - 2 - k * 60, rt = rb - 44, side = k % 2 ? 1 : -1;
      if (rt < gy - th + 14) { break; }
      for (y = rt; y < rb; y++) {
        for (x = cx - hw + 11; x <= cx + hw - 11; x++) { m[y * W + x] = 0; m.prop[y * W + x] = 0; }
        if (y >= rb - 30) { for (x = cx + side * (hw - 11); side < 0 ? x >= cx - hw : x <= cx + hw; x += side) { m[y * W + x] = 0; m.prop[y * W + x] = 0; } }
        if (y >= rt + 12 && y < rt + 26) { for (x = cx - side * (hw - 11); side < 0 ? x <= cx + hw : x >= cx - hw; x -= side) { m[y * W + x] = 0; m.prop[y * W + x] = 0; } }
      }
      rooms.push({ x0: cx - hw + 11, x1: cx + hw - 11, y0: rt, y1: rb, door: side });
    }
    for (y = gy - th - rh; y < gy - th; y++) {
      var half = (hw + 12) * (1 - (gy - th - y) / rh);
      for (x = Math.round(cx - half); x <= cx + half; x++) { mark(m, W, H, x, y, 9); }
    }
    m.towers.push({ x: cx, gy: gy, hw: hw, th: th, rh: rh, rooms: rooms, side: cx < W / 2 ? 0 : 1 });
  }
  /* Things built into a cellar after the props: trees and picnic benches out in the garden,
     copper kettles and pipework in the brewhouse. Solid like the rest, and marked in m.prop
     for the page to paint: 2 bark, 3 leaves, 4 bench wood, 5 copper, 6 pipe. Never on top of a
     prop, never in the way of the flood. m.kits lists the kettles, for their shine. */
  function standTop(m, W, H, x, deep) {          // the top of solid ground in this column, at least deep thick; -1 if none
    x = Math.round(x);
    if (x < 0 || x >= W) { return -1; }
    for (var y = 1; y < H - deep; y++) {
      if (m[y * W + x] && !m[(y - 1) * W + x]) {
        var k = 0;
        while (k < deep && m[(y + k) * W + x] === 1 && !m.prop[(y + k) * W + x]) { k++; }
        if (k >= deep) { return y; }
      }
    }
    return -1;
  }
  function mark(m, W, H, x, y, v) { if (x >= 0 && x < W && y >= 0 && y < H && !m[y * W + x]) { m[y * W + x] = 1; m.prop[y * W + x] = v; } }
  function fixtures(m, W, H, r, M, haz0, walls) {
    var ceil = walls ? WALL + 30 : 30, i, k, x, y, px, py, n, gy, used = (m.towers || []).map(function (t) { return t.x; }), nt = used.length;
    function free(x, half) { for (var j = 0; j < used.length; j++) { if (Math.abs(used[j] - x) < half + 60 + (j < nt ? 70 : 0)) { return false; } } return true; }
    // on open, fairly level ground: the surface either side is within a few pixels, so never down a shaft or on a cliff edge
    function level(x, gy, d, tol) { var a = standTop(m, W, H, x - d, 12), b = standTop(m, W, H, x + d, 12); return a >= 0 && b >= 0 && Math.abs(a - gy) < tol && Math.abs(b - gy) < tol; }
    m.kits = [];
    var more = M.gen ? M.W / 2600 : 1, tries = M.gen ? 90 : 40;
    if (M.id === 'garden' || ((M.gen || M.lay) && M.theme === 'garden')) {
      n = Math.max(1, Math.round((4 + Math.floor(rnd(r) * 3)) * more));
      for (i = 0, k = 0; i < n && k < tries; k++) {              // trees: a trunk, and a crown of leaves you can stand on
        x = Math.round(140 + rnd(r) * (W - 280)); gy = standTop(m, W, H, x, 50);
        var th = 120 + rnd(r) * 80, tw = 8 + rnd(r) * 4, cr = 34 + rnd(r) * 14;
        if (gy < 0 || gy - th - cr * 1.6 < ceil || gy > haz0 - 30 || !free(x, cr * 1.6) || !level(x, gy, 22, 16)) { continue; }
        for (py = Math.round(gy - th); py < gy + 6; py++) { for (px = Math.round(x - tw); px <= x + tw; px++) { mark(m, W, H, px, py, 2); } }
        var blobs = [[0, -th - cr * 0.55, cr], [-cr * 0.85, -th - cr * 0.1, cr * 0.75], [cr * 0.85, -th - cr * 0.15, cr * 0.78], [0, -th - cr * 1.1, cr * 0.7]];
        blobs.forEach(function (b) {
          var bx = x + b[0], by = gy + b[1], br = b[2];
          for (py = Math.round(by - br); py <= by + br; py++) { for (px = Math.round(bx - br); px <= bx + br; px++) { if ((px - bx) * (px - bx) + (py - by) * (py - by) <= br * br) { mark(m, W, H, px, py, 3); } } }
        });
        used.push(x); i++;
      }
      n = Math.max(1, Math.round((2 + Math.floor(rnd(r) * 2)) * more));
      for (i = 0, k = 0; i < n && k < tries; k++) {              // picnic benches: a table top on two legs, room to hide under
        x = Math.round(140 + rnd(r) * (W - 280)); gy = standTop(m, W, H, x, 30);
        var gl = standTop(m, W, H, x - 34, 20), gr = standTop(m, W, H, x + 34, 20);
        if (gy < 0 || gl < 0 || gr < 0 || Math.abs(gl - gr) > 14 || gy > haz0 - 30 || !free(x, 50)) { continue; }
        var tt = Math.min(gl, gr) - 34;
        for (py = tt; py < tt + 7; py++) { for (px = x - 48; px <= x + 48; px++) { mark(m, W, H, px, py, 4); } }
        [-34, 34].forEach(function (d) { var g2 = d < 0 ? gl : gr; for (py = tt + 7; py < g2 + 4; py++) { for (px = x + d - 3; px <= x + d + 3; px++) { mark(m, W, H, px, py, 4); } } });
        used.push(x); i++;
      }
    } else if (M.id === 'brew' || ((M.gen || M.lay) && M.theme === 'brewery')) {
      n = Math.max(1, Math.round((2 + Math.floor(rnd(r) * 2)) * (M.gen ? M.W / 2400 : 1)));
      for (i = 0, k = 0; i < n && k < 400; k++) {             // copper kettles sunk in the malt: a drum with a dome and a chimney
        x = Math.round(220 + rnd(r) * (W - 440)); gy = standTop(m, W, H, x, 60);
        var kr = 70 + rnd(r) * 30, kh = 60 + rnd(r) * 40, base = Math.round(gy + 8);
        if (gy < 0 || base - kh - kr - 70 < ceil || base > haz0 - 30 || !free(x, kr * 2 + 10) || !level(x, gy, kr * 0.5, 40)) { continue; }
        // the malt comes up to its foot all the way across: no part of it over a drop, and nothing else built where it goes
        var okK = true;
        for (px = Math.round(x - kr); px <= x + kr && okK; px += 3) {
          var gk = -1;
          for (py = Math.round(base - kh * 0.6); py <= base + 64 && py < H; py++) { if (m[py * W + px]) { gk = py; break; } }
          if (gk < 0) { okK = false; }
          for (py = Math.round(base - kh - kr); py < base && okK; py += 3) { if (m.prop[py * W + px]) { okK = false; } }
        }
        if (!okK) { continue; }
        for (px = Math.round(x - kr); px <= x + kr; px++) {    // packed malt under its foot
          for (py = Math.round(base); py <= base + 64 && py < H && !m[py * W + px]; py++) { m[py * W + px] = 1; }
        }
        for (py = Math.round(base - kh - kr); py < base + 2; py++) {
          for (px = Math.round(x - kr); px <= x + kr; px++) {
            var dy2 = py - (base - kh);
            if ((dy2 >= 0 || (px - x) * (px - x) + dy2 * dy2 <= kr * kr) && px >= 0 && px < W && py >= 0 && py < H) { m[py * W + px] = 1; m.prop[py * W + px] = 5; }
          }
        }
        for (py = Math.round(base - kh - kr - 60); py < base - kh - kr + 4; py++) { for (px = x - 9; px <= x + 9; px++) { mark(m, W, H, px, py, 6); } }
        m.kits.push({ x: x, y: base - kh, r: kr, top: base - kh - kr });
        used.push(x); i++;
      }
      n = Math.max(1, Math.round((3 + Math.floor(rnd(r) * 2)) * (M.gen ? M.W / 2400 : 1)));
      for (i = 0, k = 0; i < n && k < tries; k++) {              // pipes overhead: long thin runs to stand on or knock through
        x = Math.round(200 + rnd(r) * (W - 400)); gy = standTop(m, W, H, x, 20);
        var L = 110 + rnd(r) * 110;
        y = Math.round((gy < 0 ? H * 0.4 : gy) - 120 - rnd(r) * 110);
        if (y < ceil + 20) { continue; }
        var clear = true;
        for (px = x - L; px <= x + L && clear; px += 4) { for (py = y - 14; py <= y + 14; py += 4) { if (px >= 0 && px < W && py >= 0 && py < H && m[py * W + px]) { clear = false; break; } } }
        if (!clear) { continue; }
        for (py = y - 5; py <= y + 5; py++) { for (px = x - L; px <= x + L; px++) { mark(m, W, H, px, py, 6); } }
        i++;
      }
    }
  }
  /* ---------- cliffs ----------
     Land with level tops and sheer sides. A layout sets out how high the ground is in each column;
     wherever that drops by SHEER or more from one column to the next, faces() shapes the drop: a
     nose that juts out at the top, hollowed out below it, spreading again at the foot, and a ledge
     or two sticking out of the tall ones to land on, hide under or hang a line from. */
  var SHEER = 40;
  function faces(m, W, H, tops, seed, o) {
    var r = { rng: (seed ^ 0x4CF5AD43) >>> 0 }, cl = [], x, y, i, k;
    for (x = 1; x < W; x++) {
      var d = tops[x] - tops[x - 1];
      if (Math.abs(d) >= SHEER) { cl.push({ x: x, s: d > 0 ? 1 : -1, hi: Math.ceil(Math.min(tops[x], tops[x - 1])), lo: Math.min(H, Math.ceil(Math.max(tops[x], tops[x - 1]))) }); }
    }
    for (i = 0; i < cl.length; i++) {            // how much land there is behind each face, and how much room in front of it
      var f = cl[i], lf = i ? f.x - cl[i - 1].x : f.x, rt = i + 1 < cl.length ? cl[i + 1].x - f.x : W - f.x;
      f.back = f.s > 0 ? lf : rt; f.room = f.s > 0 ? rt : lf;
    }
    for (i = 0; i < cl.length; i++) {
      f = cl[i];
      var h = f.lo - f.hi, small = h < 80 ? 0.5 : 1, lip = Math.min((8 + rnd(r) * 18) * small * o.lip, f.room * 0.24), cut = Math.min((8 + rnd(r) * 24) * small * o.cut, f.back * 0.2), foot = f.lo < H ? rnd(r) * 14 : 0, thick = 16 + rnd(r) * 14;
      var P = [[0, lip - 7], [6, lip], [thick, lip * 0.6], [h * (0.4 + rnd(r) * 0.2), -cut], [h * 0.84, -cut * 0.5], [h, foot]];
      for (k = 1; k < P.length; k++) { P[k][0] = Math.max(P[k][0], P[k - 1][0] + 1); }
      for (y = Math.max(0, f.hi); y < f.lo; y++) {
        var dp = y - f.hi, q = 0;
        while (q < P.length - 2 && dp > P[q + 1][0]) { q++; }
        var u = clamp((dp - P[q][0]) / (P[q + 1][0] - P[q][0]), 0, 1); u = u * u * (3 - 2 * u);
        var off = Math.round(P[q][1] + (P[q + 1][1] - P[q][1]) * u + (noise(seed + 401 + i * 37, y / 19) - 0.5) * 11 * Math.min(1, dp / 22));
        for (k = 0; k < off; k++) { x = f.s > 0 ? f.x + k : f.x - 1 - k; if (x >= 0 && x < W) { m[y * W + x] = 1; } }
        for (k = 0; k < -off; k++) { x = f.s > 0 ? f.x - 1 - k : f.x + k; if (x >= 0 && x < W) { m[y * W + x] = 0; } }
      }
      var nl = f.room > 105 && h > 150 && rnd(r) < o.ledge ? 1 + (h > 290 && rnd(r) < 0.6 ? 1 : 0) : 0, at = f.hi + 66 + rnd(r) * 26;
      for (k = 0; k < nl && at < Math.min(f.lo, H - 40) - 66; k++, at += 92 + rnd(r) * 40) {
        var L = Math.min(34 + rnd(r) * 34, f.room * 0.34), th = 13 + rnd(r) * 8, j;
        for (j = -Math.ceil(cut) - 6; j <= L; j++) {
          var w1 = j < 0 ? 0 : j / L, ty = at + (noise(seed + 977 + i * 13, j / 16) - 0.5) * 6 + (w1 > 0.82 ? (w1 - 0.82) * 26 : 0), by = at + 5 + th * (1 - w1 * w1);
          x = f.s > 0 ? f.x + j : f.x - 1 - j;
          if (x >= 0 && x < W) { for (y = Math.round(ty); y < by; y++) { m[y * W + x] = 1; } }
        }
      }
      if (o.floors && h >= 84 && h <= 190 && f.lo < H && f.back > 130) {     // a gallery cut in along the foot of it: a level floor with the storey above for a roof
        var deep = Math.min(f.back * 0.37, 80 + rnd(r) * 110), gh = Math.min(h - 32, 58 + rnd(r) * 12);
        for (y = Math.floor(f.lo - gh); y < f.lo; y++) {
          var v = (y - (f.lo - gh * 0.42)) / (gh * 0.58), reach = v > 0 ? deep : deep * Math.sqrt(Math.max(0, 1 - v * v));
          for (k = -30; k < reach; k++) { x = f.s > 0 ? f.x - 1 - k : f.x + k; if (x >= 0 && x < W && (k >= 0 || y > f.lo - gh * 0.8)) { m[y * W + x] = 0; } }
        }
      }
    }
    retop(m, W, H, tops);
  }
  /* No spikes, cracks or steps too narrow for a snack: any stretch between two sheer drops that is
     thinner than it should be is brought level with the ground beside it. Each go takes out one of
     them, so it ends. */
  function evenOut(tops, W) {
    for (var go = 0; go < 200; go++) {
      var at = [0], x, i, thin = -1;
      for (x = 1; x < W; x++) { if (Math.abs(tops[x] - tops[x - 1]) >= SHEER) { at.push(x); } }
      at.push(W);
      for (i = 1; i + 2 < at.length && thin < 0; i++) {
        var a = at[i], b = at[i + 1], l = tops[a - 1], q = tops[b], up = tops[a] < l && tops[b - 1] < q, down = tops[a] > l && tops[b - 1] > q;
        if (b - a < (up ? 46 : down ? 66 : 34)) { thin = i; }
      }
      if (thin < 0) { return; }
      var to = up ? Math.min(l, q) : Math.max(l, q);
      for (x = a; x < b; x++) { tops[x] = to; }
    }
  }
  /* Sweeps away scraps of ground left hanging in the air by the cutting: any piece smaller than CRUMB
     pixels that touches nothing else. Works on level runs of ground, joined to the runs above them. */
  var CRUMB = 700;
  function sweep(m, W, H) {
    var up = [], n = [], run = [], a = 0, b = 0, y, x, k, i;                     // run: row, first, last, piece
    function root(p) { while (up[p] !== p) { up[p] = up[up[p]]; p = up[p]; } return p; }
    for (y = 0; y < H; y++) {
      var c = run.length / 4, row = y * W; k = a;
      for (x = 0; x < W; x++) {
        if (!m[row + x]) { continue; }
        var x0 = x, fixed = false; while (x < W && m[row + x]) { if (m.prop[row + x] || m[row + x] === 2) { fixed = true; } x++; }
        var p = up.length; up.push(p); n.push(fixed ? CRUMB : x - x0); run.push(y, x0, x - 1, p);
        while (k < b && run[k * 4 + 2] < x0) { k++; }
        for (i = k; i < b && run[i * 4 + 1] < x; i++) { var q = root(run[i * 4 + 3]), r = root(p); if (q !== r) { up[r] = q; n[q] += n[r]; } }
      }
      a = c; b = run.length / 4;
    }
    for (i = 0; i < run.length; i += 4) { if (n[root(run[i + 3])] < CRUMB) { for (x = run[i + 1]; x <= run[i + 2]; x++) { m[run[i] * W + x] = 0; } } }
  }
  function retop(m, W, H, tops) { for (var x = 0; x < W; x++) { for (var y = 0; y < H && !m[y * W + x]; y++) { /* down to the first ground */ } tops[x] = y; } }
  /* Level stretches of ground: lv is a list of { w, y }, w across and y down to its top (H for a
     crack down to the beer), and slope: how far the walk up or down to it from the one before
     takes, 0 for a sheer face. Returns the height of the ground in each column. */
  function levels(lv, W, H, seed) {
    var out = [], i, x, tot = 0, at = 0;
    lv.forEach(function (q) { tot += q.w; });
    lv.forEach(function (q) { q.x0 = at; at += q.w / tot * W; q.x1 = at; });
    for (x = 0, i = 0; x < W; x++) {
      while (i < lv.length - 1 && x >= lv[i].x1) { i++; }
      var q = lv[i], y = q.y, p = lv[i - 1];
      if (p && q.slope && x - q.x0 < q.slope) { var u = (x - q.x0) / q.slope; y = p.y + (q.y - p.y) * u * u * (3 - 2 * u); }
      out.push(y >= H ? H : y + (noise(seed + 611, x / 105) - 0.5) * 24 + (noise(seed + 612, x / 27) - 0.5) * 7);
    }
    return out;
  }
  // the four layouts that are all cliff: how high the ground is in each column
  function cliffLand(lay, r, W, H, seed) {
    var lv = [], haz0 = H - 40, end = function () { lv.push({ w: 34 + rnd(r) * 26, y: H }); }, i, n, k, y, was;
    end();
    if (lay === 'cliffs') {                 // plateaus at all heights, with a crack or two down to the beer (the two sides of a crack are often level)
      n = Math.max(4, Math.round(W / 290)); k = 1 + Math.floor(rnd(r) * (n - 2)); was = Math.floor(rnd(r) * 4);
      var k2 = n > 7 ? 1 + (k + 2 + Math.floor(rnd(r) * (n - 5))) % (n - 1) : -1;
      for (i = 0; i < n; i++) {
        if (i === k || i === k2) { lv.push({ w: 84 + rnd(r) * 50, y: H }); }
        if (i) { var big = (i === k || i === k2) && rnd(r) < 0.6 ? 0 : rnd(r) < 0.6 ? 2 : 1, up = rnd(r) < 0.5; if (was + (up ? big : -big) > 4 || was + (up ? big : -big) < 0) { up = !up; } var go = clamp(was + (up ? big : -big), 0, 4), step = Math.abs(go - was); was = go; } else { step = 0; }
        lv.push({ w: 190 + rnd(r) * 210, y: H * (0.76 - was * 0.118) + (rnd(r) - 0.5) * H * 0.03, slope: step === 1 && i !== k && i !== k2 && rnd(r) < 0.45 ? H * 0.118 * 1.5 : 0 });
      }
    } else if (lay === 'ledges') {          // storeys going up to a landing and down again
      n = Math.max(1, Math.round(W / 1000));
      for (i = 0; i < n; i++) {
        var up2 = W >= 1800 || H >= 860 ? 4 : 3, peak = Math.floor(rnd(r) * 3), sh = Math.min(128, (haz0 - 70 - H * 0.2) / up2);
        if (i) { lv.push({ w: 90 + rnd(r) * 60, y: H }); }
        for (k = 0; k < up2; k++) { lv.push({ w: 130 + rnd(r) * 90 + (k === up2 - 1 ? 60 : 0), y: haz0 - 62 - k * sh - rnd(r) * 12, slope: k && rnd(r) < 0.18 ? sh * 1.5 : 0 }); }
        for (k = up2 - 2; k >= (peak ? 0 : 1); k--) { lv.push({ w: 130 + rnd(r) * 90, y: haz0 - 62 - k * sh - rnd(r) * 12, slope: rnd(r) < 0.18 ? sh * 1.5 : 0 }); }
      }
    } else if (lay === 'stacks') {          // pillars standing in the beer
      n = Math.max(3, Math.round(W / 285)); was = rnd(r);
      for (i = 0; i < n; i++) {
        if (i) { lv.push({ w: 84 + rnd(r) * 58, y: H }); }
        y = clamp(was + (rnd(r) < 0.5 ? -1 : 1) * (0.16 + rnd(r) * 0.4), 0, 1); was = y;
        lv.push({ w: rnd(r) < 0.25 ? 230 + rnd(r) * 70 : 118 + rnd(r) * 84, y: H * (0.3 + 0.36 * y) });
      }
    } else {                                // arches: big flat-topped blocks, holed below afterwards
      n = Math.max(2, Math.round(W / 640));
      for (i = 0; i < n; i++) {
        if (i) { lv.push({ w: 88 + rnd(r) * 60, y: H }); }
        k = rnd(r) < 0.5 ? 1 : -1; y = 0.34 + rnd(r) * 0.16;
        lv.push({ w: 250 + rnd(r) * 130, y: H * y }); lv.push({ w: 210 + rnd(r) * 130, y: H * clamp(y + k * (0.13 + rnd(r) * 0.08), 0.27, 0.62), slope: rnd(r) < 0.3 ? H * 0.2 : 0 });
      }
    }
    end();
    var tops = levels(lv, W, H, seed); tops.lv = lv;
    return tops;
  }
  // holes right through the blocks: tall arches, some with a floor just over the beer, some standing in it
  function archways(m, W, H, r, tops, haz0) {
    tops.lv.forEach(function (q) {
      if (q.y >= H || q.x1 - q.x0 < 170 || rnd(r) < 0.28) { return; }
      var hw = Math.min(118, (q.x1 - q.x0) * (0.27 + rnd(r) * 0.07)), cx = (q.x0 + q.x1) / 2 + (rnd(r) - 0.5) * 30, crown = q.y + 46 + rnd(r) * 26, floor = rnd(r) < 0.6 ? haz0 - 46 - rnd(r) * 30 : H, x, y;
      if (haz0 - crown < 120) { return; }
      for (x = Math.max(0, Math.round(cx - hw)); x <= Math.min(W - 1, cx + hw); x++) {
        var u = (x - cx) / hw, e = Math.sqrt(Math.max(0, 1 - u * u)), top = crown + (1 - e) * 120 + (noise(q.x0 | 0, x / 24) - 0.5) * 12, bot = Math.min(H, floor + (noise((q.x0 | 0) + 5, x / 40) - 0.5) * 14 - (floor < H ? (1 - e) * 16 : 0));
        for (y = Math.round(top); y < bot; y++) { m[y * W + x] = 0; }
      }
    });
  }
  // places where rolling ground has slipped: how far down each stretch of it sits, sheer between
  function faults(r, W, H, n, sheer) {
    var at = [], off = [], i, x = 0, v = (rnd(r) - 0.5) * sheer, out = [];
    for (i = 0; i < n; i++) { at.push(W * (i + 1) / (n + 1) + (rnd(r) - 0.5) * W / (n + 1) * 0.6); }
    for (i = 0; i <= n; i++) { off.push(v); v += (v > 0 ? -1 : 1) * sheer * (0.85 + rnd(r) * 0.6); }
    for (i = 0; x < W; x++) { while (i < n && x >= at[i]) { i++; } out.push(off[i]); }
    return out;
  }
  /* A rock floating in the air: a ragged top and a rounded underside tapering to the ends.
     tops takes its top where that is higher than what is there. */
  /* Which layouts are all cliff, and how the faces of each layout with sheer drops are shaped: how
     far the nose juts out, how far it is hollowed below, how often a tall one has ledges, and
     whether galleries are cut in at the foot. */
  var CLIFFY = { cliffs: 1, ledges: 1, stacks: 1, arches: 1 };
  var SHAPED = { cliffs: { lip: 1.1, cut: 1.1, ledge: 0.75 }, ledges: { lip: 0.8, cut: 0.5, ledge: 0.4, floors: 1 }, stacks: { lip: 1, cut: 1.2, ledge: 0.6 }, arches: { lip: 1, cut: 0.7, ledge: 0.6 },
    hills: { lip: 0.8, cut: 0.8, ledge: 0.5 }, islands: { lip: 1, cut: 1, ledge: 0.6 }, archipelago: { lip: 0.9, cut: 1, ledge: 0.35 }, mountain: { lip: 0.7, cut: 0.7, ledge: 0.4 }, canyon: { lip: 1.1, cut: 1, ledge: 0.9 },
    snug: { lip: 0.6, cut: 0.6, ledge: 0 }, long: { lip: 0.9, cut: 0.9, ledge: 0.5 }, isles: { lip: 1, cut: 1, ledge: 0.6 }, garden: { lip: 0.9, cut: 0.9, ledge: 0.6 } };
  var ROCK_GAP = 330, ROCKY = { hills: 1, islands: 1, tiers: 1, archipelago: 1, mountain: 1, canyon: 1, cliffs: 1, stacks: 1 };       // the built layouts that get stepping stones
  function floatRock(m, W, H, seed, cx, cy, hw, th, tops) {
    var x, y;
    for (x = Math.max(0, Math.floor(cx - hw)); x <= Math.min(W - 1, Math.ceil(cx + hw)); x++) {
      var d = (x - cx) / hw, e = 1 - d * d;
      if (e <= 0) { continue; }
      var top = cy - th * 0.3 * Math.sqrt(e) + (noise(seed, x / 70) - 0.5) * th * 0.45 + (noise(seed + 9, x / 19) - 0.5) * 8;
      var bot = cy + th * 0.7 * Math.pow(e, 0.8) + (noise(seed + 5, x / 40) - 0.5) * th * 0.35;
      if (bot - top < 12) { continue; }
      for (y = Math.max(0, Math.ceil(top)); y <= Math.min(H - 1, bot); y++) { m[y * W + x] = 1; }
      if (top < tops[x]) { tops[x] = top; }
    }
  }
  /* A den: a room dug out under the ground with a flat floor, where a snack can start the
     match. Most get a sloping passage up to the open, walkable; the rest stay sealed until
     someone digs or blasts their way in or out. m.dens lists them. */
  function denInto(m, W, H, r, tops, cx, fy, haz0) {
    var hw = Math.round(34 + rnd(r) * 16), hh = Math.round(36 + rnd(r) * 8), x, y, solidN = 0, all = 0;
    cx = Math.round(cx); fy = Math.round(fy);
    if (cx - hw < 50 || cx + hw > W - 50 || fy > haz0 - 50) { return false; }
    for (x = Math.round(cx - hw - 6); x <= cx + hw + 6; x++) {
      if (fy - hh - 26 < tops[x] || !m[(fy + 8) * W + x]) { return false; }            // ground over it and under it all the way across
      for (y = fy - hh; y < fy; y += 4) { all++; solidN += m[y * W + x] ? 1 : 0; }
    }
    if (solidN < all * 0.85) { return false; }                                       // not cut into a cave that is already there
    for (y = fy - hh; y < fy; y++) {
      for (x = Math.round(cx - hw); x <= cx + hw; x++) {
        var u = (x - cx) / hw, v = (fy - hh * 0.45 - y) / (hh * 0.55);
        if (y > fy - hh * 0.45 || u * u + v * v <= 1) { m[y * W + x] = 0; }
      }
    }
    m.dens.push({ x0: Math.round(cx - hw + 12), x1: Math.round(cx + hw - 12), y0: Math.round(fy - hh), y1: fy });
    if (rnd(r) < 0.65) {                    // a passage up and out, no steeper than a snack can walk
      var sd = rnd(r) < 0.5 ? -1 : 1, px = cx + sd * (hw - 8), py = fy - 14, k;
      for (k = 0; k < 200; k++) {
        hollow(m, W, H, px, py, 16, 14);
        px += sd * (5 + rnd(r) * 2); py -= 2.2 + rnd(r) * 2.2 + Math.sin(k * 0.23) * 1.2;
        if (px < 40 || px > W - 40) { break; }
        if (py < tops[Math.round(px)] - 6) { break; }
      }
    }
    return true;
  }
  /* Rolling ground from smoothed noise, falling away into the flood at both ends, with hollows
     inside it and rounded shelves above it. The bigger cellars add gaps, islands or tiers of
     racking. walls: brick down both sides and across the top, so nothing leaves. */
  G.makeMask = function (seed, map, walls) {
    seed = seed >>> 0;
    var M = G.mapDef(map || 0) || G.MAPS[0], W = M.W, H = M.H, haz0 = H - 40;
    var m = new Uint8Array(W * H), r = { rng: seed }, tops = [], gaps = [], isles = [], x, y, i, d, n2;
    m.under = M.lay === 'ledges' || M.id === 'ledges' || M.id === 'arches' ? 1 : 0;          // floors under floors: some snacks start on the lower ones
    m.prop = new Uint8Array(W * H); m.towers = []; m.bridges = []; m.dens = []; m.stones = 0;
    var style = 0, floats = [], roofY = null, dens = 0, lay = M.lay || M.id, cr = { rng: (seed ^ 0x3AF05E11) >>> 0 }, land = CLIFFY[lay] ? cliffLand(lay, cr, W, H, seed) : null, slip = null, shape = SHAPED[lay];
    if (M.id === 'snug') { if (rnd(r) < 0.6) { gaps.push({ x: 300 + rnd(r) * 360, w: 40 + rnd(r) * 30 }); } }
    else if (M.id === 'long') { for (i = 0; i < 3; i++) { if (rnd(r) < 0.75) { gaps.push({ x: W * (0.25 + 0.25 * i) + (rnd(r) - 0.5) * 200, w: 40 + rnd(r) * 34 }); } } }
    else if (M.id === 'isles') { for (i = 0; i < 3; i++) { isles.push({ cx: W * (i * 2 + 1) / 6 + (rnd(r) - 0.5) * 60, hw: 192 + rnd(r) * 42, top: 250 + rnd(r) * 110 }); } }
    else if (M.id === 'garden') { for (i = 0; i < 2; i++) { gaps.push({ x: W * (0.3 + 0.4 * i) + (rnd(r) - 0.5) * 300, w: 48 + rnd(r) * 22, deep: 480 }); } }
    else if (M.id === 'brew') { if (rnd(r) < 0.7) { gaps.push({ x: W * 0.5 + (rnd(r) - 0.5) * 500, w: 60 + rnd(r) * 30, deep: 640 }); } }
    else if (M.id === 'hills') {
      n2 = Math.max(1, Math.round(W / 700));
      for (i = 0; i < n2; i++) { if (rnd(r) < 0.8) { gaps.push({ x: W * (i + 1) / (n2 + 1) + (rnd(r) - 0.5) * W / (n2 + 1) * 0.5, w: 44 + rnd(r) * 34, deep: 300 + H * 0.25, bridge: M.size >= 2 ? rnd(r) < 0.3 : M.size === 1 && rnd(r) < 0.15 }); } }
      style = Math.floor(rnd(r) * 4);           // 0 rolling, 1 jagged peaks, 2 flat-topped steps, 3 one big valley
      dens = rnd(r) < 0.5 ? 1 + Math.floor(rnd(r) * 2) : 0;
    }
    else if (M.id === 'floating') {             // rocks in the air over a deep flood, maybe one low island under them
      n2 = [3, 4, 5, 6][M.size] + (rnd(r) < 0.5 ? 1 : 0);
      for (i = 0; i < n2; i++) { floats.push({ cx: W * (i + 0.5) / n2 + (rnd(r) - 0.5) * W / n2 * 0.3, cy: H * (0.26 + rnd(r) * 0.34), hw: W / (2 * n2) * (0.55 + rnd(r) * 0.28), th: H * (0.12 + rnd(r) * 0.07) }); }
      if (rnd(r) < 0.6) { isles.push({ cx: W * (0.3 + rnd(r) * 0.4), hw: W * (0.1 + rnd(r) * 0.06), top: H * 0.76 }); }
    }
    else if (M.id === 'archipelago') {          // a scatter of little islands, a few rocks in the air
      n2 = [4, 6, 7, 9][M.size];
      for (i = 0; i < n2; i++) { isles.push({ cx: W * (i + 0.5) / n2 + (rnd(r) - 0.5) * W / n2 * 0.25, hw: W / (2 * n2) * (0.6 + rnd(r) * 0.2), top: H * (0.5 + rnd(r) * 0.16) }); }
      for (i = 0, n2 = 1 + Math.floor(rnd(r) * 2); i < n2; i++) { floats.push({ cx: W * (0.15 + rnd(r) * 0.7), cy: H * (0.18 + rnd(r) * 0.12), hw: 70 + rnd(r) * 60, th: 46 + rnd(r) * 24 }); }
    }
    else if (M.id === 'mountain') { dens = 2 + Math.floor(rnd(r) * 2) + (M.size >= 2 ? 1 : 0); }
    else if (M.id === 'cavern') { dens = 2 + Math.floor(rnd(r) * 2) + (M.size >= 2 ? 1 : 0); }
    else if (M.id === 'canyon') { dens = 2 + Math.floor(rnd(r) * 2); }
    else if (M.id === 'caverns' || M.id === 'tiers') { dens = rnd(r) < 0.6 ? 1 + Math.floor(rnd(r) * 2) : 0; }
    else if (M.id === 'islands') {
      n2 = [2, 3, 3 + (rnd(r) < 0.5 ? 1 : 0), 4 + (rnd(r) < 0.5 ? 1 : 0)][M.size];
      for (i = 0; i < n2; i++) { isles.push({ cx: W * (i * 2 + 1) / (2 * n2) + (rnd(r) - 0.5) * W / n2 * 0.12, hw: W / (2 * n2) * (0.7 + rnd(r) * 0.14), top: H * (0.42 + rnd(r) * 0.12) }); }
    }
    else if (land) { dens = lay === 'stacks' ? 0 : 1 + Math.floor(rnd(r) * 2) + (W >= 2400 ? 1 : 0); }
    else if (M.id === 'towers') { gaps.push({ x: W / 2, w: Math.max(80, W * 0.06), deep: H }); }
    var base = M.id === 'snug' ? 300 : M.id === 'racks' || M.id === 'tiers' ? H * 0.76 : M.id === 'deep' || M.id === 'caverns' ? H * 0.3 : M.id === 'brew' ? H * 0.42 : M.id === 'cavern' ? H * 0.72 : H * 0.55;
    var lr = { rng: (seed ^ 0x2545F491) >>> 0 };       // the shape of a mountain or canyon, on its own numbers so the named cellars come out as before
    var mcx = W * (0.38 + rnd(lr) * 0.24), mcx2 = mcx + (rnd(lr) < 0.5 ? -1 : 1) * W * (0.22 + rnd(lr) * 0.1), ccx = W * (0.42 + rnd(lr) * 0.16), ccw = W * (0.11 + rnd(lr) * 0.05), plat = H * (0.27 + rnd(lr) * 0.1);
    var amp = M.id === 'racks' ? 110 : M.id === 'tiers' ? 110 * H / 780 : M.id === 'garden' ? 260 : M.id === 'brew' ? 320 : M.id === 'deep' ? 200 : M.id === 'caverns' ? 200 * H / 1100 : M.id === 'towers' ? H * 0.2 : M.gen ? H * 0.34 : 230;
    var lo = M.id === 'racks' || M.id === 'tiers' ? H * 0.62 : 140, edge = M.edge || 430;
    if (lay === 'hills') { slip = faults(cr, W, H, 1 + Math.floor(rnd(cr) * 2) + (M.size >= 2 ? 1 : 0), H * 0.17); }
    else if (lay === 'long') { slip = faults(cr, W, H, 2, 104); }
    else if (lay === 'garden') { slip = faults(cr, W, H, 2, 120); }
    var stair = lay === 'mountain' ? H * (0.115 + rnd(cr) * 0.03) : 0, ramps = [rnd(cr), rnd(cr), rnd(cr), rnd(cr), rnd(cr), rnd(cr), rnd(cr), rnd(cr)], lw = [ccw * (0.2 + rnd(cr) * 0.2), ccw * (0.2 + rnd(cr) * 0.2)], ld = [0.24 + rnd(cr) * 0.3, 0.24 + rnd(cr) * 0.3];
    for (x = 0; x < W; x++) {
      var t, wob = (noise(seed + 77, x / 60) - 0.5) * 70 + (noise(seed + 191, x / 22) - 0.5) * 14;
      if (land) { t = land[x]; }
      else if (M.id === 'floating' && !isles.length) { t = H; }
      else if (M.id === 'mountain') {             // one big mountain with a shoulder, falling into the flood at both ends
        var pk = Math.max(0, 1 - Math.abs(x - mcx) / (W * 0.46)), sh2 = Math.max(0, 1 - Math.abs(x - mcx2) / (W * 0.2));
        t = H * 0.95 - H * 0.7 * Math.pow(pk, 0.85) - H * 0.25 * sh2 * sh2 + (noise(seed, x / 190) - 0.5) * H * 0.1;
        /* cut into terraces: a sheer face up to each, or for some a bank that can be walked, by
           which way that side faces and which terrace it is */
        var tq = t / stair, tk = Math.floor(tq), tf = tq - tk, bank = ramps[(tk + (x < mcx ? 0 : 4)) & 7] < 0.2;
        t = (bank ? tk + tf : tk + (tf < 0.5 ? 0 : 1)) * stair + wob * 0.3;
        if (x > W * 0.12 && x < W * 0.88) { t = Math.min(t, haz0 - 46); }
      }
      else if (M.id === 'canyon') {               // two high plateaus with a deep canyon down the middle
        var cd = Math.abs(x - ccx) / ccw;
        t = plat + (noise(seed, x / 160) - 0.5) * H * 0.12 + wob * 0.6;
        if (cd < 1) { var sd2 = x < ccx ? 0 : 1; t = (1 - cd) * ccw < lw[sd2] ? t + (haz0 - t) * ld[sd2] : H; }          // sheer, with a wide ledge part of the way down
        var e2 = Math.min(x, W - 1 - x);
        if (e2 < 100) { t += (1 - e2 / 100) * (1 - e2 / 100) * edge; }
      }
      else if (isles.length) {
        t = H;
        for (i = 0; i < isles.length; i++) {
          d = Math.abs(x - isles[i].cx) / isles[i].hw;
          if (d < 1) { t = Math.min(t, isles[i].top + (noise(seed + i * 31, x / 150) - 0.5) * 84 + wob * 0.6 + (d > 0.86 ? (d - 0.86) * 90 : 0)); }
        }
      } else {
        t = base + (noise(seed, x / 190) - 0.5) * amp * (slip ? 0.62 : 1) + wob * (slip ? 0.6 : 1) + (slip ? slip[x] : 0);
        if (style === 1) { t += (noise(seed + 333, x / 55) - 0.5) * H * 0.22; }                                   // jagged peaks
        else if (style === 2) { var stp = H * 0.12; t = Math.round((t - wob * 0.6) / stp) * stp + wob * 0.35; }       // flat-topped steps
        else if (style === 3) { var vd = Math.abs(x / W - 0.5) * 2; t += (1 - vd * vd) * H * 0.22 - H * 0.08; }  // one big valley
        var e = Math.min(x, W - 1 - x);
        if (e < 100) { t += (1 - e / 100) * (1 - e / 100) * edge; }
        for (i = 0; i < gaps.length; i++) { d = Math.abs(x - gaps[i].x) / gaps[i].w; if (shape && d < 0.8) { t = H; } else if (!shape && d < 1) { t += (1 - d * d) * (1 - d * d) * (gaps[i].deep || 300); } }
      }
      t = clamp(t, lo, H);
      tops.push(t);
    }
    if (shape) { evenOut(tops, W); }
    for (x = 0; x < W; x++) { for (y = Math.ceil(tops[x]); y < H; y++) { m[y * W + x] = 1; } }
    if (lay === 'arches') { archways(m, W, H, cr, land, haz0); }
    if (shape) { faces(m, W, H, tops, seed, shape); }
    var fr = { rng: (seed ^ 0x1F83D9AB) >>> 0 };
    if (M.gen && !M.td && (M.id === 'hills' || M.id === 'islands' || M.id === 'tiers') && rnd(fr) < 0.45) {        // a rock or two up in the air
      for (i = 0, n2 = 1 + Math.floor(rnd(fr) * (M.size >= 2 ? 3 : 2)); i < n2; i++) {
        var fx0 = W * (0.12 + rnd(fr) * 0.76), fhi = tops[Math.floor(fx0)] - 150;
        if (fhi > (walls ? WALL : 0) + 110) { floats.push({ cx: fx0, cy: (walls ? WALL : 0) + 90 + rnd(fr) * (fhi - (walls ? WALL : 0) - 90), hw: 60 + rnd(fr) * 70, th: 44 + rnd(fr) * 26 }); }
      }
    }
    floats.forEach(function (f, k) { floatRock(m, W, H, seed + 1000 + k * 77, f.cx, f.cy, f.hw, f.th, tops); });
    if (M.id === 'cavern') {             // a roof of rock, hanging down in points, with a pillar or two holding it up
      roofY = []; m.roofIn = new Int16Array(W);
      var spikes = [], pillars = [];
      for (i = 0, n2 = Math.round(W / 260); i < n2; i++) { spikes.push({ x: 60 + rnd(r) * (W - 120), w: 26 + rnd(r) * 36, L: 40 + rnd(r) * H * 0.14 }); }
      for (i = 0, n2 = M.size >= 2 ? 2 : 1; i < n2; i++) { pillars.push({ x: W * (i + 1) / (n2 + 1) + (rnd(r) - 0.5) * W * 0.12, w: 34 + rnd(r) * 26 }); }
      for (x = 0; x < W; x++) {
        var ry0 = H * 0.15 + (noise(seed + 55, x / 140) - 0.5) * H * 0.12 + (noise(seed + 56, x / 30) - 0.5) * 12;
        spikes.forEach(function (sp) { var dd = Math.abs(x - sp.x) / sp.w; if (dd < 1) { ry0 += sp.L * Math.pow(1 - dd, 1.6); } });
        m.roofIn[x] = Math.round(Math.min(ry0, tops[x] - 70));          // how deep the roof itself goes here, leaving out any pillar
        var pil = false;
        pillars.forEach(function (pl) { if (Math.abs(x - pl.x) < pl.w * (0.75 + 0.25 * noise(seed + 77, x / 9))) { pil = true; } });
        if (pil) { ry0 = Math.max(ry0, tops[x]); }
        ry0 = Math.min(ry0, tops[x] - (pil ? 0 : 70));
        roofY.push(ry0);
        for (y = 0; y < ry0 && y < H; y++) { m[y * W + x] = 1; }
      }
      m.roof = 1;
    }
    if (M.id === 'mountain' || M.id === 'canyon') {       // passages through the big masses
      for (i = 0, n2 = Math.round(W / 700) + 1 + Math.floor(rnd(r) * 2); i < n2; i++) {
        var mx0 = 150 + rnd(r) * (W - 300);
        if (tops[Math.floor(mx0)] > haz0 - 200) { continue; }
        tunnel(m, W, H, r, tops, mx0, tops[Math.floor(mx0)] + 90 + rnd(r) * Math.max(10, haz0 - tops[Math.floor(mx0)] - 200), 260 + rnd(r) * 380, haz0);
      }
    }
    if (M.id === 'deep' || M.id === 'brew' || M.id === 'caverns') {      // the solid cellars: tunnels through the ground, caverns off them, shafts down into them
      var nt = M.id === 'deep' ? 7 + Math.floor(rnd(r) * 3) : M.id === 'caverns' ? Math.round(W / 280) + Math.floor(rnd(r) * 3) : 3 + Math.floor(rnd(r) * 2), deepest = haz0 - 60;
      for (i = 0; i < nt; i++) {
        var tx0 = 120 + rnd(r) * (W - 240), ty0 = tops[Math.floor(tx0)] + 70 + rnd(r) * Math.max(10, deepest - tops[Math.floor(tx0)] - 70);
        tunnel(m, W, H, r, tops, tx0, Math.min(ty0, deepest), 300 + rnd(r) * 500, haz0);
      }
      var nc = M.id === 'deep' ? 5 + Math.floor(rnd(r) * 3) : M.id === 'caverns' ? Math.round(W / 400) + Math.floor(rnd(r) * 3) : 2 + Math.floor(rnd(r) * 2);
      for (i = 0; i < nc; i++) {
        var hx = 150 + rnd(r) * (W - 300), hrx = 60 + rnd(r) * 50, hry = 32 + rnd(r) * 18, hy = tops[Math.floor(hx)] + hry + 60 + rnd(r) * Math.max(10, deepest - tops[Math.floor(hx)] - hry * 2 - 60);
        hollow(m, W, H, hx, Math.min(hy, deepest - hry), hrx, hry);
      }
      var ns = M.id === 'deep' ? 2 + Math.floor(rnd(r) * 2) : M.id === 'caverns' ? 1 + Math.round(W / 1000) + Math.floor(rnd(r) * 2) : 1;
      for (i = 0; i < ns; i++) {
        var sx0 = 150 + rnd(r) * (W - 300), sd = tops[Math.floor(sx0)] + 140 + rnd(r) * 220;
        for (y = Math.floor(tops[Math.floor(sx0)]) - 4; y < Math.min(sd, deepest); y += 8) { hollow(m, W, H, sx0 + Math.sin(y / 40) * 6, y, 17, 12); }
      }
    }
    var caves = M.id === 'floating' ? 0 : M.id === 'archipelago' ? Math.round(W / 900) : M.gen ? Math.round(W / 450) + Math.floor(rnd(r) * 4) : M.id === 'snug' ? 2 + Math.floor(rnd(r) * 3) : 4 + Math.floor(rnd(r) * 4);
    for (i = 0; i < caves; i++) {
      var cx = 90 + rnd(r) * (W - 180), cy = tops[Math.floor(cx)] + 46 + rnd(r) * 60, rx = 26 + rnd(r) * 30, ry = 13 + rnd(r) * 10;
      if (cy + ry > haz0 - 14) { continue; }
      for (y = Math.floor(cy - ry); y <= cy + ry; y++) {
        for (x = Math.floor(cx - rx); x <= cx + rx; x++) {
          if (x >= 0 && x < W && y >= 0 && y < H && ((x - cx) * (x - cx)) / (rx * rx) + ((y - cy) * (y - cy)) / (ry * ry) <= 1) { m[y * W + x] = 0; }
        }
      }
    }
    if (dens) {                          // rooms dug out under the ground for snacks to start in
      var dr = { rng: (seed ^ 0x7C3AE5F1) >>> 0 }, made = 0;
      for (i = 0; i < 60 && made < dens; i++) {
        var dx0 = 90 + rnd(dr) * (W - 180), t0 = tops[Math.floor(dx0)], room = haz0 - 60 - t0;
        if (room < 150) { continue; }
        if (denInto(m, W, H, dr, tops, dx0, t0 + 110 + rnd(dr) * Math.min(room - 150, H * 0.3), haz0)) { made++; }
      }
    }
    if (M.id === 'racks') {              // two tiers of long racking, staggered
      for (i = 0; i < 3; i++) { shelfInto(m, W, H, W * (i * 2 + 1) / 6 + (rnd(r) - 0.5) * 90, H * 0.5 + (rnd(r) - 0.5) * 40, 120 + rnd(r) * 50, 10 + rnd(r) * 3, (rnd(r) - 0.5) * 0.16); }
      for (i = 0; i < 2; i++) { shelfInto(m, W, H, W * (i + 1) / 3 + (rnd(r) - 0.5) * 110, H * 0.27 + (rnd(r) - 0.5) * 36, 130 + rnd(r) * 50, 10 + rnd(r) * 3, (rnd(r) - 0.5) * 0.16); }
    }
    if (M.id === 'tiers') {              // tiers of racking across a cellar of any width
      var nl = Math.max(2, Math.round(W / 480));
      for (i = 0; i < nl; i++) { shelfInto(m, W, H, W * (i * 2 + 1) / (2 * nl) + (rnd(r) - 0.5) * 90, H * 0.5 + (rnd(r) - 0.5) * 40, Math.min(170, W / (2 * nl) * 0.62) + rnd(r) * 40, 10 + rnd(r) * 3, (rnd(r) - 0.5) * 0.16); }
      for (i = 0; i + 1 < nl; i++) { shelfInto(m, W, H, W * (i + 1) / nl + (rnd(r) - 0.5) * 110, H * 0.27 + (rnd(r) - 0.5) * 36, Math.min(180, W / (2 * nl) * 0.7) + rnd(r) * 40, 10 + rnd(r) * 3, (rnd(r) - 0.5) * 0.16); }
    }
    var shelves = M.id === 'snug' ? 2 + Math.floor(rnd(r) * 2) : M.id === 'racks' || M.id === 'tiers' ? 1 + Math.floor(rnd(r) * 2) : M.gen || M.lay ? Math.round(W / 420) + Math.floor(rnd(r) * 3) : 4 + Math.floor(rnd(r) * 3);
    for (i = 0; i < shelves; i++) {
      var sx = 130 + rnd(r) * (W - 260), under = M.id === 'snug' ? tops[Math.floor(sx)] : Math.min(tops[Math.floor(sx)], haz0 - 30);
      var sy = Math.max(86, under - 74 - rnd(r) * 64), L = 38 + rnd(r) * 44, th = 9 + rnd(r) * 5, tilt = (rnd(r) - 0.5) * 0.5;
      if (M.id === 'towers' && Math.abs(sx - W / 2) < L + Math.max(80, W * 0.06)) { continue; }        // tower defence: nothing across the channel
      if (roofY && sy < roofY[Math.floor(sx)] + 50) { continue; }                                     // nor up in the cave roof
      if (M.id === 'floating' && tops[Math.floor(sx)] >= H - 2) { continue; }                         // nor hanging over the open flood
      shelfInto(m, W, H, sx, sy, L, th, tilt);
    }
    /* Thin bridges: between neighbouring islands, and over the gaps in the bigger rolling cellars.
       Each end sits on the land where it starts to fall away. */
    var br = { rng: (seed ^ 0x6A09E667) >>> 0 }, ceil = walls ? WALL + 34 : 40;
    function edgeOf(from, to) {        // walking from the middle of a land mass toward to, the last spot before it falls steeply
      var step = to > from ? 1 : -1, x0 = Math.round(from);
      for (x = x0; step > 0 ? x < to : x > to; x += step) { var nx = clamp(x + step * 6, 0, W - 1); if (tops[nx] - tops[x] > 14 || tops[x] > haz0 - 70) { return x - step * 6; } }
      return -1;
    }
    function tryBridge(xa, xb, steep) {
      if (xa < 20 || xb > W - 20 || xb - xa < 60 || xb - xa > 900) { return false; }
      var ya = tops[xa] - 2, yb = tops[xb] - 2;
      if (ya > haz0 - 70 || yb > haz0 - 70 || ya < ceil + 30 || yb < ceil + 30 || Math.abs(ya - yb) > (xb - xa) * (steep || 0.45)) { return false; }
      for (var bt = 0.25; bt < 0.8; bt += 0.125) { for (var bo = -8; bo <= 16; bo += 4) { if (m[Math.round(ya + (yb - ya) * bt + Math.min(34, (xb - xa) * 0.07) * 4 * bt * (1 - bt) + bo) * W + Math.round(xa + (xb - xa) * bt)]) { return false; } } }          // nothing else hanging where it goes
      span(m, W, H, xa, ya, xb, yb, 5 + Math.floor(rnd(br) * 2));
      return true;
    }
    /* Between two neighbouring islands: if the ground between them drops into a deep notch or
       down to the beer, a level bridge across it from flank to flank, a quarter to a half of the way
       down from the lower top. 'none' when there is no deep notch or it is narrow enough to jump. */
    function bridgeNotch(a, b) {
      var x0 = Math.max(1, Math.round(a.cx)), x1 = Math.min(W - 2, Math.round(b.cx)), pa = x0, pb = x1, sad = x0, k, f;
      for (k = x0; k <= Math.round((x0 + x1) / 2); k++) { if (tops[k] < tops[pa]) { pa = k; } }
      for (k = x1; k >= Math.round((x0 + x1) / 2); k--) { if (tops[k] < tops[pb]) { pb = k; } }
      for (k = pa; k <= pb; k++) { if (tops[k] > tops[sad]) { sad = k; } }
      var low = Math.max(tops[pa], tops[pb]), floor = Math.min(tops[sad], haz0 - 80);
      if (tops[sad] - low < 110 && tops[sad] < haz0 - 80) { return 'none'; }
      for (f = 0.25; f <= 0.5; f += 0.125) {
        var yb = low + f * (floor - low), xa = pa, xb = pb;
        while (xa < sad && tops[xa] < yb) { xa++; }
        while (xb > sad && tops[xb] < yb) { xb--; }
        if (xb - xa < 50) { return 'none'; }
        if (tryBridge(xa - 3, xb + 3, 0.62)) { return 'bridge'; }
      }
      return 'fail';
    }
    if (floats.length > 1 && M.id === 'floating') {            // now and then a rope bridge between two rocks at much the same height
      floats.slice().sort(function (a, b) { return a.cx - b.cx; }).forEach(function (f, k, fs) {
        if (k + 1 < fs.length && rnd(br) < 0.25 && Math.abs(f.cy - fs[k + 1].cy) < 110) { var md = Math.round((f.cx + f.hw + fs[k + 1].cx - fs[k + 1].hw) / 2); tryBridge(edgeOf(f.cx, md), edgeOf(fs[k + 1].cx, md)); }
      });
    }
    if (M.id === 'canyon' && rnd(br) < 0.35) {                // a natural arch of rock across the canyon
      var ax0 = Math.round(ccx - ccw * 1.1), ax1 = Math.round(ccx + ccw * 1.1), ay = Math.min(tops[Math.max(0, ax0)], tops[Math.min(W - 1, ax1)]) + 40 + rnd(br) * 90, ath = 20 + rnd(br) * 10;
      for (x = Math.max(0, ax0); x <= Math.min(W - 1, ax1); x++) {
        var at = (x - ax0) / (ax1 - ax0), ayy = ay - Math.sin(at * Math.PI) * 26;
        for (y = Math.round(ayy); y < ayy + ath + (1 - Math.sin(at * Math.PI)) * 30 && y < H; y++) { if (y >= 0) { m[y * W + x] = 1; } }
      }
    }
    if (isles.length > 1 && M.id === 'isles') {
      for (i = 0; i + 1 < isles.length; i++) {
        var mid = Math.round((isles[i].cx + isles[i].hw + isles[i + 1].cx - isles[i + 1].hw) / 2);
        if (rnd(br) < 0.7) { tryBridge(edgeOf(isles[i].cx, mid), edgeOf(isles[i + 1].cx, mid)); }
      }
    }
    /* Islands and lots of little islands: steep-sided land with deep notches or the beer between,
       where a throw that misses is lost and snacks struggle to reach each other, so every deep
       notch gets a bridge, but for one left open in about half the cellars. */
    if (isles.length > 1 && (M.id === 'islands' || M.id === 'archipelago')) {
      var skipAt = rnd(br) < 0.5 ? Math.floor(rnd(br) * (isles.length - 1)) : -1;
      for (i = 0; i + 1 < isles.length; i++) { if (i !== skipAt) { bridgeNotch(isles[i], isles[i + 1]); } }
    }
    if (land) {                          // from lip to lip across some of the cracks
      var lipAt = function (x, step) { for (var k = 0; k < 90 && x > 2 && x < W - 3 && tops[x + step] - tops[x] < 14; k++) { x += step; } return x - step; };
      land.lv.forEach(function (q, k) {
        var a = land.lv[k - 1], b = land.lv[k + 1];
        if (q.y >= H && a && b && rnd(br) < (lay === 'stacks' ? 0.65 : 0.6)) { tryBridge(lipAt(Math.round(q.x0 - 20), 1), lipAt(Math.round(q.x1 + 20), -1), 0.62); }
      });
    }
    gaps.forEach(function (g) { if (g.bridge) { tryBridge(Math.round(g.x - g.w * 1.08), Math.round(g.x + g.w * 1.08)); } });
    /* Stepping stones for the Beer Line: a chain of small rocks across the open built cellars,
       one every ROCK_GAP or so, high enough over the ground to walk under and close enough to the
       next to swing across. Laid last, on their own numbers, so the rest of the cellar comes out
       as before, and only where nothing is already in the way: a bridge, a shelf, another rock. */
    if ((M.gen || M.lay) && !M.td && ROCKY[lay]) {
      var rr = { rng: (seed ^ 0x51ED270B) >>> 0 }, roof0 = (walls ? WALL : 0) + 80, slots = Math.floor(W / ROCK_GAP) - 1, alt = rnd(rr) < 0.5 ? 0 : 1;
      var busy = function (cx, cy, hw, th) {
        for (var bx = Math.max(0, Math.round(cx - hw - 30)); bx <= Math.min(W - 1, cx + hw + 30); bx += 3) {
          for (var by = Math.max(0, Math.round(cy - th - 40)); by <= Math.min(H - 1, cy + th + 20); by += 3) { if (m[by * W + bx]) { return true; } }
        }
        return false;
      };
      for (i = 0; i < slots; i++) {
        var rx = W * (i + 1) / (slots + 1) + (rnd(rr) - 0.5) * 90, up = H * (0.16 + rnd(rr) * 0.11 + ((i + alt) % 2) * 0.05), keep = rnd(rr) < 0.85, rhw = 42 + rnd(rr) * 40, rth = 34 + rnd(rr) * 16;
        var ground = Math.min(tops[Math.floor(rx - 60)], tops[Math.floor(rx)], tops[Math.floor(rx + 60)]), ry = Math.max(ground - up, roof0);
        if (!keep || ground - ry < 95 || busy(rx, ry, rhw, rth)) { continue; }                 // room to walk under it, and nothing in the way
        floatRock(m, W, H, seed + 5000 + i * 77, rx, ry, rhw, rth, tops);
        m.stones++;
      }
    }
    if (M.id === 'towers') {              // one tower on each side of the beer
      var tr = { rng: (seed ^ 0x3C6EF372) >>> 0 };
      towerInto(m, W, H, tr, Math.round(W * (0.2 + rnd(tr) * 0.1)), tops, ceil);
      towerInto(m, W, H, tr, Math.round(W * (0.8 - rnd(tr) * 0.1)), tops, ceil);
    }
    fixtures(m, W, H, { rng: (seed ^ 0x3E91A7C5) >>> 0 }, M, haz0, walls);       // the big fixtures first, then the barrels and crates round them
    m.props = buildProps(m, W, H, seed, M, haz0, walls);
    if (walls) {
      for (y = 0; y < H; y++) { for (x = 0; x < W; x++) { if (y < WALL || x < WALL || x >= W - WALL) { m[y * W + x] = 2; } } }
    }
    sweep(m, W, H);
    return m;
  };

  function solid(w, x, y) { return x >= 0 && x < w.W && y >= 0 && y < w.H && w.mask[y * w.W + x] !== 0; }
  // a snack is a circle; these are the points round it that are tested against the cellar
  var RING = [8, 0, 7, 3, 6, 6, 3, 7, 0, 8, -3, 7, -6, 6, -7, 3, -8, 0, -7, -3, -6, -6, -3, -7, 0, -8, 3, -7, 6, -6, 7, -3];
  /* The ring misses rock thinner than the gaps between its points: a strand left between two
     blasts, a stray pixel. Any such rock that ends up within CORE_R of a snack's middle crumbles
     away (a small hole, kept in the list of changes like any other), so no snack sits inside rock.
     Thick rock never gets that far in: the ring stops it first. Checked when a snack has moved or
     the cellar has changed since last time. */
  var CORE_R = 6, CRUMBLE_R = 7, CORE = [];
  (function () { for (var dy = -CORE_R; dy <= CORE_R; dy++) { for (var dx = -CORE_R; dx <= CORE_R; dx++) { if (dx * dx + dy * dy <= CORE_R * CORE_R) { CORE.push(dx, dy); } } } })();
  function crumble(w) {
    for (var i = 0; i < w.chars.length; i++) {
      var c = w.chars[i];
      if (!c.alive) { continue; }
      var ix = Math.round(c.x), iy = Math.round(c.y), key = ix * 4096 + iy + w.craters.length * 16777216, k, px, py;
      if (c.ck === key) { continue; }
      c.ck = key;
      for (k = 0; k < CORE.length; k += 2) {
        px = ix + CORE[k]; py = iy + CORE[k + 1];
        if (px >= 0 && px < w.W && py >= 0 && py < w.H && w.mask[py * w.W + px] === 1) { break; }
      }
      if (k < CORE.length) { carve(w, ix, iy, CRUMBLE_R); w.craters.push(ix, iy, CRUMBLE_R); fx(w, 'chip', ix, iy, 3); c.ck = ix * 4096 + iy + w.craters.length * 16777216; }
    }
  }
  G.CORE_R = CORE_R;
  function hits(w, x, y) {
    var ix = Math.round(x), iy = Math.round(y), i;
    if (ix < -R || ix >= w.W + R || iy >= w.H + R) { return false; }
    for (i = 0; i < RING.length; i += 2) { if (solid(w, ix + RING[i], iy + RING[i + 1])) { return true; } }
    return false;
  }
  G.solid = solid; G.hits = hits;
  // the first place a snack can stand in this column, going down from the top
  function standAt(w, x, from) {
    for (var y = from || 30; y < w.haz - 34; y++) { if (!hits(w, x, y) && hits(w, x, y + 1)) { return y; } }
    return -1;
  }
  G.standAt = standAt;
  // the cells just outside a snack's body, in two rings
  var HALO = [];
  (function () { for (var r = 9; r <= 10; r++) { for (var a = 0; a < 360; a += 15) { HALO.push(Math.round(r * cosDeg(a)), Math.round(r * sinDeg(a))); } } })();
  // which way the ground round a snack faces, as a unit vector pointing out of it; null if nothing touches
  function footing(w, x, y, c) {
    var ix = Math.round(x), iy = Math.round(y), sx = 0, sy = 0, n = 0, i, j, near = [];
    /* another snack underneath counts as ground: one alongside does not (or standing next to
       one would tip a snack away from it, as if pushed), nor does one going over this one or
       the one this one is going over */
    if (c) {
      for (j = 0; j < w.chars.length; j++) { var o = w.chars[j]; if (o !== c && o.alive && Math.abs(o.x - x) < 20 && o.y - y > 6 && o.y - y < 20 && c.over !== j && !(o.over >= 0 && w.chars[o.over] === c)) { near.push(o); } }
    }
    for (i = 0; i < HALO.length; i += 2) {
      var hx = ix + HALO[i], hy = iy + HALO[i + 1], on = solid(w, hx, hy);
      for (j = 0; !on && j < near.length; j++) { if ((near[j].x - hx) * (near[j].x - hx) + (near[j].y - hy) * (near[j].y - hy) < 72) { on = true; } }
      if (on) { sx += HALO[i]; sy += HALO[i + 1]; n++; }
    }
    if (!n) { return null; }
    var len = Math.sqrt(sx * sx + sy * sy);
    return len < 0.5 ? [0, -1] : [-sx / len, -sy / len];
  }
  /* Can a snack stand here? Not on ground steeper than about 65 degrees, and not hanging over an
     edge with nothing under its middle (unless it sits level across a gap). */
  function steady(w, x, y, c) {
    var f = footing(w, x, y, c), ix = Math.round(x), iy = Math.round(y), dx, dy;
    if (!f || f[1] > -STEADY) { return false; }
    if (f[1] < -0.95) { return true; }
    for (dx = -5; dx <= 5; dx++) { for (dy = 9; dy <= 14; dy++) { if (solid(w, ix + dx, iy + dy)) { return true; } } }
    return false;
  }
  // the live snack a small thing at x, y (its own size r) is touching, or -1. skip: a snack to leave out
  function bodyAt(w, x, y, r, skip) {
    for (var i = 0; i < w.chars.length; i++) {
      var c = w.chars[i];
      if (c.alive && i !== skip && (c.x - x) * (c.x - x) + (c.y - y) * (c.y - y) < (R + r) * (R + r)) { return i; }
    }
    return -1;
  }
  // the crate whose box, grown by pad all round, holds x, y: -1 if none
  function crateAt(w, x, y, pad) {
    var h = CRATE_H + pad, i, o;
    for (i = 0; i < w.crates.length; i++) { o = w.crates[i]; if (Math.abs(x - o.x) < h && Math.abs(y - o.y) < h) { return i; } }
    return -1;
  }
  G.crateAt = crateAt;
  G.footing = footing; G.steady = steady; G.bodyAt = bodyAt;
  /* Snacks are solid to each other: one cannot fall through another, and it can stand on
     another's head. One walking into another climbs up and over it (see climbOver), and while
     it does the two pass. The other snack in the way of snack c at x, y, or -1. Only a move that
     brings them closer is stopped, so two that start too close can always come apart. */
  var BODY = 16, BODY2 = BODY * BODY;
  function snackIn(w, c, x, y) {
    for (var i = 0; i < w.chars.length; i++) {
      var o = w.chars[i];
      if (o === c || !o.alive || c.over === i) { continue; }
      var dx = o.x - x, dy = o.y - y, d2 = dx * dx + dy * dy;
      if (d2 < BODY2 && d2 < (o.x - c.x) * (o.x - c.x) + (o.y - c.y) * (o.y - c.y) - 0.0001) { return i; }
    }
    return -1;
  }
  function hitsC(w, c, x, y) { return hits(w, x, y) || snackIn(w, c, x, y) >= 0; }
  G.snackIn = snackIn;


  /* ---------- beer that flows ----------
     Spilt beer lives on a coarse grid, LQ pixels a cell, each holding 0 to LQ_FULL units. Every
     tick, from the bottom row up, a cell pours what it can into the cell below, then shares
     with its neighbours either side (half the difference, when it is 2 or more). Whole numbers
     only, so every page runs it the same, and every move lowers the beer or evens it out, so
     it always comes to rest. Beer that reaches the flood joins it; at the end of each turn the
     top of every puddle soaks away a little. A snack whose head is under it drowns. */
  var LQ = 4, LQ_FULL = 8, LQ_EVAP = 2, LQ_RUNS = 2500, LQ_IDLE = 6;
  var DROP_N = 4, DROP_DRIFT = 0.9, HOSE_T = 120, HOSE_V = 430, HOSE_EVERY = 1, HOSE_PUSH = 150;
  G.LQ = LQ; G.LQ_FULL = LQ_FULL; G.HOSE_T = HOSE_T;
  function lqInit(w) {
    w.lqGW = Math.ceil(w.W / LQ); w.lqGH = Math.ceil(w.H / LQ);
    w.lq = new Uint8Array(w.lqGW * w.lqGH); w.lqBox = [w.lqGW, w.lqGH, -1, -1]; w.lqLive = false; w.lqIdle = 0; w.drops = []; w.hose = 0;
  }
  function lqSolid(w, c, r) { return solid(w, c * LQ + 2, r * LQ + 2); }
  function lqGrow(w, c, r) { var b = w.lqBox; if (c < b[0]) { b[0] = c; } if (r < b[1]) { b[1] = r; } if (c > b[2]) { b[2] = c; } if (r > b[3]) { b[3] = r; } }
  function wake(w) { if (w.lq && w.lqBox[2] >= 0) { w.lqLive = true; w.lqIdle = 0; } }
  // how much beer is in the cell over this point
  function lqAt(w, x, y) {
    var c = Math.floor(x / LQ), r = Math.floor(y / LQ);
    return w.lq && c >= 0 && c < w.lqGW && r >= 0 && r < w.lqGH ? w.lq[r * w.lqGW + c] : 0;
  }
  G.lqAt = lqAt;
  /* pour n units in at x, y: into the first open cell at or above it, stacking upward when full,
     and what will not fit there into the columns either side, nearest first */
  function pour(w, x, y, n) {
    var c0 = Math.floor(x / LQ), r0 = Math.floor(y / LQ), c, r, d, k, t;
    if (r0 >= w.lqGH || y >= w.haz) { return; }
    r0 = Math.max(0, r0);
    for (d = 0; d <= 12 && n > 0; d++) {
      c = c0 + (d % 2 ? (d + 1) / 2 : -d / 2);
      if (c < 0 || c >= w.lqGW) { continue; }
      r = r0;
      for (k = 0; k < 4 && r > 0 && lqSolid(w, c, r); k++) { r--; }
      for (k = 0; k < 8 && n > 0 && r >= 0; k++, r--) {
        if (lqSolid(w, c, r)) { break; }
        var i = r * w.lqGW + c;
        t = Math.min(n, LQ_FULL - w.lq[i]);
        if (t > 0) { w.lq[i] += t; n -= t; lqGrow(w, c, r); }
      }
    }
    w.lqLive = true; w.lqIdle = 0;
  }
  function stepBeer(w) {
    if (!w.lqLive) { return; }
    var GW = w.lqGW, GH = w.lqGH, q = w.lq, b = w.lqBox, moved = 0, r, k, c, i, a, t, sd, cc, j;
    if (b[2] < 0) { w.lqLive = false; return; }
    var r0 = Math.max(0, b[1] - 1), r1 = Math.min(GH - 1, b[3] + 1), c0 = Math.max(0, b[0] - 2), c1 = Math.min(GW - 1, b[2] + 2), dir = w.tick & 1 ? 1 : -1;
    var nb = [GW, GH, -1, -1], hazR = Math.floor(w.haz / LQ);
    w.lqBox = nb;
    for (r = r1; r >= r0; r--) {
      for (k = 0; k <= c1 - c0; k++) {
        c = dir > 0 ? c0 + k : c1 - k; i = r * GW + c; a = q[i];
        if (!a) { continue; }
        if (r >= hazR || r >= GH - 1) { q[i] = 0; moved += a; continue; }             // into the flood, or out the bottom
        if (lqSolid(w, c, r)) {                                                       // the ground has come up through it: up it goes
          q[i] = 0; moved += a;
          if (r > 0 && !lqSolid(w, c, r - 1)) { t = Math.min(a, LQ_FULL - q[i - GW]); q[i - GW] += t; lqGrow(w, c, r - 1); }
          continue;
        }
        if (!lqSolid(w, c, r + 1) && q[i + GW] < LQ_FULL) { t = Math.min(a, LQ_FULL - q[i + GW]); q[i + GW] += t; a -= t; q[i] = a; moved += t; lqGrow(w, c, r + 1); }
        for (sd = 0; sd < 2 && a && (lqSolid(w, c, r + 1) || q[i + GW] >= LQ_FULL); sd++) {          // held up: it runs on down the slope, into the open cell below to the side
          cc = c + (sd ? -dir : dir);
          if (cc < 0 || cc >= GW || lqSolid(w, cc, r) || lqSolid(w, cc, r + 1)) { continue; }
          j = (r + 1) * GW + cc;
          if (q[j] < LQ_FULL) { t = Math.min(a, LQ_FULL - q[j]); q[j] += t; a -= t; q[i] = a; moved += t; lqGrow(w, cc, r + 1); }
        }
        for (sd = 0; sd < 2 && a > 1; sd++) {
          cc = c + (sd ? -dir : dir);
          if (cc < 0 || cc >= GW) { if (!w.walls) { t = a >> 1; a -= t; q[i] = a; moved += t; } continue; }       // off the open edge
          if (lqSolid(w, cc, r)) { continue; }
          j = r * GW + cc;
          if (a - q[j] >= 2) { t = (a - q[j]) >> 1; q[j] += t; a -= t; q[i] = a; moved += t; lqGrow(w, cc, r); }
        }
        if (a && (lqSolid(w, c, r + 1) || q[i + GW] >= LQ_FULL)) {     // a thin layer on a level step: one unit along toward the nearest drop, if one is close
          var best = 0, bd = 6, k2;
          for (sd = -1; sd <= 1; sd += 2) {
            for (k2 = 1; k2 < bd; k2++) {
              cc = c + sd * k2;
              if (cc < 0 || cc >= GW || lqSolid(w, cc, r)) { break; }
              if (!lqSolid(w, cc, r + 1) && q[(r + 1) * GW + cc] < LQ_FULL) { bd = k2; best = sd; break; }
            }
          }
          if (best && a - q[i + best] === 1) { q[i + best]++; a--; q[i] = a; moved++; lqGrow(w, c + best, r); }
        }
        if (a) { lqGrow(w, c, r); }
      }
    }
    if (moved) { w.lqIdle = 0; } else if (++w.lqIdle >= LQ_IDLE) { w.lqLive = false; }
  }
  /* Drops of beer in the air: they fall, the draught carries them, and where they meet the
     ground (or the beer already lying there) they join it. One that hits a snack pushes it the
     way it was going: a hose keeps pushing, and on the ground the snack slides along. */
  function stepDrops(w) {
    for (var d = w.drops.length - 1; d >= 0; d--) {
      var p = w.drops[d], k, n, gone = false;
      p.vy += GRAV * DT; p.vx += w.wind * WIND_K * DROP_DRIFT * DT;
      var dx = p.vx * DT, dy = p.vy * DT; n = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 3) || 1;
      for (k = 0; k < n && !gone; k++) {
        var nx = p.x + dx / n, ny = p.y + dy / n;
        if (ny >= w.haz || nx < -60 || nx > w.W + 60 || ny > w.H) { gone = true; break; }
        if (solid(w, Math.round(nx), Math.round(ny)) || (lqAt(w, nx, ny) >= LQ_FULL - 1 && !lqAt(w, p.x, p.y))) { pour(w, p.x, p.y, p.n); gone = true; break; }
        var hit = p.age > 3 ? bodyAt(w, nx, ny, 2, p.from) : -1;
        if (hit >= 0) {
          var o = w.chars[hit], push = p.push || 0;
          if (push) {
            var want = (p.vx > 0 ? 1 : -1) * push;
            o.vx = r2(o.vx + (want - o.vx) * 0.12); o.blast = true; o.lock = false; o.by = p.own;
            if (!o.ground) { o.vy = r2(Math.min(o.vy, o.vy * 0.8)); }
            if (!o.cause) { o.cause = { x0: p.x0, y0: p.y0, t0: p.t0, bn: 0, turned: false, k: p.k }; }
          }
          p.vx *= 0.15; p.vy = Math.abs(p.vy) * 0.2; p.from = hit; p.age = 0;             // it splashes off and drips down
        }
        p.x = nx; p.y = ny;
      }
      p.age++;
      if (gone) { w.drops.splice(d, 1); }
    }
  }
  function spray(w, x, y, vx, vy, n, own, extra) {
    var p = { x: r2(x), y: r2(y), vx: r2(vx), vy: r2(vy), n: n, own: own, from: -1, age: 0, push: 0 };
    if (extra) { for (var key in extra) { p[key] = extra[key]; } }
    w.drops.push(p);
  }
  // a burst of beer going everywhere: a smashed glass or a bucket of slops
  function slosh(w, x, y, units, own, speed) {
    var n = Math.max(1, Math.min(90, Math.round(units / 8))), i, per = Math.floor(units / n), left = units - per * n;
    for (i = 0; i < n; i++) {
      var a = 200 + rnd(w) * 140, v = speed * (0.4 + rnd(w) * 0.6);
      spray(w, x, y - 3, cosDeg(a) * v, sinDeg(a) * v, per + (i < left ? 1 : 0), own);
    }
    fx(w, 'slosh', x, y, units);
  }
  /* The Shell Spitter, while it spits: a shell every few ticks the way the snack aims, a little
     off each time. A shell stops at the first snack or ground it meets within reach: a snack
     takes a sting and a shove on top of whatever shove it already has. */
  function stepBurst(w) {
    if (!w.burst) { return; }
    var c = me(w), wp = G.WEAPONS[G.SPIT_W], i, o;
    if (!c.alive) { w.burst = 0; afterShot(w); return; }
    if (w.burstT++ % wp.every) { return; }
    var e = w.elev + Math.round((rnd(w) - 0.5) * 2 * wp.spread), d = [cosDeg(e) * c.face, -sinDeg(e)], x = c.x + d[0] * (R + 2), y = c.y + d[1] * (R + 2), got = null, s;
    for (s = 0; s < wp.reach && !got; s += 3) {
      x += d[0] * 3; y += d[1] * 3;
      if (x < 0 || x >= w.W || y > w.haz) { break; }
      if (solid(w, Math.round(x), Math.round(y))) { got = 'wall'; break; }
      if ((i = caskAt(w, x, y, 1)) >= 0) { lightCask(w, w.casks[i], w.cur.sq); got = 'cask'; break; }
      for (i = 0; i < w.chars.length; i++) {
        o = w.chars[i];
        if (o.alive && o !== c && (o.x - x) * (o.x - x) + (o.y - y) * (o.y - y) < (R + 3) * (R + 3)) { got = o; break; }
      }
    }
    fx(w, 'spit', c.x + d[0] * R, c.y + d[1] * R, x, y);
    if (got === 'wall') { carve(w, x, y, wp.r); w.craters.push(Math.round(x), Math.round(y), wp.r); }
    else if (got && got !== 'cask') {
      w.cause = { t0: w.tick, x0: c.x, y0: c.y, bn: 0, turned: false, k: G.SPIT_W };
      var bvx = (got.blast ? got.vx : 0) + d[0] * wp.push, bvy = (got.blast ? Math.min(got.vy, 0) : 0) + d[1] * wp.push - 35;
      shove(w, got, clamp(bvx, -260, 260), clamp(bvy, -260, 160), w.cur.sq); hurt(w, got, wp.dmg, w.cur.sq);
      w.cause = null;
    }
    if (--w.burst <= 0) { w.burst = 0; afterShot(w); }
  }
  /* The Knuckle Sandwich on its way up: it breaks through what is over the snack's head, and any
     snack near the fist is caught once and sent up faster than the one throwing it. */
  function stepPunch(w) {
    var u = w.upper, c = me(w), i, o;
    if (!u) { return; }
    if (!c.alive || c.ground || c.blast || c.vy > -60 || ++u.n > 40) { w.upper = null; return; }
    if (u.dug < PUNCH_DIG && hits(w, c.x + c.vx * DT, c.y - 8)) {
      carve(w, c.x, c.y - 8, R + 4); w.craters.push(Math.round(c.x), Math.round(c.y - 8), R + 4); u.dug++;
      fx(w, 'chip', c.x, c.y - 14, R + 4);
    }
    w.cause = { t0: w.tick, x0: c.x, y0: c.y, bn: 0, turned: false, k: G.PUNCH_W };
    for (i = 0; i < w.chars.length; i++) {
      o = w.chars[i];
      if (o.alive && o !== c && u.hit.indexOf(i) < 0 && gap(o.x, o.y, c.x + c.face * 8, c.y - 5) < PUNCH_R) {
        u.hit.push(i); shove(w, o, c.face * 120, -PUNCH_V - 50, w.cur.sq); hurt(w, o, G.WEAPONS[G.PUNCH_W].dmg, w.cur.sq);
        fx(w, 'sock', o.x, o.y);
      }
    }
    w.cause = null;
  }
  // the hose, while it runs: a drop or two every tick from the nozzle, the way the snack aims
  function stepHose(w) {
    if (!w.hose) { return; }
    var c = me(w);
    if (!c.alive) { w.hose = 0; afterShot(w); return; }
    var d = aimDir(w, c), wob = sinDeg(w.tick * 37) * 0.04;
    if (w.tick % HOSE_EVERY === 0) {
      var v = HOSE_V * (0.94 + 0.06 * sinDeg(w.tick * 53));
      spray(w, c.x + d[0] * (R + 4), c.y + d[1] * (R + 4) - 2, (d[0] - d[1] * wob) * v, (d[1] + d[0] * wob) * v, DROP_N, w.cur.sq, { push: HOSE_PUSH, from: w.cur.ch, x0: c.x, y0: c.y, t0: w.tick, k: w.wp });
    }
    if (w.tick % 12 === 0) { fx(w, 'hose', c.x, c.y); }
    if (--w.hose <= 0) { w.hose = 0; afterShot(w); }
  }
  // a snack whose head is under the beer
  function underBeer(w, c) { return lqAt(w, c.x, c.y - R + 2) >= LQ_FULL / 2; }
  // the end of a turn: the top of every puddle soaks away a little, and what the flood has reached goes
  function soak(w) {
    if (!w.lq || w.lqBox[2] < 0) { return; }
    var GW = w.lqGW, b = w.lqBox, c, r, hazR = Math.floor(w.haz / LQ);
    for (c = b[0]; c <= b[2]; c++) {
      var top = true;
      for (r = b[1]; r <= b[3]; r++) {
        var i = r * GW + c;
        if (!w.lq[i]) { top = true; continue; }
        if (r >= hazR) { w.lq[i] = 0; continue; }
        if (top) { w.lq[i] = Math.max(0, w.lq[i] - LQ_EVAP); top = false; }
      }
    }
    lqBounds(w);
  }
  function lqBounds(w) {
    var GW = w.lqGW, b = [w.lqGW, w.lqGH, -1, -1], i;
    for (i = 0; i < w.lq.length; i++) { if (w.lq[i]) { var c = i % GW, r = (i - c) / GW; if (c < b[0]) { b[0] = c; } if (r < b[1]) { b[1] = r; } if (c > b[2]) { b[2] = c; } if (r > b[3]) { b[3] = r; } } }
    w.lqBox = b;
  }
  // saved as runs: cell number, how many in a row, how full each
  function lqPack(w) {
    var out = [], i, n = w.lq.length;
    for (i = 0; i < n; i++) {
      if (!w.lq[i]) { continue; }
      var a = w.lq[i], j = i;
      while (j + 1 < n && w.lq[j + 1] === a && (j + 1) % w.lqGW) { j++; }
      out.push(i, j - i + 1, a); i = j;
      if (out.length >= LQ_RUNS * 3) { break; }
    }
    return out;
  }
  G.lqUnits = function (w) { var t = 0; for (var i = 0; w.lq && i < w.lq.length; i++) { t += w.lq[i]; } return t; };
  G.pour = pour;

  // ---------- a new match ----------
  /* cfg: { seed, squads: [{ id, cpu, team }], size, secs } and, if wanted, map (which cellar),
     walls, flood (seconds of play before it rises), skill (the computer's, 0 to 3) and arms
     (the second of play each weapon unlocks at, -1 for never). The squads are in seat order. */
  /* Can a snack standing at x, y get about from there on its own feet, or is it shut in a hole? Follows
     every way it could go in steps of GO: along and down as far as it likes, up no more than LEG above
     where it last had a footing, which a double jump clears with something to spare. It can get about
     if that takes it out under the open sky with some width to it, or a good long way along inside. */
  var GO = 4, LEG = 56, ROOM_OUT = 200, ROOM_IN = 420;
  function canLeave(w, x, y) {
    var nx = Math.floor(w.W / GO) + 1, ox = x % GO, oy = y % GO, used = new Map(), lists = [[]], u, n, id, gx, gy, lo = x, hi = x, sky = false, sk = {};
    function open(px, py) {               // nothing over it but brick
      var t = sk[px]; if (t === undefined) { for (t = 0; t < w.H && (!solid(w, px, t) || w.mask[t * w.W + px] === 2); t++) { /* down to the first ground */ } sk[px] = t; }
      return py < t;
    }
    function reach(gx, gy, up) {
      var px = gx * GO + ox, py = gy * GO + oy, id = gy * nx + gx, had = used.get(id);
      if (up > LEG || px < 20 || px > w.W - 20 || py < 0 || py > w.haz - 20 || (had !== undefined && had <= up)) { return; }
      if (had === undefined && hits(w, px, py)) { return; }
      if (up && hits(w, px, py + GO)) { up = 0; }
      used.set(id, up); (lists[up] = lists[up] || []).push(gx, gy);
      if (px < lo) { lo = px; } if (px > hi) { hi = px; }
      sky = sky || open(px, py);
    }
    reach((x - ox) / GO, (y - oy) / GO, 0);
    for (u = 0; u <= LEG; u++) {
      while (lists[u] && lists[u].length) {
        gy = lists[u].pop(); gx = lists[u].pop(); id = gy * nx + gx;
        if (used.get(id) !== u) { continue; }
        reach(gx - 1, gy, u); reach(gx + 1, gy, u); reach(gx, gy + 1, u); reach(gx, gy - 1, u + GO);
        if (hi - lo >= (sky ? ROOM_OUT : ROOM_IN) || used.size > 5000) { return true; }          // (5000: more room than any hole has)
        if (lists[0].length) { u = 0; }          // it found a footing: on from there first
      }
    }
    return false;
  }
  G.canLeave = canLeave;
  G.newMatch = function (cfg) {
    var n = cfg.squads.length, size = cfg.size, map = G.mapDef(cfg.map) ? cfg.map : 0, M = G.mapDef(map), W = M.W, H = M.H, w = {
      seed: cfg.seed >>> 0, map: map, walls: cfg.walls ? 1 : 0, W: W, H: H, top: cfg.walls ? WALL + 8 : -20,
      mask: G.makeMask(cfg.seed, map, cfg.walls), craters: [], rng: ((cfg.luck || cfg.seed) ^ 0x5bd1e995) >>> 0,          // luck: the same cellar again, with everything else in it different
     
      t: 1, wind: 0, haz: H - 40, sd: false, secs: cfg.secs, size: size,
      age: 0, rises: 0, roseT: 0, floodAt: (cfg.flood || G.FLOOD_AFTER) * TPS,          // age: the match clock, in ticks, up to the start of this turn
      skill: cfg.skill >= 0 && cfg.skill < G.SKILLS.length ? Math.floor(cfg.skill) : 2,
      arms: (cfg.arms || G.armTimes(null)).slice(),
      squads: cfg.squads.map(function (s, i) {
        return { id: s.id, cpu: !!s.cpu, team: s.team, cast: i % G.CASTS.length, ptr: size - 1, wsel: 0, dmg: 0, kos: 0, miss: 0, out: false,
          ammo: G.WEAPONS.map(function (x) { return x.ammo; }) };
      }),
      chars: [], crates: [], graves: [], fires: [], mines: [], casks: [], turrets: [], mags: [], gas: [], cur: { sq: 0, ch: 0 }, over: null
    };
    var total = n * size, cols = [], i, j, sideOf = [], gw = Math.max(80, W * 0.06), rooms = [[], []], dens = (w.mask.dens || []).slice();
    if (M.td) {                 // tower defence: the first side on the left, the other on the right, each spread over its own land
      var tl = [];
      cfg.squads.forEach(function (q) { if (tl.indexOf(q.team) < 0) { tl.push(q.team); } });
      tl.sort(function (a, b) { return a - b; });
      var lists = [[], []];
      for (i = 0; i < total; i++) { var sd = Math.min(1, tl.indexOf(cfg.squads[Math.floor(i / size)].team)); sideOf.push(sd); lists[sd].push(i); }
      [0, 1].forEach(function (sd) {
        var lo = sd ? W / 2 + gw + 40 : 70, hi = sd ? W - 70 : W / 2 - gw - 40, L = lists[sd], xs = [], k2;
        for (k2 = 0; k2 < L.length; k2++) { xs.push(lo + (hi - lo) * (k2 + 0.5) / L.length + (rnd(w) - 0.5) * 20); }
        for (k2 = xs.length - 1; k2 > 0; k2--) { j = Math.floor(rnd(w) * (k2 + 1)); var t2 = xs[k2]; xs[k2] = xs[j]; xs[j] = t2; }
        for (k2 = 0; k2 < L.length; k2++) { cols[L[k2]] = xs[k2]; }
      });
      (w.mask.towers || []).forEach(function (tw) { tw.rooms.forEach(function (rm) { rooms[tw.side].push(rm); }); });
    } else {
      for (i = 0; i < total; i++) { cols.push(70 + (W - 140) * (i + 0.5) / total + (rnd(w) - 0.5) * 20); }
      for (i = cols.length - 1; i > 0; i--) { j = Math.floor(rnd(w) * (i + 1)); var t = cols[i]; cols[i] = cols[j]; cols[j] = t; }
    }
    for (i = 0; i < total; i++) {
      var sq = Math.floor(i / size), x = Math.round(cols[i]), y = -1, k, spare = null, under = M.id === 'deep' || M.id === 'caverns' || !!w.mask.under;
      while (!M.td && i % 2 === 1 && dens.length && y < 0) {         // a few start down in a den, if there is one with a way out
        var dn = dens.shift(), dmid = Math.round((dn.x0 + dn.x1) / 2), dj, dnx, dny;
        for (dj = 0; dj < 9 && y < 0; dj++) {           // the middle of the room, or the nearest spot to it with a sound floor
          dnx = dmid + (dj % 2 ? 1 : -1) * Math.ceil(dj / 2) * 7; dny = standAt(w, dnx, dn.y0 + 2);
          if (dnx >= dn.x0 && dnx <= dn.x1 && dny >= 0 && dny <= dn.y1 && !taken(w, dnx, dny) && steady(w, dnx, dny)) { if (!canLeave(w, dnx, dny)) { break; } x = dnx; y = dny; }          // not in one that is shut
        }
      }
      if (M.td && i % size === 0 && rooms[sideOf[i]].length) {      // the first of each squad starts in a room of its side's tower
        var rm = rooms[sideOf[i]].shift(), rx = Math.round((rm.x0 + rm.x1) / 2);
        var ry = standAt(w, rx, rm.y0 + 2);
        if (ry >= 0 && ry <= rm.y1 && !taken(w, rx, ry)) { x = rx; y = ry; }
      }
      for (k = 0; k < 120 && y < 0; k++) {
        var tx = x + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 13, from = (M.id === 'racks' || M.id === 'tiers') && i % 2 ? Math.round(H * 0.58) : under && i % 2 && k < 40 ? Math.round(H * 0.42) : 30;
        if (tx <= 30 || tx >= W - 30) { continue; }
        if (M.td && (sideOf[i] ? tx < W / 2 + gw : tx > W / 2 - gw)) { continue; }
        if ((w.mask.towers || []).some(function (tw) { return Math.abs(tx - tw.x) < tw.hw + 14; })) { continue; }        // not on a tower's roof
        if (hits(w, tx, from) && !(under && from > 30)) { from = 30; }
        y = standAt(w, tx, from);
        if (y >= 0 && (taken(w, tx, y) || (k < 105 && !steady(w, tx, y)))) { y = -1; }
        if (y >= 0 && k < 105 && !canLeave(w, tx, y)) { spare = spare || [tx, y]; y = -1; }          // shut in a hole: somewhere else if there is anywhere
        if (y >= 0) { x = tx; }
      }
      if (spare && (y < 0 || !steady(w, x, y))) { x = spare[0]; y = spare[1]; }
      if (y < 0) { x = Math.round(W / 2); y = 60; }
      w.chars.push({ sq: sq, n: i % size, x: x, y: y, vx: 0, vy: 0, hp: G.HP, alive: true, ground: true, face: x < W / 2 ? 1 : -1, jumps: 0, blast: false, by: -1, acc: 0, wsel: 0, sick: 0, am: AM0.slice() });
    }
    w.cur.sq = Math.floor(rnd(w) * n);
    w.cur.ch = w.cur.sq * size;
    w.squads[w.cur.sq].ptr = 0;
    w.wind = Math.round(rnd(w) * 160 - 80);
    var caps = G.CAPS.indexOf(cfg.caps) >= 0 ? cfg.caps : 0;
    for (i = 0; i < caps; i++) { scatterCap(w); }
    var casks = G.CASKS.indexOf(cfg.casks) >= 0 ? cfg.casks : 0;
    for (i = 0, j = casks ? Math.min(MAX_CASKS, Math.max(2, Math.round(W / CASK_EVERY[casks]))) : 0; i < j; i++) { standCask(w); }
    lqInit(w);
    openTurn(w);
    crumble(w); w.fx = []; w.chars.forEach(function (c) { c.ck = null; });          // nobody starts inside a strand of rock
    return w;
  };
  // a bottle top dropped somewhere on the floor at the start of a match: on dry ground, clear of everyone
  function scatterCap(w) {
    for (var tries = 0; tries < 60; tries++) {
      var x = Math.round(50 + rnd(w) * (w.W - 100)), from = Math.round(30 + rnd(w) * w.H * 0.6), y, k, i, ok;
      if (hits(w, x, from)) { from = 30; }
      y = standAt(w, x, from);
      if (y < 0) { continue; }
      for (k = 0; k < 30 && !solid(w, x, y + k + 1); k++) { /* down to the floor */ }
      y += k;
      ok = y < w.haz - 24 && solid(w, x, y + 1);
      for (i = 0; ok && i < w.chars.length; i++) { if (Math.abs(w.chars[i].x - x) < 50 && Math.abs(w.chars[i].y - y) < 40) { ok = false; } }
      for (i = 0; ok && i < w.mines.length; i++) { if (Math.abs(w.mines[i].x - x) < 40 && Math.abs(w.mines[i].y - y) < 30) { ok = false; } }
      if (ok) { w.mines.push({ x: x, y: y, vx: 0, vy: 0, rest: true, arm: 0, fuse: 0, own: -1 }); return; }
    }
  }
  // a spirit cask stood on dry floor at the start of a match: clear of everyone, the bottle tops and the other casks
  function standCask(w) {
    for (var tries = 0; tries < 60; tries++) {
      var x = Math.round(60 + rnd(w) * (w.W - 120)), from = Math.round(30 + rnd(w) * w.H * 0.6), y, k, i, ok;
      if (hits(w, x, from)) { from = 30; }
      y = standAt(w, x, from);
      if (y < 0) { continue; }
      for (k = 0; k < 30 && !solid(w, x, y + k + 1); k++) { /* down to the floor */ }
      y += k;
      ok = y < w.haz - 40 && solid(w, x, y + 1) && solid(w, x - 5, y + 2) && solid(w, x + 5, y + 2) && !hits(w, x, y - CASK_H);
      for (i = 0; ok && i < w.chars.length; i++) { if (Math.abs(w.chars[i].x - x) < 70 && Math.abs(w.chars[i].y - y) < 60) { ok = false; } }
      for (i = 0; ok && i < w.mines.length; i++) { if (Math.abs(w.mines[i].x - x) < 40 && Math.abs(w.mines[i].y - y) < 30) { ok = false; } }
      for (i = 0; ok && i < w.casks.length; i++) { if (Math.abs(w.casks[i].x - x) < 110 && Math.abs(w.casks[i].y - y) < 80) { ok = false; } }
      if (ok) { w.casks.push({ x: x, y: y, vx: 0, vy: 0, rest: true, fuse: 0, own: -1 }); return; }
    }
  }
  // which cask, if any, has this point in it (pad: how much to the side it counts)
  function caskAt(w, x, y, pad) {
    for (var i = 0; i < (w.casks || []).length; i++) { var k = w.casks[i]; if (Math.abs(x - k.x) < CASK_W + pad && y > k.y - CASK_H - pad && y < k.y + pad) { return i; } }
    return -1;
  }
  function lightCask(w, k, own) { if (!k.fuse) { k.fuse = CASK_FUSE + Math.floor(rnd(w) * 12); k.own = own; fx(w, 'caskfizz', k.x, k.y); } }
  /* One tick of the casks: they fall if the floor goes, sink in the beer, catch from any flame
     touching them, and go off when their moment comes, which may set off the next one. */
  function stepCasks(w) {
    var i, j, k, f, go = [];
    for (i = w.casks.length - 1; i >= 0; i--) {
      k = w.casks[i];
      if (!moveCap(w, k)) { w.casks.splice(i, 1); continue; }
      if (k.y > w.haz) { fx(w, 'splash', k.x, w.haz); w.casks.splice(i, 1); continue; }
      for (j = 0; !k.fuse && j < w.fires.length; j++) { f = w.fires[j]; if (Math.abs(f.x - k.x) < CASK_W + fireR(f) && f.y > k.y - CASK_H - 6 && f.y < k.y + 8) { lightCask(w, k, f.own); } }
      if (k.fuse && --k.fuse <= 0) { go.push(k); }
    }
    go.forEach(function (c) { var at = w.casks.indexOf(c); if (at >= 0) { w.casks.splice(at, 1); caskBoom(w, c); } });
  }
  function caskBoom(w, k) {
    var j, x = k.x, y = k.y - CASK_H / 2;
    fx(w, 'cask', x, y);
    boom(w, x, y, CASK_R, CASK_DMG, k.own);
    for (j = 0; j < CASK_FLAMES; j++) {          // burning spirits thrown out either way, landing in a trail along the floor beyond the hole
      if (w.fires.length >= MAX_FIRES) { w.fires.shift(); }
      var side = j % 2 ? 1 : -1, out = Math.floor(j / 2);
      w.fires.push({ x: r2(x + side * 6), y: r2(y), n: squadsLeft(w) + 1, own: k.own, vx: r2(side * (45 + out * 35 + rnd(w) * 15)), vy: r2(-160 - rnd(w) * 80), rest: false });
    }
  }
  function taken(w, x, y) { for (var i = 0; i < w.chars.length; i++) { if ((w.chars[i].x - x) * (w.chars[i].x - x) + (w.chars[i].y - y) * (w.chars[i].y - y) < 20 * 20) { return true; } } return false; }

  /* Can the squad in hand use this weapon now? It has to be in the match, unlocked, and in stock. */
  function canUse(w, i) { return i >= 0 && i < G.WEAPONS.length && w.arms[i] >= 0 && w.age >= w.arms[i] * TPS && w.squads[w.cur.sq].ammo[i] !== 0; }
  G.canUse = canUse;
  // seconds of play until a weapon unlocks: 0 it is open, -1 it is not in this match
  G.unlockIn = function (w, i) { return w.arms[i] < 0 ? -1 : Math.max(0, Math.ceil((w.arms[i] * TPS - w.age) / TPS)); };
  /* What each snack remembers between its turns (c.am): its aim (elevation), the fuse it last
     set in seconds (0: none yet), its bounce, slant and magnet pole, and how much power its last
     shot had (-1: none yet). The facing and the weapon it holds are kept on the snack already. */
  var AM0 = [30, 0, 1, 1, 0, -1, 0];
  G.AM0 = AM0;
  function setOpts(w) {
    var wp = G.WEAPONS[w.wp], c = w.chars[w.cur.ch], m = c && c.am ? c.am : AM0, f = wp.fuses ? wp.fuses.indexOf(m[1]) : -1;
    w.fuseI = wp.fuses ? (f >= 0 ? f : wp.fuseDef) : 0; w.bounceI = m[2]; w.slantI = m[3]; w.poleI = m[4]; w.turnI = m[6] || 0;
    aimTo(w, w.elev);
  }
  // aim this high, or as near to it as the weapon in hand goes
  function aimTo(w, e) { var wp = G.WEAPONS[w.wp]; w.elev = clamp(e, wp.lo != null ? wp.lo : -90, wp.hi != null ? wp.hi : 90); }
  // the snack in hand takes note of how it is set up, ready for its next turn
  function remember(w, c) {
    if (!c || !c.am) { return; }
    var wp = G.WEAPONS[w.wp];
    c.am[0] = w.elev; c.am[2] = w.bounceI; c.am[3] = w.slantI; c.am[4] = w.poleI; c.am[6] = w.turnI;
    if (wp.fuses) { c.am[1] = wp.fuses[w.fuseI]; }
  }

  function openTurn(w) {
    var sq = w.squads[w.cur.sq];
    w.tick = 0; w.ph = 'aim'; w.timer = w.secs * TPS; w.retreat = 0; w.settle = 0;
    var mine = w.chars[w.cur.ch];
    w.held = { l: 0, r: 0, u: 0, d: 0 }; w.elev = mine && mine.am ? mine.am[0] : AM0[0]; w.charging = false; w.charge = 0; w.cdir = 1; w.shots = 0; w.riseTo = 0; w.fhold = 0;
    w.wp = mine && canUse(w, mine.wsel) ? mine.wsel : 0;      // each snack picks up the weapon it last had
    setOpts(w);
    w.proj = []; w.fx = []; w.hurtActive = false; w.koHold = 0; w.dhold = 0; w.pops = []; w.feats = []; w.cause = null; w.drops = []; w.hose = 0; w.steer = 0; w.roped = 0; w.brollied = 0; w.burst = 0; w.burstT = 0; w.gas = []; w.mark = null; w.quake = 0; w.upper = null;
    w.chars.forEach(function (c) { c.brolly = 0; c.bair = 0; c.vx = 0; c.vy = 0; c.blast = false; c.by = -1; c.acc = 0; c.jumps = 0; c.burnT = 0; c.slip = false; c.sn = 0; c.sx = c.x; c.sy = c.y; c.ox = c.x; c.oy = c.y; c.gassed = 0; c.lock = false; c.cause = null; c.rope = null; c.ground = c.alive && hitsC(w, c, c.x, c.y + 1); });
    (w.turrets || []).forEach(function (t) { t.vx = 0; t.vy = 0; t.rest = true; t.fired = 0; t.salvo = 0; t.gap = 0; t.tgt = -1; });
    w.graves.forEach(function (g) { g.vx = 0; g.vy = 0; g.rest = true; });
    w.fires.forEach(function (f) { f.vx = 0; f.vy = 0; f.rest = true; });
    w.mines.forEach(function (m) { m.vx = 0; m.vy = 0; m.rest = true; m.arm = 0; m.fuse = 0; m.a = 0; m.av = 0; m.roll = 0; m.onG = false; });
    w.casks.forEach(function (k) { k.vx = 0; k.vy = 0; k.rest = true; k.fuse = 0; k.own = -1; });
  }

  // ---------- one tick ----------
  function fx(w, k, a, b, c, d, e) { w.fx.push({ k: k, a: a, b: b, c: c, d: d, e: e }); }
  function me(w) { return w.chars[w.cur.ch]; }
  function teamOf(w, sq) { return w.squads[sq].team; }

  function hurt(w, c, amount, own) {
    if (!c.alive || amount <= 0) { return; }
    var took = Math.min(amount, c.hp);
    c.hp -= took;
    fx(w, 'hit', c.x, c.y, took, w.chars.indexOf(c), own);          // own: whose shot it was, -1 for a fall
    if (own >= 0 && teamOf(w, own) !== teamOf(w, c.sq)) { w.squads[own].dmg += took; }
    if (c === me(w)) { w.hurtActive = true; }
    if (c.hp <= 0) { knockOut(w, c, own, false, amount); }
  }
  /* A snack is out. On dry land it swells and goes off a moment later (stepPops), leaving its
     empty glass behind, which falls, gets blown about and sinks like anything else. What
     knocked it out is noted in w.feats, for the replays. amt: the hit that did it. */
  function knockOut(w, c, own, wet, amt) {
    var idx = w.chars.indexOf(c), why = w.cause || c.cause, t = amt >= 30 ? POP_FAST : POP_SLOW;
    c.alive = false; c.hp = 0; w.koHold = KO_HOLD;
    fx(w, 'ko', c.x, c.y, idx, wet ? 0 : t, own);
    if (!wet) { (w.pops = w.pops || []).push({ x: c.x, y: c.y, i: idx, own: own, t: t }); }
    (w.feats = w.feats || []).push({ i: idx, t: w.tick, own: own, wet: !!wet, flood: w.ph === 'flood', t0: why ? why.t0 : w.tick,
      dist: why ? Math.round(Math.sqrt((c.x - why.x0) * (c.x - why.x0) + (c.y - why.y0) * (c.y - why.y0))) : 0, bn: why ? why.bn : 0, turned: why ? why.turned : false, k: why ? why.k : -1 });
    if (own >= 0 && teamOf(w, own) !== teamOf(w, c.sq)) { w.squads[own].kos++; }
    if (c === me(w)) { w.hurtActive = true; }
  }
  function shove(w, c, vx, vy, own) {
    brollyDown(w, c);
    c.vx = vx; c.vy = vy; c.ground = false; c.blast = true; c.jumps = 2; c.by = own; c.lock = false; c.sn = 0; c.cause = w.cause;
    if (c === me(w)) { w.hurtActive = true; }
  }
  /* How much a bang hurts a snack: the weapon's full damage on a direct hit, falling away to
     nothing r + 8 from the snack's skin (measured from the skin, not the middle, so a cork that
     goes off against a snack does all it can). */
  function blastAt(x, y, r, dmg, c) {
    var dx = c.x - x, dy = c.y - y, d = Math.max(0, Math.sqrt(dx * dx + dy * dy) - R), reach = r + 8;
    return d >= reach ? 0 : Math.max(1, Math.round(dmg * (1 - d / reach)));
  }
  function boom(w, x, y, r, dmg, own) {
    var i, c;
    carve(w, x, y, r);
    w.craters.push(Math.round(x), Math.round(y), r);
    fx(w, 'boom', x, y, r);
    for (i = 0; i < w.chars.length; i++) {
      c = w.chars[i];
      if (!c.alive) { continue; }
      var dx = c.x - x, dy = c.y - y, d = Math.sqrt(dx * dx + dy * dy), reach = r + R + 8;
      if (d >= reach) { continue; }
      var f = 1 - d / reach, imp = 70 + (110 + dmg * 5) * f, ux = d < 1 ? 0 : dx / d, uy = d < 1 ? -1 : dy / d;
      shove(w, c, ux * imp, uy * imp - 90 * f, own);
      hurt(w, c, blastAt(x, y, r, dmg, c), own);
    }
    for (i = w.crates.length - 1; i >= 0; i--) {
      c = w.crates[i];
      if ((c.x - x) * (c.x - x) + (c.y - y) * (c.y - y) < (r + 8) * (r + 8)) { fx(w, 'smash', c.x, c.y); w.crates.splice(i, 1); }
    }
    for (i = 0; i < w.graves.length; i++) {
      c = w.graves[i];
      var gx = c.x - x, gy = c.y - y, gd = Math.sqrt(gx * gx + gy * gy), gr = r + 16;
      if (gd < gr) { var gf = 1 - gd / gr, gi = 90 + (120 + dmg * 4) * gf; c.vx = (gd < 1 ? 0 : gx / gd) * gi; c.vy = (gd < 1 ? -1 : gy / gd) * gi - 110 * gf; c.rest = false; }
    }
    for (i = 0; i < (w.turrets || []).length; i++) {     // a turret takes the knock, and goes off once it has had enough
      c = w.turrets[i];
      var tx = c.x - x, ty = c.y - 6 - y, td = Math.sqrt(tx * tx + ty * ty), tr = r + 14;
      if (td < tr && !c.dead) {
        var tf = 1 - td / tr, ti = 60 + (80 + dmg * 2) * tf;
        c.hp -= Math.max(1, Math.round(dmg * tf * 1.2));
        c.vx = (td < 1 ? 0 : tx / td) * ti; c.vy = (td < 1 ? -1 : ty / td) * ti - 90 * tf; c.rest = false;
        fx(w, 'clank', c.x, c.y);
        if (c.hp <= 0) { c.dead = true; }
      }
    }
    for (i = (w.mags || []).length - 1; i >= 0; i--) {   // a magnet is knocked loose by its second bang
      c = w.mags[i];
      if ((c.x - x) * (c.x - x) + (c.y - y) * (c.y - y) < (r + 14) * (r + 14)) {
        c.h++; fx(w, 'clank', c.x, c.y);
        if (c.h >= 2) { fx(w, 'magoff', c.x, c.y); w.mags.splice(i, 1); }
      }
    }
    for (i = 0; i < (w.casks || []).length; i++) {     // casks close by are knocked about and catch
      c = w.casks[i];
      var kx = c.x - x, ky = c.y - CASK_H / 2 - y, kd = Math.sqrt(kx * kx + ky * ky), kr = r + 16;
      if (kd < kr) { var kf = 1 - kd / kr, ki = 60 + (80 + dmg * 2) * kf; c.vx = r2((kd < 1 ? 0 : kx / kd) * ki); c.vy = r2((kd < 1 ? -1 : ky / kd) * ki - 100 * kf); c.rest = false; lightCask(w, c, own); }
    }
    for (i = 0; i < w.mines.length; i++) {             // bottle tops close by are blown about, and start to fizz
      c = w.mines[i];
      var mx = c.x - x, my = c.y - y, md = Math.sqrt(mx * mx + my * my), mr = r + 14;
      if (md < mr) {
        var mf = 1 - md / mr, mi = 80 + (100 + dmg * 3) * mf;
        c.vx = (md < 1 ? 0 : mx / md) * mi; c.vy = (md < 1 ? -1 : my / md) * mi - 120 * mf; c.rest = false;
        if (!c.fuse) { c.fuse = CAP_CHAIN + Math.floor(rnd(w) * CAP_CHAIN2); fx(w, 'cap', c.x, c.y); }
        c.av = r2((rnd(w) - 0.5) * 1400);
      }
    }
  }
  /* A shot of spirits has gone off: a flame jumps up out of the bang, then falls, carried by the
     draught, and burns where it lands. The oldest flame goes out if there are too many. */
  function light(w, x, y, own) {
    if (w.fires.length >= MAX_FIRES) { w.fires.shift(); }
    w.fires.push({ x: r2(x), y: r2(y), n: squadsLeft(w) + 1, own: own, vx: r2((rnd(w) - 0.5) * 40), vy: -90, rest: false });
    fx(w, 'ignite', x, y);
  }
  // a flame falling: slowly, pushed by the draught, sliding down walls. false once it has gone out.
  function moveFlame(w, f) {
    var k, ix = Math.round(f.x), iy = Math.round(f.y);
    if (f.rest) {
      if (solid(w, ix, iy + 1) || solid(w, ix, iy + 2)) { return f.y <= w.haz; }
      f.rest = false; f.vx = 0; f.vy = 0;
    }
    f.vy = Math.min(FLAME_FALL, f.vy + GRAV * 0.6 * DT);
    f.vx += w.wind * WIND_K * FLAME_DRIFT * DT;
    var dx = f.vx * DT, dy = f.vy * DT, n = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))) || 1;
    for (k = 0; k < n; k++) {
      var nx = f.x + dx / n, ny = f.y + dy / n;
      if (!solid(w, Math.round(nx), Math.round(ny))) { f.x = nx; f.y = ny; continue; }
      if (!solid(w, Math.round(f.x), Math.round(ny))) { f.y = ny; f.vx = 0; dx = 0; continue; }       // against a wall: down it
      if (!solid(w, Math.round(nx), Math.round(f.y))) { f.x = nx; f.vy = 0; dy = 0; continue; }       // on the floor or under a ledge: along it
      break;
    }
    if (f.vy >= 0 && solid(w, Math.round(f.x), Math.round(f.y) + 1)) { f.rest = true; f.vx = 0; f.vy = 0; f.y = Math.round(f.y); }
    return !(f.y > w.haz || f.y > w.H + 20 || f.x < -60 || f.x > w.W + 60);
  }
  function burn(w, c, f) {
    var took = Math.min(FIRE_DMG, c.hp), dir = c.x > f.x ? 1 : c.x < f.x ? -1 : -c.face;
    c.hp -= took; c.burnT = FIRE_GAP;
    fx(w, 'hit', c.x, c.y, took, w.chars.indexOf(c), f.own >= 0 ? f.own : -2);          // -2: a flame nobody owns
    fx(w, 'burn', c.x, c.y);
    if (f.own >= 0 && teamOf(w, f.own) !== teamOf(w, c.sq)) { w.squads[f.own].dmg += took; }
    c.vx = dir * 80; c.vy = -170; c.ground = false; c.jumps = 2; c.by = f.own;
    if (c.hp <= 0) { knockOut(w, c, f.own); }
  }
  // is there a flame at this spot (for a snack standing there)?
  function inFire(w, x, y, f) {
    var r = fireR(f), dy = y - f.y;
    return Math.abs(x - f.x) < r + R - 3 && dy > -(R + r * 1.4) && dy < R + 4;
  }
  function nearFire(w, x, y) { for (var i = 0; i < w.fires.length; i++) { if (inFire(w, x, y, w.fires[i])) { return true; } } return false; }
  /* What takes a crate that nobody has got to: a flame touching it, on the ground or on its way down,
     burns it up, and beer deep enough to cover it (a full hole, not a puddle) sinks it. */
  function crateLost(w, o) {
    for (var i = 0; i < w.fires.length; i++) {
      var f = w.fires[i], r = fireR(f), dy = o.y - f.y;
      if (Math.abs(o.x - f.x) < r + CRATE_H - 2 && dy > -(CRATE_H + r * 1.2) && dy < CRATE_H + 3) { return 'burnt'; }
    }
    for (i = -1; i <= 1; i++) {          // right across it, at the top and half way down, so a trickle running over it does not count
      if (lqAt(w, o.x + i * 6, o.y - CRATE_H + 2) < LQ_FULL / 2 || lqAt(w, o.x + i * 6, o.y) < LQ_FULL / 2) { return ''; }
    }
    return 'sunk';
  }
  // one tick of the flames: they drop if the ground goes from under them, go out in the beer, and burn
  function stepFires(w) {
    var i, j, f, c;
    for (j = 0; j < w.chars.length; j++) { if (w.chars[j].burnT > 0) { w.chars[j].burnT--; } }
    for (i = w.fires.length - 1; i >= 0; i--) {
      f = w.fires[i];
      if (!moveFlame(w, f)) { if (f.y > w.haz) { fx(w, 'hiss', f.x, w.haz); } w.fires.splice(i, 1); continue; }
      if (lqAt(w, f.x, f.y - 2) >= 2) { fx(w, 'hiss', f.x, f.y); w.fires.splice(i, 1); continue; }
      for (j = 0; j < w.chars.length; j++) {
        c = w.chars[j];
        if (c.alive && !(c.burnT > 0) && inFire(w, c.x, c.y, f)) { burn(w, c, f); f.burns = (f.burns || 0) + 1; }
      }
      if (f.burns >= FIRE_BURNS) { fx(w, 'hiss', f.x, f.y); w.fires.splice(i, 1); }          // burnt out
    }
  }
  // a bottle top: falls, bumps and comes to rest like a glass, but smaller. false once it is gone.
  function capFloor(w, x, y) { for (var k = -8; k <= 12; k++) { if (solid(w, Math.round(x), Math.round(y) + k)) { return y + k; } } return y + 99; }
  function capHard(w, x, y, skip) { return solid(w, Math.round(x), Math.round(y)) || bodyAt(w, x, y - 2, 3, skip) >= 0 || crateAt(w, x, y, 1) >= 0; }
  function moveCap(w, m, tumble) {
    var k, ix = Math.round(m.x), iy = Math.round(m.y);
    if (m.rest) {
      if (solid(w, ix, iy + 1) || solid(w, ix, iy + 2) || bodyAt(w, m.x, m.y - 1, 3, -1) >= 0 || crateAt(w, m.x, m.y + 1, 1) >= 0) {
        if (m.y > w.haz) { fx(w, 'splash', m.x, w.haz); return false; }
        return true;
      }
      m.rest = false; m.vx = 0; m.vy = 0;
    }
    if (tumble) {
      m.roll = (m.roll || 0) + 1;
      if (m.onG) { rollCap(w, m); return capIn(w, m); }
      m.a = r2((((m.a || 0) + (m.av || 0) * DT) % 360 + 360) % 360);
    }
    m.vy += GRAV * DT;
    var dx = m.vx * DT, dy = m.vy * DT, n = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))) || 1, skip = bodyAt(w, m.x, m.y - 2, 3, -1);
    for (k = 0; k < n; k++) {
      var nx = m.x + dx / n, ny = m.y + dy / n;
      if (!capHard(w, nx, ny, skip)) { m.x = nx; m.y = ny; continue; }
      if (!capHard(w, m.x, ny, skip)) {                    // a wall
        m.y = ny;
        if (tumble) { m.vx = r2(-m.vx * (0.3 + rnd(w) * 0.35)); m.vy = r2(m.vy - rnd(w) * 50); m.av = r2(-(m.av || 0) * 0.6); if (Math.abs(m.vx) > 80) { fx(w, 'clink', m.x, m.y); } break; }
        m.vx = -m.vx * 0.3; dx = -dx * 0.3; continue;
      }
      if (!tumble) {
        if (m.vy > 160) { m.vy = -m.vy * 0.3; m.vx *= 0.5; fx(w, 'clink', m.x, m.y); }
        else if (m.vy >= 0) { m.rest = true; m.vx = 0; m.vy = 0; m.y = Math.round(m.y); }
        else { m.vy = 0; }
        break;
      }
      if (m.vy < 0) { m.vy = 0; break; }                     // hit a roof
      if (m.roll >= CAP_ROLL) { m.rest = true; m.vx = 0; m.vy = 0; m.a = 0; m.av = 0; m.roll = 0; m.y = Math.round(m.y); }      // on the move long enough: it stops here
      else if (m.vy > CAP_BOUNCE) {                          // comes down hard: off it goes again, which way depends on how it lands
        var edge = Math.abs(sinDeg(m.a || 0)), hit = m.vy;
        m.vy = r2(-hit * (0.3 + edge * 0.35 + rnd(w) * 0.12));
        m.vx = r2(m.vx * (0.85 - edge * 0.3) + (rnd(w) - 0.5) * edge * hit * 0.9);
        m.av = r2((rnd(w) - 0.5) * 900 + m.vx * 2);
        if (hit > 160) { fx(w, 'clink', m.x, m.y); }
      } else { m.onG = true; m.vy = 0; m.vx = r2(m.vx * 0.9); }      // down: from here it rolls
      break;
    }
    return capIn(w, m);
  }
  function capIn(w, m) {
    if (m.y > w.haz) { fx(w, 'splash', m.x, w.haz); return false; }
    return m.y < w.H + 20 && m.x > -60 && m.x < w.W + 60;
  }
  /* A bottle top on the ground: it rolls down the slope it is on and over little bumps, follows the
     ground down, flies off an edge, rocks back off a wall, and stops on the flat once slow. */
  function rollCap(w, m) {
    var skip = bodyAt(w, m.x, m.y - 2, 3, -1), fl = capFloor(w, m.x - 5, m.y - 4), fr = capFloor(w, m.x + 5, m.y - 4), sl = (fr - fl) / 10, k, ty = null;
    if (Math.abs(sl) > 9) { sl = 0; }                          // nothing on one side: an edge, not a slope
    if (m.roll < CAP_ROLL && Math.abs(sl) > CAP_SLOPE) {
      var down = sl > 0 ? 1 : -1;
      m.vx = r2((m.vx + down * Math.min(Math.abs(sl), 1.2) * GRAV * 0.6 * DT) * (m.vx * down < 0 ? 0.95 : 0.99));         // slows faster rolling uphill
    } else { m.vx = r2(m.vx * 0.9); }
    if (m.roll >= CAP_ROLL || (Math.abs(sl) <= CAP_SLOPE && Math.abs(m.vx) < CAP_STOP)) {
      if (capHard(w, m.x, m.y + 1, skip) || capHard(w, m.x, m.y + 2, skip)) { m.rest = true; m.onG = false; m.vx = 0; m.vy = 0; m.a = 0; m.av = 0; m.roll = 0; m.y = Math.round(m.y); return; }
    }
    var tx = m.x + m.vx * DT;
    if (capHard(w, tx, m.y - 4, skip)) { m.vx = r2(-m.vx * (0.3 + rnd(w) * 0.35)); if (Math.abs(m.vx) > 60) { fx(w, 'clink', m.x, m.y); } return; }       // a wall: rocks back off it
    for (k = -4; k <= 8; k++) { if (!capHard(w, tx, m.y + k, skip) && capHard(w, tx, m.y + k + 1, skip)) { ty = m.y + k; break; } }
    m.x = tx;
    if (ty === null) { m.onG = false; m.vy = 0; return; }        // the ground falls away: off the edge
    m.y = ty;
    var was = Math.floor((m.a + 45) / 180);                     // rolling over and over: each time it comes up on its edge it may hop
    m.av = r2(m.vx * 4); m.a = r2(((m.a || 0) + m.av * DT + 360) % 360);
    if (Math.abs(m.vx) > 70 && Math.floor((m.a + 45) / 180) !== was && rnd(w) < 0.6) { m.onG = false; m.vy = r2(-(0.15 + rnd(w) * 0.35) * Math.abs(m.vx)); m.vx = r2(m.vx * (0.8 + rnd(w) * 0.35)); }
  }
  // a magnet's pull (push, if it is set to push) on something on the move: harder the closer it is
  function pullMag(w, p, k) {
    for (var i = 0; i < w.mags.length; i++) {
      var m = w.mags[i], dx = m.x - p.x, dy = m.y - p.y, d = Math.sqrt(dx * dx + dy * dy);
      if (d >= MAG_R || d < 6) { continue; }
      var f = MAG_PULL * (1 - d / MAG_R) * DT * k * (m.push ? -1 : 1);
      p.vx += dx / d * f; p.vy += dy / d * f;
    }
  }
  function stepCaps(w) {
    var i, j, m, c, wp = G.WEAPONS[CAP_W];
    for (i = w.mines.length - 1; i >= 0; i--) {
      m = w.mines[i];
      if (!m.rest && w.mags.length) { pullMag(w, m, 1); }
      if (!moveCap(w, m, true)) { w.mines.splice(i, 1); continue; }
      if (m.fuse > 0) {                                      // the fuse only burns once it has stopped
        if (m.rest && --m.fuse <= 0) { w.mines.splice(i, 1); boom(w, m.x, m.y - 3, wp.r, wp.dmg, m.own); }
        continue;
      }
      if (m.arm > 0) { m.arm--; continue; }
      var set = nearFire(w, m.x, m.y - 4);
      for (j = 0; j < w.chars.length && !set; j++) {
        c = w.chars[j];
        if (c.alive && (c.x - m.x) * (c.x - m.x) + (c.y - m.y + 4) * (c.y - m.y + 4) < CAP_NEAR * CAP_NEAR) { set = true; }
      }
      if (set) { m.fuse = rnd(w) < CAP_SNAP ? 1 : CAP_MIN + Math.floor(rnd(w) * (CAP_MAX - CAP_MIN)); fx(w, 'cap', m.x, m.y, m.fuse > 1 ? 1 : 0); }
    }
  }
  /* Tap turrets: they fall and settle like bottle tops. Once a turn each picks the first snack
     of the other side that has moved near it, in its sight, and gives it TU_SHOTS squirts. */
  function inSight(w, x0, y0, x1, y1) {
    var dx = x1 - x0, dy = y1 - y0, n = Math.ceil(Math.sqrt(dx * dx + dy * dy) / 3), k;
    for (k = 1; k < n; k++) { if (solid(w, Math.round(x0 + dx * k / n), Math.round(y0 + dy * k / n))) { return false; } }
    return true;
  }
  function stepTurrets(w) {
    var i, j, t, c;
    for (i = w.turrets.length - 1; i >= 0; i--) {
      t = w.turrets[i];
      if (t.dead) { w.turrets.splice(i, 1); fx(w, 'tapoff', t.x, t.y); boom(w, t.x, t.y - 6, TU_R, TU_BANG, t.own); continue; }
      if (!moveCap(w, t)) { w.turrets.splice(i, 1); continue; }
      if (!t.fired && t.rest && (w.ph === 'aim' || w.ph === 'retreat' || w.ph === 'settle')) {
        for (j = 0; j < w.chars.length; j++) {
          c = w.chars[j];
          if (!c.alive || t.own < 0 || teamOf(w, c.sq) === teamOf(w, t.own)) { continue; }
          var dx = c.x - t.x, dy = c.y - (t.y - 10), moved = (c.x - c.ox) * (c.x - c.ox) + (c.y - c.oy) * (c.y - c.oy) > 64;
          if (moved && dx * dx + dy * dy < TU_RANGE * TU_RANGE && inSight(w, t.x, t.y - 10, c.x, c.y)) {
            t.fired = 1; t.salvo = TU_SHOTS; t.gap = 8; t.tgt = j; t.face = dx < 0 ? -1 : 1;
            fx(w, 'tapspot', t.x, t.y, j);
            break;
          }
        }
      }
      if (t.salvo > 0 && --t.gap <= 0) {
        c = w.chars[t.tgt];
        t.salvo--; t.gap = TU_GAP;
        if (!c || !c.alive) { t.salvo = 0; continue; }
        var ax = t.x + t.face * 7, ay = t.y - 11, ex = c.x - ax, ey = c.y - ay, el = Math.sqrt(ex * ex + ey * ey) || 1, ux = ex / el, uy = ey / el, x = ax, y = ay, got = null, s;
        t.face = ex < 0 ? -1 : 1;
        for (s = 0; s < TU_RANGE + 40 && !got; s += 2) {
          x += ux * 2; y += uy * 2;
          if (solid(w, Math.round(x), Math.round(y))) { got = 'wall'; break; }
          var b = bodyAt(w, x, y, 1, -1);
          if (b >= 0) { got = w.chars[b]; }
        }
        fx(w, 'tap', ax, ay, x, y);
        if (got === 'wall') { carve(w, x, y, 5); w.craters.push(Math.round(x), Math.round(y), 5); }
        else if (got) { shove(w, got, ux * 150, uy * 150 - 70, t.own); hurt(w, got, TU_DMG, t.own); }
      }
    }
  }
  // a stink bomb's cloud: puffs that drift on the draught and rise a little, until they thin out
  function gasAt(w, x, y, own) {
    for (var i = 0; i < GAS_N; i++) {
      w.gas.push({ x: x + (rnd(w) - 0.5) * 22, y: y - 6 + (rnd(w) - 0.5) * 14, vx: (rnd(w) - 0.5) * 90, vy: -10 - rnd(w) * 45, t: GAS_T - Math.floor(rnd(w) * 40), own: own });
    }
    fx(w, 'gas', x, y);
  }
  function stepGas(w) {
    if (!w.gas.length) { return; }
    var i, j, g, c;
    for (i = w.gas.length - 1; i >= 0; i--) {
      g = w.gas[i];
      g.vx += (w.wind * 0.45 - g.vx) * 0.02; g.vy += (-12 - g.vy) * 0.03;
      var nx = g.x + g.vx * DT, ny = g.y + g.vy * DT;
      if (!solid(w, Math.round(nx), Math.round(g.y))) { g.x = nx; } else { g.vx = -g.vx * 0.4; }
      if (!solid(w, Math.round(g.x), Math.round(ny))) { g.y = ny; } else { g.vy = -g.vy * 0.4; }
      for (j = 0; j < w.chars.length; j++) {
        c = w.chars[j];
        if (c.alive && !c.gassed && (c.x - g.x) * (c.x - g.x) + (c.y - g.y) * (c.y - g.y) < GAS_R * GAS_R) {
          c.gassed = 1; c.sick = 1;
          fx(w, 'sick', c.x, c.y, j);
          hurt(w, c, GAS_DMG, g.own);
        }
      }
      if (--g.t <= 0 || g.y > w.haz) { w.gas.splice(i, 1); }
    }
  }
  // knocked-out snacks going off, once their moment comes
  function stepPops(w) {
    if (!w.pops || !w.pops.length) { return; }
    var due = [], i, p;
    for (i = 0; i < w.pops.length; i++) { if (--w.pops[i].t <= 0) { due.push(w.pops[i]); } }
    w.pops = w.pops.filter(function (q) { return q.t > 0; });
    for (i = 0; i < due.length; i++) {
      p = due[i];
      boom(w, p.x, p.y, POP_R, POP_DMG, p.own);
      fx(w, 'pop', p.x, p.y, p.i);
      w.graves.push({ x: p.x, y: p.y, vx: 0, vy: -110, ci: p.i, rest: false });
    }
  }
  function nearCap(w, x, y) {
    for (var i = 0; i < w.mines.length; i++) { var m = w.mines[i], dy = m.y - 4 - y; if ((m.x - x) * (m.x - x) + dy * dy < (CAP_NEAR + 10) * (CAP_NEAR + 10)) { return true; } }
    return false;
  }
  // an empty glass: a small thing that falls, bumps and comes to rest. false once it has sunk.
  function moveGrave(w, g) {
    var ix = Math.round(g.x), iy = Math.round(g.y), k;
    if (g.rest) { if (solid(w, ix, iy + 6) || solid(w, ix, iy + 7)) { return true; } g.rest = false; }
    g.vy += GRAV * DT;
    var dx = g.vx * DT, dy = g.vy * DT, n = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))) || 1;
    for (k = 0; k < n; k++) {
      var nx = g.x + dx / n, ny = g.y + dy / n, jx = Math.round(nx), jy = Math.round(ny);
      if (!solid(w, jx, jy + 6) && !solid(w, jx, jy - 4)) { g.x = nx; g.y = ny; continue; }
      if (!solid(w, Math.round(g.x), jy + 6) && !solid(w, Math.round(g.x), jy - 4)) { g.y = ny; g.vx = -g.vx * 0.3; dx = -dx * 0.3; continue; }
      if (g.vy > 150) { g.vy = -g.vy * 0.3; g.vx *= 0.5; fx(w, 'clink', g.x, g.y); }
      else if (g.vy >= 0) { g.rest = true; g.vx = 0; g.vy = 0; }
      else { g.vy = 0; }
      break;
    }
    if (g.y > w.haz) { fx(w, 'splash', g.x, w.haz); return false; }
    return g.x > -80 && g.x < w.W + 80;
  }

  function walk(w, c, dir) {
    var nx = c.x + dir, up, down, j = snackIn(w, c, nx, c.y);
    if (j < 0) { j = snackIn(w, c, nx, c.y - 3); }
    if (j >= 0) { return climbOver(w, c, j, dir); }          // another snack in the way: up and over it, or stop against it
    for (up = 0; up <= 3; up++) {
      if (hitsC(w, c, nx, c.y - up)) { continue; }
      if (up > 0 && !steady(w, nx, c.y - up, c)) { return false; }         // too steep to climb
      c.x = nx; c.y -= up; c.lock = false;
      for (down = 0; down < 4 && !hitsC(w, c, c.x, c.y + 1); down++) { c.y += 1; }
      if (!hitsC(w, c, c.x, c.y + 1)) { c.ground = false; c.vx = dir * 40; c.vy = 0; c.jumps = 1; }
      return true;
    }
    return false;
  }
  /* Walking into another snack: it goes up and over it, a hop that clears the other's head and
     comes down on the far side, never shoving it. The hop is worked out from where it will come
     down (somewhere to stand just past the other snack, up to OVER_UP higher or OVER_DOWN lower,
     never in the drink) and is checked for room all the way along. The two pass each other until
     it is clear (c.over). With nowhere to come down, or no room over, it stops against it as
     against a wall. */
  var OVER_UP = 22, OVER_DOWN = 90;
  function climbOver(w, c, j, dir) {
    var o = w.chars[j], was = c.over, far, ly = -1, k, dx, top, h, vy, ta, tf, vx, t, px, py;
    if (dir * (o.x - c.x) <= 0) { return false; }                 // only one it is walking towards
    c.over = j;
    for (dx = BODY + 4; dx <= BODY + 12 && ly < 0; dx += 4) {      // somewhere to come down, just past it
      far = Math.round(o.x + dir * dx);
      for (k = -OVER_UP; k <= OVER_DOWN && ly < 0; k++) {
        var y = Math.round(o.y) + k;
        if (y < w.haz - 30 && !hitsC(w, c, far, y) && hitsC(w, c, far, y + 1) && steady(w, far, y, c)) { ly = y; }
      }
    }
    if (ly < 0) { c.over = was; return false; }
    top = Math.min(o.y - BODY - 3, ly - 8, c.y - 10);              // the top of the hop: over its head, and over where it lands
    h = c.y - top; vy = -Math.sqrt(2 * GRAV * h); ta = -vy / GRAV; tf = Math.sqrt(2 * (ly - top) / GRAV);
    vx = clamp((far - c.x) / (ta + tf), 40, 170) * dir;
    for (t = 0.05; t < ta + tf - 0.06; t += 0.05) {                // room all the way along
      px = c.x + vx * t; py = c.y + vy * t + 0.5 * GRAV * t * t;
      if (hits(w, px, py) || snackIn(w, c, px, py) >= 0) { c.over = was; return false; }
    }
    c.ground = false; c.lock = false; c.vx = r2(vx); c.vy = r2(vy); c.jumps = 1;
    return true;
  }
  // done going over: once it has come down clear of the other snack, they are solid to each other again
  function overDone(w, c) {
    var o = w.chars[c.over];
    if (!o || !o.alive || (c.ground && (o.x - c.x) * (o.x - c.x) + (o.y - c.y) * (o.y - c.y) >= BODY2)) { c.over = -1; }
  }
  function rest(c) { c.ground = true; c.vx = 0; c.vy = 0; c.blast = false; c.slip = false; c.by = -1; }
  /* Coming down. A jump or a step lands dead. A snack that was knocked about bounces if it comes
     down hard, and otherwise keeps what speed it has along the ground and skids. */
  function land(w, c) {
    var v = c.vy, f = footing(w, c.x, c.y, c) || [0, -1], dot = c.vx * f[0] + v * f[1];
    c.lock = false;
    if (c.brolly && c.bair > 10) { brollyDown(w, c); if (!c.blast) { c.vx = 0; } }          // down softly after a float under a brolly: it folds and the snack stands (not after a settle of a pixel or two)
    c.bair = 0;
    if (v > FALL_SAFE) { hurt(w, c, Math.min(25, 1 + Math.floor((v - FALL_SAFE) / 14)), -1); }
    if (c.alive && c.blast && dot < -230) {
      c.vx = (c.vx - 1.32 * dot * f[0]) * 0.65; c.vy = v - 1.32 * dot * f[1];
      fx(w, 'thud', c.x, c.y);
      return;
    }
    c.ground = true; c.vy = 0; c.jumps = 0;
    if (c.alive && (c.blast || c.slip)) {
      c.vx = (c.vx - dot * f[0]) * 0.7;
      if (Math.abs(c.vx) >= 8) { if (c.blast && Math.abs(c.vx) > 60) { fx(w, 'skid', c.x, c.y); } return; }
    }
    rest(c);
  }
  /* Sliding along the ground: friction slows it, a slope pulls it downhill. It follows the ground
     like a walk, bumps off walls and flies off edges with the speed it has. */
  function skid(w, c) {
    var f = footing(w, c.x, c.y, c) || [0, -1], slow = SKID * -f[1] * DT, k, up, down;
    c.vx = c.vx * SKID_DRAG + GRAV * 0.9 * f[0] * DT;
    if (Math.abs(c.vx) <= slow) { rest(c); return; }
    c.vx -= c.vx > 0 ? slow : -slow;
    var d = c.vx * DT, n = Math.ceil(Math.abs(d)), s = d / n;
    for (k = 0; k < n; k++) {
      var nx = c.x + s, moved = false;
      for (up = 0; up <= 3 && !moved; up++) { if (!hitsC(w, c, nx, c.y - up)) { c.x = nx; c.y -= up; moved = true; } }
      if (!moved) { bump(w, c, nx, c.y); c.vx = -c.vx * 0.3; if (Math.abs(c.vx) < 20) { rest(c); } return; }
      for (down = 0; down < 4 && !hitsC(w, c, c.x, c.y + 1); down++) { c.y += 1; }
      if (!hitsC(w, c, c.x, c.y + 1)) { c.ground = false; c.vy = 0; return; }
    }
  }
  /* The footing will not hold: it slides off, away from the ground it leans on. A snack that keeps
     slipping without getting anywhere (wedged in a notch) is left where it is until something moves it. */
  function slip(w, c) {
    var f = footing(w, c.x, c.y, c) || [0, -1], push = f[0] < 0 ? -SLIP : SLIP, dir = push < 0 ? -1 : 1, k;
    for (k = 0; k <= 3 && hitsC(w, c, c.x + dir, c.y + k); k++) { /* is there anywhere to slide to? */ }
    if (Math.abs(c.x - c.sx) + Math.abs(c.y - c.sy) > 3) { c.sx = c.x; c.sy = c.y; c.sn = 0; }
    if (k > 3 || ++c.sn > 40) { c.lock = true; rest(c); return; }
    c.vx = push < 0 ? Math.min(c.vx, push) : Math.max(c.vx, push);
    c.vy = 0; c.ground = false; c.slip = true;
  }
  /* A snack knocked into another hard thuds off it. Snacks never push each other: the other one
     stays where it is. */
  function bump(w, c, x, y) {
    var j = snackIn(w, c, x, y);
    if (j < 0 || !c.blast || c.vx * c.vx + c.vy * c.vy < 120 * 120) { return; }
    var o = w.chars[j];
    fx(w, 'thud', (c.x + o.x) / 2, (c.y + o.y) / 2);
  }
  /* A Beer Line in use: ax, ay is where it hangs from now, the last place it bends round the ground
     or, if it doesn't, where it caught; len is the line from there to the snack. pts are the places
     before that, from where it caught on: [x, y, which way the line turns at the next one]. They all
     sit just off the ground. */
  function gap(ax, ay, bx, by) { return Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay)); }
  function holdsLine(w, x, y) {
    var ix = Math.round(x), iy = Math.round(y), i, j;
    for (j = -2; j <= 2; j++) { for (i = -2; i <= 2; i++) { if (solid(w, ix + i, iy + j)) { return true; } } }
    return false;
  }
  function unbend(r) {
    var p = r.pts.pop();
    r.len += gap(p[0], p[1], r.ax, r.ay); r.ax = p[0]; r.ay = p[1];
  }
  /* The ground it caught on blown away, the line is gone. The ground at a bend blown away, the line
     straightens out there and what it saves goes to the snack's end. */
  function lineHolds(w, c) {
    var r = c.rope, root = r.pts.length ? r.pts[0] : [r.ax, r.ay], i, p, a, b;
    if (!holdsLine(w, root[0], root[1])) { c.rope = null; fx(w, 'snap', root[0], root[1]); return false; }
    while (r.pts.length && !holdsLine(w, r.ax, r.ay)) { unbend(r); }
    for (i = r.pts.length - 1; i > 0; i--) {
      p = r.pts[i];
      if (holdsLine(w, p[0], p[1])) { continue; }
      a = r.pts[i - 1]; b = i + 1 < r.pts.length ? r.pts[i + 1] : [r.ax, r.ay];
      r.len += gap(a[0], a[1], p[0], p[1]) + gap(p[0], p[1], b[0], b[1]) - gap(a[0], a[1], b[0], b[1]);
      r.pts.splice(i, 1);
    }
    return true;
  }
  /* The snack has moved from ox, oy: take the line off any bend it has swung back past, then put a
     bend in wherever it now runs through the ground. The bend goes where the line is deepest in,
     moved back out the way the line came. */
  function bendLine(w, c, ox, oy) {
    var r = c.rope, k, p, dx, dy, d, s, j, x, y, turn, best, bx, by, bt, t, q;
    while (r.pts.length) {
      p = r.pts[r.pts.length - 1];
      if (((r.ax - p[0]) * (c.y - r.ay) - (r.ay - p[1]) * (c.x - r.ax)) * p[2] > 0) { break; }
      unbend(r);
    }
    turn = (ox - r.ax) * (c.y - r.ay) - (oy - r.ay) * (c.x - r.ax) < 0 ? -1 : 1;
    for (k = 0; k < 6 && r.pts.length < ROPE_BENDS; k++) {
      dx = c.x - r.ax; dy = c.y - r.ay; d = Math.sqrt(dx * dx + dy * dy); best = 0;
      for (s = 2; s < d - R; s++) {
        x = r.ax + dx * s / d; y = r.ay + dy * s / d;
        if (!solid(w, Math.round(x), Math.round(y))) { continue; }
        for (q = turn; ; q = -turn) {          // the way it came, or if there is no way out there, the other
          for (j = 1; j <= 8 && solid(w, Math.round(x + q * dy / d * j), Math.round(y - q * dx / d * j)); j++) { /* how deep in? */ }
          if (j <= 8 || q !== turn) { break; }
        }
        if (j <= 8 && j >= best) { best = j; bt = q; bx = x + q * dy / d * j; by = y - q * dx / d * j; }
      }
      if (!best) { return; }
      t = gap(r.ax, r.ay, bx, by);
      r.pts.push([r.ax, r.ay, bt]); r.len = Math.max(1, r.len - t); r.ax = bx; r.ay = by;
    }
  }
  // which way a snack is turned back at a place it cannot go: off another snack, or off the ground
  function offWhat(w, c, x, y) {
    var j = hits(w, x, y) ? -1 : snackIn(w, c, x, y), d;
    if (j < 0) { return footing(w, x, y) || [0, -1]; }
    d = gap(w.chars[j].x, w.chars[j].y, x, y);
    return d < 0.5 ? [0, -1] : [(x - w.chars[j].x) / d, (y - w.chars[j].y) / d];
  }
  /* Swinging on a Beer Line: gravity, the push of left and right, line taken in or let out, and
     never further from where it hangs than the line is long. It moves a pixel at a time, so
     neither the snack nor the line can jump through anything. Taking line in on the swing speeds
     it up and letting it out slows it down, as it would. */
  function swing(w, c) {
    var r = c.rope, held = c === me(w) && (w.ph === 'aim' || w.ph === 'retreat') ? w.held : null, cl = held ? held.u - held.d : 0, dir = held ? held.r - held.l : 0, k;
    if (!lineHolds(w, c)) { return; }
    if (dir && Math.abs(c.vx) < 60 && hitsC(w, c, c.x, c.y + 1)) {          // stood on the ground with a line on: it can still walk, as far as the line goes
      k = [c.x, c.y]; c.acc += WALK;
      if (c.acc >= 1) {
        c.acc -= 1;
        if (walk(w, c, dir)) {
          if (gap(c.x, c.y, r.ax, r.ay) > r.len) { c.x = k[0]; c.y = k[1]; } else { bendLine(w, c, k[0], k[1]); }
        }
        c.jumps = 2; c.ground = false;
      }
    }
    var ex = c.x - r.ax, ey = c.y - r.ay, d = Math.sqrt(ex * ex + ey * ey) || 1, taut = d >= r.len - 0.6, was = r.len, used = 0, sp, vr;
    if (cl > 0) { r.len = Math.max(Math.min(was, r.pts.length ? ROPE_NIP : ROPE_MIN), was - ROPE_PULL); }
    else if (cl < 0) {
      for (k = 0; k < r.pts.length; k++) { used += k + 1 < r.pts.length ? gap(r.pts[k][0], r.pts[k][1], r.pts[k + 1][0], r.pts[k + 1][1]) : gap(r.pts[k][0], r.pts[k][1], r.ax, r.ay); }
      r.len = Math.max(was, Math.min(was + ROPE_PULL, ROPE_MAX - used));
    }
    if (taut && r.len !== was) { sp = Math.sqrt(was / r.len); c.vx *= sp; c.vy *= sp; }
    if (dir) {
      c.face = dir;
      if (taut) { c.vx += dir * ROPE_SWING * DT * ey / d; c.vy -= dir * ROPE_SWING * DT * ex / d; } else { c.vx += dir * ROPE_SWING * 0.5 * DT; }
    }
    c.vy += GRAV * DT;
    vr = (c.vx * ex + c.vy * ey) / d;
    if (taut && vr > 0) { c.vx -= vr * ex / d; c.vy -= vr * ey / d; }                       // the line takes the pull outwards
    c.vx *= ROPE_DRAG; c.vy *= ROPE_DRAG;
    sp = Math.sqrt(c.vx * c.vx + c.vy * c.vy);
    if (sp > ROPE_TOP) { c.vx *= ROPE_TOP / sp; c.vy *= ROPE_TOP / sp; }
    var n = Math.ceil(Math.max(Math.abs(c.vx), Math.abs(c.vy)) * DT) || 1, bumps = 0, nx, ny, tight, nm, dot, ox, oy;
    for (k = 0; k < n; k++) {
      nx = c.x + c.vx * DT / n; ny = c.y + c.vy * DT / n; ex = nx - r.ax; ey = ny - r.ay; d = Math.sqrt(ex * ex + ey * ey) || 1;
      tight = d > r.len;
      if (tight) { nx = r.ax + ex / d * r.len; ny = r.ay + ey / d * r.len; }
      if (hitsC(w, c, nx, ny)) {
        if (++bumps > 4) { break; }
        nm = offWhat(w, c, nx, ny); dot = c.vx * nm[0] + c.vy * nm[1];
        if (dot < 0) {
          sp = dot < -90 ? 1 + ROPE_SPRING : 1; c.vx -= sp * dot * nm[0]; c.vy -= sp * dot * nm[1];
          if (dot < -200) { fx(w, 'thud', c.x, c.y); }
        } else if (!hitsC(w, c, c.x + nm[0], c.y + nm[1])) { c.x += nm[0]; c.y += nm[1]; }
        continue;
      }
      ox = c.x; oy = c.y; c.x = nx; c.y = ny;
      if (tight) {                       // the line turns it: it goes on round just as fast, unless the line has only now pulled it up short
        ex = (nx - r.ax) / r.len; ey = (ny - r.ay) / r.len; vr = c.vx * ex + c.vy * ey; sp = Math.sqrt(c.vx * c.vx + c.vy * c.vy);
        if (vr > 0) {
          c.vx -= vr * ex; c.vy -= vr * ey;
          if (vr < sp * 0.3) { d = Math.sqrt(c.vx * c.vx + c.vy * c.vy); c.vx *= sp / d; c.vy *= sp / d; }
        }
      }
      bendLine(w, c, ox, oy);
    }
    if (bumps) { r.len = Math.max(r.len, gap(c.x, c.y, r.ax, r.ay)); }       // up against something: no more line comes in
    c.ground = false;
  }
  function moveChar(w, c) {
    if (!c.alive) { return; }
    if (c.over >= 0) { overDone(w, c); }
    if (c.rope) { swing(w, c); return; }
    if (!c.ground && w.mags.length) { pullMag(w, c, 0.5); }
    if (c.ground) {
      if (!hitsC(w, c, c.x, c.y + 1)) { c.ground = false; c.vy = 0; c.lock = false; }     // the ground (or the snack under it) has gone: it falls, still going its way
      else if (!c.lock && !steady(w, c.x, c.y, c)) { slip(w, c); if (c.ground) { return; } }
      else { if (!c.lock) { c.sn = 0; } if (c.vx) { skid(w, c); } return; }
    }
    var k;
    if (hits(w, c.x, c.y)) {                 // wedged in: ease up and out, or sit tight
      for (k = 1; k <= 8; k++) { if (!hitsC(w, c, c.x, c.y - k)) { c.y -= k; break; } }
      if (k > 8) { c.ground = true; c.vx = 0; c.vy = 0; c.blast = false; return; }
    }
    c.vy += GRAV * DT;
    if (c.brolly) { brollyDrift(w, c); }
    var dx = c.vx * DT, dy = c.vy * DT, n = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))) || 1, sx = dx / n, sy = dy / n;
    for (k = 0; k < n; k++) {
      var nx = c.x + sx, ny = c.y + sy;
      if (!hitsC(w, c, nx, ny)) { c.x = nx; c.y = ny; continue; }
      bump(w, c, nx, ny);
      if (!hitsC(w, c, nx, c.y)) { c.x = nx; if (c.vy > 0) { land(w, c); } else { c.vy = 0; } break; }
      if (!hitsC(w, c, c.x, ny)) { c.y = ny; c.vx = -c.vx * 0.3; break; }
      if (c.vy > 0) { land(w, c); } else { c.vy = 0; c.vx = 0; }
      break;
    }
  }

  /* Under a brolly: coming down it slows to a gentle float, and it is carried along with the
     draught. The snack in hand can steer it with left and right, fully in a light draught (up to
     30), less as it gets up, and not at all by 100, the strongest there is. */
  function brollyDrift(w, c) {
    c.bair = (c.bair || 0) + 1;
    if (c.vy > BROLLY_FALL) { c.vy = Math.max(BROLLY_FALL, c.vy - GRAV * DT - (c.vy - BROLLY_FALL) * 0.15); }
    var steer = c === me(w) && (w.ph === 'aim' || w.ph === 'retreat') ? w.held.r - w.held.l : 0;
    var say = clamp((100 - Math.abs(w.wind)) / 70, 0, 1), want = w.wind * BROLLY_WIND + steer * BROLLY_STEER * say;
    c.vx += (want - c.vx) * BROLLY_EASE;
  }
  function brollyDown(w, c) { if (c.brolly) { c.brolly = 0; c.bair = 0; fx(w, 'brollyshut', c.x, c.y); } }

  // which way the cellar wall faces at a point, from the solid bits round it
  function wallNormal(w, ix, iy) {
    var sx = 0, sy = 0, x, y;
    for (y = -3; y <= 3; y++) { for (x = -3; x <= 3; x++) { if (solid(w, ix + x, iy + y)) { sx += x; sy += y; } } }
    var len = Math.sqrt(sx * sx + sy * sy);
    return len < 0.5 ? [0, -1] : [-sx / len, -sy / len];
  }
  /* One tick of something in the air. Shared by the real thing and by the computer's practice
     shots (dry), which change nothing. Returns '' while it flies, else 'boom', 'lost' or 'wet'. */
  function fly(w, p, wp, dry) {
    var k;
    p.age++;
    if (p.fuse > 0 && --p.fuse <= 0) { return 'boom'; }
    if (p.rest) {
      var by = bodyAt(w, p.x, p.y, LOB_R + 2, -1), inside = by >= 0 && bodyAt(w, p.x, p.y, LOB_R - 1, -1) >= 0;
      if (!inside && (p.prop ? by >= 0 || crateAt(w, p.x, p.y, LOB_R + 2) >= 0 : solid(w, Math.round(p.x), Math.round(p.y) + 3))) { return ''; }
      p.rest = false; p.prop = false;
    }
    p.vy += GRAV * DT;
    if (wp.wind) { p.vx += w.wind * WIND_K * DT; }
    if (w.mags && w.mags.length) { pullMag(w, p, 1); }
    if (wp.kind === 'shot') {            // a shot the draught turns round, for the replays
      if (p.vs == null) { p.vs = p.vx > 1 ? 1 : p.vx < -1 ? -1 : 0; } else if (p.vs && p.vx * p.vs < -30) { p.turned = true; }
    }
    var dx = p.vx * DT, dy = p.vy * DT, n = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 2) || 1, sx = dx / n, sy = dy / n;
    for (k = 0; k < n; k++) {
      var nx = p.x + sx, ny = p.y + sy, ix = Math.round(nx), iy = Math.round(ny);
      if (ny > w.haz) { p.x = nx; p.y = ny; return 'wet'; }
      if (p.ghost) {                     // from above the top of the cellar, or down through a cave's roof: nothing else
        var lim = w.mask.roofIn ? w.mask.roofIn[clamp(ix, 0, w.W - 1)] + 4 : 0;
        if (ny < 0 || (ny < lim && solid(w, ix, iy))) { p.x = nx; p.y = ny; continue; }
        p.ghost = 0;
      }
      if (nx < -150 || nx > w.W + 150 || ny < -2500) { return 'lost'; }
      var wall = solid(w, ix, iy), near = false, i, c;
      if (wp.kind !== 'lob' || wp.touch) {
        for (i = 0; i < w.chars.length && !near; i++) {
          c = w.chars[i];
          if (!c.alive || (i === p.from && p.age < 14)) { continue; }
          near = (c.x - nx) * (c.x - nx) + (c.y - ny) * (c.y - ny) < (R + 2) * (R + 2);
        }
      }
      if (wp.kind === 'lob') {
        if (near && p.age > 20) { p.x = nx; p.y = ny; return 'boom'; }
        if (!wp.touch) {
          var hb = bodyAt(w, nx, ny, LOB_R, p.age < 14 ? p.from : -1);
          if (hb >= 0) { offBody(w, p, wp, hb, nx, ny, dry); return ''; }
        }
        var hc = crateAt(w, nx, ny, LOB_R);
        if (hc >= 0 && crateAt(w, p.x, p.y, LOB_R - 1) !== hc) { offBox(w, p, wp, hc, nx, ny, dry); return ''; }
        if (wall) {
          var nm = wallNormal(w, ix, iy), dot = p.vx * nm[0] + p.vy * nm[1], e = p.e != null ? p.e : wp.e;
          if (dot < 0) {
            p.vx = (p.vx - (1 + e) * dot * nm[0]) * wp.fr; p.vy = (p.vy - (1 + e) * dot * nm[1]) * wp.fr;
            if (dot < -90) { p.bn = (p.bn || 0) + 1; if (!dry) { fx(w, 'bounce', p.x, p.y); } }
          }
          if (p.vx * p.vx + p.vy * p.vy < 900 && nm[1] < -0.9) { p.rest = true; p.vx = 0; p.vy = 0; return ''; }
          // along the surface: what is left of this tick's movement, riding up over small bumps
          var left = (n - k) / n, along = dx * nm[1] - dy * nm[0], tx = p.x + nm[1] * along * left, ty = p.y - nm[0] * along * left, up;
          for (up = 0; up <= 2; up++) { if (!solid(w, Math.round(tx), Math.round(ty) - up)) { p.x = tx; p.y = ty - up; break; } }
          return '';
        }
      } else if (wall || near || crateAt(w, nx, ny, 1) >= 0) { p.x = nx; p.y = ny; return 'boom'; }
      p.x = nx; p.y = ny;
    }
    return '';
  }
  /* A thrown thing meets a snack: it bounces off as off a ball, and if it is slow it comes to rest
     against it (on a slope, held there by the snack). One that lands on a head rolls off. */
  function offBody(w, p, wp, i, nx, ny, dry) {
    var c = w.chars[i], dx = nx - c.x, dy = ny - c.y, d = Math.sqrt(dx * dx + dy * dy);
    var ux = d < 0.5 ? 0 : dx / d, uy = d < 0.5 ? -1 : dy / d, dot = p.vx * ux + p.vy * uy, e = p.e != null ? p.e : wp.e;
    if (dot < 0) {
      p.vx = (p.vx - (1 + e) * dot * ux) * wp.fr; p.vy = (p.vy - (1 + e) * dot * uy) * wp.fr;
      if (dot < -90) { p.bn = (p.bn || 0) + 1; if (!dry) { fx(w, 'bounce', p.x, p.y); } }
    }
    var ox = c.x + ux * (R + LOB_R), oy = c.y + uy * (R + LOB_R);
    if (!solid(w, Math.round(ox), Math.round(oy))) { p.x = ox; p.y = oy; }
    if (p.vx * p.vx + p.vy * p.vy < 900) {
      if (uy < -0.6) { p.vx = (ux < 0 ? -1 : 1) * 45; }          // sat on top of a snack: it rolls off
      else if (solid(w, Math.round(p.x), Math.round(p.y) + 3) || solid(w, Math.round(p.x), Math.round(p.y) + 4)) { p.rest = true; p.prop = true; p.vx = 0; p.vy = 0; }
    }
  }
  /* A thrown thing meets a crate: it bounces off the side it hit, and if it is slow it stops
     there, sat on top or leant against the side. */
  function offBox(w, p, wp, i, nx, ny, dry) {
    var o = w.crates[i], h = CRATE_H + LOB_R, dx = nx - o.x, dy = ny - o.y, ux = 0, uy = 0;
    if (Math.abs(dx) > Math.abs(dy)) { ux = dx < 0 ? -1 : 1; } else { uy = dy < 0 ? -1 : 1; }
    var dot = p.vx * ux + p.vy * uy, e = p.e != null ? p.e : wp.e;
    if (dot < 0) {
      p.vx = (p.vx - (1 + e) * dot * ux) * wp.fr; p.vy = (p.vy - (1 + e) * dot * uy) * wp.fr;
      if (dot < -90) { p.bn = (p.bn || 0) + 1; if (!dry) { fx(w, 'bounce', p.x, p.y); } }
    }
    var ox = ux ? o.x + ux * h : nx, oy = uy ? o.y + uy * h : ny;
    if (!solid(w, Math.round(ox), Math.round(oy))) { p.x = ox; p.y = oy; }
    if (p.vx * p.vx + p.vy * p.vy < 900 && (uy < 0 || solid(w, Math.round(p.x), Math.round(p.y) + 3) || solid(w, Math.round(p.x), Math.round(p.y) + 4))) { p.rest = true; p.prop = true; p.vx = 0; p.vy = 0; }
  }
  // something small like a pork pie (PIE_R across) in the ground here
  function pieHits(w, x, y) {
    var ix = Math.round(x), iy = Math.round(y);
    return solid(w, ix, iy + PIE_R) || solid(w, ix - PIE_R, iy) || solid(w, ix + PIE_R, iy) || solid(w, ix, iy - PIE_R) || solid(w, ix - 4, iy + 4) || solid(w, ix + 4, iy + 4);
  }
  /* The Runaway Pork Pie: it trots along the ground the way it was facing, hopping now and then
     and turning back at a wall, until fire sends it up in the air. Up there it flies on, steered
     with left and right, until it hits something, fire is pressed again, or its time is up. */
  function stepPie(w, p) {
    var wp = G.WEAPONS[p.k], k, nx, ny, hit = false, skip = p.age < 20 ? p.from : -1;
    p.age++; p.t++;
    if (p.mode === 0) {
      if (!p.air) {
        if (!pieHits(w, p.x, p.y + 1)) { p.air = 1; p.vx = p.dir * 60; p.vy = 0; }
        else if (p.t % PIE_HOP === 0) { p.air = 1; p.vy = -230; p.vx = p.dir * 95; fx(w, 'piehop', p.x, p.y); }
        else {
          p.acc += PIE_WALK;
          while (p.acc >= 1) {
            p.acc -= 1; nx = p.x + p.dir;
            var up, moved = false, down;
            for (up = 0; up <= 6 && !moved; up++) { if (!pieHits(w, nx, p.y - up)) { p.x = nx; p.y -= up; moved = true; } }
            if (!moved) { p.dir = -p.dir; break; }
            for (down = 0; down < 6 && !pieHits(w, p.x, p.y + 1); down++) { p.y += 1; }
            if (!pieHits(w, p.x, p.y + 1)) { p.air = 1; p.vx = p.dir * 60; p.vy = 0; break; }
          }
        }
      }
      if (p.air) {
        p.vy += GRAV * DT;
        var n = Math.ceil(Math.max(Math.abs(p.vx), Math.abs(p.vy)) * DT / 2) || 1;
        for (k = 0; k < n; k++) {
          nx = p.x + p.vx * DT / n; ny = p.y + p.vy * DT / n;
          if (!pieHits(w, nx, ny)) { p.x = nx; p.y = ny; continue; }
          if (p.vy > 0 && !pieHits(w, nx, p.y)) { p.x = nx; }
          if (p.vy > 0) { p.air = 0; p.vy = 0; p.vx = 0; } else if (!pieHits(w, p.x, ny)) { p.y = ny; p.vx = 0; p.dir = -p.dir; } else { p.vy = 0; }
          break;
        }
      }
      if (bodyAt(w, p.x, p.y, PIE_R, skip) >= 0) { hit = true; }
    } else {
      var held = w.held, turn = held.r - held.l;
      if (turn) { p.ang += turn * PIE_TURN; }
      p.vx = cosDeg(p.ang) * PIE_V; p.vy = sinDeg(p.ang) * PIE_V;
      for (k = 0; k < 3 && !hit; k++) {
        nx = p.x + p.vx * DT / 3; ny = p.y + p.vy * DT / 3;
        if (solid(w, Math.round(nx), Math.round(ny)) || bodyAt(w, nx, ny, PIE_R, skip) >= 0 || crateAt(w, nx, ny, 3) >= 0) { hit = true; }
        p.x = nx; p.y = ny;
      }
    }
    if (p.y > w.haz) { fx(w, 'splash', p.x, w.haz); w.steer = 0; afterShot(w); return false; }
    if (p.x < -150 || p.x > w.W + 150 || p.y < -1500) { w.steer = 0; afterShot(w); return false; }
    if (hit || p.go || p.t > PIE_T) {
      w.cause = { x0: p.x0, y0: p.y0, t0: p.t0, bn: 0, turned: false, k: p.k };
      boom(w, p.x, p.y, wp.r, wp.dmg, p.own);
      w.cause = null; w.steer = 0; afterShot(w);
      return false;
    }
    return true;
  }
  /* The Vindaloo Blast: a ball going dead straight at BALL_V for BALL_T ticks, no pull of the ground
     and no draught on it. It stops at the first snack, wall or cask it meets, or goes out in beer.
     Bottle tops it passes start fizzing. */
  var BALL_V = 330, BALL_T = 28, BALL_R = 7, BALL_SHOVE = 480, BALL_UP = 190;
  G.BALL = { v: BALL_V, t: BALL_T, r: BALL_R, reach: Math.round(BALL_V * BALL_T / TPS) + R + 5 };
  function stepBall(w, p) {
    var wp = G.WEAPONS[p.k], n = Math.ceil(BALL_V * DT / 2), k, i, o, m;
    for (k = 0; k < n; k++) {
      p.x += p.vx * DT / n; p.y += p.vy * DT / n;
      if (p.y > w.haz || lqAt(w, p.x, p.y) >= LQ_FULL / 2) { fx(w, 'hiss', p.x, Math.min(p.y, w.haz)); return false; }
      for (i = 0; i < w.mines.length; i++) {
        m = w.mines[i];
        if (!m.fuse && gap(m.x, m.y - 4, p.x, p.y) < BALL_R + 7) { m.arm = 0; m.fuse = CAP_MIN + Math.floor(rnd(w) * (CAP_FUSE - CAP_MIN)); fx(w, 'cap', m.x, m.y, 1); }
      }
      if ((i = caskAt(w, p.x, p.y, 4)) >= 0) { lightCask(w, w.casks[i], p.own); fx(w, 'ballhit', p.x, p.y, 0); return false; }
      if ((i = bodyAt(w, p.x, p.y, BALL_R, p.from)) >= 0) {
        o = w.chars[i];
        w.cause = { t0: p.t0, x0: p.x0, y0: p.y0, bn: 0, turned: false, k: p.k };
        shove(w, o, r2(p.vx / BALL_V * BALL_SHOVE), r2(p.vy / BALL_V * BALL_SHOVE * 0.5 - BALL_UP), p.own); hurt(w, o, wp.dmg, p.own);
        w.cause = null;
        fx(w, 'ballhit', p.x, p.y, 1);
        return false;
      }
      if (solid(w, Math.round(p.x), Math.round(p.y))) {
        carve(w, p.x, p.y, 6); w.craters.push(Math.round(p.x), Math.round(p.y), 6);
        fx(w, 'ballhit', p.x, p.y, 0);
        return false;
      }
    }
    p.age++;
    if (p.age >= BALL_T || p.x < -40 || p.x > w.W + 40) { fx(w, 'ballout', p.x, p.y); return false; }
    return true;
  }
  /* The Angry Wasp: for HOME_WAIT ticks it flies like any shot, then it picks its snack (the one
     nearest the spot clicked, or with no spot the nearest of the other side) and turns towards it
     HOME_TURN degrees a tick at most, settling to HOME_V, the draught still on it. After
     HOME_LIFE ticks of chasing it tires and falls like a shot. With ground HOME_LOOK ahead of it,
     and its snack further off than that, it looks a little to each side, then further (the side
     its snack is on first), and turns twice as hard towards the first way that is clear: over a
     wall, or round the end of a ledge its snack is tucked under, if it sees it in time. Now and then (JINK a tick) it darts off to one
     side by JINK_DEG, as wasps do, and has to come round again: close in, that can make it miss.
     The darts come from the match seed, the turn and the tick of its flight, never the match's
     own random numbers, so the computer's practice flights change nothing. Angles are never
     worked out: the heading is turned by fixed steps, so it comes out the same on every PC. */
  var HOME_WAIT = 30, HOME_LIFE = 5 * TPS, HOME_V = 360, HOME_TURN = 3, HOME_PICK = 90, HOME_LOOK = 56, HOME_C = cosDeg(HOME_TURN), HOME_S = sinDeg(HOME_TURN);
  var JINK = 0.05, JINK_DEG = 20, JINK_C = cosDeg(JINK_DEG), JINK_S = sinDeg(JINK_DEG);
  var PEEK = [8, 20, 40, 70].map(function (d) { return [cosDeg(d), sinDeg(d)]; });
  function aheadSolid(w, p, ux, uy) { return solid(w, Math.round(p.x + ux * HOME_LOOK), Math.round(p.y + uy * HOME_LOOK)) || solid(w, Math.round(p.x + ux * HOME_LOOK * 0.5), Math.round(p.y + uy * HOME_LOOK * 0.5)); }
  G.HOME_WAIT = HOME_WAIT;
  function lockOn(w, p) {
    var best = -1, bd = 0, i, o, d, mine = teamOf(w, p.own);
    for (i = 0; i < w.chars.length; i++) {
      o = w.chars[i];
      if (!o.alive) { continue; }
      if (p.mx != null) { d = (o.x - p.mx) * (o.x - p.mx) + (o.y - p.my) * (o.y - p.my); if (d > HOME_PICK * HOME_PICK) { continue; } }
      else { if (teamOf(w, o.sq) === mine) { continue; } d = (o.x - p.x) * (o.x - p.x) + (o.y - p.y) * (o.y - p.y); }
      if (best < 0 || d < bd) { best = i; bd = d; }
    }
    p.ti = best;
  }
  function steer(w, p, dry) {
    if (p.age === HOME_WAIT) { lockOn(w, p); if (!dry) { fx(w, 'lock', p.x, p.y, p.ti, p.mx != null ? 1 : 0); } }
    if (p.age < HOME_WAIT || p.age >= HOME_WAIT + HOME_LIFE) { return; }
    var t = p.ti >= 0 && w.chars[p.ti].alive ? w.chars[p.ti] : p.mx != null ? { x: p.mx, y: p.my } : null;
    if (!t) { return; }
    var dx = t.x - p.x, dy = t.y - 2 - p.y, dl = Math.sqrt(dx * dx + dy * dy), sp = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
    if (dl < 1 || sp < 1) { return; }
    var ux = p.vx / sp, uy = p.vy / sp, ex = dx / dl, ey = dy / dl, nx, ny, sn;
    if (dl > HOME_LOOK + 10 && aheadSolid(w, p, ux, uy)) {          // ground ahead: turn hard towards the nearest clear way
      var pref = ux * ey - uy * ex >= 0 ? 1 : -1, side = 0, k, sd;
      for (k = 0; k < PEEK.length && !side; k++) {
        for (sd = pref; sd === pref || sd === -pref; sd = sd === pref ? -pref : 2) {
          if (!aheadSolid(w, p, ux * PEEK[k][0] - uy * PEEK[k][1] * sd, ux * PEEK[k][1] * sd + uy * PEEK[k][0])) { side = sd; break; }
        }
      }
      sn = (side || (ux >= 0 ? -1 : 1)) * HOME_S;          // boxed in: pull up
      nx = ux * HOME_C - uy * sn; ny = ux * sn + uy * HOME_C;
      ux = nx; uy = ny; nx = ux * HOME_C - uy * sn; ny = ux * sn + uy * HOME_C;
    } else if (ux * ex + uy * ey >= HOME_C) { nx = ex; ny = ey; }
    else { sn = ux * ey - uy * ex >= 0 ? HOME_S : -HOME_S; nx = ux * HOME_C - uy * sn; ny = ux * sn + uy * HOME_C; }
    var dart = hash((w.seed ^ Math.imul(w.t + 1, 7919) ^ Math.imul((p.t0 || 0) + 1, 104729)) >>> 0, p.age);
    if (dart < JINK) {
      sn = dart < JINK / 2 ? JINK_S : -JINK_S;
      ux = nx; uy = ny; nx = ux * JINK_C - uy * sn; ny = ux * sn + uy * JINK_C;
    }
    sp += (HOME_V - sp) * 0.08;
    p.vx = nx * sp; p.vy = ny * sp - GRAV * DT;          // fly() puts the pull of the ground back on
  }
  /* The Jukebox Rumble: QUAKE_T ticks of shaking. At the start every snack of the other side
     loses the weapon's damage; every QUAKE_EVERY ticks every snack standing is bounced off its
     feet, a short hop towards the lower side of where it stands QUAKE_DOWN of the time (either
     way the rest). A snack near an edge is likely to go over; one well in from it stays.
     Bottle tops and empty glasses are bounced too. */
  var QUAKE_T = 150, QUAKE_EVERY = 25, QUAKE_DOWN = 0.6;
  G.QUAKE_T = QUAKE_T;
  function lowSide(w, x, y) {
    function floor(fx0) { var yy, ix = Math.round(fx0); for (yy = Math.round(y) - 20; yy < Math.round(y) + 120; yy++) { if (solid(w, ix, yy)) { return yy; } } return y + 200; }
    var a = floor(x - 16), b = floor(x + 16);
    return Math.abs(a - b) < 4 ? 0 : a > b ? -1 : 1;
  }
  function stepQuake(w) {
    var n = QUAKE_T - w.quake, i, c, d, mine = teamOf(w, w.cur.sq), wp = G.WEAPONS[G.RUMBLE_W];
    w.quake--;
    if (n === 0) {
      for (i = 0; i < w.chars.length; i++) {
        c = w.chars[i];
        if (!c.alive || teamOf(w, c.sq) === mine) { continue; }
        w.cause = { x0: c.x, y0: c.y, t0: w.tick, bn: 0, turned: false, k: G.RUMBLE_W };
        hurt(w, c, wp.dmg, w.cur.sq);
        w.cause = null;
      }
    }
    if (n % QUAKE_EVERY !== 0) { return; }
    fx(w, 'rumble', 0, 0, n);
    for (i = 0; i < w.chars.length; i++) {
      c = w.chars[i];
      if (!c.alive || !c.ground || c.rope) { continue; }
      d = lowSide(w, c.x, c.y);
      if (!d || rnd(w) >= QUAKE_DOWN) { d = rnd(w) < 0.5 ? -1 : 1; }
      if (!c.cause || c.cause.k !== G.RUMBLE_W) { c.cause = { x0: c.x, y0: c.y, t0: w.tick, bn: 0, turned: false, k: G.RUMBLE_W }; }
      c.ground = false; c.vx = r2(d * (30 + rnd(w) * 30)); c.vy = r2(-(80 + rnd(w) * 40)); c.jumps = 2; c.lock = false; c.sn = 0; c.by = w.cur.sq;
    }
    for (i = 0; i < w.mines.length; i++) { if (w.mines[i].rest) { w.mines[i].rest = false; w.mines[i].vy = -90; w.mines[i].vx = rnd(w) < 0.5 ? -30 : 30; w.mines[i].av = r2((rnd(w) - 0.5) * 900); } }
    for (i = 0; i < w.graves.length; i++) { if (w.graves[i].rest) { w.graves[i].rest = false; w.graves[i].vy = -80; w.graves[i].vx = rnd(w) < 0.5 ? -30 : 30; } }
  }
  function stepProj(w, p) {
    if (p.pie) { return stepPie(w, p); }
    if (p.ball) { return stepBall(w, p); }
    var wp = p.bit ? BIT : G.WEAPONS[p.k], end, i;
    if (p.delay > 0) { p.delay--; return true; }
    if (!p.bit && wp.kind === 'homing') { steer(w, p, false); }
    if (wp.ring && p.fuse === wp.ring) { fx(w, 'ring', p.x, p.y); }
    end = fly(w, p, p.bit ? BIT_FLY : wp, false);
    if (p.beer > 0 && !p.bit && wp.kind === 'strike' && p.age > 26 && w.tick % 2 === 0) {     // a pint slops over the rim on the way down, more in a draught
      var slop = Math.min(p.beer, 2 + Math.floor(Math.abs(w.wind) / 40));
      p.beer -= slop;
      spray(w, p.x + (rnd(w) - 0.5) * 6, p.y - 6, p.vx * 0.5 + (rnd(w) - 0.5) * 40, p.vy * 0.45 - 40 - rnd(w) * 40, slop, p.own);
    }
    if (wp.splat && !end && p.age > 6 && (p.rest || solid(w, Math.round(p.x), Math.round(p.y) + 4) || bodyAt(w, p.x, p.y, LOB_R + 1, p.age < 14 ? p.from : -1) >= 0)) { end = 'boom'; }
    if (!end) { return true; }
    if (end === 'wet') { fx(w, 'splash', p.x, w.haz); return false; }
    if (!p.bit && wp.smash && end === 'boom' && (p.sm || 0) < wp.smash - 1) {        // a wheelie bin: a bang each time it lands, and on down through the hole
      p.sm = (p.sm || 0) + 1;
      w.cause = { x0: p.x0 != null ? p.x0 : p.x, y0: p.y0 != null ? p.y0 : p.y, t0: p.t0 != null ? p.t0 : w.tick, bn: 0, turned: false, k: p.k };
      boom(w, p.x, p.y, wp.r, wp.dmg, p.own);
      w.cause = null;
      p.vy = -110; p.vx *= 0.3; p.ghost = 0;
      return true;
    }
    if (end === 'lost') { return false; }
    if (!p.bit && (wp.splat || p.beer > 0)) { slosh(w, p.x, p.y, wp.splat ? wp.beer : p.beer, p.own, wp.splat ? 300 : 150); p.beer = 0; }
    w.cause = { x0: p.x0 != null ? p.x0 : p.x, y0: p.y0 != null ? p.y0 : p.y, t0: p.t0 != null ? p.t0 : w.tick, bn: p.bn || 0, turned: !!p.turned, k: p.k };
    boom(w, p.x, p.y, wp.r, wp.dmg, p.own);
    w.cause = null;
    if (!p.bit && wp.fire) { light(w, p.x, p.y, p.own); }
    if (!p.bit && wp.gas) { gasAt(w, p.x, p.y, p.own); }
    if (!p.bit && wp.cluster) {
      for (i = 0; i < wp.cluster; i++) {
        w.proj.push({ k: p.k, bit: true, x: p.x, y: p.y - 4, vx: (i - (wp.cluster - 1) / 2) * 60 + (rnd(w) - 0.5) * 30, vy: -170 - rnd(w) * 80, fuse: 0, age: 20, own: p.own, from: -1, rest: false, x0: p.x0, y0: p.y0, t0: p.t0, bn: p.bn || 0 });
      }
    }
    return false;
  }

  function aimDir(w, c) { return [cosDeg(w.elev) * c.face, -sinDeg(w.elev)]; }
  function spend(w) {
    var sq = w.squads[w.cur.sq];
    if (sq.ammo[w.wp] > 0) { sq.ammo[w.wp]--; }
  }
  function afterShot(w) { w.charging = false; w.charge = 0; w.ph = 'retreat'; w.retreat = G.RETREAT; }
  function endControl(w) {
    var c = me(w);
    if (c && c.rope) { c.rope = null; c.jumps = 2; }
    w.charging = false; w.charge = 0; if (w.ph === 'aim' || w.ph === 'retreat') { w.ph = 'settle'; w.settle = 0; }
  }
  // cast a Beer Line the way the snack in hand is aiming: false if there is nothing in reach to catch on
  function castRope(w, c) {
    var d = aimDir(w, c), x = c.x, y = c.y, s, k;
    for (s = 0; s < ROPE_REACH; s += 2) {
      x += d[0] * 2; y += d[1] * 2;
      if (x < 0 || x >= w.W || y < 0) { break; }
      if (solid(w, Math.round(x), Math.round(y))) {
        if (s < R) { break; }
        for (k = 0; k < 6 && solid(w, Math.round(x), Math.round(y)); k++) { x -= d[0] * 0.5; y -= d[1] * 0.5; }          // it hangs from just off the ground
        c.rope = { ax: r2(x), ay: r2(y), len: clamp(gap(c.x, c.y, x, y) + 1, ROPE_MIN, ROPE_MAX), pts: [] }; brollyDown(w, c);
        c.ground = false; c.jumps = 2; c.blast = false; c.lock = false; c.slip = false; c.by = -1;
        fx(w, 'rope', c.x, c.y, x, y);
        return true;
      }
    }
    fx(w, 'ropemiss', c.x + d[0] * s, c.y + d[1] * s);
    return false;
  }

  function fire(w) {
    var c = me(w), wp = G.WEAPONS[w.wp], d = aimDir(w, c), own = w.cur.sq, i, o;
    remember(w, c);
    if (wp.kind === 'shot' || wp.kind === 'lob' || wp.kind === 'homing') {
      if (c.am) { c.am[5] = w.charge; }
      var pow = clamp(w.charge / G.CHARGE, 0.06, 1), v = wp.v0 + pow * (topSpeed(w, wp) - wp.v0);
      w.proj.push({ k: w.wp, bit: false, x: c.x + d[0] * (R + 5), y: c.y + d[1] * (R + 5), vx: d[0] * v, vy: d[1] * v,
        fuse: wp.fuses ? wp.fuses[w.fuseI] * TPS : wp.fuse || 0, e: wp.bouncy ? BOUNCE[w.bounceI] : wp.e, age: 0, own: own, from: w.cur.ch, rest: false, x0: c.x, y0: c.y, t0: w.tick, bn: 0 });
      if (wp.kind === 'homing') { o = w.proj[w.proj.length - 1]; o.mx = w.mark ? w.mark[0] : null; o.my = w.mark ? w.mark[1] : null; o.ti = -1; }
      fx(w, 'fire', c.x, c.y, w.wp);
      spend(w); afterShot(w);
    } else if (wp.kind === 'burst') {
      w.burst = wp.n; w.burstT = 0; spend(w); fx(w, 'fire', c.x, c.y, w.wp);
    } else if (wp.kind === 'ray') {
      var x = c.x + d[0] * (R + 2), y = c.y + d[1] * (R + 2), got = null, s;
      for (s = 0; s < wp.reach && !got; s += 2) {
        x += d[0] * 2; y += d[1] * 2;
        if (solid(w, Math.round(x), Math.round(y))) { got = 'wall'; break; }
        if ((i = caskAt(w, x, y, 1)) >= 0) { lightCask(w, w.casks[i], own); got = 'cask'; break; }
        for (i = 0; i < w.chars.length; i++) {
          o = w.chars[i];
          if (o.alive && o !== c && (o.x - x) * (o.x - x) + (o.y - y) * (o.y - y) < (R + 1) * (R + 1)) { got = o; break; }
        }
      }
      fx(w, 'ray', c.x + d[0] * R, c.y + d[1] * R, x, y);
      if (got === 'wall') { carve(w, x, y, wp.r); w.craters.push(Math.round(x), Math.round(y), wp.r); fx(w, 'chip', x, y, wp.r); }
      else if (got && got !== 'cask') { shove(w, got, d[0] * 190, d[1] * 190 - 80, own); hurt(w, got, wp.dmg, own); }
      w.shots++;
      if (w.shots >= wp.shots) { afterShot(w); }
    } else if (wp.kind === 'prod') {
      var px = c.x + c.face * 14;
      fx(w, 'prod', px, c.y, c.face);
      for (i = 0; i < w.chars.length; i++) {
        o = w.chars[i];
        if (o.alive && o !== c && (o.x - px) * (o.x - px) + (o.y - c.y) * (o.y - c.y) < 30 * 30) { shove(w, o, c.face * 270, -200, own); hurt(w, o, wp.dmg, own); }
      }
      afterShot(w);
    } else if (wp.kind === 'bat') {
      var bx = c.x + d[0] * 16, by = c.y + d[1] * 16, n = 0, up = Math.min(d[1] * wp.v, -110);          // even a level swing lifts them off their feet
      w.cause = { t0: w.tick, x0: c.x, y0: c.y, bn: 0, turned: false, k: w.wp };
      for (i = 0; i < w.chars.length; i++) {
        o = w.chars[i];
        if (o.alive && o !== c && (o.x - c.x) * c.face > -5 && gap(o.x, o.y, bx, by) < BAT_R) { shove(w, o, r2(d[0] * wp.v), r2(up), own); hurt(w, o, wp.dmg, own); n++; }
      }
      w.cause = null;
      for (i = 0; i < w.mines.length; i++) {           // a bottle top is sent off without setting it fizzing
        o = w.mines[i];
        if (gap(o.x, o.y - 2, bx, by) < BAT_R) { o.vx = r2(d[0] * wp.v * 0.9); o.vy = r2(up * 0.9); o.rest = false; o.onG = false; o.roll = 0; o.av = r2((rnd(w) - 0.5) * 1400); n++; }
      }
      for (i = 0; i < w.casks.length; i++) {           // and so is a spirit cask, which does catch
        o = w.casks[i];
        if (gap(o.x, o.y - CASK_H / 2, bx, by) < BAT_R) { o.vx = r2(d[0] * wp.v * 0.7); o.vy = r2(up * 0.7); o.rest = false; lightCask(w, o, own); n++; }
      }
      fx(w, 'bat', c.x, c.y, w.elev, c.face, n);
      spend(w); afterShot(w);
    } else if (wp.kind === 'punch') {
      c.ground = false; c.lock = false; c.vx = c.face * 45; c.vy = -PUNCH_V; c.jumps = 2;
      w.upper = { n: 0, dug: 0, hit: [] };
      fx(w, 'punch', c.x, c.y, c.face);
      spend(w); afterShot(w);
    } else if (wp.kind === 'ball') {
      w.proj.push({ k: w.wp, ball: 1, bit: false, x: c.x + d[0] * 6, y: c.y + d[1] * 6, vx: r2(d[0] * BALL_V), vy: r2(d[1] * BALL_V), fuse: 0, age: 0, own: own, from: w.cur.ch, rest: false, x0: c.x, y0: c.y, t0: w.tick, bn: 0 });
      fx(w, 'ball', c.x, c.y, w.elev, c.face);
      spend(w); afterShot(w);
    } else if (wp.kind === 'dig') {
      for (s = 6; s <= wp.len; s += 8) {
        var tx = c.x + d[0] * s, ty = c.y + d[1] * s;
        carve(w, tx, ty, wp.r); w.craters.push(Math.round(tx), Math.round(ty), wp.r);
        for (i = 0; i < w.chars.length; i++) {
          o = w.chars[i];
          if (o.alive && o !== c && !o.blast && (o.x - tx) * (o.x - tx) + (o.y - ty) * (o.y - ty) < (wp.r + R) * (wp.r + R)) { shove(w, o, d[0] * 120, -110, own); hurt(w, o, wp.dmg, own); }
        }
      }
      fx(w, 'dig', c.x, c.y, c.x + d[0] * wp.len, c.y + d[1] * wp.len);
      spend(w); afterShot(w);
    } else if (wp.kind === 'mine') {
      var mx = c.x + c.face * (R + 3);
      if (solid(w, Math.round(mx), Math.round(c.y))) { mx = c.x; }
      if (w.mines.length >= MAX_CAPS) { w.mines.shift(); }
      w.mines.push({ x: mx, y: c.y, vx: c.face * 35, vy: -60, rest: false, arm: CAP_ARM, fuse: 0, own: own });
      fx(w, 'drop', c.x, c.y);
      spend(w); afterShot(w);
    } else if (wp.kind === 'hose') {
      w.hose = HOSE_T; fx(w, 'fire', c.x, c.y, w.wp);
      spend(w);
    } else if (wp.kind === 'turret') {
      var tx2 = c.x + c.face * (R + 9);
      if (solid(w, Math.round(tx2), Math.round(c.y)) || solid(w, Math.round(tx2), Math.round(c.y) - 10)) { tx2 = c.x; }
      if (w.turrets.length >= MAX_TU) { w.turrets.shift(); }
      w.turrets.push({ x: tx2, y: c.y, vx: c.face * 30, vy: -60, rest: false, hp: TU_HP, own: own, face: c.face, fired: 1, salvo: 0, gap: 0, tgt: -1 });
      fx(w, 'drop', c.x, c.y);
      spend(w); afterShot(w);
    } else if (wp.kind === 'pie') {
      w.proj.push({ k: w.wp, pie: 1, bit: false, x: c.x + c.face * (R + 4), y: c.y, vx: 0, vy: 0, dir: c.face, air: 0, acc: 0, mode: 0, t: 0, ang: 0, fuse: 0, age: 0,
        own: own, from: w.cur.ch, rest: false, x0: c.x, y0: c.y, t0: w.tick, bn: 0 });
      w.steer = 1;
      fx(w, 'fire', c.x, c.y, w.wp);
      spend(w);
    } else if (wp.kind === 'quake') {
      w.quake = QUAKE_T;
      fx(w, 'fire', c.x, c.y, w.wp);
      spend(w); endControl(w);
    } else if (wp.kind === 'heal') {
      c.hp += wp.hp; c.sick = 0;
      fx(w, 'heal', c.x, c.y, wp.hp, w.cur.ch);
      spend(w); afterShot(w);
    }
  }
  /* Hanging on a Beer Line: let a bottle top go from under it, going the way the snack is. That is
     its shot for the turn; it stays on the line, and has the usual time to swing clear. */
  function dropCap(w, c) {
    var sq = w.squads[w.cur.sq];
    if (w.mines.length >= MAX_CAPS) { w.mines.shift(); }
    w.mines.push({ x: c.x, y: c.y + 4, vx: r2(c.vx), vy: r2(c.vy), av: r2(c.vx * 2), rest: false, arm: CAP_ARM, fuse: 0, own: w.cur.sq });
    if (sq.ammo[CAP_W] > 0) { sq.ammo[CAP_W]--; }
    fx(w, 'capdrop', c.x, c.y + 4);
    afterShot(w);
  }
  // can the snack in play drop one now?
  G.canDrop = function (w) { var c = me(w); return !!(w.ph === 'aim' && c && c.alive && c.rope && canUse(w, CAP_W)); };
  function point(w, x, y) {
    var c = me(w), wp = G.WEAPONS[w.wp], i;
    x = clamp(Math.round(x), 0, w.W - 1); y = clamp(Math.round(y), 0, w.H - 1);
    if (wp.kind === 'strike') {
      /* They come in on a slant if asked, in a row across the spot with the middle one on it.
         Each is let go from wherever makes it land on its own place in the row, draught, slant
         and lie of the land allowed for (strikeFrom). */
      var vx = (w.slantI - 1) * 150, drop = Math.max(10, y - w.top), tf = (Math.sqrt(160 * 160 + 2 * GRAV * drop) - 160) / GRAV;
      var lo = w.walls ? WALL + 4 : -140, hi = w.walls ? w.W - WALL - 5 : w.W + 140;
      for (i = 0; i < wp.n; i++) {
        var tx = x + (i - (wp.n - 1) / 2) * wp.gap, sx = clamp(tx - vx * tf - (wp.wind ? 0.5 * w.wind * WIND_K * tf * tf : 0), lo, hi);
        w.proj.push({ k: w.wp, bit: false, x: strikeFrom(w, wp, sx, vx, tx, lo, hi), y: w.top,
          vx: vx, vy: 160, fuse: 0, age: 20, own: w.cur.sq, from: -1, rest: false, delay: i * 9, x0: tx, y0: y, t0: w.tick, bn: 0, beer: wp.beer || 0, ghost: 1 });
      }
      fx(w, 'fire', x, 0, w.wp);
      spend(w); afterShot(w);
    } else if (wp.kind === 'homing') {
      if (w.charging || y > w.haz) { fx(w, 'no', x, y); return; }
      w.mark = [x, y];
      fx(w, 'mark', x, y);
    } else if (wp.kind === 'hop') {
      if (y > w.haz - R - 2 || hits(w, x, y)) { fx(w, 'no', x, y); return; }
      fx(w, 'hop', c.x, c.y, x, y);
      c.x = x; c.y = y; c.vx = 0; c.vy = 0; c.ground = false; c.jumps = 2;
      spend(w); endControl(w);
    } else if (wp.kind === 'magnet') {
      var near = (x - c.x) * (x - c.x) + (y - c.y) * (y - c.y) <= wp.reach * wp.reach;
      if (!near || y > w.haz - 12 || solid(w, x, y)) { fx(w, 'no', x, y); return; }
      if (w.mags.length >= MAX_MAG) { w.mags.shift(); }
      w.mags.push({ x: x, y: y, push: w.poleI ? 1 : 0, n: 2 * squadsLeft(w) + 1, own: w.cur.sq, h: 0 });
      fx(w, 'magnet', x, y, w.poleI);
      spend(w); afterShot(w);
    } else if (wp.kind === 'build') {
      var tilt = w.turnI, a = TILTS[tilt], ux = cosDeg(a), uy = sinDeg(a);
      var free = y < w.haz - 12 && (x - c.x) * (x - c.x) + (y - c.y) * (y - c.y) <= wp.reach * wp.reach;
      for (i = 0; i < w.chars.length && free; i++) {
        var o = w.chars[i], s = clamp((o.x - x) * ux + (o.y - y) * uy, -PLANK_L, PLANK_L), dx = x + s * ux - o.x, dy = y + s * uy - o.y;
        if (o.alive && dx * dx + dy * dy < (R + PLANK_T + 2) * (R + PLANK_T + 2)) { free = false; }
      }
      if (!free) { fx(w, 'no', x, y); return; }
      plank(w, x, y, tilt);
      w.craters.push(x, y, -1 - tilt);
      fx(w, 'build', x, y, tilt);
      spend(w); afterShot(w);
    }
  }

  /* Where up top to let a strike go so that it comes down on tx: flown in the head and moved
     across until it lands there. Starts from a guess and keeps the best it finds. */
  function strikeFrom(w, wp, sx, vx, tx, lo, hi) {
    var best = sx, bestErr = 1e9, k, t, q, end, err;
    for (k = 0; k < 6; k++) {
      q = { x: sx, y: w.top, vx: vx, vy: 160, fuse: 0, age: 20, from: -1, rest: false, ghost: 1 };
      for (t = 0, end = ''; t < 900 && !end; t++) { end = fly(w, q, wp, true); }
      if (end !== 'boom' && end !== 'wet') { break; }
      err = q.x - tx;
      if (Math.abs(err) < Math.abs(bestErr)) { bestErr = err; best = sx; }
      if (Math.abs(err) < 0.5) { break; }
      sx = clamp(sx - err, lo, hi);
    }
    return best;
  }

  function apply(w, code, a, b) {
    var c = me(w), ctl = c.alive && (w.ph === 'aim' || w.ph === 'retreat'), K = G.CODES;
    if (code === K.L) { w.held.l = a ? 1 : 0; }
    else if (code === K.R) { w.held.r = a ? 1 : 0; }
    else if (code === K.U) { w.held.u = a ? 1 : 0; }
    else if (code === K.D) { w.held.d = a ? 1 : 0; }
    else if (!ctl) { return; }
    else if (code === K.JUMP) {
      if (w.charging || w.steer || w.burst) { return; }
      if (c.rope) { c.rope = null; c.jumps = 2; fx(w, 'unrope', c.x, c.y); return; }
      if (c.ground) { c.ground = false; c.vx = c.face * 115; c.vy = -235; c.jumps = 1; fx(w, 'jump', c.x, c.y); }
      else if (c.jumps === 1 && !c.blast) { c.vx = c.face * 95; c.vy = -205; c.jumps = 2; fx(w, 'jump2', c.x, c.y); }
    }
    else if (code === K.FLIP) { if (c.ground && !w.charging && !w.steer) { c.ground = false; c.vx = -c.face * 48; c.vy = -335; c.jumps = 1; fx(w, 'flip', c.x, c.y); } }
    else if (code === K.SKIP) { if (!w.steer) { endControl(w); } }
    else if (code === K.FIRE && c.rope && w.ph === 'retreat') { c.rope = null; c.jumps = 2; fx(w, 'unrope', c.x, c.y); }
    else if (w.ph !== 'aim') { return; }
    else if (code === K.DROP) { if (G.canDrop(w)) { dropCap(w, c); } }
    else if (code === K.WEAPON) { if (!w.charging && !w.shots && !w.hose && !w.burst && !w.steer && !c.rope && canUse(w, a) && a !== w.wp) { w.wp = a; c.wsel = a; w.squads[w.cur.sq].wsel = a; w.mark = null; setOpts(w); } }
    else if (code === K.SET) {             // a: 0 fuse, 1 bounce, 2 slant, 3 pull or push, 4 a shelf's turn. b: which of its choices
      var wps = G.WEAPONS[w.wp];
      if (w.charging || w.shots || b !== Math.floor(b) || b < 0) { return; }
      if (a === 0 && wps.fuses && b < wps.fuses.length) { w.fuseI = b; }
      else if (a === 1 && wps.bouncy && b < BOUNCE.length) { w.bounceI = b; }
      else if (a === 2 && wps.slant && b < 3) { w.slantI = b; }
      else if (a === 3 && wps.pole && b < 2) { w.poleI = b; }
      else if (a === 4 && wps.turns && b < TILTS.length) { w.turnI = b; }
    }
    else if (code === K.AIM) { c.face = a < 0 ? -1 : 1; aimTo(w, Math.round(b)); }
    else if (code === K.PRESS) {
      var kind = G.WEAPONS[w.wp].kind;
      if (c.ground && !w.charging && canUse(w, w.wp) && (kind === 'shot' || kind === 'lob' || kind === 'homing')) { w.charging = true; w.charge = 0; w.cdir = 1; }
    }
    else if (code === K.FIRE) {
      var k2 = G.WEAPONS[w.wp].kind;
      if (w.steer) {              // the pork pie: up in the air, then off
        var pie = w.proj.filter(function (q) { return q.pie; })[0];
        if (pie && pie.mode === 0) { pie.mode = 1; pie.t = 0; pie.ang = pie.dir > 0 ? -40 : 220; fx(w, 'pieup', pie.x, pie.y); } else if (pie) { pie.go = 1; }
        return;
      }
      if (c.rope) { c.rope = null; c.jumps = 2; fx(w, 'unrope', c.x, c.y); return; }
      if (k2 === 'rope') {
        if ((w.roped || canUse(w, w.wp)) && !c.blast && castRope(w, c)) { if (!w.roped) { spend(w); w.roped = 1; } }
        return;
      }
      if (k2 === 'brolly') {              // up or down; only the first time up in a turn uses one
        if (c.brolly) { brollyDown(w, c); }
        else if ((w.brollied || canUse(w, w.wp)) && !c.blast) { c.brolly = 1; fx(w, 'brolly', c.x, c.y); if (!w.brollied) { spend(w); w.brollied = 1; } }
        return;
      }
      if (!canUse(w, w.wp)) { return; }
      if (k2 === 'shot' || k2 === 'lob' || k2 === 'homing') { if (w.charging) { fire(w); } }
      else if (k2 === 'ray' || k2 === 'prod' || k2 === 'dig' || k2 === 'heal' || k2 === 'mine' || k2 === 'hose' || k2 === 'turret' || k2 === 'pie' || k2 === 'quake' || k2 === 'burst' || k2 === 'bat' || k2 === 'punch' || k2 === 'ball') { if (c.ground && !w.hose && !w.burst) { fire(w); } }
    }
    else if (code === K.POINT) { if (c.ground && canUse(w, w.wp)) { point(w, a, b); } }
  }

  function quiet(w) {
    if (w.proj.length || w.quake > 0 || w.koHold > 0 || (w.pops && w.pops.length) || w.hose || w.burst || (w.drops && w.drops.length) || w.lqLive || w.gas.length) { return false; }
    for (var t = 0; t < w.turrets.length; t++) { if (!w.turrets[t].rest || w.turrets[t].salvo > 0 || w.turrets[t].dead) { return false; } }
    for (var i = 0; i < w.chars.length; i++) { if (w.chars[i].alive && (!w.chars[i].ground || w.chars[i].vx)) { return false; } }
    for (i = 0; i < w.graves.length; i++) { if (!w.graves[i].rest) { return false; } }
    for (i = 0; i < w.fires.length; i++) { if (!w.fires[i].rest) { return false; } }
    for (i = 0; i < w.mines.length; i++) { if (!w.mines[i].rest || w.mines[i].fuse > 0) { return false; } }
    for (i = 0; i < w.casks.length; i++) { if (!w.casks[i].rest || w.casks[i].fuse > 0) { return false; } }
    return true;
  }

  /* Move the turn on by one tick. ev is this tick's inputs as a flat list: code, a, b, code, a, b...
     What happened, for the page to draw and make noises about, is added to w.fx. */
  G.step = function (w, ev) {
    if (w.ph === 'done') { return; }
    var c = me(w), i, o, aimed = w.ph === 'aim';
    if (ev) { for (i = 0; i + 2 < ev.length; i += 3) { apply(w, ev[i], ev[i + 1], ev[i + 2]); } }
    var ctl = c.alive && (w.ph === 'aim' || w.ph === 'retreat');
    if (ctl) {
      var dir = w.held.r - w.held.l;
      if (dir) {
        if (!w.steer) { c.face = dir; }
        if (c.ground && !w.charging && !w.hose && !w.burst && !w.steer) {
          c.acc += lqAt(w, c.x, c.y + R - 3) >= LQ_FULL / 2 ? WALK * 0.5 : WALK;          // wading through beer is slow
          while (c.acc >= 1 && c.ground) { c.acc -= 1; if (!walk(w, c, dir)) { c.acc = 0; break; } else if (w.tick % 14 === 0) { fx(w, 'step', c.x, c.y); } }
        }
      }
      if (w.ph === 'aim') {
        var up = w.held.u - w.held.d;
        if (up && w.tick % 2 === 0 && !c.rope && !w.steer) { aimTo(w, w.elev + up); }
        if (w.charging) {            // the gauge fills, empties and fills again for as long as fire is held
          w.charge += w.cdir;
          if (w.charge >= G.CHARGE) { w.charge = G.CHARGE; w.cdir = -1; } else if (w.charge <= 0) { w.charge = 0; w.cdir = 1; }
        }
      }
    }
    if (w.ph === 'aim') {
      if (!w.hose && !w.burst && !w.steer && --w.timer <= 0) { if (w.charging) { fire(w); } else { endControl(w); } }
    } else if (w.ph === 'retreat') {
      if (--w.retreat <= 0) { endControl(w); }
    }
    if (w.quake > 0) { stepQuake(w); }
    stepPunch(w);
    for (i = 0; i < w.chars.length; i++) { moveChar(w, w.chars[i]); }
    crumble(w);
    for (i = 0; i < w.proj.length; i++) { if (!stepProj(w, w.proj[i])) { w.proj[i] = null; } }
    w.proj = w.proj.filter(function (p) { return p; });
    for (i = w.graves.length - 1; i >= 0; i--) { if (!moveGrave(w, w.graves[i])) { w.graves.splice(i, 1); } }
    stepHose(w);
    stepBurst(w);
    stepDrops(w);
    stepBeer(w);
    stepPops(w);
    stepFires(w);
    stepCaps(w);
    stepCasks(w);
    stepTurrets(w);
    stepGas(w);
    for (i = w.crates.length - 1; i >= 0; i--) {
      o = w.crates[i];
      var under = solid(w, Math.round(o.x), Math.round(o.y) + 8);
      if (o.rest && !under) { o.rest = false; }
      if (!o.rest) { if (under) { o.rest = true; fx(w, 'crate', o.x, o.y); } else { o.y += CRATE_FALL * DT; } }
      if (o.y > w.haz) { fx(w, 'splash', o.x, w.haz); w.crates.splice(i, 1); continue; }
      var gone = crateLost(w, o);
      if (gone) { fx(w, gone, o.x, o.y, o.kind); w.crates.splice(i, 1); continue; }
      for (var j = 0; j < w.chars.length; j++) {
        var p = w.chars[j];
        if (p.alive && Math.abs(p.x - o.x) < R + 9 && Math.abs(p.y - o.y) < R + 10) {
          if (o.kind === 1) { w.squads[p.sq].ammo[o.w] = (w.squads[p.sq].ammo[o.w] < 0 ? 0 : w.squads[p.sq].ammo[o.w]) + 1; } else { p.hp += G.CRATE_HP; p.sick = 0; }
          fx(w, 'pick', o.x, o.y, o.kind, o.w);
          w.crates.splice(i, 1);
          break;
        }
      }
    }
    for (i = 0; i < w.chars.length; i++) {
      o = w.chars[i];
      if (o.alive && (o.y > w.haz + 2 || o.y > w.H + 20 || underBeer(w, o))) {
        fx(w, 'splash', o.x, o.y > w.haz ? w.haz : o.y - R);
        if (o.by >= 0 && teamOf(w, o.by) !== teamOf(w, o.sq)) { w.squads[o.by].dmg += o.hp; }
        knockOut(w, o, o.by, true);
      }
    }
    if (w.hurtActive) { w.hurtActive = false; if (w.ph === 'aim' || w.ph === 'retreat') { endControl(w); } }
    if (w.ph === 'flood') {
      /* The flood comes up a little each tick, so everyone sees it coming. Whatever it reaches
         is taken by the checks above, on the tick it gets there. */
      for (i = w.graves.length - 1; i >= 0; i--) { if (w.graves[i].y > w.haz) { fx(w, 'splash', w.graves[i].x, w.haz); w.graves.splice(i, 1); } }
      if (w.haz > w.riseTo) { w.haz = Math.max(w.riseTo, w.haz - G.RISE_RATE); }
      else if (++w.fhold >= 40 && (quiet(w) || w.fhold >= 240)) { wrapUp(w); }
    }
    if (w.ph === 'settle') {
      w.settle++;
      if ((w.settle >= G.SETTLE_MIN && quiet(w)) || w.settle >= G.SETTLE_MAX) {
        w.proj = [];
        if (G.riseDue(w) && w.haz > 60 && teamsLeft(w).length > 1) {
          w.ph = 'flood'; w.sd = true; w.fhold = 0; w.roseT = w.t;
          w.riseTo = Math.max(60, w.haz - Math.round((G.RISE + w.rises * G.RISE_MORE) * ((G.mapDef(w.map) || G.MAPS[0]).rise || 1))); w.rises++;
          fx(w, 'flood', 0, w.haz, w.riseTo);
        } else { wrapUp(w); }
      }
    }
    if (w.ph === 'drop') {
      w.dhold++;
      var down = w.crates.every(function (cr) { return cr.rest; });
      if ((w.dhold >= 30 && down && quiet(w)) || w.dhold >= 8 * TPS) { w.ph = 'done'; }
    }
    if (w.koHold > 0) { w.koHold--; }
    if (aimed || w.ph === 'aim') { remember(w, c); }          // a turn ended in this tick still keeps the aim it ended on
    w.tick++;
  };

  /* Was this turn worth a replay? Looks at the knock-outs it saw: two or more of the other side
     by the squad in play, or one by a shot that bounced SKILL_BOUNCES times, was turned round
     by the draught, or went LONG_SHOT; and the one that settles the match, unless the beer
     coming up did it. Gives the reason, and the ticks to show it from and to, or null. */
  G.highlight = function (w) {
    var f = w.feats || [], team = teamOf(w, w.cur.sq), mine = [], pick = [], why = [], i, e;
    for (i = 0; i < f.length; i++) { e = f[i]; if (e.own >= 0 && teamOf(w, e.own) === team && teamOf(w, w.chars[e.i].sq) !== team) { mine.push(e); } }
    if (f.length && teamsLeft(w).length <= 1 && !f[f.length - 1].flood) { why.push('Chucking out time!'); pick.push(f[f.length - 1]); }
    if (mine.length >= 2) { why.push(mine.length >= 4 ? 'Clean sweep!' : mine.length === 3 ? 'Triple knock-out!' : 'Double knock-out!'); pick = pick.concat(mine); }
    for (i = 0; i < mine.length; i++) {
      e = mine[i];
      if (e.k === G.BAT_W && (e.wet || e.dist >= 200)) { why.push('Knocked for six!'); pick.push(e); }
      else if (e.bn >= SKILL_BOUNCES) { why.push('Skill shot!'); pick.push(e); }
      else if (e.turned) { why.push('Bent it on the draught!'); pick.push(e); }
      else if (e.dist >= LONG_SHOT) { why.push('Long shot!'); pick.push(e); }
    }
    if (!why.length) { return null; }
    var from = Infinity, to = 0;
    pick.forEach(function (p) { from = Math.min(from, p.t0); to = Math.max(to, p.t); });
    to += POP_SLOW + 70; from = Math.max(0, from - 45, to - 720);
    return { why: why.filter(function (x, n) { return why.indexOf(x) === n; }), from: from, to: to };
  };

  // ---------- between turns ----------
  /* The turn's own goings-on are over. Before the next one a crate may come down, let down on
     its umbrella now, between goes, so it never lands in the middle of someone's turn. */
  function wrapUp(w) {
    if (teamsLeft(w).length > 1 && dropCrate(w)) { w.ph = 'drop'; w.dhold = 0; } else { w.ph = 'done'; }
  }
  /* One crate a round: it comes down after the last go of each round, once every squad still in
     has had its go, and not after the other goes. */
  function dropCrate(w) {
    if (w.crates.length >= Math.round(G.MAX_CRATES * w.W / 960) || w.t % squadsLeft(w) !== 0) { return false; }
    for (var tries = 0; tries < 12; tries++) {
      var x = Math.round(40 + rnd(w) * (w.W - 80)), y = standAt(w, x);
      if (y < 0) { continue; }
      var weapon = rnd(w) < 0.5, pick = CRATE_WEAPONS[Math.floor(rnd(w) * CRATE_WEAPONS.length)];
      if (weapon && (w.arms[pick] < 0 || w.age + w.tick < w.arms[pick] * TPS)) { weapon = false; }       // nothing from a locked cupboard
      var oy = y; while (oy > Math.max(0, y - 300) && !hits(w, x, oy - 1)) { oy--; }          // no higher than the open air above the spot (under a cave roof)
      w.crates.push({ x: x, y: Math.max(w.walls ? w.top : -12, oy > 0 ? oy + 14 : y - 300), kind: weapon ? 1 : 0, w: weapon ? pick : 0, rest: false });
      fx(w, 'chute', x, y);
      return true;
    }
    return false;
  }
  function squadsLeft(w) {
    var seen = [];
    w.chars.forEach(function (c) { if (c.alive && seen.indexOf(c.sq) < 0) { seen.push(c.sq); } });
    return seen.length;
  }
  /* Is the flood due to come up when this turn ends? Once its time has come it rises at the end
     of that turn, and then once a round: not again until every squad still in has had a go. */
  G.riseDue = function (w) { return w.age + w.tick >= w.floodAt && (!w.roseT || w.t - w.roseT >= squadsLeft(w)); };
  function teamsLeft(w) {
    var seen = [];
    w.chars.forEach(function (c) { var t = teamOf(w, c.sq); if (c.alive && seen.indexOf(t) < 0) { seen.push(t); } });
    return seen;
  }
  function checkOver(w) {
    var left = teamsLeft(w);
    if (left.length <= 1 && !w.over) { w.over = { team: left.length ? left[0] : -1, t: w.t }; }
    return !!w.over;
  }
  function nextUp(w) {
    var n = w.squads.length, i, k;
    for (i = 1; i <= n; i++) {
      var s = (w.cur.sq + i) % n, sq = w.squads[s];
      for (k = 1; k <= w.size; k++) {
        var idx = (sq.ptr + k) % w.size, c = w.chars[s * w.size + idx];
        if (c.alive) { sq.ptr = idx; w.cur.sq = s; w.cur.ch = s * w.size + idx; return true; }
      }
    }
    return false;
  }
  /* Close the turn that has just played out and set up the next one: anyone who has left is
     taken off, the match clock moves on, the draught changes, and the
     next squad's next snack is up. gone: squad numbers to take off the table. ticks: how long
     the turn ran, if w does not know (a position saved and loaded again starts counting from 0). */
  G.endTurn = function (w, gone, ticks) {
    (gone || []).forEach(function (s) {
      if (!w.squads[s] || w.squads[s].out) { return; }
      w.squads[s].out = true;
      w.chars.forEach(function (c) { if (c.sq === s) { c.alive = false; c.hp = 0; } });
    });
    w.t++;
    w.chars.forEach(function (c) { c.over = -1; });          // nobody is part way over anyone between turns
    w.age += (ticks >= 0 ? Math.round(ticks) : w.tick) + LEAD_T;      // ticks: how long the turn ran, when w is a fresh copy of where it ended
    w.chars.forEach(function (c) { c.x = r2(c.x); c.y = r2(c.y); });
    w.graves.forEach(function (g) { g.x = r2(g.x); g.y = r2(g.y); });
    w.mines.forEach(function (m) { m.x = r2(m.x); m.y = r2(m.y); });
    w.fires.forEach(function (f) {
      if (f.rest) { var sx = Math.round(f.x), sy = Math.round(f.y) + SCORCH_DY; carve(w, sx, sy, SCORCH_R); w.craters.push(sx, sy, SCORCH_R); }      // scorching down
    });
    w.fires.forEach(function (f) { f.n--; f.x = r2(f.x); f.y = r2(f.y); });           // flames burn down a turn
    w.fires = w.fires.filter(function (f) { return f.n > 0; });
    w.chars.forEach(function (c) { if (c.alive && c.sick && c.sq === w.cur.sq) { c.hp = Math.max(1, c.hp - SICK_DMG); } });     // feeling rough
    w.turrets.forEach(function (t) { t.x = r2(t.x); t.y = r2(t.y); });
    w.mags.forEach(function (m) { m.n--; });
    w.mags = w.mags.filter(function (m) { return m.n > 0; });
    soak(w);
    if (checkOver(w)) { w.ph = 'done'; w.fx = []; w.proj = []; return w; }
    w.wind = Math.round(rnd(w) * 200 - 100);
    nextUp(w);
    openTurn(w);
    return w;
  };

  // ---------- saving and loading a position ----------
  G.pack = function (w) {
    var s = { v: 6, seed: w.seed, map: w.map, walls: w.walls, skill: w.skill, arms: w.arms.slice(), t: w.t, rng: w.rng, wind: w.wind, haz: w.haz, sd: w.sd ? 1 : 0, age: w.age, floodAt: w.floodAt, rises: w.rises, roseT: w.roseT || 0, secs: w.secs, size: w.size,
      cur: w.cur.sq, cch: w.cur.ch, sq: [], ammo: [], ch: [], ws: [], sk: [], am: [], lq: lqPack(w), cr: [], gr: [], fi: [], mi: [], ks: [], tu: [], mg: [], craters: w.craters.slice(), over: w.over ? w.over.team : null };
    w.squads.forEach(function (q) { s.sq.push(q.ptr, q.wsel, q.dmg, q.kos, q.miss, q.out ? 1 : 0); s.ammo = s.ammo.concat(q.ammo); });
    w.chars.forEach(function (c) { s.ch.push(r2(c.x), r2(c.y), c.alive ? c.hp : 0, c.face); s.ws.push(c.wsel || 0); s.sk.push(c.alive && c.sick ? 1 : 0); s.am = s.am.concat(c.am || AM0); });
    w.turrets.forEach(function (t) { s.tu.push(r2(t.x), r2(t.y), t.hp, t.own, t.face); });
    w.mags.forEach(function (m) { s.mg.push(r2(m.x), r2(m.y), m.push, m.n, m.own, m.h); });
    w.crates.forEach(function (c) { s.cr.push(r2(c.x), r2(c.y), c.kind, c.w, c.rest ? 1 : 0); });
    w.graves.forEach(function (g) { s.gr.push(r2(g.x), r2(g.y), g.ci); });
    w.fires.forEach(function (f) { s.fi.push(r2(f.x), r2(f.y), f.n, f.own); });
    w.mines.forEach(function (m) { s.mi.push(r2(m.x), r2(m.y), m.own); });
    w.casks.forEach(function (k) { s.ks.push(r2(k.x), r2(k.y)); });
    return s;
  };
  function nums(a, len) {
    if (!Array.isArray(a) || (len != null && a.length !== len)) { return false; }
    for (var i = 0; i < a.length; i++) { if (typeof a[i] !== 'number' || !isFinite(a[i])) { return false; } }
    return true;
  }
  // Is this a position this page can use? It comes from shared data, so nothing is taken on trust.
  G.validState = function (s, nSquads) {
    var nw = G.WEAPONS.length;
    if (!s || s.v !== 6 || !nums([s.seed, s.t, s.rng, s.wind, s.haz, s.age, s.floodAt, s.rises, s.secs, s.size, s.cur, s.cch, s.map, s.walls, s.skill])) { return false; }
    if (!G.mapDef(s.map) || (s.walls !== 0 && s.walls !== 1) || s.skill !== Math.floor(s.skill) || s.skill < 0 || s.skill >= G.SKILLS.length || !nums(s.arms, nw)) { return false; }
    if (G.SIZES.indexOf(s.size) < 0 || nSquads < 2 || nSquads > G.MAX_SQUADS || s.t < 1 || s.age < 0 || s.floodAt < 0 || s.rises < 0 || (s.roseT != null && !(s.roseT >= 0)) || s.secs < 5 || s.secs > 120) { return false; }
    if (!nums(s.sq, nSquads * 6) || !nums(s.ammo, nSquads * nw) || !nums(s.ch, nSquads * s.size * 4) || !nums(s.ws, nSquads * s.size)) { return false; }
    for (var q = 0; q < s.ws.length; q++) { if (s.ws[q] !== Math.floor(s.ws[q]) || s.ws[q] < 0 || s.ws[q] >= nw) { return false; } }
    if (!nums(s.cr) || s.cr.length % 5 || s.cr.length > 60 || !nums(s.craters) || s.craters.length % 3 || s.craters.length > 9000) { return false; }
    if (!nums(s.gr) || s.gr.length % 3 || s.gr.length > 48) { return false; }
    var Md = G.mapDef(s.map), cells = Math.ceil(Md.W / LQ) * Math.ceil(Md.H / LQ), last = -1;
    if (!nums(s.lq) || s.lq.length % 3 || s.lq.length > LQ_RUNS * 3) { return false; }
    for (var l = 0; l < s.lq.length; l += 3) {
      if (s.lq[l] !== Math.floor(s.lq[l]) || s.lq[l] <= last || s.lq[l + 1] !== Math.floor(s.lq[l + 1]) || s.lq[l + 1] < 1 || s.lq[l] + s.lq[l + 1] > cells || s.lq[l + 2] !== Math.floor(s.lq[l + 2]) || s.lq[l + 2] < 1 || s.lq[l + 2] > LQ_FULL) { return false; }
      last = s.lq[l] + s.lq[l + 1] - 1;
    }
    if (s.fi != null && (!nums(s.fi) || s.fi.length % 4 || s.fi.length > MAX_FIRES * 4)) { return false; }
    for (var f = 0; s.fi && f < s.fi.length; f += 4) {
      if (s.fi[f + 2] !== Math.floor(s.fi[f + 2]) || s.fi[f + 2] < 1 || s.fi[f + 2] > G.MAX_SQUADS + 1 || s.fi[f + 3] !== Math.floor(s.fi[f + 3]) || s.fi[f + 3] < -1 || s.fi[f + 3] >= nSquads) { return false; }
    }
    if (s.mi != null && (!nums(s.mi) || s.mi.length % 3 || s.mi.length > MAX_CAPS * 3)) { return false; }
    if (s.ks != null && (!nums(s.ks) || s.ks.length % 2 || s.ks.length > MAX_CASKS * 2)) { return false; }
    for (var mm = 0; s.mi && mm < s.mi.length; mm += 3) { if (s.mi[mm + 2] !== Math.floor(s.mi[mm + 2]) || s.mi[mm + 2] < -1 || s.mi[mm + 2] >= nSquads) { return false; } }
    if (!nums(s.sk, nSquads * s.size) || s.sk.some(function (v) { return v !== 0 && v !== 1; })) { return false; }
    if (!nums(s.am, nSquads * s.size * 7)) { return false; }
    for (var a = 0; a < s.am.length; a += 7) {
      if (s.am.slice(a, a + 7).some(function (v) { return v !== Math.floor(v); }) || s.am[a] < -90 || s.am[a] > 90 || s.am[a + 1] < 0 || s.am[a + 1] > 9 || s.am[a + 2] < 0 || s.am[a + 2] >= BOUNCE.length ||
        s.am[a + 3] < 0 || s.am[a + 3] > 2 || (s.am[a + 4] !== 0 && s.am[a + 4] !== 1) || s.am[a + 5] < -1 || s.am[a + 5] > G.CHARGE || s.am[a + 6] < 0 || s.am[a + 6] >= TILTS.length) { return false; }
    }
    if (!nums(s.tu) || s.tu.length % 5 || s.tu.length > MAX_TU * 5 || !nums(s.mg) || s.mg.length % 6 || s.mg.length > MAX_MAG * 6) { return false; }
    for (var u = 0; u < s.tu.length; u += 5) { if (s.tu[u + 2] !== Math.floor(s.tu[u + 2]) || s.tu[u + 2] < 1 || s.tu[u + 2] > TU_HP || s.tu[u + 3] !== Math.floor(s.tu[u + 3]) || s.tu[u + 3] < 0 || s.tu[u + 3] >= nSquads) { return false; } }
    for (u = 0; u < s.mg.length; u += 6) {
      if ((s.mg[u + 2] !== 0 && s.mg[u + 2] !== 1) || s.mg[u + 3] !== Math.floor(s.mg[u + 3]) || s.mg[u + 3] < 1 || s.mg[u + 3] > 2 * G.MAX_SQUADS + 1 || s.mg[u + 4] !== Math.floor(s.mg[u + 4]) || s.mg[u + 4] < 0 || s.mg[u + 4] >= nSquads || (s.mg[u + 5] !== 0 && s.mg[u + 5] !== 1)) { return false; }
    }
    if (s.cur !== Math.floor(s.cur) || s.cur < 0 || s.cur >= nSquads || s.cch !== Math.floor(s.cch) || Math.floor(s.cch / s.size) !== s.cur) { return false; }
    for (var i = 0; i < s.sq.length; i += 6) { if (s.sq[i] < 0 || s.sq[i] >= s.size || s.sq[i + 1] < 0 || s.sq[i + 1] >= nw) { return false; } }
    for (i = 0; i < s.cr.length; i += 5) { if (s.cr[i + 3] !== Math.floor(s.cr[i + 3]) || s.cr[i + 3] < 0 || s.cr[i + 3] >= nw) { return false; } }
    for (i = 0; i < s.gr.length; i += 3) { if (s.gr[i + 2] !== Math.floor(s.gr[i + 2]) || s.gr[i + 2] < 0 || s.gr[i + 2] >= nSquads * s.size) { return false; } }
    for (i = 0; i < s.craters.length; i += 3) { if (s.craters[i + 2] < -TILTS.length || s.craters[i + 2] > 200 || (s.craters[i + 2] < 0 && s.craters[i + 2] !== Math.floor(s.craters[i + 2]))) { return false; } }
    return s.over === null || typeof s.over === 'number';
  };
  function sameStart(a, b) { for (var i = 0; i < a.length; i++) { if (a[i] !== b[i]) { return false; } } return true; }
  /* Build a position from its saved form. squads: [{ id, cpu, team }] in seat order. prev: the
     position this page already has, so the cellar is only redrawn when it has to be.
     The result says how much of the cellar changed: w.redo is 0 (none), 1 (more holes and
     shelves, listed from w.redoFrom on) or 2 (start again). */
  G.unpack = function (s, squads, prev) {
    var nw = G.WEAPONS.length, M = G.mapDef(s.map), w = {
      seed: s.seed >>> 0, map: s.map, walls: s.walls, W: M.W, H: M.H, top: s.walls ? WALL + 8 : -20, skill: s.skill, arms: s.arms.slice(),
      craters: s.craters.slice(), rng: s.rng >>> 0, t: s.t, wind: s.wind, haz: s.haz, sd: !!s.sd, age: s.age, floodAt: s.floodAt, rises: s.rises, roseT: s.roseT || 0, secs: s.secs, size: s.size,
      squads: squads.map(function (q, i) {
        return { id: q.id, cpu: !!q.cpu, team: q.team, cast: i % G.CASTS.length, ptr: s.sq[i * 6], wsel: s.sq[i * 6 + 1], dmg: s.sq[i * 6 + 2], kos: s.sq[i * 6 + 3], miss: s.sq[i * 6 + 4], out: !!s.sq[i * 6 + 5],
          ammo: s.ammo.slice(i * nw, i * nw + nw) };
      }),
      chars: [], crates: [], graves: [], fires: [], mines: [], casks: [], turrets: [], mags: [], gas: [], cur: { sq: s.cur, ch: s.cch }, over: s.over === null ? null : { team: s.over, t: s.t }, redo: 2, redoFrom: 0
    }, i;
    if (prev && prev.seed === w.seed && prev.map === w.map && prev.walls === w.walls && prev.craters.length <= w.craters.length && sameStart(prev.craters, w.craters)) {
      w.mask = prev.mask; w.redo = prev.craters.length === w.craters.length ? 0 : 1; w.redoFrom = prev.craters.length;
    } else { w.mask = G.makeMask(w.seed, w.map, w.walls); }
    for (i = w.redoFrom; i < w.craters.length; i += 3) { edit(w, w.craters[i], w.craters[i + 1], w.craters[i + 2]); }
    for (i = 0; i < s.ch.length; i += 4) {
      var n = i / 4;
      w.chars.push({ sq: Math.floor(n / s.size), n: n % s.size, x: s.ch[i], y: s.ch[i + 1], vx: 0, vy: 0, hp: s.ch[i + 2], alive: s.ch[i + 2] > 0, ground: false, face: s.ch[i + 3] < 0 ? -1 : 1, jumps: 0, blast: false, by: -1, acc: 0, wsel: s.ws[n], sick: s.sk && s.ch[i + 2] > 0 ? s.sk[n] : 0, am: s.am.slice(n * 7, n * 7 + 7) });
    }
    for (i = 0; i < s.cr.length; i += 5) { w.crates.push({ x: s.cr[i], y: s.cr[i + 1], kind: s.cr[i + 2], w: s.cr[i + 3], rest: !!s.cr[i + 4] }); }
    for (i = 0; i < s.gr.length; i += 3) { w.graves.push({ x: s.gr[i], y: s.gr[i + 1], vx: 0, vy: 0, ci: s.gr[i + 2], rest: true }); }
    for (i = 0; s.fi && i < s.fi.length; i += 4) { w.fires.push({ x: s.fi[i], y: s.fi[i + 1], n: s.fi[i + 2], own: s.fi[i + 3], vx: 0, vy: 0, rest: true }); }
    lqInit(w);
    for (i = 0; i < s.lq.length; i += 3) { for (var q = 0; q < s.lq[i + 1]; q++) { w.lq[s.lq[i] + q] = s.lq[i + 2]; } }
    lqBounds(w); w.lqLive = w.lqBox[2] >= 0;
    for (i = 0; s.ks && i < s.ks.length; i += 2) { w.casks.push({ x: s.ks[i], y: s.ks[i + 1], vx: 0, vy: 0, rest: true, fuse: 0, own: -1 }); }
    for (i = 0; s.mi && i < s.mi.length; i += 3) { w.mines.push({ x: s.mi[i], y: s.mi[i + 1], vx: 0, vy: 0, rest: true, arm: 0, fuse: 0, own: s.mi[i + 2] }); }
    for (i = 0; s.tu && i < s.tu.length; i += 5) { w.turrets.push({ x: s.tu[i], y: s.tu[i + 1], hp: s.tu[i + 2], own: s.tu[i + 3], face: s.tu[i + 4] < 0 ? -1 : 1, vx: 0, vy: 0, rest: true, fired: 0, salvo: 0, gap: 0, tgt: -1 }); }
    for (i = 0; s.mg && i < s.mg.length; i += 6) { w.mags.push({ x: s.mg[i], y: s.mg[i + 1], push: s.mg[i + 2], n: s.mg[i + 3], own: s.mg[i + 4], h: s.mg[i + 5] }); }
    openTurn(w);
    if (w.over) { w.ph = 'done'; }
    return w;
  };

  // ---------- who won, and the sums for the side column ----------
  G.squadLeft = function (w, s) { var n = 0, hp = 0; w.chars.forEach(function (c) { if (c.sq === s && c.alive) { n++; hp += c.hp; } }); return { n: n, hp: hp }; };
  G.winners = function (w) {
    if (!w.over || w.over.team < 0) { return []; }
    var out = [];
    w.squads.forEach(function (q, i) { if (q.team === w.over.team) { out.push(i); } });
    return out;
  };
  // seconds of play until the flood is due: it then rises at the end of the turn. 0 once it has started.
  G.floodIn = function (w) { return w.sd ? 0 : Math.max(0, Math.ceil((w.floodAt - w.age - w.tick) / TPS)); };

  // ---------- the computer's turn ----------
  /* How the computer plays at each skill. da, dp: how far off its aim and power can be.
     es, ps: how finely it looks for a shot. arms: what it will throw. */
  var CPU = [
    { da: 16, dp: 0.13, es: 15, ps: 0.12, arms: [0] },
    { da: 9, dp: 0.075, es: 10, ps: 0.06, arms: [0, 1] },
    { da: 4.5, dp: 0.035, es: 5, ps: 0.06, arms: [0, 1, 4, 5, 22] },
    { da: 1.2, dp: 0.015, es: 5, ps: 0.06, arms: [0, 1, 4, 5, 11, 22] }
  ];
  var STRIKE_OFF = [70, 44, 24, 8];
  /* How fast a full-power shot or throw goes in this cellar. Up to 1500 across it is the
     weapon's own top speed; past that the top speed grows with the square root of the width, so a
     full throw still reaches most of the way across a big cellar (the Beer Garden about a third
     further than before). The low end of the gauge is the same everywhere. */
  function topSpeed(w, wp) { return w.W > 1500 ? wp.v1 * Math.sqrt(w.W / 1500) : wp.v1; }
  G.topSpeed = topSpeed;
  /* Try a shot without changing anything: where does it end up? */
  function tryShot(w, c, k, face, elev, pow) {
    var wp = G.WEAPONS[k], dx = cosDeg(elev) * face, dy = -sinDeg(elev), v = wp.v0 + pow * (topSpeed(w, wp) - wp.v0);
    var p = { x: c.x + dx * (R + 5), y: c.y + dy * (R + 5), vx: dx * v, vy: dy * v, fuse: wp.fuses ? wp.fuses[wp.fuseDef] * TPS : wp.fuse || 0, age: 0, from: w.chars.indexOf(c), rest: false };
    for (var i = 0; i < 700; i++) {
      var end = fly(w, p, wp, true);
      if (end) { return end === 'boom' ? p : null; }
    }
    return null;
  }
  // an Angry Wasp sent this way at the spot tx, ty: where it goes off, or null
  function tryHome(w, c, face, elev, pow, tx, ty) {
    var wp = G.WEAPONS[G.WASP_W], dx = cosDeg(elev) * face, dy = -sinDeg(elev), v = wp.v0 + pow * (topSpeed(w, wp) - wp.v0), i, end;
    var p = { x: c.x + dx * (R + 5), y: c.y + dy * (R + 5), vx: dx * v, vy: dy * v, fuse: 0, age: 0, from: w.chars.indexOf(c), rest: false, own: c.sq, mx: tx, my: ty, ti: -1 };
    for (i = 0; i < 450; i++) {
      steer(w, p, true);
      end = fly(w, p, wp, true);
      if (end) { return end === 'boom' ? p : null; }
    }
    return null;
  }
  // the best Angry Wasp at the nearest few of the other side, tried a few ways
  function waspSearch(w, c, lvl, foes) {
    var best = null, wp = G.WEAPONS[G.WASP_W], near = foes.slice().sort(function (a, b) { return Math.abs(a.x - c.x) - Math.abs(b.x - c.x); }).slice(0, 2);
    near.forEach(function (o) {
      [o.x < c.x ? -1 : 1, o.x < c.x ? 1 : -1].forEach(function (face, fi) {
        (fi ? [70] : [30, 60]).forEach(function (elev) {
          [0.4, 0.7].forEach(function (pow) {
            var hit = tryHome(w, c, face, elev, pow, o.x, o.y);
            if (!hit) { return; }
            var sc = worth(w, c, hit.x, hit.y, wp, lvl, null);
            if (!best || sc > best.sc) { best = { sc: sc, face: face, elev: elev, pow: pow, x: o.x, y: o.y }; }
          });
        });
      });
    });
    return best;
  }
  // what a Jukebox Rumble now would do, tried on a copy: harm to the other side less harm to ours
  function quakeWorth(w, c) {
    var K = G.CODES, cw = trial(w), mine = teamOf(w, c.sq), hp0 = cw.chars.map(function (o) { return o.alive ? o.hp : 0; }), n, sc = -10;
    G.step(cw, [K.WEAPON, G.RUMBLE_W, 0]); G.step(cw, [K.FIRE, 0, 0]);
    if (!cw.quake) { return -1e9; }
    for (n = 0; n < 900 && cw.ph === 'settle'; n++) { G.step(cw, null); }
    cw.chars.forEach(function (o, i) {
      var lost = hp0[i] - (o.alive ? o.hp : 0), ko = hp0[i] > 0 && !o.alive;
      if (teamOf(cw, o.sq) === mine) { sc -= lost * 1.6 + (ko ? 40 : 0); } else { sc += lost + (ko ? 30 : 0); }
    });
    return sc;
  }
  /* The Shell Spitter at the nearest two of the other side in its reach: aimed straight at each
     (to the nearest 2 degrees) and tried out in full, as the Rumble is. Best [score, face, elev]. */
  function spitWorth(w, c, foes) {
    var K = G.CODES, mine = teamOf(w, c.sq), wp = G.WEAPONS[G.SPIT_W], best = null;
    foes.filter(function (o) { return Math.abs(o.x - c.x) < wp.reach - 60 && Math.abs(o.y - c.y) < 140; })
      .sort(function (a, b) { return Math.abs(a.x - c.x) - Math.abs(b.x - c.x); }).slice(0, 2).forEach(function (o) {
        var face = o.x < c.x ? -1 : 1, dx = Math.abs(o.x - c.x), dy = c.y - o.y, e, elev = 0, off = 1e9;
        for (e = -60; e <= 80; e += 2) { var miss = Math.abs(dy * cosDeg(e) - dx * sinDeg(e)); if (miss < off) { off = miss; elev = e; } }
        var cw = trial(w), hp0 = cw.chars.map(function (q) { return q.alive ? q.hp : 0; }), n, sc = -5;
        G.step(cw, [K.AIM, face, elev, K.WEAPON, G.SPIT_W, 0]); G.step(cw, [K.FIRE, 0, 0]);
        if (!cw.burst) { return; }
        for (n = 0; n < 900 && (cw.ph === 'aim' || cw.ph === 'retreat' || cw.ph === 'settle'); n++) { G.step(cw, n === 60 ? [K.SKIP, 0, 0] : null); }
        cw.chars.forEach(function (q, i) {
          var lost = hp0[i] - (q.alive ? q.hp : 0), ko = hp0[i] > 0 && !q.alive;
          if (teamOf(cw, q.sq) === mine) { sc -= lost * 1.6 + (ko ? 40 : 0); } else { sc += lost + (ko ? 30 : 0); }
        });
        if (!best || sc > best[0]) { best = [sc, face, elev]; }
      });
    return best;
  }
  // what the shot found is worth once the skill's own wobble is allowed for: tried a little off each way
  function steadyScore(w, c, best, cfg, lvl) {
    if (!best || best.sc <= 0) { return best ? best.sc : -5; }
    var tot = best.sc, n = 1, wp = G.WEAPONS[best.k];
    [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]].forEach(function (d) {
      var hit = tryShot(w, c, best.k, best.face, clamp(best.elev + d[0] * cfg.da, -90, 90), clamp(best.pow + d[1] * cfg.dp, 0.08, 1));
      tot += hit ? Math.max(0, worth(w, c, hit.x, hit.y, wp, lvl, null)) : 0; n++;
    });
    return tot / n;
  }
  /* A special when it beats the shot found: the Rumble when shaking them about would do more
     than the shot, the Wasp when the shot found is a shaky one (behind cover, under a lip) and
     the Wasp can get there. */
  function specials(w, c, at, rand, lvl, cfg, foes, best) {
    var K = G.CODES, have = best ? best.sc : -5, out = null, q, h, steady;
    if (lvl < 1) { return null; }
    if (canUse(w, G.RUMBLE_W)) {
      q = quakeWorth(w, c);
      if (q > Math.max(have + 10, 25)) { have = q; out = [at, K.WEAPON, G.RUMBLE_W, 0, at + 40, K.FIRE, 0, 0]; }
    }
    if (canUse(w, G.SPIT_W) && !out) {            // close enough to spit at, and better than the shot
      q = spitWorth(w, c, foes);
      if (q && q[0] > Math.max((steady = steadyScore(w, c, best, cfg, lvl)) + 6, 14)) { have = q[0]; out = [at, K.AIM, q[1], q[2], at + 20, K.WEAPON, G.SPIT_W, 0, at + 40, K.FIRE, 0, 0]; }
    }
    if (canUse(w, G.WASP_W) && !out && (steady = steady != null ? steady : steadyScore(w, c, best, cfg, lvl)) < 30) {
      h = waspSearch(w, c, lvl, foes);
      if (h && h.sc > Math.max(steady + 10, 15)) {
        var elev = clamp(h.elev + Math.round((rand() - 0.5) * 2 * cfg.da), -90, 90), pow = clamp(h.pow + (rand() - 0.5) * 2 * cfg.dp, 0.08, 1);
        var shot = at + 60 + Math.max(4, Math.round(pow * G.CHARGE));
        out = [at, K.AIM, h.face, elev, at + 20, K.WEAPON, G.WASP_W, 0, at + 40, K.POINT, Math.round(h.x), Math.round(h.y), at + 60, K.PRESS, 0, 0, shot, K.FIRE, 0, 0];
      }
    }
    return out;
  }
  // what a bang here is worth to the snack in hand. only: count just this one of the other side.
  var CASK_WP = { r: CASK_R, dmg: CASK_DMG };
  function worth(w, c, x, y, wp, lvl, only, inCask) {
    var score = 0, mine = teamOf(w, c.sq);
    if (!inCask && wp.r) {         // a cask it sets off goes off too, and its spirits burn
      (w.casks || []).forEach(function (k) {
        if ((k.x - x) * (k.x - x) + (k.y - CASK_H / 2 - y) * (k.y - CASK_H / 2 - y) < (wp.r + 16) * (wp.r + 16)) { score += 0.85 * worth(w, c, k.x, k.y - CASK_H / 2, CASK_WP, lvl, only, true); }
      });
    }
    w.chars.forEach(function (o) {
      if (!o.alive) { return; }
      var d = Math.min(o.hp, blastAt(x, y, wp.r, wp.dmg, o));
      if (!d) { return; }
      if (teamOf(w, o.sq) === mine) { score -= d * (o === c ? 2.2 : 1.6); }
      else if (!only || o === only) { score += d + (d >= o.hp ? 30 : 0) + (lvl >= 2 && o.y > w.haz - 50 ? 12 : 0) + (lvl >= 3 && d >= o.hp ? 20 : 0); }
    });
    if (wp.gas) {           // a cloud that makes them feel rough is worth something to anyone near it
      w.chars.forEach(function (o) {
        if (o.alive && !o.sick && (o.x - x) * (o.x - x) + (o.y - y) * (o.y - y) < 60 * 60) { score += teamOf(w, o.sq) === mine ? -18 : 14; }
      });
    }
    return wp.cluster && score > 0 ? score * 1.7 : score;
  }
  // how far a snack can walk this way before a drop, footing too steep to stand on, or the drink
  function safeWalk(w, c, dir) {
    var g = { x: c.x, y: c.y, ground: true, vx: 0, vy: 0, jumps: 0 }, n = 0;
    while (n < 170 && walk(w, g, dir) && g.ground && steady(w, g.x, g.y) && g.y < w.haz - 26 && !nearFire(w, g.x, g.y) && !nearCap(w, g.x, g.y)) { n++; }
    return Math.max(0, n - 6);
  }
  /* The computer's plan for the turn in hand: a list of inputs, each with its tick, flat like the
     table's own record: tick, code, a, b... It looks for the shot that should hurt the other side
     most, then aims a little off so it can be beaten. How hard it looks, how far off it aims,
     what it will throw and how it looks after itself all go by the match's skill setting.
     rand: a 0 to 1 random number source. */
  // the settings a computer plan assumes for weapon k, as inputs at tick at (the snack may remember others)
  function pin(at, k) {
    var wp = G.WEAPONS[k], out = [], K = G.CODES;
    if (wp.fuses) { out.push(at, K.SET, 0, wp.fuseDef); }
    if (wp.bouncy) { out.push(at + 1, K.SET, 1, 1); }
    if (wp.slant) { out.push(at + 2, K.SET, 2, 1); }
    if (wp.pole) { out.push(at + 3, K.SET, 3, 0); }
    return out;
  }
  // the other side's snacks still standing
  function foesOf(w, c) { var mine = teamOf(w, c.sq); return w.chars.filter(function (o) { return o.alive && teamOf(w, o.sq) !== mine; }); }
  // the best shot from where c stands, looked for at the skill's fineness (coarse: a third as fine, for a quick look)
  function search(w, c, lvl, cfg, only, foes, coarse, arms) {
    var best = null, face, elev, pow, es = coarse ? cfg.es * 3 : cfg.es, ps = coarse ? cfg.ps * 3 : cfg.ps;
    function consider(k, face, elev, pow) {
      var hit = tryShot(w, c, k, face, elev, pow);
      if (!hit) { return; }
      var sc = worth(w, c, hit.x, hit.y, G.WEAPONS[k], lvl, only);
      if (sc <= 0) {            // nothing in range: at least land it near someone, and not on us
        var near = 1e9;
        foes.forEach(function (o) { near = Math.min(near, Math.abs(o.x - hit.x) + Math.abs(o.y - hit.y)); });
        sc = sc < 0 ? sc : -near / 1000;
      }
      if (!best || sc > best.sc) { best = { sc: sc, k: k, face: face, elev: elev, pow: pow }; }
    }
    (arms || cfg.arms).forEach(function (k) {
      if (!canUse(w, k)) { return; }
      for (face = -1; face <= 1; face += 2) {
        for (elev = -20; elev <= 85; elev += es) {
          for (pow = 0.2; pow <= 1.001; pow += ps) { consider(k, face, elev, pow); }
        }
      }
    });
    if (!coarse && lvl >= 3 && best && best.sc > 0) {       // pro: tidy up the best shot found
      var b0 = best;
      for (elev = b0.elev - 4; elev <= b0.elev + 4; elev += 2) {
        for (pow = b0.pow - 0.05; pow <= b0.pow + 0.051; pow += 0.025) { if (pow > 0.08 && pow <= 1) { consider(b0.k, b0.face, elev, pow); } }
      }
    }
    return best;
  }
  /* The rest of a turn from where c stands, from tick at on: a Hair of the Dog when low, a strike
     from the sky when there is no shot, the shot (aimed a little off, by skill), or pass. */
  function finish(w, c, at, rand, lvl, cfg, foes, best) {
    var K = G.CODES, elev, pow;
    if (lvl >= 2 && c.hp <= 40 && canUse(w, 9) && (!best || best.sc < 35)) { return [at, K.WEAPON, 9, 0, at + 40, K.FIRE, 0, 0]; }
    var sky = lvl >= 2 ? [6, 12, 21] : lvl === 1 ? [6, 21] : [];
    sky = sky.filter(function (k) { return canUse(w, k); });
    if ((!best || best.sc < 12) && sky.length) {
      var open = foes.filter(function (o) {          // nothing over them but a cave's roof, the one thing strikes come down through
        var y = Math.max(0, w.top + 2), ox = Math.round(o.x);
        if (w.mask.roofIn) { while (y < Math.min(o.y - R - 2, w.mask.roofIn[clamp(ox, 0, w.W - 1)] + 4) && solid(w, ox, y)) { y++; } }
        for (; y < o.y - R - 2; y++) { if (solid(w, ox, y)) { return false; } }
        return true;
      });
      if (open.length) {
        var tgt = open[Math.floor(rand() * open.length)];          // the strike allows for the draught itself
        var sk = sky[Math.floor(rand() * sky.length)];
        return [at, K.WEAPON, sk, 0].concat(pin(at + 2, sk), [at + 50, K.POINT, Math.round(tgt.x + (rand() - 0.5) * STRIKE_OFF[lvl]), Math.round(tgt.y)]);
      }
    }
    var sp = specials(w, c, at, rand, lvl, cfg, foes, best);
    if (sp) { return sp; }
    if (!best || best.sc <= -5) { return [at + 30, K.SKIP, 0, 0]; }
    elev = clamp(best.elev + Math.round((rand() - 0.5) * 2 * cfg.da), -90, 90);
    pow = clamp(best.pow + (rand() - 0.5) * 2 * cfg.dp, 0.08, 1);
    var hold = Math.max(4, Math.round(pow * G.CHARGE)), shot = at + 50 + hold;
    var plan = [at, K.AIM, best.face, elev, at + 20, K.WEAPON, best.k, 0].concat(pin(at + 22, best.k), [at + 50, K.PRESS, 0, 0, shot, K.FIRE, 0, 0]);
    if (lvl >= 2) {              // high and pro: back away from the bang if there is room
      var away = -best.face, steps = safeWalk(w, c, away), code = away < 0 ? K.L : K.R;
      if (steps >= 14) { plan.push(shot + 4, code, 1, 0, shot + 4 + Math.min(220, Math.round(steps / WALK)), code, 0, 0); }
    }
    return plan;
  }

  /* ---------- the computer on the move ----------
     Before it shoots, a computer snack may walk somewhere better: when it has no good shot from
     where it stands, when where it stands is dangerous (the drink coming up, a bottle top, fire,
     a puddle over its head), or when a crate is lying near. Lower skills also wander about a
     bit for the sake of it. It tries each way on a copy of the position, run by the same rules,
     so it sees exactly what will happen: it hops (twice if once is not enough) over what it
     cannot climb, and stops short of a drop that would hurt, the drink, a bottle top or fire.
     Every so often on the way it takes a quick look for a shot, and it goes with the best place
     found, counting a crate picked up on the way and a way out of danger. */
  var MOVE_MAX = 230, MOVE_LOOK = 40, FIDGET = [0.7, 0.65, 0.55, 0.45], MOVE_KEEP = 70;
  function copyMask(m) {
    var c = new Uint8Array(m);
    c.prop = m.prop; c.towers = m.towers; c.bridges = m.bridges; c.dens = m.dens; c.roof = m.roof; c.roofIn = m.roofIn; c.props = m.props; c.kits = m.kits;
    return c;
  }
  // a copy of the position at the start of the turn to try things on (the cellar copied as it is)
  function trial(w) {
    return G.unpack(G.pack(w), w.squads.map(function (q) { return { id: q.id, cpu: q.cpu, team: q.team }; }),
      { seed: w.seed, map: w.map, walls: w.walls, craters: w.craters, mask: copyMask(w.mask) });
  }
  function safeAt(w, c) { return c.alive && c.ground && c.y < w.haz - 40 && !nearCap(w, c.x, c.y) && !nearFire(w, c.x, c.y) && lqAt(w, c.x, c.y - R + 2) < LQ_FULL / 2; }
  function flooding(w) { return w.sd || G.floodIn(w) <= 0; }
  function danger(w, c) { return !safeAt(w, c) || (flooding(w) && c.y > w.haz - 90); }
  function stores(w, sq) { var t = 0; w.squads[sq].ammo.forEach(function (a) { if (a > 0) { t += a; } }); return t; }
  /* Walk one way (dir) from tick at on a copy of the position, starting with a jump (leap 1) or
     a double jump (leap 2), or just walking (leap 0). look(copy, snack, inputs, tick) is asked
     about each safe place it stands every MOVE_LOOK ticks (or every, if given) and wherever it lands from a jump: the
     inputs so far, then letting go at that tick, leave the snack standing there. */
  function stroll(w, dir, at, look, leap, every) {
    var K = G.CODES, cw = trial(w), c = me(cw), code = dir < 0 ? K.L : K.R, ev = [], hp0 = c.hp, lastX = c.x, stuck = 0, hops = 0, hopX = -1e9, twice = false, air = false, i, e;
    var max = leap ? 100 : MOVE_MAX;          // a jump: where it lands and a little way on
    while (cw.tick < at && cw.ph === 'aim') { G.step(cw, null); }
    if (cw.ph !== 'aim') { return; }
    ev.push(cw.tick, code, 1, 0); G.step(cw, [code, 1, 0]);
    for (i = 1; i <= max && cw.ph === 'aim'; i++) {
      e = null;
      if (!c.alive || c.hp < hp0 || c.y > cw.haz - 30 || nearCap(cw, c.x, c.y) || nearFire(cw, c.x, c.y)) { break; }
      if (i === 3 && leap && c.ground) { e = [K.JUMP, 0, 0]; twice = leap === 2; hops++; }       // the jump it starts with, facing its way
      else if (c.ground) {
        stuck = Math.abs(c.x - lastX) < 0.01 ? stuck + 1 : 0;
        if (stuck >= 5) {                    // a step it cannot climb: hop it, twice in the air if the last hop got nowhere
          if (hops >= 3) { break; }
          twice = Math.abs(c.x - hopX) < 8; hops++; hopX = c.x; stuck = 0;
          e = [K.JUMP, 0, 0];
        } else if ((air || i % (every || MOVE_LOOK) === 0) && safeAt(cw, c) && steady(cw, c.x, c.y, c)) { look(cw, c, ev.slice(), cw.tick); }
        air = false;
      } else {
        air = true;
        if (twice && c.jumps === 1 && c.vy > -40) { e = [K.JUMP, 0, 0]; twice = false; }
      }
      lastX = c.x;
      if (e) { ev.push(cw.tick, e[0], e[1], e[2]); }
      G.step(cw, e);
    }
  }
  // somewhere better to shoot from, with the inputs to walk there and the rest of the turn; or null to stay put
  function move(w, c, at, rand, lvl, cfg, onlyI, best) {
    var K = G.CODES, here = best ? best.sc : -5, risky = danger(w, c), crate = null, i;
    for (i = 0; i < w.crates.length; i++) {
      var cr = w.crates[i];
      if (cr.rest && Math.abs(cr.y - c.y) < 140 && Math.abs(cr.x - c.x) < 520 && (!crate || Math.abs(cr.x - c.x) < Math.abs(crate.x - c.x))) { crate = cr; }
    }
    var fidget = rand() < FIDGET[lvl] || 0;
    if (here >= MOVE_KEEP && !risky && !crate && !fidget) { return null; }         // only a very good shot keeps it where it is
    var hp0 = c.hp, got0 = stores(w, c.sq), pick = null, flood = flooding(w);
    var quick = [best ? best.k : cfg.arms[0], cfg.arms[0], cfg.arms[1]].filter(function (k, n, a) { return k != null && a.indexOf(k) === n; });        // a quick look with two weapons at most
    quick = quick.slice(0, 1);
    var only0 = onlyI >= 0 ? w.chars[onlyI] : null, b0 = search(w, c, lvl, cfg, only0, foesOf(w, c), true, quick), stay = (b0 ? b0.sc : -5) - (risky ? 30 : 0);       // where it stands, looked at the same quick way
    [-1, 1].forEach(function (dir) {
      if (crate && !risky && here >= MOVE_KEEP && !fidget && (crate.x < c.x ? -1 : 1) !== dir) { return; }        // a good shot here: only go for the crate
      [0, 1, 2].forEach(function (leap) {
        stroll(w, dir, at, function (cw, cc, ev, t) {
          var only = onlyI >= 0 ? cw.chars[onlyI] : null, b = search(cw, cc, lvl, cfg, only, foesOf(cw, cc), true, quick);
          var got = cc.hp > hp0 || stores(cw, cc.sq) > got0;
          var sc = (b ? b.sc : -5) + (got ? 25 + (hp0 < 70 && cc.hp > hp0 ? 15 : 0) : 0) + (c.y - cc.y) * (flood ? 0.1 : 0.03) - Math.abs(cc.x - c.x) * 0.004 + (lvl < 2 ? (rand() - 0.5) * 16 : 0);
          if (!pick || sc > pick.sc) { pick = { sc: sc, dir: dir, ev: ev, t: t }; }
        }, leap);
      });
    });
    if (!pick || (pick.sc <= stay + 4 && !(fidget && pick.sc > stay - 20))) { return null; }
    // walk there again on a fresh copy, stop, and plan the rest of the turn from there
    var cw = trial(w), cc = me(cw), code = pick.dir < 0 ? K.L : K.R, evAt = {}, j;
    for (j = 0; j < pick.ev.length; j += 4) { (evAt[pick.ev[j]] = evAt[pick.ev[j]] || []).push(pick.ev[j + 1], pick.ev[j + 2], pick.ev[j + 3]); }
    while (cw.tick < pick.t && cw.ph === 'aim') { G.step(cw, evAt[cw.tick] || null); }
    if (cw.ph !== 'aim' || !cc.alive) { return null; }
    var only = onlyI >= 0 ? cw.chars[onlyI] : null, foes = foesOf(cw, cc);
    if (!foes.length) { return pick.ev.concat([pick.t, code, 0, 0, pick.t + 30, K.SKIP, 0, 0]); }
    return pick.ev.concat([pick.t, code, 0, 0], finish(cw, cc, pick.t + 15, rand, lvl, cfg, foes, search(cw, cc, lvl, cfg, only, foes, false)));
  }
  /* Next to someone: the stick, the bat at a few angles, the punch or the blast (or just what is in
     only), each tried on a copy of the
     position and played out. Returns the weapon that does the other side most harm, someone put
     out of the match counting for a lot, and how high to aim it. */
  function brawl(w, face, only) {
    var K = G.CODES, mine = teamOf(w, me(w).sq), best = [3, 0], top = -1e9, tries = [[3, 0], [G.BAT_W, 20], [G.BAT_W, 45], [G.BAT_W, 68], [G.PUNCH_W, 0], [G.BALL_W, 0]];
    if (only) { tries = only; }
    tries.forEach(function (t) {
      if (!canUse(w, t[0])) { return; }
      var cw = trial(w), hp = cw.chars.map(function (o) { return o.hp; }), sc = t[0] === 3 ? 0 : -8, i;          // the stick never runs out
      G.step(cw, [K.WEAPON, t[0], 0]); G.step(cw, [K.AIM, face, t[1]]); G.step(cw, [K.FIRE, 0, 0]);
      for (i = 0; i < 300 && cw.ph !== 'done' && !(i > 30 && quiet(cw)); i++) { G.step(cw, null); }
      cw.chars.forEach(function (o, j) { var lost = hp[j] - (o.alive ? o.hp : 0) + (hp[j] > 0 && !o.alive ? 60 : 0); sc += teamOf(cw, o.sq) === mine ? -1.6 * lost : lost; });
      if (sc > top) { top = sc; best = t; }
    });
    best.sc = top;
    return best;
  }
  // a snack near enough for a Vindaloo Blast, with nothing in the way: which way, how high, and what it would do; or null
  function curry(w, c, foes) {
    var got = null;
    if (!canUse(w, G.BALL_W)) { return null; }
    foes.forEach(function (f) {
      var dx = f.x - c.x, dy = f.y - c.y, face = dx < 0 ? -1 : 1, e, be = 0, bd = 1e9, off;
      if (Math.abs(dx) < 20 || gap(0, 0, dx, dy) > G.BALL.reach || !inSight(w, c.x, c.y, f.x, f.y)) { return; }
      for (e = -30; e <= 30; e += 2) { off = Math.abs(Math.abs(dx) * sinDeg(e) + dy * cosDeg(e)); if (off < bd) { bd = off; be = e; } }          // the angle that passes nearest its middle
      if (bd > 8) { return; }
      var t = brawl(w, face, [[G.BALL_W, be]]);
      if (!got || t.sc > got.sc) { got = { sc: t.sc, face: face, elev: be }; }
    });
    return got;
  }
  /* Going for someone: with one of the other side not far off, a computer snack tries walking (or
     hopping) up to them and using what it has for close quarters: the stick, the bat, the punch, or
     the blast from a little way back. Each is played out on a copy from where it would be standing,
     so a shove off a ledge or into the drink counts for what it is worth. Tried once from either
     side of each of the nearest two. Returns the best: the score and the whole turn's inputs. */
  var NEAR_X = 230, NEAR_Y = 110, TOUCH = 30;
  function charge(w, c, at, foes) {
    var K = G.CODES, got = null, seen = {};
    var near = foes.filter(function (f) { return Math.abs(f.x - c.x) < NEAR_X && Math.abs(f.y - c.y) < NEAR_Y; })
      .sort(function (a, b) { return Math.abs(a.x - c.x) - Math.abs(b.x - c.x); }).slice(0, 2).map(function (f) { return w.chars.indexOf(f); });
    if (!near.length) { return null; }
    function take(b, face, ev, t, code) {
      if (!b || got && b.sc <= got.sc) { return; }
      got = { sc: b.sc, plan: ev.concat(code ? [t, code, 0, 0] : [], [t + 10, K.AIM, face, b[1], t + 14, K.WEAPON, b[0], 0, t + 15, K.AIM, face, b[1]], pin(t + 16, b[0]), [t + 40, K.FIRE, 0, 0]) };
    }
    function look(cw, cc, ev, t, code) {
      near.forEach(function (j) {
        var f = cw.chars[j], dx = f.x - cc.x, side = dx < 0 ? -1 : 1, id = j * 4 + (side > 0 ? 1 : 0), h;
        if (!f.alive) { return; }
        if (!seen[id] && gap(cc.x, cc.y, f.x, f.y) < TOUCH && Math.abs(dx) > 6) { seen[id] = 1; take(brawl(cw, side), side, ev, t, code); }
        if (!seen[id + 2] && gap(cc.x, cc.y, f.x, f.y) >= TOUCH) {
          h = curry(cw, cc, [f]);
          if (h) { seen[id + 2] = 1; take({ 0: G.BALL_W, 1: h.elev, sc: h.sc }, h.face, ev, t, code); }
        }
      });
    }
    look(w, c, [], at, 0);
    [-1, 1].forEach(function (dir) {
      if (!near.some(function (j) { return (w.chars[j].x - c.x) * dir > 0; })) { return; }
      [0, 1, 2].forEach(function (leap) {
        stroll(w, dir, at, function (cw, cc, ev, t) { look(cw, cc, ev, t, dir < 0 ? K.L : K.R); }, leap, 12);
      });
    });
    return got;
  }
  // the plan in tick order, inputs at the same tick kept in the order given
  function inOrder(plan) {
    var q = [], i;
    for (i = 0; i < plan.length; i += 4) { q.push([plan[i], plan[i + 1], plan[i + 2], plan[i + 3], i]); }
    q.sort(function (a, b) { return a[0] - b[0] || a[4] - b[4]; });
    var out = []; q.forEach(function (e) { out.push(e[0], e[1], e[2], e[3]); });
    return out;
  }
  G.cpuPlan = function (w, rand) {
    var c = me(w), K = G.CODES, lvl = w.skill, cfg = CPU[lvl] || CPU[2], i;
    var foes = foesOf(w, c);
    if (!c.alive || !foes.length) { return [60, K.SKIP, 0, 0]; }
    var at = 50 + Math.floor(rand() * 50);
    // high and pro: with the beer coming up underfoot, get to the highest dry spot
    if (lvl >= 2 && w.sd && c.y > w.haz - 60 && canUse(w, 8)) {
      var bx = -1, by = 1e9, x, y;
      for (x = 30; x < w.W - 30; x += 20) { y = standAt(w, x, 30); if (y >= 0 && y < by) { by = y; bx = x; } }
      if (bx >= 0 && by < c.y - 40) { return [at, K.WEAPON, 8, 0].concat(pin(at + 2, 8), [at + 40, K.POINT, bx, by - 1]); }
    }
    if (lvl > 0 || rand() < 0.5) {
      for (i = 0; i < foes.length; i++) {
        var f = foes[i], dx = f.x - c.x;
        if (Math.abs(dx) < 34 && Math.abs(f.y - c.y) < 18) {
          var bl = lvl > 0 ? brawl(w, dx < 0 ? -1 : 1) : [3, 0];
          return [at, K.AIM, dx < 0 ? -1 : 1, bl[1], at + 20, K.WEAPON, bl[0], 0, at + 21, K.AIM, dx < 0 ? -1 : 1, bl[1]].concat(pin(at + 22, bl[0]), [at + 45, K.FIRE, 0, 0]);
        }
      }
    }
    var only = lvl === 0 ? foes[Math.floor(rand() * foes.length)] : null, onlyI = only ? w.chars.indexOf(only) : -1;
    var best = search(w, c, lvl, cfg, only, foes, false);
    /* Going for someone beats a shot when it does more than the shot is really worth, wobble and
       all, with a bit on top because a scrap is more fun to watch than another cork. */
    var hot = lvl > 0 && w.tick === 0 && w.ph === 'aim' ? charge(w, c, at, foes) : null;
    if (hot && hot.sc > 12 && hot.sc * 1.2 + 8 > Math.max(0, steadyScore(w, c, best, cfg, lvl))) { return inOrder(hot.plan); }
    var mv = w.tick === 0 && w.ph === 'aim' ? move(w, c, at, rand, lvl, cfg, onlyI, best) : null;
    if (mv) { return inOrder(mv); }
    return inOrder(finish(w, c, at, rand, lvl, cfg, foes, best));
  };

  root.Game = G;
  if (typeof module !== 'undefined' && module.exports) { module.exports = G; }
})(typeof window !== 'undefined' ? window : globalThis);
