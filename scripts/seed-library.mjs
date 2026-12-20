import "dotenv/config";
import { hashPassword, strongPassword } from "../backend/auth.mjs";
import { createLibraryPool } from "../backend/library/database.mjs";

const books = [
  { title: "Harry Potter and the Philosopher's Stone", author: "J. K. Rowling", genre: "Fantasy", year: 1997, copies: 3 },
  { title: "The Hobbit", author: "J. R. R. Tolkien", genre: "Fantasy", year: 1937, copies: 2 },
  { title: "Pride and Prejudice", author: "Jane Austen", genre: "Classic", year: 1813, copies: 2, onlineUrl: "https://www.gutenberg.org/ebooks/1342" },
  { title: "The Adventures of Sherlock Holmes", author: "Arthur Conan Doyle", genre: "Mystery", year: 1892, copies: 2, onlineUrl: "https://www.gutenberg.org/ebooks/1661" },
  { title: "The Great Gatsby", author: "F. Scott Fitzgerald", genre: "Classic", year: 1925, copies: 2 },
];
const categories = [
  ["Books", "books"], ["Modules", "modules"], ["Lecture Notes", "lecture-notes"],
  ["Presentations", "presentations"], ["Research Papers", "research-papers"],
  ["Study Guides", "study-guides"], ["Learning Materials", "learning-materials"],
  ["Reference Documents", "reference-documents"], ["Other Resources", "other-resources"],
];

const username = process.env.LIBRARY_SEED_ADMIN_USERNAME?.trim().toUpperCase();
const name = process.env.LIBRARY_SEED_ADMIN_NAME?.trim();
const password = process.env.LIBRARY_SEED_ADMIN_PASSWORD;
if (!/^[A-Z0-9-]{3,32}$/.test(username || "") || !name || name.length > 120 || !strongPassword(password || "")) {
  throw new Error("Set LIBRARY_SEED_ADMIN_USERNAME, LIBRARY_SEED_ADMIN_NAME, and a strong LIBRARY_SEED_ADMIN_PASSWORD before seeding.");
}

const pool = createLibraryPool({ migration: true });
if (!pool) throw new Error("Configure the library database name and dedicated migration credentials first.");

try {
  for (const [category, slug] of categories) {
    await pool.execute(
      "INSERT IGNORE INTO library_categories (name, slug) VALUES (?, ?)",
      [category, slug],
    );
  }

  for (const book of books) {
    await pool.execute(
      `INSERT INTO library_books (title, author, genre, publication_year, online_url)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE author = VALUES(author), genre = VALUES(genre), publication_year = VALUES(publication_year), online_url = VALUES(online_url)`,
      [book.title, book.author, book.genre, book.year, book.onlineUrl || null],
    );
    const [[saved]] = await pool.execute("SELECT id FROM library_books WHERE title = ? AND author = ?", [book.title, book.author]);
    const [[count]] = await pool.execute("SELECT COUNT(*) AS copies FROM library_copies WHERE book_id = ?", [saved.id]);
    for (let index = Number(count.copies); index < book.copies; index += 1) {
      await pool.execute("INSERT INTO library_copies (book_id, barcode) VALUES (?, ?)", [saved.id, `SEED-${saved.id}-${index + 1}`]);
    }
  }

  await pool.execute(
    "INSERT IGNORE INTO library_staff (username, password_hash, name, role) VALUES (?, ?, ?, 'library_admin')",
    [username, await hashPassword(password), name],
  );
  const [accounts] = await pool.execute("SELECT role FROM library_staff WHERE username = ?", [username]);
  if (accounts[0]?.role !== "library_admin") throw new Error("The requested seed username already belongs to a non-administrator account.");
  console.log(`Seeded ${books.length} sample titles and confirmed the library administrator account.`);
} finally {
  await pool.end();
}
