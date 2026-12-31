# Deployment version handling

Next.js uses the deployment identifier to detect when an open browser is using
an earlier build. On navigation, a version mismatch triggers a full page load.

The configuration uses `NEXT_DEPLOYMENT_ID`, then `DEPLOYMENT_VERSION`, then the
checked out Git commit SHA. On DigitalOcean, when Git metadata is unavailable
in the build container, set `DEPLOYMENT_VERSION` to `${_self.COMMIT_HASH}` as a
build time environment variable. All instances of the same deployment must
use the same value. Each new code deployment needs a new value.

Deploy the resulting build through the normal deployment process. An existing
browser must reload once to receive this configuration. Invalid action requests
from outside clients can still appear in logs; version handling does not filter
those requests.

The auth middleware expires this Supabase project's session cookies when the
server reports a permanently invalid refresh token. Protected pages then send
the user to sign in. Network failures do not expire the session.
