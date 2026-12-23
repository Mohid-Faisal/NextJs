-- One-time backfill for legacy 14-day free trial rows created before commit de54e6d.
-- Updates Subscription.trialEndsAt to Organization.createdAt + 7 days only for
-- trialing subscriptions on the 'trial' plan whose trialEndsAt is ~14 days after signup.

UPDATE `Subscription` s
INNER JOIN `Organization` o ON o.id = s.organizationId
INNER JOIN `Plan` p ON p.id = s.planId
SET s.trialEndsAt = DATE_ADD(o.createdAt, INTERVAL 7 DAY)
WHERE p.code = 'trial'
  AND s.status = 'trialing'
  AND s.organizationId <> 1
  AND TIMESTAMPDIFF(HOUR, o.createdAt, s.trialEndsAt) BETWEEN 324 AND 348;
