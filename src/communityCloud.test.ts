import { afterEach, describe, expect, it, vi } from 'vitest';
import { cloudDishPayload, cloudRowToContribution, renderCommunityCloud, renderCloudSend } from './communityCloud';
import { makeContributionFromLearnedDish } from './engine/community';
import type { User } from '@supabase/supabase-js';

const mocks = vi.hoisted(() => ({ configured: true, user: null as User | null, client: vi.fn() }));
vi.mock('./engine/supabase', () => ({ cloudConfigured: () => mocks.configured, cloudUser: () => mocks.user, cloudClient: mocks.client }));
const contribution = makeContributionFromLearnedDish({ id: 'local-1', name: 'Pizza légumes', normalizedName: 'pizza legumes', aliases: [], ingredientIds: ['gluten_ble', 'fromage', 'legumes'], confidence: 'confirmed', source: 'manual-correction', updatedAt: '2026-01-01T10:00:00Z', useCount: 0 });
afterEach(() => { mocks.configured = true; mocks.user = null; vi.clearAllMocks(); });

describe('public cloud sharing boundary', () => {
  it('only allows the four public insert columns, with no identity or private fields', () => {
    const item = { ...contribution, restaurantName: 'Le jardin', restaurantCity: 'Lyon', restaurantAddress: '12 rue privée', notes: 'Lina est allergique au lait', aliases: ['profil privé'], contributorAlias: 'Lina', moderationNotes: 'Private', ingredientIds: [...contribution.ingredientIds, 'secret-id'] };
    const payload = cloudDishPayload(item);
    expect(Object.keys(payload).sort()).toEqual(['dish_name', 'ingredient_ids', 'restaurant_city', 'restaurant_name']);
    expect(payload).toEqual({ dish_name: 'Pizza légumes', restaurant_name: 'Le jardin', restaurant_city: 'Lyon', ingredient_ids: ['gluten_ble', 'fromage', 'legumes'] });
    expect(JSON.stringify(payload)).not.toMatch(/Lina|privée|profil|secret|notes|status/);
  });
  it('rejects obvious personal contact details, blank dishes and empty compositions', () => {
    expect(() => cloudDishPayload({ ...contribution, dishName: 'Contacter lina@example.org' })).toThrow('personnelles');
    expect(() => cloudDishPayload({ ...contribution, restaurantName: '06 12 34 56 78' })).toThrow('personnelles');
    expect(() => cloudDishPayload({ ...contribution, dishName: ' ' })).toThrow('deux');
    expect(() => cloudDishPayload({ ...contribution, ingredientIds: ['invalid'] })).toThrow('ingrédient');
  });
  it('rebuilds approved rows without carrying foreign fields into the local database', () => {
    const row = { id: 'd1b69570-1111-4111-8111-111111111111', dish_name: 'Pizza', restaurant_name: 'Bistro', restaurant_city: 'Paris', ingredient_ids: ['fromage', 'invalid'], status: 'community_verified', created_at: '2026-01-01T00:00:00Z', profile: 'private', notes: 'private' };
    const item = cloudRowToContribution(row);
    expect(item?.ingredientIds).toEqual(['fromage']);
    expect(item?.allergenTags).toContain('milk');
    expect(item?.status).toBe('community_verified');
    expect(JSON.stringify(item)).not.toContain('private');
    expect(cloudRowToContribution({ ...row, id: '<script>' })).toBeNull();
    expect(cloudRowToContribution({ ...row, status: 'trusted' })).toBeNull();
  });
  it('never connects while rendering and only exposes moderation for app metadata', () => {
    expect(renderCommunityCloud()).toContain('Charger la base publique');
    expect(renderCloudSend(contribution)).toContain('#/profile/account');
    mocks.user = { id: 'user-1', app_metadata: {}, user_metadata: { ciei_moderator: true } } as unknown as User;
    expect(renderCommunityCloud()).not.toContain('Espace de modération');
    expect(renderCloudSend(contribution)).toContain('Proposer à la communauté');
    mocks.user = { ...mocks.user, app_metadata: { ciei_moderator: true } };
    expect(renderCommunityCloud()).toContain('Espace de modération');
    expect(mocks.client).not.toHaveBeenCalled();
  });
});
