import "dotenv/config";
import { fileURLToPath } from "node:url";
import { connectDb, disconnectDb } from "./db.js";
import { Movie, User, Review, Joke } from "./models.js";

const movies = [
  { title: "Inception", year: 2010, genre: "sci-fi", rating: 8.8, director: "Christopher Nolan", description: "A thief who steals secrets through dreams is given the job of planting an idea instead." },
  { title: "Interstellar", year: 2014, genre: "sci-fi", rating: 8.7, director: "Christopher Nolan", description: "Explorers travel through a wormhole to find a new home for humanity." },
  { title: "The Matrix", year: 1999, genre: "sci-fi", rating: 8.7, director: "Lana Wachowski, Lilly Wachowski", description: "A hacker learns the world he lives in is a simulation." },
  { title: "Blade Runner 2049", year: 2017, genre: "sci-fi", rating: 8.0, director: "Denis Villeneuve", description: "A young blade runner uncovers a secret that could plunge society into chaos." },
  { title: "Arrival", year: 2016, genre: "sci-fi", rating: 7.9, director: "Denis Villeneuve", description: "A linguist tries to communicate with aliens who have landed on Earth." },
  { title: "Dune", year: 2021, genre: "sci-fi", rating: 8.0, director: "Denis Villeneuve", description: "A noble family gets caught in a war over the most valuable planet in the galaxy." },
  { title: "The Dark Knight", year: 2008, genre: "action", rating: 9.0, director: "Christopher Nolan", description: "Batman faces the Joker, a criminal who wants to plunge Gotham into anarchy." },
  { title: "Mad Max: Fury Road", year: 2015, genre: "action", rating: 8.1, director: "George Miller", description: "A woman rebels against a tyrant in a post-apocalyptic desert." },
  { title: "John Wick", year: 2014, genre: "action", rating: 7.4, director: "Chad Stahelski", description: "A retired hitman comes back for revenge." },
  { title: "Gladiator", year: 2000, genre: "action", rating: 8.5, director: "Ridley Scott", description: "A betrayed Roman general fights his way back as a gladiator." },
  { title: "The Shawshank Redemption", year: 1994, genre: "drama", rating: 9.3, director: "Frank Darabont", description: "Two prisoners build a friendship over many years in prison." },
  { title: "Forrest Gump", year: 1994, genre: "drama", rating: 8.8, director: "Robert Zemeckis", description: "A kind man with a low IQ ends up at the center of big moments in history." },
  { title: "Fight Club", year: 1999, genre: "drama", rating: 8.8, director: "David Fincher", description: "An office worker and a soap maker start an underground fight club." },
  { title: "Whiplash", year: 2014, genre: "drama", rating: 8.5, director: "Damien Chazelle", description: "A young drummer is pushed to his limits by a harsh teacher." },
  { title: "The Godfather", year: 1972, genre: "crime", rating: 9.2, director: "Francis Ford Coppola", description: "The aging head of a crime family hands control to his reluctant son." },
  { title: "Pulp Fiction", year: 1994, genre: "crime", rating: 8.9, director: "Quentin Tarantino", description: "Several stories of crime in Los Angeles cross paths." },
  { title: "Parasite", year: 2019, genre: "thriller", rating: 8.5, director: "Bong Joon Ho", description: "A poor family schemes its way into working for a rich one." },
  { title: "Se7en", year: 1995, genre: "thriller", rating: 8.6, director: "David Fincher", description: "Two detectives hunt a serial killer who uses the seven deadly sins." },
  { title: "Get Out", year: 2017, genre: "horror", rating: 7.8, director: "Jordan Peele", description: "A man visits his girlfriend's family and finds something very wrong." },
  { title: "The Shining", year: 1980, genre: "horror", rating: 8.4, director: "Stanley Kubrick", description: "A family looks after an isolated hotel for the winter." },
  { title: "A Quiet Place", year: 2018, genre: "horror", rating: 7.5, director: "John Krasinski", description: "A family must live in silence to hide from creatures that hunt by sound." },
  { title: "Superbad", year: 2007, genre: "comedy", rating: 7.6, director: "Greg Mottola", description: "Two high school friends try to make the most of their last weeks together." },
  { title: "The Grand Budapest Hotel", year: 2014, genre: "comedy", rating: 8.1, director: "Wes Anderson", description: "A hotel concierge and his lobby boy get caught up in a stolen painting." },
  { title: "Spirited Away", year: 2001, genre: "animation", rating: 8.6, director: "Hayao Miyazaki", description: "A girl gets trapped in a world of spirits and has to save her parents." },
  { title: "Toy Story", year: 1995, genre: "animation", rating: 8.3, director: "John Lasseter", description: "A cowboy doll feels threatened by a new space ranger toy." },
  { title: "Coco", year: 2017, genre: "animation", rating: 8.4, director: "Lee Unkrich", description: "A boy who dreams of music ends up in the Land of the Dead." },
  { title: "The Lord of the Rings: The Fellowship of the Ring", year: 2001, genre: "fantasy", rating: 8.9, director: "Peter Jackson", description: "A hobbit sets out to destroy a powerful ring." },
  { title: "Pan's Labyrinth", year: 2006, genre: "fantasy", rating: 8.2, director: "Guillermo del Toro", description: "A girl escapes into a dark fairy tale world during the Spanish civil war." },
  { title: "La La Land", year: 2016, genre: "romance", rating: 8.0, director: "Damien Chazelle", description: "A jazz musician and an actress fall in love in Los Angeles." },
  { title: "Before Sunrise", year: 1995, genre: "romance", rating: 8.1, director: "Richard Linklater", description: "Two strangers meet on a train and spend one night in Vienna." },
  { title: "Indiana Jones: Raiders of the Lost Ark", year: 1981, genre: "adventure", rating: 8.4, director: "Steven Spielberg", description: "An archaeologist races the Nazis to find the Ark of the Covenant." },
  { title: "Jurassic Park", year: 1993, genre: "adventure", rating: 8.2, director: "Steven Spielberg", description: "A theme park with cloned dinosaurs goes very wrong." },
];

const users = [
  { name: "Alice Johnson", email: "alice@example.com", age: 28, favorite_genre: "sci-fi" },
  { name: "Bob Smith", email: "bob@example.com", age: 34, favorite_genre: "action" },
  { name: "Carla Gomez", email: "carla@example.com", age: 22, favorite_genre: "romance" },
  { name: "David Lee", email: "david@example.com", age: 19, favorite_genre: "horror" },
  { name: "Emma Brown", email: "emma@example.com", age: 41, favorite_genre: "drama" },
  { name: "Frank Miller", email: "frank@example.com", age: 25, favorite_genre: "crime" },
  { name: "Grace Kim", email: "grace@example.com", age: 31, favorite_genre: "animation" },
  { name: "Hassan Ali", email: "hassan@example.com", age: 27, favorite_genre: "thriller" },
  { name: "Isla Novak", email: "isla@example.com", age: 23, favorite_genre: "comedy" },
  { name: "Jack Wilson", email: "jack@example.com", age: 52, favorite_genre: "adventure" },
  { name: "Kenji Sato", email: "kenji@example.com", age: 36, favorite_genre: "fantasy" },
  { name: "Lina Haddad", email: "lina@example.com", age: 20, favorite_genre: "sci-fi" },
];

// [movie title, user email, rating, comment]
const reviews = [
  ["Inception", "alice@example.com", 10, "Still thinking about the ending."],
  ["Inception", "bob@example.com", 8, "Great action, a bit confusing."],
  ["Interstellar", "alice@example.com", 9, "The docking scene is unreal."],
  ["Interstellar", "lina@example.com", 10, "Made me cry, the music is amazing."],
  ["The Matrix", "hassan@example.com", 9, "Changed action movies forever."],
  ["The Dark Knight", "bob@example.com", 10, "Best villain ever."],
  ["The Dark Knight", "frank@example.com", 9, "Heath Ledger is incredible."],
  ["Mad Max: Fury Road", "bob@example.com", 9, "Two hours of pure adrenaline."],
  ["The Shawshank Redemption", "emma@example.com", 10, "A perfect movie."],
  ["Forrest Gump", "emma@example.com", 8, "Sweet and funny."],
  ["The Godfather", "frank@example.com", 10, "A classic for a reason."],
  ["Pulp Fiction", "frank@example.com", 9, "The dialogue is so good."],
  ["Parasite", "hassan@example.com", 10, "Didn't see that twist coming."],
  ["Se7en", "hassan@example.com", 8, "Dark but brilliant."],
  ["Get Out", "david@example.com", 9, "Creepy and smart."],
  ["The Shining", "david@example.com", 8, "Here's Johnny!"],
  ["A Quiet Place", "david@example.com", 7, "Very tense, I barely breathed."],
  ["Superbad", "isla@example.com", 8, "So many quotable lines."],
  ["The Grand Budapest Hotel", "isla@example.com", 9, "Every frame looks like a painting."],
  ["Spirited Away", "grace@example.com", 10, "Pure magic."],
  ["Coco", "grace@example.com", 9, "Bring tissues."],
  ["The Lord of the Rings: The Fellowship of the Ring", "kenji@example.com", 10, "Epic in every way."],
  ["Pan's Labyrinth", "kenji@example.com", 8, "Beautiful and scary."],
  ["La La Land", "carla@example.com", 9, "The ending hurt."],
  ["Before Sunrise", "carla@example.com", 8, "Just two people talking and it works."],
  ["Jurassic Park", "jack@example.com", 9, "Still holds up."],
  ["Indiana Jones: Raiders of the Lost Ark", "jack@example.com", 10, "The best adventure movie."],
  ["Dune", "lina@example.com", 8, "Huge and gorgeous, can't wait for part two."],
];

// saved jokes, used when the joke api is down
const jokes = [
  { text: "I'm afraid for the calendar. Its days are numbered.", category: "dad" },
  { text: "Why do fathers take an extra pair of socks when they go golfing? In case they get a hole in one!", category: "dad" },
  { text: "I only know 25 letters of the alphabet. I don't know y.", category: "dad" },
  { text: "What do you call a fake noodle? An impasta.", category: "dad" },
  { text: "Why do programmers prefer dark mode? Because light attracts bugs.", category: "programming" },
  { text: "How many programmers does it take to change a light bulb? None, that's a hardware problem.", category: "programming" },
  { text: "I told my computer I needed a break, and it said no problem, it would go to sleep.", category: "programming" },
  { text: "Why did the developer go broke? Because he used up all his cache.", category: "programming" },
  { text: "What do you call a dog magician? A labracadabrador.", category: "general" },
  { text: "Why don't eggs tell jokes? They'd crack each other up.", category: "general" },
  { text: "What did the ocean say to the beach? Nothing, it just waved.", category: "general" },
  { text: "Why did the scarecrow win an award? Because he was outstanding in his field.", category: "general" },
];

export async function seedDatabase() {
  await Promise.all([Movie.deleteMany({}), User.deleteMany({}), Review.deleteMany({}), Joke.deleteMany({ source: "seed" })]);

  const movieDocs = await Movie.insertMany(movies);
  const userDocs = await User.insertMany(users);

  const movieIds = Object.fromEntries(movieDocs.map((m) => [m.title, m._id]));
  const userIds = Object.fromEntries(userDocs.map((u) => [u.email, u._id]));

  const reviewDocs = await Review.insertMany(
    reviews.map(([title, email, rating, comment], i) => ({
      movie_id: movieIds[title],
      user_id: userIds[email],
      rating,
      comment,
      date: new Date(Date.UTC(2025, 0, 1 + i * 9)),
    }))
  );

  const jokeDocs = await Joke.insertMany(jokes.map((j) => ({ ...j, source: "seed" })));

  return { movies: movieDocs.length, users: userDocs.length, reviews: reviewDocs.length, jokes: jokeDocs.length };
}

// npm run seed
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    await connectDb();
    const counts = await seedDatabase();
    console.log("Seeded:", counts);
  } catch (err) {
    console.error("Seeding failed:", err.message);
    process.exitCode = 1;
  } finally {
    await disconnectDb();
  }
}
