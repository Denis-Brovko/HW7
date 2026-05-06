import "dotenv/config";
import { Bot, session, Keyboard } from "grammy";
import { conversations, createConversation } from "@grammyjs/conversations";
import { calculateBMR, calculateTDEE } from "./utils.js";
import { initDB, saveUser, getUser, addMeal, getTodayMeals } from "./database.js";
import { estimateCalories, getMealIdeas } from "./ai.js";

const token = process.env.BOT_TOKEN;
if (!token) throw new Error("BOT_TOKEN is not defined in .env file");

const bot = new Bot(token);

// Ініціалізація БД
initDB();

// Налаштування сесій та розмов
bot.use(session({ initial: () => ({}) }));
bot.use(conversations());

/**
 * Валідація числа в діапазоні
 */
function isValidNumber(value, min, max) {
    const num = Number(value);
    return !isNaN(num) && num >= min && num <= max;
}

/**
 * Конверсейшн для налаштування профілю
 */
async function setProfile(conversation, ctx) {
    // 1. Вік
    await ctx.reply("Введіть ваш вік (10-100):");
    let age;
    while (true) {
        const newCtx = await conversation.waitFor("message:text");
        if (isValidNumber(newCtx.message.text, 10, 100)) {
            age = Number(newCtx.message.text);
            break;
        }
        await ctx.reply("Будь ласка, введіть коректний вік (число від 10 до 100):");
    }

    // 2. Зріст
    await ctx.reply("Введіть ваш зріст у см (100-250):");
    let height;
    while (true) {
        const newCtx = await conversation.waitFor("message:text");
        if (isValidNumber(newCtx.message.text, 100, 250)) {
            height = Number(newCtx.message.text);
            break;
        }
        await ctx.reply("Будь ласка, введіть коректний зріст (число від 100 до 250):");
    }

    // 3. Вага
    await ctx.reply("Введіть вашу вагу у кг (30-300):");
    let weight;
    while (true) {
        const newCtx = await conversation.waitFor("message:text");
        if (isValidNumber(newCtx.message.text, 30, 300)) {
            weight = Number(newCtx.message.text);
            break;
        }
        await ctx.reply("Будь ласка, введіть коректну вагу (число від 30 до 300):");
    }

    // 4. Стать
    const sexKeyboard = new Keyboard().text("male").text("female").oneTime();
    await ctx.reply("Оберіть вашу стать:", { reply_markup: sexKeyboard });
    let sex;
    while (true) {
        const newCtx = await conversation.waitFor("message:text");
        if (newCtx.message.text === "male" || newCtx.message.text === "female") {
            sex = newCtx.message.text;
            break;
        }
        await ctx.reply("Будь ласка, оберіть варіант: male або female", { reply_markup: sexKeyboard });
    }

    // 5. Активність
    const activityKeyboard = new Keyboard()
        .text("low").text("light").row()
        .text("medium").text("high").oneTime();
    
    await ctx.reply("Оберіть рівень вашої активності:\nlow (1.2)\nlight (1.375)\nmedium (1.55)\nhigh (1.725)", { 
        reply_markup: activityKeyboard 
    });
    
    let activity;
    const activities = ["low", "light", "medium", "high"];
    while (true) {
        const newCtx = await conversation.waitFor("message:text");
        if (activities.includes(newCtx.message.text)) {
            activity = newCtx.message.text;
            break;
        }
        await ctx.reply("Будь ласка, оберіть один з варіантів: low, light, medium, high", { reply_markup: activityKeyboard });
    }

    // 6. Ціль
    const goalKeyboard = new Keyboard()
        .text("🔻 Схуднення").text("⚖️ Підтримка").row()
        .text("🔺 Набір маси").oneTime();
    
    await ctx.reply("Яка ваша ціль?", { reply_markup: goalKeyboard });
    
    let goal;
    const goalsMap = {
        "🔻 Схуднення": "lose",
        "⚖️ Підтримка": "maintain",
        "🔺 Набір маси": "gain"
    };

    while (true) {
        const newCtx = await conversation.waitFor("message:text");
        if (goalsMap[newCtx.message.text]) {
            goal = goalsMap[newCtx.message.text];
            break;
        }
        await ctx.reply("Будь ласка, оберіть ціль зі списку:", { reply_markup: goalKeyboard });
    }

    const bmr = calculateBMR(weight, height, age, sex);
    const tdee = calculateTDEE(bmr, activity);

    const userProfile = { 
        telegram_id: ctx.from.id, 
        age, 
        height, 
        weight, 
        sex, 
        activity_level: activity, 
        bmr, 
        tdee,
        goal
    };

    // Зберігаємо в БД
    saveUser(userProfile);

    const mainKeyboard = new Keyboard()
        .text("📋 Plan").text("🍴 Today").row()
        .text("➕ Add Meal").text("👤 Profile").resized();

    await ctx.reply(`Профіль збережено! ✅\n\nТвій BMR: ${bmr.toFixed(2)} ккал\nТвій TDEE: ${tdee.toFixed(2)} ккал`, {
        reply_markup: mainKeyboard
    });
}

/**
 * Конверсейшн для додавання їжі
 */
async function addMealConversation(conversation, ctx) {
    const profile = getUser(ctx.from.id);
    if (!profile) {
        await ctx.reply("Спочатку налаштуйте свій профіль за допомогою /set_profile, щоб я міг зберігати вашу їжу.");
        return;
    }

    await ctx.reply("Що ви їли?");
    const newCtx = await conversation.waitFor("message:text");
    const mealText = newCtx.message.text;
    
    await ctx.reply("Аналізую вашу їжу... ⏳");
    
    const result = await conversation.external(() => estimateCalories(mealText));
    
    if (!result) {
        await ctx.reply("Не вдалося проаналізувати їжу. Спробуйте описати простіше.");
        return;
    }

    // Додаємо в БД
    addMeal(ctx.from.id, mealText, result.total_calories, JSON.stringify(result));
    
    let itemsMessage = "Знайдено:\n\n";
    result.items.forEach(item => {
        itemsMessage += `• ${item.name} — ${item.calories} kcal\n`;
    });
    
    await ctx.reply(
        `${itemsMessage}\n` +
        `Всього: ${result.total_calories.toFixed(0)} kcal\n` +
        `Confidence: ${result.confidence.toFixed(2)}\n\n` +
        `Прийом їжі збережено ✅\n` +
        `_Примітка: це орієнтовна оцінка калорій._`,
        { parse_mode: "Markdown" }
    );
}

bot.use(createConversation(setProfile));
bot.use(createConversation(addMealConversation));

// Обробка помилок
bot.catch((err) => {
    const ctx = err.ctx;
    console.error(`Error while handling update ${ctx.update.update_id}:`);
    console.error(err.error);
});

// Команди
bot.command("start", (ctx) => {
    const mainKeyboard = new Keyboard()
        .text("📋 Plan").text("🍴 Today").row()
        .text("➕ Add Meal").text("👤 Profile").resized();

    return ctx.reply(
        "Привіт! 👋 Я ваш персональний асистент для підрахунку калорій.\n\n" +
        "Використовуйте /set_profile, щоб налаштувати свій профіль.\n" +
        "Використовуйте /add_meal, щоб записати прийом їжі.\n" +
        "Використовуйте /today, щоб переглянути записи за сьогодні.",
        { reply_markup: mainKeyboard }
    );
});

bot.command("help", (ctx) => {
    return ctx.reply(
        "Доступні команди:\n" +
        "/start - Початок роботи\n" +
        "/set_profile - Налаштувати дані (вік, вага тощо)\n" +
        "/my_profile - Переглянути збережені дані\n" +
        "/add_meal - Додати прийом їжі\n" +
        "/today - Прийоми їжі за сьогодні\n" +
        "/plan - Ваш персональний план\n" +
        "/help - Список команд"
    );
});

bot.command("set_profile", async (ctx) => {
    await ctx.conversation.enter("setProfile");
});

bot.command("add_meal", async (ctx) => {
    await ctx.conversation.enter("addMealConversation");
});

bot.command("my_profile", (ctx) => {
    const profile = getUser(ctx.from.id);
    if (!profile) {
        return ctx.reply("Ви ще не налаштували профіль. Використовуйте /set_profile.");
    }

    const goalsText = {
        lose: "Схуднення 🔻",
        maintain: "Підтримка ⚖️",
        gain: "Набір маси 🔺"
    };

    return ctx.reply(
        `Твій профіль 👤\n` +
        `Вік: ${profile.age}\n` +
        `Зріст: ${profile.height} см\n` +
        `Вага: ${profile.weight} кг\n` +
        `Стать: ${profile.sex}\n` +
        `Активність: ${profile.activity_level}\n` +
        `Ціль: ${goalsText[profile.goal] || "Не вибрана"}\n\n` +
        `BMR: ${profile.bmr.toFixed(2)} ккал\n` +
        `TDEE: ${profile.tdee.toFixed(2)} ккал`
    );
});

bot.command("plan", async (ctx) => {
    const profile = getUser(ctx.from.id);
    if (!profile) {
        return ctx.reply("Спочатку заповніть профіль через /set_profile");
    }

    if (!profile.goal) {
        return ctx.reply("Оновіть профіль і виберіть вашу ціль за допомогою /set_profile");
    }

    const adjustments = {
        lose: -400,
        maintain: 0,
        gain: 300
    };

    const goalsText = {
        lose: "схуднення",
        maintain: "підтримка ваги",
        gain: "набір маси"
    };

    const explanations = {
        lose: "Це помірний дефіцит калорій для поступового зниження ваги.",
        maintain: "Це кількість калорій для підтримання вашої поточної ваги.",
        gain: "Це невеликий профіцит калорій для здорового набору м'язової маси."
    };

    const recommendedCalories = profile.tdee + adjustments[profile.goal];

    await ctx.reply("Аналізую ваш план та підбираю ідеї страв... ⏳");
    const ideas = await getMealIdeas(profile.goal, recommendedCalories);

    return ctx.reply(
        `Ваша ціль: ${goalsText[profile.goal]}\n\n` +
        `Рекомендована норма: ${recommendedCalories.toFixed(0)} kcal / день\n\n` +
        `${explanations[profile.goal]}\n\n` +
        `🍴 Ідеї страв:\n${ideas}\n\n` +
        `Примітка: Це загальні рекомендації, а не медична порада.`
    );
});

bot.command("today", (ctx) => {
    const meals = getTodayMeals(ctx.from.id);
    
    if (meals.length === 0) {
        return ctx.reply("Сьогодні ще немає записаних прийомів їжі.");
    }

    let totalCalories = 0;
    let message = "Сьогодні ви зʼїли: 🍴\n\n";
    
    meals.forEach((meal, index) => {
        const time = new Date(meal.timestamp).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' });
        message += `${index + 1}. ${meal.raw_text} — ${meal.calories_estimated.toFixed(0)} kcal (${time})\n`;
        totalCalories += meal.calories_estimated;
    });

    message += `\nВсього: ${totalCalories.toFixed(0)} kcal`;
    
    return ctx.reply(message);
});

// Обробка кнопок головного меню
bot.hears("📋 Plan", async (ctx) => {
    await ctx.reply("Виконую команду /plan...");
    const profile = getUser(ctx.from.id);
    if (!profile) return ctx.reply("Спочатку заповніть профіль через /set_profile");
    
    // Викликаємо логіку /plan
    const adjustments = { lose: -400, maintain: 0, gain: 300 };
    const goalsText = { lose: "схуднення", maintain: "підтримка ваги", gain: "набір маси" };
    const explanations = {
        lose: "Це помірний дефіцит калорій для поступового зниження ваги.",
        maintain: "Це кількість калорій для підтримання вашої поточної ваги.",
        gain: "Це невеликий профіцит калорій для здорового набору м'язової маси."
    };
    const recommendedCalories = profile.tdee + (adjustments[profile.goal] || 0);
    
    await ctx.reply("Аналізую ваш план та підбираю ідеї страв... ⏳");
    const ideas = await getMealIdeas(profile.goal, recommendedCalories);
    
    await ctx.reply(
        `Ваша ціль: ${goalsText[profile.goal]}\n\n` +
        `Рекомендована норма: ${recommendedCalories.toFixed(0)} kcal / день\n\n` +
        `${explanations[profile.goal]}\n\n` +
        `🍴 Ідеї страв:\n${ideas}\n\n` +
        `Примітка: Це загальні рекомендації, а не медична порада.`
    );
});

bot.hears("🍴 Today", (ctx) => {
    const meals = getTodayMeals(ctx.from.id);
    if (meals.length === 0) return ctx.reply("Сьогодні ще немає записаних прийомів їжі.");
    let totalCalories = 0;
    let message = "Сьогодні ви зʼїли: 🍴\n\n";
    meals.forEach((meal, index) => {
        const time = new Date(meal.timestamp).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' });
        message += `${index + 1}. ${meal.raw_text} — ${meal.calories_estimated.toFixed(0)} kcal (${time})\n`;
        totalCalories += meal.calories_estimated;
    });
    message += `\nВсього: ${totalCalories.toFixed(0)} kcal`;
    return ctx.reply(message);
});

bot.hears("➕ Add Meal", async (ctx) => {
    await ctx.conversation.enter("addMealConversation");
});

bot.hears("👤 Profile", (ctx) => {
    const profile = getUser(ctx.from.id);
    if (!profile) return ctx.reply("Ви ще не налаштували профіль. Використовуйте /set_profile.");
    const goalsText = { lose: "Схуднення 🔻", maintain: "Підтримка ⚖️", gain: "Набір маси 🔺" };
    return ctx.reply(
        `Твій профіль 👤\n` +
        `Вік: ${profile.age}\n` +
        `Зріст: ${profile.height} см\n` +
        `Вага: ${profile.weight} кг\n` +
        `Стать: ${profile.sex}\n` +
        `Активність: ${profile.activity_level}\n` +
        `Ціль: ${goalsText[profile.goal] || "Не вибрана"}\n\n` +
        `BMR: ${profile.bmr.toFixed(2)} ккал\n` +
        `TDEE: ${profile.tdee.toFixed(2)} ккал`
    );
});

bot.on("message:text", (ctx) => {
    return ctx.reply("Я не зовсім зрозумів. Спробуй /help або скористайся меню знизу.");
});

console.log("Бот успішно запущений з SQLite та Gemini AI...");
bot.start();
