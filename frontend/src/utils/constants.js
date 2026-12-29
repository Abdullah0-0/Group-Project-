export const CATEGORIES = [
  ['WALLET', 'Wallet'], ['MOBILE_PHONE', 'Mobile phone'], ['LAPTOP', 'Laptop'], ['BOOKS', 'Books'],
  ['DOCUMENTS', 'Documents'], ['ID_CARD', 'ID card'], ['KEYS', 'Keys'], ['MONEY', 'Money'],
  ['STATIONERY', 'Stationery'], ['BAGS', 'Bags'], ['ACCESSORIES', 'Accessories'], ['OTHER', 'Other'],
];
export const CATEGORY_LABEL = Object.fromEntries(CATEGORIES);
export const COLORS = ['Black', 'White', 'Grey', 'Brown', 'Blue', 'Red', 'Green', 'Yellow', 'Orange', 'Pink', 'Purple', 'Silver', 'Gold'];
export const RECOVERY_METHODS = [['SELF', 'Found it myself'], ['STRANGER', 'Returned by a stranger'], ['OTHER', 'Other']];
export const SCORE_FACTORS = [['Category', 25], ['Semantic description', 25], ['Name / brand', 20], ['Location', 15], ['Date proximity', 10], ['Color', 5]];
export const HANDOVER_PREFS = [['MEET', 'Meet on campus'], ['ADMIN_OFFICE', 'Turn in to admin office'], ['DROP_BOX', 'Drop box']];
export const USE_MOCKS = import.meta.env.VITE_USE_MOCKS === 'true';
export const API_URL = import.meta.env.VITE_API_URL || '';
export const ADMIN_CONTACT = import.meta.env.VITE_ADMIN_CONTACT || 'admin@university.edu';
export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || '';
export const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || '';
