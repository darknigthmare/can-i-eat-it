import { describe, expect, it } from 'vitest';
import type { SafeOrderPlan } from '../types';
import { buildServerAssistant, summarizeServerAnswers } from './serverAssistant';

const basePlan: SafeOrderPlan = {
  mode: 'single',
  generatedAt: '2026-07-09T12:00:00.000Z',
  restaurantName: 'Test Resto',
  activeProfileName: 'Halal lactose',
  profileNames: ['Halal lactose'],
  totalItems: 2,
  bestChoices: [],
  conditionalChoices: [
    {
      itemId: 'tacos',
      itemName: 'Tacos poulet fromage',
      status: 'caution',
      confidence: 'probable',
      score: 48,
      action: 'order_with_changes',
      audienceLabel: 'Halal lactose',
      subtitle: 'possible avec demande',
      reasons: ['halal à confirmer', 'lactose possible'],
      blockers: [],
      modifications: [
        { label: 'Demander sans fromage, crème, beurre ni sauce lactée.', reason: 'lait/lactose', priority: 'required' },
        { label: 'Demander viande/bouillon/gélatine certifiés halal.', reason: 'halal non confirmé', priority: 'required' },
      ],
      questions: ['La viande est-elle certifiée halal ?', 'La sauce contient-elle du lait ?'],
      profileBreakdown: [{ profileName: 'Halal lactose', status: 'caution', score: 48 }],
    },
  ],
  avoidChoices: [],
  unknownChoices: [],
  questions: ['La viande est-elle certifiée halal ?', 'La sauce contient-elle du lait ?'],
  modifications: [],
  safetyWarnings: ['Vérifier les allergènes.'],
  serverScript: '',
  shortText: '',
};

describe('serverAssistant', () => {
  it('garde la sélection et la question sur la présure dans les trois textes', () => {
    const plan = { ...basePlan, selectedNames: ['Pizza du chef'], conditionalChoices: [],
      questions: ['Le fromage utilise-t-il de la présure animale ?'] };
    const assistant = buildServerAssistant(plan, { tone: 'polite', language: 'en', urgency: 'standard' });
    for (const script of [assistant.mainScript, assistant.compactScript, assistant.emergencyScript]) {
      expect(script.fullText).toContain('Pizza du chef');
      expect(script.fullText).toContain('animal rennet');
    }
    expect(assistant.answerSheet).toContain('Pizza du chef');
  });

  it('conserve tous les allergènes dans les cinq langues et les versions courtes', () => {
    const terms = {
      fr: ['arachides', 'lait', 'fruits à coque'],
      en: ['peanuts', 'milk', 'tree nuts'],
      es: ['cacahuetes', 'leche', 'frutos de cáscara'],
      it: ['arachidi', 'latte', 'frutta a guscio'],
      de: ['Erdnüsse', 'Milch', 'Schalenfrüchte'],
    };
    for (const language of Object.keys(terms) as (keyof typeof terms)[]) {
      const assistant = buildServerAssistant({ ...basePlan, declaredAllergens: ['peanuts', 'milk', 'nuts'] },
        { language, tone: 'polite', urgency: 'allergy' });
      for (const script of [assistant.mainScript, assistant.compactScript, assistant.emergencyScript]) {
        for (const allergen of terms[language]) expect(script.fullText).toContain(allergen);
      }
    }
  });

  it('ne réutilise pas la réponse pour une autre allergie', () => {
    const options = { language: 'fr', tone: 'polite', urgency: 'standard' } as const;
    const first = buildServerAssistant({ ...basePlan, declaredAllergens: ['milk'] }, options);
    const id = first.questions.find((question) => question.category === 'allergen')!.id;
    const answers = { [id]: 'confirmed_safe' } as const;
    const translated = buildServerAssistant({ ...basePlan, declaredAllergens: ['milk'] }, { ...options, language: 'en' }, answers);
    expect(translated.summary.confirmedSafe).toBe(1);
    const second = buildServerAssistant({ ...basePlan, declaredAllergens: ['peanuts'] }, options, answers);
    expect(second.summary.confirmedSafe).toBe(0);
  });

  it('maintient le blocage de la carte malgré des réponses générales favorables', () => {
    const plan: SafeOrderPlan = { ...basePlan, totalItems: 1, conditionalChoices: [],
      avoidChoices: [{ ...basePlan.conditionalChoices[0], status: 'blocked', action: 'avoid' }] };
    const options = { language: 'fr', tone: 'polite', urgency: 'standard' } as const;
    const { questions } = buildServerAssistant(plan, options);
    const answers = Object.fromEntries(questions.map((question) => [question.id, 'confirmed_safe' as const]));
    expect(buildServerAssistant(plan, options, answers).summary.provisionalStatus).toBe('blocked');
  });

  it('génère un script serveur multilingue basé sur les questions du plan', () => {
    const assistant = buildServerAssistant(basePlan, { tone: 'polite', language: 'en', urgency: 'religious' });

    expect(assistant.mainScript.fullText).toContain('Hello');
    expect(assistant.questions.some((question) => question.category === 'halal')).toBe(true);
    expect(assistant.questions.some((question) => question.text.includes('halal'))).toBe(true);
  });

  it('réanalyse les réponses serveur et bloque si un risque est confirmé', () => {
    const assistant = buildServerAssistant(basePlan, { tone: 'polite', language: 'fr', urgency: 'standard' });
    const firstQuestion = assistant.questions[0];
    const summary = summarizeServerAnswers(assistant.questions, { [firstQuestion.id]: 'confirmed_risk' });

    expect(summary.provisionalStatus).toBe('blocked');
    expect(summary.riskQuestions.length).toBe(1);
    expect(summary.verdict).toContain('ne commande pas');
  });

  it('consolide les questions répétées par type de risque', () => {
    const duplicatedPlan: SafeOrderPlan = {
      ...basePlan,
      conditionalChoices: [
        basePlan.conditionalChoices[0],
        { ...basePlan.conditionalChoices[0], itemId: 'tacos-2', itemName: 'Tacos poulet 2' },
      ],
      questions: [
        'La viande est-elle certifiée halal ?',
        'La viande est-elle certifiée halal ?',
        'La sauce contient-elle du lait ?',
      ],
    };

    const assistant = buildServerAssistant(duplicatedPlan, { tone: 'polite', language: 'fr', urgency: 'standard' });
    const categories = assistant.questions.map((question) => question.category);

    expect(assistant.questions.length).toBeLessThanOrEqual(5);
    expect(new Set(categories).size).toBe(categories.length);
  });
});

it('signale la gravité déclarée et vérifie la préparation séparée même sur une carte courte', () => {
  const assistant = buildServerAssistant({ ...basePlan, declaredAllergens:['milk', 'peanuts'], severeAllergens:['peanuts'] },
    { language: 'en', tone: 'short', urgency: 'standard' });
  expect(assistant.questions.slice(0, 2).map(q => q.category)).toEqual(['allergen', 'cross_contamination']);
  for (const script of [assistant.mainScript, assistant.compactScript, assistant.emergencyScript]) {
    expect(script.fullText).toContain('Severe allergy · peanuts');
    expect(script.fullText).toContain('milk');
    expect(script.fullText).toContain('separate utensils');
  }
});
