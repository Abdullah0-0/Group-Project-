import { db } from '../lib/db.js';
import { tryDecrypt } from '../utils/crypto.js';

const BY_CATEGORY = {
  WALLET: 'What items (cards, papers, cash) were inside the wallet?',
  MOBILE_PHONE: 'What is on the lock screen or home screen, and what case does the phone have?',
  LAPTOP: 'What stickers, marks or wallpaper identify the laptop?',
  KEYS: 'How many keys are on the ring and what is attached to it?',
  BAGS: 'What was inside the bag, and in which compartment?',
  BOOKS: 'Whose name or what notes are written inside, and on which page?',
  DOCUMENTS: 'What type of document was it, and what was written on the first page?',
  ID_CARD: 'What details are printed on the card, apart from the name?',
  MONEY: 'How much money was it, and in which notes or denominations?',
  STATIONERY: 'What markings, stickers or damage does the item have?',
  ACCESSORIES: 'What marks, engravings or damage does the accessory have?',
  OTHER: 'Describe a feature that only the owner would know.',
};
// keyword in the finder's private note -> a question that probes the same theme without revealing the note
const THEMES = [
  [/scratch|dent|crack|chip|broken|damage|tear|stain/i, 'What scratches, cracks or other damage does the item have, and where?'],
  [/sticker|engrav|initial|name|written|marker|label|tag/i, 'Are there any stickers, labels, writing or engravings on it? Describe them.'],
  [/inside|contain|pocket|compartment|card|cash|note/i, 'What exactly was inside or in the pockets of the item?'],
  [/key\s?chain|keyring|attach|hang|charm|strap/i, 'What other belongings or charms were attached to it?'],
  [/case|cover|sleeve|wallpaper|lock screen/i, 'Describe any case, cover or sleeve it was in.'],
];
const FALLBACKS = ['What distinguishing mark or damage does the item have?', 'What other belongings were attached to it or kept with it?'];

/** 2 to 4 questions, deterministic for the same item. Never includes any text from the private note. */
export function generateQuestions({ category, privateDetails = '' }) {
  const qs = [BY_CATEGORY[category] || BY_CATEGORY.OTHER];
  for (const [re, q] of THEMES) if (privateDetails && re.test(privateDetails) && !qs.includes(q)) qs.push(q);
  for (const f of FALLBACKS) if (qs.length < 2) qs.push(f);
  return qs.slice(0, 4);
}

export async function questionsForFoundItem(foundItemId) {
  const item = await db.foundItem.findUnique({
    where: { id: foundItemId },
    select: { category: true, private_details: true },
  });
  if (!item) return null;
  return generateQuestions({
    category: item.category,
    privateDetails: tryDecrypt(item.private_details) || '',
  });
}
