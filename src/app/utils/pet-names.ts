/**
 * Name ideas for a new puppy or kitten: popular US pet names, split by sex.
 * Kept in code (no API call) so the "Suggest" button answers instantly and offline.
 */

export type PetSex = 'Male' | 'Female';

export const BOY_NAMES: readonly string[] = [
  'Max', 'Charlie', 'Cooper', 'Milo', 'Buddy', 'Rocky', 'Bear', 'Teddy', 'Duke', 'Leo',
  'Tucker', 'Oliver', 'Bentley', 'Jack', 'Winston', 'Murphy', 'Louie', 'Zeus', 'Toby', 'Bruno',
  'Finn', 'Gus', 'Jax', 'Moose', 'Ollie', 'Archie', 'Hank', 'Ziggy', 'Rusty',
  'Otis', 'Apollo', 'Benny', 'Boomer', 'Brody', 'Buster', 'Chase', 'Chester',
  'Dexter', 'Diesel', 'Ozzy', 'George', 'Gizmo', 'Henry', 'Hudson', 'Jasper', 'Kobe', 'Koda',
  'Maverick', 'Ranger', 'Oscar', 'Peanut', 'Remy', 'Rex', 'Rocco', 'Sarge', 'Simba', 'Sonny',
  'Thor', 'Tank', 'Tyson', 'Walter', 'Wally', 'Yogi', 'Ace', 'Atlas', 'Axel', 'Baxter',
  'Beau', 'Bandit', 'Bowie', 'Brutus', 'Bubba', 'Captain', 'Cash', 'Champ', 'Cody', 'Copper',
  'Dash', 'Denver', 'Dozer', 'Elvis', 'Fritz', 'Gunner', 'Hercules', 'Hunter', 'Jake', 'Jethro',
  'Leroy', 'Loki', 'Mac', 'Mason', 'Monty', 'Nacho', 'Parker', 'Porter', 'Prince',
  'Ralph', 'Rambo', 'Reggie', 'Rufus', 'Sammy', 'Shadow', 'Smokey', 'Sparky', 'Spike', 'Tater',
  'Theo', 'Tiger', 'Titan', 'Tobias', 'Tonka', 'Waffles', 'Wilson', 'Wrigley', 'Arlo', 'Bodhi',
  'Chewy', 'Colt', 'Dodger', 'Gatsby', 'Hamlet', 'Huck', 'Jagger', 'Kirby', 'Levi', 'Mojo',
  'Nash', 'Ned', 'Ringo', 'Rocket', 'Rowdy', 'Rudy', 'Sully',
];

export const GIRL_NAMES: readonly string[] = [
  'Bella', 'Luna', 'Lucy', 'Daisy', 'Lola', 'Sadie', 'Molly', 'Stella', 'Maggie', 'Chloe',
  'Penny', 'Zoey', 'Nala', 'Rosie', 'Ruby', 'Gracie', 'Ellie', 'Mia', 'Piper', 'Callie',
  'Abby', 'Lily', 'Roxy', 'Willow', 'Sophie', 'Millie', 'Lulu', 'Winnie', 'Hazel', 'Olive',
  'Honey', 'Dixie', 'Ginger', 'Annie', 'Athena', 'Belle', 'Bonnie', 'Cleo', 'Cookie', 'Dolly',
  'Emma', 'Fiona', 'Georgia', 'Goldie', 'Holly', 'Ivy', 'Izzy', 'Josie', 'Juno', 'Layla',
  'Lexi', 'Lady', 'Maple', 'Maya', 'Minnie', 'Missy', 'Nellie', 'Nova', 'Paisley', 'Peaches',
  'Pearl', 'Poppy', 'Princess', 'Sasha', 'Shelby', 'Sugar', 'Sunny', 'Tilly', 'Trixie',
  'Violet', 'Zara', 'Addie', 'Aspen', 'Bea', 'Blossom', 'Brandy', 'Bree', 'Candy', 'Clementine',
  'Cocoa', 'Darla', 'Delilah', 'Ella', 'Etta', 'Fern', 'Flora', 'Gigi', 'Hattie',
  'Ivory', 'Jasmine', 'Jolene', 'Kiki', 'Kira', 'Lacey', 'Lottie', 'Mabel', 'Macy',
  'Marigold', 'Matilda', 'Mimi', 'Misty', 'Mocha', 'Nola', 'Opal', 'Pippa', 'Polly', 'Precious',
  'Queenie', 'Raven', 'Reba', 'Sable', 'Sandy', 'Stormy', 'Tessa', 'Tinkerbell',
  'Waverly', 'Wren', 'Xena', 'Yuki', 'Zelda', 'Zuri', 'Birdie', 'Dottie', 'Elsie', 'Ginny',
  'Hallie', 'Loretta', 'Lyla', 'Margo', 'Pixie', 'Sassy', 'Sienna', 'Tootsie',
];

/** Short second names that make Southern-style double names: "Billy Joe", "Rosie Mae". */
export const BOY_SECOND_NAMES: readonly string[] = [
  'Joe', 'Bob', 'Ray', 'Lee', 'Jack', 'Jay', 'Earl', 'Dean', 'Wayne', 'Gene', 'Boone', 'Cash', 'Beau', 'Duke',
];

export const GIRL_SECOND_NAMES: readonly string[] = [
  'Mae', 'Lou', 'Belle', 'Rose', 'Ann', 'Jo', 'Jean', 'Grace', 'Faye', 'June', 'Kate', 'Lynn', 'Sue', 'Pearl',
];

/** Billy-style first names that pair well with a second name. */
const BOY_DOUBLE_FIRSTS: readonly string[] = ['Billy', 'Bobby', 'Jimmy', 'Johnny', 'Tommy', 'Willie', 'Eddie', 'Jesse', 'Bubba', 'Buddy', 'Sonny', 'Jack'];
const GIRL_DOUBLE_FIRSTS: readonly string[] = ['Rosie', 'Daisy', 'Lily', 'Ella', 'Annie', 'Lucy', 'Sadie', 'Molly', 'Lulu', 'Betty', 'Peggy', 'Callie'];

/** Share of suggestions that are double names. */
const DOUBLE_NAME_CHANCE = 0.25;

function pick<T>(list: readonly T[], random: () => number): T {
  return list[Math.floor(random() * list.length) % list.length];
}

function candidate(sex: PetSex, random: () => number): string {
  const boy = sex === 'Male';
  if (random() < DOUBLE_NAME_CHANCE) {
    const first = pick(boy ? BOY_DOUBLE_FIRSTS : GIRL_DOUBLE_FIRSTS, random);
    let second = pick(boy ? BOY_SECOND_NAMES : GIRL_SECOND_NAMES, random);
    if (second === first) second = boy ? 'Joe' : 'Mae';
    return `${first} ${second}`;
  }
  return pick(boy ? BOY_NAMES : GIRL_NAMES, random);
}

/**
 * A random name for a boy or a girl, sometimes a double name.
 * Never returns `current` again, so each click shows a new name.
 */
export function suggestPetName(sex: PetSex, current?: string | null, random: () => number = Math.random): string {
  const previous = (current || '').trim().toLowerCase();
  let name = candidate(sex, random);
  for (let i = 0; i < 10 && name.toLowerCase() === previous; i++) {
    name = candidate(sex, random);
  }
  return name;
}

/** "boy" or "girl", for button and hint copy. */
export function sexWord(sex: PetSex): 'boy' | 'girl' {
  return sex === 'Male' ? 'boy' : 'girl';
}

export function isPetSex(value: unknown): value is PetSex {
  return value === 'Male' || value === 'Female';
}
