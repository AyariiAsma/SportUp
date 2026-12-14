-- Phase 5: Optional Premium Subscription & Custom Route Builder Extras
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'SubscriptionTier') THEN
    CREATE TYPE "SubscriptionTier" AS ENUM ('FREE', 'PREMIUM');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'SubscriptionProvider') THEN
    CREATE TYPE "SubscriptionProvider" AS ENUM ('NONE', 'REVENUECAT', 'APPLE', 'GOOGLE', 'ADMIN_GRANT');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "user_subscriptions" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "tier" "SubscriptionTier" NOT NULL DEFAULT 'FREE',
  "provider" "SubscriptionProvider" NOT NULL DEFAULT 'NONE',
  "entitlementId" TEXT,
  "productId" TEXT,
  "expiresAt" TIMESTAMP(3),
  "willRenew" BOOLEAN NOT NULL DEFAULT false,
  "rawPayload" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "user_subscriptions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "user_subscriptions_userId_key" ON "user_subscriptions"("userId");
CREATE INDEX IF NOT EXISTS "user_subscriptions_tier_expiresAt_idx" ON "user_subscriptions"("tier", "expiresAt");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_subscriptions_userId_fkey') THEN
    ALTER TABLE "user_subscriptions"
      ADD CONSTRAINT "user_subscriptions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "custom_routes" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "sportType" "SportActivityType" NOT NULL DEFAULT 'RUN',
  "distanceKm" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "estimatedElevationGainM" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "targetPaceSec" INTEGER,
  "waypoints" JSONB NOT NULL,
  "isFavorite" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "custom_routes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "custom_routes_userId_createdAt_idx" ON "custom_routes"("userId", "createdAt");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'custom_routes_userId_fkey') THEN
    ALTER TABLE "custom_routes"
      ADD CONSTRAINT "custom_routes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
