import { test } from '@japa/runner'
import { shouldRequireEmailVerification } from '#services/email_verification_service'

/**
 * When signup has to verify an email address before the account can
 * sign in. The production branch cannot be reached from the test
 * environment, so the decision is exercised as a pure function.
 */
test.group('Email verification policy', () => {
  test('is never enforced outside production', ({ assert }) => {
    assert.isFalse(shouldRequireEmailVerification(false, undefined))
    assert.isFalse(shouldRequireEmailVerification(false, true))
    assert.isFalse(shouldRequireEmailVerification(false, false))
  })

  test('is enforced in production when the setting is absent', ({ assert }) => {
    assert.isTrue(shouldRequireEmailVerification(true, undefined))
  })

  test('is enforced in production when switched on', ({ assert }) => {
    assert.isTrue(shouldRequireEmailVerification(true, true))
  })

  test('can be switched off in production', ({ assert }) => {
    assert.isFalse(shouldRequireEmailVerification(true, false))
  })
})
