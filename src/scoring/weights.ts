export interface ScoringWeights {
  noWebsite: number;
  brokenWebsite: number;
  noSsl: number;
  noMetaDescription: number;
  noMobileViewport: number;
  oldTech: number;
  lowPageSpeed: number;
  noSchemaMarkup: number;
  noSocialProfiles: number;
  noOgTags: number;
  lowWordCount: number;
  noH1: number;
  imagesWithoutAlt: number;
}

export const DEFAULT_WEIGHTS: ScoringWeights = {
  noWebsite: 40,
  brokenWebsite: 35,
  noSsl: 15,
  noMetaDescription: 10,
  noMobileViewport: 15,
  oldTech: 20,
  lowPageSpeed: 15,
  noSchemaMarkup: 10,
  noSocialProfiles: 5,
  noOgTags: 5,
  lowWordCount: 5,
  noH1: 5,
  imagesWithoutAlt: 3,
};

export interface IndustryMultiplier {
  category: string;
  multiplier: number;
  estimatedProjectValue: string;
}

export const INDUSTRY_MULTIPLIERS: IndustryMultiplier[] = [
  { category: 'contractor', multiplier: 1.3, estimatedProjectValue: '$3,000-$8,000' },
  { category: 'plumber', multiplier: 1.3, estimatedProjectValue: '$2,500-$6,000' },
  { category: 'electrician', multiplier: 1.3, estimatedProjectValue: '$2,500-$6,000' },
  { category: 'hvac', multiplier: 1.3, estimatedProjectValue: '$3,000-$7,000' },
  { category: 'roofing', multiplier: 1.3, estimatedProjectValue: '$3,000-$8,000' },
  { category: 'dental', multiplier: 1.3, estimatedProjectValue: '$5,000-$15,000' },
  { category: 'dentist', multiplier: 1.3, estimatedProjectValue: '$5,000-$15,000' },
  { category: 'medical', multiplier: 1.3, estimatedProjectValue: '$5,000-$20,000' },
  { category: 'doctor', multiplier: 1.3, estimatedProjectValue: '$5,000-$20,000' },
  { category: 'lawyer', multiplier: 1.25, estimatedProjectValue: '$5,000-$15,000' },
  { category: 'attorney', multiplier: 1.25, estimatedProjectValue: '$5,000-$15,000' },
  { category: 'accounting', multiplier: 1.2, estimatedProjectValue: '$3,000-$8,000' },
  { category: 'accountant', multiplier: 1.2, estimatedProjectValue: '$3,000-$8,000' },
  { category: 'real estate', multiplier: 1.2, estimatedProjectValue: '$3,000-$10,000' },
  { category: 'auto repair', multiplier: 1.2, estimatedProjectValue: '$2,500-$6,000' },
  { category: 'mechanic', multiplier: 1.2, estimatedProjectValue: '$2,500-$6,000' },
  { category: 'landscaping', multiplier: 1.15, estimatedProjectValue: '$2,000-$5,000' },
  { category: 'cleaning', multiplier: 1.1, estimatedProjectValue: '$1,500-$4,000' },
  { category: 'restaurant', multiplier: 1.0, estimatedProjectValue: '$2,000-$5,000' },
  { category: 'cafe', multiplier: 1.0, estimatedProjectValue: '$1,500-$4,000' },
  { category: 'salon', multiplier: 1.0, estimatedProjectValue: '$1,500-$4,000' },
  { category: 'gym', multiplier: 1.0, estimatedProjectValue: '$2,000-$5,000' },
  { category: 'fitness', multiplier: 1.0, estimatedProjectValue: '$2,000-$5,000' },
  { category: 'retail', multiplier: 0.9, estimatedProjectValue: '$2,000-$6,000' },
];

export function getIndustryMultiplier(category: string | null): IndustryMultiplier {
  if (!category) {
    return { category: 'general', multiplier: 1.0, estimatedProjectValue: '$2,000-$5,000' };
  }

  const lowerCat = category.toLowerCase();
  for (const ind of INDUSTRY_MULTIPLIERS) {
    if (lowerCat.includes(ind.category)) {
      return ind;
    }
  }

  return { category: 'general', multiplier: 1.0, estimatedProjectValue: '$2,000-$5,000' };
}
