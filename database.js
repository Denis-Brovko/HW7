import Database from 'better-sqlite3';

const db = new Database('database.db');

/**
 * Ініціалізація бази даних
 */
export function initDB() {
    // Таблиця користувачів
    db.prepare(`
        CREATE TABLE IF NOT EXISTS users (
            telegram_id INTEGER PRIMARY KEY,
            age INTEGER,
            weight REAL,
            height REAL,
            sex TEXT,
            activity_level TEXT,
            bmr REAL,
            tdee REAL,
            goal TEXT
        )
    `).run();

    // Таблиця прийомів їжі
    db.prepare(`
        CREATE TABLE IF NOT EXISTS meals (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            raw_text TEXT,
            calories_estimated REAL DEFAULT 0,
            details_json TEXT,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(user_id) REFERENCES users(telegram_id)
        )
    `).run();
}

/**
 * Збереження або оновлення профілю користувача
 */
export function saveUser(user) {
    const upsert = db.prepare(`
        INSERT INTO users (telegram_id, age, weight, height, sex, activity_level, bmr, tdee, goal)
        VALUES (@telegram_id, @age, @weight, @height, @sex, @activity_level, @bmr, @tdee, @goal)
        ON CONFLICT(telegram_id) DO UPDATE SET
            age=excluded.age,
            weight=excluded.weight,
            height=excluded.height,
            sex=excluded.sex,
            activity_level=excluded.activity_level,
            bmr=excluded.bmr,
            tdee=excluded.tdee,
            goal=excluded.goal
    `);
    upsert.run(user);
}

/**
 * Отримання профілю користувача
 */
export function getUser(telegramId) {
    return db.prepare('SELECT * FROM users WHERE telegram_id = ?').get(telegramId);
}

/**
 * Додавання прийому їжі
 */
export function addMeal(userId, rawText, calories = 0, detailsJson = null) {
    const insert = db.prepare(`
        INSERT INTO meals (user_id, raw_text, calories_estimated, details_json)
        VALUES (?, ?, ?, ?)
    `);
    insert.run(userId, rawText, calories, detailsJson);
}

/**
 * Отримання прийомів їжі за сьогодні
 */
export function getTodayMeals(userId) {
    return db.prepare(`
        SELECT * FROM meals 
        WHERE user_id = ? AND date(timestamp) = date('now')
        ORDER BY timestamp ASC
    `).all(userId);
}

export default db;
