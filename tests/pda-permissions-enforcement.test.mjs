/**
 * PDA Permissions Enforcement Tests
 * 
 * Tests cover:
 * - All 17 permission keys normalization
 * - canSellerPerform: strict deny when explicitly false
 * - shouldHideSellerRevenue: reverse logic for cacherCA
 * - Missing record fallback (safe defaults)
 * - localStorage persistence/clearance
 */

import test from 'node:test';
import assert from 'node:assert/strict';

// Mock localStorage
const localStorageMock = (() => {
  let store = {};
  return {
    getItem: (key) => store[key] || null,
    setItem: (key, value) => { store[key] = value.toString(); },
    removeItem: (key) => { delete store[key]; },
    clear: () => { store = {}; },
    get store() { return store; }
  };
})();

Object.defineProperty(global, 'localStorage', { value: localStorageMock, writable: true });
Object.defineProperty(global, 'window', { value: { localStorage: localStorageMock }, writable: true });

// Import the module after mocking
import {
  normalizePdaPermissions,
  canSellerPerform,
  shouldHideSellerRevenue,
  getPdaPermissionLabel,
  ALL_PDA_ACTIONS,
  SALE_UI_ACTIONS,
  CLIENT_OPS_ACTIONS,
  cachePdaPermissions,
  getCachedPdaPermissions,
  clearCachedPdaPermissions,
  getPdaPermissionsStorageKey,
} from '@/lib/auth/pda-permissions-utils';

const ALL_ACTIONS = ALL_PDA_ACTIONS;

test.beforeEach(() => {
  localStorageMock.clear();
});

test('normalizePdaPermissions returns all 17 keys with default false when null', () => {
  const result = normalizePdaPermissions(null);
  assert.equal(Object.keys(result).length, 17);
  for (const action of ALL_ACTIONS) {
    assert.equal(result[action], false);
  }
});

test('normalizePdaPermissions returns all 17 keys with default false when empty array', () => {
  const result = normalizePdaPermissions([]);
  assert.equal(Object.keys(result).length, 17);
  for (const action of ALL_ACTIONS) {
    assert.equal(result[action], false);
  }
});

test('normalizePdaPermissions normalizes array of permissions to typed map', () => {
  const raw = [
    { permission_key: 'credit', is_allowed: true },
    { permission_key: 'modeReglement', is_allowed: false },
    { permission_key: 'remiseClient', is_allowed: true },
    { permission_key: 'cacherCA', is_allowed: true },
  ];
  const result = normalizePdaPermissions(raw);
  
  assert.equal(result.credit, true);
  assert.equal(result.modeReglement, false);
  assert.equal(result.remiseClient, true);
  assert.equal(result.cacherCA, true);
  // Missing keys default to false
  assert.equal(result.suppTicket, false);
  assert.equal(result.ajClient, false);
});

test('normalizePdaPermissions normalizes object map to typed map', () => {
  const raw = {
    credit: true,
    modeReglement: false,
    remiseClient: true,
    cacherCA: false,
  };
  const result = normalizePdaPermissions(raw);
  
  assert.equal(result.credit, true);
  assert.equal(result.modeReglement, false);
  assert.equal(result.remiseClient, true);
  assert.equal(result.cacherCA, false);
});

test('normalizePdaPermissions handles boolean string values from database', () => {
  const raw = [
    { permission_key: 'credit', is_allowed: 'true' },
    { permission_key: 'modeReglement', is_allowed: 'false' },
  ];
  const result = normalizePdaPermissions(raw);
  
  assert.equal(result.credit, true);
  assert.equal(result.modeReglement, false);
});

test('normalizePdaPermissions ignores unknown permission keys', () => {
  const raw = [
    { permission_key: 'unknownKey', is_allowed: true },
    { permission_key: 'credit', is_allowed: true },
  ];
  const result = normalizePdaPermissions(raw);
  
  assert.equal(result.credit, true);
  assert.equal(Object.keys(result).length, 17); // Still only 17 keys
});

test('canSellerPerform returns true when permission explicitly allowed', () => {
  const perms = normalizePdaPermissions([{ permission_key: 'credit', is_allowed: true }]);
  assert.equal(canSellerPerform(perms, 'credit'), true);
});

test('canSellerPerform returns false when permission explicitly denied', () => {
  const perms = normalizePdaPermissions([{ permission_key: 'credit', is_allowed: false }]);
  assert.equal(canSellerPerform(perms, 'credit'), false);
});

test('canSellerPerform returns false when permission key is missing (safe default = deny)', () => {
  const perms = normalizePdaPermissions([]);
  assert.equal(canSellerPerform(perms, 'credit'), false);
});

test('canSellerPerform works for all 17 permission keys', () => {
  // All allowed
  const allAllowed = ALL_ACTIONS.reduce((acc, key) => {
    acc[key] = true;
    return acc;
  }, {});
  
  for (const action of ALL_ACTIONS) {
    assert.equal(canSellerPerform(allAllowed, action), true);
  }
  
  // All denied
  const allDenied = ALL_ACTIONS.reduce((acc, key) => {
    acc[key] = false;
    return acc;
  }, {});
  
  for (const action of ALL_ACTIONS) {
    assert.equal(canSellerPerform(allDenied, action), false);
  }
});

test('canSellerPerform returns false for mixed permissions correctly', () => {
  const perms = normalizePdaPermissions([
    { permission_key: 'credit', is_allowed: true },
    { permission_key: 'modeReglement', is_allowed: false },
    { permission_key: 'remiseClient', is_allowed: true },
  ]);
  
  assert.equal(canSellerPerform(perms, 'credit'), true);
  assert.equal(canSellerPerform(perms, 'modeReglement'), false);
  assert.equal(canSellerPerform(perms, 'remiseClient'), true);
  assert.equal(canSellerPerform(perms, 'cacherCA'), false); // missing = deny
});

test('shouldHideSellerRevenue returns true when cacherCA is true (HIDE revenue)', () => {
  const perms = normalizePdaPermissions([{ permission_key: 'cacherCA', is_allowed: true }]);
  assert.equal(shouldHideSellerRevenue(perms), true);
});

test('shouldHideSellerRevenue returns false when cacherCA is false (SHOW revenue)', () => {
  const perms = normalizePdaPermissions([{ permission_key: 'cacherCA', is_allowed: false }]);
  assert.equal(shouldHideSellerRevenue(perms), false);
});

test('shouldHideSellerRevenue returns false when cacherCA is missing (default = SHOW revenue)', () => {
  const perms = normalizePdaPermissions([]);
  assert.equal(shouldHideSellerRevenue(perms), false);
});

test('shouldHideSellerRevenue is independent of other permissions', () => {
  const perms = normalizePdaPermissions([
    { permission_key: 'credit', is_allowed: true },
    { permission_key: 'modeReglement', is_allowed: true },
    { permission_key: 'remiseClient', is_allowed: true },
    { permission_key: 'cacherCA', is_allowed: false }, // explicitly show
  ]);
  
  assert.equal(shouldHideSellerRevenue(perms), false);
  assert.equal(canSellerPerform(perms, 'credit'), true);
  assert.equal(canSellerPerform(perms, 'modeReglement'), true);
});

test('getPdaPermissionLabel returns Arabic label for ar', () => {
  assert.equal(getPdaPermissionLabel('credit', 'ar'), 'البيع بالأجل');
  assert.equal(getPdaPermissionLabel('modeReglement', 'ar'), 'طريقة الدفع (شيك/كمبيالة)');
  assert.equal(getPdaPermissionLabel('cacherCA', 'ar'), 'إخفاء رقم المعاملات');
});

test('getPdaPermissionLabel returns French label for fr', () => {
  assert.equal(getPdaPermissionLabel('credit', 'fr'), 'Vente à crédit');
  assert.equal(getPdaPermissionLabel('modeReglement', 'fr'), 'Mode paiement (Chèque/Effet)');
  assert.equal(getPdaPermissionLabel('cacherCA', 'fr'), 'Cacher CA / Montants');
});

test('getPdaPermissionLabel defaults to French when language not specified', () => {
  assert.equal(getPdaPermissionLabel('credit'), 'Vente à crédit');
});

test('getPdaPermissionLabel returns key as fallback for unknown action', () => {
  assert.equal(getPdaPermissionLabel('unknown'), 'unknown');
});

test('ALL_PDA_ACTIONS has exactly 17 keys', () => {
  assert.equal(ALL_PDA_ACTIONS.length, 17);
  // Check no duplicates
  const unique = new Set(ALL_PDA_ACTIONS);
  assert.equal(unique.size, 17);
});

test('SALE_UI_ACTIONS contains credit, modeReglement, remiseClient, suppTicket', () => {
  assert.ok(SALE_UI_ACTIONS.includes('credit'));
  assert.ok(SALE_UI_ACTIONS.includes('modeReglement'));
  assert.ok(SALE_UI_ACTIONS.includes('remiseClient'));
  assert.ok(SALE_UI_ACTIONS.includes('suppTicket'));
  assert.equal(SALE_UI_ACTIONS.length, 4);
});

test('CLIENT_OPS_ACTIONS contains ajClient, modifierClient, avoir, changesMobile, saisirCharges, cacherCA', () => {
  assert.ok(CLIENT_OPS_ACTIONS.includes('ajClient'));
  assert.ok(CLIENT_OPS_ACTIONS.includes('modifierClient'));
  assert.ok(CLIENT_OPS_ACTIONS.includes('avoir'));
  assert.ok(CLIENT_OPS_ACTIONS.includes('changesMobile'));
  assert.ok(CLIENT_OPS_ACTIONS.includes('saisirCharges'));
  assert.ok(CLIENT_OPS_ACTIONS.includes('cacherCA'));
  assert.equal(CLIENT_OPS_ACTIONS.length, 6);
});

test('LocalStorage cache: caches and retrieves permissions correctly', () => {
  const testSellerId = 'test-seller-123';
  const testPerms = ALL_ACTIONS.reduce((acc, key) => {
    acc[key] = key === 'credit' || key === 'remiseClient';
    return acc;
  }, {});
  
  cachePdaPermissions(testSellerId, testPerms);
  const cached = getCachedPdaPermissions(testSellerId);
  
  assert.ok(cached !== null);
  assert.equal(cached.credit, true);
  assert.equal(cached.remiseClient, true);
  assert.equal(cached.modeReglement, false);
});

test('LocalStorage cache: returns null for non-existent seller', () => {
  const cached = getCachedPdaPermissions('non-existent');
  assert.equal(cached, null);
});

test('LocalStorage cache: clears cached permissions', () => {
  const testSellerId = 'test-seller-123';
  const testPerms = ALL_ACTIONS.reduce((acc, key) => {
    acc[key] = key === 'credit' || key === 'remiseClient';
    return acc;
  }, {});
  
  cachePdaPermissions(testSellerId, testPerms);
  assert.ok(getCachedPdaPermissions(testSellerId) !== null);
  
  clearCachedPdaPermissions(testSellerId);
  assert.equal(getCachedPdaPermissions(testSellerId), null);
});

test('LocalStorage cache: uses correct storage key format', () => {
  const testSellerId = 'test-seller-123';
  const key = getPdaPermissionsStorageKey(testSellerId);
  assert.equal(key, `salges_pda_permissions_${testSellerId}`);
});

test('LocalStorage cache: handles localStorage errors gracefully', () => {
  // Mock localStorage to throw
  const originalSetItem = localStorageMock.setItem;
  localStorageMock.setItem = () => { throw new Error('Quota exceeded'); };
  
  // Should not throw
  assert.doesNotThrow(() => {
    const testSellerId = 'test-seller-123';
    const testPerms = ALL_ACTIONS.reduce((acc, key) => {
      acc[key] = false;
      return acc;
    }, {});
    cachePdaPermissions(testSellerId, testPerms);
  });
  
  localStorageMock.setItem = originalSetItem;
});

test('Integration: simulates login with permissions from database', () => {
  // Simulate DB response
  const dbPermissions = [
    { permission_key: 'credit', is_allowed: true },
    { permission_key: 'modeReglement', is_allowed: true },
    { permission_key: 'remiseClient', is_allowed: false },
    { permission_key: 'cacherCA', is_allowed: false },
    { permission_key: 'ajClient', is_allowed: true },
    { permission_key: 'modifierClient', is_allowed: false },
    { permission_key: 'avoir', is_allowed: true },
    { permission_key: 'changesMobile', is_allowed: false },
    { permission_key: 'saisirCharges', is_allowed: true },
    { permission_key: 'suppTicket', is_allowed: true },
  ];
  
  const normalized = normalizePdaPermissions(dbPermissions);
  
  // Sale checkout actions
  assert.equal(canSellerPerform(normalized, 'credit'), true);
  assert.equal(canSellerPerform(normalized, 'modeReglement'), true);
  assert.equal(canSellerPerform(normalized, 'remiseClient'), false);
  assert.equal(canSellerPerform(normalized, 'suppTicket'), true);
  
  // Client ops actions
  assert.equal(canSellerPerform(normalized, 'ajClient'), true);
  assert.equal(canSellerPerform(normalized, 'modifierClient'), false);
  assert.equal(canSellerPerform(normalized, 'avoir'), true);
  assert.equal(canSellerPerform(normalized, 'changesMobile'), false);
  assert.equal(canSellerPerform(normalized, 'saisirCharges'), true);
  
  // Revenue display
  assert.equal(shouldHideSellerRevenue(normalized), false);
});

test('Integration: simulates fallback from shared-permissions.json', () => {
  const sharedPerms = {
    credit: true,
    modeReglement: false,
    remiseClient: true,
    cacherCA: true, // HIDE revenue
    ajClient: false,
    modifierClient: true,
    avoir: true,
    changesMobile: true,
    saisirCharges: false,
    suppTicket: true,
  };
  
  const normalized = normalizePdaPermissions(sharedPerms);
  
  assert.equal(canSellerPerform(normalized, 'credit'), true);
  assert.equal(canSellerPerform(normalized, 'modeReglement'), false);
  assert.equal(canSellerPerform(normalized, 'remiseClient'), true);
  assert.equal(canSellerPerform(normalized, 'cacherCA'), true); // cacherCA=true means HIDE
  assert.equal(shouldHideSellerRevenue(normalized), true); // Revenue HIDDEN
  assert.equal(canSellerPerform(normalized, 'ajClient'), false);
  assert.equal(canSellerPerform(normalized, 'modifierClient'), true);
  assert.equal(canSellerPerform(normalized, 'avoir'), true);
  assert.equal(canSellerPerform(normalized, 'changesMobile'), true);
  assert.equal(canSellerPerform(normalized, 'saisirCharges'), false);
});

test('Integration: handles missing record (no DB row, no shared permissions) = deny all', () => {
  const normalized = normalizePdaPermissions(null);
  
  // All actions denied by default
  for (const action of ALL_ACTIONS) {
    assert.equal(canSellerPerform(normalized, action), false);
  }
  
  // Revenue shown by default (cacherCA = false)
  assert.equal(shouldHideSellerRevenue(normalized), false);
});