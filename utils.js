/**
 * Calculates Basal Metabolic Rate (BMR) using Mifflin-St Jeor formula.
 * @param {number} weight - Weight in kg
 * @param {number} height - Height in cm
 * @param {number} age - Age in years
 * @param {string} sex - 'male' or 'female'
 * @returns {number} BMR
 */
export function calculateBMR(weight, height, age, sex) {
    if (sex === "male") {
        return 10 * weight + 6.25 * height - 5 * age + 5;
    } else if (sex === "female") {
        return 10 * weight + 6.25 * height - 5 * age - 161;
    }
    return 0;
}

/**
 * Calculates Total Daily Energy Expenditure (TDEE).
 * @param {number} bmr - BMR value
 * @param {string} activity - Activity level ('low', 'light', 'medium', 'high')
 * @returns {number} TDEE
 */
export function calculateTDEE(bmr, activity) {
    const factors = {
        low: 1.2,
        light: 1.375,
        medium: 1.55,
        high: 1.725
    };
    return bmr * (factors[activity] || 1.2);
}
