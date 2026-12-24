/**
 * Spells whose work is done in the story: the engine counts what they cost
 * (the slot, Concentration, the Material components) and the GM tells what
 * comes of them. A record here says so on purpose, and gives the GM the rule
 * in one line at the moment the spell is cast, so that nothing is made up
 * where the rules speak.
 */
import { componentCost, type SpellInfo } from '../../content.ts';

export interface UtilitySpell {
  /**
   * What the rules say the spell does, in a line or two, for the one who tells
   * the story. In English with the game's terms as the rules spell them, as the
   * rest of what the GM is told. How long it lasts, Concentration and what its
   * components are worth are not repeated here: `spellRule` reads them from the
   * rule data.
   */
  rule: string;
}

/** Every spell that is resolved in the story on purpose, by SRD index. */
export const UTILITY_SPELLS: Readonly<Record<string, UtilitySpell>> = {
  alarm: {
    rule: 'The caster wards a door, a window or an area no larger than a 20-ft Cube within 30 ft, and names the creatures that do not set it off. When any other creature touches or enters it, either a handbell rings for 10 seconds and is heard within 60 ft, or a mental ping reaches the caster within 1 mile and wakes it (chosen at the casting).',
  },
  'alter-self': {
    rule: 'The caster takes one of three forms, and a Magic action swaps it for another: Aquatic Adaptation (it breathes underwater and has a Swim Speed equal to its Speed), Change Appearance (looks, voice and seeming species as it likes, with the same size and basic shape and no statistics changed) or Natural Weapons (its Unarmed Strike deals 1d6 Bludgeoning, Piercing or Slashing damage and uses its spellcasting ability for the attack and damage rolls).',
  },
  'animal-friendship': {
    rule: 'One Beast the caster sees within 30 ft makes a Wisdom saving throw or is Charmed by it for the duration; the spell ends if the caster or one of its allies damages the Beast. With a level 2+ slot, one more Beast for each level above 1.',
  },
  'animal-messenger': {
    rule: 'A Tiny Beast the caster sees within 30 ft makes a Charisma saving throw (it succeeds by itself unless its Challenge Rating is 0) or carries a message of up to 25 words to a place the caster has visited and a recipient it describes, covering about 25 miles a day, or 50 if it flies. If it has not arrived when the spell ends, the message is lost. Each slot level above 2 adds 48 hours.',
  },
  'animal-shapes': {
    rule: "Any number of willing creatures the caster sees within 30 ft each become a Large or smaller Beast of Challenge Rating 4 or lower, a form of the caster's choice for each; on later turns a Magic action gives them new forms. A target takes the Beast's game statistics but keeps its creature type, Hit Points, Hit Point Dice, alignment, ability to communicate and its Intelligence, Wisdom and Charisma scores; it cannot cast spells, and its equipment melds into the form. It gains Temporary Hit Points equal to the Hit Points of the first form it takes, which vanish when the spell ends. A target ends its own transformation with a Bonus Action.",
  },
  'antipathy-sympathy': {
    rule: 'The caster names a kind of creature and targets one creature or object, Huge or smaller, to repel that kind (antipathy) or to draw it (sympathy). A creature of that kind that comes within 120 ft of the target makes a Wisdom saving throw. Failing against antipathy it is Frightened and must move as far from the target as it can on its turns; failing against sympathy it is Charmed, must move as close as it can and cannot willingly leave once within 5 ft, and it may save again when the target damages it. A creature that ends its turn more than 120 ft from the target saves again; one that succeeds is free of the effect and immune to it for 1 minute.',
  },
  'arcane-eye': {
    rule: 'An Invisible, invulnerable eye appears within 30 ft and shows the caster what it sees in every direction, with Darkvision 30 ft. A Bonus Action moves it up to 30 ft; a solid barrier stops it, but an opening 1 inch wide lets it through.',
  },
  'arcane-gate': {
    rule: "Two linked portals open above empty ground the caster sees, each big enough for a Large creature: one within 10 ft of the caster, the other anywhere within 500 ft. Each is an upright ring of mist that cannot be seen through, with one open face of the caster's choosing: what goes in through one open face comes out of the other. A Bonus Action turns the faces.",
  },
  'arcane-lock': {
    rule: 'A closed door, window, gate, container or hatch the caster touches is locked against every nonmagical means. The caster and the creatures it names open it freely, and it can set a password that, spoken within 5 ft, unlocks it for 1 minute. Knock suppresses the lock for 10 minutes.',
  },
  'arcanists-magic-aura': {
    rule: "A willing creature touched is treated by spells and magical effects as a creature type of the caster's choosing (Mask), or an object nobody wears or carries shows a false aura to magic that detects auras: magical, nonmagical, or of a school the caster picks (False Aura). Cast on the same target every day for 30 days, it lasts until dispelled.",
  },
  'astral-projection': {
    rule: 'After an hour of casting, the caster and up to eight willing creatures within 10 ft leave their bodies behind, Unconscious and in suspended animation (no food, no air, no aging), and walk the Astral Plane in astral forms with the same game statistics and possessions, each trailing a silvery cord. An astral form that leaves the Astral Plane for another plane draws its body and possessions after it, and the creature is in its body there. Damage and effects on a form do nothing to the body, and the other way round. The spell ends for a target when its body or its form drops to 0 Hit Points, and for all when the caster dismisses it with a Magic action; whoever is not dead wakes in its body. A cord is cut only by an effect that says so, and then body and form both die.',
  },
  augury: {
    rule: 'The caster asks about a course of action it plans to take within the next 30 minutes, and you answer with one omen: Weal (good results), Woe (bad), Weal and woe (both) or Indifference (neither). Each casting after the first before a Long Rest has a cumulative 25 percent chance of no answer.',
  },
  awaken: {
    rule: 'After 8 hours of casting, a Beast or Plant creature with Intelligence 3 or less, or a natural plant, gains Intelligence 10 and one language the caster knows; a natural plant becomes a Plant creature that moves and senses, with statistics you choose (an Awakened Shrub or Awakened Tree, for instance). It is Charmed by the caster for 30 days or until the caster or its allies damage it, and then chooses its attitude toward the caster.',
  },
  'beast-sense': {
    rule: 'The caster perceives through the senses of a willing Beast it touched as well as through its own, and benefits from any special senses the Beast has.',
  },
  clairvoyance: {
    rule: 'An Invisible, intangible sensor appears within 1 mile, in a place the caster knows or an obvious one it does not (behind a door, around a corner), and stays there. The caster sees or hears through it as if it stood there (chosen at the casting), and a Bonus Action switches between the two. Whoever sees Invisible things sees a fist-sized glowing orb.',
  },
  clone: {
    rule: "The caster touches a creature or at least 1 cubic inch of its flesh, and an inert duplicate grows in the vessel: finished after 120 days, of the same age or younger, as the caster chooses. If the original dies after that, its soul, if free and willing, passes to the clone, which is the same creature with its personality, memories and abilities, and with none of its equipment. The original's remains cannot be revived after that.",
  },
  commune: {
    rule: 'The caster asks a deity or its proxy up to three questions that a yes or a no answers, and each answer is correct: "unclear" where the matter lies beyond the deity\'s knowledge, a short phrase where one word would mislead. Each casting after the first before a Long Rest has a cumulative 25 percent chance of no answer.',
  },
  'commune-with-nature': {
    rule: 'The caster learns three facts of its choosing about the land within 3 miles outdoors, or within 300 ft in caves and other natural underground places: where the settlements are; where the portals to other planes are; where one creature of Challenge Rating 10+ is that is a Celestial, Elemental, Fey, Fiend or Undead (your choice); the most common kind of plant, mineral or Beast (the caster picks which); or where the bodies of water are. It does nothing where building has replaced nature.',
  },
  'comprehend-languages': {
    rule: 'The caster understands the literal meaning of any language it hears or sees signed, and of writing whose surface it touches (about 1 minute a page). It decodes no symbols or secret messages, and gives the caster no words of its own in that language.',
  },
  'contact-other-plane': {
    rule: 'The caster makes a DC 15 Intelligence saving throw first. On a success it asks an otherworldly entity up to five questions before the spell ends, and you answer each with one word (yes, no, maybe, never, irrelevant, unclear), or with a short phrase where one word would mislead. On a failure it takes 6d6 Psychic damage and is Incapacitated until it finishes a Long Rest; Greater Restoration ends that.',
  },
  contingency: {
    rule: "The caster casts a second spell with it, of level 5 or lower, with a casting time of an action and able to target the caster, and spends the slots of both. That spell waits, and takes effect on the caster alone the first time the trigger the caster describes occurs, wanted or not; Contingency then ends. Only one can wait at a time, and it ends if the statuette leaves the caster's person.",
  },
  'continual-flame': {
    rule: 'A flame springs from an object touched: Bright Light for 20 ft and Dim Light for 20 ft more, with no heat and no fuel. It can be covered or hidden, but not smothered or quenched.',
  },
  'control-water': {
    rule: 'The caster rules the water in a Cube up to 100 ft on a side within 300 ft with one of four effects, and a Magic action on a later turn repeats it or picks another. Flood: standing water rises by up to 20 ft; in a large body of water a 20-ft wave crosses the area instead, carrying Huge or smaller vehicles along, each with a 25 percent chance to capsize. Part Water: a trench opens across the area with a wall of water on either side. Redirect Flow: flowing water in the area goes where the caster points, over obstacles and up walls. Whirlpool (the area must be at least 50 ft square and 25 ft deep): a creature in the water within 25 ft of it is pulled 10 ft toward it; one that enters it for the first time on a turn or ends its turn there makes a Strength saving throw and takes 2d8 Bludgeoning damage, or half on a success, and swims away only by taking an action and succeeding on a Strength (Athletics) check against the spell save DC.',
  },
  'control-weather': {
    rule: 'Outdoors only, and the spell ends early if the caster goes indoors. The caster takes hold of the weather within 5 miles: it moves precipitation, temperature or wind one stage up or down, and may turn the wind. A change takes 1d4 × 10 minutes to set in, and then the caster can change the weather again. Precipitation runs from clear over light clouds, overcast or ground fog and rain, hail or snow to torrential rain, driving hail or blizzard; temperature from heat wave over hot, warm, cool and cold to freezing; wind from calm over moderate wind, strong wind and gale to storm. When the spell ends, the weather slowly returns to normal.',
  },
  'create-or-destroy-water': {
    rule: 'The caster creates up to 10 gallons of clean water in an open container within 30 ft, or as rain in a 30-ft Cube that puts out exposed flames; or it destroys up to 10 gallons of water in an open container, or the fog in a 30-ft Cube. Each slot level above 1 adds 10 gallons, or 5 ft to the Cube.',
  },
  creation: {
    rule: 'An object of vegetable or mineral matter appears within 30 ft, no larger than a 5-ft Cube and of a form and material the caster has seen. It lasts by its material: vegetable matter 24 hours, stone or crystal 12 hours, precious metals 1 hour, gems 10 minutes, adamantine or mithral 1 minute (the shortest of them for a mixed object). Used as a Material component, it makes the other spell fail. The Cube grows by 5 ft for each slot level above 5.',
  },
  demiplane: {
    rule: "A shadowy Medium door appears on a flat solid surface the caster sees within 60 ft. It opens on a demiplane: an empty room 30 ft in each dimension, of wood or stone. When the spell ends the door vanishes; objects inside stay there, and so do creatures, unless they let themselves be shunted out through the door, landing Prone in the nearest unoccupied spaces. Each casting makes a new demiplane, or opens the door on one the caster made before or on another caster's whose nature and contents it knows.",
  },
  'detect-evil-and-good': {
    rule: 'The caster senses where every Aberration, Celestial, Elemental, Fey, Fiend and Undead within 30 ft of itself is, and whether and where the Hallow spell is active there. 1 ft of stone, dirt or wood, 1 inch of metal or a thin sheet of lead blocks it.',
  },
  'detect-magic': {
    rule: 'The caster senses magical effects within 30 ft of itself. With a Magic action it sees a faint aura around each visible creature or object there that bears magic, and learns the school of an effect a spell made. 1 ft of stone, dirt or wood, 1 inch of metal or a thin sheet of lead blocks it.',
  },
  'detect-poison-and-disease': {
    rule: 'The caster senses where poisons, poisonous or venomous creatures and magical contagions are within 30 ft of itself, and the kind of each. 1 ft of stone, dirt or wood, 1 inch of metal or a thin sheet of lead blocks it.',
  },
  'detect-thoughts': {
    rule: 'With the casting, and with a Magic action on later turns, the caster uses one of two effects. Sense Thoughts: it knows that thinking creatures (those that know a language or are telepathic) are within 30 ft of it, without reading them; 1 ft of stone, dirt or wood, 1 inch of metal or a thin sheet of lead blocks this. Read Thoughts: it learns what is most on the mind of one creature within 30 ft that it sees or has sensed. With a Magic action on its next turn it can probe deeper: the target makes a Wisdom saving throw; on a failure the caster discerns its reasoning, its emotions and something that looms large in its mind, and on a success the spell ends. Either way the target knows of the probing, and can take an action to make an Intelligence (Arcana) check against the spell save DC to end the spell.',
  },
  'disguise-self': {
    rule: 'The caster, with what it wears and carries, looks different: up to 1 ft shorter or taller, heavier or lighter, with the same arrangement of limbs. It is an illusion that does not hold up to touch. A creature that takes the Study action and succeeds on an Intelligence (Investigation) check against the spell save DC knows that the caster is disguised.',
  },
  divination: {
    rule: 'The caster asks a god or its servants one question about a goal, event or activity to occur within 7 days, and you give a truthful reply: a short phrase or a cryptic rhyme, which does not account for what might change the answer later. Each casting after the first before a Long Rest has a cumulative 25 percent chance of no answer.',
  },
  dream: {
    rule: 'The caster, or a willing creature it touches, enters a trance (Incapacitated, Speed 0) as the messenger to a creature the caster knows on the same plane. While the target sleeps, the messenger appears in its dreams, talks with it and shapes the dream, and the target remembers all of it; if the target is awake, the messenger knows and can wait. A terrifying messenger delivers no more than ten words, and the target makes a Wisdom saving throw: on a failure it gains nothing from its rest and takes 3d6 Psychic damage when it wakes.',
  },
  druidcraft: {
    rule: 'The caster makes one small effect of nature within 30 ft: a Tiny sign of the weather of the next 24 hours where it stands; a flower, a seed pod or a leaf bud that opens; a harmless sensory effect that fits in a 5-ft Cube (falling leaves, a breeze, an animal sound, a faint odor); or a candle, torch or campfire lit or snuffed out.',
  },
  elementalism: {
    rule: 'The caster makes one small effect within 30 ft: a breeze in a 5-ft Cube that stirs cloth and dust and closes open doors and shutters nobody holds; a thin shroud of dust or sand over a 5-ft square, or one word written in dirt or sand; a cloud of harmless embers and colored, scented smoke in a 5-ft Cube that lights candles, torches and lamps; a cool mist that dampens what is in a 5-ft Cube, or 1 cup of clean water; or dirt, sand, fire, smoke, mist or water that fits in a 1-ft Cube taking a crude shape for 1 hour.',
  },
  enthrall: {
    rule: "Creatures of the caster's choice that it sees within 60 ft make a Wisdom saving throw; any that the caster or its companions are fighting succeed by themselves. On a failure a creature has a -10 penalty to Wisdom (Perception) checks and to Passive Perception until the spell ends.",
  },
  etherealness: {
    rule: 'The caster steps into the Border Ethereal, where it overlaps the plane it left, and stays there for the duration. It moves in any direction (a foot up or down costs an extra foot) and sees the plane it left in gray, no farther than 60 ft. It affects and is affected only by what is on the Ethereal Plane: creatures elsewhere do not perceive it or reach it unless a feature lets them. When the spell ends it returns on the matching spot; if that is occupied, it is shunted to the nearest unoccupied space and takes Force damage equal to twice the feet it was moved. With a level 8+ slot, up to three willing creatures within 10 ft (the caster among them) for each level above 7. In a fight, it takes no part while it is away: no attack, spell or effect of the fight touches it, and it touches nothing there.',
  },
  fabricate: {
    rule: "Raw materials the caster sees within 120 ft become a product of the same material: a Large or smaller object (within a 10-ft Cube, or eight connected 5-ft Cubes), or a Medium or smaller one (within a 5-ft Cube) when it is of metal, stone or another mineral. Its quality is that of the materials. No creatures and no magic items; things that take great skill, such as weapons and armor, only with proficiency in the Artisan's Tools that make them.",
  },
  'feign-death': {
    rule: 'A willing creature touched falls into a trance that passes for death, to onlookers and to spells that check on it. It is Blinded and Incapacitated with a Speed of 0, has Resistance to all damage except Psychic, and has Immunity to the Poisoned condition.',
  },
  'find-the-path': {
    rule: 'The caster names a place it is familiar with on the same plane, and knows how far it is, in what direction it lies and, at every choice of paths on the way, which is the most direct. The spell fails for a destination that moves, one on another plane, or one that is not specific ("a green dragon\'s lair").',
  },
  'find-traps': {
    rule: 'The caster senses whether a trap is within 120 ft in its line of sight, and the general nature of its danger, but not where the trap is. A trap is anything made to cause damage or other danger (Alarm and Glyph of Warding among them), not a natural hazard such as a weak floor or a hidden sinkhole.',
  },
  'floating-disk': {
    rule: 'A disk of force 3 ft across floats 3 ft above the ground at a spot within 30 ft and holds up to 500 pounds; more weight ends the spell. It stays put while the caster is within 20 ft and otherwise follows to stay that close, over stairs and slopes but not across a change in elevation of 10 ft or more. The spell ends if the caster is more than 100 ft away.',
  },
  forbiddance: {
    rule: 'Up to 40,000 square feet of floor, to a height of 30 ft, are warded: nobody teleports into the area, enters it through a portal or reaches it by planar travel. Creatures of the types the caster picks (Aberrations, Celestials, Elementals, Fey, Fiends, Undead) take 5d10 Radiant or Necrotic damage (picked at the casting) when they enter the area for the first time on a turn or end their turn there, unless they speak the password the caster may set as they enter. Cast in the same place every day for 30 days, it lasts until dispelled.',
  },
  friends: {
    rule: 'One creature the caster sees within 10 ft makes a Wisdom saving throw; it succeeds by itself if it is not a Humanoid, if the caster is fighting it, or if the caster cast this spell on it within the last 24 hours. On a failure it is Charmed by the caster and friendly to it; the spell ends early if the target takes damage, or if the caster makes an attack roll, deals damage or forces anyone to make a saving throw. When it ends, the target knows that it was Charmed.',
  },
  gate: {
    rule: "A round portal, 5 to 20 ft across and turned as the caster likes, opens in an unoccupied space it sees within 60 ft and links it to a precise place on another plane, which is seen through it. Only its front lets anything through, and whatever passes appears in the nearest unoccupied space on the other side. A deity or another ruler of a plane can keep the portal from opening in its presence or its domain. The caster may speak the true name of a creature (no title or nickname): if that creature is on another plane, the portal opens beside it and brings it to the nearest unoccupied space on the caster's side. The caster has no power over it, and it acts as it sees fit: it might leave, attack or help.",
  },
  geas: {
    rule: 'A creature within 60 ft that the caster sees is ordered to do some service or to keep from some action. It makes a Wisdom saving throw (a success by itself if it cannot understand the command) or is Charmed for the duration, and takes 5d10 Psychic damage, no more than once a day, when it acts directly against the command. A command that means certain death ends the spell; so do Remove Curse, Greater Restoration and Wish.',
  },
  'gentle-repose': {
    rule: 'A corpse or other remains touched cannot decay and cannot become Undead, and the days under the spell do not count against the time limit of spells that raise the dead, such as Raise Dead.',
  },
  glibness: {
    rule: 'When the caster makes a Charisma check, it can replace the number it rolls with a 15. Whatever it says, magic that would determine whether it tells the truth finds it truthful.',
  },
  'glyph-of-warding': {
    rule: "Over an hour the caster inscribes a glyph on a surface or inside an object that closes; it covers no more than 10 ft across, breaks if moved more than 10 ft, and is noticed with a Wisdom (Perception) check against the spell save DC. The caster sets what triggers it (touching it, coming near, opening the object) and may spare creatures by type or by a password. Explosive Rune: each creature in a 20-ft-radius Sphere makes a Dexterity saving throw and takes 5d8 Acid, Cold, Fire, Lightning or Thunder damage (picked at the casting), or half on a success; 1d8 more for each slot level above 3. Spell Glyph: a prepared spell of the slot's level or lower that targets one creature or an area, cast into the glyph, takes effect on whoever triggers it, or around that creature. Triggered once, the glyph is gone.",
  },
  'guards-and-wards': {
    rule: 'Up to 2,500 square feet of floor, up to 20 ft high, are warded; the caster names who is unaffected and may set a password. Corridors fill with fog (Heavily Obscured), and at each branching a creature other than the caster has a 50 percent chance to believe it goes the opposite way. Doors are locked as by Arcane Lock, and up to ten of them look like plain wall. Stairs are filled with webs as by the Web spell, which regrow in 10 minutes. And one more effect: Dancing Lights in four corridors, Magic Mouth in two places, Stinking Cloud in two places, a constant Gust of Wind in one corridor or room, or a Suggestion that reaches whoever enters one 5-ft square. Dispel Magic ends one effect at a time, not the spell.',
  },
  hallow: {
    rule: 'After 24 hours of casting, an area of up to 60 ft radius around a point touched is holy or unholy ground. Aberrations, Celestials, Elementals, Fey, Fiends or Undead, as the caster chooses, cannot willingly enter it, and nobody in it is possessed, Charmed or Frightened by them. One extra effect is bound to it: Courage (no Frightened condition), Darkness, Daylight, Peaceful Rest (the dead buried there cannot become Undead), Extradimensional Interference (no teleportation or planar travel in or out), Fear (the Frightened condition), Resistance or Vulnerability to one damage type, Silence, or Tongues; where an effect is about creatures, it is about those of the types the caster chooses.',
  },
  'hallucinatory-terrain': {
    rule: 'Natural terrain in a 150-ft Cube within 300 ft looks, sounds and smells like another kind of natural terrain; structures, equipment and creatures in it do not change. It still feels as it is, so creatures that enter it are likely to notice, and one that takes the Study action and succeeds on an Intelligence (Investigation) check against the spell save DC sees the illusion as a vague image over the real ground.',
  },
  identify: {
    rule: 'Touching one object through the casting, the caster learns the properties of a magic item and how to use them, whether it needs Attunement, how many charges it has, and which spells affect it. Touching a creature instead tells which ongoing spells affect it.',
  },
  'illusory-script': {
    rule: 'What the caster writes reads normally to it and to the creatures it names; to all others it is an unintelligible script, or a text with another meaning, hand and language (one the caster knows). Truesight reads the hidden message; dispelling the spell erases both the script and the illusion.',
  },
  imprisonment: {
    rule: 'After a minute of casting, a creature the caster sees within 30 ft makes a Wisdom saving throw. On a success nothing happens and it is immune to this spell for 24 hours. On a failure it is imprisoned: it needs no air, food or drink and does not age, Divination spells cannot find or perceive it, and it cannot teleport. The caster picks the prison: Burial (a globe of force deep under the earth that nothing passes), Chaining (Restrained, and nothing can move it), Hedged Prison (a demiplane warded against teleportation and planar travel), Minimus Containment (1 inch tall inside an indestructible gem that only light passes) or Slumber (Unconscious, and it cannot be woken). The caster names at the casting an observable event that ends the spell, one you judge likely to happen within the next ten years. Dispel Magic ends it only when cast with a level 9 slot on the prison or on the statuette.',
  },
  'instant-summons': {
    rule: "The caster marks an object of 10 pounds or less, no longer than 6 ft, and its name is written invisibly on the sapphire. Later, a Magic action to speak the name and crush the sapphire brings the object to the caster's hand across any distance and any plane, and ends the spell. If a creature holds or carries the object, the caster learns instead who and where that creature is.",
  },
  knock: {
    rule: 'One object the caster sees within 60 ft that bars access (a door, a box, a chest, manacles, a padlock) is unlocked, unstuck or unbarred; if it has several locks, only one of them. Arcane Lock on it is suppressed for 10 minutes. A loud knock sounds from the object and is heard up to 300 ft away.',
  },
  'legend-lore': {
    rule: 'The caster names or describes a famous person, place or object, and you tell a brief summary of the significant lore about it: accurate, perhaps secret, perhaps in figurative language, and the more detailed the more the caster already knows. If the thing is not famous, the spell fails, to the sad notes of a trombone.',
  },
  'locate-animals-or-plants': {
    rule: 'The caster names or describes a kind of Beast, Plant creature or nonmagical plant, and learns the direction and distance to the nearest one within 5 miles, if there is one.',
  },
  'locate-creature': {
    rule: 'The caster names or describes a creature it knows, or a kind of creature it has seen within 30 ft at least once, and senses the direction to it while it is within 1,000 ft, and the direction it moves in. It does not find a creature in another form (under Polymorph or Flesh to Stone, for instance), and any thickness of lead in the way blocks it.',
  },
  'locate-object': {
    rule: 'The caster names an object it has seen within 30 ft at least once, or a kind of object, and senses the direction to it while it is within 1,000 ft, and the direction it moves in. Any thickness of lead in the way blocks it.',
  },
  'mage-hand': {
    rule: 'A spectral hand floats at a point within 30 ft. With the casting, and with a Magic action on later turns (which also moves it up to 30 ft), it manipulates an object, opens an unlocked door or container, stows or takes out an item, or pours out a vial. It cannot attack, activate magic items or carry more than 10 pounds, and it vanishes when it is more than 30 ft from the caster or the spell is cast again.',
  },
  'magic-circle': {
    rule: 'A Cylinder of 10 ft radius and 20 ft height stands at a point on the ground within 10 ft. Celestials, Elementals, Fey, Fiends or Undead, as the caster chooses, cannot willingly enter it by nonmagical means (by teleportation or planar travel only after a successful Charisma saving throw), have Disadvantage on attack rolls against targets inside it, and cannot possess, Charm or Frighten them. Cast in reverse, it keeps such a creature in and protects those outside. Each slot level above 3 adds 1 hour.',
  },
  'magic-jar': {
    rule: "The caster's soul leaves its body, which lies catatonic, and enters the container. From there its only action is to project itself up to 100 ft: back into its body, which ends the spell, or into a Humanoid it sees (not one warded by Protection from Evil and Good or Magic Circle), which makes a Charisma saving throw. On a failure the caster's soul takes that body and the target's soul is trapped in the container, Incapacitated; on a success the caster cannot try that creature again for 24 hours. In a host body the caster has the host's Hit Points, Hit Point Dice, Strength, Dexterity, Constitution, Speed and senses, and keeps its other statistics; a Magic action returns it to the container within 100 ft. If the host dies, the caster makes a Charisma saving throw against its own spell save DC to return to the container, or dies. If the container is destroyed or the spell ends, each soul returns to its own body if that is alive and within 100 ft, or the creature dies.",
  },
  'magic-mouth': {
    rule: "The caster places a message of 25 words or fewer in an object it sees within 30 ft that nobody else wears or carries, and sets what triggers it: something seen or heard within 30 ft of the object. A mouth then appears on the object and speaks the message in the caster's voice: once, or every time the trigger occurs (chosen at the casting).",
  },
  'magnificent-mansion': {
    rule: "A shimmering door, 5 ft wide and 10 ft tall, appears within 300 ft and leads to an extradimensional dwelling. The caster and the creatures it names at the casting enter while the door is open; the caster opens or closes it with no action from within 30 ft, and a closed door cannot be perceived. Inside: a floor plan of the caster's making of up to 50 contiguous 10-ft Cubes, clean and warm, with food for a nine-course banquet for 100 and a staff of 100 invulnerable servants that obey the caster and can harm nobody. What the spell made turns to smoke outside it. When the spell ends, whoever and whatever is inside is expelled to the unoccupied spaces nearest the entrance.",
  },
  'major-image': {
    rule: 'The image of an object, a creature or another visible thing, no larger than a 20-ft Cube, appears within 120 ft with fitting sounds, smells and temperature; it deals no damage and causes no conditions. A Magic action moves it within range, looking natural, and changes its sounds, as far as holding a conversation. Things pass through it, and a creature that takes the Study action and succeeds on an Intelligence (Investigation) check against the spell save DC sees through it. With a level 4+ slot it lasts until dispelled, without Concentration.',
  },
  'meld-into-stone': {
    rule: 'The caster steps into stone large enough to hold its body, with its equipment, and nothing nonmagical detects it there. Inside it sees nothing of the outside, hears with Disadvantage on Wisdom (Perception) checks, can cast spells on itself, and leaves where it entered by using 5 ft of movement, which ends the spell. If the stone is partly destroyed or reshaped so that the caster no longer fits, it is expelled Prone and takes 6d6 Force damage; if the stone is destroyed or transmuted, 50 Force damage.',
  },
  mending: {
    rule: 'One break or tear no larger than 1 ft in any dimension in an object touched is mended without a trace: a chain link, the two halves of a key, a torn cloak, a leaking wineskin. A magic item is repaired in body, but its magic is not restored.',
  },
  message: {
    rule: 'The caster points at a creature within 120 ft and whispers a message that only the target hears, and the target can whisper a reply that only the caster hears. It passes solid objects if the caster knows the target and knows that it is beyond them; magical silence, 1 ft of stone, metal or wood, or a thin sheet of lead blocks it.',
  },
  'minor-illusion': {
    rule: "The caster makes a sound or the image of an object within 30 ft; casting the spell again ends it. A sound is anything from a whisper to a scream, continuous or at times of the caster's choosing. An image is no larger than a 5-ft Cube, with no sound, light or smell, and things pass through it. A creature that takes the Study action and succeeds on an Intelligence (Investigation) check against the spell save DC knows it for an illusion, and it turns faint to that creature.",
  },
  'mirage-arcane': {
    rule: 'Terrain in an area up to 1 mile square that the caster sees looks, sounds, smells and feels like another sort of terrain; structures can be changed or added, but no creature is disguised, hidden or added. The illusion can be touched: it can make clear ground Difficult Terrain (or the reverse) or otherwise impede movement. A piece taken out of the area disappears. A creature with Truesight sees the true terrain, but still interacts physically with the illusion.',
  },
  'modify-memory': {
    rule: "One creature the caster sees within 30 ft makes a Wisdom saving throw, with Advantage if the caster is fighting it. On a failure it is Charmed and Incapacitated, unaware of its surroundings but able to hear the caster; damage, or another spell that targets it, ends this with no memory changed. The caster describes, in a language the target understands, how its memory of one event of the last 24 hours that lasted no more than 10 minutes changes: erased, recalled perfectly, altered in its details, or replaced by another. The change takes hold when the spell ends, if the description was finished; a memory too much against the creature's nature is dismissed as a bad dream (your call). Remove Curse or Greater Restoration restores the true memory. With a level 6 slot, an event of the last 7 days.",
  },
  'move-earth': {
    rule: 'The caster reshapes dirt, sand or clay in an area no larger than 40 ft on a side within 120 ft: it raises or lowers the ground, digs or fills a trench, raises or flattens a wall, forms a pillar, by no more than half the largest dimension of the area. Each change takes 10 minutes, as a rule too slow to trap or hurt creatures, and every 10 minutes the caster can pick a new area. It does not move natural stone or stonework; a structure left unstable might collapse.',
  },
  nondetection: {
    rule: 'A willing creature touched, or a place or an object no larger than 10 ft in any dimension, cannot be targeted by Divination spells or perceived through magical scrying sensors.',
  },
  passwall: {
    rule: 'A passage opens at a point the caster sees within 30 ft on a wooden, plaster or stone surface: up to 5 ft wide, 8 ft tall and 20 ft deep, and it makes nothing around it unstable. When it closes, whatever is still inside is put out safely into the nearest unoccupied space.',
  },
  'phantom-steed': {
    rule: 'A Large, horselike creature with saddle, bit and bridle appears on the ground within 30 ft for the caster or a creature it chooses to ride. It has the statistics of a Riding Horse with a Speed of 100 ft, and travels 13 miles in an hour. The spell ends early if the steed takes any damage; when it ends the steed fades over 1 minute, which gives the rider time to dismount.',
  },
  'planar-ally': {
    rule: 'An otherworldly being the caster knows of sends a Celestial, an Elemental or a Fiend loyal to it, which appears within 60 ft (the one asked for by name, or another: your choice). It is under no compulsion: the caster bargains with it, if they can communicate, for a service against payment, by guideline 100 GP a minute, 1,000 GP an hour or 10,000 GP a day (up to 10 days); half or nothing for a task after its own heart, half for one without danger, more for a perilous one. It returns to its plane when the task is done or the time is up, or at once when no price is agreed.',
  },
  'planar-binding': {
    rule: "A Celestial, an Elemental, a Fey or a Fiend that stays within 60 ft for the whole hour of the casting (as a rule, trapped in a reversed Magic Circle) makes a Charisma saving throw or is bound to serve the caster for the duration; a spell that summoned it lasts as long. It follows the caster's commands as well as it can, and twists them to its own ends if it is Hostile. With a level 6 slot the service lasts 10 days.",
  },
  'plane-shift': {
    rule: 'The caster and up to eight willing creatures who link hands in a circle are carried to another plane of existence. The caster names the destination in general terms (a city on the Elemental Plane of Fire, for instance) and they appear in or near it, as you decide. If the caster knows the sigil sequence of a teleportation circle on another plane, the spell can take them to that circle instead; those it has no room for appear in the closest unoccupied spaces beside it. The spell moves only the willing.',
  },
  'plant-growth': {
    rule: 'Cast with an action (Overgrowth): normal plants in a 100-ft-radius Sphere around a point within 150 ft grow thick, and every foot moved through them costs 4 ft of movement; the caster can leave out areas of any size. Cast over 8 hours (Enrichment): plants within half a mile yield twice the food for 365 days.',
  },
  prestidigitation: {
    rule: 'The caster makes one small effect within 10 ft: a harmless sensory effect (sparks, a puff of wind, faint music, an odd odor); a candle, torch or small campfire lit or snuffed out; an object of up to 1 cubic foot cleaned or soiled; up to 1 cubic foot of nonliving material chilled, warmed or flavored for 1 hour; a color, mark or symbol on an object or surface for 1 hour; or a worthless trinket or an illusory image that fits in the hand, until the end of its next turn. Up to three effects that last can be active at a time.',
  },
  'private-sanctum': {
    rule: 'A Cube 5 to 100 ft on a side within 120 ft is secured in any of these ways, chosen at the casting: no sound passes its edge; its edge looks dark and foggy and blocks vision, Darkvision too; no sensor of a Divination spell appears in it or passes its edge; creatures in it cannot be targeted by Divination spells; nothing teleports in or out; planar travel is blocked in it. Each slot level above 4 adds 100 ft to the side. Cast on the same spot every day for 365 days, it lasts until dispelled.',
  },
  'programmed-illusion': {
    rule: 'An illusion of an object, a creature or another visible thing, no larger than a 30-ft Cube, waits unseen within 120 ft until what the caster names is seen or heard within 30 ft of the area. It then plays what the caster scripted, sounds included, for up to 5 minutes, and lies dormant for 10 minutes before it can be set off again. Things pass through it, and a creature that takes the Study action and succeeds on an Intelligence (Investigation) check against the spell save DC sees through it.',
  },
  'project-image': {
    rule: 'An illusory copy of the caster appears at a place within 500 miles that the caster has seen before, whatever lies between. It looks and sounds like the caster but is intangible; if it takes any damage, it disappears and the spell ends. The caster sees and hears through it as if it stood there, and with a Magic action moves it up to 60 ft and makes it gesture, speak and behave as it likes. Things pass through it, which shows it for what it is; a creature that takes the Study action and succeeds on an Intelligence (Investigation) check against the spell save DC sees through it, and its sounds ring hollow to that creature.',
  },
  'purify-food-and-drink': {
    rule: 'Nonmagical food and drink in a 5-ft-radius Sphere centered on a point within 10 ft are rid of poison and rot.',
  },
  reincarnate: {
    rule: 'A Humanoid dead for no longer than 10 days, or a piece of one, gets a new body and its soul is called into it. Roll 1d10 for the species (1 roll again, 2 Dragonborn, 3 Dwarf, 4 Elf, 5 Gnome, 6 Goliath, 7 Halfling, 8 Human, 9 Orc, 10 Tiefling), or choose another playable one. The creature recalls its former life and keeps its capabilities, except that the traits of its new species replace those of the old.',
  },
  'rope-trick': {
    rule: 'One end of a rope touched rises until the rope hangs straight, and at its top an Invisible 3-by-5-ft portal opens into an extradimensional space that holds up to eight Medium or smaller creatures; the rope can be pulled in. No attack, spell or other effect passes in or out, but those inside see out through the portal. Whatever is inside drops out when the spell ends.',
  },
  scrying: {
    rule: 'The caster names a creature on the same plane, which makes a Wisdom saving throw against the spell: +5 if the caster only heard of it, -5 if it knows it well, and -2, -4 or -10 with a likeness, a possession or a part of its body. On a failure an Invisible sensor stays within 10 ft of the creature and the caster sees and hears through it; on a success nothing happens and the spell cannot be tried on that creature for 24 hours. A place the caster has seen can be named instead: the sensor stays there.',
  },
  'secret-chest': {
    rule: 'A chest touched (3 by 2 by 2 ft, up to 12 cubic feet of nonliving material) is hidden with its contents on the Ethereal Plane. A Magic action and a touch of its Tiny replica recalls it to within 5 ft of the caster, and the same sends it back. After 60 days there is a cumulative 5 percent chance each day that the spell ends; it also ends when it is cast again or the replica is destroyed, and a chest that is on the Ethereal Plane then stays there.',
  },
  seeming: {
    rule: "Each creature of the caster's choice that it sees within 30 ft looks different, body and equipment: up to 1 ft shorter or taller, heavier or lighter, with the same arrangement of limbs; an unwilling one makes a Charisma saving throw to be unaffected. It is an illusion that does not hold up to touch, and a creature that takes the Study action and succeeds on an Intelligence (Investigation) check against the spell save DC knows that a target is disguised.",
  },
  sending: {
    rule: 'A creature the caster has met, or one described to it by someone who has, hears a message of 25 words or fewer in its mind, at any distance, knows the sender if it knows the caster, and can answer at once in the same way. Across planes there is a 5 percent chance that the message does not arrive, and the caster knows. A creature that has received one can block the caster for 8 hours.',
  },
  sequester: {
    rule: 'An object or a willing creature touched has the Invisible condition and cannot be targeted by Divination spells, detected by magic or viewed remotely with magic. A creature is in suspended animation as well: it has the Unconscious condition, does not age and needs no food, water or air. The caster can set a condition that ends the spell early, which must occur or be visible within 1 mile of the target. The spell also ends if the target takes any damage.',
  },
  'silent-image': {
    rule: 'The image of an object, a creature or another visible thing, no larger than a 15-ft Cube, appears within 60 ft: sight alone, with no sound or smell. A Magic action moves it within range, looking natural. Things pass through it, and a creature that takes the Study action and succeeds on an Intelligence (Investigation) check against the spell save DC sees through it.',
  },
  simulacrum: {
    rule: "After 12 hours of casting, during which the creature stays within 10 ft, a pile of ice or snow of its size becomes a simulacrum of one Beast or Humanoid. It is a creature with the game statistics the original had at the casting, except that it is a Construct, its Hit Point maximum is half as much and it cannot cast this spell. It is Friendly to the caster and those the caster names, obeys the caster and acts on the caster's turn in combat. It gains no levels and takes no Short or Long Rests; its Hit Points come back only by repair during the caster's Long Rest, for 100 GP of components a Hit Point, while it stays within 5 ft. At 0 Hit Points it melts away, and casting the spell again destroys the one before. You play it: it is not among the creatures the game keeps for the caster.",
  },
  'speak-with-animals': {
    rule: 'The caster understands Beasts and talks with them, and can use the Influence action on them. A Beast can at the least tell of nearby places and monsters and of what it perceived in the past day.',
  },
  'speak-with-dead': {
    rule: 'A corpse within 10 ft that has a mouth answers up to five questions. It knows only what it knew in life, answers briefly, cryptically or with repetition, and owes no truth to an enemy; it learns nothing new and cannot guess at the future. The spell fails on what was Undead when it died, and on a corpse it was cast on within the past 10 days.',
  },
  'speak-with-plants': {
    rule: 'Plants in a 30-ft Emanation that stays where it was cast gain limited sentience: they tell the caster of the events of the past day there (creatures that passed, the weather) and follow simple commands, moving branches and tendrils but not their roots. The caster can turn Difficult Terrain made by plants into ordinary terrain or the reverse, and talks with Plant creatures there as if they shared a language.',
  },
  // No climbing in the engine: where a wall or a ceiling can be walked is the GM's to tell.
  'spider-climb': {
    rule: 'One willing creature touched walks up walls and across ceilings with its hands free, and has a Climb Speed equal to its Speed. With a level 3+ slot, one more creature for each level above 2.',
  },
  'stone-shape': {
    rule: 'A stone object of Medium size or smaller, or a section of stone no more than 5 ft in any dimension, takes the shape the caster wants: a weapon, a statue, a coffer, a passage through a wall 5 ft thick, a door sealed in its frame. Up to two hinges and a latch, and no finer mechanics.',
  },
  // A level 5 spell of the Ranger alone: no character of the levels the game plays has a slot for it yet (a Ranger gets one at level 17).
  'swift-quiver': {
    rule: 'When the spell is cast, and as a Bonus Action on each later turn until it ends, the caster makes two attacks with a weapon that shoots Arrows or Bolts. The spell supplies the ammunition, which is spent as it is shot.',
  },
  symbol: {
    rule: 'The caster inscribes a glyph up to 10 ft across on a surface, or within an object that can be closed (moved more than 10 ft, the glyph breaks). It is noticed with a Wisdom (Perception) check against the spell save DC. The caster sets the trigger (touching or stepping on it, coming within a distance, opening the object, seeing the glyph), can narrow it to creature types and exempt those who say a password, and picks one effect. Once triggered the glyph glows for 10 minutes, filling a 60-ft-radius Sphere with Dim Light, and then the spell ends: each creature in the Sphere then, and each that enters it for the first time on a turn or ends its turn there, is targeted, once a turn. Death: Constitution save, 10d10 Necrotic damage, half on a success. Discord: Wisdom save or for 1 minute it argues with others, cannot communicate meaningfully and has Disadvantage on attack rolls and ability checks. Fear: Wisdom save or Frightened for 1 minute, moving at least 30 ft away from the glyph on each of its turns if it can. Pain: Constitution save or Incapacitated for 1 minute. Sleep: Wisdom save or Unconscious for 10 minutes, until it takes damage or someone takes an action to wake it. Stunning: Wisdom save or Stunned for 1 minute.',
  },
  'tashas-bubbling-cauldron': {
    rule: "A cauldron appears in an empty space on the ground within 5 ft and cannot be moved. Its liquid is a Common or Uncommon potion the caster picks (a Potion of Healing, for instance), and the caster or an ally draws one such potion from it with a Bonus Action, as many as the caster's spellcasting ability modifier (at least 1); the last one ends the spell. Put each potion drawn in the pack of whoever drew it; those nobody has drunk are lost when the caster casts the spell again.",
  },
  'telepathic-bond': {
    rule: 'Up to eight willing creatures within 30 ft are linked: each speaks to all the others in thought, shared language or not, over any distance on the same plane. A creature that can communicate in no language is not affected.',
  },
  telepathy: {
    rule: 'The caster links its mind with a willing creature it is familiar with, anywhere on the same plane of existence; the spell ends if they are no longer on the same plane. Until then the two share words, images, sounds and other sensory messages at once. The target knows who it is in contact with, and understands what the caster sends.',
  },
  teleport: {
    rule: 'The caster and up to eight willing creatures it sees within 10 ft, or one Large or smaller object it sees there that no unwilling creature holds, are carried to a destination the caster knows on the same plane. You roll 1d100 by how well it knows the place. A permanent circle whose sigil sequence it knows, or with an object taken from the place within the last six months: on target. Very familiar (visited often, studied, or in sight): 01-05 mishap, 06-13 similar area, 14-24 off target, 25-00 on target. Seen casually: 01-33, 34-43, 44-53, 54-00. Viewed once or described: 01-43, 44-53, 54-73, 74-00. A place that does not exist: 01-50 mishap, 51-00 similar area. Mishap: everyone takes 3d10 Force damage and you roll again. Similar area: they appear in the closest place that looks or feels like the destination. Off target: 2d12 miles from it, in a direction a d8 picks (1 east, then clockwise to 8 northeast).',
  },
  'teleportation-circle': {
    rule: "The caster draws a 5-ft-radius circle linked to a permanent teleportation circle on the same plane whose sigil sequence it knows. A portal stands in it until the end of the caster's next turn, and any creature that enters appears within 5 ft of the destination circle. From when it first can cast the spell the caster knows two sequences on the Material Plane, of your choosing, and it commits a new one to memory by studying it for 1 minute. Cast in the same place every day for 365 days, it makes a permanent circle.",
  },
  thaumaturgy: {
    rule: "The caster makes one small wonder within 30 ft: its eyes look different for 1 minute; its voice booms up to three times as loud for 1 minute, with Advantage on Charisma (Intimidation) checks; flames flicker, brighten, dim or change color for 1 minute; an unlocked door or window flies open or slams shut; a sound comes from a point of its choice (thunder, a raven's cry, whispers); or harmless tremors shake the ground for 1 minute. Up to three of the 1-minute effects can be active at a time.",
  },
  'tiny-hut': {
    rule: 'A 10-ft Emanation around the caster stays where it was cast; the spell fails if it cannot hold every creature in its area. Creatures and objects inside at the casting pass through it freely, and all others are barred; spells of level 3 or lower cannot be cast through it or reach into it. Inside it is dry and comfortable, in Dim Light or Darkness as the caster wishes; from outside it is opaque, from inside transparent. It ends if the caster leaves it or casts it again.',
  },
  tongues: {
    rule: 'The creature touched understands every spoken or signed language it hears or sees, and when it speaks or signs, every creature that knows at least one language and hears or sees it understands.',
  },
  'transport-via-plants': {
    rule: 'A Large or larger plant within 10 ft is linked to another plant on the same plane that the caster has seen or touched before, at any distance. Until the spell ends, any creature steps into the first and out of the second by using 5 ft of movement.',
  },
  'tree-stride': {
    rule: 'Once on each of its turns the caster enters a living tree at least its own size by using 5 ft of movement, knows where every tree of the same kind within 500 ft is, and passes into one of them or steps back out, appearing within 5 ft of that tree for another 5 ft of movement. It must end each turn outside a tree.',
  },
  tsunami: {
    rule: "A wall of water up to 300 ft long, 300 ft high and 50 ft thick rises at a point within 1 mile. Each creature in it makes a Strength saving throw: 6d10 Bludgeoning damage, or half as much on a success. At the start of each of the caster's turns the wall and the creatures in it move 50 ft away from the caster; a Huge or smaller creature in the wall, or in a space it enters, makes a Strength saving throw or takes 5d10 Bludgeoning damage, once a round. At the end of each turn the wall is 50 ft lower and its later damage 1d10 less; at 0 ft the spell ends. A creature caught in the wall swims, and needs a successful Strength (Athletics) check against the spell save DC to move at all.",
  },
  'unseen-servant': {
    rule: 'An Invisible, mindless, Medium force appears on the ground within 60 ft: AC 10, 1 Hit Point, Strength 2, and it cannot attack. With a Bonus Action the caster has it move up to 15 ft and interact with an object: the simple tasks of a human servant (fetching, cleaning, mending, lighting fires, serving food), which it carries on with until done. The spell ends if it drops to 0 Hit Points or a task would take it more than 60 ft from the caster.',
  },
  'water-walk': {
    rule: 'Up to ten willing creatures within 30 ft move across any liquid surface (water, acid, mud, snow, quicksand, lava) as if it were harmless solid ground; the heat of lava can still burn. Passing from the surface into the liquid or back takes a Bonus Action, but a creature that falls into the liquid passes through the surface.',
  },
  'wind-walk': {
    rule: 'The caster and up to ten willing creatures within 30 ft turn into wisps of cloud: a Fly Speed of 300 ft with hovering, Immunity to the Prone condition, and Resistance to Bludgeoning, Piercing and Slashing damage. In that form a creature can only Dash, or take a Magic action to begin turning back, which takes 1 minute of being Stunned; turning into cloud again takes the same. A creature flying as cloud when the spell ends descends 60 ft a round for 1 minute and lands safely, and falls the rest of the way if it has not landed by then.',
  },
  wish: {
    rule: "The caster speaks a wish aloud and reality bends to it. Duplicating another spell of level 8 or lower needs none of that spell's requirements, costly components included, and costs the caster nothing more; in a fight the engine does that for the spells it resolves (the spell is offered through Wish), and you resolve the others here. Anything else is yours to rule and brings the stress below. The rules name these wishes: an object worth up to 25,000 GP that is no magic item, no more than 300 ft in any dimension, on the ground in a space the caster sees; the caster and up to twenty creatures it sees regain all Hit Points and are rid of everything Greater Restoration ends; up to ten creatures it sees gain permanent Resistance to one damage type; up to ten creatures it sees are immune to one spell or magical effect for 8 hours; the caster trades one of its feats for another it qualifies for; one die roll of the last round is rolled again, with Advantage or Disadvantage if the caster likes, and the caster picks which result stands. For any other wish the caster states it as precisely as it can and you decide: the greater the wish, the likelier it fails, comes true only in part, or turns on its wording. The stress of any wish but a duplicated spell: until its next Long Rest the caster takes 1d10 Necrotic damage per spell level each time it casts a spell, which nothing reduces or prevents; its Strength is 3 for 2d4 days, 2 days fewer for each day spent resting; and there is a 33 percent chance it can never cast Wish again.",
  },
  'word-of-recall': {
    rule: 'The caster and up to five willing creatures within 5 ft of it teleport to the sanctuary the caster designated earlier by casting this spell there (a temple, for instance), and appear in the nearest unoccupied space to that spot. Without a sanctuary the spell does nothing.',
  },
  'zone-of-truth': {
    rule: 'In a 15-ft-radius Sphere centered on a point within 60 ft, a creature that enters for the first time on a turn or starts its turn there makes a Charisma saving throw; on a failure it cannot speak a deliberate lie while inside, and the caster knows which creatures failed. A creature knows of the spell and can stay evasive or silent, but what it says is true.',
  },
};

/**
 * The line the GM reads when a spell of the story is cast: its name, how long
 * it lasts and what it asks for (from the rule data), and what it does (from
 * `UTILITY_SPELLS`). Undefined for a spell that has no record there.
 */
export function spellRule(spell: SpellInfo): string | undefined {
  const record = UTILITY_SPELLS[spell.index];
  if (!record) return undefined;
  const cost = componentCost(spell.material);
  const terms = [
    ...(spell.concentration ? ['Concentration'] : []),
    ...(spell.duration && !/^instantaneous$/i.test(spell.duration) ? [spell.duration] : []),
    ...(cost ? [`Material components worth ${cost.gp} GP${cost.spent ? (cost.spent === cost.gp ? ', consumed' : `, ${cost.spent} GP of them consumed`) : ''}`] : []),
  ];
  return `${spell.name}${terms.length > 0 ? ` (${terms.join(', ')})` : ''}: ${record.rule}`;
}
