import hsk1Data from '@/shared/assets/decks/hsk1.json';
import hsk2Data from '@/shared/assets/decks/hsk2.json';
import hsk3Data from '@/shared/assets/decks/hsk3.json';
import officeBasicData from '@/shared/assets/decks/office-basic.json';
import type { SuggestedDeck } from '../types/vocabImport.types';

export const SUGGESTED_DECKS: SuggestedDeck[] = [
  hsk1Data as SuggestedDeck,
  hsk2Data as SuggestedDeck,
  hsk3Data as SuggestedDeck,
  officeBasicData as SuggestedDeck,
];
