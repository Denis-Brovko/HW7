import { GoogleGenerativeAI } from "@google/generative-ai";
import "dotenv/config";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

// Модель для структурованих даних (JSON)
const jsonModel = genAI.getGenerativeModel({ 
    model: "gemini-3.1-flash-lite-preview",
    generationConfig: { responseMimeType: "application/json" }
});

// Модель для тексту
const textModel = genAI.getGenerativeModel({ 
    model: "gemini-3.1-flash-lite-preview"
});

/**
 * Оцінює калорійність їжі за допомогою Gemini AI
 * @param {string} mealText - Опис їжі
 * @returns {Promise<object|null>} - Об'єкт з даними або null при помилці
 */
export async function estimateCalories(mealText) {
    const prompt = `
        Estimate calories for this meal: "${mealText}".
        Provide a breakdown of items with their estimated weight in grams and calories.
        Return ONLY a JSON object with this schema:
        {
            "items": [
                { "name": "string", "grams": number, "calories": number }
            ],
            "total_calories": number,
            "confidence": number (0 to 1)
        }
    `;

    try {
        const result = await jsonModel.generateContent(prompt);
        const response = await result.response;
        let text = response.text();
        
        // Очищення відповіді від markdown блоків, якщо вони є
        text = text.replace(/```json|```/g, "").trim();
        
        const data = JSON.parse(text);
        
        if (
            Array.isArray(data.items) && 
            typeof data.total_calories === 'number' && 
            typeof data.confidence === 'number'
        ) {
            return data;
        }
        
        return null;
    } catch (error) {
        console.error("Error calling Gemini API:", error);
        return null;
    }
}

/**
 * Отримує ідеї страв на основі цілі та калорій
 * @param {string} goal - Цілі (lose, maintain, gain)
 * @param {number} calories - Рекомендовані калорії
 * @returns {Promise<string>} - Рядок з ідеями
 */
export async function getMealIdeas(goal, calories) {
    const prompt = `
        Provide 3 simple meal ideas for a person with the goal: "${goal}" and a daily limit of ${calories} kcal.
        Keep it short, clear, and in Ukrainian. 
        Format as a simple bulleted list (one meal per line).
        Example:
        - Meal name (calories)
        Do not provide medical advice.
    `;

    try {
        const result = await textModel.generateContent(prompt);
        const response = await result.response;
        return response.text();
    } catch (error) {
        console.error("Error getting meal ideas:", error);
        return "Не вдалося отримати ідеї страв.";
    }
}
