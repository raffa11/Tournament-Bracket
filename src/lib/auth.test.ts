import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isAuthorizedAdminProfile,
  parseAppRoute,
  resolveAdminAccessStatus,
  routeToPath,
} from './auth';

test('isAuthorizedAdminProfile strictly permits active admin or super_admin only', () => {
  assert.equal(isAuthorizedAdminProfile(null), false);
  assert.equal(
    isAuthorizedAdminProfile({
      id: '1',
      email: 'viewer@ruanggaming.id',
      fullName: 'Viewer',
      role: 'viewer',
      isActive: true,
    }),
    false
  );
  assert.equal(
    isAuthorizedAdminProfile({
      id: '2',
      email: 'inactive@ruanggaming.id',
      fullName: 'Inactive Admin',
      role: 'admin',
      isActive: false,
    }),
    false
  );
  assert.equal(
    isAuthorizedAdminProfile({
      id: '3',
      email: 'admin@ruanggaming.id',
      fullName: 'Admin',
      role: 'admin',
      isActive: true,
    }),
    true
  );
  assert.equal(
    isAuthorizedAdminProfile({
      id: '4',
      email: 'super@ruanggaming.id',
      fullName: 'Super Admin',
      role: 'super_admin',
      isActive: true,
    }),
    true
  );
});

test('resolveAdminAccessStatus enforces configuration, session, and role gates', () => {
  assert.equal(
    resolveAdminAccessStatus({
      loading: false,
      configured: false,
      hasSession: false,
      profile: null,
    }),
    'unconfigured'
  );
  assert.equal(
    resolveAdminAccessStatus({
      loading: true,
      configured: true,
      hasSession: false,
      profile: null,
    }),
    'loading'
  );
  assert.equal(
    resolveAdminAccessStatus({
      loading: false,
      configured: true,
      hasSession: false,
      profile: null,
    }),
    'unauthenticated'
  );
  assert.equal(
    resolveAdminAccessStatus({
      loading: false,
      configured: true,
      hasSession: true,
      profile: {
        id: 'u-1',
        email: 'user@example.com',
        fullName: 'User',
        role: 'viewer',
        isActive: true,
      },
    }),
    'forbidden'
  );
  assert.equal(
    resolveAdminAccessStatus({
      loading: false,
      configured: true,
      hasSession: true,
      profile: {
        id: 'u-2',
        email: 'admin@ruanggaming.id',
        fullName: 'Admin',
        role: 'super_admin',
        isActive: true,
      },
    }),
    'authorized'
  );
});

test('parseAppRoute and routeToPath map public and protected admin routes accurately', () => {
  assert.deepEqual(parseAppRoute('/admin'), {
    environment: 'admin',
    publicPage: 'home',
  });
  assert.deepEqual(parseAppRoute('/admin/login'), {
    environment: 'admin',
    publicPage: 'home',
  });
  assert.deepEqual(parseAppRoute('/bracket'), {
    environment: 'public',
    publicPage: 'bracket',
  });
  assert.deepEqual(parseAppRoute('/unknown-path'), {
    environment: 'public',
    publicPage: 'home',
  });

  assert.equal(routeToPath('admin', 'home'), '/admin');
  assert.equal(routeToPath('public', 'register'), '/register');
  assert.equal(routeToPath('public', 'home'), '/');
});
